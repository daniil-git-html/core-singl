(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const intro = $("intro");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const small = window.matchMedia("(max-width: 760px)");
  const consoleDialog = $("consoleDialog");
  let timer = null;
  let lastFocused = null;
  let announceTimer = null;

  function announce(text) {
    const status = $("announcement");
    status.textContent = text;
    status.classList.add("is-visible");
    if (announceTimer !== null) window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => status.classList.remove("is-visible"), 3500);
  }

  function hideIntro(restoreFocus = false) {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    if (intro.hidden) return;
    intro.classList.remove("is-playing");
    intro.hidden = true;
    if (restoreFocus && lastFocused instanceof HTMLElement) lastFocused.focus({preventScroll: true});
    lastFocused = null;
  }

  function playIntro(initiatedByUser = false) {
    hideIntro();
    if (motion.matches) {
      if (initiatedByUser) announce("Вступление отключено настройкой уменьшения движения.");
      return;
    }
    lastFocused = initiatedByUser ? document.activeElement : null;
    intro.hidden = false;
    // Restart CSS timelines; the actual page remains rendered and usable.
    void intro.offsetWidth;
    intro.classList.add("is-playing");
    timer = window.setTimeout(() => hideIntro(initiatedByUser), small.matches ? 3300 : 5100);
  }

  $("skipIntro").addEventListener("click", () => hideIntro(true));
  $("replayIntro").addEventListener("click", () => playIntro(true));
  if (typeof motion.addEventListener === "function") {
    motion.addEventListener("change", () => { if (motion.matches) hideIntro(); });
  }
  document.addEventListener("pointerdown", (event) => {
    if (!intro.hidden && !intro.contains(event.target)) hideIntro();
  }, {passive: true});
  document.addEventListener("keydown", (event) => {
    if (!intro.hidden && (event.key === "Escape" || event.key === "Tab" || event.key === " ")) hideIntro(event.key === "Escape");
    if (event.key === "?" && !event.altKey && !event.ctrlKey && !event.metaKey && !consoleDialog.open) {
      if (event.target instanceof HTMLElement && (event.target.matches("input,textarea,select") || event.target.isContentEditable)) return;
      event.preventDefault(); hideIntro(); openConsole();
    }
  });
  // No forced fullscreen, authentication, or NFC claims. The tag is a normal URL.
  function setBoard(enabled) {
    root.classList.toggle("board-mode", enabled);
    $("boardMode").setAttribute("aria-pressed", String(enabled));
    $("boardMode").querySelector("span").textContent = enabled ? "Выход" : "На доску";
    $("boardDock").hidden = !enabled;
    announce(enabled ? "Режим электронной доски включён." : "Режим электронной доски выключен.");
    if (!enabled && document.fullscreenElement && typeof document.exitFullscreen === "function") {
      document.exitFullscreen().catch(() => {});
    }
  }
  $("boardMode").addEventListener("click", () => {
    hideIntro();
    setBoard($("boardDock").hidden);
  });
  $("closeBoard").addEventListener("click", () => {
    setBoard(false);
    $("boardMode").focus({preventScroll: true});
  });

  const fullscreenButton = $("fullscreenButton");
  if (typeof root.requestFullscreen !== "function" || document.fullscreenEnabled === false) {
    fullscreenButton.hidden = true;
  } else {
    fullscreenButton.addEventListener("click", async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await root.requestFullscreen();
      } catch {
        announce("Полноэкранный режим недоступен в этом браузере.");
        fullscreenButton.hidden = true;
      }
    });
    document.addEventListener("fullscreenchange", () => {
      fullscreenButton.firstChild.textContent = document.fullscreenElement ? "Выйти из полноэкранного " : "На весь экран ";
      fullscreenButton.setAttribute("aria-label", document.fullscreenElement ? "Выйти из полноэкранного режима" : "На весь экран");
    });
  }

  function openConsole() {
    if (!consoleDialog.open && typeof consoleDialog.showModal === "function") consoleDialog.showModal();
  }
  if (typeof consoleDialog.showModal === "function") {
    $("openConsole").addEventListener("click", openConsole);
    $("closeConsole").addEventListener("click", () => consoleDialog.close());
    consoleDialog.addEventListener("click", (event) => {
      if (event.target !== consoleDialog) return;
      const bounds = consoleDialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) consoleDialog.close();
    });
    consoleDialog.querySelectorAll("[data-console]").forEach((button) => {
      button.addEventListener("click", () => {
        const section = button.dataset.console;
        consoleDialog.close();
        if (section === "replay") playIntro(true);
        else if ($(section)) location.hash = section;
      });
    });
  } else {
    $("openConsole").parentElement.hidden = true;
  }

  // Mark the section nearest the viewport top without adding a dependency.
  const sections = ["top", "field", "work", "drive", "network"].map($);
  const links = Array.from(document.querySelectorAll(".header-nav a, [data-board-nav]"));
  let scrollPending = false;
  const markSection = () => {
    scrollPending = false;
    let current = sections[0];
    const boundary = Math.min(window.innerHeight * .38, 240);
    for (const section of sections) if (section.getBoundingClientRect().top <= boundary) current = section;
    for (const link of links) {
      if (link.hash === "#" + current.id) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  };
  const requestMark = () => {
    if (!scrollPending) { scrollPending = true; window.requestAnimationFrame(markSection); }
  };
  window.addEventListener("scroll", requestMark, {passive: true});
  window.addEventListener("resize", requestMark, {passive: true});
  markSection();
  document.querySelectorAll(".js-action").forEach((item) => {
    if (item.contains($("openConsole")) && typeof consoleDialog.showModal !== "function") return;
    item.hidden = false;
  });

  // Hash links can be deliberately shared; direct navigation must not interrupt them.
  if (!location.hash || location.hash === "#top") playIntro();
})();
