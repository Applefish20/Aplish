/* Aplish Launcher landing page interactions */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- scroll progress + nav + back to top ---------- */
  const nav = $('#nav');
  const bar = $('#scrollBar');
  const toTop = $('#toTop');
  const onScroll = () => {
    const y = window.scrollY || document.documentElement.scrollTop;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    nav.classList.toggle('scrolled', y > 32);
    if (bar) bar.style.width = `${max > 0 ? Math.min(100, (y / max) * 100) : 0}%`;
    toTop.classList.toggle('show', y > 720);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }));

  /* ---------- mobile menu ---------- */
  const navToggle = $('#navToggle');
  const navLinks = $('#navLinks');
  const closeNav = () => {
    document.body.classList.remove('nav-open');
    navToggle.setAttribute('aria-expanded', 'false');
    navToggle.setAttribute('aria-label', '打开导航菜单');
  };
  navToggle.addEventListener('click', () => {
    const open = !document.body.classList.contains('nav-open');
    document.body.classList.toggle('nav-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
  });
  $$('a', navLinks).forEach((a) => a.addEventListener('click', closeNav));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNav(); });
  document.addEventListener('click', (e) => {
    if (!document.body.classList.contains('nav-open')) return;
    if (!nav.contains(e.target)) closeNav();
  });
  window.addEventListener('resize', () => { if (window.innerWidth > 860) closeNav(); });

  /* ---------- reveal on scroll ---------- */
  const reveals = $$('.reveal');
  if (reduce || !('IntersectionObserver' in window)) {
    reveals.forEach((el) => el.classList.add('in'));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -8% 0px' });
    reveals.forEach((el) => io.observe(el));
  }

  /* ---------- bento spotlight ---------- */
  $$('.bento-card').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      if (!finePointer) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      card.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    });
  });

  /* ---------- hero parallax ---------- */
  const stage = $('#stage');
  const stageWrap = $('#stageWrap');
  if (stage && stageWrap && finePointer && !reduce) {
    let tx = 0, ty = 0, raf = 0;
    const apply = () => {
      raf = 0;
      stage.style.transform = `translate3d(${tx * 11}px, ${ty * 8}px, 0) rotateY(${tx * 5 - 10}deg) rotateX(${ty * 4 + 4}deg)`;
    };
    stageWrap.addEventListener('pointermove', (e) => {
      const r = stageWrap.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
      ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
      if (!raf) raf = requestAnimationFrame(apply);
    });
    stageWrap.addEventListener('pointerleave', () => {
      tx = 0; ty = 0;
      if (!raf) raf = requestAnimationFrame(apply);
    });
  }

  /* ---------- active nav link ---------- */
  const sectionIds = ['features', 'gallery', 'xiaoyu', 'updates', 'download'];
  const navMap = new Map();
  $$('.nav-links > a[href^="#"]').forEach((a) => {
    const id = a.getAttribute('href').slice(1);
    if (sectionIds.includes(id)) navMap.set(id, a);
  });
  if ('IntersectionObserver' in window) {
    const navIo = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          navMap.forEach((a) => a.classList.remove('is-active'));
          navMap.get(entry.target.id)?.classList.add('is-active');
        }
      });
    }, { rootMargin: '-38% 0px -55% 0px' });
    sectionIds.forEach((id) => { const el = document.getElementById(id); if (el) navIo.observe(el); });
  }

  /* ---------- gallery ---------- */
  const shell = $('#galleryShell');
  if (shell) {
    const track = $('#galleryTrack');
    const slides = $$('.slide', track);
    const tabs = $('#galleryTabs');
    const titleEl = $('#galleryTitle');
    const descEl = $('#galleryDesc');
    const idxEl = $('#galleryIndex');
    const progressEl = $('#galleryProgress');
    const prevBtn = $('#galleryPrev');
    const nextBtn = $('#galleryNext');
    const DURATION = 5600;
    let current = 0;
    let elapsed = 0;
    let lastTs = 0;
    let hover = false;
    let focusInside = false;
    let pausedUntil = 0;
    let raf = 0;

    const tabButtons = slides.map((slide, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.id = `gallery-tab-${i}`;
      btn.setAttribute('aria-controls', `gallery-panel-${i}`);
      btn.textContent = slide.dataset.title || `界面 ${i + 1}`;
      slide.id = `gallery-panel-${i}`;
      slide.setAttribute('aria-labelledby', btn.id);
      btn.addEventListener('click', () => go(i, true));
      tabs.appendChild(btn);
      return btn;
    });

    function go(index, byUser = false) {
      current = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => {
        slide.classList.toggle('active', i === current);
        slide.setAttribute('aria-hidden', String(i !== current));
      });
      tabButtons.forEach((btn, i) => {
        const active = i === current;
        btn.setAttribute('aria-selected', String(active));
        btn.tabIndex = active ? 0 : -1;
      });
      const slide = slides[current];
      titleEl.textContent = slide.dataset.title || '';
      descEl.textContent = slide.dataset.desc || '';
      idxEl.textContent = String(current + 1).padStart(2, '0');
      elapsed = 0;
      if (progressEl) progressEl.style.width = reduce ? '0%' : '0%';
      if (byUser && !reduce) pausedUntil = performance.now() + 7000;
      // lazy image is ready; no explicit load needed
    }

    function loop(ts) {
      raf = requestAnimationFrame(loop);
      if (!lastTs) lastTs = ts;
      const dt = Math.min(100, ts - lastTs);
      lastTs = ts;
      if (reduce) { if (progressEl) progressEl.style.width = '0%'; return; }
      if (hover || focusInside || ts < pausedUntil) {
        if (progressEl) progressEl.style.width = `${Math.min(100, (elapsed / DURATION) * 100)}%`;
        return;
      }
      elapsed += dt;
      if (progressEl) progressEl.style.width = `${Math.min(100, (elapsed / DURATION) * 100)}%`;
      if (elapsed >= DURATION) {
        go(current + 1);
        elapsed = 0;
      }
    }

    prevBtn.addEventListener('click', () => go(current - 1, true));
    nextBtn.addEventListener('click', () => go(current + 1, true));
    shell.addEventListener('mouseenter', () => { hover = true; });
    shell.addEventListener('mouseleave', () => { hover = false; });
    shell.addEventListener('focusin', () => { focusInside = true; });
    shell.addEventListener('focusout', (e) => { focusInside = shell.contains(e.relatedTarget); });
    tabs.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      let next = current;
      if (e.key === 'ArrowLeft') next = current - 1;
      if (e.key === 'ArrowRight') next = current + 1;
      if (e.key === 'Home') next = 0;
      if (e.key === 'End') next = slides.length - 1;
      go(next, true);
      tabButtons[current]?.focus();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { lastTs = 0; }
    });
    go(0);
    if (!reduce) raf = requestAnimationFrame(loop);
  }
})();
