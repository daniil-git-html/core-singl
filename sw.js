/* Explicitly prepared visual show. Scope is this directory, never other
   apps on the GitHub Pages origin. No music, card video or CDN interception. */
'use strict';
const release='20270101-fast',base=new URL('./',self.location.href),version='?v='+release;
const name='core-singl-show:'+base.pathname+':'+release;
const url=file=>new URL(file+version,base).href,marker=o=>new URL('__core-show-'+o+version,base).href;
const shell=['index.html','favicon.svg','style.css','boot.css','cinematic.css','handoff.css',
  'fast-cache.js','boot.js','handoff.js','main.js','cinematic.js','assets/loco-poster.webp','assets/ai-poster.webp'];
const allowed=new Set([...shell,...['portrait','landscape'].flatMap(o=>['assets/night-'+o+'.mp4','assets/night-'+o+'.webp','assets/night-start-'+o+'.webp'])].map(url));
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
async function cacheForShow(){return await caches.has(name)?caches.open(name):null;}
async function navigate(request){
  const cache=await cacheForShow();
  if(!cache||!(await cache.match(marker('portrait'))||await cache.match(marker('landscape'))))return fetch(request);
  const stored=await cache.match(url('index.html'));if(!stored)return fetch(request);
  // A versioned, explicitly prepared show must open immediately, even
  // on a lying captive portal. Future SW releases use a new cache name;
  // browser update checks can then install the new application version.
  return stored;
}
self.addEventListener('fetch',event=>{
  const request=event.request,u=new URL(request.url);
  if(request.method!=='GET'||u.origin!==base.origin||request.headers.has('range'))return;
  if(request.mode==='navigate'&&(u.pathname===base.pathname||u.pathname===base.pathname+'index.html')){
    event.respondWith(navigate(request));return;
  }
  if(allowed.has(u.href))event.respondWith((async()=>{
    const cached=await(await cacheForShow())?.match(u.href);
    return cached||fetch(request);
  })());
});
