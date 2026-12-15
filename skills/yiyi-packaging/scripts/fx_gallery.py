#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""效果库预览：逐个构建 examples/fx/<type>.json → 渲染检查帧 + 预览 MP4 → 拼效果总览图。
    python3 scripts/fx_gallery.py --out <空目录> [--only type1,type2] [--no-video] [--portrait]
2.0.0：默认用横版示例 examples/fx；--portrait 用竖版原示例 examples/fx_portrait。
示例里 images 的值写 "@testsrc:宽x高" 时，自动用 ffmpeg 生成中性测试图（不带任何版权内容）。
"""
import argparse, base64, json, subprocess, sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
EX = SKILL / 'examples/fx'


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(' '.join(map(str, cmd[:3])) + '\n' + (r.stderr or r.stdout)[-2000:])
    return r.stdout


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--only')
    ap.add_argument('--no-video', action='store_true')
    ap.add_argument('--portrait', action='store_true')
    a = ap.parse_args()
    out = Path(a.out).resolve()
    if out.exists() and any(out.iterdir()):
        sys.exit(f'{out} 非空')
    out.mkdir(parents=True, exist_ok=True)
    reg = json.loads((SKILL / 'assets/runtime/fx/registry.json').read_text(encoding='utf-8'))['types']
    only = set(a.only.split(',')) if a.only else None
    results = []
    for ex in sorted((SKILL / 'examples/fx_portrait' if a.portrait else EX).glob('*.json')):
        t = ex.stem
        if only and t not in only:
            continue
        inp = json.loads(ex.read_text(encoding='utf-8'))
        d = out / t
        (d / 'src').mkdir(parents=True)
        for k, v in list(inp.get('images', {}).items()):
            if isinstance(v, str) and v.startswith('@testsrc:'):
                w, hh = v.split(':', 1)[1].split('x')
                p = d / 'src' / f'{k}.png'
                run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', f'testsrc2=s={w}x{hh}', '-frames:v', '1', str(p)])
                inp['images'][k] = str(p)
        frames = inp.pop('preview_frames', [inp['frames'] // 2])
        (d / 'input.json').write_text(json.dumps(inp, ensure_ascii=False, indent=1), encoding='utf-8')
        item = {'type': t, 'group': reg.get(t, {}).get('group', ''), 'status': reg.get(t, {}).get('status', ''), 'frames': frames}
        try:
            run([sys.executable, str(SKILL / 'scripts/build_project.py'), '--input', str(d / 'input.json'), '--out', str(d / 'project')])
            run(['node', str(SKILL / 'scripts/render.mjs'), '--project', str(d / 'project'), '--output', str(d / 'stills'), '--frames', ','.join(map(str, frames))])
            # 正反 seek 校验：倒序再渲一遍，逐字节比对
            run(['node', str(SKILL / 'scripts/render.mjs'), '--project', str(d / 'project'), '--output', str(d / 'stills_rev'), '--frames', ','.join(map(str, reversed(frames)))])
            diff = [f for f in frames if (d / 'stills' / f'f{f:05d}.png').read_bytes() != (d / 'stills_rev' / f'f{f:05d}.png').read_bytes()]
            item['seek_exact'] = not diff
            if diff:
                item['seek_diff_frames'] = diff
            if not a.no_video:
                run(['node', str(SKILL / 'scripts/render.mjs'), '--project', str(d / 'project'), '--output', str(d / f'{t}.mp4'), '--from', '0', '--to', str(inp['frames'] - 1)])
            item['ok'] = True
        except Exception as e:
            item['ok'] = False
            item['error'] = str(e)[-1500:]
        results.append(item)
        print(json.dumps({k: v for k, v in item.items() if k != 'error'}, ensure_ascii=False), flush=True)
    (out / 'gallery.json').write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding='utf-8')
    # 总览图：每个效果一行，显示全部检查帧
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return
    rows = []
    for it in results:
        if not it.get('ok'):
            continue
        imgs = ''.join(f'<img src="data:image/png;base64,{base64.b64encode((out / it["type"] / "stills" / f"f{f:05d}.png").read_bytes()).decode()}">' for f in it['frames'])
        rows.append(f'<div class=r><div class=t><b>{it["type"]}</b><br>{it["group"]}</div>{imgs}</div>')
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 1600, 'height': 900})
        pg.set_content('<style>body{margin:0;background:#1b1b1b;color:#ddd;font:20px Helvetica}.r{display:flex;gap:8px;padding:8px;border-bottom:1px solid #333;align-items:flex-start}'
                       '.t{width:180px;flex:none}img{width:240px;display:block}</style>' + ''.join(rows))
        pg.wait_for_timeout(500)
        pg.screenshot(path=str(out / 'gallery.png'), full_page=True)
        b.close()


if __name__ == '__main__':
    main()
