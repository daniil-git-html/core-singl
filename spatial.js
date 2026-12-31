/* CORE.OS / Spatial cards. No dependencies, no scroll interception or idle RAF. */
(() => {
  'use strict';

  const init = () => {
    const cards = [...document.querySelectorAll('[data-spatial]')];
    if (!cards.length || typeof window.matchMedia !== 'function') return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const visible = new Set();
    const seen = new WeakSet();
    const groups = new Map();
    let active = null;
    let frame = 0;
    let point = null;

    const reset = card => {
      if (!card) return;
      card.classList.remove('spatial-active');
      card.style.removeProperty('--spatial-rx');
      card.style.removeProperty('--spatial-ry');
      if (active === card) {
        active = null;
        point = null;
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const flushPointer = () => {
      frame = 0;
      const card = active;
      const p = point;
      if (!card || !p || reduce.matches || !fine.matches || document.hidden ||
          !visible.has(card) || card.matches(':focus-within')) return;
      const r = card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const clamp = n => Math.max(-1, Math.min(1, n));
      const x = clamp((p.x - r.left) / r.width * 2 - 1);
      const y = clamp((p.y - r.top) / r.height * 2 - 1);
      card.style.setProperty('--spatial-rx', (-y * 4.8).toFixed(2) + 'deg');
      card.style.setProperty('--spatial-ry', (x * 5.8).toFixed(2) + 'deg');
    };

    const pointer = (event, card) => {
      if (!fine.matches || reduce.matches || document.hidden ||
          event.pointerType === 'touch' || !visible.has(card) ||
          card.matches(':focus-within')) return;
      if (active !== card) {
        reset(active);
        active = card;
        card.classList.remove('spatial-entering');
        card.classList.add('spatial-active');
      }
      point = { x: event.clientX, y: event.clientY };
      if (!frame) frame = window.requestAnimationFrame(flushPointer);
    };

    for (const card of cards) {
      const group = card.closest('[data-spatial-group]') || card.parentElement;
      const order = groups.get(group) || 0;
      groups.set(group, order + 1);
      card.style.setProperty('--spatial-delay', Math.min(3, order) * 48 + 'ms');
      card.classList.add('spatial-ready');

      card.addEventListener('pointerenter', event => pointer(event, card), { passive: true });
      card.addEventListener('pointermove', event => pointer(event, card), { passive: true });
      card.addEventListener('pointerleave', () => reset(card), { passive: true });
      card.addEventListener('pointercancel', () => reset(card), { passive: true });
      card.addEventListener('focusin', () => {
        reset(card);
        seen.add(card);
        card.classList.remove('spatial-entering');
      });
      card.addEventListener('animationend', event => {
        if (event.target === card && event.animationName === 'spatial-arrival')
          card.classList.remove('spatial-entering');
      });
    }

    // Replay a short reveal after a card fully leaves the viewport. No hidden
    // pre-state: a late observer, tab switch, script error or disabled JS is safe.
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          const card = entry.target;
          if (!entry.isIntersecting) {
            visible.delete(card);
            seen.delete(card);
            card.classList.remove('spatial-entering');
            reset(card);
            continue;
          }
          visible.add(card);
          if (seen.has(card) || reduce.matches || document.hidden ||
              entry.intersectionRatio < .06 || card.matches(':focus-within')) continue;
          seen.add(card);
          const center = (entry.rootBounds?.top || 0) +
            (entry.rootBounds?.height || window.innerHeight) / 2;
          const fromBelow = entry.boundingClientRect.top + entry.boundingClientRect.height / 2 > center;
          card.style.setProperty('--spatial-enter-y', fromBelow ? '23px' : '-16px');
          card.style.setProperty('--spatial-enter-rotate', fromBelow ? '-5deg' : '4deg');
          card.classList.add('spatial-entering');
        }
      }, { threshold: [0, .06] });
      cards.forEach(card => observer.observe(card));
    } else {
      // Old browsers keep layout intact and only support direct pointer feedback.
      cards.forEach(card => visible.add(card));
    }

    const refreshMotion = () => {
      reset(active);
      cards.forEach(card => card.classList.remove('spatial-entering'));
    };
    [reduce, fine].forEach(query => {
      if (query.addEventListener) query.addEventListener('change', refreshMotion);
      else if (query.addListener) query.addListener(refreshMotion);
    });
    document.addEventListener('visibilitychange', refreshMotion);
    window.addEventListener('pagehide', refreshMotion);
  };

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
