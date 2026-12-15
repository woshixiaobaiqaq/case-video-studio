#!/usr/bin/env python3
"""一键装好运行环境（AI 发现缺依赖时自己跑，不需要用户手动装命令行工具）。

  python3 <插件>/lib/bootstrap.py           # 缺什么装什么，已装好的跳过
  python3 <插件>/lib/bootstrap.py --check   # 只检查不安装

装到哪（都在用户自己的电脑上，路径自动按本机生成）：
  ~/.case-video-studio/runtime/node_modules   Node 依赖：HyperFrames CLI、Playwright、three、esbuild、GSAP
  ~/.case-video-studio/venv                   Python 依赖：faster-whisper、numpy、Pillow、websockets
  Playwright 自带的 Chromium（本机已有 Google Chrome 时可跳过）
插件目录下的 node_modules 会指向上面的 runtime（Claude Code 安装插件时已经自动装好的话就直接用）。

系统前提（缺了会明确提示，不会偷偷装系统软件）：Node.js ≥ 22、Python ≥ 3.9、ffmpeg/ffprobe。
macOS 可以：brew install node ffmpeg
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent.parent
HOME = Path(os.environ.get('CASE_STUDIO_HOME', Path.home() / '.case-video-studio')).expanduser()
RUNTIME = HOME / 'runtime'
VENV = HOME / 'venv'
PY_DEPS = ('faster_whisper', 'numpy', 'PIL', 'websockets')
NODE_DEPS = ('hyperframes', 'playwright', 'playwright-core', 'three', 'esbuild', 'gsap')


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def lock_hash():
    return hashlib.sha256((PLUGIN / 'package-lock.json').read_bytes()).hexdigest()[:16]


def node_ok():
    n = shutil.which('node')
    if not n:
        return False, '没有 Node.js（需要 ≥ 22；macOS：brew install node）'
    v = run([n, '--version']).stdout.strip().lstrip('v')
    major = int(v.split('.')[0]) if v else 0
    return major >= 22, f'Node.js {v}' + ('' if major >= 22 else '（需要 ≥ 22）')


def ffmpeg_ok():
    miss = [x for x in ('ffmpeg', 'ffprobe') if not shutil.which(x)]
    return not miss, '缺 ' + '、'.join(miss) + '（macOS：brew install ffmpeg）' if miss else 'ffmpeg 已就绪'


def node_modules_complete(nm: Path):
    return nm.is_dir() and all((nm / d / 'package.json').is_file() for d in NODE_DEPS) and (nm / '.bin' / 'hyperframes').exists()


def venv_python():
    p = VENV / 'bin' / 'python'
    return p if p.exists() else None


def py_deps_ok(py):
    r = run([str(py), '-c', 'import ' + ','.join(PY_DEPS)])
    return r.returncode == 0


def chromium_found():
    cands = []
    cache = Path.home() / 'Library/Caches/ms-playwright'
    linux_cache = Path.home() / '.cache/ms-playwright'
    for c in (cache, linux_cache):
        if c.is_dir():
            cands += [d for d in c.iterdir() if d.name.startswith('chromium')]
    chrome = Path('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    return bool(cands) or chrome.exists()


def status():
    nm_plugin = PLUGIN / 'node_modules'
    s = {
        'node': node_ok(), 'ffmpeg': ffmpeg_ok(),
        'node_modules': (node_modules_complete(nm_plugin), str(nm_plugin)),
        'python_venv': (bool(venv_python() and py_deps_ok(venv_python())), str(VENV)),
        'chromium': (chromium_found(), 'Playwright Chromium 或本机 Google Chrome'),
    }
    return s


def ensure_node_modules(log):
    nm_plugin = PLUGIN / 'node_modules'
    if node_modules_complete(nm_plugin):
        log.append('Node 依赖：插件目录已装好')
        return
    RUNTIME.mkdir(parents=True, exist_ok=True)
    stamp = RUNTIME / '.lock-hash'
    if not (node_modules_complete(RUNTIME / 'node_modules') and stamp.exists() and stamp.read_text() == lock_hash()):
        for f in ('package.json', 'package-lock.json'):
            shutil.copyfile(PLUGIN / f, RUNTIME / f)
        log.append('Node 依赖：npm ci（约 400MB，一两分钟）…')
        r = subprocess.run(['npm', 'ci', '--no-audit', '--no-fund', '--ignore-scripts'], cwd=RUNTIME)
        if r.returncode != 0:
            raise SystemExit('npm ci 失败：检查网络或 npm 源后重跑')
        stamp.write_text(lock_hash())
    if nm_plugin.is_symlink() or not nm_plugin.exists():
        if nm_plugin.is_symlink():
            nm_plugin.unlink()
        nm_plugin.symlink_to(RUNTIME / 'node_modules', target_is_directory=True)
        log.append(f'Node 依赖：{nm_plugin} → {RUNTIME / "node_modules"}')
    else:
        log.append(f'插件目录已有不完整的 node_modules，未覆盖：{nm_plugin}（删掉后重跑本脚本）')


def ensure_chromium(log):
    if chromium_found():
        log.append('浏览器：已就绪')
        return
    cli = PLUGIN / 'node_modules' / '.bin' / 'playwright-core'
    log.append('浏览器：下载 Playwright Chromium（约 150MB）…')
    r = subprocess.run([str(cli), 'install', 'chromium'])
    if r.returncode != 0:
        raise SystemExit('Chromium 下载失败；也可以装 Google Chrome 后重跑')


def ensure_venv(log):
    py = venv_python()
    if py and py_deps_ok(py):
        log.append('Python 依赖：已就绪')
        return
    if not py:
        log.append(f'Python 依赖：建虚拟环境 {VENV} …')
        subprocess.run([sys.executable, '-m', 'venv', str(VENV)], check=True)
        py = venv_python()
    subprocess.run([str(py), '-m', 'pip', 'install', '-q', '--upgrade', 'pip'], check=False)
    r = subprocess.run([str(py), '-m', 'pip', 'install', '-q', '-r', str(PLUGIN / 'requirements.txt')])
    if r.returncode != 0:
        raise SystemExit('pip 安装失败：检查网络后重跑')
    log.append('Python 依赖：已安装')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    s = status()
    if a.check:
        print(json.dumps({k: {'ok': v[0], 'detail': v[1]} for k, v in s.items()}, ensure_ascii=False, indent=1))
        sys.exit(0 if all(v[0] for v in s.values()) else 1)
    pre = [s['node'][1] for _ in [0] if not s['node'][0]] + [s['ffmpeg'][1] for _ in [0] if not s['ffmpeg'][0]]
    if pre:
        raise SystemExit('缺系统前提，先装好再重跑：' + '；'.join(pre))
    log = []
    ensure_node_modules(log)
    ensure_chromium(log)
    ensure_venv(log)
    sys.path.insert(0, str(PLUGIN / 'lib'))
    import studio_config
    studio_config.bootstrap()
    log.append(f'配置与目录：{studio_config.CONFIG}')
    s = status()
    print(json.dumps({'log': log, 'ready': all(v[0] for v in s.values()),
                      'status': {k: v[0] for k, v in s.items()},
                      'api_key': '已设置' if studio_config.api_key() else '未设置（配音前需要：/plugin configure，或 studio_config.py set-key）'},
                     ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
