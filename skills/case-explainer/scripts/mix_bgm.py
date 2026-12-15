#!/usr/bin/env python3
"""背景音乐混音：人声段压低、人声停顿处抬起、首尾淡入淡出，整体响度对齐。

  mix_bgm.py --case <案例目录> --bgm <音乐文件>      # 读 voice/narration.wav，产出 voice/mix.wav
  可选：--frames N（按工程总帧数对齐长度）--start 秒（从音乐第几秒开始用）--check-vocals（先检查音乐里有没有人声）

参数（都在插件配置里，可改）：
  bgm_base_db  -24.5   有人声时音乐电平
  bgm_pause_db -20.5   人声停顿 ≥0.35 秒处抬到这个电平（0.15 秒渐变）
  bgm_fade_in  0.65 s  bgm_fade_out 2.25 s
  音乐先过 55Hz 高通、6.5kHz 低通，给人声让频段
  target_lufs -15   true_peak_db -0.5
说话时音乐要比人声低约 14 dB：混完会量一遍（回执里的 voice_bgm_gap_db），差不到 12 dB 就提示把 bgm_base_db 再调低（插件配置，或 --bgm-db 临时改）。
选曲：节奏感强、没有人声的纯音乐。用 --check-vocals 让本地 Whisper 先听一遍，听出词就换曲。版权自己确认，署名写进发布文案。
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent.parent / 'lib'))
import studio_config  # noqa: E402

studio_config.use_venv()

RATE = 48000


def probe_duration(p):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)],
                         capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


def pauses(voice, min_len=0.35, noise_db=-35):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(voice), '-af', f'silencedetect=noise={noise_db}dB:d={min_len}', '-f', 'null', '-'],
                       capture_output=True, text=True)
    starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r.stderr)]
    ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r.stderr)]
    return [(s, e) for s, e in zip(starts, ends) if e - s >= min_len]


def vocals_in(bgm, model_name, seconds=90):
    from faster_whisper import WhisperModel
    model = WhisperModel(model_name, device='cpu', compute_type='int8')
    segs, _ = model.transcribe(str(bgm), vad_filter=True, clip_timestamps=f'0,{seconds}')
    hits = [s for s in segs if s.text.strip() and s.no_speech_prob < 0.5 and len(s.text.strip()) > 1]
    return [{'start': round(s.start, 2), 'end': round(s.end, 2), 'text': s.text.strip()} for s in hits]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--case', required=True, type=lambda s: Path(s).expanduser().resolve())
    ap.add_argument('--bgm', required=True)
    ap.add_argument('--voice')
    ap.add_argument('--out')
    ap.add_argument('--frames', type=int)
    ap.add_argument('--start', type=float, default=0.0)
    ap.add_argument('--check-vocals', action='store_true')
    ap.add_argument('--bgm-db', type=float, help='临时覆盖 bgm_base_db（有人声时音乐电平）')
    ap.add_argument('--pause-db', type=float, help='临时覆盖 bgm_pause_db（人声停顿处电平）')
    a = ap.parse_args()
    cfg = studio_config.load()
    voice = Path(a.voice).expanduser() if a.voice else a.case / 'voice' / 'narration.wav'
    out = Path(a.out).expanduser() if a.out else a.case / 'voice' / 'mix.wav'
    bgm = Path(a.bgm).expanduser()
    if not bgm.is_file() and cfg.get('bgm_dir'):
        bgm = Path(cfg['bgm_dir']).expanduser() / a.bgm
    if not bgm.is_file():
        raise SystemExit(f'找不到音乐文件 {a.bgm}')

    if a.check_vocals:
        v = vocals_in(bgm, cfg['whisper_model'])
        if v:
            print(json.dumps({'vocals_detected': v[:5]}, ensure_ascii=False, indent=1))
            raise SystemExit('音乐里听出了人声，换一首纯音乐（或确认是误判后去掉 --check-vocals）')

    vdur = probe_duration(voice)
    dur = a.frames / int(cfg['fps']) if a.frames else vdur
    samples = round(dur * RATE)
    if a.bgm_db is not None: cfg['bgm_base_db'] = a.bgm_db
    if a.pause_db is not None: cfg['bgm_pause_db'] = a.pause_db
    base, lift, ramp = float(cfg['bgm_base_db']), float(cfg['bgm_pause_db']), 0.15
    nb, nl = 10 ** (base / 20), 10 ** (lift / 20)
    ps = pauses(voice)
    plateau = ' + '.join(f'clip((t-{s:.4f})/{ramp},0,1)*clip(({e:.4f}-t)/{ramp},0,1)' for s, e in ps) or '0'
    gain = f'{nb:.9f}+({nl - nb:.9f})*min(1,{plateau})'
    fo = float(cfg['bgm_fade_out'])
    graph = (
        f'[1:a]atrim=start={a.start},asetpts=N/SR/TB,aresample={RATE},aformat=channel_layouts=stereo,'
        f'highpass=f=55,lowpass=f=6500,atrim=end_sample={samples},asetpts=N/SR/TB,'
        f"volume='{gain}':eval=frame,afade=t=in:st=0:d={cfg['bgm_fade_in']},afade=t=out:st={max(0, dur - fo):.4f}:d={fo}[bed];"
        f'[0:a]aresample={RATE},aformat=channel_layouts=stereo,apad[v];'
        f'[v][bed]amix=inputs=2:duration=longest:normalize=0,atrim=end_sample={samples},asetpts=N/SR/TB,'
        f"loudnorm=I={cfg['target_lufs']}:TP={cfg['true_peak_db']}:LRA=11,aresample={RATE},atrim=end_sample={samples}[mix]"
    )
    cmd = ['ffmpeg', '-v', 'error', '-y', '-i', str(voice), '-stream_loop', '-1', '-i', str(bgm),
           '-filter_complex', graph, '-map', '[mix]', '-ar', str(RATE), '-ac', '2', '-c:a', 'pcm_s16le', str(out)]
    subprocess.run(cmd, check=True)
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(out), '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True)
    lufs = re.findall(r'I:\s+(-?[\d.]+) LUFS', r.stderr)
    peak = re.findall(r'Peak:\s+(-?[\d.]+) dBFS', r.stderr)
    # 说话段里人声和音乐的响度差：只量有人声的部分（去掉停顿），音乐按同样增益单独过一遍
    def _measure(src_args, chain):
        rr = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *src_args, '-filter_complex', chain + ',ebur128[m]', '-map', '[m]', '-f', 'null', '-'], capture_output=True, text=True)
        v = re.findall(r'I:\s+(-?[\d.]+) LUFS', rr.stderr); return float(v[-1]) if v else None
    speech = '+'.join(f'between(t,{s:.3f},{e:.3f})' for s, e in ps) or '0'
    keep = f"aselect='not({speech})',asetpts=N/SR/TB"
    v_l = _measure(['-i', str(voice)], f'[0:a]aresample={RATE},aformat=channel_layouts=stereo,{keep}')
    b_l = _measure(['-stream_loop', '-1', '-i', str(bgm)], f"[0:a]atrim=start={a.start},asetpts=N/SR/TB,aresample={RATE},aformat=channel_layouts=stereo,highpass=f=55,lowpass=f=6500,atrim=end_sample={samples},asetpts=N/SR/TB,volume={nb:.9f},{keep}")
    gap = round(v_l - b_l, 1) if v_l is not None and b_l is not None else None
    if gap is not None and gap < 12:
        print(f'提醒：说话时音乐只比人声低 {gap} dB（目标约 14 dB），会盖住人声；把 bgm_base_db 再调低约 {round(14 - gap)} dB 重混（--bgm-db {base - round(14 - gap)}）')
    rep = {'out': str(out), 'voice_bgm_gap_db': gap, 'duration_s': round(probe_duration(out), 3), 'voice_s': round(vdur, 3), 'bgm': bgm.name,
           'pauses_lifted': len(ps), 'integrated_lufs': float(lufs[-1]) if lufs else None, 'true_peak_dbfs': float(peak[-1]) if peak else None}
    (out.parent / 'mix_receipt.json').write_text(json.dumps({**rep, 'params': {k: cfg[k] for k in ('bgm_base_db', 'bgm_pause_db', 'bgm_fade_in', 'bgm_fade_out', 'target_lufs', 'true_peak_db')}},
                                                            ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps(rep, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
