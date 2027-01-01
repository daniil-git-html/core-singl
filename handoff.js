/* CORE.OS / Night. Measure once on start/resize, then dock with a uniform
   compositor transform on ONE fixed-size media plane, not video relayout. */
(() => {
  'use strict';
  const root = document.documentElement;
  const boot = document.getElementById('core-boot');
  const plate = document.getElementById('orbit-destination');
  const still = document.getElementById('orbit-still');
  if (!boot || !plate || !still) return;
  let orientation = '', active = false, scheduled = 0, observer = null;
  let cancelSettle = null;
  const current = () => window.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape';
  function loadCover() {
    const choice = orientation || current();
    const src = choice === 'portrait'
      ? still.parentElement.querySelector('source')?.getAttribute('data-srcset')
      : still.getAttribute('data-src');
    if(src && still.getAttribute('src') !== src) still.setAttribute('src',src);
  }
  function fit(rect, aspect) {
    const width = Math.min(rect.width, rect.height * aspect);
    const height = width / aspect;
    return {x:rect.left+(rect.width-width)/2,y:rect.top+(rect.height-height)/2,width,height};
  }
  function measure() {
    scheduled=0;
    if(!active)return;
    const viewport=boot.getBoundingClientRect(), target=plate.getBoundingClientRect();
    if(!target.width||!target.height||!viewport.width||!viewport.height)return;
    const aspect=orientation==='portrait'?9/16:16/9;
    const from=fit(viewport,aspect),to=fit(target,aspect);
    for(const [key,value] of Object.entries({
      x:from.x-viewport.left, y:from.y-viewport.top, w:from.width, h:from.height,
      dx:to.x-from.x, dy:to.y-from.y
    })) boot.style.setProperty('--dock-'+key,value.toFixed(3)+'px');
    boot.style.setProperty('--dock-scale',(to.width/from.width).toFixed(7));
    boot.dataset.dockReady='';
  }
  function schedule(){if(active&&!scheduled)scheduled=requestAnimationFrame(measure);}
  function begin(event) {
    end(false);active=true;orientation=event.detail?.orientation||current();
    if(window.scrollY||window.scrollX){
      const prior=root.style.scrollBehavior;
      root.style.scrollBehavior='auto';window.scrollTo(0,0);root.style.scrollBehavior=prior;
    }
    root.classList.add('orbit-in-flight');measure();
    if(typeof ResizeObserver==='function'){
      observer=new ResizeObserver(schedule);observer.observe(plate);observer.observe(boot);
    }
    window.addEventListener('resize',schedule,{passive:true});
    window.visualViewport?.addEventListener('resize',schedule,{passive:true});
  }
  function end(show=true) {
    if(!active)return;
    active=false;cancelSettle?.();cancelSettle=null;
    if(show)loadCover();root.classList.remove('orbit-in-flight');delete boot.dataset.dockReady;
    observer?.disconnect();observer=null;
    window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);
    if(scheduled)cancelAnimationFrame(scheduled);scheduled=0;
  }
  document.addEventListener('coreboot:prepare',begin);
  document.addEventListener('coreboot:cover',loadCover);
  document.addEventListener('coreboot:finish',()=>end());
  document.addEventListener('coreboot:stop',event=>end(event.detail?.reason!=='quality-change'));
  document.addEventListener('coreboot:handoff',event=>{
    if(!active||!event.cancelable||typeof event.detail?.finish!=='function')return;
    event.preventDefault();boot.style.setProperty('--core-dock','1');
    loadCover();
    // The already-ended video stays frozen at its destination until the
    // matching WebP is decoded (normally already warm). Bound this wait
    // so even a failed image cannot strand the interface.
    let live=true, timer=0, tick=0;
    const done=()=>{
      if(!live)return;
      live=false;clearTimeout(timer);
      tick=requestAnimationFrame(()=>{if(active)event.detail.finish();});
    };
    cancelSettle=()=>{live=false;clearTimeout(timer);cancelAnimationFrame(tick);still.removeEventListener('load',done);still.removeEventListener('error',done);};
    timer=setTimeout(done,1100);
    if(typeof still.decode==='function') still.decode().then(done,()=>{if(still.complete)done();});
    else if(still.complete && still.naturalWidth) done();
    else {still.addEventListener('load',done,{once:true});still.addEventListener('error',done,{once:true});}
  });
  // Deep links, reduced motion and JS-enabled/non-boot visits still get
  // a normally visible static cover, without a film request.
  if (document.readyState !== 'complete') document.addEventListener('DOMContentLoaded',()=>{if(!active)loadCover();},{once:true});
  else if(boot.hidden)queueMicrotask(()=>{if(!active)loadCover();});
})();
