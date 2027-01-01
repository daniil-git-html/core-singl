/* CORE.SINGL / FAST. Download exactly one validated full AVC response first;
   native playback sees a local Blob, never a fragile network Range request. */
(() => {
  'use strict';
  const version='?v=20270101-fast';
  const media={
    portrait:{standard:['night-portrait.mp4',2361250],lite:['night-portrait-lite.mp4',1085905],fast:['night-portrait-fast.mp4',704658]},
    landscape:{standard:['night-landscape.mp4',4209113],lite:['night-landscape-lite.mp4',1110890],fast:['night-landscape-fast.mp4',711064]}
  };
  const asset=name=>'./assets/'+name+version, $=id=>document.getElementById(id);
  const clamp=x=>Math.min(1,Math.max(0,x));
  const connection=()=>navigator.connection||navigator.mozConnection||navigator.webkitConnection;
  const chapters=[['Орбита','Ночная Земля'],['Связь','Спутниковая сеть'],['Казахстан','Переход к профилю']];
  let active=null, preferFast=false, warm=null;
  const emit=(name,detail,cancelable=false)=>document.dispatchEvent(new CustomEvent('coreboot:'+name,{detail,cancelable}));
  async function select(orientation) {
    // CacheStorage metadata should be quick, but a suspended WebView storage
    // backend must not hold the startup forever.
    let timer=0,prepared=false;
    try{
      prepared=await Promise.race([Promise.resolve(window.CoreShowCache?.prepared?.(orientation)).catch(()=>false),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2200);})]);
    }finally{clearTimeout(timer);}
    if(prepared)return 'standard';
    if(warm?.orientation===orientation)return warm.quality;
    if(connection()?.saveData)return null;
    const net=connection(), speed=Number(net?.downlink);
    const weak=(navigator.deviceMemory>0&&navigator.deviceMemory<=2)||(navigator.hardwareConcurrency>0&&navigator.hardwareConcurrency<=2);
    if(preferFast||weak||!Number.isFinite(speed)||speed<1.5||/(^|-)2g$|^3g$/.test(net?.effectiveType||''))return 'fast';
    const localLink=net?.type==='wifi'||net?.type==='ethernet';
    if(localLink&&speed>=8)return 'standard';
    if(orientation==='portrait')return localLink&&speed>=1.5?'lite':'fast';
    return speed>=2.5?'lite':'fast';
  }
  function start(options={}) {
    if(active)active.finish('stop');
    const root=$('core-boot'),motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    if(!root||motion.matches||window.CoreShowCache?.busy){
      options.onComplete?.({reason:!root?'unavailable':motion.matches?'reduced-motion':'preparing-show'});return false;
    }
    const orientation=window.matchMedia('(orientation: portrait)').matches?'portrait':'landscape';
    const hero=asset('night-'+orientation+'.webp'),previous=document.activeElement;
    const pauseButton=$('core-boot-pause'),skip=$('core-boot-skip'),phase=$('core-boot-phase'),detail=$('core-boot-detail');
    const percent=$('core-boot-percent'),bar=$('core-boot-progress'),listeners=[];
    function listen(target,name,fn){if(!target?.addEventListener)return;target.addEventListener(name,fn);listeners.push(()=>target.removeEventListener(name,fn));}
    let video,controller,objectURL='',quality='fast',requested=false,downloaded=false,failed=false,started=false;
    let playPending=false,gesture=false,manualPause=false,waiting=false,audioHeld=false,fallback=false,docking=false;
    let watchdog=0,deadline=0,transitionTimer=0,frame=0,playToken=0,coverRequested=false;
    let clockSince=-1,elapsedMs=0,lastPercent=-1,lastChapter=-1,lastDock=-1,lastHud=-1,lastTime=-1;
    let loaded=0,expected=0;
    const context={orientation,posterUrl:hero,duration:15000},session=active={finish};
    const live=()=>active===session,held=()=>manualPause||document.hidden,time=()=>Number.isFinite(video?.currentTime)?video.currentTime:0;
    const duration=()=>Number.isFinite(video?.duration)&&video.duration>0?video.duration:15,now=()=>performance.now();
    function cover(){if(!coverRequested){coverRequested=true;emit('cover',context);}}
    function startClock(){if(clockSince<0)clockSince=now();}
    function stopClock(){if(clockSince>=0){elapsedMs+=now()-clockSince;clockSince=-1;}}
    const lag=()=>elapsedMs+(clockSince<0?0:now()-clockSince)-1000*time();
    function release(){
      ++playToken;clearTimeout(deadline);controller?.abort();controller=null;
      if(video){video.pause();video.removeAttribute('src');video.removeAttribute('poster');video.load();video.remove();video=null;}
      if(objectURL){URL.revokeObjectURL(objectURL);objectURL='';}
    }
    function finish(reason){
      if(!live())return;active=null;
      clearTimeout(watchdog);clearTimeout(transitionTimer);cancelAnimationFrame(frame);listeners.splice(0).forEach(off=>off());
      const restore=root.contains(document.activeElement);
      root.hidden=true;release();cover();root.classList.remove('is-paused');root.removeAttribute('data-flight');delete root.dataset.moving;
      for(const key of ['--core-dock','--core-hud','--fallback-poster'])root.style.removeProperty(key);
      emit(reason==='stop'?'stop':'finish',{reason});
      if(reason!=='stop')options.onComplete?.({reason});
      if(restore&&reason!=='pagehide'){
        const el=previous?.isConnected&&previous!==document.body?previous:$('main');
        if(el&&!el.hasAttribute('tabindex')&&el.tagName==='MAIN')el.setAttribute('tabindex','-1');
        el?.focus?.({preventScroll:true});
      }
    }
    function paint(final=false){
      if(!video&&!final)return;
      const t=time(),d=duration(),p=final?1:clamp(t/d),pc=Math.floor(p*100);
      if(pc!==lastPercent){if(percent)percent.textContent=pc+'%';if(bar)bar.style.width=pc+'%';lastPercent=pc;}
      const chapter=p<.35?0:p<.68?1:2;
      if(chapter!==lastChapter){if(phase)phase.textContent=chapters[chapter][0];if(detail)detail.textContent=chapters[chapter][1];root.dataset.phase=String(chapter);lastChapter=chapter;}
      const x=final?1:clamp((t-(d-2))/1.8),w=+(x*x*(3-2*x)).toFixed(4);
      if(w!==lastDock){root.style.setProperty('--core-dock',w);if(w>0)root.dataset.moving='';lastDock=w;}
      const hud=final?0:+(1-clamp((t-(d-2.65))/.65)).toFixed(3);
      if(hud!==lastHud){root.style.setProperty('--core-hud',String(hud));lastHud=hud;}
    }
    function paintDownload(){
      if(document.hidden||!live()||started||fallback)return;
      const pc=expected?Math.min(100,Math.floor(100*loaded/expected)):null;
      if(percent)percent.textContent=pc===null?'…':pc+'%';
      if(bar)bar.style.width=pc===null?'0':pc+'%';
      if(detail&&expected)detail.textContent=(loaded/1048576).toFixed(2)+' / '+(expected/1048576).toFixed(2)+' МБ';
    }
    function animateDock(){frame=0;if(!live()||docking||fallback||held()||waiting)return;paint();if(time()>=duration()-2.8&&time()<duration()-.16)frame=requestAnimationFrame(animateDock);}
    function armWatchdog(ms){clearTimeout(watchdog);if(!held()&&!docking&&!fallback&&!gesture)watchdog=setTimeout(()=>fail(),ms);}
    function syncAudio(){if(!started)return;const pause=held()||waiting;if(pause!==audioHeld){audioHeld=pause;emit(pause?'pause':'resume',{reason:held()?'visibility':'buffer'});}}
    function poster(){
      if(!live()||fallback||docking||held())return;
      fallback=true;clearTimeout(watchdog);cancelAnimationFrame(frame);frame=0;
      if(requested&&context.source){preferFast=true;if(warm?.source===context.source)warm=null;}
      root.style.setProperty('--core-dock','0');root.style.setProperty('--core-hud','1');delete root.dataset.moving;
      root.style.setProperty('--fallback-poster','url("'+hero+'")');root.dataset.flight='fallback';cover();release();
      if(phase)phase.textContent='Казахстан';if(detail)detail.textContent='Открываем профиль без видео';if(percent)percent.textContent='—';
      transitionTimer=setTimeout(()=>finish('poster'),750);
    }
    function fail(){if(!live()||fallback||docking)return;failed=true;clearTimeout(deadline);controller?.abort();poster();}
    function requestPlay(userGesture=false){
      if(!live()||held()||fallback||docking||playPending||!video||!downloaded||failed||gesture&&!userGesture)return;
      gesture=false;playPending=true;const token=++playToken;buttonState();
      const rejected=error=>{
        if(!live()||token!==playToken)return;playPending=false;clearTimeout(watchdog);
        if(held()||fallback||docking)return;
        if(error?.name==='NotAllowedError'){
          gesture=true;root.dataset.flight='ready';
          if(phase)phase.textContent='Видео готово';if(detail)detail.textContent='Нажмите «Начать»';buttonState();
        }else fail();
      };
      armWatchdog(started?4200:8000);
      try{video.play()?.catch(rejected);}catch(error){rejected(error);}
    }
    async function download(){
      if(requested||!live()||held())return;
      requested=true;
      try{
        quality=await select(orientation);
        if(!live()||fallback||failed)return;
        if(!quality){poster();return;}
        const [name,bytes]=media[orientation][quality];expected=bytes;
        root.dataset.quality=quality;context.quality=quality;context.source=asset(name);
        video.poster=asset('night-start-'+orientation+'.webp');
        paintDownload();
        if(warm?.source===context.source&&warm.blob.size===expected){
          loaded=expected;paintDownload();readyBlob(warm.blob);return;
        }
        controller=new AbortController();
        deadline=setTimeout(fail,24000);
        const response=await fetch(context.source,{signal:controller.signal,cache:'force-cache',credentials:'same-origin'});
        if(!live()||failed)return;
        if(!response.ok||response.status!==200)throw Error('Incomplete HTTP response');
        const mime=response.headers.get('content-type')||'';
        if(mime&&!/video\/mp4|application\/octet-stream/i.test(mime))throw Error('Invalid media response');
        const chunks=[];
        if(response.body?.getReader){
          const reader=response.body.getReader();
          for(;;){
            const {done,value}=await reader.read();if(!live()||failed){void reader.cancel().catch(()=>{});return;}if(done)break;
            loaded+=value.byteLength;if(loaded>expected)throw Error('Unexpected media length');
            chunks.push(value);paintDownload();
          }
        }else{
          const bytes=new Uint8Array(await response.arrayBuffer());if(!live()||failed)return;
          loaded=bytes.byteLength;chunks.push(bytes);paintDownload();
        }
        if(loaded!==expected||loaded<12)throw Error('Truncated media');
        const blob=new Blob(chunks,{type:'video/mp4'});
        const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
        if(String.fromCharCode(...head.slice(4,8))!=='ftyp')throw Error('Invalid MP4 header');
        if(!live()||failed)return;
        clearTimeout(deadline);controller=null;
        warm={orientation,quality,source:context.source,blob};
        readyBlob(blob);
      }catch(error){if(live()&&!failed)fail();}
    }
    function readyBlob(blob){
      if(!live()||failed)return;
      objectURL=URL.createObjectURL(blob);downloaded=true;
      // Only a full, validated local response reaches the native decoder.
      root.dataset.flight='ready';if(phase)phase.textContent='Видео готово';if(detail)detail.textContent='Начинаем пролёт';
      cover();buttonState();sync();
    }
    function attachLocal(){if(video&&objectURL&&!video.getAttribute('src'))video.src=objectURL;}
    function update(){
      if(!live()||fallback||docking||!started)return;
      if(!held()&&lag()>4200){fail();return;}paint();
      if(time()!==lastTime){lastTime=time();armWatchdog(4200);}
      if(!frame&&!held()&&!waiting&&time()>=duration()-2.8&&time()<duration()-.16)frame=requestAnimationFrame(animateDock);
    }
    function playing(){
      if(!live()||fallback||docking||!video)return;
      playPending=false;
      if(held()){video.pause();return;}
      waiting=false;startClock();root.dataset.flight='playing';
      if(!started){started=true;audioHeld=false;emit('start',context);paint();}else syncAudio();
      update();armWatchdog(4200);
    }
    function stalled(){
      if(!started||held()||fallback||docking)return;
      if(lag()>=4200){fail();return;}waiting=true;syncAudio();cancelAnimationFrame(frame);frame=0;
      armWatchdog(Math.max(350,Math.min(3600,4200-lag())));
    }
    function naturalEnd(){
      if(!live()||fallback||docking)return;
      clearTimeout(watchdog);cancelAnimationFrame(frame);frame=0;stopClock();docking=true;root.dataset.flight='handoff';cover();paint(true);
      const complete=()=>finish('complete');
      transitionTimer=setTimeout(complete,1600);
      if(emit('handoff',{...context,root,video,duration:duration(),finish:complete},true))complete();
    }
    function buttonState(){
      root.classList.toggle('is-paused',manualPause);
      if(pauseButton){pauseButton.textContent=gesture?'Начать':manualPause?'Продолжить':'Пауза';pauseButton.setAttribute('aria-pressed',String(manualPause));}
    }
    function sync(){
      if(!live()||docking)return;
      buttonState();
      if(held()){
        stopClock();++playToken;video?.pause();playPending=false;clearTimeout(watchdog);clearTimeout(transitionTimer);cancelAnimationFrame(frame);frame=0;
      }else if(fallback){transitionTimer=setTimeout(()=>finish('poster'),750);}
      else if(failed){poster();}
      else if(downloaded){
        attachLocal();
        if(started)startClock();
        if(!gesture)requestPlay();
      }else{paintDownload();void download();}
      syncAudio();
    }
    function keys(e){
      if(e.key==='Escape'){e.preventDefault();finish('skip');return;}if(e.key!=='Tab')return;
      const controls=[...root.querySelectorAll('button:not([disabled]):not([hidden])')];if(!controls.length)return;
      const f=document.activeElement,a=controls[0],b=controls[controls.length-1];
      if(!controls.includes(f)||(f===a&&e.shiftKey)||(f===b&&!e.shiftKey)){e.preventDefault();(e.shiftKey?b:a).focus();}
    }
    root.hidden=false;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');phase?.setAttribute('aria-live','polite');
    root.dataset.renderer='blob';root.dataset.orientation=orientation;root.dataset.flight='loading';delete root.dataset.quality;
    root.style.setProperty('--core-dock','0');root.style.setProperty('--core-hud','1');
    if(phase)phase.textContent='Загрузка вступления';if(detail)detail.textContent='Подготовка видео';if(percent)percent.textContent='…';if(bar)bar.style.width='0';
    document.querySelectorAll('[data-cinematic-video]').forEach(v=>{if(!v.paused)v.pause();});
    video=document.createElement('video');video.className='core-boot-video';video.muted=true;video.defaultMuted=true;
    video.playsInline=true;video.preload='none';video.disablePictureInPicture=true;
    video.setAttribute('playsinline','');video.setAttribute('muted','');video.setAttribute('aria-hidden','true');root.prepend(video);
    listen(video,'timeupdate',update);listen(video,'playing',playing);listen(video,'waiting',stalled);listen(video,'error',fail);listen(video,'ended',naturalEnd);
    listen(skip,'click',()=>finish('skip'));
    listen(pauseButton,'click',()=>{if(gesture){manualPause=false;attachLocal();requestPlay(true);}else{manualPause=!manualPause;sync();}});
    listen(document,'visibilitychange',sync);listen(document,'keydown',keys);listen(window,'pagehide',()=>finish('pagehide'));
    const motionChange=e=>{if(e.matches)finish('reduced-motion');};
    if(motion.addEventListener)listen(motion,'change',motionChange);else if(motion.addListener){motion.addListener(motionChange);listeners.push(()=>motion.removeListener(motionChange));}
    emit('prepare',context);if(live()){skip?.focus({preventScroll:true});sync();}return true;
  }
  window.CoreBoot=Object.freeze({start,stop:()=>active?.finish('stop')});
})();
