/* CORE.OS / one-shot docking. Geometry is measured on start/size changes,
   not once per decoded frame. The boot clock alone advances --core-dock. */
(() => {
  'use strict';
  const root = document.documentElement;
  const boot = document.getElementById('core-boot');
  const plate = document.getElementById('orbit-destination');
  const still = document.getElementById('orbit-still');
  if (!boot || !plate || !still) return;

  let active = false, scheduled = 0, observer = null, pinned = null;
  function measure() {
    scheduled = 0;
    if (!active) return;
    const viewport = boot.getBoundingClientRect(), frame = plate.getBoundingClientRect();
    if (!frame.width || !frame.height || !viewport.width || !viewport.height) return;
    for (const [key, px] of [
      ['l',frame.left - viewport.left], ['t',frame.top - viewport.top],
      ['r',viewport.right - frame.right], ['b',viewport.bottom - frame.bottom]
    ]) boot.style.setProperty('--dock-'+key,px.toFixed(3)+'px');
    boot.dataset.dockReady = '';
  }
  function schedule() {
    if (active && !scheduled) scheduled = requestAnimationFrame(measure);
  }
  function begin(event) {
    end();
    active = true;
    // Safari accepts 'auto' on old versions but not necessarily 'instant'.
    // Temporarily turn off document smooth-scroll for replay from a deep card.
    if (window.scrollY || window.scrollX) {
      const old = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      window.scrollTo(0,0);
      root.style.scrollBehavior = old;
    }
    // The chosen master is held for this flight. Pin the cover version too,
    // should the device rotate while the native decoder is playing one film.
    const choice = event.detail?.orientation ||
      (window.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape');
    const src = still.parentElement.querySelector('source');
    if (src) {
      pinned = {src,portrait:choice === 'portrait'};
      src.media = choice === 'portrait' ? 'all' : 'not all';
    }
    root.classList.add('orbit-in-flight');
    measure();
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(schedule);
      observer.observe(plate); observer.observe(boot);
    }
    window.addEventListener('resize',schedule,{passive:true});
    window.visualViewport?.addEventListener('resize',schedule,{passive:true});
  }
  function end() {
    if (!active) return;
    active = false;
    root.classList.remove('orbit-in-flight');
    delete boot.dataset.dockReady;
    observer?.disconnect(); observer = null;
    window.removeEventListener('resize',schedule);
    window.visualViewport?.removeEventListener('resize',schedule);
    if (scheduled) cancelAnimationFrame(scheduled);
    scheduled = 0;
    // If rotation took place, keep the exact final poster on the cover for
    // this visit. A later replay chooses the current orientation afresh.
    if (pinned) {
      if (window.matchMedia('(orientation: portrait)').matches === pinned.portrait) {
        pinned.src.media = '(orientation: portrait)';
      }
      pinned = null;
    }
  }
  document.addEventListener('coreboot:start',begin);
  document.addEventListener('coreboot:finish',end);
  document.addEventListener('coreboot:stop',end);
  document.addEventListener('coreboot:handoff',event => {
    if (!active || !event.cancelable || typeof event.detail?.finish !== 'function') return;
    // Movie time already moved the ONLY visible shot into place. No second
    // overlay/crossfade/post-roll. One composite tick for the settled frame.
    event.preventDefault();
    boot.style.setProperty('--core-dock','1');
    requestAnimationFrame(() => { if (active) event.detail.finish(); });
  });
})();
