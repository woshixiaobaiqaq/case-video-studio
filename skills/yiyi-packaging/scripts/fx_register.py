#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""登记一个效果到 assets/runtime/fx/registry.json（带文件锁，可并发调用）。
    python3 scripts/fx_register.py <type> '<registry 条目 JSON>'
条目字段：module（相对 runtime/）、required、group、status（ready/preview）、use（什么时候用）、compose（搭素材方式，见 fx-authoring.md）、source（来源案例）。"""
import fcntl, json, sys
from pathlib import Path
SKILL = Path(__file__).resolve().parent.parent
reg_p = SKILL / 'assets/runtime/fx/registry.json'
t, entry = sys.argv[1], json.loads(sys.argv[2])
for k in ('module', 'required', 'group', 'status', 'compose'):
    if k not in entry: sys.exit(f'缺字段 {k}')
with open(SKILL / 'assets/runtime/fx/.registry.lock', 'w') as lk:
    fcntl.flock(lk, fcntl.LOCK_EX)
    reg = json.loads(reg_p.read_text(encoding='utf-8'))
    reg['types'][t] = entry
    tmp = reg_p.with_suffix('.tmp'); tmp.write_text(json.dumps(reg, ensure_ascii=False, indent=1), encoding='utf-8'); tmp.replace(reg_p)
print(json.dumps({'registered': t, 'total': len(reg['types'])}, ensure_ascii=False))
