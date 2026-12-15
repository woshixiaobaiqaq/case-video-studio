#!/usr/bin/env python3
"""环境自检：依赖、个人配置、各风格包。缺依赖时让 AI 直接跑 lib/bootstrap.py 补装。"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent.parent.parent.parent
sys.path.insert(0, str(PLUGIN / 'lib'))
import studio_config  # noqa: E402


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.returncode, r.stdout


def main():
    out = {}
    code, txt = run([sys.executable, str(PLUGIN / 'lib' / 'bootstrap.py'), '--check'])
    out['runtime'] = json.loads(txt) if txt.strip().startswith('{') else txt
    cfg = studio_config.load()
    out['config'] = {k: cfg[k] for k in ('tts_speaker_id', 'tts_speech_rate', 'tts_loudness_rate', 'tts_pitch', 'tts_playback_speed', 'cases_root', 'output_dir', 'whisper_model', 'default_style')}
    out['config']['tts_api_key'] = '已设置' if studio_config.api_key() else '未设置'
    styles = {}
    for name in ('yiyi-packaging', 'yiyi-dotgrid', 'yiyi-dotgrid-native', 'sujian', 'yinghuo', 'doodle-broll'):
        styles[name] = (PLUGIN / 'skills' / name / 'SKILL.md').is_file()
    wd = PLUGIN / 'skills' / 'sujian' / 'scripts' / 'doctor.py'
    if wd.is_file():
        c, t = run([sys.executable, str(wd)])
        try:
            styles['sujian_doctor'] = json.loads(t).get('status')
        except Exception:
            styles['sujian_doctor'] = 'UNKNOWN'
    out['skills'] = styles
    ready = code == 0
    out['next'] = '环境就绪' if ready else f'缺依赖：运行 python3 "{PLUGIN}/lib/bootstrap.py"（AI 可以直接跑，不用问用户）'
    if not studio_config.api_key():
        out['next'] += '；配音前要填 API Key：/plugin configure，或让用户在终端运行 python3 "' + str(PLUGIN / 'lib' / 'studio_config.py') + '" set-key'
    print(json.dumps(out, ensure_ascii=False, indent=1))
    sys.exit(0 if ready else 1)


if __name__ == '__main__':
    main()
