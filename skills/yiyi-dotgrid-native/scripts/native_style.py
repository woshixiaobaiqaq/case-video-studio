#!/usr/bin/env python3
"""一亿·点阵原生版：检查资源、列出 10 类关键词入场、生成离线原生外壳（标题/点阵/黄框/字幕）。

Python standard library only. No network, application control or installation.
"""
import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from uuid import UUID, uuid4

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
FONT_FILES = ('SourceHanSansCN-Medium.otf', 'YouSheBiaoTiHei.ttf')
MEDIA = ('dotgrid_1080x1920_loop10s.mp4', 'yellow_round_420x560.png',
         'neutral_1440x1080.png')
EFFECT_DESCRIPTIONS = {
    'directional_blur_right': '向右模糊；适合单次转折强调，避免整片重复。',
    'slide_right': '向右滑动；适合收入、推进或沿右方向出现的信息。',
    'slide_up': '向上滑动；适合新增要求、费用或向上承接的结论。',
    'reveal_up': '向上露出；适合揭示约束、条件或此前隐藏的信息。',
    'slide_left': '向左滑动；适合与右侧元素形成方向对照。',
    'bounce_up': '向上弹入；适合短促、具体、轻量的例子。',
    'fade': '渐显；适合持续状态、固定成本和需要安静阅读的信息。',
    'enlarge': '放大；适合关注度或利用程度增加的关键词。',
    'shrink': '缩小；适合收缩、压缩和空间被挤占的关键词。',
    'feather_wipe_right': '羽化向右擦开；适合展开问题或逐步揭示结论。',
}


def read_json(path):
    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('Duplicate JSON field: ' + key)
            result[key] = value
        return result
    with Path(path).open(encoding='utf-8') as handle:
        return json.load(handle, object_pairs_hook=unique_object)


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def write_json(path, value):
    with Path(path).open('x', encoding='utf-8') as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write('\n')


def resources():
    config = read_json(ASSETS / 'local-resources.json')
    if config.get('kind') != 'yiyi-dotgrid-native-resources':
        raise ValueError('Unexpected local-resources.json')
    return config


def jianying_cache():
    raw = os.environ.get('YIYI_JIANYING_CACHE') or '~/Movies/JianyingPro/User Data/Cache'
    return Path(raw).expanduser()


def jy(path):
    """@jycache/... -> 本机剪映效果缓存里的绝对路径"""
    return str(jianying_cache() / path[len('@jycache/'):]) if path.startswith('@jycache/') else path


def font_file(name, config):
    for rel in config['font_dirs']:
        candidate = (ROOT / rel / name).resolve()
        if candidate.is_file():
            return candidate
    raise ValueError('找不到字体 ' + name + '（应随插件在 skills/yiyi-dotgrid/assets/fonts/）')


def resolve_tokens(node, fonts):
    if isinstance(node, dict):
        return {key: resolve_tokens(child, fonts) for key, child in node.items()}
    if isinstance(node, list):
        return [resolve_tokens(child, fonts) for child in node]
    if isinstance(node, str):
        if node.startswith('@font/'):
            return fonts[node[len('@font/'):]]
        if node.startswith('@jycache/'):
            return jy(node)
    return node


def check_file(path, expected, label):
    path = Path(path)
    result = {'kind': label, 'path': str(path), 'expected_sha256': expected,
              'exists': path.is_file(), 'ok': False}
    if path.is_file():
        result['sha256'] = sha256(path)
        result['ok'] = result['sha256'] == expected
    return result


def check_directory(path, label):
    path = Path(path)
    return {'kind': label, 'path': str(path), 'exists': path.is_dir(),
            'ok': path.is_dir()}


def doctor():
    config = resources()
    checks = []
    for name, expected in config['bundled_asset_hashes'].items():
        if Path(name).name != name:
            raise ValueError('Bundled asset names must be direct filenames')
        checks.append(check_file(ASSETS / name, expected, 'bundled_asset'))
    for name in config['fonts']:
        try:
            checks.append({'kind': 'font', 'path': str(font_file(name, config)), 'ok': True})
        except ValueError as error:
            checks.append({'kind': 'font', 'path': name, 'ok': False, 'error': str(error)})
    warnings = []
    for path in config['native_masks']:
        item = check_directory(jy(path), 'native_mask')
        (checks if item['ok'] else warnings).append(item)
    palette = read_json(ASSETS / 'keyword-entries.json')
    if set(palette) != set(EFFECT_DESCRIPTIONS):
        raise ValueError('Expected the ten registered keyword-entry families')
    for family, item in palette.items():
        check = check_directory(jy(item['animation']['path']), 'keyword_effect')
        check['family'] = family
        (checks if check['ok'] else warnings).append(check)
    return {'command': 'doctor', 'jianying_cache': str(jianying_cache()),
            'ok': all(item['ok'] for item in checks), 'checks': checks,
            'jianying_cache_missing': warnings,
            'hint': '缺的剪映效果（圆角蒙版、关键词入场）在剪映里手动用一次就会进本机缓存；剪映缓存不在默认位置时设 YIYI_JIANYING_CACHE。' if warnings else '',
            'network_accessed': False, 'ui_accessed': False,
            'installed_draft_written': False, 'native_dynamic_review': False}


def safe_output(raw, config):
    requested = Path(raw).expanduser()
    if not requested.is_absolute():
        raise ValueError('--out must be an absolute, new directory')
    output = requested.resolve()
    protected = [ROOT, (Path.home() / 'Movies/JianyingPro/User Data/Projects').resolve()]
    for tree in protected:
        if output == tree or tree in output.parents or output in tree.parents:
            raise ValueError('Output overlaps a protected Skill/library/project tree: ' + str(tree))
    if os.path.lexists(requested) or os.path.lexists(output):
        raise ValueError('Output exists; nothing was overwritten: ' + str(output))
    return output


def required_fields(value, names, label):
    if not isinstance(value, dict):
        raise ValueError(label + ' must be a JSON object')
    if set(value) != set(names):
        raise ValueError(label + ' fields differ: missing=' + str(sorted(set(names) - set(value)))
                         + ', unknown=' + str(sorted(set(value) - set(names))))


def integer(value, label, minimum):
    if type(value) is not int or value < minimum:
        raise ValueError(label + ' must be an integer >= ' + str(minimum))
    return value


def single_line(value, label):
    breaks = '\r\n\v\f\x85\u2028\u2029'
    if not isinstance(value, str) or not value.strip() or any(c in value for c in breaks):
        raise ValueError(label + ' must be a nonempty single line')
    return value


def validate_input(value):
    required_fields(value, ('task_id', 'title', 'duration_us', 'captions'), 'input')
    single_line(value['task_id'], 'task_id')
    duration = integer(value['duration_us'], 'duration_us', 1)
    title = value['title']
    if not isinstance(title, str):
        raise ValueError('title must contain one or two nonempty lines')
    lines = title.split('\n')
    if len(lines) not in (1, 2):
        raise ValueError('title must contain one or two nonempty lines')
    for line in lines:
        single_line(line, 'title line')
    if not isinstance(value['captions'], list):
        raise ValueError('captions must be a list in ascending timeline order')
    end = 0
    for index, cue in enumerate(value['captions']):
        label = 'captions[' + str(index) + ']'
        required_fields(cue, ('start_us', 'duration_us', 'text'), label)
        start = integer(cue['start_us'], label + '.start_us', 0)
        length = integer(cue['duration_us'], label + '.duration_us', 1)
        single_line(cue['text'], label + '.text')
        if start < end:
            raise ValueError(label + ' overlaps or is out of input timeline order')
        if start + length > duration:
            raise ValueError(label + ' extends beyond duration_us')
        end = start + length
    return value


def graphs(root):
    yield root
    for item in root.get('materials', {}).get('drafts', []):
        yield from graphs(item['draft'])


def material_index(graph):
    return {material['id']: (category, material)
            for category, values in graph.get('materials', {}).items()
            if isinstance(values, list) for material in values
            if isinstance(material, dict) and 'id' in material}


def deduplicate_materials(root):
    """Deduplicate identical entries only within one graph and one category.

    Cross-graph reuse needs an explicit native-scope review, so reject it.
    This shell tool never moves material definitions or changes topology.
    """
    known = {}
    count = 0
    def visit(graph):
        nonlocal count
        for category, values in graph.get('materials', {}).items():
            if not isinstance(values, list):
                continue
            kept = []
            for material in values:
                if not isinstance(material, dict) or 'id' not in material:
                    raise ValueError('Malformed native material list: ' + category)
                identity = material['id']
                if identity in known:
                    old_owner, old_category, old_snapshot = known[identity]
                    if old_owner is not graph:
                        raise ValueError('Cross-graph material ID requires explicit review: ' + identity)
                    if old_category != category or old_snapshot != material:
                        raise ValueError('Conflicting native material ID: ' + identity)
                    count += 1
                else:
                    known[identity] = (graph, category, deepcopy(material))
                    kept.append(material)
            values[:] = kept
        for material in graph.get('materials', {}).get('drafts', []):
            visit(material['draft'])
    visit(root)
    return count


def new_id():
    return str(uuid4()).upper()


def is_uuid(value):
    if not isinstance(value, str):
        return False
    try:
        UUID(value)
        return True
    except (ValueError, AttributeError):
        return False


def reidentify(value):
    mapping = {}
    def collect(node):
        if isinstance(node, dict):
            for key in ('id', 'combination_id', 'unique_id'):
                old = node.get(key)
                if is_uuid(old) and old not in mapping:
                    mapping[old] = uuid4().hex if key == 'unique_id' else new_id()
            for child in node.values():
                collect(child)
        elif isinstance(node, list):
            for child in node:
                collect(child)
    collect(value)
    def replace(node, key=''):
        if isinstance(node, str):
            if key.endswith('resource_id') or key == 'constant_material_id':
                return node
            return mapping.get(node, node)
        if isinstance(node, dict):
            return {name: replace(child, name) for name, child in node.items()}
        if isinstance(node, list):
            return [replace(child, key) for child in node]
        return node
    return replace(value), mapping


def set_text(material, value):
    rich = json.loads(material['content'])
    if len(rich.get('styles', [])) != 1:
        raise ValueError('The frozen text prototype must have exactly one style')
    rich['text'] = value
    rich['styles'][0]['range'] = [0, len(value.encode('utf-16-le')) // 2]
    content = json.dumps(rich, ensure_ascii=False)
    material['content'] = content
    material['base_content'] = content
    for field in ('words', 'current_words'):
        if field in material:
            material[field] = {}


def interval(segment):
    timing = segment['target_timerange']
    return timing.get('start', 0), timing['duration']


def text_style(material):
    """Keep every native text-style field except identity and replaced text."""
    style = deepcopy(material)
    style.pop('id', None)
    style.pop('unique_id', None)
    for field in ('content', 'base_content'):
        if field not in style:
            continue
        rich = json.loads(style[field])
        rich.pop('text', None)
        for run in rich.get('styles', []):
            run.pop('range', None)
        style[field] = rich
    return style


def compare_frozen_style(seed, draft, mapped_roles):
    before = seed['draft']
    original_tracks = {track['id']: track for track in before['tracks']}
    final_tracks = {track['id']: track for track in draft['tracks']}
    original_materials = material_index(before)
    final_materials = material_index(draft)
    comparisons = {'clip_comparisons': {}, 'text_style_comparisons': {}}
    for role in ('title', 'frame', 'material_slot', 'captions'):
        prototype = original_tracks[seed['roles'][role]]['segments'][0]
        segments = final_tracks[mapped_roles[role]]['segments']
        for segment in segments:
            if segment.get('clip') != prototype.get('clip'):
                raise ValueError('Frozen clip geometry changed: ' + role)
            if role in ('title', 'captions'):
                original = original_materials[prototype['material_id']][1]
                current = final_materials[segment['material_id']][1]
                if text_style(original) != text_style(current):
                    raise ValueError('Frozen text/font styling changed: ' + role)
        comparisons['clip_comparisons'][role] = len(segments)
        if role in ('title', 'captions'):
            comparisons['text_style_comparisons'][role] = len(segments)
    return comparisons


def validate_graph(root):
    definitions, unique_ids, duplicates = {}, set(), []
    def declare(identity, kind):
        if not is_uuid(identity):
            raise ValueError('Internal ID is not a UUID: ' + str(identity))
        if identity in definitions:
            duplicates.append(identity)
        definitions[identity] = kind
    all_graphs = list(graphs(root))
    for graph in all_graphs:
        declare(graph['id'], 'graph')
        for track in graph['tracks']:
            declare(track['id'], 'track')
            intervals = []
            for segment in track.get('segments', []):
                declare(segment['id'], 'segment')
                start, length = interval(segment)
                if start < 0 or length <= 0 or start + length > graph['duration']:
                    raise ValueError('A segment is outside its containing graph')
                intervals.append((start, start + length))
            intervals.sort()
            if any(b[0] < a[1] for a, b in zip(intervals, intervals[1:])):
                raise ValueError('Same-track overlap: ' + track['id'])
        for values in graph.get('materials', {}).values():
            if not isinstance(values, list):
                continue
            for material in values:
                declare(material['id'], 'material')
                if material.get('unique_id'):
                    identity = material['unique_id']
                    if not is_uuid(identity) or identity in unique_ids:
                        raise ValueError('Duplicate or invalid unique_id: ' + identity)
                    unique_ids.add(identity)
    if duplicates:
        raise ValueError({'duplicate_internal_ids': duplicates})
    if unique_ids.intersection(definitions):
        raise ValueError('A unique_id collides with another internal definition')
    unresolved, visited = [], set()
    def visit(graph, inherited, chain):
        if graph['id'] in chain:
            raise ValueError('Cyclic nested graph reference')
        index = dict(inherited)
        index.update(material_index(graph))
        visited.add(graph['id'])
        for track in graph['tracks']:
            for segment in track.get('segments', []):
                for ref in [segment.get('material_id')] + segment.get('extra_material_refs', []):
                    if ref and ref not in index:
                        unresolved.append(ref)
                    if ref in index and index[ref][0] == 'drafts':
                        visit(index[ref][1]['draft'], index, chain + (graph['id'],))
    visit(root, {}, ())
    if unresolved:
        raise ValueError({'unresolved_internal_refs': sorted(set(unresolved))})
    if visited != {graph['id'] for graph in all_graphs}:
        raise ValueError('Unreferenced nested graph remains in shell')
    return {'graphs': len(all_graphs), 'internal_definitions': len(definitions),
            'unique_ids': len(unique_ids), 'duplicate_internal_ids': [],
            'unresolved_internal_refs': [], 'same_track_overlaps': [], 'cycles': []}


def build_shell(seed, value, output):
    draft = deepcopy(seed['draft'])
    dedup_count = deduplicate_materials(draft)
    roles = seed['roles']
    tracks = {track['id']: track for track in draft['tracks']}
    if set(roles) != {'background', 'material_slot', 'title', 'frame', 'captions'}:
        raise ValueError('Unexpected shell seed roles')
    if len(tracks) != 5 or set(tracks) != set(roles.values()):
        raise ValueError('Expected exactly the five frozen shell tracks')
    duration = value['duration_us']
    draft['duration'] = duration
    draft['name'] = value['task_id'] + '｜一亿点阵外壳'
    draft['config']['export_range'] = {'start': 0, 'duration': duration}
    index = material_index(draft)
    for role in ('title', 'frame', 'material_slot'):
        track = tracks[roles[role]]
        if len(track['segments']) != 1:
            raise ValueError('Expected one frozen prototype for ' + role)
        segment = track['segments'][0]
        segment['target_timerange'] = {'start': 0, 'duration': duration}
        if 'source_timerange' in segment:
            segment['source_timerange'] = {'start': 0, 'duration': duration}
        material = index[segment['material_id']][1]
        if role == 'title':
            set_text(material, value['title'])
        elif not material.get('path'):
            material['duration'] = duration
        else:
            material['duration'] = max(duration, material.get('duration', 0))
    for graph in list(graphs(draft))[1:]:
        graph['duration'] = duration
        graph.setdefault('config', {})['export_range'] = {'start': 0, 'duration': duration}
        for track in graph['tracks']:
            for segment in track.get('segments', []):
                segment['target_timerange'] = {'start': 0, 'duration': duration}
                if 'source_timerange' in segment:
                    segment['source_timerange'] = {'start': 0, 'duration': duration}
        for _, material in material_index(graph).values():
            if material.get('type') == 'photo':
                material['duration'] = max(duration, material.get('duration', 0))
            elif material.get('type') == 'video' and not material.get('path'):
                material['duration'] = duration
    background = tracks[roles['background']]
    if len(background['segments']) != 1:
        raise ValueError('Expected exactly one background prototype')
    prototype = deepcopy(background['segments'][0])
    background['segments'] = []
    for start in range(0, duration, 10000000):
        segment = deepcopy(prototype)
        segment['id'] = new_id()
        length = min(10000000, duration - start)
        segment['source_timerange'] = {'start': 0, 'duration': length}
        segment['target_timerange'] = {'start': start, 'duration': length}
        background['segments'].append(segment)
    captions = tracks[roles['captions']]
    if len(captions['segments']) != 1:
        raise ValueError('Expected exactly one caption prototype')
    prototype = deepcopy(captions['segments'][0])
    material = deepcopy(index[prototype['material_id']][1])
    captions['segments'] = []
    draft['materials']['texts'] = [m for m in draft['materials']['texts']
                                  if m['id'] != material['id']]
    for cue in value['captions']:
        segment = deepcopy(prototype)
        text = deepcopy(material)
        segment['id'], text['id'] = new_id(), new_id()
        segment['material_id'] = text['id']
        segment['target_timerange'] = {'start': cue['start_us'], 'duration': cue['duration_us']}
        if 'source_timerange' in segment:
            segment['source_timerange'] = {'start': 0, 'duration': cue['duration_us']}
        set_text(text, cue['text'])
        captions['segments'].append(segment)
        draft['materials']['texts'].append(text)
    draft, mapping = reidentify(draft)
    mapped_roles = {role: mapping[identity] for role, identity in roles.items()}
    def rewrite(node):
        if isinstance(node, dict):
            return {key: rewrite(child) for key, child in node.items()}
        if isinstance(node, list):
            return [rewrite(child) for child in node]
        if isinstance(node, str) and node.startswith('@asset/'):
            name = node[len('@asset/'):]
            if name not in MEDIA:
                raise ValueError('Unexpected bundled media token: ' + node)
            return str(output / 'assets' / name)
        return node
    draft = rewrite(draft)
    validation = validate_graph(draft)
    final_tracks = {track['id']: track for track in draft['tracks']}
    bg_intervals = [interval(s) for s in final_tracks[mapped_roles['background']]['segments']]
    expected_bg = [(s, min(10000000, duration - s)) for s in range(0, duration, 10000000)]
    if bg_intervals != expected_bg:
        raise ValueError('Background does not cover the entire duration contiguously')
    caption_segments = final_tracks[mapped_roles['captions']]['segments']
    expected_cues = [(cue['start_us'], cue['duration_us']) for cue in value['captions']]
    if [interval(s) for s in caption_segments] != expected_cues:
        raise ValueError('Caption order or intervals changed')
    final_index = material_index(draft)
    for segment, cue in zip(caption_segments, value['captions']):
        text = final_index[segment['material_id']][1]
        rich = json.loads(text['content'])
        if text['base_content'] != text['content'] or rich['text'] != cue['text']:
            raise ValueError('Caption rich-text synchronization failed')
        if rich['styles'][0]['range'] != [0, len(cue['text'].encode('utf-16-le')) // 2]:
            raise ValueError('Caption UTF-16 range mismatch')
    style_comparisons = compare_frozen_style(seed, draft, mapped_roles)
    validation.update(background_intervals=bg_intervals, caption_intervals=expected_cues,
                      caption_prototype_removed=True, background_gap_free=True,
                      font_and_geometry_parameters_preserved=True,
                      font_and_geometry_comparisons=style_comparisons)
    return draft, mapped_roles, validation, dedup_count, len(mapping)


def command_shell(args):
    config = resources()
    output = safe_output(args.out, config)
    value = validate_input(read_json(Path(args.input).expanduser()))
    # 外壳只需要包内媒体、字体和剪映的圆角蒙版。
    shell_checks = [check_file(ASSETS / name, config['bundled_asset_hashes'][name], 'bundled_asset')
                    for name in ('native-shell.seed.json',) + MEDIA]
    fonts = {name: font_file(name, config) for name in config['fonts']}
    shell_checks.extend({'kind': 'font', 'path': str(path), 'ok': True} for path in fonts.values())
    failed = [check for check in shell_checks if not check['ok']]
    if failed:
        raise ValueError({'shell_resource_integrity_failed': failed})
    mask_checks = [check_directory(jy(path), 'native_mask') for path in config['native_masks']]
    seed = resolve_tokens(read_json(ASSETS / 'native-shell.seed.json'),
                          {name: str(output / 'assets' / 'fonts' / name) for name in fonts})
    draft, roles, validation, dedup_count, remapped = build_shell(seed, value, output)
    receipt = {
        'command': 'shell', 'style_id': seed['style_id'], 'style_version': seed['version'],
        'task_id': value['task_id'], 'duration_us': value['duration_us'],
        'created_at_utc': datetime.now(timezone.utc).isoformat(),
        'output': str(output), 'seed_sha256': sha256(ASSETS / 'native-shell.seed.json'),
        'local_resource_manifest_sha256': sha256(ASSETS / 'local-resources.json'),
        'input_sha256': sha256(Path(args.input).expanduser()),
        'bundled_media_sha256': {name: sha256(ASSETS / name) for name in MEDIA},
        'roles': roles, 'internal_ids_remapped': remapped,
        'identical_native_material_duplicates_removed': dedup_count,
        'shell_resource_checks': shell_checks,
        'jianying_mask_cached': all(item['ok'] for item in mask_checks), 'mask_checks': mask_checks,
        'validation': validation, 'production_ready': False,
        'requires_real_media_binding': True, 'requires_narration_binding': True,
        'installed_draft_written': False, 'app_draft_registered': False,
        'native_visual_review': False,
    }
    # Everything above is validated before creating the fresh output folder.
    output.mkdir(parents=True, exist_ok=False)
    (output / 'assets').mkdir()
    for name in MEDIA:
        shutil.copyfile(ASSETS / name, output / 'assets' / name)
        if sha256(output / 'assets' / name) != receipt['bundled_media_sha256'][name]:
            raise ValueError('Copied asset hash mismatch: ' + name)
    (output / 'assets' / 'fonts').mkdir()
    for name, path in fonts.items():
        shutil.copyfile(path, output / 'assets' / 'fonts' / name)
    write_json(output / 'draft_info.json', draft)
    receipt['draft_sha256'] = sha256(output / 'draft_info.json')
    write_json(output / 'input.json', value)
    write_json(output / 'receipt.json', receipt)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('doctor', help='Verify local resource integrity without UI/network')
    effects = commands.add_parser('effects', help='Describe the ten registered keyword entries')
    effects.add_argument('--family', choices=tuple(EFFECT_DESCRIPTIONS))
    shell = commands.add_parser('shell', help='Build an unbound offline five-track shell')
    shell.add_argument('--input', required=True)
    shell.add_argument('--out', required=True)
    args = parser.parse_args()
    try:
        if args.command == 'doctor':
            result = doctor()
        elif args.command == 'effects':
            config = resources()
            expected = config['bundled_asset_hashes']['keyword-entries.json']
            if sha256(ASSETS / 'keyword-entries.json') != expected:
                raise ValueError('Keyword-entry asset hash mismatch')
            palette = read_json(ASSETS / 'keyword-entries.json')
            names = [args.family] if args.family else list(EFFECT_DESCRIPTIONS)
            for item in palette.values():
                item['animation']['path'] = jy(item['animation']['path'])
                item['animation']['cached'] = Path(item['animation']['path']).is_dir()
            result = {'effects': [dict(palette[name], description=EFFECT_DESCRIPTIONS[name])
                                  for name in names],
                      'native_full_dynamic_review': False}
        else:
            result = command_shell(args)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 1 if args.command == 'doctor' and not result['ok'] else 0
    except (ValueError, KeyError, TypeError, OSError, json.JSONDecodeError) as error:
        print(json.dumps({'error': str(error), 'installed_draft_written': False},
                         ensure_ascii=False), file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
