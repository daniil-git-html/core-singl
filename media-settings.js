/* One versioned source manifest shared by the page and preparation worker.
   The high tier describes native dimensions, never upscaled marketing. */
(() => {
  'use strict';
  const config=Object.freeze({
    release:'20270101-hq',
    entries:Object.freeze({
      portrait:Object.freeze({
        standard:['night-portrait-hq.mp4',7820227,1080,1920,'1080p','night-start-portrait-hq.webp'],
        balanced:['night-portrait.mp4',2361250,720,1280,'720p'],
        lite:['night-portrait-lite.mp4',1085905,480,854,'480p'],
        fast:['night-portrait-fast.mp4',704658,480,854,'480p']
      }),
      landscape:Object.freeze({
        standard:['night-landscape.mp4',4209113,1920,1080,'1080p'],
        balanced:['night-landscape-lite.mp4',1110890,960,540,'540p'],
        lite:['night-landscape-lite.mp4',1110890,960,540,'540p'],
        fast:['night-landscape-fast.mp4',711064,720,406,'406p']
      })
    })
  });
  (typeof self!=='undefined'?self:window).CoreShowMediaConfig=config;
  if(typeof document==='undefined')return;
  const version='?v='+config.release,base=new URL('./',document.baseURI||location.href);
  const cacheName='core-singl-media:'+base.pathname+':'+config.release, storageKey='core-singl-quality';
  const allowed=new Set(['high','balanced','auto','fast']);
  let preference='high';
  try{const old=localStorage.getItem(storageKey);if(allowed.has(old))preference=old;}catch{}
  const controls=['showQuality','bootQuality'].map(id=>document.getElementById(id)).filter(Boolean);
  function sync(){
    for(const select of controls)select.value=preference;
    const description=document.getElementById('showQualityInfo');
    if(description){
      const orientation=window.matchMedia('(orientation: portrait)').matches?'portrait':'landscape';
      const entries=config.entries[orientation],item=entries[preference==='fast'?'fast':preference==='balanced'?'balanced':'standard'];
      description.textContent=preference==='auto'?'Автоматический выбор по сети и сохранённому файлу.':
        item[4]+' · '+(item[1]/1048576).toFixed(2)+' МБ'+(preference==='high'||preference==='balanced'?' · сохранение в браузере':' · компактный ролик');
    }
  }
  function change(value){
    if(!allowed.has(value)||value===preference)return;
    preference=value;try{localStorage.setItem(storageKey,value);}catch{}
    sync();document.dispatchEvent(new CustomEvent('coreboot:qualitychange',{detail:{preference}}));
  }
  controls.forEach(select=>select.addEventListener('change',()=>change(select.value)));
  window.matchMedia('(orientation: portrait)').addEventListener?.('change',sync);sync();
  const mediaURL=file=>new URL('assets/'+file+version,base).href;
  const valid=async(blob,bytes)=>{
    if(!blob||blob.size!==bytes)return false;
    const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    return String.fromCharCode(...head.slice(4,8))==='ftyp';
  };
  async function cached(orientation,quality){
    if(!['standard','balanced'].includes(quality)||!('caches' in window)||!config.entries[orientation]?.[quality])return null;
    try{
      if(!await caches.has(cacheName))return null;
      const cache=await caches.open(cacheName),[file,bytes]=config.entries[orientation][quality],key=mediaURL(file);
      const res=await cache.match(key);if(!res?.ok||res.status!==200)return null;
      const blob=await res.blob();if(await valid(blob,bytes))return blob;
      await cache.delete(key);return null;
    }catch{return null;}
  }
  async function persist(orientation,quality,blob){
    if(!['standard','balanced'].includes(quality)||!('caches' in window)||!config.entries[orientation]?.[quality])return false;
    try{
      const [file,bytes]=config.entries[orientation][quality];if(!await valid(blob,bytes))return false;
      const cache=await caches.open(cacheName),key=mediaURL(file);
      await cache.put(key,new Response(blob,{headers:{'Content-Type':'video/mp4','Content-Length':String(bytes),'X-Core-Bytes':String(bytes)}}));
      const stored=await cache.match(key);
      return !!stored?.ok&&stored.status===200&&await valid(await stored.blob(),bytes);
    }catch{return false;}
  }
  window.CoreShowMedia=Object.freeze({config,preference:()=>preference,cached,persist,change});
})();
