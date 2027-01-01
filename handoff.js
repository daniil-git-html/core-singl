/* Replay is an intentional return to the opening cover, not to the card that
   happened to be on screen. Scroll while the opaque intro already covers it. */
document.addEventListener('coreboot:start', () => {
  if (window.scrollY !== 0) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
});
