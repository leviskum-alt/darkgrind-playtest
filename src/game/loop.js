// Игровой цикл: симуляция на setInterval — он работает и в фоновой вкладке
// (браузер троттлит до ~1 Гц, dt считается по реальному времени, так что
// игра честно идёт, пока вкладка скрыта). requestAnimationFrame в фоне
// замирает и для идл-игры не годится.
import { CONFIG } from './constants.js';
import { tick, events, ensureSpawn, pauseTick } from './combat.js';
import { heroMaxHp, setRuntimeMaxHp } from './systems.js';
import { save } from './state.js';

export function startLoop(s, hooks) {
  ensureSpawn(s);
  const maxHp = () => {
    const v = heroMaxHp(s);
    setRuntimeMaxHp(s, v);
    return v;
  };

  // сохраняем сохранённое HP при перезагрузке (для Рыцаря и защиты от бесплатного хила по F5),
  // но новой жизни или при повреждённом <= 0 выдаём полное здоровье
  const initMax = maxHp();
  s.hero.hp = s.hero.hp > 0 ? Math.min(s.hero.hp, initMax) : initMax;

  let last = performance.now();
  let saveAcc = 0;

  function frame() {
    try {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 2); // переживаем троттлинг и лаги
      last = now;

      if (s.storyPause) {
        // мир замер (дилемма/перекрёсток/веха): таймеры выбора тикают.
        // События, накопленные к моменту паузы (последний удар, убийство, дроп), доставляем сразу —
        // раньше они ждали конца паузы, и удары/звуки пропадали, пока не выберешь путь
        pauseTick(s, dt);
        const curMax = maxHp();
        if (events.some(e => e.t === 'lvl')) s.hero.hp = curMax;
        if (events.length) hooks.onEvents(events.splice(0, events.length));
        hooks.onTick(dt, curMax);
        return;
      }

      if (hooks.isPaused && hooks.isPaused()) {
        // пауза боя при открытых окнах героя (Таланты, Снаряжение, Покровители, Характеристики)
        const curMax = maxHp();
        if (events.length) hooks.onEvents(events.splice(0, events.length));
        hooks.onTick(dt, curMax);
        return;
      }

      const curMax = maxHp();
      tick(s, dt, curMax);

      // лечение на новом уровне (пересчитываем maxHp, т.к. уровень мог вырасти)
      const afterMax = events.some(e => e.t === 'lvl') ? maxHp() : curMax;
      if (events.some(e => e.t === 'lvl')) s.hero.hp = afterMax;
      s.hero.hp = Math.min(s.hero.hp, afterMax);

      if (events.length) hooks.onEvents(events.splice(0, events.length));
      hooks.onTick(dt, afterMax);

      saveAcc += dt;
      if (saveAcc >= CONFIG.AUTOSAVE_SEC) {
        saveAcc = 0;
        const doSave = () => { save(s); hooks.onSave && hooks.onSave(); };
        if (typeof requestIdleCallback === 'function') requestIdleCallback(doSave, { timeout: 2000 });
        else doSave();
      }
    } catch (err) {
      events.splice(0, events.length);
      console.error('DARKGRIND loop error:', err);
      hooks.onError && hooks.onError(err);
    }
  }
  const timer = setInterval(frame, 1000 / CONFIG.TICK_HZ);

  const onUnload = () => { clearInterval(timer); save(s); };
  const onVis = () => { if (document.hidden) save(s); };
  window.addEventListener('beforeunload', onUnload);
  document.addEventListener('visibilitychange', onVis);

  return () => {
    clearInterval(timer);
    window.removeEventListener('beforeunload', onUnload);
    document.removeEventListener('visibilitychange', onVis);
  };
}
