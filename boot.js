/* CORE.SINGL · Constellation. One locally rendered silent flight, one native decoder.
   No simulation, live geolocation, WebGL, remote tiles or seeking per frame. */
(() => {
  'use strict';
  const version = '?v=20270101-constellation';
  const media = {
    landscape: {
      film:'./assets/constellation-landscape.mp4',
      opening:'./assets/constellation-start-landscape.webp',
      cover:'./assets/constellation-landscape.webp'
    },
    portrait: {
      film:'./assets/constellation-portrait.mp4',
      opening:'./assets/constellation-start-portrait.webp',
      cover:'./assets/constellation-portrait.webp'
    }
  };
  const $ = id => document.getElementById(id);
  const clamp = x => Math.min(1, Math.max(0, x));
  const chapters = [
    ['Орбита', 'Глобальный обзор'],
    ['Связь', 'Спутниковая сеть'],
    ['Казахстан', 'Переход к профилю']
  ];
  let active = null;
  const emit = (name, detail, cancelable = false) =>
    document.dispatchEvent(new CustomEvent('coreboot:' + name, {detail, cancelable}));

  function start(options = {}) {
    if (active) active.finish('stop');
    const root = $('core-boot'), motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!root || motion.matches) {
      options.onComplete?.({reason: root ? 'reduced-motion' : 'unavailable'});
      return false;
    }
    const orientation = window.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape';
    const clip = media[orientation], source = clip.film + version, hero = clip.cover + version;
    const previous = document.activeElement;
    const pauseButton = $('core-boot-pause'), skip = $('core-boot-skip');
    const phase = $('core-boot-phase'), detail = $('core-boot-detail');
    const percent = $('core-boot-percent'), bar = $('core-boot-progress');
    const listeners = [];
    function listen(target, name, fn) {
      if (!target?.addEventListener) return;
      target.addEventListener(name, fn);
      listeners.push(() => target.removeEventListener(name, fn));
    }
    let video, requested = false, frame = 0, watchdog = 0, transitionTimer = 0;
    let manualPause = false, wasHeld = false, fallback = false, docking = false;
    let lastPercent = -1, lastChapter = -1, lastDock = -1, lastTime = -1;
    const session = active = {finish};
    const live = () => active === session;
    const held = () => manualPause || document.hidden;
    const time = () => Number.isFinite(video?.currentTime) ? video.currentTime : 0;
    const duration = () => Number.isFinite(video?.duration) && video.duration > 0 ? video.duration : 15;

    function finish(reason) {
      if (!live()) return;
      active = null;
      clearTimeout(watchdog); clearTimeout(transitionTimer);
      cancelAnimationFrame(frame); listeners.splice(0).forEach(off => off());
      const restore = root.contains(document.activeElement);
      root.hidden = true;
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.removeAttribute('poster');
        video.load();
        video.remove();
      }
      root.classList.remove('is-paused');
      root.removeAttribute('data-flight');
      root.style.removeProperty('--core-dock'); root.style.removeProperty('--core-hud'); root.style.removeProperty('--fallback-poster');
      // Tell the rest of the page before moving focus. Its inert/focus state
      // may depend on the intro being closed.
      emit(reason === 'stop' ? 'stop' : 'finish', {reason});
      if (reason !== 'stop') options.onComplete?.({reason});
      if (restore && reason !== 'pagehide') {
        const el = previous?.isConnected && previous !== document.body ? previous : $('main');
        if (el && !el.hasAttribute('tabindex') && el.tagName === 'MAIN') el.setAttribute('tabindex', '-1');
        el?.focus?.({preventScroll:true});
      }
    }
    function paint(final = false) {
      const t = time(), d = duration(), p = final ? 1 : clamp(t / d);
      const pc = Math.floor(p * 100);
      if (pc !== lastPercent) {
        if (percent) percent.textContent = pc + '%';
        if (bar) bar.style.width = pc + '%';
        lastPercent = pc;
      }
      const chapter = p < .35 ? 0 : p < .68 ? 1 : 2;
      if (chapter !== lastChapter) {
        if (phase) phase.textContent = chapters[chapter][0];
        if (detail) detail.textContent = chapters[chapter][1];
        root.dataset.phase = String(chapter); lastChapter = chapter;
      }
      // The last two seconds have a locked camera. Dock the actual media
      // plane only here, not a cross-fade between independently moving images.
      const x = final ? 1 : clamp((t - (d - 2)) / 1.8);
      const w = +(x * x * (3 - 2 * x)).toFixed(4);
      if (w !== lastDock) { root.style.setProperty('--core-dock', w); lastDock = w; }
      // Fade HUD completely before the opaque image begins docking.
      const hud = final ? 0 : 1-clamp((t-(d-2.65))/.65);
      root.style.setProperty('--core-hud', hud.toFixed(3));
    }
    function animateDock() {
      frame = 0;
      if (!live() || docking || fallback || held()) return;
      paint();
      if (time() >= duration() - 2.8 && time() < duration() - .16) frame = requestAnimationFrame(animateDock);
    }
    function armWatchdog() {
      clearTimeout(watchdog);
      if (!held() && !docking && !fallback) watchdog = setTimeout(usePoster, 6500);
    }
    function update() {
      if (!live() || fallback || docking) return;
      paint();
      if (time() !== lastTime) { lastTime = time(); armWatchdog(); }
      if (!frame && !held() && time() >= duration() - 2.8 && time() < duration() - .16)
        frame = requestAnimationFrame(animateDock);
    }
    function naturalEnd() {
      if (!live() || fallback || docking) return;
      clearTimeout(watchdog); cancelAnimationFrame(frame); frame = 0;
      docking = true; root.dataset.flight = 'handoff'; paint(true);
      const complete = () => finish('complete');
      // Install the cap before dispatch: a listener may synchronously finish.
      transitionTimer = setTimeout(complete, 1600);
      if (emit('handoff', {root, video, orientation, posterUrl:hero, duration:duration(), finish:complete}, true))
        complete();
    }
    function usePoster() {
      if (!live() || fallback || docking || held()) return;
      fallback = true; clearTimeout(watchdog); cancelAnimationFrame(frame); frame = 0;
      // No synthetic 15-second load bar if a decoder/network fails. Show
      // an actual, locally cached profile cover, then release the page.
      root.style.setProperty('--fallback-poster', 'url("' + hero + '")');
      root.dataset.flight = 'fallback';
      if (video) { video.pause(); video.removeAttribute('src'); video.load(); video.hidden = true; }
      if (phase) phase.textContent = 'Казахстан';
      if (detail) detail.textContent = 'Открываем профиль';
      transitionTimer = setTimeout(() => finish('poster'), 750);
    }
    function play() {
      if (held() || !live() || docking || fallback) return;
      if (!requested) {
        requested = true;
        video.poster = clip.opening + version;
        video.src = source;
      }
      if (video.error) { usePoster(); return; }
      armWatchdog();
      try {
        const result = video.play();
        result?.catch(err => {
          if (!live() || held() || fallback || docking) return;
          if (err?.name !== 'AbortError') usePoster();
        });
      } catch { usePoster(); }
    }
    function sync() {
      if (!live() || docking) return;
      const pause = held();
      if (pause !== wasHeld) {
        wasHeld = pause;
        emit(pause ? 'pause' : 'resume', {reason: manualPause ? 'manual' : 'visibility'});
      }
      if (pause) {
        video?.pause(); clearTimeout(watchdog); clearTimeout(transitionTimer); cancelAnimationFrame(frame); frame = 0;
      } else if (fallback) transitionTimer = setTimeout(() => finish('poster'), 750);
      else if (navigator.connection?.saveData) usePoster();
      else play();
      root.classList.toggle('is-paused', manualPause);
      if (pauseButton) {
        pauseButton.textContent = manualPause ? 'Продолжить' : 'Пауза';
        pauseButton.setAttribute('aria-pressed', String(manualPause));
      }
    }
    function keys(e) {
      if (e.key === 'Escape') { e.preventDefault(); finish('skip'); return; }
      if (e.key !== 'Tab') return;
      const controls = [...root.querySelectorAll('button:not([disabled]):not([hidden])')];
      if (!controls.length) return;
      const f = document.activeElement, a = controls[0], b = controls[controls.length - 1];
      if (!controls.includes(f) || (f === a && e.shiftKey) || (f === b && !e.shiftKey)) {
        e.preventDefault(); (e.shiftKey ? b : a).focus();
      }
    }
    root.hidden = false;
    root.setAttribute('role','dialog'); root.setAttribute('aria-modal','true');
    phase?.setAttribute('aria-live','polite'); root.dataset.renderer = 'video';
    root.dataset.orientation = orientation; root.dataset.flight = 'loading';
    const canvas = $('core-boot-canvas'); if (canvas) canvas.hidden = true;
    document.querySelectorAll('[data-cinematic-video]').forEach(v => { if (!v.paused) v.pause(); });
    video = document.createElement('video');
    video.className = 'core-boot-video'; video.muted = true; video.defaultMuted = true;
    video.playsInline = true; video.preload = 'none'; video.disablePictureInPicture = true;
    video.setAttribute('playsinline',''); video.setAttribute('muted',''); video.setAttribute('aria-hidden','true');
    root.prepend(video);
    listen(video, 'loadedmetadata', update); listen(video, 'timeupdate', update);
    listen(video, 'playing', () => { if (!fallback && !docking) { root.dataset.flight = 'playing'; armWatchdog(); } });
    listen(video, 'error', usePoster); listen(video, 'ended', naturalEnd);
    listen(skip, 'click', () => finish('skip'));
    listen(pauseButton, 'click', () => { manualPause = !manualPause; sync(); });
    listen(document, 'visibilitychange', sync); listen(document, 'keydown', keys);
    listen(window, 'pagehide', () => finish('pagehide'));
    const motionChange = e => { if (e.matches) finish('reduced-motion'); };
    if (motion.addEventListener) listen(motion, 'change', motionChange);
    else if (motion.addListener) { motion.addListener(motionChange); listeners.push(() => motion.removeListener(motionChange)); }
    paint(); emit('start', {duration:15000, orientation});
    if (live()) { skip?.focus({preventScroll:true}); sync(); }
    return true;
  }
  window.CoreBoot = Object.freeze({start, stop:() => active?.finish('stop')});
})();
