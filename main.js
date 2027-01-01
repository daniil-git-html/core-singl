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
  const motionButtons = Array.from(document.querySelectorAll("[data-motion-toggle]"));
  let bootActive = false, bootPaused = false;
  let soundPreference = true, soundBlocked = false, soundUnavailable = false, soundPending = false;
  let animationPaused = false;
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
    const on = soundPreference && !soundBlocked && !soundUnavailable && (!sound.paused || bootPaused || soundPending);
    const label = soundUnavailable ? "Музыка недоступна" : soundPending ? "Включение…" : on ? "Музыка: вкл." : "Включить музыку";
    bootAudio.textContent = label;
    musicButton.querySelector("span").textContent = label;
    musicButton.setAttribute("aria-label", on ? "Выключить музыку" : "Включить музыку");
    for (const button of [bootAudio, musicButton]) {
      button.setAttribute("aria-pressed", String(on));
      button.disabled = soundUnavailable;
      button.title = label;
    }
  }
  async function playAudio({manual = false} = {}) {
    if ((bootActive && bootPaused) || !soundPreference || soundUnavailable || (document.hidden && !manual)) {
      updateAudioButtons(); return;
    }
    const token = ++sequence;
    soundPending = true;
    updateAudioButtons();
    try {
      // Use only the existing local audio element. Autoplay remains subject to the browser.
      await sound.play();
      if (token !== sequence) return;
      soundPending = false;
      if ((bootActive && bootPaused) || !soundPreference) {
        sound.pause(); return;
      }
      soundBlocked = false;
    } catch {
      if (token !== sequence) return;
      soundPending = false;
      soundBlocked = true;
      if (manual) announce("Браузер не смог включить музыку. Сайт продолжит работу без неё.");
    }
    updateAudioButtons();
  }
  function silence(reset = false) {
    ++sequence;
    soundPending = false;
    sound.pause();
    if (reset) {
      try { sound.currentTime = 0; } catch {}
    }
  }
  sound.addEventListener("error", () => {
    soundUnavailable = true;
    silence();
    updateAudioButtons();
  });
  sound.addEventListener("playing", () => {
    if ((bootActive && bootPaused) || !soundPreference) silence();
    else soundPending = false;
    updateAudioButtons();
  });
  sound.addEventListener("pause", updateAudioButtons);
  // The intro first acquires a useful video buffer. Do not start a
  // competing audio request until the selected silent film actually plays.
  document.addEventListener("coreboot:prepare", () => {
    bootActive = true;
    bootPaused = true;
    root.classList.add("booting");
    silence();
    updateAudioButtons();
  });
  document.addEventListener("coreboot:start", () => {
    bootActive = true;
    bootPaused = false;
    root.classList.add("booting");
    // Replay restarts the visual sequence and the user's existing soundtrack.
    // No artificial tempo/pitch adjustment and no external fetch.
    silence(true);
    soundBlocked = false;
    if (soundPreference) void playAudio();
    updateAudioButtons();
  });
  document.addEventListener("coreboot:pause", () => {
    bootPaused = true;
    silence();
    updateAudioButtons();
  });
  document.addEventListener("coreboot:resume", () => {
    bootPaused = false;
    if (soundPreference && !soundBlocked) void playAudio();
    updateAudioButtons();
  });
  function finishBoot(event) {
    if(event?.detail?.reason==='quality-change'){
      silence();bootActive=false;bootPaused=false;root.classList.remove("booting");return;
    }
    const wasPaused = bootPaused;
    bootActive = false;
    bootPaused = false;
    root.classList.remove("booting");
    if(event?.detail?.reason==="poster") announce("Не удалось запустить выбранное качество. Можно выбрать «Баланс» или «Быстро» и повторить.");
    // The original track can continue over the site. It is controlled by the
    // music button; skipping or completing the intro is not the mute command.
    if (wasPaused && soundPreference && !soundBlocked) void playAudio();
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
  function toggleSound() {
    if (soundUnavailable) return;
    if (soundPreference && !soundBlocked && (!sound.paused || soundPending || (bootActive && bootPaused))) {
      setPreference(false);
      silence();
      updateAudioButtons();
      return;
    }
    setPreference(true);
    soundBlocked = false;
    void playAudio({manual: true});
    updateAudioButtons();
  }
  bootAudio.addEventListener("click", toggleSound);
  musicButton.addEventListener("click", toggleSound);
  $("replayIntro").addEventListener("click", () => playIntro(true));
  updateAudioButtons();

  function applyMotionPreference() {
    const paused = animationPaused || motion.matches;
    root.classList.toggle("motion-paused", paused);
    for (const button of motionButtons) {
      button.setAttribute("aria-pressed", String(paused));
      button.textContent = motion.matches ? "Анимация отключена" : paused ? "Включить движение" : "Пауза движения";
      button.disabled = motion.matches;
    }
    if (window.CoreCinematic && typeof window.CoreCinematic.setPaused === "function") window.CoreCinematic.setPaused(paused);
    else document.dispatchEvent(new CustomEvent("corecinematic:pause", {detail: {paused}}));
  }
  for (const button of motionButtons) button.addEventListener("click", () => {
    animationPaused = !animationPaused;
    applyMotionPreference();
    announce(animationPaused ? "Движение карточек приостановлено." : "Движение карточек включено.");
  });
  if (typeof motion.addEventListener === "function") motion.addEventListener("change", applyMotionPreference);
  window.addEventListener("load", applyMotionPreference);
  applyMotionPreference();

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

  // Progress uses native scroll; no always-on animation loop.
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
