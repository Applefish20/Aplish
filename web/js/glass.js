/* ================= 玻璃主题：共享高亮层 ================= */
/**
 * 只在 html[data-ui-theme="glass"] 下启用。
 * 高亮块本身固定 100×100，通过 translate + scale 贴合目标按钮，
 * 这样动画只改 transform / opacity，不触发布局。
 */

const CONFIG = {
  stiffness: 300,
  damping: 30,
  mass: 1,
  baseSize: 100,
  stretchMax: 0.14,
  pressMs: 120,
  hideMs: 120,
  selector: '#nav, .tabs, .settings-menu, .mode-tabs',
};

const groups = new WeakMap();
let enabled = false;
let observer = null;
let scheduleTimer = null;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function itemSelectorFor(container) {
  if (container.id === 'nav') return '.nav-item';
  if (container.classList.contains('tabs')) return '.tab';
  if (container.classList.contains('settings-menu')) return 'button';
  if (container.classList.contains('mode-tabs')) return 'button';
  return 'button, .nav-item, .tab';
}

function createSpring(el, reducedMotion) {
  const state = {
    x: 0, y: 0,
    w: 100, h: 100,
    sx: 1, sy: 1,
    vx: 0, vy: 0, vsx: 0, vsy: 0,
    tx: 0, ty: 0, tsx: 1, tsy: 1,
    initialized: false,
    raf: 0,
    last: 0,
    pressedUntil: 0,
    pressTimer: 0,
  };

  const render = (now) => {
    const pressed = now < state.pressedUntil;
    const speed = Math.hypot(state.vx, state.vy);
    const stretch = reducedMotion ? 0 : clamp(speed * 0.00035, 0, CONFIG.stretchMax);
    const press = pressed ? 0.96 : 1;
    const sx = state.sx * (1 + stretch) * press;
    const sy = state.sy * (1 - stretch * 0.25) * press;
    // scale 的基准是左上角；补偿差值，让拉伸/按压围绕目标中心发生，
    // 否则点击时高亮会明显往左上角缩，看起来像跑位。
    const dx = (sx - state.tsx) * state.w / 2;
    const dy = (sy - state.tsy) * state.h / 2;
    el.style.transform = `translate3d(${state.x - dx}px, ${state.y - dy}px, 0) scale(${sx}, ${sy})`;
    el.classList.toggle('pressed', pressed);
  };

  const step = (now) => {
    state.raf = 0;
    const dt = state.last ? Math.min(0.032, (now - state.last) / 1000) : 1 / 60;
    state.last = now;
    const k = CONFIG.stiffness;
    const d = CONFIG.damping;
    const m = CONFIG.mass;
    const spring = (value, velocity, target) => {
      const accel = ((target - value) * k - velocity * d) / m;
      const nextV = velocity + accel * dt;
      return [value + nextV * dt, nextV];
    };
    [state.x, state.vx] = spring(state.x, state.vx, state.tx);
    [state.y, state.vy] = spring(state.y, state.vy, state.ty);
    [state.sx, state.vsx] = spring(state.sx, state.vsx, state.tsx);
    [state.sy, state.vsy] = spring(state.sy, state.vsy, state.tsy);
    render(now);

    const settled = Math.abs(state.tx - state.x) < 0.25
      && Math.abs(state.ty - state.y) < 0.25
      && Math.abs(state.tsx - state.sx) < 0.002
      && Math.abs(state.tsy - state.sy) < 0.002
      && Math.abs(state.vx) < 1.5
      && Math.abs(state.vy) < 1.5
      && Math.abs(state.vsx) < 0.01
      && Math.abs(state.vsy) < 0.01;
    if (settled) {
      state.x = state.tx; state.y = state.ty; state.sx = state.tsx; state.sy = state.tsy;
      state.vx = 0; state.vy = 0; state.vsx = 0; state.vsy = 0;
      render(now);
      return;
    }
    state.raf = requestAnimationFrame(step);
  };

  const requestFrame = () => {
    if (!state.raf) {
      state.last = 0;
      state.raf = requestAnimationFrame(step);
    }
  };

  return {
    state,
    snapTo(target) {
      state.x = state.tx = target.x;
      state.y = state.ty = target.y;
      if (target.w) state.w = target.w;
      if (target.h) state.h = target.h;
      state.sx = state.tsx = target.sx;
      state.sy = state.tsy = target.sy;
      state.vx = state.vy = state.vsx = state.vsy = 0;
      if (state.raf) cancelAnimationFrame(state.raf);
      state.raf = 0;
      render(performance.now());
    },
    moveTo(target) {
      state.tx = target.x;
      state.ty = target.y;
      if (target.w) state.w = target.w;
      if (target.h) state.h = target.h;
      state.tsx = target.sx;
      state.tsy = target.sy;
      requestFrame();
    },
    press() {
      state.pressedUntil = performance.now() + CONFIG.pressMs;
      render(performance.now());
      requestFrame();
      clearTimeout(state.pressTimer);
      state.pressTimer = window.setTimeout(() => {
        render(performance.now());
      }, CONFIG.pressMs + 20);
    },
    cancel() {
      if (state.raf) cancelAnimationFrame(state.raf);
      state.raf = 0;
    },
  };
}

function setupGroup(container) {
  if (groups.has(container)) return;
  const selector = itemSelectorFor(container);
  if (!container.querySelector(selector)) return;

  const computed = getComputedStyle(container);
  if (computed.position === 'static') container.style.position = 'relative';
  container.classList.add('glass-group');

  const hl = document.createElement('div');
  hl.className = 'glass-hl';
  hl.setAttribute('aria-hidden', 'true');
  container.prepend(hl);

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const spring = createSpring(hl, reduced);
  const abort = new AbortController();
  let current = null;
  let hideTimer = 0;

  let settleTimer = 0;

  const targetFor = (button) => {
    const cRect = container.getBoundingClientRect();
    const bRect = button.getBoundingClientRect();
    if (!bRect.width || !bRect.height) return null;
    const style = getComputedStyle(button);
    return {
      x: bRect.left - cRect.left + container.scrollLeft,
      y: bRect.top - cRect.top + container.scrollTop,
      w: bRect.width,
      h: bRect.height,
      radius: style.borderRadius && style.borderRadius !== '0px' ? style.borderRadius : '14px',
      sx: 1,
      sy: 1,
    };
  };

  const applySize = (target) => {
    hl.style.width = `${target.w}px`;
    hl.style.height = `${target.h}px`;
    hl.style.borderRadius = target.radius;
  };

  const activate = (button, snap = false) => {
    if (!button || !container.contains(button)) return;
    const target = targetFor(button);
    if (!target) return;
    if (current && current !== button) current.classList.remove('glass-hovered');
    button.classList.add('glass-hovered');
    current = button;
    clearTimeout(hideTimer);
    clearTimeout(settleTimer);
    applySize(target);
    if (!spring.state.initialized || snap || reduced) {
      spring.state.initialized = true;
      hl.style.opacity = '1';
      spring.snapTo(target);
    } else {
      hl.style.opacity = '1';
      spring.moveTo(target);
    }
    // 按钮 hover 会放大 102%，等过渡结束后再贴合一次，保证完全重合。
    settleTimer = window.setTimeout(() => {
      if (current !== button || !document.contains(button)) return;
      const refined = targetFor(button);
      if (!refined) return;
      applySize(refined);
      spring.state.w = refined.w;
      spring.state.h = refined.h;
      spring.moveTo(refined);
    }, 190);
  };

  const hide = () => {
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      hl.style.opacity = '0';
      current?.classList.remove('glass-hovered');
      current = null;
    }, reduced ? 0 : CONFIG.hideMs);
  };

  const findItem = (target) => (target instanceof Element ? target.closest(selector) : null);

  container.addEventListener('pointerover', (e) => {
    const item = findItem(e.target);
    if (item) activate(item, !spring.state.initialized);
  }, { signal: abort.signal });

  container.addEventListener('pointerdown', (e) => {
    const item = findItem(e.target);
    if (!item) return;
    activate(item, false);
    spring.press();
  }, { signal: abort.signal });

  container.addEventListener('pointerleave', hide, { signal: abort.signal });
  container.addEventListener('focusin', (e) => {
    const item = findItem(e.target);
    if (item) activate(item, false);
  }, { signal: abort.signal });
  container.addEventListener('focusout', (e) => {
    if (!container.contains(e.relatedTarget)) hide();
  }, { signal: abort.signal });

  const reposition = () => {
    if (current && document.contains(current)) activate(current, true);
  };
  container.addEventListener('scroll', reposition, { signal: abort.signal, passive: true });
  window.addEventListener('resize', reposition, { signal: abort.signal });

  groups.set(container, { hl, spring, abort, reposition, restorePosition: computed.position === 'static' });
}

function setupAll() {
  if (!enabled) return;
  for (const container of document.querySelectorAll(CONFIG.selector)) setupGroup(container);
}

function repositionAll() {
  if (!enabled) return;
  for (const container of document.querySelectorAll('.glass-group')) {
    groups.get(container)?.reposition?.();
  }
}

function teardownAll() {
  for (const el of document.querySelectorAll('.glass-hovered')) el.classList.remove('glass-hovered');
  for (const container of document.querySelectorAll('.glass-group')) {
    const data = groups.get(container);
    if (data) {
      data.spring.cancel();
      data.abort.abort();
      data.hl.remove();
      if (data.restorePosition) container.style.position = '';
      groups.delete(container);
    }
    container.classList.remove('glass-group');
  }
}

function syncTheme() {
  const next = document.documentElement.dataset.uiTheme === 'glass';
  if (next === enabled) {
    if (next) setupAll();
    return;
  }
  enabled = next;
  document.body.classList.toggle('glass-ui', next);
  if (next) setupAll();
  else teardownAll();
}

function scheduleSetup() {
  if (!enabled || scheduleTimer) return;
  scheduleTimer = window.setTimeout(() => {
    scheduleTimer = null;
    setupAll();
  }, 60);
}

export function initGlass() {
  document.addEventListener('aplish:appearance', syncTheme);
  document.addEventListener('aplish:layout', () => {
    setupAll();
    setTimeout(repositionAll, 40);
  });
  window.addEventListener('resize', repositionAll, { passive: true });
  new MutationObserver(syncTheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-ui-theme'],
  });
  observer = new MutationObserver(scheduleSetup);
  observer.observe(document.body, { childList: true, subtree: true });
  syncTheme();
}

// app.js 作为模块加载时 DOM 已就绪；再兜底一次，避免启动顺序问题。
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initGlass, { once: true });
} else {
  initGlass();
}
