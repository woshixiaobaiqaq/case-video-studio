#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""效果轮换检查（2.4.3）：
  1) 和最近 3 期相比，本期重复使用的效果不超过 3 个（标注工具 callout/readout 不计）；
  2) 全片前两个动画效果（按 f0 排序，跳过标注工具）必须是 A 档“视觉冲击力最强”的效果（见 assets/runtime/fx/impact.json）。
写设计卡前先跑统计挑效果，写完 input.json 再跑检查：
    python3 scripts/fx_usage.py                      # 只出近几期用量表，挑效果用
    python3 scripts/fx_usage.py --input <本案 input.json>   # 统计 + 检查，违规返回非零
可选 --root <案例根目录，默认读插件配置 cases_root> --last 3。往期取 root 下每个案例目录里最新修改的 input*.json（跳过 examples、本案目录）。
"""
import argparse, json, sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
REG = json.loads((SKILL / 'assets/runtime/fx/registry.json').read_text(encoding='utf-8'))['types']
IMPACT = json.loads((SKILL / 'assets/runtime/fx/impact.json').read_text(encoding='utf-8'))
TIER = {t: k for k in ('A', 'B', 'C') for t in IMPACT[k]}
def _default_root():
    """案例根目录：读插件配置 cases_root（~/.case-video-studio/config.json），没配置就不查往期。"""
    try:
        sys.path.insert(0, str(SKILL.parent.parent / 'lib'))
        import studio_config
        r = studio_config.load().get('cases_root')
        return Path(r).expanduser() if r else None
    except Exception:
        return None


DEFAULT_ROOT = _default_root()
MAX_REPEAT, LAST_N = 3, 5   # 2.8.1：近 3 期放宽到近 5 期（近几条片子结构太像）


def tier(t): return TIER.get(t, 'B')


def types_of(inp):
    els = sorted((e for e in inp.get('elements', []) if e.get('type') in REG), key=lambda e: e.get('f0', 0))
    return [e['type'] for e in els]


def history(root, exclude=None, last=LAST_N, before=None):
    best = {}
    for p in root.glob('*/**/input*.json'):
        if 'examples' in p.parts or 'node_modules' in p.parts: continue
        case = p.relative_to(root).parts[0]
        if exclude and case == exclude: continue
        try: ts = types_of(json.loads(p.read_text(encoding='utf-8')))
        except Exception: continue
        if not ts: continue
        m = p.stat().st_mtime
        if before and m >= before: continue
        if case not in best or m > best[case][0]: best[case] = (m, p, ts)
    return [(c, p, ts) for c, (m, p, ts) in sorted(best.items(), key=lambda kv: kv[1][0])][-last:]


def check(inp, root, case=None, last=LAST_N, before=None):
    """返回 (errors, info)。"""
    err, info = [], {}
    ts = types_of(inp)
    hist = history(root, case, last, before) if root and root.exists() else []
    used = set().union(*(set(h[2]) for h in hist)) if hist else set()
    rep = sorted(t for t in set(ts) & used if tier(t) != 'C')
    info.update(recent=[h[0] for h in hist], repeated=rep)
    if len(rep) > MAX_REPEAT:
        err.append(f'和最近 {len(hist)} 期重复了 {len(rep)} 个效果（{"、".join(rep)}），最多 {MAX_REPEAT} 个；换成近几期没用过的')
    anim = [t for t in ts if tier(t) != 'C'][:2]
    info['first_two'] = anim
    for i, t in enumerate(anim):
        if tier(t) != 'A':
            err.append(f'全片第 {i + 1} 个动画效果是 {t}（{tier(t)} 档），前两个动画要用 A 档视觉冲击力最强的效果：{"、".join(IMPACT["A"])}')
    return err, info


def table(root, last):
    hist = history(root, None, last)
    cnt = {t: sum(t in h[2] for h in hist) for t in REG}
    print(f'最近 {len(hist)} 期：' + ' / '.join(h[0] for h in hist))
    for k in ('A', 'B', 'C'):
        row = sorted((t for t in REG if tier(t) == k), key=lambda t: (cnt[t], t))
        print(f'{k} 档：' + '  '.join(f'{t}{"★" if cnt[t] == 0 else f"×{cnt[t]}"}' for t in row))
    print('★=最近几期没用过；×n=用过 n 期。前两个动画从 A 档★里挑；全片和近几期重复不超过 3 个（标注工具不计）。')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--input'); ap.add_argument('--root', default=str(DEFAULT_ROOT) if DEFAULT_ROOT else None); ap.add_argument('--last', type=int, default=LAST_N)
    a = ap.parse_args()
    if not a.root:
        sys.exit('没有案例根目录：用 --root 指定，或在插件配置里填 cases_root（往期用量要从这里统计）')
    root = Path(a.root).expanduser()
    if not a.input: table(root, a.last); return
    src = Path(a.input).resolve()
    case = src.relative_to(root).parts[0] if root in src.parents else None
    table(root, a.last)
    err, info = check(json.loads(src.read_text(encoding='utf-8')), root, case, a.last, src.stat().st_mtime)
    print(json.dumps({'input': str(src), **info, 'errors': err}, ensure_ascii=False, indent=1))
    print('USAGE_FAIL' if err else 'USAGE_OK'); sys.exit(1 if err else 0)


if __name__ == '__main__': main()
