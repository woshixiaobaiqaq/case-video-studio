#!/usr/bin/env python3
"""case-video-studio 的个人配置读写。

配置放在插件外面，插件升级不会覆盖：
  ~/.case-video-studio/config.json   普通配置（音色、语速、目录等）
  ~/.case-video-studio/secrets.env   密钥（权限 600，只存 API Key）
可用环境变量 CASE_STUDIO_HOME 换目录。

读取优先级（高 → 低）：
  环境变量 CASE_STUDIO_<KEY 大写>  >  config.json  >  插件 /plugin configure 填的值  >  默认值
密钥：环境变量 VOLCENGINE_TTS_API_KEY  >  CLAUDE_PLUGIN_OPTION_TTS_API_KEY  >  secrets.env

命令：
  python3 studio_config.py show              # 打印当前生效配置（密钥只显示是否已设置）
  python3 studio_config.py set KEY VALUE     # 写一项普通配置
  python3 studio_config.py set-key           # 交互输入 API Key（不回显，不进聊天记录）
  python3 studio_config.py sync-from-plugin  # 同步 /plugin configure 填的值，并按本机用户目录建好配置和文件夹（会话启动钩子自动跑）
"""
from __future__ import annotations

import getpass
import json
import os
import stat
import sys
from pathlib import Path

HOME = Path(os.environ.get('CASE_STUDIO_HOME', Path.home() / '.case-video-studio')).expanduser()
CONFIG = HOME / 'config.json'
SECRETS = HOME / 'secrets.env'
KEY_ENV = 'VOLCENGINE_TTS_API_KEY'

DEFAULTS = {
    # 配音：火山引擎豆包语音合成 2.0
    'tts_speaker_id': 'zh_male_liufei_uranus_bigtts',   # 刘飞 2.0；换成你在控制台开通的音色 ID
    'tts_speech_rate': 28,      # -50..100
    'tts_loudness_rate': 28,    # -50..100
    'tts_pitch': 0,             # -12..12
    'tts_instruction': '中文口播；自然清楚、节奏明快；像给朋友讲一个新功能，具体动作讲清楚；英文产品名读顺，数字和关键词稍重读，结尾干净收束。',
    'tts_resource_id': 'seed-tts-2.0',
    'tts_playback_speed': 1.0,  # 合成后整体变速；默认原速
    # 转写
    'whisper_model': 'small',   # faster-whisper 模型：tiny/base/small/medium/large-v3/large-v3-turbo
    'whisper_language': 'zh',
    # 目录
    'cases_root': str(Path.home() / 'CaseVideos' / 'cases'),        # 案例目录都建在这里（也用来统计往期效果用量）
    'output_dir': str(Path.home() / 'CaseVideos' / 'delivery'),      # 成片交付目录
    'bgm_dir': '',              # 你的背景音乐库（可空）
    # 画面
    'default_style': 'yiyi-packaging',
    'pr_asset_root': '',        # PR 动效层的涂鸦/媒体素材包根目录（可空；不填只用关键帧动作）
    'fps': 30,
    'canvas': 'landscape',
    # 混音
    'bgm_base_db': -24.5,       # 有人声时背景音乐电平
    'bgm_pause_db': -20.5,      # 人声停顿处抬到的电平
    'bgm_fade_in': 0.65,
    'bgm_fade_out': 2.25,
    'target_lufs': -15.0,
    'true_peak_db': -0.5,
}
INT_KEYS = {'tts_speech_rate', 'tts_loudness_rate', 'tts_pitch', 'fps'}
FLOAT_KEYS = {'tts_playback_speed', 'bgm_base_db', 'bgm_pause_db', 'bgm_fade_in', 'bgm_fade_out', 'target_lufs', 'true_peak_db'}
PLUGIN_KEYS = ['tts_speaker_id', 'tts_speech_rate', 'tts_loudness_rate', 'tts_pitch', 'tts_instruction',
               'whisper_model', 'cases_root', 'output_dir', 'bgm_dir', 'default_style', 'pr_asset_root']


def use_venv():
    """有 bootstrap 装好的虚拟环境就切过去跑（脚本开头调用；用户不用管 Python 环境）。"""
    venv_py = HOME / 'venv' / 'bin' / 'python'
    if os.environ.get('CASE_STUDIO_NO_VENV') or not venv_py.exists():
        return
    if Path(sys.prefix).resolve() == (HOME / 'venv').resolve():
        return
    os.execv(str(venv_py), [str(venv_py)] + sys.argv)


def _coerce(key, value):
    if value is None or value == '':
        return value
    if key in INT_KEYS:
        return int(float(value))
    if key in FLOAT_KEYS:
        return float(value)
    return value


def _read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8'))
    except FileNotFoundError:
        return {}


def load() -> dict:
    cfg = dict(DEFAULTS)
    for key in PLUGIN_KEYS:  # /plugin configure 填的值（只有钩子进程拿得到，平时由 sync 写进 config.json）
        v = os.environ.get('CLAUDE_PLUGIN_OPTION_' + key.upper())
        if v not in (None, ''):
            cfg[key] = _coerce(key, v)
    for key, v in _read_json(CONFIG).items():
        if v not in (None, ''):
            cfg[key] = _coerce(key, v)
    for key in DEFAULTS:
        v = os.environ.get('CASE_STUDIO_' + key.upper())
        if v not in (None, ''):
            cfg[key] = _coerce(key, v)
    if cfg.get('default_style') == 'xingsha':   # 2.0.0 起星砂改名为一亿包装版
        cfg['default_style'] = 'yiyi-packaging'
    return cfg


def api_key() -> str:
    for name in (KEY_ENV, 'CLAUDE_PLUGIN_OPTION_TTS_API_KEY'):
        if os.environ.get(name):
            return os.environ[name]
    if SECRETS.exists():
        for line in SECRETS.read_text(encoding='utf-8').splitlines():
            if line.startswith(KEY_ENV + '='):
                return line.split('=', 1)[1].strip()
    return ''


def _ensure_home():
    HOME.mkdir(parents=True, exist_ok=True)
    os.chmod(HOME, 0o700)


def _write_secret(value):
    _ensure_home()
    fd = os.open(SECRETS, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(f'{KEY_ENV}={value}\n')
    os.chmod(SECRETS, stat.S_IRUSR | stat.S_IWUSR)


def set_value(key, value):
    if key not in DEFAULTS:
        raise SystemExit(f'未知配置项 {key}；可用：{", ".join(DEFAULTS)}')
    _ensure_home()
    data = _read_json(CONFIG)
    data[key] = _coerce(key, value)
    CONFIG.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def bootstrap():
    """第一次使用时自动建好配置文件和目录（按本机用户目录），不需要手动改路径。"""
    _ensure_home()
    if not CONFIG.exists():
        CONFIG.write_text(json.dumps({k: DEFAULTS[k] for k in ('cases_root', 'output_dir')}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    cfg = load()
    for key in ('cases_root', 'output_dir'):
        Path(cfg[key]).expanduser().mkdir(parents=True, exist_ok=True)


def sync_from_plugin():
    """会话启动钩子调用：把 /plugin configure 的值写进本地配置。已手动写过的项不覆盖。不打印任何密钥。"""
    changed = []
    data = _read_json(CONFIG)
    for key in PLUGIN_KEYS:
        v = os.environ.get('CLAUDE_PLUGIN_OPTION_' + key.upper())
        if v not in (None, '') and key not in data:
            data[key] = _coerce(key, v)
            changed.append(key)
    if changed:
        _ensure_home()
        CONFIG.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    k = os.environ.get('CLAUDE_PLUGIN_OPTION_TTS_API_KEY', '')
    if k and k != api_key_from_file():
        _write_secret(k)
        changed.append('tts_api_key')
    return changed


def api_key_from_file():
    if not SECRETS.exists():
        return ''
    for line in SECRETS.read_text(encoding='utf-8').splitlines():
        if line.startswith(KEY_ENV + '='):
            return line.split('=', 1)[1].strip()
    return ''


def main(argv):
    if not argv or argv[0] == 'show':
        cfg = load()
        cfg['tts_api_key'] = '已设置' if api_key() else '未设置'
        cfg['_config_file'] = str(CONFIG)
        print(json.dumps(cfg, ensure_ascii=False, indent=1))
    elif argv[0] == 'set' and len(argv) == 3:
        set_value(argv[1], argv[2])
        print(f'已写入 {argv[1]}')
    elif argv[0] == 'set-key':
        value = getpass.getpass('粘贴火山引擎语音 API Key（不回显）：').strip()
        if not value:
            raise SystemExit('没有输入，未改动')
        _write_secret(value)
        print(f'已保存到 {SECRETS}（权限 600）')
    elif argv[0] == 'sync-from-plugin':
        try:
            sync_from_plugin()
            bootstrap()
        except Exception:
            pass  # 钩子不能拖住会话启动
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == '__main__':
    raise SystemExit(main(sys.argv[1:]))
