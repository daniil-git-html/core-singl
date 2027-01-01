/* Explicitly prepared visual show. Scope is this directory, never other
   apps on the GitHub Pages origin. No music, card video or CDN interception. */
'use strict';
importScripts('./media-settings.js?v=20270101-hq');
const config=self.CoreShowMediaConfig,release=config.release,base=new URL('./',self.location.href),version='?v='+release;
const name='core-singl-show:'+base.pathname+':'+release;
const url=file=>new URL(file+version,base).href,marker=o=>new URL('__core-show-'+o+version,base).href;
const shell=['index.html','favicon.svg','style.css','boot.css','cinematic.css','handoff.css',
  'media-settings.js','fast-cache.js','boot.js','handoff.js','main.js','cinematic.js','assets/loco-poster.webp','assets/ai-poster.webp'];
const allowed=new Set([...shell,...['portrait','landscape'].flatMap(o=>['assets/'+config.entries[o].standard[0],'assets/night-'+o+'.webp','assets/'+(config.entries[o].standard[5]||'night-start-'+o+'.webp')])].map(url));
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
async function cacheForShow(){try{return await caches.has(name)?await caches.open(name):null;}catch{return null;}}
async function navigate(request){
  if(new URL(request.url).searchParams.has('refresh'))return fetch(request);
  try{
    const cache=await cacheForShow();
    if(cache&&(await cache.match(marker('portrait'))||await cache.match(marker('landscape')))){
      const stored=await cache.match(url('index.html'));
      // Prepared snapshot opens immediately. Storage failure falls back
      // to the ordinary network site; later releases use a new cache.
      if(stored?.ok)return stored;
    }
  }catch{}
  return fetch(request);
}
self.addEventListener('fetch',event=>{
  const request=event.request,u=new URL(request.url);
  if(request.method!=='GET'||u.origin!==base.origin||request.headers.has('range'))return;
  if(request.mode==='navigate'&&(u.pathname===base.pathname||u.pathname===base.pathname+'index.html')){
    event.respondWith(navigate(request));return;
  }
  if(allowed.has(u.href))event.respondWith((async()=>{
    try{const cached=await(await cacheForShow())?.match(u.href);if(cached?.ok)return cached;}catch{}
    return fetch(request);
  })());
});
