#!/usr/bin/env python3
"""把本插件的 Skill 接进 Codex（~/.codex/skills），让 Codex 命令行也能直接调用。

  python3 install_codex.py            # 接入全部 Skill
  python3 install_codex.py --remove   # 撤掉本脚本接入的 Skill（不碰你自己的同名 Skill）

做法：
  - 每个 Skill 在 ~/.codex/skills/<名字>/ 建一个入口目录；大文件（引擎、素材库、字体）用软链指回插件目录，不复制
  - Markdown 文档复制一份，把里面的 ${CLAUDE_PLUGIN_ROOT} 换成本机插件的实际路径
  - ~/.codex/skills 里已有同名、但不是本脚本装的 Skill：跳过，不覆盖
  - 插件目录挪了位置，重跑一次即可
接入后在 Codex 里说“用 case-explainer 做一条案例视频”。第一次用时 AI 会自己跑 lib/bootstrap.py 装依赖。
"""
from __future__ import annotations

import argparse
import os
import shutil
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent
DEST = Path(os.environ.get('CODEX_HOME', Path.home() / '.codex')).expanduser() / 'skills'
MARK = '.case-video-studio'
TOKEN = '${CLAUDE_PLUGIN_ROOT}'


def link_tree(src: Path, dst: Path):
    dst.mkdir(parents=True, exist_ok=True)
    for item in src.iterdir():
        target = dst / item.name
        if item.is_dir() and any(p.suffix == '.md' for p in item.glob('*.md')) and item.name in ('references', 'templates'):
            link_tree(item, target)  # 文档目录逐个处理，好替换路径
        elif item.suffix == '.md':
            target.write_text(item.read_text(encoding='utf-8').replace(TOKEN, str(PLUGIN)), encoding='utf-8')
        else:
            target.symlink_to(item, target_is_directory=item.is_dir())


def install():
    DEST.mkdir(parents=True, exist_ok=True)
    for skill in sorted((PLUGIN / 'skills').iterdir()):
        if not (skill / 'SKILL.md').is_file():
            continue
        target = DEST / skill.name
        if target.exists() or target.is_symlink():
            if not (target / MARK).is_file():
                print(f'跳过 {skill.name}：{target} 已存在，不是本插件装的')
                continue
            shutil.rmtree(target)
        link_tree(skill, target)
        (target / MARK).write_text(str(PLUGIN) + '\n', encoding='utf-8')
        print(f'已接入 {skill.name} → {target}')
    print(f'\n插件目录：{PLUGIN}\n下一步：python3 "{PLUGIN}/lib/bootstrap.py"（装依赖），python3 "{PLUGIN}/lib/studio_config.py" set-key（填配音 Key）')


def remove():
    for target in DEST.glob('*'):
        if (target / MARK).is_file():
            shutil.rmtree(target)
            print(f'已撤掉 {target}')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--remove', action='store_true')
    a = ap.parse_args()
    remove() if a.remove else install()
