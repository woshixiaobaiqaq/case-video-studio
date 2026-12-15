#!/usr/bin/env python3
"""Build an immutable, local HTML/SVG video project from a validated edit plan."""
import argparse, hashlib, html, json, math, shutil, subprocess
from pathlib import Path
from validate_input import validate, sha, run
from templates import render_template, CATALOG
ROOT = Path(__file__).resolve().parents[1]

def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')

def build(input_path, output):
    source=Path(input_path).resolve(); source_hash=sha(source); plan=validate(source)
    out=Path(output).resolve()
    protected=[ROOT,Path.home()/'Movies/JianyingPro/User Data/Projects']
    if any(out==v or v in out.parents for v in protected):raise ValueError('输出不得进入Skill源码或剪映已安装草稿目录')
    if out.exists(): raise ValueError('输出目录必须不存在，避免覆盖现有工程')
    out.mkdir(parents=True)
    for name in ['assets','runtime','production','qc']: (out/name).mkdir()
    portable=json.loads(source.read_text(encoding='utf-8'))
    if sha(source)!=source_hash:raise ValueError('构建时输入发生变化，请从稳定输入重试')
    for p in (ROOT/'assets/runtime').iterdir():
        if p.is_file(): shutil.copy2(p,out/('preview.html' if p.name=='preview.html' else 'runtime/'+p.name))
    import os
    cands=[Path(os.environ['YIYI_DOTGRID_GSAP'])] if os.environ.get('YIYI_DOTGRID_GSAP') else []
    cands+=[r/'node_modules/gsap/dist/gsap.min.js' for r in (ROOT, ROOT.parents[1], Path.home()/'.case-video-studio'/'runtime')]
    gsap=next((c for c in cands if c.is_file()),None)
    if gsap is None: raise ValueError('缺少GSAP；在插件根目录运行 npm install（或设置 YIYI_DOTGRID_GSAP 指向 gsap.min.js）')
    shutil.copy2(gsap,out/'runtime/gsap.min.js')
    for p in (ROOT/'assets/fonts').iterdir():
        if p.is_file() and p.suffix.lower() in ('.otf','.ttf'): shutil.copy2(p,out/'assets'/p.name)
    copies={}
    def copy_asset(path, expected=None):
        path=Path(path)
        digest=sha(path)
        if expected and digest!=expected:raise ValueError(f'构建时素材hash漂移:{path}')
        if digest not in copies:
            dest='assets/'+digest[:20]+path.suffix.lower()
            shutil.copy2(path,out/dest)
            if sha(out/dest)!=digest:raise ValueError(f'复制时素材发生变化:{path}')
            copies[digest]=dest
        return copies[digest]
    for asset in plan['assets'].values(): asset['path']=copy_asset(asset['path'],asset['sha256'])
    for scene in plan['scenes']:
        length=scene['end_frame']-scene['start_frame']
        for b in scene['bindings']:
            original=b['path']; b['path']=copy_asset(original,b['sha256'])
            if b['kind']=='video':
                folder=out/'assets'/('frames_'+scene['id']+'_'+b['slot']);folder.mkdir()
                x,y,w,h=b['crop']
                vf=f'crop={int(w)}:{int(h)}:{int(x)}:{int(y)}:exact=1,fps={plan["fps"]}'
                run(['ffmpeg','-hide_banner','-loglevel','error','-ss',str(b['source_in']),'-i',str(out/b['path']),'-an','-vf',vf,'-frames:v',str(length),'-start_number','0',str(folder/'%06d.png')])
                frames=sorted(folder.glob('*.png'))
                if len(frames)!=length: raise ValueError(f'{scene["id"]}/{b["slot"]}:解码帧不足{len(frames)}/{length}')
                b['frames']=[str(p.relative_to(out)) for p in frames]
                b['decoded_width']=int(w);b['decoded_height']=int(h)
    # Mix at the output clock; optional source audio must be explicit in the plan.
    args=['ffmpeg','-hide_banner','-loglevel','error']
    for a in plan['audio']:
        original=a['path'];a['path']=copy_asset(original,a['sha256']);args+=['-i',str(out/a['path'])]
    duration=plan['frames']/plan['fps']; filters=[]
    for i,a in enumerate(plan['audio']):
        seconds=(a['end_frame']-a['start_frame'])/plan['fps']
        expr=f'[{i}:a]atrim=start={a["source_in"]}:duration={seconds},asetpts=PTS-STARTPTS,aresample=48000,volume={a["volume"]}'
        if a.get('fade_in',0):expr+=f',afade=t=in:st=0:d={a["fade_in"]}'
        if a.get('fade_out',0):expr+=f',afade=t=out:st={seconds-a["fade_out"]}:d={a["fade_out"]}'
        delay=round(a['start_frame']/plan['fps']*48000)
        expr+=f',adelay={delay}S:all=1[a{i}]';filters.append(expr)
    if plan['audio']:
        filters.append(''.join(f'[a{i}]' for i in range(len(plan['audio'])))+f'amix=inputs={len(plan["audio"])}:normalize=0,apad,atrim=duration={duration}[mix]')
        args+=['-filter_complex',';'.join(filters),'-map','[mix]','-ar','48000','-ac','2','-c:a','pcm_s16le',str(out/'assets/mix.wav')]
    else: args+=['-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',str(duration),'-c:a','pcm_s16le',str(out/'assets/mix.wav')]
    run(args)
    markup=[]
    def image_for(scene):
        bindings={b['slot']:b for b in scene['bindings']}
        def image(slot,x,y,w,h,round_radius=0):
            if slot not in bindings: raise ValueError(f'缺少素材槽{slot}')
            b=bindings[slot]; video=b['kind']=='video'
            width=b.get('decoded_width',b['width']);height=b.get('decoded_height',b['height'])
            crop=[0,0,width,height] if video else b['crop'];path=b['frames'][0] if video else b['path']
            radius=f' style="border-radius:{round_radius}px;overflow:hidden"' if round_radius else ''
            return f'<svg x="{x}" y="{y}" width="{w}" height="{h}" viewBox="{" ".join(map(str,crop))}" preserveAspectRatio="xMidYMid slice"{radius}><image data-media-slot="{slot}" href="{html.escape(path,quote=True)}" width="{width}" height="{height}" /></svg>'
        return image
    for scene in plan['scenes']:
        tpl=render_template(scene,{'prefix':scene['id'],'duration':(scene['end_frame']-scene['start_frame'])/plan['fps'],'image':image_for(scene)})
        main=next(b for b in scene['bindings'] if b['slot']=='main')
        isvideo=main['kind']=='video';width=main.get('decoded_width',main['width']);height=main.get('decoded_height',main['height'])
        crop=[0,0,width,height] if isvideo else main['crop']; path=main['frames'][0] if isvideo else main['path']
        highlights=''.join(f'<rect data-highlight="{i}" x="{v["rect"][0]}" y="{v["rect"][1]}" width="{v["rect"][2]}" height="{v["rect"][3]}" fill="#ffe14a" fill-opacity="0.48" style="mix-blend-mode:multiply" />' for i,v in enumerate(scene.get('highlights',[])))
        markup.append(f'''<div class="scene clip" id="scene-{scene['id']}" data-scene-id="{scene['id']}" data-start="{scene['start_frame']/plan['fps']}" data-duration="{(scene['end_frame']-scene['start_frame'])/plan['fps']}" data-track-index="2">
<div class="main-wrap"><svg class="main-source" viewBox="{' '.join(map(str,crop))}" preserveAspectRatio="none"><image data-media-slot="main" href="{html.escape(path,quote=True)}" width="{width}" height="{height}"/>{highlights}</svg></div>
<svg class="support" viewBox="0 0 960 280">{tpl['support']}</svg><svg class="overlay" viewBox="0 0 960 720">{tpl['overlay']}</svg></div>''')
    for key,asset in plan['assets'].items(): portable['assets'][key]['path']=asset['path']
    for i,a in enumerate(plan['audio']): portable['audio'][i]['path']=a['path']
    write_json(out/'input.json',portable)
    plan.pop('input_path',None)
    write_json(out/'production/plan.json',plan)
    title=''.join('<div data-check-text="true">'+html.escape(t)+'</div>' for t in plan['title'])
    doc=f'''<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=1080"><title>{html.escape(plan['task_id'])}</title><link rel="stylesheet" href="runtime/style.css"></head><body><div id="root" data-composition-id="main" data-start="0" data-duration="{duration}" data-width="1080" data-height="1920"><div id="background"></div><div id="title">{title}</div>{''.join(markup)}<div id="material-frame"></div><div id="flowers"></div><div id="caption" data-caption-owner="ordinary" data-check-text="true"></div><audio id="mix" src="assets/mix.wav" data-start="0" data-duration="{duration}" data-volume="1"></audio></div><script src="runtime/gsap.min.js"></script><script src="runtime/engine.js"></script></body></html>'''
    (out/'index.html').write_text(doc,encoding='utf-8')
    files={str(p.relative_to(out)):sha(p) for p in sorted(out.rglob('*')) if p.is_file()}
    receipt={'schema_version':'yiyi-dotgrid-build/1','ok':True,'input_sha256':sha(out/'input.json'),'source_input_sha256':source_hash,'plan_sha256':sha(out/'production/plan.json'),'file_hashes':files}
    write_json(out/'production/build-receipt.json',receipt)
    print(json.dumps({'ok':True,'project':str(out),'frames':plan['frames'],'templates':sorted(set(s['template'] for s in plan['scenes']))},ensure_ascii=False))
    return out
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--input',required=True);parser.add_argument('--output',required=True);ns=parser.parse_args()
    try:build(ns.input,ns.output)
    except (ValueError,subprocess.CalledProcessError) as e:parser.exit(1,str(e)+'\n')
