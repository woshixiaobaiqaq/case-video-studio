#!/usr/bin/env python3
"""
物理级 PBR 3D 倒角拉丝金属汉字渲染引擎 (metal3d_text.py)
- 欧氏距离场 (cv2.distanceTransform) 3D 锋利 45° 斜切倒角法线贴图
- 合成商业摄影棚多柔光箱 HDRI 环境球 (MatCap) 镜面反射（冷钛银 titanium / 香槟铂金 champagne_gold）
- 水平金属拉丝微纹理 + 双光源镜面高光 + 多层 Z 轴暗铬 3D 厚侧面挤出
- 输出 2x 超采抗锯齿 RGBA PNG，彻底告别纯 CSS text-shadow 假偏移艺术字感

命令行用法：
  python3 metal3d_text.py --text "AI声纹裁判" --out title.png --preset titanium --size 152
  python3 metal3d_text.py --text "毒舌裁判" --out gold.png --preset champagne_gold --size 172
"""
from __future__ import annotations

import argparse
import math
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

SKILL_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_FONT_CANDIDATES = [
    SKILL_ROOT / "assets/fonts/SourceHanSansCN-Heavy.otf",
    SKILL_ROOT / "assets/fonts/SourceHanSansCN-Bold.otf",
    Path("/System/Library/Fonts/PingFang.ttc"),
    Path("/System/Library/Fonts/STHeiti Medium.ttc"),
    Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"),
]


def resolve_font(font_path: str | None = None) -> str:
    if font_path:
        p = Path(font_path).expanduser()
        if p.exists():
            return str(p)
        raise FileNotFoundError(f"指定字体不存在: {font_path}")
    for cand in DEFAULT_FONT_CANDIDATES:
        if cand.exists():
            return str(cand)
    raise FileNotFoundError("未找到可用的中文粗体字体，请通过 --font 传入 .ttf/.otf/.ttc 路径")


def _build_metal_env(size: int = 256, preset: str = "titanium") -> np.ndarray:
    """合成商业摄影棚多柔光箱金属反射环境球 (size x size x 3 float32 [0..1])。"""
    y, x = np.mgrid[-1:1:complex(size), -1:1:complex(size)].astype(np.float32)
    env = np.zeros((size, size, 3), dtype=np.float32)

    if preset == "titanium":
        band = (
            0.96 * np.exp(-((y + 0.62) / 0.28) ** 2)
            + 0.22 * np.exp(-((y + 0.12) / 0.16) ** 2)
            + 0.88 * np.exp(-((y - 0.16) / 0.14) ** 2)
            + 0.56 * np.exp(-((y - 0.66) / 0.30) ** 2)
        )
        diag = 0.42 * np.exp(-(((x * 0.65 + y * 0.75) + 0.25) / 0.22) ** 2)
        diag2 = 0.26 * np.exp(-(((x * 0.7 - y * 0.7) - 0.40) / 0.18) ** 2)
        lum = np.clip(0.24 + 0.68 * band + diag + diag2, 0.08, 1.35)
        env[..., 0] = lum * (0.94 + 0.06 * np.clip(-y, 0, 1))
        env[..., 1] = lum * 0.97
        env[..., 2] = lum * (1.03 + 0.08 * np.clip(y, 0, 1))
    else:
        # champagne_gold: 奢华拉丝香槟铂金
        band = (
            0.98 * np.exp(-((y + 0.60) / 0.28) ** 2)
            + 0.18 * np.exp(-((y + 0.10) / 0.15) ** 2)
            + 0.92 * np.exp(-((y - 0.18) / 0.14) ** 2)
            + 0.52 * np.exp(-((y - 0.68) / 0.30) ** 2)
        )
        diag = 0.45 * np.exp(-(((x * 0.65 + y * 0.75) + 0.22) / 0.22) ** 2)
        lum = np.clip(0.22 + 0.70 * band + diag, 0.08, 1.35)
        env[..., 0] = lum * 1.06
        env[..., 1] = lum * 0.94
        env[..., 2] = lum * 0.66

    return np.clip(env, 0.0, 1.25)


def render_metal_3d_text(
    text: str,
    font_path: str | None = None,
    font_size: int = 160,
    preset: str = "titanium",
    bevel_px: float = 3.5,
    extrude_depth: int = 8,
    letter_spacing: int = 12,
    supersample: int = 2,
) -> Image.Image:
    """渲染高精 RGBA 物理级 3D 倒角拉丝金属汉字图像（自动 2x 超采抗锯齿）。"""
    resolved_font = resolve_font(font_path)
    ss = max(1, int(supersample))
    fs = font_size * ss
    ls = letter_spacing * ss
    fnt = ImageFont.truetype(resolved_font, fs)

    d0 = ImageDraw.Draw(Image.new("L", (1, 1)))
    boxes = [d0.textbbox((0, 0), ch, font=fnt) for ch in text]
    widths = [max(1, b[2] - b[0]) for b in boxes]
    min_y = min(b[1] for b in boxes)
    max_y = max(b[3] for b in boxes)

    pad = int(max(60, font_size * 0.42) * ss)
    total_w = sum(widths) + ls * max(0, len(text) - 1) + 2 * pad
    total_h = (max_y - min_y) + 2 * pad

    mask_im = Image.new("L", (total_w, total_h), 0)
    dr = ImageDraw.Draw(mask_im)
    cx = pad
    for ch, b, cw in zip(text, boxes, widths):
        dr.text((cx - b[0], pad - min_y), ch, fill=255, font=fnt)
        cx += cw + ls

    alpha_f = np.asarray(mask_im, dtype=np.float32) / 255.0
    bin_mask = (alpha_f > 0.45).astype(np.uint8)

    # 1. 欧氏距离场构建“平整丝缎拉丝面 + 极细锋利镜面斜切倒角”
    dist = cv2.distanceTransform(bin_mask, cv2.DIST_L2, 5)
    bw = bevel_px * ss
    u = np.clip(dist / max(1.0, bw), 0.0, 1.0)
    height = (1.0 - (1.0 - u) ** 2.2) * (bw * 0.85)
    height = cv2.GaussianBlur(height, (0, 0), 0.55 * ss)

    # 2. 求 3D 表面法线
    gx = cv2.Sobel(height, cv2.CV_32F, 1, 0, ksize=3) * 0.28
    gy = cv2.Sobel(height, cv2.CV_32F, 0, 1, ksize=3) * 0.28
    nz = np.ones_like(gx, dtype=np.float32)
    inv_len = 1.0 / np.sqrt(gx * gx + gy * gy + nz * nz + 1e-8)
    nx, ny, nz = -gx * inv_len, -gy * inv_len, nz * inv_len

    # 3. 采样摄影棚环境反射球 + 丝缎平光过渡
    env = _build_metal_env(256, preset=preset)
    yy, xx = np.mgrid[0:total_h, 0:total_w].astype(np.float32)
    yn = (yy - total_h * 0.5) / max(1.0, total_h * 0.5)
    xn = (xx - total_w * 0.5) / max(1.0, total_w * 0.5)

    ex = np.clip((nx * 0.90 + xn * 0.28) * 0.5 + 0.5, 0.0, 1.0) * 255.0
    ey = np.clip((ny * 0.90 + yn * 0.55 + xn * 0.18) * 0.5 + 0.5, 0.0, 1.0) * 255.0
    face_rgb = cv2.remap(env, ex.astype(np.float32), ey.astype(np.float32), cv2.INTER_LINEAR)

    is_flat = np.clip((dist - bw * 0.9) / max(1.0, bw * 0.5), 0.0, 1.0)[..., None]
    if preset == "titanium":
        flat_grad = np.clip(0.88 - 0.26 * yn + 0.14 * np.sin((xn * 1.4 + yn * 0.9) * 2.2), 0.45, 1.08)
        flat_rgb = np.dstack([flat_grad * 0.93, flat_grad * 0.96, flat_grad * 1.02])
        face_rgb = face_rgb * (1.0 - is_flat * 0.68) + flat_rgb * (is_flat * 0.68)
    else:
        flat_grad = np.clip(0.92 - 0.24 * yn + 0.12 * np.sin((xn * 1.3 + yn * 0.8) * 2.1), 0.48, 1.10)
        flat_rgb = np.dstack([flat_grad * 1.05, flat_grad * 0.93, flat_grad * 0.62])
        face_rgb = face_rgb * (1.0 - is_flat * 0.65) + flat_rgb * (is_flat * 0.65)

    # 4. 水平金属拉丝微纹理
    rng = np.random.default_rng(42)
    brush_row = rng.normal(0.0, 0.035, (total_h, 1, 1)).astype(np.float32)
    brush_fine = rng.normal(0.0, 0.018, (total_h, total_w, 1)).astype(np.float32)
    brush_fine = cv2.GaussianBlur(brush_fine, (25, 1), 0)[..., None]
    face_rgb = face_rgb * (1.0 + brush_row + brush_fine)

    # 5. 双光源镜面高光与斜切亮边
    def spec(lx: float, ly: float, lz: float, power: float, strength: float) -> np.ndarray:
        L = np.array([lx, ly, lz], dtype=np.float32)
        L /= np.linalg.norm(L)
        H = L + np.array([0.0, 0.0, 1.0], dtype=np.float32)
        H /= np.linalg.norm(H)
        ndh = np.clip(nx * H[0] + ny * H[1] + nz * H[2], 0.0, 1.0)
        return (ndh ** power) * strength

    sp_main = spec(-0.42, -0.82, 0.52, 26.0, 0.72)
    sp_rim = spec(0.50, 0.70, 0.45, 20.0, 0.28)
    bevel_edge = np.exp(-((dist - bw * 0.42) / max(0.8, bw * 0.28)) ** 2) * np.clip(
        -ny * 0.75 - nx * 0.35 + 0.52, 0.0, 1.0
    )
    spec_col = (
        np.array([0.96, 0.99, 1.06], dtype=np.float32)
        if preset == "titanium"
        else np.array([1.08, 1.00, 0.80], dtype=np.float32)
    )
    face_rgb = face_rgb + (sp_main + sp_rim + bevel_edge * 0.48)[..., None] * spec_col

    # 6. 多层 Z 轴 3D 暗铬侧面挤出
    depth_px = extrude_depth * ss
    canvas_rgb = np.zeros((total_h, total_w, 3), dtype=np.float32)
    canvas_a = np.zeros((total_h, total_w), dtype=np.float32)

    ao = cv2.GaussianBlur(alpha_f, (0, 0), 10.0 * ss) * 0.48
    ao_shift = np.roll(np.roll(ao, int(depth_px * 0.9), axis=0), int(depth_px * 0.35), axis=1)
    canvas_a = np.maximum(canvas_a, ao_shift)

    steps = max(8, extrude_depth)
    for s_i in range(steps, 0, -1):
        frac = s_i / float(steps)
        dy = int(round(frac * depth_px * 0.82))
        dx = int(round(frac * depth_px * 0.24))
        sh_a = np.zeros_like(alpha_f)
        if dy < total_h and dx < total_w:
            sh_a[dy:, dx:] = alpha_f[: total_h - dy, : total_w - dx]
        side_lum = 0.14 + 0.24 * (1.0 - frac) + 0.12 * math.sin(frac * math.pi * 2.5)
        if preset == "titanium":
            side_col = np.array([side_lum * 0.90, side_lum * 0.96, side_lum * 1.08], dtype=np.float32)
        else:
            side_col = np.array([side_lum * 1.05, side_lum * 0.84, side_lum * 0.42], dtype=np.float32)
        out_a = sh_a + canvas_a * (1.0 - sh_a)
        nz_m = out_a > 1e-6
        canvas_rgb[nz_m] = (
            side_col * sh_a[nz_m, None] + canvas_rgb[nz_m] * canvas_a[nz_m, None] * (1.0 - sh_a[nz_m, None])
        ) / out_a[nz_m, None]
        canvas_a = out_a

    # 7. 正面金属字合成到挤出侧面之上
    out_a = alpha_f + canvas_a * (1.0 - alpha_f)
    nz_m = out_a > 1e-6
    canvas_rgb[nz_m] = (
        face_rgb[nz_m] * alpha_f[nz_m, None] + canvas_rgb[nz_m] * canvas_a[nz_m, None] * (1.0 - alpha_f[nz_m, None])
    ) / out_a[nz_m, None]
    canvas_a = out_a

    # 8. 细腻光学高光辉光
    hi = np.clip(face_rgb - 0.82, 0.0, 1.0) * alpha_f[..., None]
    bloom = cv2.GaussianBlur(hi, (0, 0), 9.0 * ss) * 0.45
    bloom_a = np.clip(bloom.max(axis=2) * 0.85, 0.0, 1.0)
    final_rgb = np.clip(canvas_rgb + bloom, 0.0, 1.0)
    final_a = np.clip(np.maximum(canvas_a, bloom_a), 0.0, 1.0)

    rgba = np.dstack([(final_rgb * 255.0).astype(np.uint8), (final_a * 255.0).astype(np.uint8)])
    pil_im = Image.fromarray(rgba)
    if ss > 1:
        pil_im = pil_im.resize((total_w // ss, total_h // ss), Image.LANCZOS)
    return pil_im


def main() -> int:
    ap = argparse.ArgumentParser(description="物理级 PBR 3D 倒角拉丝金属汉字生成器")
    ap.add_argument("--text", required=True, help="要渲染的中文或英文标题")
    ap.add_argument("--out", required=True, help="输出 RGBA PNG 路径")
    ap.add_argument("--preset", choices=["titanium", "champagne_gold"], default="titanium")
    ap.add_argument("--font", default=None, help="字体路径（默认自动寻找粗黑体）")
    ap.add_argument("--size", type=int, default=160, help="字号像素")
    ap.add_argument("--bevel", type=float, default=3.5, help="倒角宽度像素（推荐 3.2-3.6）")
    ap.add_argument("--extrude", type=int, default=8, help="3D 侧壁挤出深度像素（推荐 6-8）")
    ap.add_argument("--spacing", type=int, default=12, help="字距像素")
    args = ap.parse_args()

    out_path = Path(args.out).expanduser()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    im = render_metal_3d_text(
        args.text,
        font_path=args.font,
        font_size=args.size,
        preset=args.preset,
        bevel_px=args.bevel,
        extrude_depth=args.extrude,
        letter_spacing=args.spacing,
    )
    im.save(out_path)
    print(f"OK {out_path} {im.size}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
