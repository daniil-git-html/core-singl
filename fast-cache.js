/* Optional, explicit offline preparation. Only this site's visual show is
   stored; never download the existing soundtrack or the long card loops. */
(() => {
  'use strict';
  const config=window.CoreShowMediaConfig,release=config.release, base=new URL('./',document.baseURI||location.href);
  const version='?v='+release, name='core-singl-show:'+base.pathname+':'+release;
  const url=file=>new URL(file+version,base).href;
  const marker=o=>new URL('__core-show-'+o+version,base).href;
  const shell=['index.html','favicon.svg','style.css','boot.css','cinematic.css','handoff.css',
    'media-settings.js','fast-cache.js','boot.js','handoff.js','main.js','cinematic.js','assets/loco-poster.webp','assets/ai-poster.webp'];
  const movie=o=>'assets/'+config.entries[o].standard[0],size=o=>config.entries[o].standard[1];
  const files=o=>[...shell,movie(o),'assets/night-'+o+'.webp','assets/'+(config.entries[o].standard[5]||'night-start-'+o+'.webp')];
  const orientation=()=>window.matchMedia('(orientation: portrait)').matches?'portrait':'landscape';
  const label=o=>(o==='portrait'?'вертикального экрана':'горизонтального экрана')+' · '+config.entries[o].standard[4];
  const available=()=>window.isSecureContext&&'caches' in window&&'serviceWorker' in navigator;
  const controlled=()=>available()&&navigator.serviceWorker.controller?.scriptURL===url('sw.js');
  const button=document.getElementById('prepareShow'),status=document.getElementById('prepareShowStatus');
  let work=null,refreshToken=0;
  function message(text){if(status)status.textContent=text;}
  function readyMessage(o){
    const preference=window.CoreShowMedia.preference();
    if(preference==='fast'||preference==='balanced'){
      message('Высокое качество сохранено · '+label(o)+'. Для гарантированного показа без интернета выберите «Высокое» или «Авто». '+(preference==='fast'?'Быстрый ролик не сохранён.':'Режим «Баланс» доступен офлайн, если его ролик уже сохранён.'));
    }else message('Готово к показу без интернета · '+label(o)+'. Музыка и видео карточек не сохранены.');
  }
  async function prepared(o){
    if(!controlled())return false;
    try{
      if(!await caches.has(name))return false;
      const cache=await caches.open(name), mark=await cache.match(marker(o));
      if(!mark?.ok)return false;
      const record=await mark.json(),list=files(o);
      if(record.release!==release||record.orientation!==o||!Array.isArray(record.files)||record.files.length!==list.length)return false;
      for(let i=0;i<list.length;i++){
        const item=record.files[i],key=url(list[i]);
        if(item?.url!==key||!Number.isInteger(item.bytes)||item.bytes<=0)return false;
        const got=await cache.match(key);
        if(!got?.ok||got.status!==200||Number(got.headers.get('X-Core-Bytes'))!==item.bytes)return false;
        if(list[i]===movie(o)&&item.bytes!==size(o))return false;
      }
      return true;
    }catch{return false;}
  }
  function bounded(promise,signal,ms){
    return new Promise((resolve,reject)=>{
      let settled=false;
      const finish=(fn,result)=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);fn(result);};
      const cancel=()=>finish(reject,Error('Cancelled'));
      const timer=setTimeout(()=>finish(reject,Error('Registration timed out')),ms);
      signal.addEventListener('abort',cancel,{once:true});
      if(signal.aborted)cancel();
      Promise.resolve(promise).then(value=>finish(resolve,value),error=>finish(reject,error));
    });
  }
  async function awaitControl(signal){
    if(controlled())return;
    const sw=navigator.serviceWorker;
    await bounded(sw.register(url('sw.js'),{scope:'./',updateViaCache:'none'}),signal,12000);
    if(signal.aborted)throw Error('Cancelled');
    if(controlled())return;
    await new Promise((resolve,reject)=>{
      const clean=()=>{clearTimeout(timer);sw.removeEventListener('controllerchange',check);signal.removeEventListener('abort',cancel);};
      const check=()=>{if(controlled()){clean();resolve();}};
      const cancel=()=>{clean();reject(Error('Cancelled'));};
      const timer=setTimeout(()=>{clean();reject(Error('Service worker not controlling'));},9000);
      sw.addEventListener('controllerchange',check);signal.addEventListener('abort',cancel,{once:true});check();
    });
  }
  async function store(cache,file,o,signal){
    const key=url(file),expected=file===movie(o)?size(o):0;
    let response=null,blob=null;
    if(expected){
      try{blob=await bounded(window.CoreShowMedia.cached(o,'standard'),signal,3500);}catch{if(signal.aborted)throw Error('Cancelled');}
    }
    if(!blob){
      response=await fetch(key,{signal,credentials:'same-origin',cache:'force-cache'});
      if(!response.ok||response.status!==200)throw Error('HTTP '+response.status);
      blob=await response.blob();
    }
    if(signal.aborted||!blob.size)throw Error('Empty response');
    if(expected){
      const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
      if(blob.size!==expected||String.fromCharCode(...head.slice(4,8))!=='ftyp')throw Error('Incomplete movie');
    }else if(file.endsWith('.webp')){
      const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
      if(String.fromCharCode(...head.slice(0,4))!=='RIFF'||String.fromCharCode(...head.slice(8,12))!=='WEBP')throw Error('Invalid poster');
    }else if(file==='index.html'){
      const text=await blob.text();
      if(!text.includes('fast-cache.js'+version)||!text.includes('id="core-boot"'))throw Error('Different site release');
    }else if(/\.(js|css)$/.test(file)){
      const mime=response.headers.get('content-type')||'';
      const allowed=file.endsWith('.js')?/javascript|ecmascript|text\/plain|application\/octet-stream/i:/text\/css|text\/plain|application\/octet-stream/i;
      const head=await blob.slice(0,150).text();
      if((mime&&!allowed.test(mime))||/^\s*<(?:!doctype|html|head|body)/i.test(head))throw Error('Wrong file');
    }else if(file.endsWith('.svg')&&!/<svg\b/i.test(await blob.slice(0,200).text()))throw Error('Invalid icon');
    const headers=new Headers(response?.headers||{'Content-Type':'video/mp4'});
    headers.delete('Content-Encoding');headers.set('Content-Length',String(blob.size));headers.set('X-Core-Bytes',String(blob.size));
    await cache.put(key,new Response(blob,{status:200,headers}));
    // Verify bodies after storage, not merely that put() returned.
    const persisted=await cache.match(key);
    if(!persisted?.ok||(await persisted.blob()).size!==blob.size)throw Error('Cache verification failed');
    return {url:key,bytes:blob.size};
  }
  async function refresh(){
    const token=++refreshToken;if(work||!button)return;
    const o=orientation();
    if(!available()){
      button.disabled=true;message('Автономный режим недоступен в этом браузере.');return;
    }
    button.disabled=false;button.textContent='Подготовить показ';
    const ready=await prepared(o);if(token!==refreshToken||work)return;
    if(ready)readyMessage(o);
    else message('Сохранить вступление в высоком качестве и профиль для '+label(o)+'. Музыка не скачивается.');
  }
  async function prepare(){
    if(work){work.abort();return;}
    if(!available())return;
    const o=orientation();
    const controller=new AbortController();work=controller;++refreshToken;
    button.textContent='Отменить подготовку';
    const replay=document.getElementById('replayIntro');if(replay)replay.disabled=true;
    try{
      if(await bounded(prepared(o),controller.signal,5000)){readyMessage(o);return;}
      if(controller.signal.aborted)throw Error('Cancelled');
      message('Включаем автономный режим…');
      await awaitControl(controller.signal);
      const cache=await caches.open(name),list=files(o),record=[];
      for(let i=0;i<list.length;i++){
        if(controller.signal.aborted)throw Error('Cancelled');
        message('Сохраняем показ '+(i+1)+' / '+list.length+' · '+label(o));
        record.push(await store(cache,list[i],o,controller.signal));
      }
      if(controller.signal.aborted||!controlled())throw Error('Cancelled');
      await cache.put(marker(o),new Response(JSON.stringify({release,orientation:o,files:record}),{headers:{'Content-Type':'application/json'}}));
      if(!await prepared(o))throw Error('Offline verification failed');
      readyMessage(o);
    }catch(error){
      message(controller.signal.aborted?'Подготовка отменена.':'Не удалось сохранить показ. Проверьте сеть и повторите.');
    }finally{
      work=null;button.textContent='Подготовить показ';if(replay)replay.disabled=false;
      if(orientation()!==o)void refresh();
    }
  }
  window.CoreShowCache=Object.freeze({prepared,get busy(){return !!work;}});
  if(button){
    button.addEventListener('click',()=>{void prepare();});
    window.matchMedia('(orientation: portrait)').addEventListener?.('change',()=>{void refresh();});
    navigator.serviceWorker?.addEventListener?.('controllerchange',()=>{void refresh();});
    document.addEventListener('coreboot:qualitychange',()=>{if(document.getElementById('core-boot')?.hidden)void refresh();});
    document.addEventListener('coreboot:finish',()=>{void refresh();});
    void refresh();
  }
})();
