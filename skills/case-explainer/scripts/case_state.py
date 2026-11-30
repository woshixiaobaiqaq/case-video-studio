#!/usr/bin/env python3
"""案例状态机 + 动作闸门：没有负责人批准，不渲染、不交付。

状态只能往前走（返工用 reopen 退回，并写明原因）：
  INIT → DESIGN_READY → DESIGN_APPROVED → RENDERED → USER_ACCEPTED → DELIVERED
DESIGN_APPROVED、USER_ACCEPTED 必须附负责人原话（--quote），AI 不能替人登记。

命令：
  case_state.py status  --case <案例目录>
  case_state.py advance --case <案例目录> --to DESIGN_READY --evidence review/设计卡.md
  case_state.py advance --case <案例目录> --to DESIGN_APPROVED --quote "负责人原话"
  case_state.py reopen  --case <案例目录> --to DESIGN_READY --reason "改了第 3 镜效果，需重新批准"
  case_state.py check   --case <案例目录> --need DESIGN_APPROVED          # 不够返回 60
  case_state.py gate    --case <案例目录> --need DESIGN_APPROVED -- <命令 参数…>   # 够了才执行命令
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

ORDER = ['INIT', 'DESIGN_READY', 'DESIGN_APPROVED', 'RENDERED', 'USER_ACCEPTED', 'DELIVERED']
NEED_QUOTE = {'DESIGN_APPROVED', 'USER_ACCEPTED'}
STATE_FILE = 'state.json'


def now():
    return dt.datetime.now().astimezone().isoformat(timespec='seconds')


def sha(path: Path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def load(case: Path):
    p = case / STATE_FILE
    if not p.exists():
        raise SystemExit(f'{case} 不是案例目录（没有 {STATE_FILE}）；先用 case_init.py 建案例')
    return json.loads(p.read_text(encoding='utf-8'))


def save(case: Path, data):
    p = case / STATE_FILE
    tmp = p.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    os.replace(tmp, p)


def idx(state):
    if state not in ORDER:
        raise SystemExit(f'未知状态 {state}；可用：{" → ".join(ORDER)}')
    return ORDER.index(state)


def cmd_status(a):
    d = load(a.case)
    print(json.dumps({'case': str(a.case), 'state': d['state'], 'next': ORDER[idx(d['state']) + 1] if d['state'] != ORDER[-1] else None,
                      'history': d['history'][-6:]}, ensure_ascii=False, indent=1))


def cmd_advance(a):
    d = load(a.case)
    cur, to = idx(d['state']), idx(a.to)
    if to <= cur:
        raise SystemExit(f'状态只能往前走：当前 {d["state"]}，要退回请用 reopen 并写原因')
    if to > cur + 1:
        skipped = ORDER[cur + 1:to]
        if any(s in NEED_QUOTE for s in skipped):
            raise SystemExit(f'不能跳过需要负责人确认的状态：{", ".join(s for s in skipped if s in NEED_QUOTE)}')
    if a.to in NEED_QUOTE and not (a.quote or '').strip():
        raise SystemExit(f'{a.to} 必须附负责人原话：--quote "……"（AI 不能自己登记批准）')
    row = {'state': a.to, 'at': now()}
    if a.quote:
        row['quote'] = a.quote.strip()
    if a.evidence:
        ev = (a.case / a.evidence) if not Path(a.evidence).is_absolute() else Path(a.evidence)
        row['evidence'] = a.evidence
        if ev.is_file():
            row['evidence_sha256'] = sha(ev)
    d['state'] = a.to
    d['history'].append(row)
    save(a.case, d)
    print(f'{d["state"]} 已登记')


def cmd_reopen(a):
    d = load(a.case)
    if idx(a.to) >= idx(d['state']):
        raise SystemExit('reopen 只能退回到更早的状态')
    if not (a.reason or '').strip():
        raise SystemExit('reopen 要写原因 --reason')
    d['history'].append({'state': a.to, 'at': now(), 'reopen_from': d['state'], 'reason': a.reason.strip()})
    d['state'] = a.to
    save(a.case, d)
    print(f'已退回 {a.to}；之后要重新走批准')


def reached(case, need):
    return idx(load(case)['state']) >= idx(need)


def cmd_check(a):
    d = load(a.case)
    if idx(d['state']) < idx(a.need):
        print(f'STATE_INSUFFICIENT：当前 {d["state"]}，需要 {a.need}')
        sys.exit(60)
    print(f'OK：当前 {d["state"]}')


def cmd_gate(a):
    if not a.cmd:
        raise SystemExit('gate 后面要跟 -- <命令>')
    cmd = a.cmd[1:] if a.cmd[0] == '--' else a.cmd
    d = load(a.case)
    if idx(d['state']) < idx(a.need):
        print(f'STATE_INSUFFICIENT：当前 {d["state"]}，需要 {a.need}，命令没有执行')
        sys.exit(60)
    d.setdefault('actions', []).append({'at': now(), 'need': a.need, 'cmd': cmd})
    save(a.case, d)
    sys.exit(subprocess.call(cmd))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='op', required=True)
    for name in ('status', 'advance', 'reopen', 'check', 'gate'):
        p = sub.add_parser(name)
        p.add_argument('--case', required=True, type=lambda s: Path(s).expanduser().resolve())
        if name == 'advance':
            p.add_argument('--to', required=True)
            p.add_argument('--quote')
            p.add_argument('--evidence')
        if name == 'reopen':
            p.add_argument('--to', required=True)
            p.add_argument('--reason', required=True)
        if name in ('check', 'gate'):
            p.add_argument('--need', required=True)
        if name == 'gate':
            p.add_argument('cmd', nargs=argparse.REMAINDER)
    a = ap.parse_args()
    {'status': cmd_status, 'advance': cmd_advance, 'reopen': cmd_reopen, 'check': cmd_check, 'gate': cmd_gate}[a.op](a)


if __name__ == '__main__':
    main()
