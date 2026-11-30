#!/usr/bin/env python3
"""成片机器检查（QC 第一层）：逐帧全扫 + 音频响度 + 规格核对。

  qc_scan.py --case <案例目录> --video <成片.mp4> [--captions voice/captions.json] [--expect-frames N]

查什么（任何一项“必须为 0”的不为 0 → 退出码 1，不能交审片）：
  规格    分辨率 1920×1080（竖版用 --portrait）、30fps、有音轨、音画时长差 < 0.1 秒
  近黑帧  整帧几乎全黑（转场露黑底）                     必须为 0
  近白帧  整帧几乎全白（闪白）                           必须为 0
  单帧闪  某一帧亮度突变、前后两帧又一样                   必须为 0
  A-B-A   画面切到别处 1–5 帧又切回原画面（闪回）          必须为 0
  静止    同一画面不动超过 3 秒                           提醒（画面要一直在动）
  响度    整体 -16 ~ -14 LUFS，真峰值 ≤ -0.5 dBFS          提醒
  字幕    captions.json 里有重叠的条目                     必须为 0
结果写进 <案例>/qc/qc_report.json 和 qc_report.md。第二层（正反 seek、证据可读、避脸、焦点居中、声音节点）和第三层（审美自查）由人看。
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent.parent / 'lib'))
import studio_config  # noqa: E402

studio_config.use_venv()
import numpy as np  # noqa: E402

W, H = 32, 18


def ffprobe(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(p)], capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


def signatures(p):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-vf', f'scale={W}:{H}:flags=area,format=gray', '-f', 'rawvideo', '-'],
                       capture_output=True, check=True)
    a = np.frombuffer(r.stdout, dtype=np.uint8)
    return a.reshape(-1, H, W).astype(np.float32)


def spans(idx):
    out = []
    for i in idx:
        if out and i == out[-1][1] + 1:
            out[-1][1] = i
        else:
            out.append([i, i])
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--case', type=lambda s: Path(s).expanduser().resolve())
    ap.add_argument('--video', required=True)
    ap.add_argument('--captions')
    ap.add_argument('--expect-frames', type=int)
    ap.add_argument('--fps', type=float, default=30)
    ap.add_argument('--portrait', action='store_true')
    ap.add_argument('--freeze-s', type=float, default=3.0)
    a = ap.parse_args()
    video = Path(a.video).expanduser().resolve()
    info = ffprobe(video)
    vs = next((s for s in info['streams'] if s['codec_type'] == 'video'), None)
    au = next((s for s in info['streams'] if s['codec_type'] == 'audio'), None)
    fails, warns = [], []
    ew, eh = (1080, 1920) if a.portrait else (1920, 1080)
    num, den = map(int, vs['r_frame_rate'].split('/'))
    fps = num / den
    if (vs['width'], vs['height']) != (ew, eh):
        fails.append(f'分辨率 {vs["width"]}×{vs["height"]}，应为 {ew}×{eh}')
    if abs(fps - a.fps) > 0.01:
        fails.append(f'帧率 {fps:.3f}，应为 {a.fps}')
    if not au:
        fails.append('没有音轨（静音版不算成片）')
    vdur = float(vs.get('duration') or info['format']['duration'])
    if au and abs(float(au.get('duration', vdur)) - vdur) > 0.1:
        fails.append(f'音画时长差 {abs(float(au["duration"]) - vdur):.2f}s')

    sig = signatures(video)
    n = len(sig)
    if a.expect_frames and n != a.expect_frames:
        fails.append(f'帧数 {n}，工程是 {a.expect_frames}')
    mx = sig.reshape(n, -1).max(1)
    mn = sig.reshape(n, -1).min(1)
    mean = sig.reshape(n, -1).mean(1)
    black = np.where(mx < 20)[0].tolist()
    white = np.where(mn > 235)[0].tolist()
    flash = [i for i in range(1, n - 1) if abs(mean[i] - mean[i - 1]) > 40 and abs(mean[i] - mean[i + 1]) > 40 and abs(mean[i - 1] - mean[i + 1]) < 10]
    d = lambda i, j: float(np.abs(sig[i] - sig[j]).mean())
    aba = []
    for i in range(n - 2):
        if d(i, i + 1) < 25:
            continue
        for k in range(1, 6):
            if i + k + 1 >= n:
                break
            if all(d(i, i + j) > 25 for j in range(1, k + 1)) and d(i, i + k + 1) < 6:
                aba.append([i + 1, i + k])
                break
    frozen, run = [], 0
    for i in range(1, n):
        run = run + 1 if d(i, i - 1) < 0.6 else 0
        if run == round(a.freeze_s * fps):
            frozen.append(round((i - run) / fps, 2))
    for name, lst in (('近黑帧', black), ('近白帧', white), ('单帧闪', flash)):
        if lst:
            fails.append(f'{name} {len(lst)} 帧：{spans(lst)[:6]}')
    if aba:
        fails.append(f'A-B-A 闪回 {len(aba)} 处（帧区间）：{aba[:6]}')
    if frozen:
        warns.append(f'画面静止超过 {a.freeze_s}s 的起点（秒）：{frozen[:10]}')

    lufs = peak = None
    if au:
        r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(video), '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True)
        L = re.findall(r'I:\s+(-?[\d.]+) LUFS', r.stderr)
        P = re.findall(r'Peak:\s+(-?[\d.]+) dBFS', r.stderr)
        lufs = float(L[-1]) if L else None
        peak = float(P[-1]) if P else None
        if lufs is not None and not -16 <= lufs <= -14:
            warns.append(f'整体响度 {lufs} LUFS，建议 -16 ~ -14')
        if peak is not None and peak > -0.5:
            warns.append(f'真峰值 {peak} dBFS，建议 ≤ -0.5')

    cap_path = Path(a.captions).expanduser() if a.captions else (a.case / 'voice' / 'captions.json' if a.case else None)
    if cap_path and cap_path.is_file():
        caps = sorted(json.loads(cap_path.read_text(encoding='utf-8'))['captions'], key=lambda c: c['f0'])
        over = [(x['text'], y['text']) for x, y in zip(caps, caps[1:]) if y['f0'] < x['f1']]
        if over:
            fails.append(f'字幕重叠 {len(over)} 处：{over[:3]}')

    rep = {'video': str(video), 'frames': n, 'duration_s': round(vdur, 3), 'size': f'{vs["width"]}x{vs["height"]}@{fps:g}',
           'audio': f'{au["codec_name"]} {au["sample_rate"]} {au.get("channels")}ch' if au else None,
           'integrated_lufs': lufs, 'true_peak_dbfs': peak,
           'scan': {'near_black_frames': len(black), 'near_white_frames': len(white), 'single_frame_flash': len(flash), 'aba_flicker': len(aba)},
           'fails': fails, 'warnings': warns, 'result': 'QC_FAIL' if fails else 'QC_PASS'}
    if a.case:
        q = a.case / 'qc'
        q.mkdir(exist_ok=True)
        (q / 'qc_report.json').write_text(json.dumps(rep, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        md = [f'# QC 第一层：{video.name}', '', f'- 规格：{rep["size"]}，{n} 帧，{rep["duration_s"]} 秒，音频 {rep["audio"]}',
              f'- 响度：{lufs} LUFS，真峰值 {peak} dBFS', f'- 扫描：近黑 {len(black)} / 近白 {len(white)} / 单帧闪 {len(flash)} / A-B-A {len(aba)}',
              f'- 结论：**{rep["result"]}**', ''] + [f'- ❌ {x}' for x in fails] + [f'- ⚠️ {x}' for x in warns] + \
             ['', '第二层（人看）：正反 seek、证据可读、避脸、焦点居中、声音节点。', '第三层（人看）：动效语言统一、强调色唯一、没有老旧拟物装饰。']
        (q / 'qc_report.md').write_text('\n'.join(md) + '\n', encoding='utf-8')
    print(json.dumps(rep, ensure_ascii=False, indent=1))
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
