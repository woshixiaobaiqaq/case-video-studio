#!/usr/bin/env python3
"""Single-command local build, quality check and MP4 export."""
import argparse,json,subprocess,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--input',type=Path,required=True);p.add_argument('--output',type=Path,required=True,help='new delivery directory');p.add_argument('--scale',choices=('1','0.5'),default='1');p.add_argument('--concurrency',choices=('2','4'),default='2');a=p.parse_args()
    out=a.output.expanduser().resolve()
    protected=[ROOT,Path.home()/'Movies/JianyingPro/User Data/Projects']
    if out.exists() or any(out==v or v in out.parents for v in protected):p.exit(1,'输出必须是Skill及剪映草稿目录之外的新目录\n')
    out.mkdir(parents=True)
    receipt={'ok':False,'input':str(a.input.resolve()),'project':str(out/'project'),'video':str(out/'final.mp4')}
    try:
        subprocess.run([sys.executable,str(ROOT/'scripts/build_project.py'),'--input',str(a.input.resolve()),'--output',str(out/'project')],check=True)
        subprocess.run(['node',str(ROOT/'scripts/render.mjs'),'--project',str(out/'project'),'--output',str(out/'final.mp4'),'--scale',a.scale,'--concurrency',a.concurrency],check=True)
        receipt['ok']=True
    except (OSError,subprocess.CalledProcessError) as exc:receipt['error']=str(exc)
    (out/'delivery.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(receipt,ensure_ascii=False));return 0 if receipt['ok'] else 1
if __name__=='__main__':sys.exit(main())
