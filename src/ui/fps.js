// Счётчик FPS в правом верхнем углу арены: обновляется 2 раза в секунду,
// останавливается в скрытой вкладке и не перехватывает клики.
export function initFps() {
  const host = document.getElementById('battle') || document.body;
  if (!host || document.getElementById('fps-counter')) return;

  const el = document.createElement('div');
  el.id = 'fps-counter';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<span class="fps-val">--</span><span class="fps-lbl">FPS</span>';
  host.appendChild(el);

  const valEl = el.querySelector('.fps-val');
  let frames = 0;
  let sampleStart = 0;
  let lastShown = -1;
  let lastTier = '';
  let rafId = 0;

  function tick(now) {
    rafId = 0;
    if (document.hidden) return;
    if (!sampleStart) sampleStart = now;
    frames++;
    const elapsed = now - sampleStart;
    if (elapsed >= 500) {
      const fps = Math.round((frames * 1000) / elapsed);
      frames = 0;
      sampleStart = now;
      if (fps !== lastShown) {
        lastShown = fps;
        valEl.textContent = String(fps);
      }
      const tier = fps >= 50 ? 'good' : fps >= 30 ? 'mid' : 'low';
      if (tier !== lastTier) {
        lastTier = tier;
        el.dataset.tier = tier;
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (rafId || document.hidden) return;
    frames = 0;
    sampleStart = 0;
    rafId = requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else {
      start();
    }
  });

  start();
}
