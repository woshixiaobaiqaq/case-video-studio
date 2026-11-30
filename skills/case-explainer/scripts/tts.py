#!/usr/bin/env python3
"""配音：火山引擎豆包语音合成 2.0（音色、语速、音量、音调、语音指令都读插件配置）。

  tts.py --case <案例目录>                    # 读 voice/script.txt，产出 voice/narration.wav
  tts.py --case <案例目录> --dry-run          # 只打印请求参数，不发请求、不花钱
  tts.py --case <案例目录> --status           # 看付费账本

路线：先走 HTTP 单向流式；返回 403 / 45000030（资源未授权）时，同一个 Key、同一音色参数改走 WebSocket 双向流式。
付费保护：
  - 每次请求先在 voice/paid_requests.json 里登记 reserved，结果出来再改 succeeded / failed_no_audio / unknown_outcome
  - 账本里有 reserved 或 unknown_outcome 时拒绝再发（先去控制台核对扣费）
  - 同一份稿子已经合成成功过就拒绝重发（要重配用 --new-take，并且确认要花钱）
  - 不自动重试
Key 只从环境变量 / 本机密钥文件读，不写进项目、日志或回执。
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import codecs
import datetime as dt
import hashlib
import json
import os
import shutil
import subprocess
import sys
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent.parent / 'lib'))
import studio_config  # noqa: E402

studio_config.use_venv()

HTTP_URL = 'https://openspeech.bytedance.com/api/v3/tts/unidirectional'
WS_URL = 'wss://openspeech.bytedance.com/api/v3/tts/bidirection'
UNRESOLVED = ('reserved', 'unknown_outcome')


def now():
    return dt.datetime.now().astimezone().isoformat(timespec='seconds')


def sha_bytes(b):
    return hashlib.sha256(b).hexdigest()


def read_json(p, default):
    try:
        return json.loads(Path(p).read_text(encoding='utf-8'))
    except FileNotFoundError:
        return default


def write_json(p, v):
    p = Path(p)
    tmp = p.with_suffix(p.suffix + '.tmp')
    tmp.write_text(json.dumps(v, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    os.replace(tmp, p)


def params(cfg, text):
    return {
        'speaker': cfg['tts_speaker_id'],
        'audio_params': {'format': 'mp3', 'sample_rate': 48000,
                         'speech_rate': int(cfg['tts_speech_rate']), 'loudness_rate': int(cfg['tts_loudness_rate'])},
        'additions': json.dumps({'post_process': {'pitch': int(cfg['tts_pitch'])},
                                 'context_texts': [cfg['tts_instruction']]}, ensure_ascii=False),
        'text': text,
    }


def validate(cfg):
    for k, lo, hi in (('tts_speech_rate', -50, 100), ('tts_loudness_rate', -50, 100), ('tts_pitch', -12, 12)):
        if not lo <= int(cfg[k]) <= hi:
            raise SystemExit(f'{k}={cfg[k]} 超出范围 {lo}..{hi}')
    if not str(cfg['tts_speaker_id']).strip():
        raise SystemExit('没有配置音色 tts_speaker_id')


# ---------- HTTP ----------
class Provider403(Exception):
    def __init__(self, logid, body):
        super().__init__('403')
        self.logid, self.body = logid, body


def http_synth(p, key, request_id, resource_id):
    req = Request(HTTP_URL, method='POST', data=json.dumps({'req_params': {**p, 'audio_params': {**p['audio_params'], 'enable_subtitle': True}}}, ensure_ascii=False).encode('utf-8'),
                  headers={'X-Api-Key': key, 'X-Api-Resource-Id': resource_id, 'X-Api-Request-Id': request_id,
                           'Content-Type': 'application/json'})
    try:
        resp = urlopen(req, timeout=120)
    except HTTPError as e:
        body = e.read(8192).decode('utf-8', 'replace')
        if e.code == 403 and '45000030' in body:
            raise Provider403(e.headers.get('X-Tt-Logid', ''), body[:300])
        raise
    audio, buf, dec = bytearray(), '', json.JSONDecoder()
    utf8 = codecs.getincrementaldecoder('utf-8')()
    with resp:
        logid = resp.headers.get('X-Tt-Logid', '')
        while True:
            part = resp.read(65536)
            buf += utf8.decode(part, final=not part)
            while buf.strip():
                buf = buf.lstrip()
                try:
                    item, end = dec.raw_decode(buf)
                except json.JSONDecodeError:
                    break
                buf = buf[end:]
                if item.get('code') not in (0, 20000000):
                    raise RuntimeError(f'服务端返回错误 code={item.get("code")} message={str(item.get("message"))[:120]}')
                if item.get('data'):
                    audio.extend(base64.b64decode(item['data']))
            if not part:
                break
    if not audio:
        raise RuntimeError('响应里没有音频')
    return bytes(audio), logid


# ---------- WebSocket ----------
def ws_synth(p, key, request_id, resource_id):
    sys.path.insert(0, str(HERE))
    from volc_protocols import EventType, Message, MsgType, MsgTypeFlagBits
    import websockets

    async def run():
        headers = {'X-Api-Key': key, 'X-Api-Resource-Id': resource_id, 'X-Api-Connect-Id': request_id}
        audio = bytearray()
        async with websockets.connect(WS_URL, additional_headers=headers, open_timeout=20, max_size=16 * 1024 * 1024) as ws:
            logid = ws.response.headers.get('X-Tt-Logid', '')

            async def send(event, sid='', body=None):
                m = Message(type=MsgType.FullClientRequest, flag=MsgTypeFlagBits.WithEvent)
                m.event, m.session_id = event, sid
                m.payload = json.dumps(body or {}, ensure_ascii=False).encode('utf-8')
                await ws.send(m.marshal())

            async def recv():
                m = Message.from_bytes(await asyncio.wait_for(ws.recv(), timeout=30))
                if m.type == MsgType.Error or m.event in (EventType.ConnectionFailed, EventType.SessionCanceled, EventType.SessionFailed):
                    raise RuntimeError('WebSocket 会话失败')
                return m

            ns = {'user': {'uid': 'case-video-studio'}, 'namespace': 'BidirectionalTTS'}
            session = {k: v for k, v in p.items() if k != 'text'}
            await send(EventType.StartConnection)
            await recv()
            await send(EventType.StartSession, request_id, {**ns, 'event': 100, 'req_params': session})
            await recv()
            await send(EventType.TaskRequest, request_id, {**ns, 'event': 200, 'req_params': {'text': p['text']}})
            await send(EventType.FinishSession, request_id)
            while True:
                m = await recv()
                if m.type == MsgType.AudioOnlyServer:
                    audio.extend(m.payload)
                if m.event == EventType.SessionFinished:
                    break
            try:
                await send(EventType.FinishConnection)
            except Exception:
                pass
        if not audio:
            raise RuntimeError('WebSocket 会话结束但没有音频')
        return bytes(audio), logid

    return asyncio.run(asyncio.wait_for(run(), timeout=180))


# ---------- 后处理 ----------
def normalize(src, dst, speed):
    af = ['aresample=48000']
    if abs(speed - 1.0) > 1e-3:
        af.insert(0, f'atempo={speed}')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-af', ','.join(af), '-ac', '2', '-c:a', 'pcm_s16le', str(dst)], check=True)
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(dst)], capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--case', required=True, type=lambda s: Path(s).expanduser().resolve())
    ap.add_argument('--script', help='默认 <案例>/voice/script.txt')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--status', action='store_true')
    ap.add_argument('--new-take', action='store_true', help='同一份稿子再合成一次（会再次计费）')
    a = ap.parse_args()

    voice = a.case / 'voice'
    voice.mkdir(exist_ok=True)
    ledger_path = voice / 'paid_requests.json'
    ledger = read_json(ledger_path, {'requests': []})
    if a.status:
        print(json.dumps(ledger, ensure_ascii=False, indent=1))
        return
    script = Path(a.script).expanduser() if a.script else voice / 'script.txt'
    text = script.read_text(encoding='utf-8').strip()
    if not text:
        raise SystemExit(f'{script} 是空的')
    cfg = studio_config.load()
    validate(cfg)
    p = params(cfg, text)
    tsha = sha_bytes(text.encode('utf-8'))
    if a.dry_run:
        shown = {**p, 'text': text[:60] + ('…' if len(text) > 60 else '')}
        print(json.dumps({'endpoint': HTTP_URL, 'fallback': WS_URL, 'resource_id': cfg['tts_resource_id'], 'chars': len(text),
                          'req_params': shown, 'api_key': '已设置' if studio_config.api_key() else '未设置'}, ensure_ascii=False, indent=1))
        return

    bad = [r for r in ledger['requests'] if r['status'] in UNRESOLVED]
    if bad:
        raise SystemExit(f'账本里有未结清的请求 {bad[0]["request_id"]}（{bad[0]["status"]}）：先到控制台核对是否扣费，再手动把状态改成 succeeded/failed_no_audio')
    if not a.new_take and any(r['status'] == 'succeeded' and r['text_sha256'] == tsha for r in ledger['requests']):
        raise SystemExit('这份稿子已经合成成功过；要重配加 --new-take（会再次计费）')
    key = studio_config.api_key()
    if not key:
        raise SystemExit('没有 API Key：在 /plugin configure 里填，或运行 python3 <插件>/lib/studio_config.py set-key')

    routes = ['http', 'ws']
    for route in routes:
        rid = str(uuid.uuid4())
        row = {'request_id': rid, 'route': route, 'status': 'reserved', 'at': now(), 'text_sha256': tsha,
               'chars': len(text), 'speaker': cfg['tts_speaker_id']}
        ledger['requests'].append(row)
        write_json(ledger_path, ledger)
        try:
            audio, logid = (http_synth if route == 'http' else ws_synth)(p, key, rid, cfg['tts_resource_id'])
        except Provider403 as e:
            row.update(status='failed_no_audio', provider_log_id=e.logid, note='HTTP 403 45000030 资源未授权，没有收到音频；改走 WebSocket')
            write_json(ledger_path, ledger)
            continue
        except Exception as e:
            row.update(status='unknown_outcome', error=type(e).__name__, note=str(e)[:200])
            write_json(ledger_path, ledger)
            raise SystemExit(f'请求结果不确定（{type(e).__name__}）：不自动重试，先到控制台核对扣费。')
        take = voice / f'take_{dt.datetime.now().strftime("%Y%m%d-%H%M%S")}'
        take.mkdir()
        (take / 'source_audio.mp3').write_bytes(audio)
        wav = take / 'narration.wav'
        dur = normalize(take / 'source_audio.mp3', wav, float(cfg['tts_playback_speed']))
        receipt = {'request_id': rid, 'route': route, 'endpoint': HTTP_URL if route == 'http' else WS_URL,
                   'resource_id': cfg['tts_resource_id'], 'provider_log_id': logid, 'at': now(),
                   'speaker': cfg['tts_speaker_id'], 'speech_rate': cfg['tts_speech_rate'], 'loudness_rate': cfg['tts_loudness_rate'],
                   'pitch': cfg['tts_pitch'], 'instruction': cfg['tts_instruction'], 'playback_speed': cfg['tts_playback_speed'],
                   'text_sha256': tsha, 'source_audio_sha256': sha_bytes(audio), 'narration_wav': str(wav.relative_to(a.case)),
                   'duration_s': round(dur, 3), 'frames_30fps': round(dur * 30)}
        write_json(take / 'voice_receipt.json', receipt)
        shutil.copyfile(wav, voice / 'narration.wav')
        row.update(status='succeeded', provider_log_id=logid, take=take.name, duration_s=round(dur, 3))
        write_json(ledger_path, ledger)
        print(json.dumps({'status': 'succeeded', 'route': route, 'narration': str(voice / 'narration.wav'),
                          'duration_s': round(dur, 3), 'frames_30fps': round(dur * 30)}, ensure_ascii=False, indent=1))
        return
    raise SystemExit('两条路线都没拿到音频')


if __name__ == '__main__':
    main()
