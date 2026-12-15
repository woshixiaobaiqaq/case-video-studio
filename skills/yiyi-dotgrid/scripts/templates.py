"""Editable, deterministic SVG implementations of the 34 dot-grid semantic templates.

This module renders *components*, never the film shell, captions, or audio.
The host owns source crops/cameras and executes the documented data-* clocks.
All example_data values are neutral software diagnostics, not publishable facts.
"""
from __future__ import annotations

import math
import re
from html import escape
from collections.abc import Mapping


GOLD = "#FFE369"
WHITE = "#FFFDF5"
INK = "#12232B"
TEAL = "#123E45"
MUTED = "#B9C9CC"
RED = "#9C3038"

_META = [
    ("V01", "五项原因清单", "建立原因集合，按项解释", ["title", "items"], [], "五项横向卡位；增减项需使用新变体，不把示例原因当事实。"),
    ("V02", "双栏条款对照", "比较两方同维度条件", ["title", "columns"], [], "两栏各1–3项；单位、条件与左右身份须真实对应。"),
    ("V03", "来源截图与引用", "建立真实来源，再解释原文", ["title", "quote", "source"], [], "main必须是真实资料；引用在下方，正文/高亮的源坐标由host统一映射，不能用重建文字冒充截图。"),
    ("V04", "双行引语与词框", "突出两行引语中的一个词", ["lines", "emphasis", "attribution"], [], "固定两行；emphasis必须出现在引语中，不能删改引语条件。"),
    ("V05", "概念卡与附签", "建立单个概念及附带条件", ["concept", "english", "tag"], [], "附签不是第二字幕；概念动画不证明事实。"),
    ("V06", "双概念状态卡", "两概念共存并突出当前项", ["cards", "active"], [], "两张卡，共用数据生成普通及强调层，避免副本文案漂移。"),
    ("V07", "编号长板与附签", "陈述一个编号要点及补充", ["number", "title", "english", "tag"], [], "保留横长板，不把短要点扩成长篇文字墙。"),
    ("V08", "装饰指标卡", "缩写建立后切入计数指标", ["title", "acronym", "value", "unit", "english"], [], "角饰为公开SVG几何，不依赖字体私用glyph；不声称原50段专用字形逐像素重现。"),
    ("V09", "六素材矩阵", "六个真实对象逐项建立与强调", ["title", "labels", "active"], ["a", "b", "c", "d", "e", "f"], "六槽全部真实绑定，不用重复素材凑格；卡位为代码版重排。"),
    ("V10", "三指标收拢卡", "两项输入与一项重点指标", ["title", "metrics"], [], "三指标各自保留单位，不把不同口径画成共同尺度。"),
    ("V11", "三素材透视卡", "三项素材及方向说明", ["title", "labels", "tags"], ["a", "b", "c"], "代码采用SVG斜切/旋转透视近似，不是剪映CornerPin或真实四角投影，不声称1:1。"),
    ("V12", "人物姓名身份板", "介绍当前真实人物身份", ["name", "english", "role"], ["avatar"], "仅在语义需要真实身份时选用，不默认给普通案例增加固定作者身份卡。"),
    ("V13", "固定表头长表滚动", "读取长表的连续行", ["title", "headers", "rows"], [], "三列、5–12行；正文按明确clipPath滚动，不能只改表头或把被裁切行判为丢失。"),
    ("V14", "真实文档逐行高亮", "在真实资料中依次聚焦原文", ["title", "steps"], [], "main须为真实静图且scene.highlights非空，由validator/host校验源矩形；模板不重建假正文或绘制第二套不共变标记。"),
    ("V15", "三节点因果流程", "表达有依据的三阶段方向", ["title", "nodes"], [], "固定三节点；并列对象不画成因果，改节点数需另建并验证变体。"),
    ("V16", "分层章节角标", "给当前章节提供导航", ["number", "chapter", "english"], [], "这是代码独立重建，几何不引用旧案V16修复脚本；文章标题继续由host负责。"),
    ("V17", "真实素材与人物圆窗", "主体实景与辅助解释者共存", ["caption", "note"], ["avatar"], "圆窗需真实人物输入并避让动作/结果；不自动识别人脸或计算避让。"),
    ("V18", "L／K／U概念形态", "比较三种抽象变化形态", ["title", "concepts"], [], "L/K/U曲线是概念示意，不是实测时间序列，不能当作真实数据图。"),
    ("V19", "增长与动态排名", "展示四对象数值增长及排名换位", ["title", "unit", "items"], [], "四行线性增长；按数值真实交叉时刻调度换位，支持非负且终值不低于起值，单位必须一致；不是实时外部数据。"),
    ("V20", "曲线描绘与观察点", "展示真实序列与选定阶段", ["title", "unit", "points", "focus"], [], "2–12点，代码重新生成曲线/观察轨迹；横轴为有序类别，不支持不等间隔数值时间轴；路径时间按长度推进，不宣称统计插值模型。"),
    ("V21", "前景遮挡大字", "在同源主体后方显示大字", ["lines"], ["foreground"], "foreground必须为外部提供的透明前景，与main同帧、同裁切配准；本代码不抠像，不读取剪映缓存，也不自动同步视频alpha。"),
    ("V22", "累计章节目录", "建立两章关系并累计出现", ["title", "chapters"], [], "固定两张等宽章节卡；目录承担导航，不复述文章主标题。"),
    ("V23", "全球总览片头", "建立全球/范围概念与主题", ["title", "english", "eyebrow"], [], "地球为可编辑线框代码图形，星点为确定性几何，不冒充真实航拍地球或源片素材。"),
    ("V24", "分层金属圆环", "以分层环表达三个维度", ["title", "subtitle", "labels"], [], "SVG分段圆环/渐变/反向旋转近似金属层次，不具备真实3D反射、AE倒角或物理照明。"),
    ("V25", "奖项徽记片头", "建立一个已核实的荣誉或里程碑", ["award", "title", "subtitle"], [], "星标与粒子为可编辑代码几何；不能凭模板编造奖项、认证或排名。"),
    ("V26", "逐项讲述与勾叉", "逐项解释并判定状态", ["title", "items", "active"], [], "2–5项；状态必须来自本案，普通/高亮副本由同一数据生成。"),
    ("V27", "双金额分段柱图", "比较同单位同口径两数", ["title", "unit", "values"], [], "两列计数与分段柱均由输入重新计算，不沿用剪映45帧状态；不得混用单位/分母。"),
    ("V28", "七词环绕气泡", "建立七个并列概念", ["title", "terms"], [], "七个词条的代码环绕布局；主素材主体避让由导演核查，不自动围绕空白人物位置撒卡。"),
    ("V29", "四图照片拼贴", "累计四个真实实例", ["title", "labels"], ["a", "b", "c", "d"], "四图与纸框/标签成组，预留最终卡位，不把同图换裁切当作四个不同实例。"),
    ("V30", "三分类图标卡", "分别解释三个类别", ["title", "items"], [], "图标是通用解释几何；不是产品界面、真实税种事实或自动分项计算器。"),
    ("V31", "逐行状态矩阵", "跨行比较状态与同单位额度", ["title", "columns", "unit", "rows"], [], "三列四行，状态/额度分阶段进入；须提供真实状态与同口径数值，不循环短模板假装累计。"),
    ("V32", "真实评论卡", "用真实疑问或经验引入说明", ["title", "source", "comments"], ["a", "b", "c"], "三评论头像分别绑定a/b/c；昵称、正文、赞数需另核来源，评论不等于权威证据。"),
    ("V33", "手机真实屏幕框", "建立工具身份并展示真实屏幕", ["title", "caption"], ["screen"], "独立机身/屏幕/摄像头代码层；不自动生成真实UI、点击、滚屏或操作视频。"),
    ("V34", "真实单据字段与局部", "把原文目标与对应局部关联", ["title", "field", "source"], ["a"], "main须为真实静图且scene.highlights非空；a须为同文档对应局部。无camera时可从实际源矩形投影红圈，有camera时仅使用host共变高亮，不生成错误固定连线。"),
]

CATALOG = [dict(id=i, name=n, semantic_task=s, required_fields=f,
                required_slots=["main"] + slots,
                migration_type="editable-code-semantic-rebuild", limitations=l)
           for i, n, s, f, slots, l in _META]
for _entry in CATALOG:
    if _entry["id"] in {"V08", "V10", "V19", "V27", "V31"}:
        _entry["limitations"] += " 计数支持0或绝对值≥1e-6；更小非零值须先明确换算单位。"
_CAT = {x["id"]: x for x in CATALOG}


def _fail(message):
    raise ValueError(message)


def _obj(value, keys, path):
    if not isinstance(value, dict):
        _fail(f"{path}: expected object")
    if set(value) != set(keys):
        _fail(f"{path}: fields must be {sorted(keys)}, got {sorted(value)}")


def _str(value, path, limit=60, allow_empty=False):
    if not isinstance(value, str) or (not value.strip() and not allow_empty):
        _fail(f"{path}: nonempty string required")
    if len(value) > limit or any(ord(c) < 32 for c in value):
        _fail(f"{path}: maximum {limit} characters, no control/newline characters")


def _num(value, path, minimum=0, maximum=1e12):
    if isinstance(value, bool) or not isinstance(value, (float, int)) or not math.isfinite(value):
        _fail(f"{path}: finite number required")
    if not minimum <= value <= maximum:
        _fail(f"{path}: outside [{minimum}, {maximum}]")


def _idx(value, count, path):
    if type(value) is not int or not 0 <= value < count:
        _fail(f"{path}: integer in [0,{count - 1}] required")


def _counter(value, path, minimum=0, maximum=1e12):
    """The host counter uses JS decimal strings; sub-1e-6 values are unsupported."""
    _num(value, path, minimum, maximum)
    if 0 < abs(value) < 1e-6:
        _fail(f"{path}: nonzero counter values below 1e-6 require an explicit unit conversion")


def _seq(value, path, n=None, lo=1, hi=20):
    if not isinstance(value, list) or (len(value) != n if n is not None else not lo <= len(value) <= hi):
        _fail(f"{path}: expected list length {n if n is not None else f'{lo}–{hi}'}")


def _strings(value, path, n=None, lo=1, hi=20, limit=24):
    _seq(value, path, n, lo, hi)
    for j, item in enumerate(value):
        _str(item, f"{path}[{j}]", limit)


def _pair_cards(value, path, n, fields):
    _seq(value, path, n)
    for j, card in enumerate(value):
        _obj(card, fields, f"{path}[{j}]")


def validate_data(template_id, data, slots):
    """Strict per-template data/slot validation; no silent field dropping."""
    if template_id == "none":
        if data not in ({}, None):
            _fail("none: data must be empty")
        return None
    if template_id not in _CAT:
        _fail(f"unknown template {template_id!r}")
    meta = _CAT[template_id]
    _obj(data, meta["required_fields"], template_id)
    if isinstance(slots, Mapping):
        names = list(slots)
    else:
        try:
            names = [x.get("slot") if isinstance(x, dict) else x for x in slots]
        except TypeError:
            _fail(f"{template_id}: slots must be a collection")
    if any(not isinstance(x, str) for x in names) or len(set(names)) != len(names):
        _fail(f"{template_id}: invalid or duplicate slots")
    if set(names) != set(meta["required_slots"]):
        _fail(f"{template_id}: slots must be {meta['required_slots']}, got {names}")
    if "title" in data:
        _str(data["title"], "title", 24)
    t = template_id
    if t == "V01":
        _strings(data["items"], "items", n=5, limit=16)
    elif t == "V02":
        _pair_cards(data["columns"], "columns", 2, ["title", "items"])
        for j, c in enumerate(data["columns"]):
            _str(c["title"], f"columns[{j}].title", 12)
            _strings(c["items"], f"columns[{j}].items", lo=1, hi=3, limit=24)
    elif t == "V03":
        _str(data["quote"], "quote", 72)
        _str(data["source"], "source", 48)
    elif t == "V04":
        _strings(data["lines"], "lines", n=2, limit=24)
        _str(data["emphasis"], "emphasis", 12)
        _str(data["attribution"], "attribution", 40)
        if data["emphasis"] not in "".join(data["lines"]):
            _fail("emphasis must occur verbatim in lines")
    elif t == "V05":
        for k, lim in [("concept", 12), ("english", 30), ("tag", 22)]:
            _str(data[k], k, lim)
    elif t == "V06":
        _pair_cards(data["cards"], "cards", 2, ["title", "english", "tag"])
        for j, c in enumerate(data["cards"]):
            for k, lim in [("title", 10), ("english", 18), ("tag", 22)]:
                _str(c[k], f"cards[{j}].{k}", lim)
        _idx(data["active"], 2, "active")
    elif t == "V07":
        _str(data["number"], "number", 4)
        _str(data["english"], "english", 32)
        _str(data["tag"], "tag", 10)
        _str(data["title"], "title", 15)
    elif t == "V08":
        _str(data["acronym"], "acronym", 10)
        _counter(data["value"], "value")
        _str(data["unit"], "unit", 8)
        _str(data["english"], "english", 32)
    elif t == "V09":
        _strings(data["labels"], "labels", n=6, limit=8)
        _idx(data["active"], 6, "active")
    elif t == "V10":
        _pair_cards(data["metrics"], "metrics", 3, ["label", "value", "unit"])
        for j, c in enumerate(data["metrics"]):
            _str(c["label"], f"metrics[{j}].label", 10)
            _counter(c["value"], f"metrics[{j}].value")
            _str(c["unit"], f"metrics[{j}].unit", 6)
    elif t == "V11":
        _strings(data["labels"], "labels", n=3, limit=14)
        _strings(data["tags"], "tags", n=3, limit=5)
    elif t == "V12":
        _str(data["name"], "name", 16)
        _str(data["english"], "english", 32)
        _str(data["role"], "role", 36)
    elif t == "V13":
        _strings(data["headers"], "headers", n=3, limit=12)
        _seq(data["rows"], "rows", lo=5, hi=12)
        for j, row in enumerate(data["rows"]):
            _strings(row, f"rows[{j}]", n=3, limit=14)
    elif t == "V14":
        _strings(data["steps"], "steps", lo=1, hi=3, limit=22)
    elif t == "V15":
        _pair_cards(data["nodes"], "nodes", 3, ["title", "detail"])
        for j, c in enumerate(data["nodes"]):
            _str(c["title"], f"nodes[{j}].title", 8)
            _str(c["detail"], f"nodes[{j}].detail", 24)
    elif t == "V16":
        _str(data["number"], "number", 4)
        _str(data["chapter"], "chapter", 14)
        _str(data["english"], "english", 36)
    elif t == "V17":
        _str(data["caption"], "caption", 24)
        _str(data["note"], "note", 50)
    elif t == "V18":
        _pair_cards(data["concepts"], "concepts", 3, ["symbol", "name", "description"])
        if [c["symbol"] for c in data["concepts"]] != ["L", "K", "U"]:
            _fail("concepts symbols must be L,K,U in order")
        for j, c in enumerate(data["concepts"]):
            _str(c["name"], f"concepts[{j}].name", 8)
            _str(c["description"], f"concepts[{j}].description", 22)
    elif t == "V19":
        _str(data["unit"], "unit", 6)
        _pair_cards(data["items"], "items", 4, ["label", "start", "value"])
        labels = []
        for j, c in enumerate(data["items"]):
            _str(c["label"], f"items[{j}].label", 10)
            _counter(c["start"], f"items[{j}].start")
            _counter(c["value"], f"items[{j}].value", c["start"])
            labels.append(c["label"])
        if len(set(labels)) != 4:
            _fail("V19: four distinct object labels required")
        if max(x["value"] for x in data["items"]) <= 0:
            _fail("V19: positive final scale required")
    elif t == "V20":
        _str(data["unit"], "unit", 6)
        _seq(data["points"], "points", lo=2, hi=12)
        for j, c in enumerate(data["points"]):
            _obj(c, ["label", "value"], f"points[{j}]")
            _str(c["label"], f"points[{j}].label", 8)
            _num(c["value"], f"points[{j}].value", -1e12)
        _idx(data["focus"], len(data["points"]), "focus")
    elif t == "V21":
        _strings(data["lines"], "lines", lo=1, hi=2, limit=6)
    elif t == "V22":
        _pair_cards(data["chapters"], "chapters", 2, ["number", "title", "english"])
        for j, c in enumerate(data["chapters"]):
            for k, lim in [("number", 4), ("title", 10), ("english", 26)]:
                _str(c[k], f"chapters[{j}].{k}", lim)
    elif t == "V23":
        _str(data["title"], "title", 14)
        _str(data["english"], "english", 36)
        _str(data["eyebrow"], "eyebrow", 18)
    elif t == "V24":
        _str(data["title"], "title", 20)
        _str(data["subtitle"], "subtitle", 36)
        _strings(data["labels"], "labels", n=3, limit=10)
    elif t == "V25":
        _str(data["award"], "award", 12)
        _str(data["title"], "title", 16)
        _str(data["subtitle"], "subtitle", 40)
    elif t == "V26":
        _seq(data["items"], "items", lo=2, hi=5)
        for j, c in enumerate(data["items"]):
            _obj(c, ["label", "status"], f"items[{j}]")
            _str(c["label"], f"items[{j}].label", 24)
            if c["status"] not in ("yes", "no", "pending"):
                _fail("status must be yes/no/pending")
        _idx(data["active"], len(data["items"]), "active")
    elif t == "V27":
        _str(data["unit"], "unit", 6)
        _pair_cards(data["values"], "values", 2, ["label", "value"])
        for j, c in enumerate(data["values"]):
            _str(c["label"], f"values[{j}].label", 12)
            _counter(c["value"], f"values[{j}].value")
        if max(c["value"] for c in data["values"]) <= 0:
            _fail("V27: positive comparison scale required")
    elif t == "V28":
        _pair_cards(data["terms"], "terms", 7, ["name", "english"])
        for j, c in enumerate(data["terms"]):
            _str(c["name"], f"terms[{j}].name", 5)
            _str(c["english"], f"terms[{j}].english", 12)
    elif t == "V29":
        _strings(data["labels"], "labels", n=4, limit=14)
    elif t == "V30":
        _pair_cards(data["items"], "items", 3, ["title", "description", "icon"])
        for j, c in enumerate(data["items"]):
            _str(c["title"], f"items[{j}].title", 8)
            _str(c["description"], f"items[{j}].description", 28)
            if c["icon"] not in ("document", "coins", "bars", "globe", "package", "arrow"):
                _fail("unknown V30 icon")
    elif t == "V31":
        _strings(data["columns"], "columns", n=3, limit=12)
        _str(data["unit"], "unit", 6)
        _pair_cards(data["rows"], "rows", 4, ["label", "status", "value"])
        for j, c in enumerate(data["rows"]):
            _str(c["label"], f"rows[{j}].label", 12)
            if c["status"] not in ("yes", "no", "pending"):
                _fail("status must be yes/no/pending")
            _counter(c["value"], f"rows[{j}].value")
    elif t == "V32":
        _str(data["source"], "source", 42)
        _pair_cards(data["comments"], "comments", 3, ["name", "text", "likes"])
        for j, c in enumerate(data["comments"]):
            _str(c["name"], f"comments[{j}].name", 12)
            _str(c["text"], f"comments[{j}].text", 48)
            _num(c["likes"], f"comments[{j}].likes", 0, 1e9)
            if type(c["likes"]) is not int:
                _fail("likes must be an integer")
    elif t == "V33":
        _str(data["caption"], "caption", 40)
    elif t == "V34":
        _str(data["title"], "title", 16)
        _str(data["field"], "field", 48)
        _str(data["source"], "source", 42)
    return None


def _e(value):
    return escape(str(value), quote=True)


def _f(value):
    return f"{float(value):.4f}".rstrip("0").rstrip(".") or "0"


def _a(kind="fade", delay=0, span=.35, **extra):
    out = f' data-anim="{kind}" data-delay="{_f(delay)}" data-span="{_f(span)}"'
    for k, v in extra.items():
        out += f' data-{k.replace("_", "-") }="{_e(v)}"'
    return out


def _g(body, anim=None, delay=0, span=.35, transform=None, **extra):
    inner = f'<g{_a(anim, delay, span, **extra) if anim else ""}>{body}</g>'
    return f'<g transform="{_e(transform)}">{inner}</g>' if transform else inner


def _text(value, x, y, size=26, color=WHITE, anchor="start", weight=600, **attrs):
    extra = "".join(f' {k.replace("_", "-")}="{_e(v)}"' for k, v in attrs.items())
    return (f'<text x="{_f(x)}" y="{_f(y)}" font-size="{size}" fill="{color}" '
            f'text-anchor="{anchor}" font-weight="{weight}" data-check-text="true"{extra}>{_e(value)}</text>')


def _wrap(value, width, size):
    """Conservative initial wrapping; the host still checks real font bounds."""
    out, line, used = [], "", 0.0
    for ch in value:
        step = size * (1.03 if ord(ch) > 0x2ff else .62)
        if line and used + step > width:
            out.append(line)
            line, used = "", 0
        line += ch
        used += step
    if line:
        out.append(line)
    return out or [""]


def _block(value, x, y, width, size=26, color=WHITE, anchor="start", leading=None, weight=600):
    lines = _wrap(value, width, size)
    return "".join(_text(s, x, y + j * (leading or size * 1.35), size, color, anchor, weight)
                   for j, s in enumerate(lines))


def _rect(x, y, w, h, fill=INK, stroke=None, rx=14, sw=1.5, opacity=None):
    return (f'<rect x="{_f(x)}" y="{_f(y)}" width="{_f(w)}" height="{_f(h)}" rx="{rx}" '
            f'fill="{fill}"' + (f' stroke="{stroke}" stroke-width="{sw}"' if stroke else "")
            + (f' opacity="{opacity}"' if opacity is not None else "") + '/>')


def _line(x1, y1, x2, y2, color=GOLD, width=2, **attrs):
    at = "".join(f' {k.replace("_", "-")}="{_e(v)}"' for k, v in attrs.items())
    return f'<line x1="{_f(x1)}" y1="{_f(y1)}" x2="{_f(x2)}" y2="{_f(y2)}" stroke="{color}" stroke-width="{width}"{at}/>'


def _defs(prefix):
    return f'''<defs>
      <linearGradient id="{prefix}-teal" x2="1" y2="1"><stop stop-color="#235960"/><stop offset="1" stop-color="#092E38"/></linearGradient>
      <linearGradient id="{prefix}-gold" x2="0" y2="1"><stop stop-color="#FFF0B0"/><stop offset=".45" stop-color="#D6AA4B"/><stop offset=".7" stop-color="#FFF4BF"/><stop offset="1" stop-color="#9D7132"/></linearGradient>
      <linearGradient id="{prefix}-metal" x2="1" y2=".6"><stop stop-color="#DBE6EB"/><stop offset=".27" stop-color="#536776"/><stop offset=".5" stop-color="#F4F9FC"/><stop offset=".8" stop-color="#7A8D99"/><stop offset="1" stop-color="#DCE9EC"/></linearGradient>
    </defs>'''


def _svg(body, prefix, h=280, overflow_visible=False):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="960" height="{h}" viewBox="0 0 960 {h}" '
            + ('style="overflow:visible" ' if overflow_visible else '')
            + f'role="img" data-template-component="{_e(prefix)}" font-family="Noto Sans CJK SC,Source Han Sans SC,sans-serif">'
            + _defs(prefix) + body + '</svg>') if body else ""


def _heading(value, color=GOLD):
    return _text(value, 22, 35, 28, color)


def _count(value, x, y, unit="", size=42, delay=0, duration=1, start=0, color=GOLD, anchor="middle", max_width=None):
    if max_width is not None:
        display = format(value, ",") + unit
        units = sum(1.03 if ord(c)>0x2ff else .32 if c in ",.-" else .64 for c in display)
        size = min(size, int(max_width/max(units,.1)))
        if size < 18:
            _fail("numeric label exceeds this template capacity; choose an explicit verified unit/precision")
    return _text(f"{start:g}{unit}", x, y, size, color, anchor, 800,
                 data_count_to=_f(value), data_count_from=_f(start), data_count_unit=unit,
                 data_count_duration=_f(duration), data_delay=_f(delay))


def _status(state, x, y, scale=1):
    if state == "yes":
        body = '<path d="M-10 0 L-3 7 L12 -9" fill="none" stroke="#A8E6B5" stroke-width="4" stroke-linecap="round"/>'
    elif state == "no":
        body = '<path d="M-9 -9 L9 9 M9 -9 L-9 9" fill="none" stroke="#FF9E96" stroke-width="4" stroke-linecap="round"/>'
    else:
        body = '<circle r="3" fill="#B7C4CF"/><circle cx="-9" r="2" fill="#B7C4CF"/><circle cx="9" r="2" fill="#B7C4CF"/>'
    return f'<g transform="translate({_f(x)} {_f(y)}) scale({_f(scale)})">{body}</g>'


def _star(cx, cy, r, fill=GOLD):
    pts = []
    for j in range(10):
        a = -math.pi / 2 + j * math.pi / 5
        rr = r if j % 2 == 0 else r * .43
        pts.append(f"{_f(cx+math.cos(a)*rr)},{_f(cy+math.sin(a)*rr)}")
    return f'<polygon points="{" ".join(pts)}" fill="{fill}"/>'


def _icon(name, x, y, scale=1, color=GOLD):
    shapes = {
        "document": '<path d="M-25 -31 H15 L29 -17 V32 H-25 Z M15 -31 V-17 H29 M-13 -6 H16 M-13 5 H16 M-13 16 H7"/>',
        "coins": '<ellipse cx="-10" cy="19" rx="23" ry="9"/><path d="M-33 5 V19 M13 5 V19"/><ellipse cx="-10" cy="5" rx="23" ry="9"/><ellipse cx="9" cy="-10" rx="23" ry="9"/><path d="M-14 -24 V-10 M32 -24 V-10"/><ellipse cx="9" cy="-24" rx="23" ry="9"/>',
        "bars": '<path d="M-31 30 H32 M-25 28 V1 H-13 V28 M-5 28 V-14 H7 V28 M15 28 V-30 H27 V28"/>',
        "globe": '<circle r="31"/><ellipse rx="14" ry="31"/><path d="M-31 0 H31 M-26 -16 H26 M-26 16 H26"/>',
        "package": '<path d="M0 -32 L31 -15 V17 L0 34 L-31 17 V-15 Z M-31 -15 L0 2 L31 -15 M0 2 V34 M-16 -23 L15 -6"/>',
        "arrow": '<path d="M-30 1 H25 M8 -19 L29 1 L8 21"/>',
    }
    return f'<g transform="translate({_f(x)} {_f(y)}) scale({_f(scale)})" fill="none" stroke="{color}" stroke-width="3" stroke-linejoin="round">{shapes[name]}</g>'


def _image(ctx, slot, x, y, w, h, radius=0):
    return ctx["image"](slot, x, y, w, h, round_radius=radius)


def _rank_events(items):
    """Exact value-crossing times for linear trajectories, with stable ties."""
    events = set()
    for i, a in enumerate(items):
        for b in items[i + 1:]:
            slope = (a["value"] - a["start"]) - (b["value"] - b["start"])
            if abs(slope) > 1e-12:
                t = (b["start"] - a["start"]) / slope
                if 0 <= t <= 1:
                    events.add(round(t, 10))
    def ordering(t):
        return sorted(range(len(items)), key=lambda i: (-(items[i]["start"] + (items[i]["value"]-items[i]["start"])*t), i))
    initial = ordering(0)
    previous = {i: initial.index(i) for i in range(len(items))}
    moves = {i: [] for i in range(len(items))}
    for t in sorted(events):
        after = ordering(min(1, t + 1e-7))
        for i in range(len(items)):
            rank = after.index(i)
            if rank != previous[i]:
                moves[i].append((t, rank - previous[i]))
            previous[i] = rank
    return initial, moves


def _smooth_path(points):
    if len(points) == 2:
        return f'M{_f(points[0][0])} {_f(points[0][1])} L{_f(points[1][0])} {_f(points[1][1])}'
    d = f'M{_f(points[0][0])} {_f(points[0][1])}'
    for j in range(len(points) - 1):
        p0, p1 = points[max(0, j - 1)], points[j]
        p2, p3 = points[j + 1], points[min(len(points) - 1, j + 2)]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        # Clamp control y to the local interval: no invented value overshoot.
        low, high = sorted((p1[1], p2[1]))
        d += f' C{_f(c1[0])} {_f(max(low,min(high,c1[1])))} {_f(c2[0])} {_f(max(low,min(high,c2[1])))} {_f(p2[0])} {_f(p2[1])}'
    return d


def _annulus(inner, outer, start, end):
    def p(r, a):
        a = math.radians(a)
        return _f(r * math.cos(a)), _f(r * math.sin(a))
    a, b, c, d = p(outer, start), p(outer, end), p(inner, end), p(inner, start)
    large = int(end - start > 180)
    return f'M{a[0]} {a[1]} A{outer} {outer} 0 {large} 1 {b[0]} {b[1]} L{c[0]} {c[1]} A{inner} {inner} 0 {large} 0 {d[0]} {d[1]} Z'


def render_template(scene, ctx):
    """Return SVG support(960x280) and overlay(960x720), without shell layers."""
    t = scene.get("template", "none")
    if t == "none":
        return {"support": "", "overlay": ""}
    if t not in _CAT:
        _fail(f"unknown template {t}")
    d = scene.get("data", {})
    # Slot validation also occurs in the host; this keeps direct calls safe.
    bindings = scene.get("bindings") or scene.get("media")
    slots = [b["slot"] for b in bindings] if isinstance(bindings, list) else list(bindings or _CAT[t]["required_slots"])
    validate_data(t, d, slots)
    prefix = re.sub(r"[^A-Za-z0-9_-]", "_", str(ctx.get("prefix", scene.get("id", t)))) + "-" + t
    duration = float(ctx.get("duration", 6))
    if not math.isfinite(duration) or duration <= 0:
        _fail("positive duration required")
    at = lambda f: f * duration
    span = min(.4, at(.10))
    grad = f"url(#{prefix}-teal)"
    goldgrad = f"url(#{prefix}-gold)"
    support = overlay = ""

    if t == "V01":
        support = _heading(d["title"])
        for j, label in enumerate(d["items"]):
            x = 16 + j * 188
            body = _rect(0, 0, 176, 191, grad, GOLD)
            body += _text(f"0{j+1}", 18, 44, 32, GOLD, weight=800)
            body += _line(18, 58, 155, 58, GOLD, 1)
            body += _block(label, 88, 91, 142, 23, anchor="middle", leading=28.5)
            body += f'<path d="M2 12 V2 H12 M164 2 H174 V12 M2 179 V189 H12 M164 189 H174 V179" fill="none" stroke="{GOLD}" stroke-width="2"/>'
            support += _g(body, "rise", at(.08+j*.095), span, f"translate({x} 68)")
    elif t == "V02":
        support = _heading(d["title"])
        for j, col in enumerate(d["columns"]):
            x = 14 + j * 478
            body = _rect(0, 0, 454, 220, grad, GOLD if j == 0 else "#9BCDE6")
            body += _rect(12, 12, 430, 43, RED if j == 0 else "#22556A", rx=8)
            body += _text(col["title"], 227, 43, 28, anchor="middle")
            for k, item in enumerate(col["items"]):
                row = _text(f"{k+1}.", 24, 88+k*51, 22, GOLD)
                row += _block(item, 62, 88+k*51, 366, 22, leading=25)
                if k < len(col["items"])-1:
                    row += _line(24, 102+k*51, 428, 102+k*51, "#4F6E73", 1)
                body += _g(row, "slide-right" if j == 0 else "slide-left", at(.17+k*.12+j*.035), span)
            support += _g(body, "rise", at(.06+j*.06), span, f"translate({x} 50)")
    elif t == "V03":
        support = _g(_rect(12, 12, 936, 253, "#16333C", "#86A8B1", opacity=.92), "fade", at(.03), span)
        support += _g(_text(d["title"], 35, 52, 27, GOLD), "slide-right", at(.06), span)
        support += _g(_block(d["quote"], 50, 101, 860, 30, leading=40), "rise", at(.16), span)
        support += _g(_text(d["source"], 50, 245, 19, MUTED), "fade", at(.31), span)
        support += _text("“", 22, 112, 62, GOLD)
    elif t == "V04":
        support = _g(_rect(16, 20, 928, 226, "#19353E", "#6C8A93"), "fade", at(.04), span)
        support += _text("“", 34, 90, 78, GOLD)
        for j, line in enumerate(d["lines"]):
            body = _text(line, 480, 88+j*58, 36, anchor="middle")
            support += _g(body, "rise", at(.10+j*.13), span)
        support += _g(_rect(330, 170, 300, 48, "none", GOLD, rx=8, sw=2)+_text(d["emphasis"], 480, 204, 27, GOLD, "middle"), "reveal", at(.39), span)
        support += _g(_text(d["attribution"], 910, 265, 18, MUTED, "end"), "fade", at(.46), span)
    elif t == "V05":
        body = _rect(35, 34, 835, 188, grad, GOLD)
        body += _text(d["concept"], 85, 119, 53, weight=800)
        body += _text(d["english"], 88, 168, 24, MUTED)
        support = _g(body, "scale", at(.06), span)
        tag = _rect(0, 0, 310, 89, "#8C363C", GOLD, rx=7)+_block(d["tag"], 155, 35, 275, 23, anchor="middle", leading=28)
        support += _g(tag, "slide-left", at(.28), span, "translate(625 181)")
    elif t == "V06":
        for j, c in enumerate(d["cards"]):
            x = 25+j*478
            body = _rect(0, 0, 432, 231, grad, "#719399")
            body += _text(c["title"], 216, 74, 43, anchor="middle")
            body += _text(c["english"], 216, 111, 22, MUTED, "middle")
            body += _rect(30, 145, 372, 61, "#244E55", rx=8)
            body += _block(c["tag"], 216, 173, 335, 22, anchor="middle", leading=25)
            support += _g(body, "rise", at(.07+j*.12), span, f"translate({x} 20)")
            if j == d["active"]:
                emphasis = _rect(x, 20, 432, 231, "none", GOLD, sw=4)
                emphasis += _rect(x+167, 2, 98, 31, GOLD, rx=6)+_text("当前", x+216, 25, 19, INK, "middle")
                support += _g(emphasis, "reveal", at(.43), span)
    elif t == "V07":
        support = _g(_rect(22, 65, 912, 147, grad, GOLD, rx=9), "slide-right", at(.06), span)
        support += _g(_text(d["number"], 88, 158, 64, GOLD, "middle", 900), "scale", at(.12), span)
        support += _line(150, 87, 150, 191, GOLD, 1)
        support += _g(_text(d["title"], 180, 131, 39)+_text(d["english"], 182, 173, 22, MUTED), "rise", at(.20), span)
        support += _g(_rect(662, 18, 270, 60, RED, GOLD, rx=6)+_text(d["tag"], 797, 56, 25, WHITE, "middle"), "slide-left", at(.34), span)
    elif t == "V08":
        body = _rect(75, 17, 810, 246, grad, GOLD, rx=22, sw=2)
        for x, sx in [(84, 1), (876, -1)]:
            for y, sy in [(26, 1), (254, -1)]:
                body += f'<g transform="translate({x} {y}) scale({sx} {sy})"><path d="M0 42 Q23 39 22 17 Q42 18 45 0 M5 38 Q11 12 38 6" fill="none" stroke="{GOLD}" stroke-width="2"/></g>'
        body += _text(d["title"], 480, 64, 29, GOLD, "middle")
        body += _text(d["acronym"], 480, 156, 65, WHITE, "middle", 850)
        body += _text(d["english"], 480, 234, 21, MUTED, "middle")
        support = _g(body, "scale", at(.06), span)
        value = _rect(130, 84, 700, 104, grad, rx=0)
        value += _count(d["value"], 480, 153, "", 58, at(.27), at(.40), max_width=650)
        value += _text(d["unit"], 780, 184, 22, MUTED, "end")
        support += _g(value, "fade", at(.27), span)
    elif t == "V09":
        support = _heading(d["title"])+_g(_text(d["labels"][d["active"]], 480, 151, 48, GOLD, "middle"), "rise", at(.52), span)
        for j, slot in enumerate("abcdef"):
            x, y = 64+(j%3)*303, 110+(j//3)*276
            body = _image(ctx, slot, 0, 0, 238, 168, 12)+_rect(0, 0, 238, 168, "none", GOLD if j == d["active"] else WHITE, sw=3)
            body += _rect(0, 169, 238, 43, "#122A34", rx=6)+_text(d["labels"][j], 119, 199, 23, anchor="middle")
            overlay += _g(body, "bounce", at(.07+j*.075), span, f"translate({x} {y})")
    elif t == "V10":
        support = _heading(d["title"])
        cluster = ""
        for j, m in enumerate(d["metrics"]):
            x, y, w, h = (70+j*430, 50, 390, 90) if j < 2 else (70, 153, 820, 100)
            body = _rect(0, 0, w, h, grad, GOLD if j == 2 else "#72A0AB", rx=12)
            if j < 2:
                body += _text(m["label"], 24, 31, 23, MUTED)
                body += _text(m["unit"], w-24, 31, 18, MUTED, "end")
                body += _count(m["value"], w-22, 77, "", 34, at(.16+j*.13), at(.34), anchor="end", max_width=w-42)
            else:
                body += _text(m["label"], 28, 31, 25, GOLD)
                body += _text(m["unit"], w-28, 31, 22, MUTED, "end")
                body += _count(m["value"], w/2, 88, "", 48, at(.42), at(.33), max_width=w-65)
            cluster += _g(body, "rise", at(.08+j*.15), span, f"translate({x} {y})")
        support += (f'<g transform="translate(480 140)"><g data-scale-from="1.14" data-scale-to="1" '
                    f'data-scale-duration="{_f(at(.28))}" data-delay="{_f(at(.38))}">'
                    f'<g transform="translate(-480 -140)">{cluster}</g></g></g>')
    elif t == "V11":
        support = _heading(d["title"])
        positions = [(130, 130, -6, -4), (562, 146, 6, 4), (345, 411, -3, -2)]
        for j, (x, y, skew, rot) in enumerate(positions):
            body = _rect(-7, -7, 286, 252, "#F3F0DD", rx=8)
            body += _image(ctx, "abc"[j], 0, 0, 272, 170, 5)
            body += _block(d["labels"][j], 136, 199, 246, 21, INK, "middle", leading=26)
            body += _rect(185, -24, 123, 38, GOLD, rx=6)+_text(d["tags"][j], 246, 2, 19, INK, "middle")
            overlay += _g(body, "slide-right" if j != 1 else "slide-left", at(.10+j*.15), span,
                          f"translate({x} {y}) skewX({skew}) rotate({rot})")
    elif t == "V12":
        portrait = _image(ctx, "avatar", 45, 415, 258, 258, 129)
        portrait += f'<circle cx="174" cy="544" r="130" fill="none" stroke="{GOLD}" stroke-width="3"/>'
        overlay = _g(portrait, "fade", at(.06), span)
        support = _g(_rect(24, 23, 912, 235, "#193F59", "#8BBCCB", opacity=.92), "slide-right", at(.14), span)
        support += _g(_text(d["name"], 70, 100, 48)+_text(d["english"], 72, 142, 24, MUTED), "rise", at(.24), span)
        support += _g(_block(d["role"], 72, 196, 820, 26), "fade", at(.37), span)
    elif t == "V13":
        support = _heading(d["title"])
        support += _rect(14, 48, 932, 222, "#132F39", "#7C9BA4", rx=10)
        for j, header in enumerate(d["headers"]):
            support += _text(header, 165+j*310, 81, 24, GOLD, "middle")
        support += _line(25, 94, 935, 94, GOLD, 1.5)
        clip = prefix+"-table"
        support += f'<defs><clipPath id="{clip}"><rect x="25" y="102" width="910" height="157"/></clipPath></defs>'
        rows = ""
        for r, row in enumerate(d["rows"]):
            yy = 103+r*43
            rows += _rect(25, yy, 910, 42, "#25434C" if r%2 == 0 else "#15313A", rx=0)
            for j, cell in enumerate(row):
                rows += _text(cell, 165+j*310, yy+29, 22, WHITE, "middle")
        scroll = max(0, len(d["rows"])*43-157)
        support += f'<g clip-path="url(#{clip})"><g data-scroll-y="{-scroll}" data-delay="{_f(at(.18))}" data-scroll-duration="{_f(at(.65))}">{rows}</g></g>'
        support += _line(327, 50, 327, 266, "#52717A", 1)+_line(637, 50, 637, 266, "#52717A", 1)
    elif t == "V14":
        support = _heading(d["title"])
        # The host paints yellow scene.highlights in *source* coordinates.
        # Text remains below the real source image; no fabricated paper/body.
        n = len(d["steps"])
        for j, step in enumerate(d["steps"]):
            w = 906/n
            x = 22+j*(w+10)
            body = _rect(0, 0, w, 168, "#193840", "#8DA6A4", rx=10)
            body += _rect(13, 14, 49, 40, GOLD, rx=6)+_text(str(j+1), 37, 43, 25, INK, "middle")
            body += _block(step, w/2, 93, w-40, 27, anchor="middle", leading=34)
            support += _g(body, "reveal", at(.13+j*.18), span, f"translate({_f(x)} 76)")
    elif t == "V15":
        support = _heading(d["title"])
        for j, node in enumerate(d["nodes"]):
            x = 20+j*334
            body = _rect(0, 0, 252, 182, grad if j<2 else "#5B4D22", GOLD, rx=14, sw=2 if j==2 else 1)
            body += _text(node["title"], 126, 59, 30, GOLD, "middle")
            body += _block(node["detail"], 126, 108, 215, 23, anchor="middle", leading=30)
            support += _g(body, "rise", at(.10+j*.18), span, f"translate({x} 74)")
            if j < 2:
                p = f'M{x+265} 166 H{x+319} M{x+307} 155 L{x+319} 166 L{x+307} 177'
                support += f'<path d="{p}" fill="none" stroke="{GOLD}" stroke-width="3" data-draw="true" data-delay="{_f(at(.23+j*.18))}" data-span="{_f(span)}"/>'
    elif t == "V16":
        support = _g('<path d="M52 29 H888 L925 72 L888 119 H52 Z" fill="#466172"/>', "slide-left", at(.03), span)
        support += _g('<path d="M20 67 H850 L915 139 L850 211 H20 L60 139 Z" fill="#763139" stroke="#EBC765" stroke-width="2"/>', "slide-right", at(.12), span)
        support += _g(_rect(103, 191, 695, 64, "#1B3E49", GOLD, rx=4), "rise", at(.27), span)
        support += _g(_text(d["number"], 135, 159, 71, GOLD, "middle", 900)+_text(d["chapter"], 500, 157, 42, WHITE, "middle"), "fade", at(.23), span)
        support += _g(_text(d["english"], 450, 232, 22, MUTED, "middle"), "fade", at(.38), span)
    elif t == "V17":
        body = _image(ctx, "avatar", 700, 456, 225, 225, 112.5)
        body += f'<circle cx="812.5" cy="568.5" r="114" fill="none" stroke="{GOLD}" stroke-width="3"/>'
        overlay = _g(body, "scale", at(.14), span)
        support = _g(_text(d["caption"], 28, 87, 38, GOLD)+_block(d["note"], 28, 146, 850, 27, leading=37), "rise", at(.25), span)
        support += _line(28, 226, 910, 226, "#688994", 1)
    elif t == "V18":
        support = _heading(d["title"])
        paths = ["M26 24 L26 91 L181 91", "M26 25 L26 91 M26 65 L181 19 M26 65 L181 103", "M26 24 C25 115 181 115 181 24"]
        for j, c in enumerate(d["concepts"]):
            body = _rect(0, 0, 290, 218, grad, GOLD, rx=13)
            body += f'<path d="{paths[j]}" fill="none" stroke="{GOLD}" stroke-width="5" stroke-linecap="round" data-draw="true" data-delay="{_f(at(.15+j*.13))}" data-span="{_f(at(.22))}"/>'
            body += _text(c["symbol"], 238, 67, 48, WHITE, "middle", 800)
            body += _text(c["name"], 145, 146, 28, GOLD, "middle")
            body += _block(c["description"], 145, 182, 252, 21, anchor="middle", leading=26)
            support += _g(body, "rise", at(.08+j*.13), span, f"translate({20+j*315} 54)")
    elif t == "V19":
        support = _heading(d["title"])
        items = d["items"]
        initial, moves = _rank_events(items)
        maximum = max(x["value"] for x in items)
        colors = ["#7ECEC3", "#F5CD69", "#8CC7E7", "#DFA6C2"]
        start, clock, rowh = at(.10), at(.62), 49
        for j, item in enumerate(items):
            pos = initial.index(j)
            startw = 490*item["start"]/maximum
            addw = 490*(item["value"]-item["start"])/maximum
            row = _block(item["label"], 24, 18, 140, 19, WHITE, leading=22)
            row += _rect(176, 10, 495, 25, "#1E3A43", rx=4)
            row += _rect(178, 11, max(.001, startw), 23, colors[j], rx=3)
            for k in range(24):
                if addw > 0:
                    row += _g(_rect(178+startw+k*addw/24, 11, addw/24+.12, 23, colors[j], rx=0), "fade", start+clock*(k+1)/24, min(.08, at(.025)))
            row += _count(item["value"], 917, 32, d["unit"], 26, start, clock, item["start"], colors[j], "end", max_width=235)
            row = _g(row, "fade", at(.03+j*.025), span)
            for event, delta in moves[j]:
                row = (f'<g data-scroll-y="{delta*rowh}" data-delay="{_f(start+clock*event)}" '
                       f'data-scroll-duration="{_f(min(.3,at(.05)))}" data-rank-event="{_f(event)}">{row}</g>')
            support += f'<g transform="translate(0 {61+pos*rowh})" data-ranking-object="{j}">{row}</g>'
    elif t == "V20":
        support = _heading(d["title"])
        vals = [p["value"] for p in d["points"]]
        lo, hi = min(0, min(vals)), max(0, max(vals))
        if hi == lo:
            hi = lo+1
        coords = [(95+j*790/(len(vals)-1), 236-(v-lo)/(hi-lo)*155) for j, v in enumerate(vals)]
        for yy in [82, 133, 184, 236]:
            support += _line(85, yy, 900, yy, "#45616C", 1, stroke_dasharray="4 8")
        support += _line(85, 77, 85, 241, MUTED, 1)+_line(85, 241, 900, 241, MUTED, 1)
        path = _smooth_path(coords)
        support += f'<path d="{path}" fill="none" stroke="{GOLD}" stroke-width="4" data-draw="true" data-delay="{_f(at(.08))}" data-span="{_f(at(.62))}"/>'
        support += (f'<g data-motion-path="{path}" data-motion-duration="{_f(at(.62))}" data-delay="{_f(at(.08))}">'
                    f'<circle r="8" fill="{WHITE}" stroke="{GOLD}" stroke-width="3"/></g>')
        for j, p in enumerate(d["points"]):
            if len(vals) <= 6 or j in (0, len(vals)-1, d["focus"]):
                support += _text(p["label"], coords[j][0], 269, 18, MUTED, "middle")
        j = d["focus"]
        focus = d["points"][j]
        label = f'{focus["label"]} · {focus["value"]}{d["unit"]}'
        support += _g(_text(label, 919, 63, 22, WHITE, "end"), "fade", at(.65), span)
        support += _g(f'<circle cx="{_f(coords[j][0])}" cy="{_f(coords[j][1])}" r="12" fill="none" stroke="{WHITE}" stroke-width="2"/>', "scale", at(.68), span)
    elif t == "V21":
        for j, line in enumerate(d["lines"]):
            overlay += _g(_text(line, 480, 290+j*171, 150, WHITE, "middle", 900, letter_spacing="8", stroke="#172C34", stroke_width="2.5", paint_order="stroke fill", stroke_linejoin="round"), "reveal", at(.10+j*.16), span)
        # Alpha is supplied by the caller. Never use source-specific cutout caches.
        overlay += _image(ctx, "foreground", 0, 0, 960, 720)
    elif t == "V22":
        support = _g(_rect(22, 8, 916, 47, "#82343C", GOLD, rx=6)+_text(d["title"], 480, 42, 28, WHITE, "middle"), "slide-right", at(.04), span)
        for j, c in enumerate(d["chapters"]):
            body = _rect(0, 0, 444, 192, grad, GOLD)
            body += _text(c["number"], 48, 70, 50, GOLD, "middle", 900)
            body += _line(92, 25, 92, 163, GOLD, 1)
            body += _text(c["title"], 263, 81, 31, WHITE, "middle")
            body += _block(c["english"], 263, 128, 292, 21, MUTED, "middle")
            support += _g(body, "rise", at(.16+j*.22), span, f"translate({22+j*472} 74)")
    elif t == "V23":
        globe = '<circle r="202" fill="none" stroke="#DBBA65" stroke-width="2"/>'
        for r in [60, 118, 174]:
            globe += f'<ellipse rx="{r}" ry="202" fill="none" stroke="#D8BD79" stroke-width="1.3" opacity=".7"/>'
        for yy in [-125, -63, 0, 63, 125]:
            rx = math.sqrt(202**2-yy**2)
            globe += f'<ellipse cy="{yy}" rx="{_f(rx)}" ry="{_f(24+abs(yy)*.08)}" fill="none" stroke="#D8BD79" stroke-width="1" opacity=".65"/>'
        globe = f'<g data-rotate-from="-8" data-rotate-to="13" data-rotate-duration="{_f(at(.8))}" data-delay="{_f(at(.04))}">{globe}</g>'
        overlay = _g(globe, "scale", at(.03), span, "translate(480 350)")
        for j in range(26):
            x, y = 35+(j*173)%890, 30+(j*109)%650
            star = _star(0, 0, 2+(j%3), "#FBE6A4")
            drift = f'M0 0 L{6+j%8} {-7-j%4}'
            star = f'<g data-motion-path="{drift}" data-motion-duration="{_f(at(.7))}" data-delay="{_f(at(.02+j*.012))}">{star}</g>'
            overlay += _g(star, "fade", at(.02+j*.012), span, f"translate({x} {y})")
        support = _g(_text(d["eyebrow"], 480, 46, 22, MUTED, "middle"), "fade", at(.12), span)
        support += _g(_text(d["title"], 480, 139, 61, goldgrad, "middle", 900), "reveal", at(.25), span)
        support += _g(_text(d["english"], 480, 200, 25, WHITE, "middle"), "rise", at(.42), span)
        support += _g(_line(210, 230, 750, 230, GOLD, 2), "reveal", at(.53), span)
    elif t == "V24":
        for j, r in enumerate([130, 190, 250]):
            segments = ""
            for k in range(8):
                path = _annulus(r-18, r, k*45+2, (k+1)*45-2)
                segments += _g(f'<path d="{path}" fill="url(#{prefix}-metal)" stroke="#F5E9AD" stroke-width="1"/>', "fade", at(.06+j*.10+k*.012), span)
            rot = (1 if j%2 == 0 else -1)*(21+j*11)
            segments = f'<g data-rotate-from="0" data-rotate-to="{rot}" data-rotate-duration="{_f(at(.78))}" data-delay="{_f(at(.08))}" data-rotate-cx="0" data-rotate-cy="0">{segments}</g>'
            overlay += f'<g transform="translate(480 350)">{segments}</g>'
        for j, label in enumerate(d["labels"]):
            support += _g(_text(label, 160+j*320, 206, 26, GOLD, "middle"), "rise", at(.35+j*.1), span)
        support += _g(_text(d["title"], 480, 65, 43, WHITE, "middle"), "reveal", at(.15), span)
        support += _g(_text(d["subtitle"], 480, 123, 26, MUTED, "middle"), "fade", at(.28), span)
    elif t == "V25":
        support = _g(_rect(24, 16, 912, 247, "#472F30", "#B09355", rx=18), "fade", at(.03), span)
        badge = _star(0, 0, 67, goldgrad)+f'<circle r="32" fill="#472F30" stroke="{GOLD}" stroke-width="2"/>'
        badge += '<path d="M-23 50 L-38 95 L-10 81 L5 100 L23 51" fill="#9B4550" stroke="#CDB06A" stroke-width="1.5"/>'
        overlay = _g(badge, "scale", at(.12), span, "translate(480 355)")
        for j in range(20):
            x, y = 40+(j*199)%880, 70+(j*127)%550
            p = _star(0, 0, 2+j%4, GOLD)
            p = f'<g data-motion-path="M0 0 L{(j%3-1)*18} {-20-j%6}" data-motion-duration="{_f(at(.7))}" data-delay="{_f(at(.04+j*.014))}">{p}</g>'
            overlay += _g(p, "fade", at(.04+j*.014), span, f"translate({x} {y})")
        support += _g(_text(d["award"], 480, 65, 23, GOLD, "middle"), "fade", at(.18), span)
        support += _g(_text(d["title"], 480, 139, 49, goldgrad, "middle", 900), "rise", at(.31), span)
        support += _g(_block(d["subtitle"], 480, 205, 860, 25, WHITE, "middle", leading=31), "fade", at(.47), span)
    elif t == "V26":
        support = _heading(d["title"])
        n = len(d["items"])
        rowh = min(43, 216/n)
        for j, item in enumerate(d["items"]):
            y = 53+j*rowh
            row = _rect(24, y, 910, rowh-3, "#1B3841", "#4F7078", rx=5)
            row += _text(f"{j+1:02d}", 55, y+rowh*.71, 23, GOLD, "middle")
            row += _text(item["label"], 96, y+rowh*.71, 25, WHITE)
            row += _status(item["status"], 894, y+rowh*.48)
            support += _g(row, "slide-right", at(.07+j*.10), span)
            if j == d["active"]:
                support += _g(_rect(24, y, 910, rowh-3, "none", GOLD, rx=5, sw=3), "reveal", at(.56), span)
    elif t == "V27":
        support = _heading(d["title"])
        support += _text(d["unit"], 926, 35, 22, MUTED, "end")
        maximum = max(v["value"] for v in d["values"])
        support += _line(230, 224, 760, 224, MUTED, 1.5)
        for j, item in enumerate(d["values"]):
            x, height = 285+j*346, item["value"]/maximum*145
            color = "#8BD6D0" if j == 0 else GOLD
            for k in range(15):
                h = height/15
                if h:
                    support += _g(_rect(x, 223-(k+1)*h, 143, max(.1,h-.8), color, rx=1), "reveal", at(.13+k*.028+j*.05), min(span, at(.045)))
            support += _count(item["value"], x+71.5, 67, "", 38, at(.13+j*.05), at(.43), color=color, max_width=310)
            support += _g(_text(item["label"], x+71.5, 264, 27, WHITE, "middle"), "fade", at(.08+j*.08), span)
    elif t == "V28":
        support = _heading(d["title"])
        positions = [(175,113,77),(480,78,72),(786,126,80),(106,361,77),(850,366,77),(299,591,82),(656,592,82)]
        for j, ((x,y,r), term) in enumerate(zip(positions,d["terms"])):
            body = f'<circle r="{r}" fill="#173D46" fill-opacity=".86" stroke="{GOLD}" stroke-width="2"/>'
            body += _text(term["name"], 0, 0, 24, WHITE, "middle")
            body += _text(term["english"], 0, 31, 16, MUTED, "middle")
            body = f'<g data-motion-path="M0 0 Q5 -8 0 -5" data-motion-duration="{_f(at(.55))}" data-delay="{_f(at(.30+j*.055))}">{body}</g>'
            overlay += _g(body, "bounce", at(.05+j*.065), span, f"translate({x} {y})")
    elif t == "V29":
        support = _heading(d["title"])
        positions = [(100,115,-5),(555,139,5),(145,403,4),(556,413,-4)]
        for j,(x,y,rot) in enumerate(positions):
            body = _rect(-11,-12,292,250,"#FFFCEE",rx=3)
            body += _image(ctx,"abcd"[j],0,0,270,173,1)
            body += _rect(0,0,270,173,"none","#50636A",rx=1,sw=1)
            body += _block(d["labels"][j],135,196,250,21,INK,"middle",leading=25)
            overlay += _g(body,"rise",at(.07+j*.14),span,f"translate({x} {y}) rotate({rot})")
        for x in range(40,950,38):
            support += _line(x,62,x,255,"#6C858C",.55,opacity=".15")
        for y in range(62,256,38):
            support += _line(40,y,930,y,"#6C858C",.55,opacity=".15")
    elif t == "V30":
        support = _heading(d["title"])
        for j,item in enumerate(d["items"]):
            body = _rect(0,0,290,221,grad,GOLD,rx=12)
            body += f'<path d="M10 33 Q33 33 33 10 M257 10 Q257 33 280 33" fill="none" stroke="{GOLD}" stroke-width="1.7"/>'
            body += _g(_icon(item["icon"],145,57,.80),"scale",at(.17+j*.15),span)
            body += _text(item["title"],145,119,30,GOLD,"middle")
            body += _block(item["description"],145,159,250,22,WHITE,"middle",leading=28)
            support += _g(body,"rise",at(.06+j*.15),span,f"translate({20+j*315} 50)")
    elif t == "V31":
        support = _heading(d["title"])
        xs = [25,330,635]
        for j,label in enumerate(d["columns"]):
            support += _rect(xs[j],47,298,42,"#31555F",rx=4)+_text(label,xs[j]+149,77,23,GOLD,"middle")
        maximum = max([row["value"] for row in d["rows"]]+[1])
        for j,row in enumerate(d["rows"]):
            y = 97+j*43
            body = _rect(25,y,908,39,"#17353E" if j%2 else "#24464F",rx=4)
            body += _text(row["label"],173,y+28,23,WHITE,"middle")
            support += _g(body,"slide-right",at(.08+j*.10),span)
            state = _rect(401,y+5,155,29,"#2F6757" if row["status"]=="yes" else "#374E59",rx=14)
            state += _status(row["status"],478,y+20,.8)
            support += _g(state,"scale",at(.17+j*.10),span)
            quota = _rect(657,y+27,250*row["value"]/maximum,5,"#90C8BE",rx=2)
            quota += _count(row["value"],785,y+24,d["unit"],20,at(.22+j*.10),at(.22),color=WHITE,max_width=275)
            support += _g(quota,"reveal",at(.22+j*.10),span)
    elif t == "V32":
        support = _heading(d["title"])+_g(_block(d["source"],28,105,880,24,MUTED,leading=32),"fade",at(.43),span)
        positions = [(42,70,405,177,-3),(516,247,401,184,3),(170,487,575,174,-2)]
        for j,((x,y,w,h,rot),c) in enumerate(zip(positions,d["comments"])):
            body = _rect(0,0,w,h,"#FFFDF4","#E3DECF",rx=15)
            body += _image(ctx,"abc"[j],16,15,46,46,23)
            body += _text(c["name"],77,44,22,INK)
            body += _block(c["text"],19,89,w-39,22,INK,leading=28)
            body += _text(f'赞 {c["likes"]}',w-18,h-14,16,"#62727A","end")
            overlay += _g(body,"bounce",at(.10+j*.17),span,f"translate({x} {y}) rotate({rot})")
    elif t == "V33":
        shell = _rect(325,24,310,668,f"url(#{prefix}-metal)","#E1E8EA",rx=53,sw=2)
        shell += _rect(334,33,292,650,"#0D1217",rx=47)
        screen = _image(ctx,"screen",347,76,266,563,30)
        island = _rect(414,48,132,31,"#060A0F",rx=15)
        island += '<circle cx="524" cy="63.5" r="8" fill="#152635" stroke="#334858" stroke-width="2"/>'
        island += '<circle cx="524" cy="63.5" r="3" fill="#40627C"/>'
        shell += _g(screen,"fade",at(.17),span)+_g(island,"fade",at(.10),span)
        shell += _rect(436,660,88,5,"#DCE2E6",rx=2)
        overlay = _g(shell,"rise",at(.06),span)
        support = _heading(d["title"])+_g(_block(d["caption"],480,127,864,30,WHITE,"middle",leading=40),"fade",at(.32),span)
    elif t == "V34":
        support = _g(_rect(15,17,329,246,"#FBF7E9",GOLD,rx=9),"scale",at(.14),span)
        support += _g(_image(ctx,"a",25,26,309,226,5),"fade",at(.22),span)
        support += _g(_text(d["title"],382,57,30,GOLD)+_block(d["field"],382,112,535,28,leading=38),"rise",at(.27),span)
        support += _g(_block(d["source"],382,226,535,19,MUTED,leading=24),"fade",at(.40),span)
        # Only project an actual supplied source highlight; never invent a focus.
        main = next((b for b in bindings if b.get("slot")=="main"), None) if isinstance(bindings,list) else None
        marks = scene.get("highlights",[])
        if main and marks and not scene.get("camera"):
            crop = main.get("crop")
            rect = marks[0].get("rect")
            if crop and rect and len(crop)==len(rect)==4:
                xx,yy,ww,hh = rect
                cx,cy,cw,ch = crop
                px,py = (xx+ww/2-cx)/cw*960,(yy+hh/2-cy)/ch*720
                rx,ry = ww/cw*480+9,hh/ch*360+9
                if rx<=px<=960-rx and ry<=py<=720-ry:
                    ring = f'<ellipse cx="{_f(px)}" cy="{_f(py)}" rx="{_f(rx)}" ry="{_f(ry)}" fill="none" stroke="#FF8975" stroke-width="4" data-draw="true" data-delay="{_f(at(.14))}" data-span="{_f(at(.15))}"/>'
                    overlay += ring
                    if py+ry < 676:
                        # Project the actual ring bottom through the fixed shell into
                        # support coordinates, bridging the gap to the detail card.
                        sx = 54.2832 + px*971.4337/960 - 60
                        sy = 404.8918 + (py+ry)*728.5753/720 - 1174
                        bridge = f'<path d="M{_f(sx)} {_f(sy)} L{_f(sx)} -12 L180 -12 L180 17" fill="none" stroke="#FF8975" stroke-width="2.5" stroke-linejoin="round" data-draw="true" data-delay="{_f(at(.24))}" data-span="{_f(at(.12))}"/>'
                        support = bridge + support
    return {"support": _svg(support,prefix,overflow_visible=t=="V34"), "overlay": _svg(overlay,prefix,720)}


def example_data(template_id):
    """A fresh JSON-compatible neutral diagnostic example for every template."""
    examples = {
        "V01": dict(title="中性原因集合",items=["对象识别","步骤说明","条件确认","结果展示","范围核对"]),
        "V02": dict(title="中性条件比较",columns=[dict(title="方案A",items=["输入条件A","处理方式A"]),dict(title="方案B",items=["输入条件B","处理方式B"])]),
        "V03": dict(title="原文与说明",quote="这里展示由诊断程序生成的中性原文，仅用于核对位置与阅读。",source="中性诊断资料 · 非生产证据"),
        "V04": dict(lines=["先建立清楚的对象","再解释对应的关系"],emphasis="对应",attribution="中性排版诊断"),
        "V05": dict(concept="对象识别",english="OBJECT IDENTITY",tag="先确认语义范围"),
        "V06": dict(cards=[dict(title="条件A",english="CONDITION A",tag="保持对象身份"),dict(title="条件B",english="CONDITION B",tag="当前解释对象")],active=1),
        "V07": dict(number="01",title="当前解释要点",english="CURRENT POINT",tag="中性附带说明"),
        "V08": dict(title="中性指标",acronym="DEMO",value=128,unit="格",english="DIAGNOSTIC VALUE"),
        "V09": dict(title="六个中性对象",labels=[f"对象{x}" for x in "ABCDEF"],active=2),
        "V10": dict(title="三项中性指标",metrics=[dict(label="指标A",value=24,unit="格"),dict(label="指标B",value=38,unit="格"),dict(label="重点指标",value=62,unit="格")]),
        "V11": dict(title="三张素材与附签",labels=["中性素材A","中性素材B","中性素材C"],tags=["左侧","右侧","下一项"]),
        "V12": dict(name="诊断人物",english="DEMO PERSON",role="中性身份占位 · 非真实人物介绍"),
        "V13": dict(title="中性长表",headers=["项目","状态","备注"],rows=[[f"条目{j+1}","待核对",f"说明{j+1}"] for j in range(8)]),
        "V14": dict(title="真实原文聚焦",steps=["确认来源身份","读清对应字段","保留必要条件"]),
        "V15": dict(title="中性三阶段过程",nodes=[dict(title="输入",detail="建立对象"),dict(title="处理",detail="解释动作"),dict(title="结果",detail="核对输出")]),
        "V16": dict(number="01",chapter="对象与条件",english="OBJECTS AND CONDITIONS"),
        "V17": dict(caption="实景与辅助说明",note="圆形人物窗用于诊断主体避让，不代替真实结果。"),
        "V18": dict(title="三种概念形态",concepts=[dict(symbol="L",name="形态A",description="概念示意一"),dict(symbol="K",name="形态B",description="概念示意二"),dict(symbol="U",name="形态C",description="概念示意三")]),
        "V19": dict(title="中性增长与排序",unit="格",items=[dict(label="对象A",start=70,value=95),dict(label="对象B",start=55,value=120),dict(label="对象C",start=30,value=150),dict(label="对象D",start=15,value=65)]),
        "V20": dict(title="中性序列与观察点",unit="格",points=[dict(label=f"阶段{j+1}",value=v) for j,v in enumerate([20,38,29,67,49,78])],focus=3),
        "V21": dict(lines=["主体后方","中性大字"]),
        "V22": dict(title="两个解释章节",chapters=[dict(number="01",title="认识对象",english="IDENTIFY OBJECT"),dict(number="02",title="理解关系",english="EXPLAIN RELATION")]),
        "V23": dict(title="范围与对象",english="SCOPE AND OBJECTS",eyebrow="中性片头诊断"),
        "V24": dict(title="三个结构维度",subtitle="代码圆环层次诊断",labels=["维度A","维度B","维度C"]),
        "V25": dict(award="中性徽记",title="阶段性进展",subtitle="仅用于徽记与粒子排版诊断"),
        "V26": dict(title="中性检查清单",items=[dict(label="来源身份",status="yes"),dict(label="字段对应",status="yes"),dict(label="补充说明",status="pending"),dict(label="无关内容",status="no")],active=2),
        "V27": dict(title="同口径中性比较",unit="格",values=[dict(label="对象A",value=72),dict(label="对象B",value=126)]),
        "V28": dict(title="七个概念词",terms=[dict(name=f"概念{c}",english=f"TERM {c}") for c in "ABCDEFG"]),
        "V29": dict(title="四个中性实例",labels=[f"中性素材{c}" for c in "ABCD"]),
        "V30": dict(title="三个中性类别",items=[dict(title="资料",description="说明来源身份",icon="document"),dict(title="数量",description="解释同口径数值",icon="bars"),dict(title="范围",description="确认适用边界",icon="globe")]),
        "V31": dict(title="中性状态矩阵",columns=["对象","核对状态","同口径数值"],unit="格",rows=[dict(label="对象A",status="yes",value=24),dict(label="对象B",status="pending",value=36),dict(label="对象C",status="no",value=18),dict(label="对象D",status="yes",value=42)]),
        "V32": dict(title="中性评论排版",source="诊断程序生成 · 非真实用户评论",comments=[dict(name="占位用户A",text="这一张卡用于核对正文阅读范围。",likes=0),dict(name="占位用户B",text="头像与昵称保持独立。",likes=0),dict(name="占位用户C",text="正式案例必须另行绑定真实评论来源。",likes=0)]),
        "V33": dict(title="工具身份与屏幕",caption="屏幕槽绑定中性诊断界面，不自动生成真实操作。"),
        "V34": dict(title="字段与对应局部",field="这里解释真实原文中被标记字段的对应关系。",source="中性诊断资料 · 局部须来自同一原图"),
    }
    if template_id == "none":
        return {}
    if template_id not in examples:
        _fail(f"unknown template {template_id!r}")
    return examples[template_id]
