#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PR 插件动效层（2.8.0）：input.json 的 "prmotion" 段 → 工程里的 prmotion.json + prm/ 序列帧 + runtime/prmotion.js。

动效库来自三套商业 PR 预设包（文中记作 A 包、B 包、C 包；C 包动态文字只作参考），2026-12-02/03 拆成可调用的库：
  关键帧动作（presets.json）解析成纯数据随插件分发；涂鸦、现成媒体、胶片/光斑叠层要从 B 包原件现解，素材不随插件分发，
  需要你自己有这套素材包，在插件配置 pr_asset_root 或环境变量 YIYI_PR_ASSET_ROOT 里填它的根目录（里面有“04 包装元素”“07 效果素材”）。
  prmotion/presets.json   关键帧动作 3424 个（转场/文字进出/推拉/分屏/叠加风格），按 用途 usage + 动作标签 tags 挑
  prmotion/elements.json  发光涂鸦 250 个（B 包 AE 模板自带透明素材），按语义 tag 挑
  prmotion/media.json     现成媒体 266 个（光斑粒子、界面/霓虹/社交图标、HUD 几何、故障线、深色动态底），按 idx 点名
  prmotion/dispatch.json  调度层：口播意图 → 用途/标签 的对照

build_project.py 发现 input.json 里有 "prmotion" 时自动调用 build()；单独用：
  python3 scripts/prmotion_build.py --input <input.json> --resolve     # 只挑，打印落点表（写设计卡用），不构建
  python3 scripts/prmotion_build.py --catalog                          # 重写 references/pr-motion-catalog.md

挑选是确定性的（同一份 input 每次挑出同一批），同一片里同一个预设、同一个涂鸦不重复，转场尽量不重复同一套。
硬规则（一亿 2026-12-02/03）：不用抖动（shake）、反相、色相；所有预设去掉模糊轨；整帧/画面层转场必须四角始终盖住画面
（不露黑、不用 3D 翻转/裁切/擦除）；涂鸦画满后停住再收，到切镜就收。
"""
import argparse, hashlib, io, json, math, os, shutil, subprocess, sys, zipfile
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
LIBDIR = SKILL / 'prmotion'
def _asset_root():
    """B 包素材根目录：环境变量 YIYI_PR_ASSET_ROOT 优先，其次插件配置 pr_asset_root；都没有就只用关键帧动作。"""
    r = os.environ.get('YIYI_PR_ASSET_ROOT')
    if not r:
        try:
            sys.path.insert(0, str(SKILL.parent.parent / 'lib'))
            import studio_config
            r = studio_config.load().get('pr_asset_root')
        except Exception:
            r = None
    return Path(r).expanduser() if r else Path('/nonexistent-pr-asset-root')


AISHI = _asset_root()
FPS, W, H = 30, 1920, 1080
AVOID = {'shake', 'invert', 'hue'}            # 抖动看着难受，不要；反相/色相在浅色画面上闪黑、变怪色
LIGHT = {'bright': 0.5, 'contrast': 0.5}      # 带亮度的转场减半：原预设亮度 ×2 在浅色画面上会冲成全白
MINT, MIST, INK = '#b8f2dc', '#cfe6ff', '#0f5a5a'
TINTS = {'mint': MINT, 'mist': MIST, 'ink': INK}
LEVELS = {'frame', 'scene', 'media'}
LAYER_KINDS = {'recframe', 'vhs', 'grade', 'pframe', 'callout', 'lower', 'bubble', 'letterbox', 'el', 'ktext'}
EL_TYPES = {'burst', 'circle', 'underline', 'typing', 'check', 'cross', 'spinner', 'wave'}
OVERLAYS = {   # 素材包自带的 1080p 叠加素材（路径相对 B 包根目录，第一级目录名用通配），秒数，序列帧尺寸
    'film_lines': ('03 *调色预设合集/旧胶片/素材勿动/Old film 1.mov', 9.0, '1280:720'),
    'film_dust': ('03 *调色预设合集/旧胶片/素材勿动/Dust Overlay 1.mov', 2.28, '1280:720'),
    'bokeh': ('07 效果素材/唯美光斑/唯美光斑 11.mov', 10.0, '960:540'),
}
DEFAULTS = {'letterbox': '801f4b977f', 'bubble_in': '51d1e40330'}   # 电影黑条（宽屏）；评论气泡反弹进
TYPES = {'cut', 'enter', 'exit', 'preset', 'text', 'doodle', 'media', 'overlay', 'layer'}

_LIB = None


def lib():
    global _LIB
    if _LIB is None:
        p = json.loads((LIBDIR / 'presets.json').read_text(encoding='utf-8'))
        E = json.loads((LIBDIR / 'elements.json').read_text(encoding='utf-8'))
        M = json.loads((LIBDIR / 'media.json').read_text(encoding='utf-8'))
        _LIB = dict(P=p['presets'], alias=p['alias'], E={e['id']: e for e in E}, EIDX={e['idx']: e['id'] for e in E},
                    M={m['idx']: m for m in M}, etags=sorted({e['tag'] for e in E}),
                    ptags=sorted({t for v in p['presets'].values() for t in v['tags']}),
                    usages=sorted({v['usage'] for v in p['presets'].values()}))
    return _LIB


def preset(pid):
    L = lib(); pid = L['alias'].get(pid, pid)
    return L['P'].get(pid)


def entries(inp):
    pm = inp.get('prmotion')
    if pm is None: return [], {}
    if isinstance(pm, list): return pm, {}
    return pm.get('items', []), pm


def _h(s): return hashlib.md5(s.encode()).hexdigest()


# ---------------------------------------------------------------- 检查
def validate(inp, base=None):
    """返回 (errors, warnings)。check_input.py 和 build_project.py 都调它。"""
    err, warn = [], []
    items, opts = entries(inp)
    if not items: return err, warn
    L = lib(); frames = inp.get('frames', 0)
    scenes = {s['id']: s for s in inp.get('scenes', [])}
    for i, e in enumerate(items):
        t = e.get('type'); tag = f'prmotion[{i}] {t}'
        if t not in TYPES: err.append(f'{tag}：type 只能是 {sorted(TYPES)}'); continue
        f0 = e.get('at', e.get('f0'))
        if not isinstance(f0, (int, float)) or not 0 <= f0 <= frames: err.append(f'{tag}：at/f0 要在 0–{frames} 帧之间'); continue
        if 'f1' in e and not (f0 < e['f1'] <= frames): err.append(f'{tag}：f1 要大于 f0 且不超过 {frames}')
        for k in ('want', 'avoid'):
            bad = [w for w in e.get(k, []) if w not in L['ptags']]
            if bad: err.append(f'{tag}：{k} 里的标签 {bad} 不存在，可用 {L["ptags"]}')
        if set(e.get('want', [])) & AVOID: err.append(f'{tag}：want 里有 {sorted(set(e["want"]) & AVOID)}，不用抖动/反相/色相')
        for k in ('preset', 'in', 'out'):
            v = e.get(k)
            if isinstance(v, str) and v != 'auto':
                p = preset(v)
                if not p: err.append(f'{tag}：预设 {v} 不在库里')
                elif set(p['tags']) & AVOID:
                    bad_ = set(p['tags']) & AVOID
                    if 'shake' in bad_ and {'tx', 'ty', 'rot'} & set(p['tracks']) <= set(e.get('drop', [])): bad_.discard('shake')   # 位移/旋转都丢掉就不抖了
                    if bad_: err.append(f'{tag}：预设 {v}（{p["name"]}）带 {sorted(bad_)}，不用（只借曲线时用 drop 丢掉 tx/ty/rot）')
        lv = e.get('level', 'frame')
        if t in ('cut', 'enter', 'exit', 'preset'):
            if lv not in LEVELS: err.append(f'{tag}：level 只能是 {sorted(LEVELS)}')
            if t == 'preset' and not e.get('preset'): err.append(f'{tag}：要写 preset')
            if t != 'preset' and not e.get('want') and not e.get('preset'): err.append(f'{tag}：写 want（动作标签）或 preset')
            for k in ('from', 'to', 'scene'):
                if e.get(k) and e[k] not in scenes: err.append(f'{tag}：{k} 镜头 {e[k]} 不存在')
            if lv in ('scene', 'media') and t == 'cut' and not (e.get('from') or e.get('to')): err.append(f'{tag}：画面层/演示窗转场要写 from/to 镜头')
            if lv in ('scene', 'media') and t in ('enter', 'exit', 'preset') and not e.get('scene'): err.append(f'{tag}：画面层/演示窗要写 scene')
            if lv == 'media' and not isinstance(e.get('index'), int): err.append(f'{tag}：演示窗要写 index（镜头里第几个素材，从 0 数）')
        if t == 'text':
            if not e.get('text') or 'f1' not in e: err.append(f'{tag}：要写 text 和 f1')
            if e.get('style', 'name') not in ('name', 'key', 'film'): err.append(f'{tag}：style 只能是 name/key/film')
        if t == 'doodle':
            if e.get('pick') is None and e.get('tag') not in L['etags']: err.append(f'{tag}：tag {e.get("tag")!r} 不存在，可用 {L["etags"]}')
            if e.get('pick') is not None and e['pick'] not in L['EIDX']: err.append(f'{tag}：pick {e["pick"]} 不在涂鸦库')
            if not all(isinstance(e.get(k), (int, float)) for k in ('x', 'y', 'w')): err.append(f'{tag}：要写 x、y（中心点）和 w（宽）')
        if t == 'media':
            if e.get('idx') not in L['M']: err.append(f'{tag}：idx {e.get("idx")!r} 不在现成媒体库（见 references/pr-motion-catalog.md）')
            if 'f1' not in e: err.append(f'{tag}：要写 f1')
            if ('x' in e) != ('w' in e): err.append(f'{tag}：x/y/w 要一起写；都不写 = 整帧')
        if t == 'overlay':
            if e.get('name') not in OVERLAYS: err.append(f'{tag}：name 只能是 {sorted(OVERLAYS)}')
            if 'f1' not in e: err.append(f'{tag}：要写 f1')
        if t == 'layer':
            if e.get('kind') not in LAYER_KINDS: err.append(f'{tag}：kind 只能是 {sorted(LAYER_KINDS)}')
            if 'f1' not in e: err.append(f'{tag}：要写 f1')
            if e.get('kind') == 'el' and e.get('el') not in EL_TYPES: err.append(f'{tag}：el 只能是 {sorted(EL_TYPES)}')
            if e.get('kind') == 'pframe' and (e.get('scene') not in scenes or not isinstance(e.get('index'), int)): err.append(f'{tag}：画框要写 scene 和 index')
            if e.get('kind') == 'callout' and not all(k in e for k in ('anchor', 'elbow', 'end', 'text')): err.append(f'{tag}：标注线要写 anchor/elbow/end/text')
            if e.get('kind') == 'ktext' and not e.get('lines'): err.append(f'{tag}：ktext 要写 lines')
        if t in ('doodle', 'media', 'text', 'layer') and e.get('kind') != 'grade':
            y = e.get('y', 0) or 0
            if 930 <= y <= 1040: warn.append(f'{tag}：y={y} 压到字幕区（940–1040）')
    if (any(e.get('type') in ('doodle', 'media') for e in items)) and not AISHI.exists():
        err.append('用了 doodle/media，但没配置素材包目录：在插件配置 pr_asset_root 或环境变量 YIYI_PR_ASSET_ROOT 填 B 包根目录')
    # 一屏一个主角：涂鸦/现成媒体元素时间不重叠
    def _end(f):
        return min([sc['f1'] for sc in inp.get('scenes', []) if sc['f0'] <= f < sc['f1']] or [frames])
    spans = sorted((e.get('at', e.get('f0', 0)), min(e.get('f1', e.get('at', 0) + 75), _end(e.get('at', e.get('f0', 0)))), i) for i, e in enumerate(items)
                   if e.get('type') == 'doodle' or (e.get('type') == 'media' and 'x' in e))
    for (a0, a1, i), (b0, b1, j) in zip(spans, spans[1:]):
        if b0 < a1 - 15: warn.append(f'prmotion[{i}] 和 prmotion[{j}]：两个画面元素同时在屏上（{a0}–{a1} / {b0}），一屏一个主角')
    return err, warn


# ---------------------------------------------------------------- 挑选
class Picker:
    def __init__(self, salt=''):
        self.usedP, self.usedCat, self.usedE, self.salt = set(), set(), set(), salt

    def pick(self, usage, want=(), role=None, maxf=24, salt='', pair=False, avoid=(), cover=False):
        P = lib()['P']; bad = AVOID | set(avoid)

        def ok(p): return not (set(p['tags']) & bad)

        def cands(w, new_cat):
            return [p for p in P.values() if p['usage'] == usage and ok(p) and set(w) <= set(p['tags'])
                    and 4 <= p['frames'] <= maxf and (role is None or p.get('role') == role)
                    and (not pair or (p.get('pair') and P[p['pair']]['frames'] <= maxf and ok(P[p['pair']])))
                    and p['id'] not in self.usedP and (not new_cat or p['category'] not in self.usedCat) and set(p['tags']) - {'blur'}
                    and (not cover or (covers(p) and (not pair or covers(P[p['pair']]))))]
        w = tuple(want)
        c = cands(w, True) or cands(w, False) or cands(w[:1], True) or cands(w[:1], False)
        if not c: raise ValueError(f'整库里挑不出：用途 {usage} 标签 {list(w)} role={role}')
        p = sorted(c, key=lambda p: _h(p['id'] + self.salt + salt))[0]
        self.usedP.add(p['id']); self.usedCat.add(p['category'])
        if p.get('pair'): self.usedP.add(p['pair'])
        return p['id']

    def element(self, tag, salt):
        E = lib()['E']
        c = [e for e in E.values() if e['tag'] == tag and e['id'] not in self.usedE]
        if not c: raise ValueError(f'涂鸦 {tag} 已经用完（同一片不重复），换个 tag')
        e = sorted(c, key=lambda e: _h(e['id'] + self.salt + salt))[0]
        self.usedE.add(e['id']); return e


def _at(T, k, f, base):
    ks = T.get(k)
    if not ks: return base
    if f <= ks[0][0]: return ks[0][1]
    for (a0, v0, _), (a1, v1, _) in zip(ks, ks[1:]):
        if a0 <= f <= a1: return v0 + (v1 - v0) * ((f - a0) / (a1 - a0) if a1 > a0 else 1)
    return ks[-1][1]


def covers(p):
    """整帧/画面层转场：逐帧检查画面四角始终被盖住（不露底下的黑），不透明度不低于 0.6，不带 3D 翻转/裁切/擦除/倾斜。"""
    T = p['tracks']
    if set(T) & {'rotX', 'rotY', 'clipL', 'clipR', 'clipT', 'clipB', 'wipe', 'skew'}: return False
    for f in range(0, int(p['frames']) + 1):
        s, r, tx, ty, op = _at(T, 'scale', f, 1), math.radians(_at(T, 'rot', f, 0)), _at(T, 'tx', f, 0), _at(T, 'ty', f, 0), _at(T, 'opacity', f, 1)
        if op < 0.6 or s <= 0: return False
        for px, py in ((0, 0), (W, 0), (0, H), (W, H)):
            dx, dy = px - W / 2 - tx, py - H / 2 - ty
            qx = (math.cos(-r) * dx - math.sin(-r) * dy) / s + W / 2
            qy = (math.sin(-r) * dx + math.cos(-r) * dy) / s + H / 2
            if not (-1 <= qx <= W + 1 and -1 <= qy <= H + 1): return False
    return True


# ---------------------------------------------------------------- 素材现解
def _member_bytes(mogrt, member):
    z = zipfile.ZipFile(mogrt)
    return zipfile.ZipFile(io.BytesIO(z.read('project.aegraphic'))).read(member)


def extract_element(el, out, color, ink=False, pad=0.03):
    """涂鸦解成 jpg 序列：原片 RGB 是黑的、形状在透明通道里，用透明度当形状着色，模糊副本 screen 叠回做光晕。
    亮色：黑底亮线，screen 叠；ink：白底深线，multiply 叠在浅色画面上。只裁元素覆盖到的区域。"""
    import numpy as np
    from PIL import Image
    out.mkdir(parents=True, exist_ok=True)
    tmp = out / '_src.mov'; tmp.write_bytes(_member_bytes(AISHI / el['source'], el['member']))
    Wd, Hd = el['size']; x0, y0, x1, y1 = el['bbox'] or [0, 0, 1, 1]
    cx0, cy0 = max(0, int((x0 - pad) * Wd) // 2 * 2), max(0, int((y0 - pad) * Hd) // 2 * 2)
    cx1, cy1 = min(Wd, -(-int((x1 + pad) * Wd) // 2) * 2), min(Hd, -(-int((y1 + pad) * Hd) // 2) * 2)
    r, g, b = (int(color[i:i + 2], 16) / 255 for i in (1, 3, 5))
    if ink: r, g, b = 1 - r, 1 - g, 1 - b
    fc = (f"[0:v]crop={cx1 - cx0}:{cy1 - cy0}:{cx0}:{cy0},format=rgba,alphaextract,format=rgb24,"
          f"colorchannelmixer=rr={r}:gg={g}:bb={b},split[a][b];[b]gblur=sigma=7,colorchannelmixer=rr=0.9:gg=0.9:bb=0.9[g];[a][g]blend=all_mode=screen"
          + (',negate' if ink else ''))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(tmp), '-filter_complex', fc, '-q:v', '3', str(out / '%05d.jpg')], check=True)
    tmp.unlink()
    fs = sorted(out.glob('*.jpg'))
    cov = []
    for fp in fs:   # 每帧亮度覆盖，找画得最满的一帧（停在那里）
        a = np.asarray(Image.open(fp).convert('L').resize((96, 54)), dtype=float)
        cov.append(float((((255 - a) if ink else a) > 60).mean()))
    meta = dict(id=el['id'], frames=len(fs), crop=[cx0, cy0, cx1, cy1], size=[Wd, Hd], bbox=el['bbox'], color=color, ink=ink, peak=int(np.argmax(cov)))
    (out / 'meta.json').write_text(json.dumps(meta))
    return meta


def extract_media(m, out, tint=None, crush=0.13, crop=True, max_w=1920, dur=None):
    """现成媒体解成 jpg 序列（黑底，screen 叠）：预览的深灰底压成纯黑，tint 转灰再乘目标色，crop 只留元素所在区域。"""
    import numpy as np
    src = AISHI / m['rel']; Wd, Hd = m['w'], m['h']
    out.mkdir(parents=True, exist_ok=True)
    box = [0, 0, Wd, Hd]
    if crop:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(src), '-vf', f'fps=6,scale={Wd}:{Hd},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
        a = np.frombuffer(raw, np.uint8).reshape(-1, Hd, Wd).max(axis=0)
        ys, xs = np.where(a > 255 * crush + 25)
        if len(xs):
            pad = int(0.04 * max(Wd, Hd))
            box = [int(v) for v in (max(0, xs.min() - pad) // 2 * 2, max(0, ys.min() - pad) // 2 * 2, min(Wd, xs.max() + pad) // 2 * 2, min(Hd, ys.max() + pad) // 2 * 2)]
    vf = [f'crop={box[2] - box[0]}:{box[3] - box[1]}:{box[0]}:{box[1]}']
    if crush: vf.append(f'colorlevels=rimin={crush}:gimin={crush}:bimin={crush}')
    if tint:
        r, g, b = (int(tint[i:i + 2], 16) / 255 for i in (1, 3, 5))
        vf += ['format=gray', 'format=rgb24', f'colorchannelmixer=rr={r}:gg={g}:bb={b}']
    if box[2] - box[0] > max_w: vf.append(f'scale={max_w}:-2')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src)] + (['-t', str(dur)] if dur else []) +
                   ['-vf', ','.join(vf) + ',fps=30', '-q:v', '3', str(out / '%05d.jpg')], check=True)
    meta = dict(idx=m['idx'], frames=len(list(out.glob('*.jpg'))), crop=box, size=[Wd, Hd], tint=tint)
    (out / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False))
    return meta


def _overlay_path(rel):
    hits = sorted(AISHI.glob(rel))
    if not hits: raise FileNotFoundError(f'素材包里找不到 {rel}（素材包目录 {AISHI}）')
    return hits[0]


def extract_overlay(name, out):
    rel, dur, size = OVERLAYS[name]
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(_overlay_path(rel)), '-t', str(dur), '-vf', f'fps=30,scale={size}', '-q:v', '4', str(out / '%05d.jpg')], check=True)
    meta = dict(name=name, frames=len(list(out.glob('*.jpg'))))
    (out / 'meta.json').write_text(json.dumps(meta))
    return meta


def cached(cache, name, fn):
    d = cache / name
    if (d / 'meta.json').exists(): return d, json.loads((d / 'meta.json').read_text())
    if d.exists(): shutil.rmtree(d)
    return d, fn(d)


# ---------------------------------------------------------------- 解析
def resolve(inp, cache=None):
    """把 prmotion 段解成运行时 items + 用到的预设 + 落点表。cache=None 时不现解素材（只挑，供 --resolve）。"""
    items, opts = entries(inp)
    pk = Picker(str(opts.get('salt', '')))
    scenes = inp['scenes']
    ITEMS, USED, CARD, ASSETS = [], {}, [], {}

    def use(pid):
        p = preset(pid); USED[p['id']] = p; return p['id']

    def nf(pid): return preset(pid)['frames']

    def name(pid): return preset(pid)['name'].split('/', 1)[-1]

    def scene_end(f):
        s = [sc['f1'] for sc in scenes if sc['f0'] <= f < sc['f1']]
        return s[0] if s else inp['frames']

    def fx_item(pid, start, level, scene=None, index=None, **kw):
        pid = use(pid); f1 = start + nf(pid) / kw.get('speed', 1) + 1
        it = dict(preset=pid, start=start, f0=start, f1=f1, **kw)
        if 'bright' in preset(pid)['tracks'] and 'amp' not in kw: it['amp'] = LIGHT
        if level == 'frame': ITEMS.append(dict(kind='frame', **it))
        elif level == 'scene': ITEMS.append(dict(kind='scene', scene=scene, **it))
        else: ITEMS.append(dict(kind='media', scene=scene, index=index, **it))

    LV = {'frame': '整帧', 'scene': '画面层', 'media': '演示窗'}
    for i, e in enumerate(items):
        t = e['type']; at = e.get('at', e.get('f0')); line, why = e.get('line', ''), e.get('why', '')
        salt = f'{i}:{at}'
        if t == 'cut':
            lv = e.get('level', 'frame'); cover = lv != 'media'
            if e.get('preset'):
                o = preset(e['preset'])['id']; i_ = preset(o).get('pair')
                if preset(o).get('role') == 'in': o, i_ = i_, o
            else:
                o = pk.pick('transition', e.get('want', ()), role='out', pair=True, salt=salt, cover=cover, avoid=e.get('avoid', ()), maxf=e.get('maxf', 24))
                i_ = preset(o)['pair']
            used = []
            if o and e.get('out', True):
                fx_item(o, at - nf(o), lv, e.get('from'), e.get('index')); ITEMS[-1]['f1'] = at; used.append(o)
            if i_ and e.get('in', True):
                fx_item(i_, at, lv, e.get('to'), e.get('index')); used.append(i_)
            CARD.append((at, line, f"转场（{'+'.join(e.get('want', [])) or '点名'}）", ' + '.join(f'`{p}` {name(p)}' for p in used), LV[lv], why))
        elif t in ('enter', 'exit'):
            lv = e.get('level', 'frame'); role = 'in' if t == 'enter' else 'out'
            pid = preset(e['preset'])['id'] if e.get('preset') else pk.pick(e.get('usage', 'transition'), e.get('want', ()), role=role, salt=salt,
                                                                            cover=lv != 'media', avoid=e.get('avoid', ()), maxf=e.get('maxf', 24))
            start = at if t == 'enter' else at - nf(pid)
            fx_item(pid, start, lv, e.get('scene'), e.get('index'))
            if t == 'exit': ITEMS[-1]['f1'] = at
            CARD.append((at, line, f"{'进场' if t == 'enter' else '出场'}（{'+'.join(e.get('want', [])) or '点名'}）", f'`{pid}` {name(pid)}', LV[lv], why))
        elif t == 'preset':
            lv = e.get('level', 'frame')
            kw = {k: e[k] for k in ('drop', 'amp', 'speed') if k in e}
            fx_item(e['preset'], at, lv, e.get('scene'), e.get('index'), **kw)
            if 'f1' in e: ITEMS[-1]['f1'] = e['f1']
            CARD.append((at, line, '点名预设', f"`{preset(e['preset'])['id']}` {name(e['preset'])}", LV[lv], why))
        elif t == 'text':
            tin, tout = e.get('in', 'auto'), e.get('out', 'auto')
            if tin == 'auto':
                tin = pk.pick('text_anim', e.get('want', ()), role='in', pair=True, salt=salt, avoid=tuple(e.get('avoid', ())) + ('spin',))
                if tout == 'auto': tout = preset(tin)['pair']
            if tout == 'auto':
                tout = pk.pick('text_anim', (), role='out', salt=salt + 'o', avoid=('spin',))
            it = dict(kind='text', f0=at, f1=e['f1'], text=e['text'], sub=e.get('sub'), x=e.get('x', 80), y=e.get('y', 690), size=e.get('size', 92),
                      style=e.get('style', 'name'), align=e.get('align', 'left'))
            sp = e.get('speed', 2.0)
            if tin: it.update({'in': use(tin), 'inSpeed': e.get('inSpeed', sp)}); it.update({'inAmp': e['inAmp']} if 'inAmp' in e else {})
            if tout: it.update({'out': use(tout), 'outSpeed': e.get('outSpeed', sp)})
            ITEMS.append(it)
            CARD.append((at, line, f"文字·{it['style']}「{e['text']}」", ' + '.join(f'`{p}` {name(p)}' for p in (tin, tout) if p), '文字层', why))
        elif t == 'doodle':
            el = lib()['E'][lib()['EIDX'][e['pick']]] if e.get('pick') is not None else pk.element(e['tag'], salt)
            pk.usedE.add(el['id'])
            ink = bool(e.get('ink'))
            col = INK if ink else TINTS.get(e.get('color'), e.get('color')) or (MINT if len(pk.usedE) % 2 else MIST)
            nm = f"el_{el['id']}_{col[1:]}{'_ink' if ink else ''}"
            if cache is None:
                CARD.append((at, line, f"涂鸦·{el['label']}", '', '画面元素', f"{el['name']} #{el['idx']}" + (f'；{why}' if why else ''))); continue
            d, m = cached(cache, nm, lambda d: extract_element(el, d, col, ink))
            ASSETS[nm] = d
            Wd, Hd = m['size']; bx0, by0, bx1, by1 = m['bbox']; cx0, cy0, cx1, cy1 = m['crop']
            s = e['w'] / ((bx1 - bx0) * Wd)
            left0, top0 = e['x'] - (bx0 + bx1) / 2 * Wd * s, e['y'] - (by0 + by1) / 2 * Hd * s
            n = m['frames']; speed = e.get('speed', 0.6 if n < 40 else 1.0)   # AE 原片太快（最短 0.3 秒），放慢
            hold = e.get('hold', 40)                                          # 画满后停约 1.3 秒
            f1 = min(at + int(n / speed) + hold, e.get('f1', 10 ** 9), scene_end(at))   # 到切镜就收
            ITEMS.append(dict(kind='seq', f0=at, f1=f1, dir=f'prm/{nm}', count=n, once=True, speed=speed, holdAt=m['peak'], holdLen=hold,
                              box=[round(left0 + cx0 * s), round(top0 + cy0 * s), round((cx1 - cx0) * s), round((cy1 - cy0) * s)],
                              blend='multiply' if ink else 'screen', inFrames=1, outFrames=5))
            CARD.append((at, line, f"涂鸦·{el['label']}", '', '画面元素' + ('（深色线）' if ink else ''), f"{el['name']} #{el['idx']}" + (f'；{why}' if why else '')))
        elif t == 'media':
            m = lib()['M'][e['idx']]; full = 'x' not in e
            tint = e.get('tint', 'mint' if m['tier'] != 'A' else None)
            tint = TINTS.get(tint, tint)
            nm = f"md_{m['id']}_{(tint or 'orig').strip('#')}{'_full' if full else ''}"
            if cache is None:
                CARD.append((at, line, f"现成媒体·{m['label']}", '', '整帧叠层' if full else '画面元素', f"{m['rel']}" + (f'；{why}' if why else ''))); continue
            loop = e.get('loop', False)
            d, meta = cached(cache, nm, lambda d: extract_media(m, d, tint=tint, crush=0 if m['tier'] == 'A' else 0.13, crop=not full,
                                                               dur=None if loop or m['tier'] != 'A' else min(m.get('dur') or 99, (e['f1'] - at) / FPS + 0.5)))
            ASSETS[nm] = d
            it = dict(kind='seq', f0=at, f1=e['f1'], dir=f'prm/{nm}', count=meta['frames'], once=not loop, blend='screen',
                      opacity=e.get('opacity', 1.0), inFrames=e.get('inFrames', 6), outFrames=e.get('outFrames', 8))
            if not full:
                x0, y0, x1, y1 = meta['crop']; s = e['w'] / (x1 - x0)
                it['box'] = [round(e['x'] - e['w'] / 2), round(e['y'] - (y1 - y0) * s / 2), round(e['w']), round((y1 - y0) * s)]
            ITEMS.append(it)
            CARD.append((at, line, f"现成媒体·{m['label']}", '', '整帧叠层' if full else '画面元素', f"{m['rel']}" + (f'；{why}' if why else '')))
        elif t == 'overlay':
            nm = e['name']
            if cache is not None:
                d, meta = cached(cache, nm, lambda d: extract_overlay(nm, d)); ASSETS[nm] = d
                it = dict(kind='seq', f0=at, f1=e['f1'], dir=f'prm/{nm}', count=meta['frames'], blend=e.get('blend', 'screen'),
                          opacity=e.get('opacity', 0.85 if nm == 'bokeh' else 0.6), inFrames=e.get('inFrames', 10), outFrames=e.get('outFrames', 10),
                          offset=e.get('offset', 0))
                if nm == 'bokeh': it['filter'] = e.get('filter', 'hue-rotate(-25deg) saturate(.8)')   # 光斑转雾蓝
                if e.get('scene'): it['scene'] = e['scene']
                ITEMS.append(it)
            CARD.append((at, line, f'叠加素材·{nm}', '', f"{e.get('scene') or '整帧'}", why))
        elif t == 'layer':
            k = e['kind']
            it = {kk: v for kk, v in e.items() if kk not in ('type', 'at', 'line', 'why', 'el')}
            it.update(kind=k, f0=at)
            if k == 'el': it['type'] = e['el']
            if k == 'letterbox': it['preset'] = use(e.get('preset', DEFAULTS['letterbox'])); it.setdefault('inFrames', 10); it.setdefault('outFrames', 10)
            if k == 'bubble': it['in'] = use(e.get('in', DEFAULTS['bubble_in'])); it.setdefault('inSpeed', 1.6)
            if k == 'text': raise ValueError('文字用 type=text')
            ITEMS.append(it)
            CARD.append((at, line, f'图层·{k}', '', '叠层', why))
    presets = {}
    for pid, p in USED.items():
        q = {kk: p[kk] for kk in ('id', 'name', 'frames', 'static')}
        q['tracks'] = {kk: v for kk, v in p['tracks'].items() if kk != 'blur'}   # 一亿 12-02：所有预设去掉模糊轨
        presets[pid] = q
    return dict(schema='pr-motion-items/0.1', presets=presets, items=ITEMS), CARD, ASSETS


def card_md(card):
    L = ['| 帧 | 口播 | 动效 | 预设（id 原名） | 作用对象 | 为什么 |', '|---|---|---|---|---|---|']
    for f, line, what, p, tg, why in sorted(card, key=lambda r: r[0]):
        L.append(f'| {f} ({f / FPS:.1f}s) | {line} | {what} | {p} | {tg} | {why} |')
    return '\n'.join(L) + '\n'


def build(inp, base, out):
    """build_project.py 调：写 out/prmotion.json、out/prm/、out/prmotion_落点表.md，index.html 挂 prmotion.js。"""
    err, _ = validate(inp, base)
    if err: raise SystemExit('prmotion 检查不过：\n' + '\n'.join(err))
    cache = base / '.prm_cache'
    pm, card, assets = resolve(inp, cache)
    (out / 'prm').mkdir(exist_ok=True)
    for nm, d in assets.items():
        dst = out / 'prm' / nm
        if not dst.exists(): shutil.copytree(d, dst, ignore=shutil.ignore_patterns('meta.json', '_src.mov'))
    (out / 'prmotion.json').write_text(json.dumps(pm, ensure_ascii=False), encoding='utf-8')
    (out / 'prmotion_落点表.md').write_text(card_md(card), encoding='utf-8')
    idx = out / 'index.html'; h = idx.read_text(encoding='utf-8')
    h = h.replace('<script src="runtime/engine.js"></script>', '<script src="runtime/engine.js"></script><script src="runtime/prmotion.js"></script>')
    assert 'prmotion.js' in h
    idx.write_text(h, encoding='utf-8')
    return dict(items=len(pm['items']), presets=len(pm['presets']), assets=len(assets))


# ---------------------------------------------------------------- 目录
def catalog():
    import collections
    L = lib(); P = L['P']
    safe = [p for p in P.values() if not (set(p['tags']) & AVOID) and set(p['tags']) - {'blur'}]
    out = ['# PR 插件动效库目录（自动生成：`python3 scripts/prmotion_build.py --catalog`，勿手改）', '',
           f"- 关键帧动作：库里 {len(P)} 个，能直接挑的 {len(safe)} 个（去掉抖动、反相、色相和只有模糊的）",
           f"- 发光涂鸦：{len(L['E'])} 个，{len(L['etags'])} 类语义", f"- 现成媒体：{len(L['M'])} 个", '',
           '## 关键帧动作：用途 × 动作标签（可挑数量）', '',
           '`cut`/`enter`/`exit` 用 `want` 写标签，`text` 的进出从 text_anim 里挑。标签：push 平移、zoom_in 推近、zoom_out 拉远、spin 旋转、'
           'flip3d 3D 翻转、skew 倾斜、wipe 擦除、clip 裁切、fade 淡、flash 亮度、rgb 色差、sat 饱和度、blur 带模糊（播放时丢）、dir_* 方向。', '',
           '| 用途 usage | 可挑 | 进/出 | 主要标签 |', '|---|---|---|---|']
    by = collections.defaultdict(list)
    for p in safe: by[p['usage']].append(p)
    for u, ps in sorted(by.items(), key=lambda kv: -len(kv[1])):
        tc = collections.Counter(t for p in ps for t in p['tags'])
        rc = collections.Counter(p.get('role') for p in ps)
        out.append(f"| {u} | {len(ps)} | 进 {rc['in']} / 出 {rc['out']} | " + '、'.join(f'{t} {c}' for t, c in tc.most_common(12)) + ' |')
    out += ['', '## 发光涂鸦：语义 tag（个数）', '', '`doodle` 写 `tag` 自动挑没用过的；想要某一个写 `pick`（序号）。', '',
            '| tag | 个数 | 例子（序号 名字） |', '|---|---|---|']
    byt = collections.defaultdict(list)
    for e in L['E'].values(): byt[e['tag']].append(e)
    for t, es in sorted(byt.items(), key=lambda kv: -len(kv[1])):
        out.append(f"| {t} | {len(es)} | " + '；'.join(f"{e['idx']} {e['label']}" for e in sorted(es, key=lambda e: e['idx'])[:6]) + ' |')
    out += ['', '## 现成媒体：idx', '', '`media` 写 `idx`；写 x/y/w 是画面元素（只裁元素区域），不写是整帧叠。默认着色薄荷，光斑粒子默认原色。', '',
            '| idx | 名字 | 用途 | 来源 |', '|---|---|---|---|']
    for m in sorted(L['M'].values(), key=lambda m: (m['pick'], m['idx'])):
        if m['pick'] in ('hud', 'glitch_overlay') and not m['idx'].endswith(('0', '5')): continue
        out.append(f"| {m['idx']} | {m['label']} | {m['use']} | {m['rel']} |")
    out += ['', 'HUD 几何 hud0–hud87、故障线 glitch0–glitch47 每 5 个列一个，全部可用。', '']
    (SKILL / 'references/pr-motion-catalog.md').write_text('\n'.join(out), encoding='utf-8')
    print('wrote references/pr-motion-catalog.md')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--input'); ap.add_argument('--resolve', action='store_true'); ap.add_argument('--catalog', action='store_true')
    a = ap.parse_args()
    if a.catalog: return catalog()
    inp = json.loads(Path(a.input).read_text(encoding='utf-8'))
    err, warn = validate(inp, Path(a.input).resolve().parent)
    for m in err: print('错误', m)
    for m in warn: print('提醒', m)
    if err: sys.exit(1)
    pm, card, _ = resolve(inp, None)
    print(card_md(card))
    print(json.dumps({'presets': len(pm['presets']), 'card_rows': len(card)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
