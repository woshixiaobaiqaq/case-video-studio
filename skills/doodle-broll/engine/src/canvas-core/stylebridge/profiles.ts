// 风格档案：调用方 Skill 名 -> 一套“怎么下笔”的规则。
// 同一份场景（画什么、什么时候画）交给不同档案，就画成不同风格。
// 档案不只是换颜色：材质（铅笔/发光细线/粉笔/平涂）、上色顺序、地面、字体都跟着换。

export type Medium = "pencil-wash" | "glow-line" | "chalk" | "flat";
export type Tone =
  | "skin" | "hairHim" | "hairHer" | "paper" | "fur" | "belly" | "cheek" | "wood" | "card"
  | "her" | "him" | "both" | "gavel" | "eye" | "cloth" | "shine" | "wig" | "screen" | "coin";

export type Profile = {
  id: string;
  label: string;          // 中文名，给人看的
  callers: string[];      // 哪些剪辑 Skill 调用时自动选它
  medium: Medium;
  order: "line-then-fill" | "fill-then-line" | "line-only";
  ground: { kind: "paper" | "dots" | "chalkboard" | "black" | "transparent" | "tech"; color: string;
    grid?: string; trace?: string; pulse?: string };   // tech：细网格 + 稀疏走线 + 沿线流动的光点
  wash?: { blend: "multiply" | "source-over"; alpha: number };   // 深底上水彩不能用正片叠底
  line: { base: string | [string, string]; focus: string | [string, string]; dim: string; w: number };
  fills: Partial<Record<Tone, string>>;   // 没写的色调 = 这个风格不上色
  focusFill?: string;     // 焦点元素的主色（只用于“萤火”这类单强调色风格）
  focusMode: "none" | "brighten" | "accent";  // 焦点怎么体现
  text: { font: string; color: string | [string, string]; focus: string; size: number };
};

const WATERCOLOUR: Profile["fills"] = {
  skin: "#f2c9a8", hairHim: "#6b4f3a", hairHer: "#3d2f2a", paper: "#fffaf0", fur: "#e9b57a",
  belly: "#fbe8cf", cheek: "#f2899c", wood: "#b98552", card: "#f7e7b6", her: "#f2899c",
  him: "#a9c8e6", both: "#c7b3e0", gavel: "#8a5a3a", eye: "#2a2222", cloth: "#a9cfa6", shine: "#ffffff", wig: "#fbfaf5", screen: "#cfe0ee", coin: "#f3d577",
};

export const PROFILES: Record<string, Profile> = {
  paper: {
    id: "paper", label: "纸本铅笔水彩", callers: ["default"],
    medium: "pencil-wash", order: "line-then-fill",
    ground: { kind: "paper", color: "#f3ecdf" },
    line: { base: "#3d3437", focus: "#3d3437", dim: "#3d3437", w: 2.6 },
    fills: WATERCOLOUR, focusMode: "none",
    text: { font: "'HanziPen SC','Hannotate SC',sans-serif", color: "#3d3437", focus: "#3d3437", size: 44 },
  },
  yiyi: {
    id: "yiyi", label: "一亿：发光细线", callers: ["yiyi-packaging", "xingsha"],
    medium: "glow-line", order: "line-only",
    ground: { kind: "dots", color: "#050608" },
    // 审美规范 r5：雾蓝 -> 薄荷；被讲的对象最亮，其余同色暗一档；不用黄、紫、红
    line: { base: ["#96b5d8", "#b7e1d1"], focus: ["#ffffff", "#d4ead0"], dim: "#5f6f80", w: 2.4 },
    fills: { eye: "#d4ead0" }, focusMode: "brighten",
    text: { font: "'Songti SC',serif", color: ["#ffffff", "#b7e1d1"], focus: "#ffffff", size: 46 },
  },
  "warm-gold": {
    id: "warm-gold", label: "暖金粉笔：粉笔白+淡金", callers: [],
    medium: "chalk", order: "line-only",
    ground: { kind: "chalkboard", color: "#1d1e20" },
    // 白 + 一点淡金；负面压灰；不用红
    line: { base: "#efece4", focus: "#ebd59c", dim: "#7d7d7a", w: 3.2 },
    fills: { eye: "#efece4" }, focusMode: "accent",
    text: { font: "'PingFang SC',sans-serif", color: "#efece4", focus: "#ebd59c", size: 42 },
  },
  focus: {
    id: "focus", label: "萤火：灰平涂+单黄", callers: ["yinghuo"],
    medium: "flat", order: "fill-then-line",
    ground: { kind: "black", color: "#0b0b0c" },
    line: { base: "#6b7078", focus: "#0b0b0c", dim: "#4a4e55", w: 2.6 },
    fills: {
      skin: "#3e4146", hairHim: "#26282c", hairHer: "#26282c", paper: "#55595f", fur: "#5d6168",
      belly: "#6c7077", cheek: "#5d6168", wig: "#8a8e95", screen: "#4a4e55", coin: "#55595f", wood: "#33363b", card: "#4a4e55", her: "#55595f",
      him: "#55595f", both: "#55595f", gavel: "#26282c", eye: "#0b0b0c", cloth: "#33363b",
    },
    focusFill: "#ffd43b", focusMode: "accent",
    text: { font: "'PingFang SC',sans-serif", color: "#c9ccd1", focus: "#ffd43b", size: 42 },
  },
};

// ---------------------------------------------------------------- 手绘科技（默认方向：纸本铅笔水彩的画法 + 科技线条底板 + 换配色）
const sketchTech = (id: string, label: string, ground: Profile["ground"], ink: string, fills: Profile["fills"], text: string, wash: Profile["wash"]): Profile => ({
  id, label, callers: [], medium: "pencil-wash", order: "line-then-fill", ground,
  line: { base: ink, focus: ink, dim: ink, w: 2.6 }, fills, focusMode: "none", wash,
  text: { font: "'HanziPen SC','Hannotate SC',sans-serif", color: text, focus: text, size: 44 },
});
PROFILES["tech-mist"] = sketchTech("tech-mist", "手绘科技·雾蓝浅底",
  { kind: "tech", color: "#e8eef4", grid: "#cbd8e4", trace: "#a9c1d8", pulse: "#6f9fd0" }, "#2c3846",
  { skin: "#f3d6c4", hairHim: "#4b5868", hairHer: "#3a4250", paper: "#ffffff", fur: "#e6c39a", belly: "#fbf1e4", cheek: "#f0a9a6",
    wood: "#9fb7cf", card: "#cfe6dc", her: "#f0a9a6", him: "#96b5d8", both: "#b7e1d1", gavel: "#5e6f84", eye: "#1f2833", cloth: "#a9cdef", shine: "#ffffff", wig: "#fbfbf8", screen: "#cfe0ee", coin: "#f0d79a" },
  "#2c3846", { blend: "multiply", alpha: 0.55 });
PROFILES["tech-navy"] = sketchTech("tech-navy", "手绘科技·深海蓝底",
  { kind: "tech", color: "#0e1726", grid: "#1a2a40", trace: "#24405e", pulse: "#a9d8de" }, "#dfe8f2",
  { skin: "#f3d6c4", hairHim: "#7d8ea3", hairHer: "#6a7a90", paper: "#22324a", fur: "#e9c08e", belly: "#f5e6d2", cheek: "#f2a3a0",
    wood: "#3b5878", card: "#2f5a5c", her: "#f2a3a0", him: "#8fb6e2", both: "#a9dcc8", gavel: "#a9c1d8", eye: "#0e1726", cloth: "#4f7aa8", shine: "#ffffff", wig: "#eef2f6", screen: "#2f5a7a", coin: "#e9cf8a" },
  "#e8f0f7", { blend: "source-over", alpha: 0.82 });
PROFILES["tech-mint"] = sketchTech("tech-mint", "手绘科技·薄荷灰底",
  { kind: "tech", color: "#e4ece8", grid: "#c8d8d0", trace: "#9fc2b4", pulse: "#4fa58a" }, "#27352f",
  { skin: "#f2d3bd", hairHim: "#3f4d47", hairHer: "#34403b", paper: "#ffffff", fur: "#e3bb8c", belly: "#faf0e2", cheek: "#eea39b",
    wood: "#8fb3a5", card: "#f3e7c4", her: "#eea39b", him: "#9cbad6", both: "#bcd9a8", gavel: "#4f6b62", eye: "#1b2420", cloth: "#b7e1d1", shine: "#ffffff", wig: "#fbfbf7", screen: "#d6e6ee", coin: "#efd796" },
  "#27352f", { blend: "multiply", alpha: 0.55 });

// 调用方 Skill 名 -> 档案；没登记的走纸本
export const profileFor = (caller: string): Profile =>
  Object.values(PROFILES).find((p) => p.callers.includes(caller)) ?? PROFILES[caller] ?? PROFILES.paper;
