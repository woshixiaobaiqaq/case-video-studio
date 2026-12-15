#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成效果目录 references/effects-catalog.md：已实现（registry.json）+ 已研究待实现（技术笔记）。
    python3 scripts/fx_catalog.py [--notes <技术笔记目录>] [--gallery <fx_gallery 输出目录>]
"""
import argparse, json, re
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
DEFAULT_NOTES = Path(__file__).resolve().parent.parent / 'references' / 'notes'  # 研究笔记未随包分发，目录不存在时跳过
ALIAS = {'aurora': 'aurora3d'}   # 技术笔记里的建议名 → 实际实现的类型名
COMPOSE_ZH = {'overlay': '叠加', 'backdrop': '垫底', 'band': '分屏', 'media': '吃素材', 'transition': '转场'}
GROUP_ORDER = ['数据', '概念', '结构', '标注', '文字', '转场', '粒子', '材质', '环境', '其他']


def parse_notes(d: Path):
    out = []
    for md in sorted(d.glob('*.md')):
        s = md.read_text(encoding='utf-8')
        secs = re.split(r'\n(?=## )', s)
        for sec in secs:
            m = re.match(r'## (?:\d+\.\s*)?(.+?)（建议元素名 `([^`]+)`', sec)
            if not m:
                continue
            pri = re.search(r'优先级[^P]{0,6}(P\d)', sec)
            use = re.search(r'视频用途[*：:\s]+(.+)', sec)
            out.append({'type': m.group(2), 'name': m.group(1).strip(), 'priority': pri.group(1) if pri else '',
                        'use': (use.group(1).strip()[:90] if use else ''), 'note': md.stem})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--notes', default=str(DEFAULT_NOTES))
    ap.add_argument('--gallery')
    a = ap.parse_args()
    reg = json.loads((SKILL / 'assets/runtime/fx/registry.json').read_text(encoding='utf-8'))['types']
    planned = parse_notes(Path(a.notes)) if Path(a.notes).exists() else []
    lines = ['# 效果目录（一亿包装版效果库）', '',
             '做视频写包装映射表时，从这里挑效果，写元素名和参数。配色是雾蓝到薄荷的浅色渐变（新案不写颜色字段）；每个效果的参数见 [效果参数手册](fx-params.md)，怎么调用见 [调用说明](how-to-call.md)，写法规范见 [fx-authoring.md](fx-authoring.md)。',
             '本文件由 `scripts/fx_catalog.py` 生成，不要手改。', '',
             '## 已实现（可直接调用）', '', '帧号一栏：**整片**＝参数里的帧号按整片帧号写；**相对**＝按“元素 f0 之后第几帧”写。元素自己的 f0 / f1 一律是整片帧号。', '', '搭素材一栏（怎么和 B-roll 同屏，见 SKILL.md“效果和素材一起用”）：**叠加**＝素材保持清晰，效果占一角或一条；**垫底**＝素材压暗或虚化当动态底，效果当主角；**分屏**＝效果自带背景，和素材上下分屏，或单独整屏；**吃素材**＝把 B-roll 截帧喂进效果；**转场**＝两段素材之间。', '', '| 类型 | 分组 | 状态 | 什么时候用 | 搭素材 | 帧号 | 必填参数 | 示例 | 来源 |', '|---|---|---|---|---|---|---|---|---|']
    def gkey(t):
        g = reg[t].get('group', '其他'); return (GROUP_ORDER.index(g) if g in GROUP_ORDER else 99, t)
    for t in sorted(reg, key=gkey):
        d = reg[t]
        status = {'ready': '可用', 'preview': '待确认'}.get(d.get('status'), d.get('status', ''))
        fr = {'absolute': '整片', 'relative': '相对'}.get(d.get('frames'), '')
        lines.append(f"| `{t}` | {d.get('group', '')} | {status} | {d.get('use', '')} | {'、'.join(COMPOSE_ZH.get(c, c) for c in d.get('compose', []))} | {fr} | {', '.join(d.get('required', []))} | `examples/fx/{t}.json` | {'；'.join(d.get('source', []))[:120]} |")
    seen, todo = set(), []
    for p in planned:
        t = ALIAS.get(p['type'], p['type'])
        if t in reg or t in seen:
            continue
        seen.add(t); todo.append(p)
    lines += ['', '## 已研究、待实现', '', '| 类型 | 效果 | 优先级 | 用途 | 技术笔记 |', '|---|---|---|---|---|']
    for p in sorted(todo, key=lambda x: (x['priority'] or 'P9', x['type'])):
        lines.append(f"| `{p['type']}` | {p['name']} | {p['priority']} | {p['use']} | {p['note']} |")
    if not todo:
        lines.append('| — | 技术笔记里的建议效果已全部实现 | | | |')
    lines += ['', f'合计：已实现 {len(reg)} 个，待实现 {len(todo)} 个。', '']
    (SKILL / 'references/effects-catalog.md').write_text('\n'.join(lines), encoding='utf-8')
    print(json.dumps({'implemented': len(reg), 'planned': len(todo)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
