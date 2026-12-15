#!/usr/bin/env python3
"""开头钩子合成（2.7.0）：按拍点表把 0–7 秒冲击开头合成成一段 1920×1080 视频。

一亿 2026-12-02 看 基准案例 v02 后：“我觉得后边我们每期视频都可以增加一个这样的结构在里面”；
2026-12-03：“可以的，这个可以增加进一亿包装版中”。写法见 references/opening-hooks.md。

为什么单独合成：运行时的视频媒体不支持 camera 推拉，开头的猛推、拉出、甩镜、人后大字都要逐帧算，
所以先在这里烘成一段视频，再作为 sources 里的一条素材放进 input.json；3D 冲击效果（shatter3d、megaNumber 等）
仍在 input.json 的 elements 里叠，碎屏要的整屏截图由本脚本的 still 输出。

用法：python3 scripts/opening_hook.py <拍点表.json> [--preview 目录]
拍点表字段见 references/opening-hooks.md“拍点表怎么写”：一拍（beat）= 一句口播，可由几个镜（shots）组成。不做镜头抖动（一亿 12-02：抖动看着难受）。
"""
import argparse, json, re, subprocess, sys
from pathlib import Path
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

SKILL = Path(__file__).resolve().parents[1]
FONT = str(SKILL / 'assets/fonts/SourceHanSansCN-Heavy.otf')
RAMP = [(0x96, 0xb5, 0xd8), (0xa9, 0xcd, 0xef), (0xa9, 0xd8, 0xde), (0xb7, 0xe1, 0xd1), (0xd4, 0xea, 0xd0)]   # 雾蓝→薄荷
IMG_EXT = {'.png', '.jpg', '.jpeg', '.webp'}
W = H = FPS = 0


def ez(p):                                            # ease-out cubic
    return 1 - (1 - min(1, max(0, p))) ** 3


def grab(path, t, n, rate):
    """从视频 t 秒起取 n 帧（rate>1 为快放），返回 BGR 帧数组；图片返回同一张重复 n 次。"""
    if path.suffix.lower() in IMG_EXT:
        im = cv2.imread(str(path), cv2.IMREAD_COLOR)
        if im is None: sys.exit(f'读不到图片 {path}')
        return [im] * n
    w, h = map(int, subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height',
                                    '-of', 'csv=p=0', str(path)], capture_output=True, text=True, check=True).stdout.strip().strip(',').split(',')[:2])
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(t), '-t', str(n / FPS * rate + .5), '-i', str(path),
                          '-vf', f'setpts=PTS/{rate},fps={FPS}', '-frames:v', str(n), '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'],
                         capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)
    if len(a) < n: sys.exit(f'{path.name} 从 {t}s 起只取到 {len(a)} 帧，要 {n} 帧：入点往前挪或减帧数')
    return list(a[:n])


def rect(img, cx, cy, w):
    """以源图 (cx,cy) 为中心、宽 w 像素的 16:9 区域放大到整个画布。"""
    ih, iw = img.shape[:2]; h = w * H / W
    cx = min(max(cx, w / 2), iw - w / 2); cy = min(max(cy, h / 2), ih - h / 2)
    m = np.array([[W / w, 0, -(cx - w / 2) * W / w], [0, W / w, -(cy - h / 2) * W / w]], np.float32)
    return cv2.warpAffine(img, m, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def whip(img, k):                                     # 横向甩镜拖影 k 像素
    k = int(k) | 1
    return img if k < 3 else cv2.blur(img, (k, 1))


_text_cache = {}
def text_layer(txt, size, cx, cy, scale=1.0):
    """渐变大字（思源 Heavy，雾蓝→薄荷）+ 柔和下投影，返回 (bgr, alpha, shadow)。"""
    key = (txt, int(size * scale), cx, cy)
    if key in _text_cache: return _text_cache[key]
    fz = ImageFont.truetype(FONT, max(8, int(size * scale))); im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
    b = d.textbbox((0, 0), txt, font=fz); d.text((cx - (b[0] + b[2]) / 2, cy - (b[1] + b[3]) / 2), txt, 255, font=fz)
    a = np.asarray(im, np.float32) / 255; xs = np.where(a.max(0) > 0)[0]
    x0, x1 = (xs[0], xs[-1]) if len(xs) else (0, W - 1)
    t = np.clip((np.arange(W) - x0) / max(1, x1 - x0), 0, .9999) * 4; i = t.astype(int); fr = (t - i)[:, None]
    R = np.array([tuple(min(255, c + 26) for c in r) for r in RAMP], np.float32)
    col = (R[i] * (1 - fr) + R[np.minimum(i + 1, 4)] * fr)[:, ::-1]
    out = (np.repeat(col[None], H, 0), a, cv2.GaussianBlur(np.roll(a, 10, 0), (0, 0), 16))
    if len(_text_cache) > 64: _text_cache.clear()
    _text_cache[key] = out
    return out


def put(img, tl, mask=None, op=1.0, shk=.75):
    bgr, a, sh = tl; m = 1 if mask is None else mask[..., None]
    out = img.astype(np.float32) * (1 - (sh * shk * op)[..., None] * m)
    k = a[..., None] * op * m
    return np.clip(out * (1 - k) + bgr * k, 0, 255).astype(np.uint8)


def sky_mask(img):
    """蓝天蒙版：天空处=1（字露出），人、树、物体处=0（字压在后面）。"""
    b, g, r = [img[..., i].astype(np.int16) for i in range(3)]
    m = ((b > r + 38) & (b > 140) & (b > g + 14)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    return cv2.GaussianBlur(m, (0, 0), 1.6).astype(np.float32) / 255


def grade(fr, g):
    if g is None: return fr
    if g == 'invert-mist':                            # 浅色网页反相成深底，线条变雾蓝
        v = np.clip((1 - fr.astype(np.float32) / 255).mean(2) * 1.5, 0, 1)[..., None]
        return np.clip(v * np.array([222, 200, 150], np.float32) * .95 + np.array([34, 26, 18], np.float32), 0, 255).astype(np.uint8)
    if g == 'dim': g = [.52, .40, .30]                 # 压暗偏冷，给大字让位（BGR 系数）
    return np.clip(fr * np.array(g, np.float32), 0, 255).astype(np.uint8)


def shot_frames(bt, base):
    n = int(bt['frames']); src = Path(bt['src']); src = src if src.is_absolute() else base / src
    if not src.exists(): sys.exit(f'镜 {bt.get("id")}：素材不存在 {src}')
    raw = grab(src, float(bt.get('t', 0)), n, float(bt.get('rate', 1.0)))
    ih, iw = raw[0].shape[:2]
    cam = bt.get('cam') or [[iw / 2, ih / 2, min(iw, ih * W / H)]] * 2
    c0, c1 = cam[0], cam[-1]; ef = int(bt.get('ease_frames', n))
    tx = bt.get('text'); out = []
    for f in range(n):
        p = ez(f / max(1, ef))
        fr = rect(raw[f], *[a + (b - a) * p for a, b in zip(c0, c1)])
        fr = grade(fr, bt.get('grade'))
        k = 0
        if bt.get('whip_in'): k = max(k, 120 * max(0, 1 - f / bt['whip_in']) ** 2)
        if bt.get('whip_out'): k = max(k, 120 * max(0, (f - (n - 1 - bt['whip_out'])) / bt['whip_out']) ** 2)
        fr = whip(fr, k)
        if tx:
            q = f - int(tx.get('delay', 0))
            if q >= 0:
                s = tx['str']
                if 'count' in tx:                     # {n} 从 0 数到 count
                    v = float(tx['count']) * ez(q / max(1, tx.get('count_frames', 12)))
                    dec = int(tx.get('decimals', 0)); s = s.replace('{n}', f'{v:.{dec}f}')
                pop, pf = float(tx.get('pop', 1.55)), int(tx.get('pop_frames', 7))
                sc = pop - (pop - 1) * ez(q / pf) if q < pf else 1 + float(tx.get('drift', .03)) * (q - pf) / max(1, n - pf)
                mask = None
                if tx.get('behind') == 'sky':
                    mask = sky_mask(fr)
                    for x0, y0, x1, y1 in tx.get('keep', []): mask[y0:y1, x0:x1] = 1
                fr = put(fr, text_layer(s, tx.get('size', 300), tx.get('x', W // 2), tx.get('y', H // 2), sc), mask, op=min(1, (q + 1) / 3))
        out.append(fr)
    return out


def main():
    global W, H, FPS
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('spec'); ap.add_argument('--preview', help='另存每拍首、中、末三帧 JPG 到这个目录')
    a = ap.parse_args()
    sp = Path(a.spec).resolve(); spec = json.loads(sp.read_text()); base = sp.parent
    W, H = spec.get('size', [1920, 1080]); FPS = int(spec.get('fps', 30))
    shots = spec['shots']
    if any('shake' in bt for bt in shots): print('提醒：不做镜头抖动（一亿 12-02），shake 字段被忽略', file=sys.stderr)
    out = Path(spec['out']); out = out if out.is_absolute() else base / out; out.parent.mkdir(parents=True, exist_ok=True)
    frames, report, beats, f0 = [], [], {}, 0
    for i, bt in enumerate(shots):
        fr = shot_frames(bt, base); frames += fr
        report.append({'id': bt.get('id', str(i + 1)), 'beat': bt.get('beat', i + 1), 'f0': f0, 'f1': f0 + len(fr)})
        b = beats.setdefault(str(bt.get('beat', i + 1)), [f0, f0]); b[1] = f0 + len(fr)
        if bt.get('still'):
            st = Path(bt['still']); st = st if st.is_absolute() else base / st
            cv2.imwrite(str(st), fr[-1], [cv2.IMWRITE_JPEG_QUALITY, 95]); report[-1]['still'] = str(st)
        if a.preview:
            pd = Path(a.preview); pd.mkdir(parents=True, exist_ok=True)
            for tag, j in (('a', 0), ('b', len(fr) // 2), ('c', len(fr) - 1)):
                cv2.imwrite(str(pd / f'{report[-1]["id"]}_{tag}.jpg'), fr[j], [cv2.IMWRITE_JPEG_QUALITY, 88])
        f0 += len(fr)
    if f0 / FPS > 8.5: print(f'提醒：开头 {f0 / FPS:.1f} 秒，超过 7 秒左右的目标', file=sys.stderr)
    if len(beats) < 3: print('提醒：开头少于 3 拍，信息密度不够', file=sys.stderr)
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                          '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', str(out)], stdin=subprocess.PIPE)
    for fr in frames: p.stdin.write(fr.tobytes())
    p.stdin.close(); p.wait()
    if p.returncode: sys.exit('ffmpeg 写出失败')
    bl = [{'beat': k, 'f0': v[0], 'f1': v[1], 't0': round(v[0] / FPS, 3), 't1': round(v[1] / FPS, 3)} for k, v in beats.items()]
    print(json.dumps({'out': str(out), 'frames': f0, 'seconds': round(f0 / FPS, 3), 'beats': bl, 'shots': report}, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
