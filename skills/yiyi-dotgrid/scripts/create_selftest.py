#!/usr/bin/env python3
"""Create an isolated, neutral diagnostic input; never reads existing case media."""
from __future__ import annotations

import argparse
import json
import math
import struct
import zlib
from pathlib import Path

from validate_input import run, sha, validate


def _chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)


def _png(path, width, height, rows):
    raw = b"".join(b"\0" + bytes(row) for row in rows)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
                     + _chunk(b"IDAT", zlib.compress(raw, 6)) + _chunk(b"IEND", b""))


def neutral_image(path, variant=0, foreground=False):
    """Pure-Python raster geometry, including a real transparent foreground."""
    width, height = 1440, 1080
    palette = [(45, 104, 155, 255), (193, 91, 58, 255), (45, 134, 109, 255),
               (123, 91, 158, 255), (175, 127, 42, 255), (50, 132, 155, 255),
               (155, 79, 105, 255)]
    ink = palette[variant % len(palette)]
    background = (0, 0, 0, 0) if foreground else (238, 243, 242, 255)
    rows = [bytearray(bytes(background) * width) for _ in range(height)]

    def rectangle(x, y, w, h, color):
        x, y, w, h = map(int, (x, y, w, h))
        left, right = max(0, x), min(width, x + w)
        if right <= left:
            return
        bar = bytes(color) * (right - left)
        for yy in range(max(0, y), min(height, y + h)):
            rows[yy][left * 4:right * 4] = bar

    def circle(cx, cy, radius, color):
        for yy in range(max(0, cy - radius), min(height, cy + radius + 1)):
            half = int(math.sqrt(max(0, radius * radius - (yy - cy) ** 2)))
            rectangle(cx - half, yy, 2 * half + 1, 1, color)

    if foreground:
        # Abstract geometric bust: transparent surround and an opaque subject.
        circle(1040, 430, 115, ink)
        rectangle(895, 550, 290, 420, ink)
        rectangle(840, 650, 400, 220, ink)
        circle(1005, 409, 12, (250, 246, 223, 255))
        circle(1077, 409, 12, (250, 246, 223, 255))
    else:
        rectangle(80, 70, 1280, 120, ink)
        rectangle(115, 104, 590 + variant * 28, 18, (250, 250, 243, 255))
        rectangle(115, 142, 350, 12, (218, 233, 235, 255))
        for n in range(6):
            rectangle(100, 260 + n * 110, 1240, 72, (255, 255, 250, 255))
            rectangle(130, 280 + n * 110, 30, 30, ink)
            rectangle(190, 280 + n * 110, 390 + (n % 3) * 150, 13, (95, 108, 113, 255))
            rectangle(190, 306 + n * 110, 740 - (n % 3) * 90, 9, (169, 184, 187, 255))
        rectangle(90, 975, 1260, 4, ink)
        # Variant-specific bar count gives each neutral slot a visible identity.
        for n in range(variant + 1):
            rectangle(1050 + n * 32, 1000, 18, 25, ink)
    _png(path, width, height, rows)


def _audio(path, seconds, frequency=220, loudness=.08):
    run(["ffmpeg", "-v", "error", "-nostdin", "-f", "lavfi", "-i",
         f"sine=frequency={frequency}:sample_rate=48000:duration={seconds}",
         "-af", f"volume={loudness}", "-ac", "2", "-c:a", "pcm_s16le", str(path)])


def _video(path):
    run(["ffmpeg", "-v", "error", "-nostdin", "-f", "lavfi", "-i",
         "testsrc2=size=1440x1080:rate=30:duration=10", "-an", "-c:v", "libx264",
         "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p", str(path)])


def _asset(path, kind):
    return {"kind": kind, "path": str(Path("media") / path.name), "sha256": sha(path)}


def _track(identifier, path, start, end, volume=1, source_in=0, fade_in=.08, fade_out=.12):
    return dict(id=identifier, path=str(Path("media") / path.name), sha256=sha(path),
                source_in=source_in, start_frame=start, end_frame=end, volume=volume,
                fade_in=fade_in, fade_out=fade_out)


def _media(slot, asset, crop=None, source_in=0):
    return dict(slot=slot, asset=asset, source_in=source_in, crop=crop or [0, 0, 1440, 1080])


def create(output, mode):
    import templates

    output = Path(output).expanduser().absolute()
    if output.exists():
        raise ValueError(f"output must be a new directory; already exists: {output}")
    output.mkdir(parents=True, exist_ok=False)
    media_dir = output / "media"
    media_dir.mkdir()
    images = {}
    for index, name in enumerate(("main", "a", "b", "c", "d", "e", "f", "avatar", "screen")):
        image = media_dir / f"neutral-{name}.png"
        neutral_image(image, index % 7)
        images[name] = image
    foreground = media_dir / "neutral-foreground.png"
    neutral_image(foreground, 2, foreground=True)
    images["foreground"] = foreground
    assets = {name: _asset(path, "image") for name, path in images.items()}
    catalog = {entry["id"]: entry for entry in templates.CATALOG}
    total = 420 if mode == "sample" else 34 * 60
    tone, chime = media_dir / "neutral-tone.wav", media_dir / "neutral-chime.wav"
    _audio(tone, total / 30, 220, .045)
    _audio(chime, 2, 880, .12)
    plan = dict(schema_version="yiyi-dotgrid/1", task_id=f"diagnostic-{mode}",
                title=["点阵代码版诊断", "中性素材 · 非正式案例"], fps=30, frames=total,
                diagnostic=True, assets=assets,
                audio=[_track("neutral-bed", tone, 0, total, .6, fade_in=.3, fade_out=.4),
                       _track("neutral-cue", chime, 120, 180, .65)],
                scenes=[], captions=[], flowers=[])

    if mode == "sample":
        movie = media_dir / "neutral-moving.mp4"
        _video(movie)
        assets["moving"] = _asset(movie, "video")
        specs = [("V02", 0, 120, "moving", 0), ("V14", 120, 270, "main", 0),
                 ("V15", 270, 420, "moving", 4)]
        for index, (template, start, end, asset, source_in) in enumerate(specs):
            extras = [_media(slot, slot) for slot in catalog[template]["required_slots"] if slot != "main"]
            scene = dict(id=f"sample-{index + 1}", start_frame=start, end_frame=end,
                         template=template, data=templates.example_data(template),
                         media=[_media("main", asset, source_in=source_in)] + extras,
                         camera=[], highlights=[], transition=["fade", "slide", "wipe"][index])
            if index == 1:
                scene["camera"] = [{"at_frame": 0, "rect": [0, 0, 1440, 1080]},
                                   {"at_frame": 110, "rect": [170, 140, 1120, 840]}]
                scene["highlights"] = [{"rect": [185, 495, 705, 45], "start_frame": 25, "end_frame": 140}]
            plan["scenes"].append(scene)
        captions = [(0, 120, "先比较两组中性条件"), (120, 195, "再对静态资料进行聚焦"),
                    (195, 270, "标记与源图使用同一变换"), (270, 345, "最后用流程串起三个步骤"),
                    (345, 420, "所有声音均为诊断测试音")]
        for index, (start, end, text) in enumerate(captions):
            plan["captions"].append(dict(id=f"c{index + 1}", text=text, start_frame=start, end_frame=end))
        for index, (start, end, text, effect, placement) in enumerate([
            (24, 102, "对比条件", "slide_right", "above"),
            (150, 240, "原图聚焦", "reveal_up", "above"),
            (300, 390, "流程推进", "bounce_up", "above")
        ]):
            plan["flowers"].append(dict(id=f"f{index + 1}", text=text, start_frame=start, end_frame=end,
                                        effect=effect, placement=placement, reason="中性诊断强调语义"))
    else:
        effects = ["directional_blur_right", "slide_right", "slide_up", "reveal_up", "slide_left",
                   "bounce_up", "fade", "enlarge", "shrink", "feather_wipe_right"]
        for index in range(34):
            template = f"V{index + 1:02d}"
            start, end = index * 60, (index + 1) * 60
            slots = catalog[template]["required_slots"]
            bindings = [_media(slot, "main" if template == "V34" and slot == "a" else slot,
                               crop=[180, 270, 960, 720] if template == "V34" and slot == "a" else None)
                        for slot in slots]
            scene = dict(id=f"catalog-{template}", start_frame=start, end_frame=end,
                         template=template, data=templates.example_data(template),
                         media=bindings, camera=[], highlights=[], transition="cut")
            if template in {"V14", "V34"}:
                scene["highlights"] = [{"rect": [185, 495, 705, 45], "start_frame": 9, "end_frame": 58}]
            plan["scenes"].append(scene)
            plan["captions"].append(dict(id=f"c-{template}", text=f"{template} 中性组件诊断",
                                         start_frame=start, end_frame=end))
            if index < len(effects):
                plan["flowers"].append(dict(id=f"f-{template}", text=f"重点{index + 1:02d}",
                                            start_frame=start + 12, end_frame=start + 48,
                                            effect=effects[index], placement="above",
                                            reason="逐项验证十种关键词入场、完整停留与退出"))
    input_path = output / "input.json"
    input_path.write_text(json.dumps(plan, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    receipt = dict(diagnostic=True, generator="create_selftest.py", mode=mode,
                   source_policy="Only program-generated neutral PNG geometry, FFmpeg testsrc2 and sine audio. No case assets.",
                   input_sha256=sha(input_path), assets={name: asset["sha256"] for name, asset in assets.items()})
    (output / "diagnostic-provenance.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    validate(input_path)
    return input_path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="new directory; never overwrite")
    parser.add_argument("--mode", choices=("sample", "catalog"), required=True)
    args = parser.parse_args()
    try:
        path = create(args.output, args.mode)
        print(json.dumps({"created": str(path), "mode": args.mode, "diagnostic": True}, ensure_ascii=False))
    except (ValueError, OSError) as exc:
        parser.exit(1, f"Selftest creation failed: {exc}\n")


if __name__ == "__main__":
    main()
