#!/usr/bin/env python3
from pathlib import Path
import json,argparse
p=argparse.ArgumentParser();p.add_argument('--query',default='');p.add_argument('--executor');p.add_argument('--limit',type=int,default=20);a=p.parse_args()
r=Path(__file__).resolve().parents[1]/'vendor/shotcraft-atomic-library'
s=r/json.loads((r/'current.json').read_text())['snapshotPath']
items=json.loads((s/'catalog/atoms.index.json').read_text())['atoms']
m=[x for x in items if a.query.lower() in json.dumps(x).lower() and (not a.executor or x['portableProgram']['executorKind']==a.executor)]
print(json.dumps({'matches':len(m),'atoms':m[:a.limit]},ensure_ascii=False,indent=2))
