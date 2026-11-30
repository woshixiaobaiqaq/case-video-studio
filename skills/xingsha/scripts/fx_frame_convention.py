#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""判定每个效果的帧号约定：把示例整体后移 300 帧，只改元素 f0/f1，比对画面。
一样 → 内部时间参数相对 f0（relative）；不一样 → 参数是整片帧号（absolute）。
300 帧时点阵底滚过 264px = 12 个 22px 格子，背景不影响比对。
    python3 scripts/fx_frame_convention.py --out <空目录> [--only a,b]
"""
import argparse, json, subprocess, sys
from pathlib import Path
SKILL = Path(__file__).resolve().parent.parent
SHIFT = 300

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: raise RuntimeError((r.stderr or r.stdout)[-1500:])

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--only'); a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=False)
    only = set(a.only.split(',')) if a.only else None
    res = {}
    for ex in sorted((SKILL / 'examples/fx').glob('*.json')):
        t = ex.stem
        if only and t not in only: continue
        base = json.loads(ex.read_text(encoding='utf-8'))
        frames = base.pop('preview_frames', [base['frames'] // 2])
        d = out / t; (d / 'src').mkdir(parents=True)
        for k, v in list(base.get('images', {}).items()):
            if isinstance(v, str) and v.startswith('@testsrc:'):
                w, hh = v.split(':', 1)[1].split('x'); p = d / 'src' / f'{k}.png'
                run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', f'testsrc2=s={w}x{hh}', '-frames:v', '1', str(p)]); base['images'][k] = str(p)
        sh = json.loads(json.dumps(base))
        sh['frames'] = base['frames'] + SHIFT
        for s in sh['scenes']:
            s['f0'] += SHIFT; s['f1'] += SHIFT
            for m in s.get('media', []):
                if 'camera' in m: m['camera'] = [[k + SHIFT, r] for k, r in m['camera']]
                if 'highlights' in m: m['highlights'] = [[k + SHIFT, r] for k, r in m['highlights']]
        sh['scenes'].insert(0, {'id': 'S00', 'f0': 0, 'f1': SHIFT, 'bg': 'dots', 'capY': 1500, 'media': []})
        for c in sh['captions']: c['f0'] += SHIFT; c['f1'] += SHIFT
        for e in sh['elements']: e['f0'] += SHIFT; e['f1'] += SHIFT
        try:
            for name, inp, fr in (('a', base, frames), ('b', sh, [f + SHIFT for f in frames])):
                (d / f'{name}.json').write_text(json.dumps(inp, ensure_ascii=False), encoding='utf-8')
                run([sys.executable, str(SKILL / 'scripts/build_project.py'), '--input', str(d / f'{name}.json'), '--out', str(d / f'p{name}')])
                run(['node', str(SKILL / 'scripts/render.mjs'), '--project', str(d / f'p{name}'), '--output', str(d / f's{name}'), '--frames', ','.join(map(str, fr))])
            same = all((d / 'sa' / f'f{f:05d}.png').read_bytes() == (d / 'sb' / f'f{f + SHIFT:05d}.png').read_bytes() for f in frames)
            res[t] = 'relative' if same else 'absolute'
        except Exception as e:
            res[t] = 'error: ' + str(e)[-200:]
        print(t, res[t], flush=True)
    (out / 'result.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')

if __name__ == '__main__':
    main()
