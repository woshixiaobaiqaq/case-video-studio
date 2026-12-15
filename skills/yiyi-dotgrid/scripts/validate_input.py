#!/usr/bin/env python3
"""Strict input contract for the self-contained dot-grid code renderer.

Public API: validate(path) -> resolved dict; sha(path) -> hex digest;
probe(path) -> ffprobe metadata plus normalized fields; run(argv) -> stdout.
All paths in a resolved plan are absolute until the builder copies the media.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import math
import re
import subprocess
from pathlib import Path


EFFECTS = frozenset({
    "directional_blur_right", "slide_right", "slide_up", "reveal_up",
    "slide_left", "bounce_up", "fade", "enlarge", "shrink",
    "feather_wipe_right",
})
SLOTS = frozenset({"main", "a", "b", "c", "d", "e", "f", "foreground", "screen", "avatar"})


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def run(argv):
    """Run an argument vector without a shell and return UTF-8 stdout."""
    try:
        result = subprocess.run([str(x) for x in argv], capture_output=True, text=True, check=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        detail = getattr(exc, "stderr", None) or str(exc)
        raise ValueError(f"command failed ({argv[0]}): {detail.strip()[-3000:]}") from exc
    return result.stdout


def _duration(value):
    try:
        number = float(value)
        return number if math.isfinite(number) and number >= 0 else None
    except (ValueError, TypeError):
        return None


def probe(path):
    """Return ffprobe JSON with width, height, duration, has_audio, pix_fmt."""
    result = json.loads(run([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)
    ]))
    streams = result.get("streams", [])
    visual = next((s for s in streams if s.get("codec_type") == "video"), {})
    audio = [s for s in streams if s.get("codec_type") == "audio"]
    durations = [_duration(s.get("duration")) for s in streams]
    durations.append(_duration(result.get("format", {}).get("duration")))
    durations = [d for d in durations if d is not None]
    media_duration = _duration(visual.get("duration")) if visual else None
    if media_duration is None:
        media_duration = _duration(result.get("format", {}).get("duration"))
    result.update(width=visual.get("width", 0), height=visual.get("height", 0),
                  duration=media_duration if media_duration is not None else (max(durations) if durations else None),
                  has_audio=bool(audio), pix_fmt=visual.get("pix_fmt", ""))
    audio_durations = [_duration(s.get("duration")) for s in audio]
    audio_durations = [d for d in audio_durations if d is not None]
    result["audio_duration"] = max(audio_durations) if audio_durations else result["duration"]
    return result


def _fail(where, message):
    raise ValueError(f"{where}: {message}")


def _object(value, allowed, required, where):
    if type(value) is not dict:
        _fail(where, "must be an object")
    extra = value.keys() - set(allowed)
    missing = set(required) - value.keys()
    if extra:
        _fail(where, "unknown fields: " + ", ".join(sorted(extra)))
    if missing:
        _fail(where, "missing fields: " + ", ".join(sorted(missing)))


def _list(value, where, nonempty=False):
    if type(value) is not list or (nonempty and not value):
        _fail(where, "must be a " + ("nonempty " if nonempty else "") + "list")
    return value


def _text(value, where, single_line=False):
    if type(value) is not str or not value.strip():
        _fail(where, "must be a nonempty string")
    if "\x00" in value or (single_line and ("\n" in value or "\r" in value)):
        _fail(where, "must be a single text line without null characters")
    return value


def _number(value, where, minimum=None, maximum=None, integer=False):
    try:
        finite = math.isfinite(value)
    except (TypeError, OverflowError):
        finite = False
    if type(value) not in ((int,) if integer else (int, float)) or not finite:
        _fail(where, "must be a finite " + ("integer" if integer else "number"))
    if minimum is not None and value < minimum:
        _fail(where, f"must be >= {minimum}")
    if maximum is not None and value > maximum:
        _fail(where, f"must be <= {maximum}")
    return value


def _choice(value, choices, where):
    if type(value) is not str or value not in choices:
        _fail(where, "unsupported value " + repr(value))
    return value


def _rect(value, width, height, where, ratio=False):
    if type(value) is not list or len(value) != 4:
        _fail(where, "must be [x,y,width,height] in source pixels")
    for i, component in enumerate(value):
        _number(component, f"{where}[{i}]", 0)
    x, y, w, h = value
    if w <= 0 or h <= 0 or x + w > width + 1e-6 or y + h > height + 1e-6:
        _fail(where, f"rectangle outside source {width}x{height} or empty")
    if ratio and abs(w / h - 4 / 3) > 1e-6:
        _fail(where, "main media/camera rectangle must have aspect ratio 4:3")
    return value


def _range(item, total, where):
    start = _number(item["start_frame"], where + ".start_frame", 0, total, True)
    end = _number(item["end_frame"], where + ".end_frame", 0, total, True)
    if end <= start:
        _fail(where, "end_frame must be greater than start_frame")
    return start, end


def _ids(items, where):
    seen = set()
    for index, item in enumerate(items):
        if type(item) is not dict or "id" not in item:
            _fail(f"{where}[{index}]", "object must have an id")
        identifier = _text(item["id"], f"{where}[{index}].id", True)
        if not all(char.isalnum() or char in "_-" for char in identifier):
            _fail(f"{where}[{index}].id", "ids may contain only letters, digits, underscores and hyphens")
        if identifier in seen:
            _fail(where, f"duplicate id {identifier!r}")
        seen.add(identifier)


def _path_and_hash(item, root, where):
    source = Path(_text(item["path"], where + ".path")).expanduser()
    source = (root / source).resolve() if not source.is_absolute() else source.resolve()
    if not source.is_file():
        _fail(where + ".path", f"file does not exist: {source}")
    expected = item["sha256"]
    if type(expected) is not str or not re.fullmatch(r"[0-9a-fA-F]{64}", expected):
        _fail(where + ".sha256", "must be a 64-character SHA-256 hex string")
    actual = sha(source)
    if expected.lower() != actual:
        _fail(where + ".sha256", f"content hash drift: {source}")
    item["path"], item["sha256"] = str(source), actual
    return source


def _transparent_png(path, where):
    with Path(path).open("rb") as stream:
        if stream.read(8) != b"\x89PNG\r\n\x1a\n":
            _fail(where, "V21 foreground must be an externally supplied transparent PNG")
    result = subprocess.run([
        "ffmpeg", "-v", "error", "-i", str(path), "-vf", "alphaextract",
        "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "-"
    ], capture_output=True)
    if result.returncode or not result.stdout or min(result.stdout) == 255:
        _fail(where, "V21 foreground needs actual transparent pixels (not an opaque image)")
    if max(result.stdout) == 0:
        _fail(where, "V21 foreground is entirely transparent")


def validate(input_path):
    """Validate input and return a resolved plan without rewriting any source."""
    import templates

    input_path = Path(input_path).expanduser().resolve()
    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                _fail("input", f"duplicate JSON key {key!r}")
            result[key] = value
        return result

    try:
        raw = json.loads(input_path.read_text(encoding="utf-8"),
                         object_pairs_hook=unique_object,
                         parse_constant=lambda value: _fail("input", f"non-finite JSON value {value}"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"cannot read input JSON: {exc}") from exc
    keys = {"schema_version", "task_id", "title", "fps", "frames", "diagnostic", "assets",
            "audio", "scenes", "captions", "flowers"}
    _object(raw, keys, keys, "input")
    plan = copy.deepcopy(raw)
    _choice(plan["schema_version"], {"yiyi-dotgrid/1"}, "schema_version")
    _text(plan["task_id"], "task_id", True)
    titles = _list(plan["title"], "title", True)
    if len(titles) > 2:
        _fail("title", "only one or two title lines are supported")
    for index, title in enumerate(titles):
        _text(title, f"title[{index}]", True)
    _number(plan["fps"], "fps", 30, 30, True)
    total = _number(plan["frames"], "frames", 1, integer=True)
    fps = plan["fps"]
    if type(plan["diagnostic"]) is not bool:
        _fail("diagnostic", "must be a boolean")
    if type(plan["assets"]) is not dict or not plan["assets"]:
        _fail("assets", "must be a nonempty object")
    metadata = {}
    for identifier, asset in plan["assets"].items():
        _text(identifier, "asset identifier", True)
        where = f"assets.{identifier}"
        _object(asset, {"kind", "path", "sha256"}, {"kind", "path", "sha256"}, where)
        _choice(asset["kind"], {"image", "video"}, where + ".kind")
        source = _path_and_hash(asset, input_path.parent, where)
        info = probe(source)
        if not info["width"] or not info["height"]:
            _fail(where, "source has no decodable visual stream")
        if asset["kind"] == "video" and not info["duration"]:
            _fail(where, "video source needs a known positive duration")
        if asset["kind"] == "image":
            visual = next(s for s in info["streams"] if s.get("codec_type") == "video")
            frame_count = visual.get("nb_frames")
            known_frames = int(frame_count) if frame_count and str(frame_count).isdigit() else None
            if known_frames is not None and known_frames > 1:
                _fail(where, "animated media must be declared as video")
            if known_frames != 1 and info.get("duration") and info["format"].get("format_name", "") not in {
                "image2", "png_pipe", "jpeg_pipe", "webp_pipe", "bmp_pipe", "tiff_pipe", "svg_pipe"
            }:
                _fail(where, "time-based media must be declared as video")
        metadata[identifier] = info
        asset.update({key: info[key] for key in ("width", "height", "duration", "pix_fmt")})

    scenes = _list(plan["scenes"], "scenes", True)
    _ids(scenes, "scenes")
    supported = {entry["id"] for entry in templates.CATALOG} | {"none"}
    next_frame = 0
    used_video = {}
    for index, scene in enumerate(scenes):
        where = f"scenes[{index}]"
        required = {"id", "start_frame", "end_frame", "template", "data", "media"}
        _object(scene, required | {"camera", "highlights", "transition"}, required, where)
        start, end = _range(scene, total, where)
        if start != next_frame:
            _fail(where, f"scenes must cover output in order; expected start_frame {next_frame}")
        next_frame, duration = end, (end - start) / fps
        _choice(scene["template"], supported, where + ".template")
        _choice(scene.setdefault("transition", "cut"), {"cut", "fade", "slide", "wipe"}, where + ".transition")
        media = _list(scene["media"], where + ".media", True)
        bindings, slots = [], set()
        for mi, entry in enumerate(media):
            mw = f"{where}.media[{mi}]"
            _object(entry, {"slot", "asset", "source_in", "crop"}, {"slot", "asset", "crop"}, mw)
            slot = _choice(entry["slot"], SLOTS, mw + ".slot")
            if slot in slots:
                _fail(mw, f"duplicate media slot {slot}")
            slots.add(slot)
            asset_id = _text(entry["asset"], mw + ".asset", True)
            if asset_id not in plan["assets"]:
                _fail(mw, f"unknown asset {asset_id!r}")
            asset = plan["assets"][asset_id]
            _rect(entry["crop"], asset["width"], asset["height"], mw + ".crop", slot == "main")
            source_in = _number(entry.setdefault("source_in", 0), mw + ".source_in", 0)
            if asset["kind"] == "image" and source_in != 0:
                _fail(mw, "static image source_in must be zero")
            if asset["kind"] == "video":
                if any(type(component) is not int for component in entry["crop"]):
                    _fail(mw + ".crop", "video crop coordinates and sizes must be integers")
                if entry["crop"][2] % 2 or entry["crop"][3] % 2:
                    _fail(mw + ".crop", "video crop width and height must be even for YUV decoding")
                source_out = source_in + duration
                if source_out > asset["duration"] + 1e-6:
                    _fail(mw, f"video range [{source_in},{source_out}) exceeds source {asset['duration']}s")
                intervals = used_video.setdefault(asset["sha256"], [])
                for other_start, other_end, other_where in intervals:
                    if max(source_in, other_start) < min(source_out, other_end) - 1e-9:
                        _fail(mw, f"same-source video interval overlaps {other_where} (content hash identity)")
                intervals.append((source_in, source_out, mw))
            bindings.append(dict(slot=slot, asset=asset_id, kind=asset["kind"], width=asset["width"],
                                 height=asset["height"], crop=entry["crop"][:], path=asset["path"],
                                 frames=[], source_in=source_in, sha256=asset["sha256"]))
        if "main" not in slots:
            _fail(where, "main media slot is required")
        main = next(b for b in bindings if b["slot"] == "main")
        camera = _list(scene.setdefault("camera", []), where + ".camera")
        previous_at = -1
        if camera and main["kind"] != "image":
            _fail(where + ".camera", "camera is supported only for a static image main")
        for ci, key in enumerate(camera):
            cw = f"{where}.camera[{ci}]"
            _object(key, {"at_frame", "rect"}, {"at_frame", "rect"}, cw)
            at = _number(key["at_frame"], cw + ".at_frame", 0, end - start - 1, True)
            if (ci == 0 and at != 0) or at <= previous_at:
                _fail(cw, "camera keys must begin at zero and increase strictly")
            previous_at = at
            _rect(key["rect"], main["width"], main["height"], cw + ".rect", True)
        highlights = _list(scene.setdefault("highlights", []), where + ".highlights")
        for hi, highlight in enumerate(highlights):
            hw = f"{where}.highlights[{hi}]"
            _object(highlight, {"rect", "start_frame", "end_frame"}, {"rect", "start_frame", "end_frame"}, hw)
            _range(highlight, end - start, hw)
            _rect(highlight["rect"], main["width"], main["height"], hw + ".rect")
        if scene["template"] in {"V14", "V34"} and (main["kind"] != "image" or not highlights):
            _fail(where, f"{scene['template']} needs a static image main with source-coordinate highlights")
        if scene["template"] == "V34":
            detail = next((b for b in bindings if b["slot"] == "a"), None)
            if detail is None or detail["kind"] != "image" or detail["sha256"] != main["sha256"]:
                _fail(where, "V34 detail slot a must be a crop of the same source image as main")
        if scene["template"] == "V21":
            foreground = next((b for b in bindings if b["slot"] == "foreground"), None)
            if foreground is None or foreground["kind"] != "image":
                _fail(where, "V21 requires an image foreground slot")
            _transparent_png(foreground["path"], where + ".foreground")
        templates.validate_data(scene["template"], scene["data"], slots)
        scene["bindings"] = bindings
    if next_frame != total:
        _fail("scenes", f"scenes end at {next_frame}, output ends at {total}")

    audio = _list(plan["audio"], "audio")
    _ids(audio, "audio")
    if not audio and not plan["diagnostic"]:
        _fail("audio", "formal output requires at least one explicit audio track")
    for index, track in enumerate(audio):
        where = f"audio[{index}]"
        required = {"id", "path", "sha256", "source_in", "start_frame", "end_frame", "volume", "fade_in", "fade_out"}
        _object(track, required, required, where)
        start, end = _range(track, total, where)
        source = _path_and_hash(track, input_path.parent, where)
        info = probe(source)
        if not info["has_audio"] or not info["audio_duration"]:
            _fail(where, "source needs an audio stream with a known positive duration")
        duration = (end - start) / fps
        source_in = _number(track["source_in"], where + ".source_in", 0)
        if source_in + duration > info["audio_duration"] + 1e-6:
            _fail(where, "audio interval exceeds source audio duration")
        _number(track["volume"], where + ".volume", 0, 2)
        for key in ("fade_in", "fade_out"):
            _number(track[key], where + "." + key, 0, duration)
        track["duration"] = info["audio_duration"]

    captions = _list(plan["captions"], "captions")
    flowers = _list(plan["flowers"], "flowers")
    for name, cues in (("captions", captions), ("flowers", flowers)):
        _ids(cues, name)
        occupied = {}
        for index, cue in enumerate(cues):
            where = f"{name}[{index}]"
            base = {"id", "text", "start_frame", "end_frame"}
            extra = {"effect", "placement", "reason"} if name == "flowers" else set()
            _object(cue, base | extra, base | extra, where)
            _text(cue["text"], where + ".text", True)
            start, end = _range(cue, total, where)
            placement = "caption"
            if name == "flowers":
                _choice(cue["effect"], EFFECTS, where + ".effect")
                placement = _choice(cue["placement"], {"above", "below", "overlay"}, where + ".placement")
                _text(cue["reason"], where + ".reason", True)
                if end - start < math.ceil(.9 * fps):
                    _fail(where, "flower needs >=0.9s for entrance, hold and exit")
            for other_start, other_end in occupied.setdefault(placement, []):
                if max(start, other_start) < min(end, other_end):
                    _fail(where, f"overlapping {name} in placement {placement}")
            occupied[placement].append((start, end))
    plan["input_path"] = str(input_path)
    return plan


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--output", type=Path, help="write resolved JSON (must not exist)")
    args = parser.parse_args()
    try:
        plan = validate(args.input)
        if args.output:
            with args.output.open("x", encoding="utf-8") as stream:
                json.dump(plan, stream, ensure_ascii=False, indent=2)
                stream.write("\n")
        print(json.dumps({"valid": True, "task_id": plan["task_id"], "frames": plan["frames"],
                          "scenes": len(plan["scenes"]), "diagnostic": plan["diagnostic"]}, ensure_ascii=False))
    except (ValueError, OSError) as exc:
        parser.exit(1, f"Validation failed: {exc}\n")


if __name__ == "__main__":
    main()
