/* CORE.SINGL · NIGHT. One chosen local AVC stream; no runtime 3D work.
   Buffer before revealing motion, and bound visible stalls. */
(() => {
  'use strict';
  const version = '?v=20270101-night';
  const clips = {
    landscape: ['./assets/night-landscape.mp4','./assets/night-landscape-lite.mp4','./assets/night-start-landscape.webp','./assets/night-landscape.webp'],
    portrait: ['./assets/night-portrait.mp4','./assets/night-portrait-lite.mp4','./assets/night-start-portrait.webp','./assets/night-portrait.webp']
  };
  const $ = id => document.getElementById(id);
  const clamp = x => Math.min(1, Math.max(0, x));
  const connection = () => navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const liteDevice = () => {
    const net = connection(), mbps = net?.downlink;
    return /(^|-)2g$|^3g$/.test(net?.effectiveType || '') ||
      (Number.isFinite(mbps) && mbps > 0 && mbps < 2.6) ||
      (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2) ||
      (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2);
  };
  const chapters = [['Орбита','Ночная Земля'],['Связь','Спутниковая сеть'],['Казахстан','Переход к профилю']];
  let active = null, preferLiteAfterFailure = false;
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
    const selected = clips[orientation], lite = preferLiteAfterFailure || liteDevice(), source = selected[lite ? 1 : 0] + version;
    const hero = selected[3] + version, previous = document.activeElement;
    const pauseButton = $('core-boot-pause'), skip = $('core-boot-skip');
    const phase = $('core-boot-phase'), detail = $('core-boot-detail');
    const percent = $('core-boot-percent'), bar = $('core-boot-progress');
    const listeners = [];
    function listen(target,name,fn) {
      if (!target?.addEventListener) return;
      target.addEventListener(name,fn);
      listeners.push(() => target.removeEventListener(name,fn));
    }
    let video, requested = false, started = false, playPending = false, predicted = false;
    let frame = 0, watchdog = 0, transitionTimer = 0, requestedAt = null, preparedMs = 0;
    let manualPause = false, audioHeld = false, waiting = false, fallback = false, docking = false;
    let clockSince = -1, elapsedMs = 0, coverRequested = false;
    let lastPercent = -1, lastChapter = -1, lastDock = -1, lastHud = -1, lastTime = -1;
    const session = active = {finish};
    const live = () => active === session;
    const held = () => manualPause || document.hidden;
    const time = () => Number.isFinite(video?.currentTime) ? video.currentTime : 0;
    const duration = () => Number.isFinite(video?.duration) && video.duration > 0 ? video.duration : 15;
    const context = {orientation, lite, posterUrl:hero, duration:15000};
    const now = () => performance.now();
    const preparationBudget = lite ? 9000 : 10500;
    const preparationElapsed = () => preparedMs+(requestedAt===null?0:now()-requestedAt);
    function bufferedUntil(at = 0) {
      const ranges = video?.buffered;
      if (!ranges) return at;
      for (let i=0; i<ranges.length; i++) {
        if (ranges.start(i) <= at+.08 && ranges.end(i)>=at) return ranges.end(i);
      }
      return at;
    }
    function cover() {
      if (!coverRequested) { coverRequested=true; emit('cover',context); }
    }
    function startClock() { if (clockSince < 0) clockSince = now(); }
    function stopClock() {
      if (clockSince >= 0) { elapsedMs += now()-clockSince; clockSince=-1; }
    }
    const lag = () => elapsedMs + (clockSince < 0 ? 0 : now()-clockSince) - 1000*time();
    function releaseVideo() {
      if (!video) return;
      video.pause();
      video.removeAttribute('src'); video.removeAttribute('poster'); video.load();
      video.remove(); video = null;
    }
    function finish(reason) {
      if (!live()) return;
      active=null;
      clearTimeout(watchdog); clearTimeout(transitionTimer); cancelAnimationFrame(frame);
      listeners.splice(0).forEach(off=>off());
      const restore=root.contains(document.activeElement);
      root.hidden=true; releaseVideo(); cover();
      root.classList.remove('is-paused');
      root.removeAttribute('data-flight');delete root.dataset.moving;
      for (const key of ['--core-dock','--core-hud','--fallback-poster']) root.style.removeProperty(key);
      emit(reason==='stop'?'stop':'finish',{reason});
      if (reason!=='stop') options.onComplete?.({reason});
      if (restore && reason!=='pagehide') {
        const el=previous?.isConnected && previous!==document.body ? previous : $('main');
        if (el && !el.hasAttribute('tabindex') && el.tagName==='MAIN') el.setAttribute('tabindex','-1');
        el?.focus?.({preventScroll:true});
      }
    }
    function paint(final=false) {
      if (!video && !final) return;
      const t=time(),d=duration(),p=final?1:clamp(t/d),pc=Math.floor(p*100);
      if (pc!==lastPercent) { if(percent)percent.textContent=pc+'%'; if(bar)bar.style.width=pc+'%'; lastPercent=pc; }
      const chapter=p<.35?0:p<.68?1:2;
      if(chapter!==lastChapter) {
        if(phase)phase.textContent=chapters[chapter][0];
        if(detail)detail.textContent=chapters[chapter][1];
        root.dataset.phase=String(chapter);lastChapter=chapter;
      }
      const x=final?1:clamp((t-(d-2))/1.8),w=+(x*x*(3-2*x)).toFixed(4);
      if(w!==lastDock){root.style.setProperty('--core-dock',w);if(w>0)root.dataset.moving='';lastDock=w;}
      const hud=final?0:+(1-clamp((t-(d-2.65))/.65)).toFixed(3);
      if(hud!==lastHud){root.style.setProperty('--core-hud',String(hud));lastHud=hud;}
    }
    function animateDock() {
      frame=0;
      if(!live()||docking||fallback||held()||waiting)return;
      paint();
      if(time()>=duration()-2.8&&time()<duration()-.16)frame=requestAnimationFrame(animateDock);
    }
    function armWatchdog(ms, fn) {
      clearTimeout(watchdog);
      if(!held()&&!docking&&!fallback)watchdog=setTimeout(fn||usePoster,ms);
    }
    function syncAudio() {
      if(!started)return;
      const pause=held()||waiting;
      if(pause!==audioHeld){audioHeld=pause;emit(pause?'pause':'resume',{reason:held()?'visibility':'buffer'});}
    }
    function usePoster() {
      if(!live()||fallback||docking||held())return;
      fallback=true;clearTimeout(watchdog);cancelAnimationFrame(frame);frame=0;
      // A later, deliberate replay may choose Lite. Never download both now.
      if(requested&&!lite)preferLiteAfterFailure=true;
      // Do not restart with a second stream after spending data on the first.
      root.style.setProperty('--core-dock','0');root.style.setProperty('--core-hud','1');delete root.dataset.moving;
      root.style.setProperty('--fallback-poster','url("'+hero+'")');
      root.dataset.flight='fallback'; cover(); releaseVideo();
      if(phase)phase.textContent='Казахстан';
      if(detail)detail.textContent='Открываем профиль без видео';
      if(percent)percent.textContent='—';
      transitionTimer=setTimeout(()=>finish('poster'),750);
    }
    function requestPlay() {
      if(!live()||held()||fallback||docking||playPending||!video)return;
      playPending=true;
      try {
        const promise=video.play();
        promise?.catch(err=>{
          playPending=false;
          if(live()&&!held()&&!fallback&&!docking&&err?.name!=='AbortError')usePoster();
        });
      } catch { playPending=false;usePoster(); }
      armWatchdog(started?4000:Math.max(500,Math.min(2500,preparationBudget-preparationElapsed())));
    }
    function maybeStart(deadline=false) {
      if(!live()||held()||started||playPending||fallback||!video)return;
      const end=bufferedUntil(),d=duration(),wall=preparationElapsed();
      const rate=end/Math.max(.35,wall/1000);
      const full=end>=d-.18;
      // Native buffer estimates + conservative measured lead, rather than
      // playing immediately after metadata on a slow connection.
      const enough=full||end>=Math.max(5,d*.62)||
        (end>=(lite?2.8:3.4)&&(predicted||rate>=1.45))||
        (deadline&&end>=4.5&&rate>=1.12);
      if(enough&&video.readyState>=2){requestPlay();return;}
      if(deadline)usePoster();
    }
    function loading() {
      if(!requested){
        requested=true;requestedAt=now();
        video.preload='auto';video.poster=selected[2]+version;video.src=source;
      }
      if(video.error){usePoster();return;}
      armWatchdog(Math.max(1,preparationBudget-preparationElapsed()),()=>maybeStart(true)); maybeStart();
    }
    function update() {
      if(!live()||fallback||docking)return;
      if(!started){maybeStart();return;}
      if(!held()&&lag()>4200){usePoster();return;}
      paint();
      if(!coverRequested&&(time()>=duration()-6||bufferedUntil(time())>=duration()-.18))cover();
      if(time()!==lastTime){lastTime=time();armWatchdog(4000);}
      if(!frame&&!held()&&!waiting&&time()>=duration()-2.8&&time()<duration()-.16)
        frame=requestAnimationFrame(animateDock);
    }
    function playing() {
      if(!live()||fallback||docking||!video)return;
      playPending=false;
      if(held()){video.pause();return;}
      waiting=false;startClock();root.dataset.flight='playing';
      if(!started){
        started=true;audioHeld=false;
        emit('start',context);paint();
      } else syncAudio();
      update();armWatchdog(4000);
    }
    function stalled() {
      if(!started||held()||fallback||docking)return;
      if(lag()>=4200){usePoster();return;}
      waiting=true;syncAudio();cancelAnimationFrame(frame);frame=0;
      // Repeated trickle isn't fresh permission for a further 6.5s wait.
      armWatchdog(Math.max(350,Math.min(3600,4200-lag())));
    }
    function naturalEnd() {
      if(!live()||fallback||docking)return;
      clearTimeout(watchdog);cancelAnimationFrame(frame);frame=0;stopClock();
      docking=true;root.dataset.flight='handoff';cover();paint(true);
      const complete=()=>finish('complete');
      transitionTimer=setTimeout(complete,1600);
      if(emit('handoff',{...context,root,video,duration:duration(),finish:complete},true))complete();
    }
    function sync() {
      if(!live()||docking)return;
      if(held()){
        if(!started&&requested&&requestedAt!==null){preparedMs+=now()-requestedAt;requestedAt=null;}
        stopClock();video?.pause();playPending=false;clearTimeout(watchdog);clearTimeout(transitionTimer);
        cancelAnimationFrame(frame);frame=0;
      } else if(fallback)transitionTimer=setTimeout(()=>finish('poster'),750);
      else if(connection()?.saveData)usePoster();
      else if(started){startClock();requestPlay();}
      else{
        if(requested&&requestedAt===null)requestedAt=now();
        loading();
      }
      syncAudio();
      root.classList.toggle('is-paused',manualPause);
      if(pauseButton){pauseButton.textContent=manualPause?'Продолжить':'Пауза';pauseButton.setAttribute('aria-pressed',String(manualPause));}
    }
    function keys(e) {
      if(e.key==='Escape'){e.preventDefault();finish('skip');return;}
      if(e.key!=='Tab')return;
      const controls=[...root.querySelectorAll('button:not([disabled]):not([hidden])')];
      if(!controls.length)return;
      const f=document.activeElement,a=controls[0],b=controls[controls.length-1];
      if(!controls.includes(f)||(f===a&&e.shiftKey)||(f===b&&!e.shiftKey)){e.preventDefault();(e.shiftKey?b:a).focus();}
    }
    root.hidden=false;
    root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');
    phase?.setAttribute('aria-live','polite');root.dataset.renderer='video';
    root.dataset.orientation=orientation;root.dataset.quality=lite?'lite':'standard';root.dataset.flight='loading';
    root.style.setProperty('--core-dock','0');root.style.setProperty('--core-hud','1');
    if(phase)phase.textContent='Подготовка пролёта';
    if(detail)detail.textContent='Буферизация видео';
    if(percent)percent.textContent='…';if(bar)bar.style.width='0';
    document.querySelectorAll('[data-cinematic-video]').forEach(v=>{if(!v.paused)v.pause();});
    video=document.createElement('video');
    video.className='core-boot-video';video.muted=true;video.defaultMuted=true;
    video.playsInline=true;video.preload='none';video.disablePictureInPicture=true;
    video.setAttribute('playsinline','');video.setAttribute('muted','');video.setAttribute('aria-hidden','true');
    root.prepend(video);
    listen(video,'loadedmetadata',()=>maybeStart());listen(video,'loadeddata',()=>maybeStart());
    listen(video,'progress',()=>maybeStart());listen(video,'canplay',()=>maybeStart());
    listen(video,'canplaythrough',()=>{predicted=true;maybeStart();});
    listen(video,'timeupdate',update);listen(video,'playing',playing);
    listen(video,'waiting',stalled);listen(video,'error',usePoster);listen(video,'ended',naturalEnd);
    listen(skip,'click',()=>finish('skip'));
    listen(pauseButton,'click',()=>{manualPause=!manualPause;sync();});
    listen(document,'visibilitychange',sync);listen(document,'keydown',keys);
    listen(window,'pagehide',()=>finish('pagehide'));
    const motionChange=e=>{if(e.matches)finish('reduced-motion');};
    if(motion.addEventListener)listen(motion,'change',motionChange);
    else if(motion.addListener){motion.addListener(motionChange);listeners.push(()=>motion.removeListener(motionChange));}
    emit('prepare',context);
    if(live()){skip?.focus({preventScroll:true});sync();}
    return true;
  }
  window.CoreBoot=Object.freeze({start,stop:()=>active?.finish('stop')});
})();
