#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""检查本案 input.json：写错的参数直接报错，不符合横版视觉规范和使用规则的地方给出提醒。构建之前先跑一遍。
    python3 scripts/check_input.py <input.json> [--strict]
错误（不改构建不过或画面必坏）：未知效果、和近 3 期重复效果超过 3 个、前两个动画不是 A 档（配置了案例根目录 cases_root 时才查）、缺必填参数、帧号越界、镜头不连续、字幕重叠、引用了没登记的图片或素材。
提醒（规范问题，按需改）：写了英文或颜色字段、用了旧件、叠加用了带底板的卡片、效果压到字幕区、一个镜头两个主角、整屏效果过多、开头 7 秒没有真实素材等。
--strict：有提醒也返回非零。输出一段 JSON，最后一行是结论。
"""
import argparse, json, sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
REG = json.loads((SKILL / 'assets/runtime/fx/registry.json').read_text(encoding='utf-8'))['types']
LEGACY = {'chrome', 'chapter', 'bubble', 'chip', 'numcard', 'bar', 'vcards', 'poster', 'stamp', 'tag', 'pip', 'strike',
          'timeline', 'bignum', 'poster12', 'matrix', 'button'}
CANVASES = {'landscape': (1920, 1080), 'portrait': (1080, 1920)}
COLOR_KEYS = {'color', 'colors', 'hotColor', 'coreColor', 'labelColor', 'chipColor', 'lineColor', 'ramp', 'peakColor', 'tint2', 'valueColor', 'rimColor', 'edge', 'ink', 'paper', 'body', 'frame'}
CAP_TOP, CAP_BOT = 940, 1040


def hexy(v):
    if isinstance(v, str): return v.startswith('#') or v.startswith('0x')
    if isinstance(v, (list, tuple)): return any(hexy(x) for x in v)
    if isinstance(v, dict): return any(hexy(x) for x in v.values())
    return False


def color_keys(o, path=''):
    if isinstance(o, dict):
        for k, v in o.items():
            if k in COLOR_KEYS and hexy(v): yield path + k
            yield from color_keys(v, path + k + '.')
    elif isinstance(o, list):
        for i, v in enumerate(o): yield from color_keys(v, f'{path}[{i}].')
SMALL = {'readout', 'callout'}                       # 不算“主角”的标注类
HOOK_FX = {'shatter3d', 'tileFlip', 'horizonText'}   # 2.7.0 开头钩子：底下有开头视频在动时可用
BANNED_FX = {'megaNumber': '一亿 2026-12-03：“现在这种3D大数字不太好看，以后都不要用这个”'}
FPS = 30


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('input'); ap.add_argument('--strict', action='store_true')
    a = ap.parse_args()
    src = Path(a.input).resolve(); base = src.parent
    inp = json.loads(src.read_text(encoding='utf-8'))
    err, warn = [], []
    E, Wn = err.append, warn.append

    if inp.get('schema') not in ('yiyi-packaging-input/1', 'xingsha-input/1'): E('schema 必须是 yiyi-packaging-input/1（旧的 xingsha-input/1 仍兼容）')
    cv = inp.get('canvas', 'landscape')
    CW, CH = CANVASES[cv] if isinstance(cv, str) and cv in CANVASES else (tuple(cv) if isinstance(cv, list) and len(cv) == 2 else (None, None))
    if CW is None: E(f'canvas 写 "landscape"、"portrait" 或 [宽, 高]，现在是 {cv!r}'); CW, CH = 1920, 1080
    land = CW > CH
    st = inp.get('style')   # 2.9.0 一亿风格矩阵
    if st is not None:
        mx = {m['id']: m for m in json.loads((Path(__file__).resolve().parent.parent / 'styles/matrix.json').read_text(encoding='utf-8'))['styles']}
        if st not in mx: E(f'style 写风格 ID（styles/matrix.json），现在是 {st!r}')
        else:
            m = mx[st]
            if '本 Skill' not in m.get('engine', ''): E(f'{m["name"]} 不走本 Skill 构建，改用{m["engine"].replace("插件里另一个 Skill：", "插件 Skill ")}')
            if m.get('canvas') == 'portrait' and land: Wn(f'{m["name"]} 是竖版风格，canvas 应写 "portrait"')
            if m.get('status') == '备用': Wn(f'{m["name"]} 是备用风格，确认是负责人点名要用的')
    frames = inp.get('frames', 0)
    scenes = inp.get('scenes', []); els = inp.get('elements', []); caps = inp.get('captions', [])
    images = inp.get('images', {}); sources = inp.get('sources', {})

    # 素材
    for k, p in {**sources, **images}.items():
        if isinstance(p, str) and not p.startswith('@testsrc:') and not (base / p).exists(): E(f'素材不存在 {k}: {p}')

    # 镜头
    if not scenes: E('没有镜头 scenes')
    else:
        if scenes[0].get('f0') != 0 or scenes[-1].get('f1') != frames: E(f'镜头必须从 0 帧连续覆盖到 frames={frames}')
        for x, y in zip(scenes, scenes[1:]):
            if x['f1'] != y['f0']: E(f"镜头不连续：{x['id']} 到 {x['f1']}，{y['id']} 从 {y['f0']} 开始")
        for s in scenes:
            for m in s.get('media', []):
                if m.get('kind') == 'video' and m.get('asset') not in sources: E(f"{s['id']} 的视频 {m.get('asset')} 没登记在 sources")
                if m.get('kind') == 'image' and m.get('asset') not in images: E(f"{s['id']} 的图片 {m.get('asset')} 没登记在 images")
            if land and s.get('capY') not in (None,) and not (900 <= s.get('capY', 968) <= 1000): Wn(f"{s['id']} 的 capY={s.get('capY')}，横版字幕常用 968")
            # 2.6.0 账号底：垫底亮度统一、截图做成白卡（一亿 2026-11-30）
            ms = s.get('media', [])
            for m in ms:
                fl = m.get('filter', '') or ''
                if 'blur' in fl:
                    import re as _re
                    b = _re.search(r'brightness\(([\d.]+)\)', fl)
                    if not b or not (0.34 <= float(b.group(1)) <= 0.42): Wn(f"{s['id']}：垫底虚化亮度 {b.group(1) if b else '没写'}，统一在 .34–.42；直接写 \"backdrop\": true 用默认档")
                if (m.get('card') or m.get('backdrop')) and not land: Wn(f"{s['id']}：card / backdrop 只在横版生效")
            has_bd = any(m.get('backdrop') or m.get('card') or 'blur' in (m.get('filter') or '') for m in ms)
            for m in ms:
                bx = m.get('box')
                if land and m.get('kind') == 'image' and not m.get('card') and isinstance(bx, list) and len(bx) == 4 and bx[2] < CW and bx[3] < CH and not has_bd:
                    Wn(f"{s['id']}：图片 {m.get('asset')} 没铺满又没垫底；截图/网页/新闻写 \"card\": true（自身虚化垫底 + 圆角白卡投影）")

    # 字幕
    cs = sorted(caps, key=lambda c: c['f0'])
    for x, y in zip(cs, cs[1:]):
        if x['f1'] > y['f0']: E(f"字幕重叠：「{x['text']}」/「{y['text']}」")
    for c in cs:
        if len(c['text']) > 20: Wn(f"字幕超过 20 个字，可能出框：「{c['text']}」")

    # 效果
    def scene_of(f):
        return next((s for s in scenes if s['f0'] <= f < s['f1']), None)
    main_by_scene, standalone, total = {}, 0, 0
    for i, e in enumerate(els):
        t = e.get('type'); tag = f'elements[{i}] {t}'
        if t in LEGACY:
            Wn(f'{tag}：旧件，不符合现行审美（金属字、彩色胶囊、英文、章节卡等），横版新案请从效果库选'); continue
        if t not in REG: E(f'{tag}：未知效果。可用的见 references/fx-params.md'); continue
        d = REG[t]
        miss = [k for k in ['f0', 'f1'] + d.get('required', []) if k not in e]
        if miss: E(f'{tag}：缺必填参数 {miss}')
        f0, f1 = e.get('f0', 0), e.get('f1', 0)
        if not (0 <= f0 < f1 <= frames): E(f'{tag}：帧号要满足 0 ≤ f0 < f1 ≤ frames，现在 f0={f0} f1={f1} frames={frames}')
        if 'appearance' in e and e['appearance'] not in d.get('appearances', []): E(f"{tag}：不支持 appearance {e['appearance']!r}")
        for k in ('img', 'imgA', 'imgB'):
            if isinstance(e.get(k), str) and e[k] not in images: E(f'{tag}：{k}={e[k]!r} 没登记在 images')
        # 规范提醒
        def has_en(o):
            if isinstance(o, dict): return any(k == 'en' or k.endswith('En') or has_en(v) for k, v in o.items())
            if isinstance(o, list): return any(has_en(v) for v in o)
            return False
        if has_en(e): Wn(f'{tag}：写了英文字段（en），不会显示，可以删掉')
        ck = sorted(set(color_keys({k: v for k, v in e.items() if k != 'type'})))
        if ck: Wn(f'{tag}：写了颜色字段 {ck}，会盖掉默认的香槟金配色；新案不要写')
        if e.get('labelA') or e.get('labelB'): Wn(f'{tag}：labelA / labelB（“之前/之后”）只是复述口播，不要写')
        if t in BANNED_FX: E(f'{tag}：{t} 已停用（{BANNED_FX[t]}），讲数据换别的效果')
        if t == 'callout':
            for j, it in enumerate(e.get('items', [])):
                if land and CAP_TOP - 30 < it.get('ly', 0) < CAP_BOT: Wn(f'{tag}：items[{j}] 的文字 ly={it.get("ly")} 压进字幕区，收到 900 以内')
        if t in ('callout', 'readout'):
            s0 = scene_of(f0)
            for m in (s0 or {}).get('media', []):
                if m.get('kind') == 'image' and len(m.get('camera', [])) > 1 and any(f0 <= k[0] <= f1 for k in m['camera']):
                    Wn(f'{tag}：它的位置是画布坐标，但镜头 {s0["id"]} 在它出现期间推拉，指的点会漂；让镜头先推完再出标注')
        if t == 'glassCard' and e.get('appearance') == 'pastel-overlay': Wn(f'{tag}：叠在素材上的字不要底板，改用 readout')
        if t == 'callout' and len(e.get('items', [])) > 3: Wn(f'{tag}：一次最多 3 条标注')
        if all(k in e for k in ('x', 'y', 'w', 'h')):
            x, y, w, h = e['x'], e['y'], e['w'], e['h']
            full = (x, y, w, h) == (0, 0, CW, CH)
            if x < 0 or y < 0 or x + w > CW or y + h > CH: Wn(f'{tag}：框 {[x, y, w, h]} 超出画布 {CW}×{CH}')
            if land and not full and y + h > 940 and t not in ('callout',): Wn(f'{tag}：框的下沿到了 {y + h}，压进字幕区（940–1040）')
        # 主角与整屏
        total += 1
        s = scene_of(f0)
        if s is None: continue
        if t not in SMALL:
            main_by_scene.setdefault(s['id'], []).append((f0, f1, t))
            if not s.get('media'): standalone += 1
        if f0 < 7 * FPS and (not s.get('media') or t not in SMALL | HOOK_FX):
            Wn(f'{tag}：开头 7 秒应以真实动态素材为主，只叠标注或开头冲击效果（{"、".join(sorted(HOOK_FX))}），见 references/opening-hooks.md')
    for sid, lst in main_by_scene.items():
        for j, (a0, a1, ta) in enumerate(lst):
            for b0, b1, tb in lst[j + 1:]:
                if a0 < b1 and b0 < a1: Wn(f'镜头 {sid}：{ta} 和 {tb} 同时出现，一个画面只放一个主角')
    if total and standalone * 3 > total: Wn(f'整屏单独出现的效果 {standalone} 个，超过全片效果 {total} 个的三分之一；多和素材结合')
    if frames and total and frames / FPS / total > 12: Wn(f'全片 {frames / FPS:.0f} 秒只有 {total} 个效果，参考每 6–10 秒一个')
    if frames and total and frames / FPS / total < 5: Wn(f'全片 {frames / FPS:.0f} 秒放了 {total} 个效果，平均不到 5 秒一个，偏密；参考每 6–10 秒一个')
    op = [s for s in scenes if s['f0'] < 7 * FPS]
    if op and not any(m.get('kind') == 'video' for s in op for m in s.get('media', [])):
        Wn('开头 7 秒没有视频素材（只有图片或空镜头）；开头应是真实动态画面，截图可以但要配推拉，最好用实拍或录屏')
    # 2.7.0 开头钩子：每期 0–7 秒至少 3 拍，要有重点花字或冲击效果（一亿 2026-12-02/03）
    if land and scenes:
        nb = len([s for s in scenes if s['f0'] < 7 * FPS])
        if nb < 3: Wn(f'开头 7 秒只有 {nb} 个镜头；每期要做 3–4 拍的冲击开头（一拍一句口播、一个满屏画面），见 references/opening-hooks.md')
        if not any(e.get('f0', 1e9) < 7 * FPS for e in els):
            Wn('开头 7 秒没有叠任何效果；要有重点花字或冲击效果（大字已用 opening_hook.py 烘进开头视频的可忽略）')

    # 2.4.3 效果轮换：和近 3 期重复 ≤3 个、前两个动画用 A 档（见 scripts/fx_usage.py）
    try:
        sys.path.insert(0, str(SKILL / 'scripts')); import fx_usage
        root = fx_usage.DEFAULT_ROOT
        case = src.relative_to(root).parts[0] if root and root in src.parents else None
        if case:
            ue, _ = fx_usage.check(inp, root, case, before=src.stat().st_mtime)
            for m in ue: E(m)
    except Exception as ex:
        Wn(f'效果轮换检查没跑成：{ex}')

    # 2.8.0 PR 插件动效层
    if inp.get('prmotion'):
        try:
            sys.path.insert(0, str(SKILL / 'scripts')); import prmotion_build
            pe, pw = prmotion_build.validate(inp, base)
            err += pe; warn += pw
        except Exception as ex:
            E(f'prmotion 检查没跑成：{ex}')

    ok = not err and not (a.strict and warn)
    print(json.dumps({'input': str(src), 'canvas': [CW, CH], 'errors': err, 'warnings': warn}, ensure_ascii=False, indent=1))
    print('CHECK_FAIL' if err else ('CHECK_WARN' if warn else 'CHECK_OK'))
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
