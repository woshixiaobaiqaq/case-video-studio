#!/usr/bin/env python3
"""交付：把成片、发布文案和封面（3:4、4:3 两张 + 提示词）放进交付目录（配置 output_dir/<案例名>/），自动编版本号，案例里记一行交付记录。

  deliver.py --case <案例目录> --video <成片.mp4> [--cover <封面3x4.png> <封面4x3.png> <封面提示词.md>]
请经闸门调用（要求 USER_ACCEPTED）：
  case_state.py gate --case <案例> --need USER_ACCEPTED -- python3 deliver.py --case <案例> --video <成片.mp4>
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent.parent / 'lib'))
import studio_config  # noqa: E402

studio_config.use_venv()


def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--case', required=True, type=lambda s: Path(s).expanduser().resolve())
    ap.add_argument('--video', required=True)
    ap.add_argument('--copy', default='发布文案.md', help='发布文案文件（相对案例目录）')
    ap.add_argument('--cover', nargs='*', default=[], help='封面图和封面提示词，原名复制到交付目录')
    a = ap.parse_args()
    state = json.loads((a.case / 'state.json').read_text(encoding='utf-8'))
    if state['state'] not in ('USER_ACCEPTED', 'DELIVERED'):
        raise SystemExit(f'当前状态 {state["state"]}：负责人确认成片（USER_ACCEPTED）后才能交付')
    name = state['case']
    dest = Path(studio_config.load()['output_dir']).expanduser() / name
    dest.mkdir(parents=True, exist_ok=True)
    nums = [int(m.group(1)) for p in dest.glob(f'{name}_v*.mp4') if (m := re.search(r'_v(\d+)\.mp4$', p.name))]
    ver = max(nums, default=0) + 1
    video = Path(a.video).expanduser().resolve()
    out_v = dest / f'{name}_v{ver:02d}.mp4'
    shutil.copy2(video, out_v)
    out_c = None
    if (a.case / a.copy).is_file():
        out_c = dest / f'{name}_发布文案.md'
        shutil.copy2(a.case / a.copy, out_c)
    if sha(out_v) != sha(video):
        raise SystemExit('复制后的成片校验不一致')
    covers = []
    for c in a.cover:
        cp = Path(c).expanduser()
        if not cp.is_absolute():
            cp = a.case / cp
        if not cp.is_file():
            raise SystemExit(f'找不到封面文件 {c}')
        shutil.copy2(cp, dest / cp.name); covers.append(str(dest / cp.name))
    if not any(Path(c).suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp') for c in covers):
        print('提醒：这次没带封面（3:4、4:3 两张），交付前补上或确认负责人不要')
    line = f'- {dt.datetime.now().astimezone().isoformat(timespec="seconds")} 交付 {out_v}' + (f'、{out_c}' if out_c else '') + ''.join(f'、{c}' for c in covers) + '\n'
    with open(a.case / '交付记录.md', 'a', encoding='utf-8') as f:
        f.write(line)
    print(json.dumps({'video': str(out_v), 'copy': str(out_c) if out_c else None, 'covers': covers, 'next': 'case_state.py advance --to DELIVERED'}, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
