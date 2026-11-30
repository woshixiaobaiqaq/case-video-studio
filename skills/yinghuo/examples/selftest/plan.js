'use strict';
// 自检用中性工程：只用 ffmpeg 生成的测试图/测试帧，覆盖全部组件。不是案例，不得当作成片素材。
(() => {
  const { COLOR, text, scene } = M, Y = COLOR.accent;
  scene({ id: 'T1', f0: 0, f1: 80, capY: 1238, media: [
    { kind: 'image', src: 'assets/panel.png', iw: 645, ih: 1398, box: [64, 250, 450, 930], radius: 30, framed: true, camera: [[0, [0, 0, 645, 1333]]], enter: { type: 'rise', at: 0 } },
    { kind: 'video', dir: 'assets/frames/v', count: 60, box: [566, 250, 450, 930], radius: 30, framed: true, enter: { type: 'rise', at: 3 } }] });
  scene({ id: 'T2', f0: 80, f1: 160, capY: 1238, shadeTop: 860, media: [{ kind: 'video', dir: 'assets/frames/v', count: 60, box: [0, 0, 1080, 1584], enter: { type: 'settle', at: 80 } }] });
  scene({ id: 'T3', f0: 160, f1: 240, capY: 1238, media: [
    { kind: 'image', src: 'assets/doc.png', iw: 1440, ih: 1080, box: [48, 316, 984, 480], radius: 26, framed: true,
      camera: [[170, [200, 300, 900, 439]], [190, [400, 400, 700, 341.5], 'move']], enter: { type: 'rise', at: 170 },
      marks: C.docMarks({ rects: [[500, 480, 200, 40], [700, 560, 260, 40], [450, 640, 400, 40]], seq: [[176, 0], [195, 1], [205, 2], [215, 0]] }) }] });
  scene({ id: 'T4', f0: 240, f1: 300, capY: 1238, shadeTop: 640, media: [{ kind: 'video', dir: 'assets/frames/v', count: 60, box: [0, 0, 1080, 1584], enter: { type: 'settle', at: 240 } }] });
  M.setCaptions([{ f0: 0, f1: 80, text: '自检：对比表扫描' }, { f0: 80, f1: 160, text: '自检：选择器与标尺' }, { f0: 160, f1: 240, text: '自检：章节、原文与选框' }, { f0: 240, f1: 300, text: '自检：结论字' }]);
  C.tag({ text: '测试素材 · 非案例', x: 80, y: 266, f0: 0, f1: 80 });
  text({ text: '萤火', x: 540, y: 108, size: 88, align: 'center', f0: 0, f1: 80, at: 2 });
  C.scanTable({ x: 40, y: 1318, f0: 0, f1: 80, headers: ['第一步', '第二步', '第三步', '耗时'], rows: [
    { kind: 'muted', label: '旧方式', cells: ['手动', '手动', '手动'], result: '很久', dimAt: 30 },
    { kind: 'sweep', label: '新方式', cells: ['A', 'B', '✓'], result: '很快', enterAt: 30, sweep: [40, 60] }] });
  const LINE = [160, 1046, 760, 4];
  C.selector({ cx: 540, cy: 1050, options: ['一', '二', '三'], picks: [80, 95, 110], exitAt: 128, morph: { at: 131, rect: LINE, f1: 160 } });
  C.ruler({ rect: LINE, label: '1:1', labelY: 872, labelAt: 138, ticksAt: 146, f0: 134, f1: 160 });
  C.chapter({ text: '第二段', y: 780, at: 162, f0: 160, f1: 240, demote: { at: 186, x: 88, y: 236, scale: .3 } });
  C.picker({ x: 66, y: 876, w: 300, h: 290, gap: 24, items: [['甲', '一号'], ['乙', '二号'], ['丙', '三号']], enterAt: 180, picks: [[195, 1], [205, 2], [215, 0], [225, 'all']], f0: 160, f1: 240 });
  C.lockup({ x: 72, y: 744, f0: 240, f1: 300, lines: [{ parts: [['结论']], at: 242 }, { parts: [['写在'], ['这里', Y]], at: 247 }], underline: { line: 1, part: 1, at: 270 } });
  M.start(0);
})();
