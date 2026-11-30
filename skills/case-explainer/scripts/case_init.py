#!/usr/bin/env python3
"""建一个案例目录：一个案例一个目录，素材、配音、工程、审片、状态都放在里面。

  case_init.py --name "某某App案例"                 # 建在配置的 cases_root 下：YYYY-MM-DD_某某App案例/
  case_init.py --name "某某App案例" --root ~/别处    # 指定根目录
  case_init.py --name "某某App案例" --script 口播稿.txt   # 顺手把已定稿的口播稿放进去

目录结构：
  任务边界.md   身份、阶段、负责人确认原话、本案输入文件表
  文稿.md       锁定版口播稿（另存一份纯文本 voice/script.txt 给配音用）
  素材清单.md   URL / 用途（对应哪句口播）/ 源区间
  设计卡.md     设计卡模板
  发布文案.md   双平台标题 + 发布文案模板
  素材/ voice/ 剪辑工程/ review/ qc/
  state.json    状态机（case_state.py 管）
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent
sys.path.insert(0, str(SKILL.parent.parent / 'lib'))
import studio_config  # noqa: E402

studio_config.use_venv()

TEMPLATES = SKILL / 'templates'


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--name', required=True, help='案例名（产品名 + 一句话），会成为目录名')
    ap.add_argument('--root', help='案例根目录，默认用配置 cases_root')
    ap.add_argument('--script', help='已定稿的口播稿（纯文本或 Markdown）')
    ap.add_argument('--style', help='风格 Skill 名，默认用配置 default_style（设计卡阶段仍要弹风格选择卡确认）')
    a = ap.parse_args()

    cfg = studio_config.load()
    root = Path(a.root or cfg['cases_root']).expanduser()
    name = re.sub(r'[\\/:*?"<>|]+', '_', a.name.strip())
    today = dt.date.today().isoformat()
    case = root / f'{today}_{name}'
    if case.exists():
        raise SystemExit(f'已存在：{case}（一个案例一个目录，不覆盖）')
    for sub in ('素材', 'voice', '剪辑工程', 'review', 'qc'):
        (case / sub).mkdir(parents=True)

    fill = {'{{CASE_NAME}}': a.name.strip(), '{{DATE}}': today, '{{CASE_DIR}}': str(case),
            '{{STYLE}}': a.style or cfg.get('default_style', ''), '{{OUTPUT_DIR}}': str(Path(cfg['output_dir']).expanduser() / name)}
    for tpl in TEMPLATES.glob('*.md'):
        text = tpl.read_text(encoding='utf-8')
        for k, v in fill.items():
            text = text.replace(k, v)
        (case / tpl.name).write_text(text, encoding='utf-8')

    if a.script:
        src = Path(a.script).expanduser()
        body = src.read_text(encoding='utf-8').strip()
        (case / '文稿.md').write_text(f'# 文稿（锁定版）\n\n来源：{src.name}，{today} 放入。负责人确认后不再改动；要改先存快照到 文稿/ 再改。\n\n---\n\n{body}\n', encoding='utf-8')
        plain = '\n'.join(l for l in body.splitlines() if not l.lstrip().startswith('#')).strip()
        (case / 'voice' / 'script.txt').write_text(plain + '\n', encoding='utf-8')

    state = {'case': name, 'created': dt.datetime.now().astimezone().isoformat(timespec='seconds'),
             'state': 'INIT', 'history': [{'state': 'INIT', 'at': dt.datetime.now().astimezone().isoformat(timespec='seconds')}]}
    (case / 'state.json').write_text(json.dumps(state, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps({'case': str(case), 'state': 'INIT', 'next': '填 任务边界.md、素材清单.md，写设计卡'}, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
