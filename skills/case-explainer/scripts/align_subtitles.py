#!/usr/bin/env python3
"""字幕对齐：按最终配音给锁定文稿逐句打时间码（本地 faster-whisper，词级时间戳）。

  align_subtitles.py --case <案例目录>
      读 voice/narration.wav 和 voice/script.txt，产出：
        voice/captions.srt      普通 SRT
        voice/captions.json     {fps, frames, captions:[{f0,f1,text}]}，直接贴进风格工程的 captions
        voice/align_report.json 对齐覆盖率、每句起止
  可选：--lines <每行一条字幕的文本>（自己已经切好句时用），--max-chars 20，--fps 30

规则（和字幕规范一致）：
  - 字幕以完整语义为单位，一行不超过 --max-chars 个字；太长按标点、再按语义拆，不缩字号
  - 产品名、金额及单位、成对引号不拆
  - 每条从这句第一个字开口起，到下一条开始为止，首尾相接、互不重叠；任一时刻只有一条
  - 时间码吸附到帧（默认 30fps）
  - 句末的 ，。、；：去掉，？！保留
  - 文稿和听到的内容对得上的字少于 80% 时报错（多半是配音和稿子不是同一版）
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent.parent / 'lib'))
import studio_config  # noqa: E402

studio_config.use_venv()

TRAIL = '，。、；：,.;:'
SPLIT_PUNCT = '。！？；!?;'
SOFT_PUNCT = '，、：,:'


def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKC', s).casefold() if c.isalnum())


def protect_spans(s):
    """不能拆开的片段：英文/数字连写（产品名、金额、百分比）、引号内容。"""
    spans = [m.span() for m in re.finditer(r'[A-Za-z0-9$¥€£%.,\-+/ ]*[A-Za-z0-9][A-Za-z0-9$¥€£%.,\-+/ ]*[万亿千百美元块元刀%]*', s)]
    spans += [m.span() for m in re.finditer(r'“[^”]*”|「[^」]*」|《[^》]*》', s)]
    return spans


def safe_cut(s, i, spans):
    return all(not (a < i < b) for a, b in spans)


def split_line(s, maxc):
    s = s.strip()
    if len(norm(s)) <= maxc:
        return [s]
    spans = protect_spans(s)
    for punct in (SPLIT_PUNCT, SOFT_PUNCT):
        cuts = [i + 1 for i, c in enumerate(s) if c in punct and i + 1 < len(s) and safe_cut(s, i + 1, spans)]
        if cuts:
            mid = len(s) / 2
            best = min(cuts, key=lambda i: abs(i - mid))
            return split_line(s[:best], maxc) + split_line(s[best:], maxc)
    mid = len(s) // 2
    for d in range(0, len(s) // 2):
        for i in (mid - d, mid + d):
            if 0 < i < len(s) and safe_cut(s, i, spans):
                return split_line(s[:i], maxc) + split_line(s[i:], maxc)
    return [s]


def script_lines(text, maxc):
    out = []
    for para in re.split(r'\n+', text):
        para = para.strip()
        if not para or para.startswith('#'):
            continue
        parts = re.findall(r'[^。！？!?；;]+[。！？!?；;]?', para)
        for p in parts:
            out += [x for x in split_line(p, maxc) if norm(x)]
    return out


def display(s):
    s = s.strip()
    while s and s[-1] in TRAIL:
        s = s[:-1]
    return s


def transcribe(audio, model_name, lang):
    from faster_whisper import WhisperModel
    model = WhisperModel(model_name, device='cpu', compute_type='int8')
    segs, info = model.transcribe(str(audio), language=lang, word_timestamps=True, vad_filter=False,
                                  initial_prompt='以下是普通话口播。')
    words = []
    for seg in segs:
        for w in seg.words or []:
            words.append({'w': w.word, 's': w.start, 'e': w.end})
    return words, info.duration


def char_times(words, dur):
    rec, last = [], 0.0
    for w in words:
        cs = norm(w['w'])
        if not cs:
            continue
        s = max(last, min(dur, w['s']))
        e = max(s, min(dur, w['e']))
        step = (e - s) / len(cs)
        rec += [(c, s + i * step, s + (i + 1) * step) for i, c in enumerate(cs)]
        last = e
    return rec


def align(lines, words, dur):
    need = ''.join(norm(l) for l in lines)
    obs = char_times(words, dur)
    heard = ''.join(c for c, _, _ in obs)
    sm = SequenceMatcher(None, need, heard, autojunk=False)
    t = [None] * len(need)
    for a, b, n in sm.get_matching_blocks():
        for k in range(n):
            t[a + k] = (obs[b + k][1], obs[b + k][2])
    cover = sum(x is not None for x in t) / max(1, len(need))
    # 没对上的字：在前后两个锚点之间线性插值
    anchors = [i for i, x in enumerate(t) if x]
    if not anchors:
        raise SystemExit('Whisper 没听出任何能对上的字')
    for i in range(len(t)):
        if t[i] is None:
            prev = max((j for j in anchors if j < i), default=None)
            nxt = min((j for j in anchors if j > i), default=None)
            if prev is None:
                t[i] = (t[nxt][0], t[nxt][0])
            elif nxt is None:
                t[i] = (t[prev][1], t[prev][1])
            else:
                r = (i - prev) / (nxt - prev)
                x = t[prev][1] + r * (t[nxt][0] - t[prev][1])
                t[i] = (x, x)
    spans, k = [], 0
    for l in lines:
        n = len(norm(l))
        spans.append((t[k][0], t[k + n - 1][1]))
        k += n
    return spans, cover


def srt_ts(f, fps):
    ms = round(f * 1000 / fps)
    s, ms = divmod(ms, 1000)
    m, s = divmod(s, 60)
    h, m = divmod(m, 60)
    return f'{h:02}:{m:02}:{s:02},{ms:03}'


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--case', required=True, type=lambda s: Path(s).expanduser().resolve())
    ap.add_argument('--audio')
    ap.add_argument('--script')
    ap.add_argument('--lines', help='已经切好的字幕，每行一条')
    ap.add_argument('--max-chars', type=int, default=20)
    ap.add_argument('--fps', type=int)
    ap.add_argument('--tail', type=float, default=0.3, help='最后一条在最后一个字之后多留几秒')
    a = ap.parse_args()
    cfg = studio_config.load()
    fps = a.fps or int(cfg['fps'])
    voice = a.case / 'voice'
    audio = Path(a.audio).expanduser() if a.audio else voice / 'narration.wav'
    if a.lines:
        lines = [l.strip() for l in Path(a.lines).expanduser().read_text(encoding='utf-8').splitlines() if norm(l)]
    else:
        src = Path(a.script).expanduser() if a.script else voice / 'script.txt'
        lines = script_lines(src.read_text(encoding='utf-8'), a.max_chars)
    words, dur = transcribe(audio, cfg['whisper_model'], cfg['whisper_language'])
    spans, cover = align(lines, words, dur)
    if cover < 0.8:
        raise SystemExit(f'文稿和配音只对上 {cover:.0%} 的字：确认配音和稿子是同一版')
    total = round(dur * fps)
    starts = [max(0, round(s * fps)) for s, _ in spans]
    for i in range(1, len(starts)):
        starts[i] = max(starts[i], starts[i - 1] + 1)
    caps = []
    for i, l in enumerate(lines):
        f0 = starts[i]
        f1 = starts[i + 1] if i + 1 < len(lines) else min(total, round((spans[i][1] + a.tail) * fps))
        caps.append({'f0': f0, 'f1': max(f1, f0 + 1), 'text': display(l)})
    long = [c['text'] for c in caps if len(norm(c['text'])) > a.max_chars]
    srt = ''.join(f'{i + 1}\n{srt_ts(c["f0"], fps)} --> {srt_ts(c["f1"], fps)}\n{c["text"]}\n\n' for i, c in enumerate(caps))
    (voice / 'captions.srt').write_text(srt, encoding='utf-8')
    (voice / 'captions.json').write_text(json.dumps({'fps': fps, 'frames': total, 'captions': caps}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    (voice / 'align_report.json').write_text(json.dumps({'audio': str(audio), 'duration_s': round(dur, 3), 'frames': total, 'coverage': round(cover, 4),
                                                         'model': cfg['whisper_model'], 'too_long': long,
                                                         'lines': [{'text': l, 'start': round(s, 3), 'end': round(e, 3)} for l, (s, e) in zip(lines, spans)]},
                                                        ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps({'captions': len(caps), 'frames': total, 'coverage': round(cover, 4), 'too_long': long,
                      'out': str(voice / 'captions.json')}, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
