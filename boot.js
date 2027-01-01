/* CORE.SINGL / HQ. Download exactly one validated full AVC response first;
   native playback sees a local Blob, never a fragile network Range request. */
(() => {
  'use strict';
  const version='?v=20270101-hq';
  const media=window.CoreShowMediaConfig.entries;
  const asset=name=>'./assets/'+name+version, $=id=>document.getElementById(id);
  const clamp=x=>Math.min(1,Math.max(0,x));
  const connection=()=>navigator.connection||navigator.mozConnection||navigator.webkitConnection;
  const chapters=[['Орбита','Ночная Земля'],['Связь','Спутниковая сеть'],['Казахстан','Переход к профилю']];
  let active=null,warm=null;
  const emit=(name,detail,cancelable=false)=>document.dispatchEvent(new CustomEvent('coreboot:'+name,{detail,cancelable}));
  function select(orientation,preference){
    if(preference==='high')return 'standard';
    if(preference==='balanced')return media[orientation].balanced?'balanced':'lite';
    if(preference==='fast')return 'fast';
    const net=connection(),speed=Number(net?.downlink);
    if(net?.saveData||/(^|-)2g$/.test(net?.effectiveType||'')||(Number.isFinite(speed)&&speed>0&&speed<.8))return 'fast';
    // Auto keeps native quality on every ordinary/unknown connection. A future
    // independent 1080 portrait master may also offer a native 720 balance.
    if(media[orientation].balanced&&(!(net?.type==='wifi'||net?.type==='ethernet')||!Number.isFinite(speed)||speed<8))return 'balanced';
    return 'standard';
  }
  async function cached(orientation,quality){
    let timer=0;
    try{return await Promise.race([Promise.resolve(window.CoreShowMedia.cached(orientation,quality)).catch(()=>null),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),3000);})]);}
    finally{clearTimeout(timer);}
  }
  async function choose(orientation,preference){
    if(preference!=='auto')return {quality:select(orientation,preference),saved:null,checked:false};
    if(warm?.orientation===orientation&&warm.quality==='standard')return {quality:'standard',saved:null,checked:false};
    let timer=0;
    const [saved,prepared]=await Promise.all([
      cached(orientation,'standard'),
      Promise.race([Promise.resolve(window.CoreShowCache?.prepared?.(orientation)).catch(()=>false),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2200);})]).finally(()=>clearTimeout(timer))
    ]);
    if(saved||prepared)return {quality:'standard',saved,checked:true};
    const quality=select(orientation,preference);
    return {quality,saved:null,checked:quality==='standard'};
  }
  function start(options={}) {
    if(active)active.finish('stop');
    const root=$('core-boot'),motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    if(!root||motion.matches||window.CoreShowCache?.busy){
      options.onComplete?.({reason:!root?'unavailable':motion.matches?'reduced-motion':'preparing-show'});return false;
    }
    const orientation=window.matchMedia('(orientation: portrait)').matches?'portrait':'landscape';
    const hero=asset('night-'+orientation+'.webp'),previous=options.previousFocus||document.activeElement;
    const pauseButton=$('core-boot-pause'),skip=$('core-boot-skip'),phase=$('core-boot-phase'),detail=$('core-boot-detail');
    const percent=$('core-boot-percent'),bar=$('core-boot-progress'),qualityInfo=$('bootQualityInfo'),listeners=[];
    const preference=window.CoreShowMedia.preference();
    function listen(target,name,fn){if(!target?.addEventListener)return;target.addEventListener(name,fn);listeners.push(()=>target.removeEventListener(name,fn));}
    let video,controller,objectURL='',quality='standard',requested=false,downloaded=false,failed=false,started=false;
    let playPending=false,gesture=false,manualPause=false,waiting=false,audioHeld=false,fallback=false,docking=false;
    let watchdog=0,deadline=0,inactivity=0,transitionTimer=0,frame=0,playToken=0,coverRequested=false;
    let clockSince=-1,elapsedMs=0,lastPercent=-1,lastChapter=-1,lastDock=-1,lastHud=-1,lastTime=-1;
    let loaded=0,expected=0,resolution='';
    const context={orientation,posterUrl:hero,duration:15000},session=active={finish};
    const live=()=>active===session,held=()=>manualPause||document.hidden,time=()=>Number.isFinite(video?.currentTime)?video.currentTime:0;
    const duration=()=>Number.isFinite(video?.duration)&&video.duration>0?video.duration:15,now=()=>performance.now();
    function cover(){if(!coverRequested){coverRequested=true;emit('cover',context);}}
    function startClock(){if(clockSince<0)clockSince=now();}
    function stopClock(){if(clockSince>=0){elapsedMs+=now()-clockSince;clockSince=-1;}}
    const lag=()=>elapsedMs+(clockSince<0?0:now()-clockSince)-1000*time();
    function release(){
      ++playToken;clearTimeout(deadline);clearTimeout(inactivity);controller?.abort();controller=null;
      if(video){video.pause();video.removeAttribute('src');video.removeAttribute('poster');video.load();video.remove();video=null;}
      if(objectURL){URL.revokeObjectURL(objectURL);objectURL='';}
    }
    function finish(reason){
      if(!live())return;active=null;
      clearTimeout(watchdog);clearTimeout(transitionTimer);cancelAnimationFrame(frame);listeners.splice(0).forEach(off=>off());
      const restore=root.contains(document.activeElement);
      root.hidden=true;release();if(reason!=='quality-change')cover();root.classList.remove('is-paused');root.removeAttribute('data-flight');delete root.dataset.moving;
      for(const key of ['--core-dock','--core-hud','--fallback-poster'])root.style.removeProperty(key);
      emit(reason==='stop'||reason==='quality-change'?'stop':'finish',{reason});
      if(reason!=='stop'&&reason!=='quality-change')options.onComplete?.({reason});
      if(restore&&reason!=='pagehide'&&reason!=='quality-change'){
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
      if(detail&&expected)detail.textContent=resolution+' · '+(loaded/1048576).toFixed(2)+' / '+(expected/1048576).toFixed(2)+' МБ';
    }
    function animateDock(){frame=0;if(!live()||docking||fallback||held()||waiting)return;paint();if(time()>=duration()-2.8&&time()<duration()-.16)frame=requestAnimationFrame(animateDock);}
    function armWatchdog(ms){clearTimeout(watchdog);if(!held()&&!docking&&!fallback&&!gesture)watchdog=setTimeout(()=>fail(),ms);}
    function syncAudio(){if(!started)return;const pause=held()||waiting;if(pause!==audioHeld){audioHeld=pause;emit(pause?'pause':'resume',{reason:held()?'visibility':'buffer'});}}
    function poster(){
      if(!live()||fallback||docking||held())return;
      fallback=true;clearTimeout(watchdog);cancelAnimationFrame(frame);frame=0;
      if(requested&&context.source&&warm?.source===context.source&&failed)warm=null;
      root.style.setProperty('--core-dock','0');root.style.setProperty('--core-hud','1');delete root.dataset.moving;
      root.style.setProperty('--fallback-poster','url("'+hero+'")');root.dataset.flight='fallback';cover();release();
      if(phase)phase.textContent='Казахстан';if(detail)detail.textContent='Загрузка не завершилась. Можно повторить или выбрать «Баланс» / «Быстро».';if(percent)percent.textContent='—';
      transitionTimer=setTimeout(()=>finish('poster'),1500);
    }
    function fail(){if(!live()||fallback||docking)return;failed=true;clearTimeout(deadline);clearTimeout(inactivity);controller?.abort();poster();}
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
        const choice=await choose(orientation,preference);quality=choice.quality;
        if(!live()||fallback||failed)return;
        if(!quality){poster();return;}
        const [name,bytes,,,label,opening]=media[orientation][quality];expected=bytes;resolution=label;
        if(qualityInfo)qualityInfo.textContent=label+' · '+(bytes/1048576).toFixed(2)+' МБ';
        root.dataset.quality=quality;context.quality=quality;context.source=asset(name);
        video.poster=asset(opening||'night-start-'+orientation+'.webp');
        paintDownload();
        if(warm?.source===context.source&&warm.blob.size===expected){
          loaded=expected;paintDownload();readyBlob(warm.blob);return;
        }
        const saved=choice.saved||(choice.checked?null:await cached(orientation,quality));
        if(!live()||failed||fallback)return;
        if(saved&&saved.size===expected){
          loaded=expected;paintDownload();warm={orientation,quality,source:context.source,blob:saved};
          if(qualityInfo)qualityInfo.textContent=resolution+' · сохранено';
          readyBlob(saved);return;
        }
        controller=new AbortController();
        deadline=setTimeout(fail,quality==='standard'?150000:quality==='balanced'?90000:45000);
        const touch=()=>{clearTimeout(inactivity);inactivity=setTimeout(fail,20000);};touch();
        const response=await fetch(context.source,{signal:controller.signal,cache:'force-cache',credentials:'same-origin'});
        if(!live()||failed)return;
        if(!response.ok||response.status!==200)throw Error('Incomplete HTTP response');touch();
        const mime=response.headers.get('content-type')||'';
        if(mime&&!/video\/mp4|application\/octet-stream/i.test(mime))throw Error('Invalid media response');
        const chunks=[];
        if(response.body?.getReader){
          const reader=response.body.getReader();
          for(;;){
            const {done,value}=await reader.read();if(!live()||failed){void reader.cancel().catch(()=>{});return;}if(done)break;
            loaded+=value.byteLength;if(loaded>expected)throw Error('Unexpected media length');
            chunks.push(value);touch();paintDownload();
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
        clearTimeout(deadline);clearTimeout(inactivity);controller=null;
        warm={orientation,quality,source:context.source,blob};
        readyBlob(blob);
        // Persist independently of the first decoder frame; a failure to save
        // must not delay or replace the selected high-quality film.
        if(quality==='standard'||quality==='balanced')void window.CoreShowMedia.persist(orientation,quality,blob).then(ok=>{
          if(ok&&live()&&qualityInfo)qualityInfo.textContent=resolution+' · сохранено';
        });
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
      }else if(fallback){transitionTimer=setTimeout(()=>finish('poster'),1500);}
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
      const controls=[...root.querySelectorAll('button:not([disabled]):not([hidden]),select:not([disabled]):not([hidden])')];if(!controls.length)return;
      const f=document.activeElement,a=controls[0],b=controls[controls.length-1];
      if(!controls.includes(f)||(f===a&&e.shiftKey)||(f===b&&!e.shiftKey)){e.preventDefault();(e.shiftKey?b:a).focus();}
    }
    root.hidden=false;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');phase?.setAttribute('aria-live','polite');
    root.dataset.renderer='blob';root.dataset.orientation=orientation;root.dataset.flight='loading';delete root.dataset.quality;
    root.style.setProperty('--core-dock','0');root.style.setProperty('--core-hud','1');
    if(phase)phase.textContent='Загрузка вступления';if(detail)detail.textContent='Подготовка видео';if(qualityInfo)qualityInfo.textContent='Выберите качество';if(percent)percent.textContent='…';if(bar)bar.style.width='0';
    document.querySelectorAll('[data-cinematic-video]').forEach(v=>{if(!v.paused)v.pause();});
    video=document.createElement('video');video.className='core-boot-video';video.muted=true;video.defaultMuted=true;
    video.playsInline=true;video.preload='none';video.disablePictureInPicture=true;
    video.setAttribute('playsinline','');video.setAttribute('muted','');video.setAttribute('aria-hidden','true');root.prepend(video);
    listen(video,'timeupdate',update);listen(video,'playing',playing);listen(video,'waiting',stalled);listen(video,'error',fail);listen(video,'ended',naturalEnd);
    listen(skip,'click',()=>finish('skip'));
    listen(pauseButton,'click',()=>{if(gesture){manualPause=false;attachLocal();requestPlay(true);}else{manualPause=!manualPause;sync();}});
    listen(document,'coreboot:qualitychange',event=>{
      if(!live()||docking||event.detail?.preference===preference)return;
      finish('quality-change');start({...options,previousFocus:previous,focusQuality:true});
    });
    listen(document,'visibilitychange',sync);listen(document,'keydown',keys);listen(window,'pagehide',()=>finish('pagehide'));
    const motionChange=e=>{if(e.matches)finish('reduced-motion');};
    if(motion.addEventListener)listen(motion,'change',motionChange);else if(motion.addListener){motion.addListener(motionChange);listeners.push(()=>motion.removeListener(motionChange));}
    emit('prepare',context);if(live()){(options.focusQuality?$('bootQuality'):skip)?.focus({preventScroll:true});sync();}return true;
  }
  window.CoreBoot=Object.freeze({start,stop:()=>active?.finish('stop')});
})();
