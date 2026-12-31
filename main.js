(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const boot = $("core-boot");
  const sound = $("bootSound");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const consoleDialog = $("consoleDialog");
  const musicButton = $("musicControl");
  const bootAudio = $("bootAudio");
  let bootActive = false, bootPaused = false, bootDuration = 12000;
  let soundPreference = true, soundBlocked = false, soundUnavailable = false;
  let sequence = 0, announceTimer = null;
  try { soundPreference = localStorage.getItem("core-os-sound") !== "off"; } catch {}
  sound.volume = .78;

  function announce(text) {
    const status = $("announcement");
    status.textContent = text;
    status.classList.add("is-visible");
    if (announceTimer !== null) window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => status.classList.remove("is-visible"), 3500);
  }
  function setPreference(enabled) {
    soundPreference = enabled;
    try { localStorage.setItem("core-os-sound", enabled ? "on" : "off"); } catch {}
  }
  function updateAudioButtons() {
    const on = soundPreference && !soundBlocked && !soundUnavailable;
    const label = soundUnavailable ? "Звук недоступен" : on ? "Звук: вкл." : "Включить звук";
    bootAudio.textContent = label;
    musicButton.querySelector("span").textContent = label;
    musicButton.setAttribute("aria-label", on ? "Выключить звук загрузки" : "Включить звук и повторить загрузку");
    for (const button of [bootAudio, musicButton]) {
      button.setAttribute("aria-pressed", String(on));
      button.disabled = soundUnavailable;
      button.title = soundUnavailable ? "Аудиофайл не может быть воспроизведён" : on ? "Выключить звук" : "Включить звук";
    }
  }
  function bootFraction() {
    const percent = Number.parseInt($("core-boot-percent").textContent, 10);
    return Number.isFinite(percent) ? Math.max(0, Math.min(1, percent / 100)) : 0;
  }
  function syncAudio() {
    const duration = Number.isFinite(sound.duration) && sound.duration > 0 ? sound.duration : 12.5;
    try {
      sound.playbackRate = Math.max(.8, Math.min(1.4, duration / (bootDuration / 1000)));
      const position = Math.min(duration - .04, Math.max(0, duration * bootFraction()));
      if (Math.abs(sound.currentTime - position) > .28) sound.currentTime = position;
    } catch {
      // Media may not have metadata yet; retry on loadedmetadata.
    }
  }
  async function playAudio({manual = false} = {}) {
    if (!bootActive || bootPaused || !soundPreference || soundUnavailable || motion.matches || document.hidden) {
      updateAudioButtons(); return;
    }
    const token = ++sequence;
    syncAudio();
    try {
      await sound.play();
      if (token !== sequence) return;
      if (!bootActive || bootPaused || !soundPreference) {
        sound.pause(); return;
      }
      soundBlocked = false;
    } catch {
      if (token !== sequence) return;
      soundBlocked = true;
      if (manual) announce("Браузер не смог включить звук. Вступление продолжится без музыки.");
    }
    updateAudioButtons();
  }
  function silence(reset = false) {
    ++sequence;
    sound.pause();
    if (reset) {
      try { sound.currentTime = 0; } catch {}
    }
  }
  sound.addEventListener("loadedmetadata", () => {
    if (bootActive && soundPreference) syncAudio();
  });
  sound.addEventListener("error", () => {
    soundUnavailable = true;
    silence();
    updateAudioButtons();
  });
  sound.addEventListener("playing", () => {
    if (!bootActive || bootPaused || !soundPreference) silence();
  });
  document.addEventListener("coreboot:start", event => {
    bootActive = true;
    bootPaused = false;
    bootDuration = Number(event.detail?.duration) || 12000;
    root.classList.add("booting");
    silence(true);
    soundBlocked = false;
    updateAudioButtons();
    // Ordinary browser play() attempt: the browser may block it until the user taps.
    if (soundPreference) void playAudio();
  });
  document.addEventListener("coreboot:pause", () => {
    bootPaused = true; silence(); updateAudioButtons();
  });
  document.addEventListener("coreboot:resume", () => {
    bootPaused = false;
    if (soundPreference && !soundBlocked) void playAudio();
  });
  function finishBoot() {
    bootActive = false;
    bootPaused = false;
    root.classList.remove("booting");
    silence(true);
    updateAudioButtons();
  }
  document.addEventListener("coreboot:finish", finishBoot);
  document.addEventListener("coreboot:stop", finishBoot);

  function playIntro(manual = false) {
    if (motion.matches) {
      if (manual) announce("Вступление отключено настройкой уменьшения движения.");
      return;
    }
    if (!window.CoreBoot || typeof window.CoreBoot.start !== "function") {
      if (manual) announce("Анимация недоступна. Основной интерфейс работает.");
      return;
    }
    try {
      window.CoreBoot.start({onComplete: finishBoot});
    } catch {
      try { window.CoreBoot.stop?.(); } catch {}
      boot.hidden = true;
      finishBoot();
      if (manual) announce("Анимация недоступна. Основной интерфейс работает.");
    }
  }
  function toggleSound(replayIfNeeded) {
    if (soundUnavailable) return;
    if (soundPreference && !soundBlocked) {
      setPreference(false); silence(); updateAudioButtons();
      return;
    }
    setPreference(true);
    soundBlocked = false;
    if (bootActive) void playAudio({manual: true});
    else if (replayIfNeeded) playIntro(true);
    updateAudioButtons();
  }
  bootAudio.addEventListener("click", () => toggleSound(false));
  musicButton.addEventListener("click", () => toggleSound(true));
  $("replayIntro").addEventListener("click", () => playIntro(true));
  updateAudioButtons();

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
  $("boardMode").addEventListener("click", () => setBoard($("boardDock").hidden));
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
    if (!consoleDialog.open && !bootActive && typeof consoleDialog.showModal === "function") consoleDialog.showModal();
  }
  if (typeof consoleDialog.showModal === "function") {
    $("openConsole").addEventListener("click", openConsole);
    $("closeConsole").addEventListener("click", () => consoleDialog.close());
    consoleDialog.addEventListener("click", event => {
      if (event.target !== consoleDialog) return;
      const bounds = consoleDialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) consoleDialog.close();
    });
    consoleDialog.querySelectorAll("[data-console]").forEach(button => button.addEventListener("click", () => {
      const section = button.dataset.console;
      consoleDialog.close();
      if (section === "replay") playIntro(true);
      else if ($(section)) location.hash = section;
    }));
  }
  document.addEventListener("keydown", event => {
    if (event.key === "?" && !event.altKey && !event.ctrlKey && !event.metaKey && !bootActive && !consoleDialog.open) {
      if (event.target instanceof HTMLElement && (event.target.matches("input,textarea,select") || event.target.isContentEditable)) return;
      event.preventDefault(); openConsole();
    }
  });

  // Scroll progress is synchronized with native scrolling; no animation loop when still.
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
    const max = Math.max(1, root.scrollHeight - window.innerHeight);
    const scroll = Math.max(0, Math.min(1, (window.scrollY || root.scrollTop || 0) / max));
    root.style.setProperty("--scroll-progress", String(scroll));
  };
  const requestMark = () => {
    if (!scrollPending) { scrollPending = true; window.requestAnimationFrame(markSection); }
  };
  window.addEventListener("scroll", requestMark, {passive: true});
  window.addEventListener("resize", requestMark, {passive: true});
  markSection();
  document.querySelectorAll(".js-action").forEach(item => {
    if (item.contains($("openConsole")) && typeof consoleDialog.showModal !== "function") return;
    item.hidden = false;
  });
  if (!location.hash || location.hash === "#top") playIntro();
})();
