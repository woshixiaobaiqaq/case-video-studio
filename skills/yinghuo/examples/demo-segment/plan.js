'use strict';
// 中性示例：一段约 17 秒（第 496–1010 帧）的“产品介绍 → 选项 → 人物 → 结论”编排，演示真实节奏下各组件的帧位与交接。
// 文案、名称均为虚构占位；素材用 scripts/make_test_assets.mjs 生成的测试图（非案例素材）。帧位与参数取自经人审认可的候选样片，可直接作节奏参考。
(() => {
  const { COLOR, text, scene } = M, Y = COLOR.accent;

  // ---------- 镜头 ----------
  scene({ id: 'S06', f0: 496, f1: 610, capY: 1238, media: [
    { kind: 'image', src: 'assets/panel.png', iw: 645, ih: 1398, box: [64, 250, 450, 930], radius: 30, framed: true, camera: [[496, [0, 150, 645, 1333]]], enter: { type: 'rise', at: 496 } },
    { kind: 'video', dir: 'assets/frames/v', count: 60, box: [566, 250, 450, 930], radius: 30, framed: true, enter: { type: 'rise', at: 499 } }] });
  scene({ id: 'S07', f0: 610, f1: 716, capY: 1238, shadeTop: 860, media: [
    { kind: 'video', dir: 'assets/frames/v', count: 60, box: [0, 0, 1080, 1584], enter: { type: 'settle', at: 610 } }] });
  scene({ id: 'S08', f0: 716, f1: 754, capY: 1238, media: [
    { kind: 'video', dir: 'assets/frames/v', count: 60, box: [0, 0, 1080, 1920], filter: 'blur(22px) brightness(.34) saturate(.6)' }] });
  scene({ id: 'S09', f0: 754, f1: 951, capY: 1238, media: [
    { kind: 'image', src: 'assets/doc.png', iw: 1440, ih: 1080, box: [48, 316, 984, 480], radius: 26, framed: true,
      camera: [[766, [420, 355, 652, 318]], [788, [450, 375.4, 560, 273.2], 'move'], [846, [450, 375.4, 560, 273.2]], [860, [440, 365.6, 600, 292.7], 'move'],
        [896, [440, 365.6, 600, 292.7]], [910, [520, 385.2, 520, 253.7], 'move'], [951, [532, 391, 496, 242], 'linear']], enter: { type: 'rise', at: 766 },
      marks: C.docMarks({ rects: [[712, 490, 128, 25], [598, 513, 170, 25], [480, 535, 490, 25]], seq: [[772, 0], [787, 1], [846, 2], [896, 0]] }) }] });
  scene({ id: 'S10', f0: 951, f1: 1011, capY: 1238, shadeTop: 640, media: [
    { kind: 'video', dir: 'assets/frames/v', count: 60, box: [0, 0, 1080, 1584], enter: { type: 'settle', at: 951 } }] });

  M.setCaptions([[496, 548, '这个App叫示例App'], [548, 575, '你把文件交给它'], [575, 610, '它马上给出第一版'], [610, 679, '几种做法任你挑'],
    [679, 716, '还能直接导出成品'], [716, 754, '做它的是一个小团队'], [754, 787, '他们自己就是用户'], [787, 818, '一位负责设计'], [818, 846, '一位负责运营'],
    [846, 896, '还有一位做了多年的老手'], [896, 932, '另一位负责写代码'], [932, 951, '也就是说'], [951, 988, '需求就在他们手边'], [988, 1011, '不用去调研']]
    .map(([f0, f1, text]) => ({ f0, f1, text })));

  // ---------- 来源角标 ----------
  C.tag({ text: '测试素材 · 非案例', x: 80, y: 266, f0: 496, f1: 610, at: 506 });
  C.tag({ text: '测试素材 · 非案例', x: 36, y: 96, f0: 610, f1: 716, at: 612 });
  C.tag({ text: '测试素材 · 非案例', x: 64, y: 332, f0: 754, f1: 951, at: 780 });
  C.tag({ text: '测试素材 · 非案例', x: 36, y: 96, f0: 951, f1: 1011, at: 953 });

  // ---------- S06 产品名 + 旧方式 vs 新方式 ----------
  text({ text: '示例App', x: 540, y: 108, size: 88, align: 'center', f0: 496, f1: 610, at: 498, stagger: 1.2, ls: '-0.02em' });
  C.scanTable({ x: 40, y: 1318, f0: 496, f1: 610, headers: ['第一步', '第二步', '第三步', '耗时'], rows: [
    { kind: 'muted', label: '手工', cells: ['手动', '手动', '手动'], result: '好几个小时', dimAt: 548 },
    { kind: 'sweep', label: '示例App', cells: ['AI', 'AI', '✓'], result: '30秒', enterAt: 548, sweep: [572, 596] }] });

  // ---------- S07 三种模式 → 黄块压成 1:1 标尺 ----------
  const LINE = [160, 1046, 760, 4];
  C.selector({ cx: 540, cy: 1050, options: ['模式一', '模式二', '模式三'], picks: [610, 628, 646], exitAt: 673, morph: { at: 676, rect: LINE, f1: 716 } });
  C.ruler({ rect: LINE, label: '1:1', labelY: 872, labelAt: 684, ticksAt: 692, f0: 679, f1: 716 });

  // ---------- S08→S09 章节 + 人物 ----------
  C.chapter({ text: '做它的人', y: 780, at: 718, f0: 716, f1: 951, demote: { at: 754, x: 88, y: 236, scale: .3 } });
  (() => { const { h, css, EASE, custom } = M, n = h('div', 'el icon', '<img src="assets/icon.png">'); css(n, { left: '956px', top: '230px' });
    custom({ f0: 754, f1: 951, node: n, update: f => { const p = EASE.out((f - 772) / 10); n.style.opacity = p; n.style.transform = `scale(${.92 + .08 * p})`; } }); })();
  C.picker({ x: 66, y: 876, w: 300, h: 290, gap: 24, items: [['成员甲', '写代码'], ['成员乙', '负责设计'], ['成员丙', '多年经验']], enterAt: 772,
    picks: [[787, 1], [818, 2], [896, 0], [932, 'all']], f0: 754, f1: 951 });

  // ---------- S10 结论 ----------
  C.lockup({ x: 72, y: 744, f0: 951, f1: 1011, lines: [{ parts: [['痛点']], at: 953 }, { parts: [['就在'], ['身边', Y]], at: 958 }], underline: { line: 1, part: 1, at: 988 } });

  M.start(496);
})();
