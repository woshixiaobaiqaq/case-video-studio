#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成效果参数手册 references/fx-params.md：每个效果一节——什么时候用、怎么搭素材、帧号约定、必填参数、全部参数说明、最小调用示例。
    python3 scripts/fx_params.py
参数说明取自各模块文件头的注释（从含“参数”的那一行起）；内置在 three3d.js 里的效果取各自分节标题下的注释。
示例取自 examples/fx/<类型>.json 里该类型的元素。改了模块注释或示例后重跑本脚本，不要手改生成的文件。
"""
import json, re
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
RT = SKILL / 'assets/runtime'
COMPOSE_ZH = {'overlay': '叠加', 'backdrop': '垫底', 'band': '分屏/整屏', 'media': '吃素材', 'transition': '转场'}
GROUP_ORDER = ['数据', '概念', '结构', '标注', '文字', '转场', '粒子', '材质', '环境', '其他']


def comment_block(lines):
    out = []
    for l in lines:
        t = l.strip()
        if t.startswith('//'):
            out.append(t[2:].strip() if not t[2:3] == ' ' else t[3:].rstrip())
        elif t == '' and out:
            out.append('')
        else:
            break
    while out and out[-1] == '':
        out.pop()
    return out


def module_doc(t, d):
    mod = d.get('module')
    if mod:
        lines = (RT / mod).read_text(encoding='utf-8').split('\n')
        block = comment_block(lines)
    else:   # 内置在 three3d.js
        src = (RT / 'three3d.js').read_text(encoding='utf-8').split('\n')
        i = next((k for k, l in enumerate(src) if re.match(rf'// ─+ {re.escape(t)}：', l)), None)
        block = comment_block(src[i:]) if i is not None else []
        if block:
            block = block[1:]
    k = next((i for i, l in enumerate(block) if l.lstrip().startswith('参数')), None)
    if k is None:
        k = next((i for i, l in enumerate(block) if re.search(r'参数[（(：:]', l)), None)
    params = block[k:] if k is not None else []
    if params:
        params[0] = re.sub(r'^.*?参数[^：:]*[：:]\s*', '', params[0])
        if not params[0].strip():
            params = params[1:]
    return [l for l in params]


def example(t):
    p = SKILL / 'examples/fx' / f'{t}.json'
    if not p.exists():
        return None
    d = json.loads(p.read_text(encoding='utf-8'))
    els = [e for e in d.get('elements', []) if e.get('type') == t]
    imgs = d.get('images') or {}
    return els, imgs


def compact(e):
    """顶层每个字段一行，值写成一行紧凑 JSON，便于照抄。"""
    items = [f'  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False, separators=(", ", ": "))}' for k, v in e.items()]
    return '{\n' + ',\n'.join(items) + '\n}'


def main():
    reg = json.loads((RT / 'fx/registry.json').read_text(encoding='utf-8'))['types']
    order = sorted(reg, key=lambda t: (GROUP_ORDER.index(reg[t].get('group', '其他')) if reg[t].get('group', '其他') in GROUP_ORDER else 99, t))
    L = ['# 效果参数手册（一亿包装版，横版 1920×1080）', '',
         '由 `scripts/fx_params.py` 从各模块文件头注释和 `examples/fx/` 生成，不要手改。怎么从零写一条片子见 [调用说明](how-to-call.md)。', '',
         '每个效果都是 `input.json` 里 `elements` 数组的一项。所有效果共有的字段：', '',
         '| 字段 | 必填 | 说明 |', '|---|---|---|',
         '| `type` | 是 | 效果名，下表的类型 |',
         '| `f0` / `f1` | 是 | 出现和消失的整片帧号（30 帧 = 1 秒），`f1` 不含 |',
         '| `x` / `y` / `w` / `h` | 多数必填 | 效果所在的矩形，画布像素，左上角起算。`callout` 用画布坐标写在 items 里，不需要 |',
         '| `appearance` | 否 | 只有少数效果支持 `"pastel-overlay"`（旧的浅色叠加版），新案一般不写 |', '',
         '帧号约定：**整片**＝效果内部的帧号参数也写整片帧号；**相对**＝写“`f0` 之后第几帧”。', '',
         '新案不要写颜色字段（`color`、`colors`、`palette` 等）：它们会覆盖默认的雾蓝到薄荷渐变；`en` 英文字段一律不显示。', '',
         '## 目录', '']
    for g in GROUP_ORDER:
        ts = [t for t in order if reg[t].get('group', '其他') == g]
        if ts:
            L.append(f'- **{g}**：' + '、'.join(f'[`{t}`](#{t.lower()})' for t in ts))
    L.append('')
    for t in order:
        d = reg[t]
        L += [f'## {t}', '']
        if d.get('use'):
            L += [d['use'], '']
        comp = '、'.join(COMPOSE_ZH.get(c, c) for c in d.get('compose', []))
        fr = {'absolute': '整片', 'relative': '相对'}.get(d.get('frames', 'absolute'), d.get('frames', ''))
        L += [f'- 分组：{d.get("group", "")}　搭素材：{comp}　帧号：{fr}',
              f'- 必填：' + '、'.join(f'`{k}`' for k in ['type', 'f0', 'f1'] + d.get('required', []))]
        if d.get('appearances'):
            L.append('- 可选外观：' + '、'.join(f'`{a}`' for a in d['appearances']))
        L.append('')
        ps = module_doc(t, d)
        if ps:
            L += ['参数：', '', '```text'] + ps + ['```', '']
        ex = example(t)
        if ex and ex[0]:
            els, imgs = ex
            used = {v for e in els for k, v in e.items() if k in ('img', 'imgA', 'imgB') and isinstance(v, str)}
            L += ['最小调用示例（完整可运行版在 `examples/fx/' + t + '.json`）：', '', '```json']
            L.append(compact(els[0]) if len(els) == 1 else '[\n' + ',\n'.join(compact(e) for e in els) + '\n]')
            L.append('```')
            if used:
                L += ['', '用到的图片键要先登记在 `images`：' + '、'.join(f'`{k}`' for k in sorted(used)) + '（示例里是测试彩条，换成本案截图或素材帧）。']
            L.append('')
    out = SKILL / 'references/fx-params.md'
    out.write_text('\n'.join(L) + '\n', encoding='utf-8')
    print(json.dumps({'written': str(out), 'effects': len(order)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
