/* CORE.OS / Cinematic scene controller. Progressive, local, and event-driven. */
(() => {
  'use strict';

  const init = () => {
    const cards = Array.from(document.querySelectorAll('[data-cinematic]'));
    const stages = Array.from(document.querySelectorAll('[data-cinematic-media]'));
    if (!cards.length && !stages.length) return;

    const mediaQuery = query => window.matchMedia ? window.matchMedia(query) : { matches: false };
    const reduced = mediaQuery('(prefers-reduced-motion: reduce)');
    const fine = mediaQuery('(hover: hover) and (pointer: fine)');
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const boot = document.getElementById('core-boot');
    const root = document.documentElement;
    const watching = new Set();
    const revealed = new WeakSet();
    const states = new Map();
    const observers = [];
    let active = null;
    let pointer = null;
    let frame = 0;
    let suspended = false;
    // main.js may initialize its accessible pause toggle before this module.
    let manualPaused = Boolean(root && root.classList.contains('motion-paused'));

    const clamp = (number, min, max) => Math.max(min, Math.min(max, number));
    const visiblePage = () => !suspended && !document.hidden && (!boot || boot.hidden);
    // Card imagery is intentionally absent from the cold NFC payload.
    // Native lazy loading is enabled only after the intro and on visible tabs.
    let stillsReady = false;
    const hydrateStills = () => {
      if(stillsReady || !visiblePage()) return;
      stillsReady = true;
      for(const stage of stages) {
        const image = stage.querySelector('img.media-still[data-src]');
        if(image) image.src = image.getAttribute('data-src');
      }
    };
    const canAnimate = () => visiblePage() && !reduced.matches && !manualPaused;
    const canPlay = () => canAnimate() && !(connection &&
      (connection.saveData || /(^|-)2g$/.test(connection.effectiveType || '')));

    // A card isn't ever assigned an invisible pre-state. The class merely animates
    // an already usable DOM into its resting composition, once per page visit.
    const reveal = card => {
      if (revealed.has(card) || !canAnimate() || card.matches(':focus-within')) return;
      revealed.add(card);
      const children = Array.from(card.querySelectorAll('[data-cinematic-reveal]'))
        .filter(child => child.closest('[data-cinematic]') === card);
      children.forEach((child, index) => {
        child.style.setProperty('--cine-delay', `${Math.min(index, 4) * 45}ms`);
        child.classList.add('cine-arrive');
      });
    };

    const resetStage = state => {
      state.stage.style.removeProperty('--cine-y');
      state.stage.style.removeProperty('--cine-x');
      state.stage.style.removeProperty('--cine-lean');
      if (pointer && pointer.state === state) pointer = null;
    };

    const pause = state => {
      if (!state || !state.video) return;
      state.ticket++;
      state.video.pause();
      state.stage.classList.remove('cine-playing');
    };

    const stop = () => {
      const previous = active;
      active = null;
      if (previous) pause(previous);
    };

    const prepare = state => {
      if (state.prepared) return;
      state.prepared = true;
      const video = state.video;
      const poster = video.getAttribute('data-poster');
      if (poster) video.setAttribute('poster', poster);
      const src = video.getAttribute('data-src');
      let loaded = false;
      if (src) { video.setAttribute('src', src); loaded = true; }
      video.querySelectorAll('source[data-src]').forEach(source => {
        source.setAttribute('src', source.getAttribute('data-src'));
        loaded = true;
      });
      if (loaded && typeof video.load === 'function') video.load();
    };

    const start = state => {
      if (state === active) return;
      stop();
      if (!state || !state.video || state.blocked || !canPlay()) return;
      active = state; // Single decoder/playback budget. Pause previous before starting.
      prepare(state);
      const video = state.video;
      const ticket = ++state.ticket;
      const confirm = () => {
        if (ticket !== state.ticket || active !== state || !canPlay()) {
          if (active !== state || !canPlay()) pause(state);
          return;
        }
        state.stage.classList.add('cine-playing');
      };
      const fail = () => {
        if (ticket !== state.ticket) return;
        state.blocked = true;
        if (active === state) stop();
        schedule();
      };
      try {
        const result = video.play();
        if (result && typeof result.then === 'function') result.then(confirm, fail);
        else confirm();
      } catch (_) { fail(); }
    };

    const rectMetrics = rect => {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      const visibleWidth = Math.max(0, Math.min(rect.right, w) - Math.max(rect.left, 0));
      const visibleHeight = Math.max(0, Math.min(rect.bottom, h) - Math.max(rect.top, 0));
      if (!rect.width || !rect.height || !visibleWidth || !visibleHeight) return null;
      const center = rect.top + rect.height / 2;
      const progress = clamp((center - h / 2) / ((h + rect.height) / 2), -1, 1);
      const ratio = (visibleWidth / Math.min(rect.width, w)) * (visibleHeight / Math.min(rect.height, h));
      return { progress, ratio, score: ratio * (1.1 - Math.abs(progress)) };
    };

    // Gather all geometry first, then update only on event-driven frames. The
    // parallax belongs to the nested image plane, never a whole text/card box.
    const render = () => {
      frame = 0;
      if (!canAnimate()) {
        stop();
        stages.forEach(stage => resetStage(states.get(stage)));
        return;
      }
      let next = null;
      let best = 0;
      const updates = [];
      const playback = canPlay();
      watching.forEach(stage => {
        const state = states.get(stage);
        const rect = stage.getBoundingClientRect();
        const data = rectMetrics(rect);
        if (!data) return;
        const mouse = fine.matches && pointer && pointer.state === state && !stage.matches(':focus-within');
        const px = mouse ? clamp((pointer.x - rect.left) / rect.width * 2 - 1, -1, 1) : 0;
        const py = mouse ? clamp((pointer.y - rect.top) / rect.height * 2 - 1, -1, 1) : 0;
        const intensity = fine.matches ? 1 : 0.65;
        updates.push({
          stage,
          x: px * 1.5 * state.depth,
          y: (data.progress * 2.65 * intensity + py * 0.9) * state.depth,
          lean: px * 0.35 * state.depth
        });
        // Current scene receives small hysteresis, so two adjacent cards do not
        // fight during a slow scroll. At least 22% of the viewable stage must show.
        const score = data.score + (state === active ? 0.045 : 0);
        if (playback && state.video && !state.blocked && data.ratio >= 0.22 && score > best) {
          best = score;
          next = state;
        }
      });
      updates.forEach(({ stage, x, y, lean }) => {
        stage.style.setProperty('--cine-x', `${x.toFixed(2)}%`);
        stage.style.setProperty('--cine-y', `${y.toFixed(2)}%`);
        stage.style.setProperty('--cine-lean', `${lean.toFixed(2)}deg`);
      });
      if (next) start(next);
      else stop();

      // No observer implementation? Still give the first reveal on each normal
      // scroll/resize, without timer polling or pre-hidden content.
      if (!('IntersectionObserver' in window)) cards.forEach(card => {
        if (rectMetrics(card.getBoundingClientRect())) reveal(card);
      });
    };

    function schedule() {
      if (!frame && canAnimate()) frame = window.requestAnimationFrame(render);
    }

    for (const stage of stages) {
      const video = stage.querySelector('video[data-cinematic-video]');
      const rawDepth = stage.getAttribute('data-cinematic-depth');
      const depth = rawDepth !== null && Number.isFinite(Number(rawDepth)) ? clamp(Number(rawDepth), 0, 1.0) : 1;
      const state = { stage, video, depth, prepared: false, blocked: false, ticket: 0 };
      states.set(stage, state);
      if (video) {
        video.muted = true;
        video.defaultMuted = true;
        video.autoplay = false;
        video.playsInline = true;
        video.preload = 'none';
        video.removeAttribute('autoplay');
        video.addEventListener('error', () => {
          state.blocked = true;
          if (active === state) stop();
          schedule();
        });
      }
      stage.addEventListener('pointermove', event => {
        if (!fine.matches || !canAnimate() || event.pointerType === 'touch' ||
            !watching.has(stage) || stage.matches(':focus-within')) return;
        pointer = { state, x: event.clientX, y: event.clientY };
        schedule();
      }, { passive: true });
      const clearPointer = () => {
        if (pointer && pointer.state === state) pointer = null;
        schedule();
      };
      stage.addEventListener('pointerleave', clearPointer, { passive: true });
      stage.addEventListener('pointercancel', clearPointer, { passive: true });
      stage.addEventListener('focusin', clearPointer);
    }

    if ('IntersectionObserver' in window) {
      const stageObserver = new window.IntersectionObserver(entries => {
        entries.forEach(entry => {
          const stage = entry.target;
          if (entry.isIntersecting) watching.add(stage);
          else {
            watching.delete(stage);
            const state = states.get(stage);
            if (active === state) stop();
            resetStage(state);
          }
        });
        schedule();
      }, { rootMargin: '0px', threshold: [0, 0.22] });
      stages.forEach(stage => stageObserver.observe(stage));
      observers.push(stageObserver);
      const cardObserver = new window.IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.06) reveal(entry.target);
        });
      }, { threshold: [0, 0.06] });
      cards.forEach(card => cardObserver.observe(card));
      observers.push(cardObserver);
    } else stages.forEach(stage => watching.add(stage));

    const refresh = () => {
      hydrateStills();
      if (!canAnimate()) {
        stop();
        pointer = null;
        states.forEach(resetStage);
        cards.forEach(card => card.querySelectorAll('[data-cinematic-reveal]').forEach(child => {
          child.classList.remove('cine-arrive');
        }));
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
        return;
      }
      if (!canPlay()) stop();
      cards.forEach(card => {
        if (rectMetrics(card.getBoundingClientRect())) reveal(card);
      });
      schedule();
    };

    const setPaused = paused => {
      manualPaused = Boolean(paused);
      if (root) root.classList.toggle('motion-paused', manualPaused);
      refresh();
    };
    window.CoreCinematic = { setPaused };
    // Replay can start while a card is still downloading or decoding.
    // Release attached card media synchronously before boot chooses its clip.
    document.addEventListener('coreboot:prepare', () => {
      stop();
      states.forEach(state => {
        if (!state.video || !state.prepared) return;
        const video = state.video;
        video.pause();
        video.removeAttribute('src');
        video.removeAttribute('poster');
        video.querySelectorAll('source[data-src]').forEach(source => source.removeAttribute('src'));
        if (typeof video.load === 'function') video.load();
        state.prepared = false;
      });
    });
    document.addEventListener('corecinematic:pause', event => {
      if (event.detail && typeof event.detail.paused === 'boolean') setPaused(event.detail.paused);
    });

    const listenChange = query => {
      if (typeof query.addEventListener === 'function') query.addEventListener('change', refresh);
      else if (typeof query.addListener === 'function') query.addListener(refresh);
    };
    [reduced, fine].forEach(listenChange);
    if (connection && connection.addEventListener) connection.addEventListener('change', refresh);
    if (boot && window.MutationObserver) new window.MutationObserver(refresh).observe(boot, {
      attributes: true, attributeFilter: ['hidden']
    });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pagehide', () => { suspended = true; refresh(); });
    window.addEventListener('pageshow', () => { suspended = false; refresh(); });
    refresh();
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
