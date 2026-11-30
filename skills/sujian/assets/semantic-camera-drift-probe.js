/* Runtime sampler for the direct-video-packaging semantic camera drift gate. */
(function installSemanticCameraDriftProbe(global) {
  const number = (value) => Math.round(value * 1000) / 1000;
  function sample({root = document, pageId, focusId, phase}) {
    const viewport = root.querySelector(`[data-semantic-viewport]`);
    const camera = root.querySelector(`[data-semantic-page-id="${CSS.escape(pageId)}"]`);
    const hud = root.querySelector(`[data-semantic-focus-id="${CSS.escape(focusId)}"]`);
    if (!viewport || !camera || !hud) throw new Error(`semantic camera probe target missing: ${pageId}/${focusId}`);
    const media = camera.querySelector('[data-semantic-media]');
    if (!media) throw new Error(`semantic camera media missing: ${pageId}`);
    const matrix = new DOMMatrixReadOnly(getComputedStyle(camera).transform);
    const scale = Math.sqrt(matrix.a * matrix.a + matrix.b * matrix.b);
    const viewportRect = viewport.getBoundingClientRect();
    const hudRect = hud.getBoundingClientRect();
    return {
      page_id: pageId,
      focus_id: focusId,
      phase,
      source_sha256: camera.dataset.sourceSha256,
      camera_group_id: camera.dataset.cameraGroupId,
      media_group_id: media.dataset.cameraGroupId,
      hud_group_id: hud.dataset.cameraGroupId,
      camera: {x: number(matrix.e), y: number(matrix.f), scale: number(scale)},
      observed_hud_rect: {
        x: number(hudRect.left - viewportRect.left),
        y: number(hudRect.top - viewportRect.top),
        width: number(hudRect.width),
        height: number(hudRect.height),
      },
    };
  }
  global.__semanticCameraDriftProbe = {sample};
})(window);
