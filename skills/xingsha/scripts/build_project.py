#!/usr/bin/env python3
"""星砂 xingsha 构建器：本案 input.json → 可渲染工程（plan.json + 素材帧 + 运行时）。

由一条基准案例 v04 的构建脚本通用化而来：取帧、裁切、组装逻辑不变，案例配置改为从 input.json 读取。
    python3 build_project.py --input <本案 input.json> --out <本案剪辑工程/run_vNN>
输出目录已存在时拒绝覆盖。需要系统 ffmpeg 与 Pillow。
"""
import argparse, json, shutil, subprocess, sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
VERSION = json.loads((SKILL / "package.json").read_text(encoding="utf-8"))["version"]
ELEMENT_TYPES = {'chrome', 'chapter', 'bubble', 'chip', 'numcard', 'bar', 'vcards', 'poster', 'stamp', 'pip', 'strike',
                 'timeline', 'bignum', 'poster12', 'matrix', 'button'}
# 1.2.0：效果库类型从 runtime/fx/registry.json 读取（含 1.1.0 的 explode3d / bars3d / globe3d / callout）
FX_REG = json.loads((SKILL / 'assets/runtime/fx/registry.json').read_text(encoding='utf-8'))['types']
ELEMENT_TYPES |= set(FX_REG)
REQUIRED_3D = {t: tuple(d.get('required', [])) for t, d in FX_REG.items()}
BACKGROUNDS = {'dots', 'black', 'magenta', 'cream', 'bars'}
# 2.0.0：画布默认横版 1920x1080；竖版 1080x1920 作为兼容保留（input.json 写 "canvas": "portrait"）
CANVASES = {'landscape': [1920, 1080], 'portrait': [1080, 1920]}
PORTRAIT_CROPS = {   # 竖版 1080x1920 源（顶部/底部常有烧录字）→ x,y,w,h, 输出 w,h
    'full': [172, 380, 736, 1080, 1080, 1584], 'band': [0, 540, 1080, 810, 1080, 810],
    'tall': [211, 330, 657, 1300, 470, 930], 'blur': [0, 0, 1080, 1920, 540, 960]}
LANDSCAPE_CROPS = {  # 横版 1920x1080 源 → x,y,w,h, 输出 w,h
    'full': [0, 0, 1920, 1080, 1920, 1080],      # 铺满全屏
    'half': [480, 0, 960, 1080, 960, 1080],      # 左右分屏的一半（取源画面中间）
    'window': [0, 0, 1920, 1080, 1280, 720],     # 缩小的窗口（配 border / radius）
    'blur': [0, 0, 1920, 1080, 960, 540]}        # 垫底虚化
DEFAULT_CROPS = {**PORTRAIT_CROPS, **LANDSCAPE_CROPS}   # 仅用于校验模式名；实际取值按画布选


def canvas_of(inp):
    c = inp.get('canvas', 'landscape')
    if isinstance(c, str):
        if c not in CANVASES: fail(f'canvas {c!r} 不在 {sorted(CANVASES)}')
        return list(CANVASES[c])
    if not (isinstance(c, list) and len(c) == 2 and all(isinstance(v, int) and v > 0 and v % 2 == 0 for v in c)): fail('canvas 写 "landscape"、"portrait" 或 [宽, 高]（偶数）')
    return c


INDEX = """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=__W__"><title>星砂 xingsha</title>
<link rel="icon" href="data:,"><link rel="stylesheet" href="runtime/style.css"></head><body><div id="root"><div id="bg"></div><div id="scenes" class="layer"></div><div id="shade"></div>
<div id="els" class="layer"></div><div id="cap"></div></div>
<svg width="0" height="0" style="position:absolute"><filter id="whip" x="-20%" y="0" width="140%" height="100%"><feGaussianBlur id="whipblur" stdDeviation="0 0"/></filter></svg>
<script src="runtime/engine.js"></script></body></html>
"""


def fail(msg):
    sys.exit('输入不合格: ' + msg)


def validate(inp, base):
    frames = inp['frames']; scenes = inp['scenes']
    if scenes[0]['f0'] != 0 or scenes[-1]['f1'] != frames: fail('镜头必须从 0 帧覆盖到 frames')
    for a, b in zip(scenes, scenes[1:]):
        if a['f1'] != b['f0']: fail(f"镜头不连续: {a['id']} → {b['id']}")
    ids = {s['id'] for s in scenes}
    for s in scenes:
        if s.get('bg', 'dots') not in BACKGROUNDS: fail(f"{s['id']} 背景 {s.get('bg')} 不在 {sorted(BACKGROUNDS)}")
        for m in s['media']:
            if m['kind'] == 'video' and m['asset'] not in inp['sources']: fail(f"{s['id']} 视频 {m['asset']} 未登记")
            if m['kind'] == 'image' and m['asset'] not in inp['images']: fail(f"{s['id']} 图片 {m['asset']} 未登记")
            if m['kind'] == 'video' and m['mode'] not in {**DEFAULT_CROPS, **inp.get('crops', {})}: fail(f"{s['id']} 裁切模式 {m['mode']} 未定义")
    for e in inp['elements']:
        if e['type'] not in ELEMENT_TYPES: fail(f"未知元素 {e['type']}")
        if "appearance" in e and e["appearance"] not in FX_REG.get(e["type"], {}).get("appearances", []):
            fail(f'{e["type"]} 不支持 appearance {e["appearance"]!r}')
        if e['type'] in ('bignum', 'poster12') and not all(k in e for k in ('num', 'unit')): fail('bignum 需要 num 与 unit')
        if e['type'] == 'pip' and not inp.get('icon'): fail('用了 pip 但没有 icon')
        if e['type'] in REQUIRED_3D and not all(k in e for k in REQUIRED_3D[e['type']]): fail(f"{e['type']} 需要字段 {REQUIRED_3D[e['type']]}")
        if e['type'] == 'bars3d' and not all('label' in b and 'v' in b for b in e['bars']): fail('bars3d 每根柱子需要 label 与 v')
        if e['type'] == 'globe3d' and not all('lat' in c and 'lon' in c and 'f' in c for c in e['cities']): fail('globe3d 每个城市需要 lat、lon、f')
    for k in inp.get('tags', {}):
        if k not in ids: fail(f'来源角标指向不存在的镜头 {k}')
    caps = sorted(inp['captions'], key=lambda c: c['f0'])
    for a, b in zip(caps, caps[1:]):
        if a['f1'] > b['f0']: fail(f"字幕重叠: {a['text']} / {b['text']}")
    for k, p in {**inp['sources'], **inp['images']}.items():
        if isinstance(p, str) and p.startswith('@testsrc:') and k in inp['images']: continue   # 2.4.0：测试彩条，构建时生成
        if not (base / p).exists(): fail(f'素材不存在 {k}: {p}')
    if inp.get('audio') and not (base / inp['audio']).exists(): fail('配音不存在: ' + inp['audio'])


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr[-3000:])


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--input', required=True); ap.add_argument('--out', required=True)
    a = ap.parse_args()
    src = Path(a.input).resolve(); base = src.parent; out = Path(a.out).resolve()
    inp = json.loads(src.read_text(encoding='utf-8'))
    if inp.get('schema') != 'xingsha-input/1': fail('schema 必须是 xingsha-input/1')
    validate(inp, base)
    if out.exists(): sys.exit(f'{out} 已存在，不覆盖；换新 run 号')
    from PIL import Image
    CW, CH = canvas_of(inp)
    crops = {**(LANDSCAPE_CROPS if CW >= CH else PORTRAIT_CROPS), **inp.get('crops', {})}
    for s in inp['scenes']:
        for m in s['media']:
            if m['kind'] == 'video' and not m.get('crop') and m['mode'] not in crops: fail(f"{s['id']} 裁切模式 {m['mode']} 在{'横版' if CW >= CH else '竖版'}画布下未定义")
    (out / 'assets/frames').mkdir(parents=True)
    for f in (SKILL / 'assets/fonts').iterdir():
        if f.is_file() and f.suffix.lower() in ('.otf', '.ttf', '.woff', '.woff2'):
            shutil.copy2(f, out / 'assets' / f.name)
    if inp.get('audio'): shutil.copy2(base / inp['audio'], out / 'assets/mix.wav')
    used = {m['asset'] for s in inp['scenes'] for m in s['media'] if m['kind'] == 'image'}
    # 1.2.0：效果元素引用的图片（字段 img / imgA / imgB / images）也拷进工程，运行时路径 assets/<键>.jpg
    for e in inp['elements']:
        for k in ('img', 'imgA', 'imgB'):
            if isinstance(e.get(k), str) and e[k] in inp['images']: used.add(e[k])
        for v in e.get('images', []) if isinstance(e.get('images'), list) else []:
            if v in inp['images']: used.add(v)
    def img_file(k):   # 2.4.0：images 的值写 "@testsrc:宽x高" 时用 ffmpeg 生成中性测试彩条（示例和演示用，正式片不要用）
        v = inp['images'][k]
        if isinstance(v, str) and v.startswith('@testsrc:'):
            w, hh = v.split(':', 1)[1].split('x'); t = out / 'assets' / f'_testsrc_{k}.png'
            if not t.exists(): run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', f'testsrc2=s={w}x{hh}', '-frames:v', '1', str(t)])
            return t
        return base / v
    sizes = {}
    for k in sorted(used):
        im = Image.open(img_file(k)).convert('RGB'); sizes[k] = im.size
        im.save(out / 'assets' / f'{k}.jpg', quality=93)
    ic = inp.get('icon')
    if ic:
        im = Image.open(img_file(ic['image']) if 'image' in ic else base / ic['path']).convert('RGB')
        if ic.get('crop'): im = im.crop(tuple(ic['crop']))
        im.resize((340, 340), Image.LANCZOS).save(out / 'assets/icon.png')
    plan_scenes = []
    for s in inp['scenes']:
        n = s['f1'] - s['f0']; media = []
        for j, m in enumerate(s['media']):
            m = dict(m)
            if m['kind'] == 'video':
                x, y, w, h, ow, oh = m.get('crop') or crops[m['mode']]
                if m.get('crop_y') is not None: y = m['crop_y']
                d = out / 'assets/frames' / f"{s['id']}_{j}"; d.mkdir()
                run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-ss', str(m['src_in']), '-i', str(base / inp['sources'][m['asset']]), '-frames:v', str(n),
                     '-vf', f'fps=30,crop={w}:{h}:{x}:{y},scale={ow}:{oh}:flags=lanczos', '-q:v', '2', str(d / '%05d.jpg')])
                got = len(list(d.glob('*.jpg')))
                if got < n: print(f"警告 {s['id']} 源帧不足 {got}/{n}，末帧冻结")
                m.update(dir=f"assets/frames/{s['id']}_{j}", count=got)
            else:
                m.update(src=f"assets/{m['asset']}.jpg", iw=sizes[m['asset']][0], ih=sizes[m['asset']][1])
            media.append(m)
        plan_scenes.append({**s, 'media': media})
    elements = list(inp['elements'])
    for s in inp['scenes']:
        if s['id'] in inp.get('tags', {}):
            elements.append(dict(type='tag', f0=s['f0'], f1=s['f1'], text='来源 ' + inp['tags'][s['id']], scene=s['id']))
    plan = dict(schema='xingsha-plan/1', style=f'xingsha@{VERSION}', canvas=[CW, CH], fps=30, frames=inp['frames'], scenes=plan_scenes,
                elements=elements, captions=inp['captions'], audio='assets/mix.wav' if inp.get('audio') else None, basis=inp.get('basis'))
    shutil.copytree(SKILL / 'assets/runtime', out / 'runtime')
    (out / 'index.html').write_text(INDEX.replace('__W__', str(CW)), encoding='utf-8')
    (out / 'plan.json').write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({'status': 'BUILD_OK', 'out': str(out), 'canvas': [CW, CH], 'scenes': len(plan_scenes), 'elements': len(elements)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
