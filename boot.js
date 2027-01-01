/* CORE.OS / orbital cinematic. The fragment shader casts perspective rays
 * through a textured 3D sphere, with separate cloud-shell intersections,
 * atmospheric scattering, solar lighting and an animated virtual camera.
 * NASA Blue Marble and GEOS-5 cloud imagery are historical visual data;
 * this presentation never makes requests for live location or weather.
 * Source credits: assets/earth-credits.txt. No external runtime requests.
 */
(function(){
  "use strict";
  const V='?v=20270101-azimuth';
  const ASSETS={surface:'./assets/earth-surface.jpg'+V,clouds:'./assets/earth-clouds.jpg'+V,hero:'./assets/earth-hero.webp'+V,movie:'./assets/earth-boot.mp4'+V};
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const state={active:false,elapsed:0,frame:0,paused:false,visibilityPaused:false,last:0,width:0,height:0,dpr:1,callback:null,duration:14500,refs:null,phase:-1,previousFocus:null,motionQuery:null,renderer:null,video:null};
  const phases=[
    {at:0,title:'Запуск CORE.OS',detail:'01 / 04  ·  Загрузка персональной среды'},
    {at:.22,title:'Орбитальный обзор',detail:'02 / 04  ·  Подготовка визуального пространства'},
    {at:.52,title:'Казахстан',detail:'03 / 04  ·  48°30′ N / 67°30′ E  ·  Географический ориентир'},
    {at:.85,title:'Система готова',detail:'04 / 04  ·  CORE.SINGL  /  Переход к профилю'}
  ];
  const vert=`
    attribute vec2 aPosition;
    void main(){gl_Position=vec4(aPosition,0.,1.);}
  `;
  const frag=`
    #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
    #else
      precision mediump float;
    #endif
    uniform vec2 uResolution;
    uniform float uTime;
    uniform sampler2D uSurface;
    uniform sampler2D uClouds;
    const float PI=3.14159265359;
    float sat(float x){return clamp(x,0.,1.);}
    float ease(float t,float a,float b){float x=sat((t-a)/(b-a));return x*x*(3.-2.*x);}
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
    // Camera tangential basis: centre is geographic (lon,lat) exactly.
    vec2 texUV(vec3 n,float lon,float lat){
      float so=sin(lon),co=cos(lon),sa=sin(lat),ca=cos(lat);
      vec3 g=normalize(n.x*vec3(co,0.,-so)+n.y*vec3(-so*sa,ca,-co*sa)+n.z*vec3(so*ca,sa,co*ca));
      return vec2(fract(.5+atan(g.x,g.z)/(2.*PI)),clamp(.5-asin(clamp(g.y,-1.,1.))/PI,0.,1.));
    }
    float rayHit(vec3 o,vec3 d,float r){
      float b=dot(o,d), c=dot(o,o)-r*r;
      float h=b*b-c;
      if(h<0.)return -1.;
      return -b-sqrt(max(h,0.));
    }
    vec3 space(vec2 pixel){
      vec2 s=pixel/14.0,c=floor(s),f=fract(s)-vec2(hash(c),hash(c+4.1));
      float lum=hash(c+19.6);
      float star=(1.-smoothstep(.026,.07,length(f))) * smoothstep(.987,.9999,lum);
      float rare=(1.-smoothstep(.035,.12,length(f))) * smoothstep(.998,.99999,lum);
      return vec3(.009,.014,.026)+vec3(.44,.5,.62)*star+vec3(.65,.68,.75)*rare;
    }
    void main(){
      // uTime > 1 renders an unmarked, square cover from the same final camera.
      float cover=step(1.001,uTime);
      float t=min(uTime,1.);
      vec2 uv=gl_FragCoord.xy/uResolution;
      float aspect=uResolution.x/uResolution.y;
      float orbit=ease(t,.05,.66);
      float approach=ease(t,.60,.88);
      float portrait=1.-smoothstep(.76,1.05,aspect);
      float distance=mix(2.62,3.02,ease(t,0.,.21));
      distance=mix(distance,2.94,ease(t,.21,.55));
      // Deliberately stop in orbit, where the 4K source remains detailed.
      distance=mix(distance,1.87,approach)+portrait*.20;
      distance=mix(distance,1.87,cover);
      vec2 center=vec2(mix(.29,.36,approach)*(1.-portrait),mix(.10,.19,approach)+portrait*.20);
      center=mix(center,vec2(0.,.02),cover);
      vec2 q=vec2((uv.x*2.-1.)*aspect,uv.y*2.-1.)-center;
      vec3 camera=vec3(0.,0.,distance), ray=normalize(vec3(q/1.55,-1.));
      // Kazakhstan country-scale reference: 48.5 N, 67.5 E, not tracking.
      float lon=mix(-.60,67.5*PI/180.,orbit);
      float lat=mix(10.*PI/180.,48.5*PI/180.,orbit);
      vec3 sun=normalize(vec3(-.50,.43,.79));
      vec3 col=space(gl_FragCoord.xy/uResolution.y*900.);
      float surfaceHit=rayHit(camera,ray,1.);
      float atmosphereHit=rayHit(camera,ray,1.035);
      if(surfaceHit>0.){
        vec3 n=normalize(camera+ray*surfaceHit);
        float nd=dot(n,sun), day=ease(nd,-.14,.09);
        vec2 coords=texUV(n,lon,lat);
        vec3 base=texture2D(uSurface,coords).rgb;
        // Blue Marble has near-black ocean values; restore ocean-specific
        // blue reflectance without tinting the actual land or polar ice.
        float water=smoothstep(.005,.055,base.b-base.r)*(1.-smoothstep(.08,.20,max(base.r,base.g)));
        float coastal=sat(base.b*1.8+base.g*.24);
        vec3 blue=mix(vec3(.038,.16,.34),vec3(.085,.35,.54),coastal);
        base=mix(pow(base,vec3(.84,.84,.79))*vec3(.96,1.,1.025),blue,water*.97);
        vec3 linear=pow(clamp(base,0.,1.),vec3(2.2));
        float cloudHit=rayHit(camera,ray,1.013);
        vec3 nc=normalize(camera+ray*max(0.,cloudHit));
        vec2 cuv=texUV(nc,lon,lat);
        // Only the cloud layer above Central Asia drifts during approach.
        // The rest of the atmospheric texture is fixed to the planet.
        vec2 kaz=vec2(.6875,.2305556);
        float local=(1.-smoothstep(.035,.115,length((cuv-kaz)*vec2(1.,.75))))*approach;
        cuv+=vec2(.013,-.005)*local*ease(t,.60,.93);
        float cm=texture2D(uClouds,cuv).r;
        float alpha=ease(cm,.10,.85)*mix(.79,.43,local);
        float light=.07+.93*pow(max(nd,0.),.74);
        float spec=pow(max(dot(n,normalize(sun-ray)),0.),64.)*water*.17*day*(1.-alpha);
        vec3 shaded=linear*light*(1.-alpha*.14);
        vec3 cloudLight=(.07+max(nd,0.)*.90)*vec3(.93,.97,1.);
        shaded=mix(shaded,cloudLight,alpha*.85)+spec*vec3(.78,.9,1.);
        float rim=pow(max(0.,1.-dot(n,-ray)),3.1);
        shaded+=rim*day*vec3(.012,.075,.25);
        col=pow(clamp(shaded,0.,1.),vec3(.4545));
      }else if(atmosphereHit>0.){
        vec3 an=normalize(camera+ray*atmosphereHit);
        float b=dot(camera,ray);
        float disc=b*b-(distance*distance-1.);
        float haze=clamp(dot(an,sun)+.19,0.,1.)*exp(-max(0.,-disc)*35.);
        col+=haze*vec3(.07,.24,.54);
      }
      // Minimal location pulse at the exact projected country centre.
      // Both fallback and live share this, and it disappears before cover.
      float ping=ease(t,.65,.71)*(1.-ease(t,.85,.91))*(1.-cover);
      float r=length(q),rad=.055+.07*ease(t,.68,.85);
      float ring=(1.-smoothstep(.0015,.0045,abs(r-rad)));
      float dotMarker=1.-smoothstep(.002,.008,r);
      col=mix(col,vec3(.65,.86,1.),ping*max(ring*.77,dotMarker*.9));
      float vig=1.-.095*sat(dot(uv-.5,uv-.5)*2.);
      col*=vig*mix(ease(t,0.,.045),1.,cover);
      gl_FragColor=vec4(col,1.);
    }
  `;
  function event(name,detail={}){document.dispatchEvent(new CustomEvent('coreboot:'+name,{detail}));}
  function getRefs(){
    const q=id=>document.getElementById(id);
    const boot=q('core-boot'),canvas=q('core-boot-canvas');
    return boot&&canvas?{boot,canvas,phase:q('core-boot-phase'),detail:q('core-boot-detail'),progress:q('core-boot-progress'),percent:q('core-boot-percent'),pause:q('core-boot-pause'),skip:q('core-boot-skip')}:null;
  }
  function label(t){
    let i=0;phases.forEach((p,k)=>{if(t>=p.at)i=k;});
    if(i!==state.phase){state.phase=i;const r=state.refs,p=phases[i];r.phase.textContent=p.title;r.detail.textContent=p.detail;r.boot.dataset.phase=String(i);}
    const value=Math.min(100,Math.floor(clamp(t)*100));
    if(state.refs.progress)state.refs.progress.style.width=value+'%';
    if(state.refs.percent)state.refs.percent.textContent=String(value).padStart(2,'0')+'%';
    // A CSS transition softens the handoff even for fallback video.
    state.refs.boot.style.setProperty('--boot-scene-fade',String(Math.max(0,1-Math.pow(Math.max(0,(t-.88)/.12),2))));
  }
  function shader(gl,type,source){
    const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const err=gl.getShaderInfoLog(s);gl.deleteShader(s);throw new Error(err||'Shader compilation failed');}return s;
  }
  function newRenderer(canvas){
    let gl;
    try{gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false,powerPreference:'high-performance'});}catch(e){return null;}
    if(!gl)return null;
    let p,vs,fs,b;
    try{
      vs=shader(gl,gl.VERTEX_SHADER,vert);fs=shader(gl,gl.FRAGMENT_SHADER,frag);
      p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p)||'Program link failed');
      gl.useProgram(p);b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      const a=gl.getAttribLocation(p,'aPosition');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
    }catch(e){if(p)gl.deleteProgram(p);if(b)gl.deleteBuffer(b);if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);return null;}
    gl.deleteShader(vs);gl.deleteShader(fs);
    const renderer={gl,p,b,tex:[],loaded:0,failed:false,disposed:false,images:[],resolution:gl.getUniformLocation(p,'uResolution'),time:gl.getUniformLocation(p,'uTime')};
    function fail(){
      if(renderer.disposed||state.renderer!==renderer||!state.active)return;
      renderer.failed=true;switchFallback();
    }
    const load=(src,unit,uniform)=>{
      const tex=gl.createTexture();renderer.tex.push(tex);
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      // A 1x1 initial texture avoids sampling an incomplete GPU texture.
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
      gl.uniform1i(gl.getUniformLocation(p,uniform),unit);
      const img=new Image();renderer.images.push(img);
      img.onload=()=>{
        if(renderer.disposed||state.renderer!==renderer||!state.active)return;
        try{
          gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
          let bitmap=img;
          const max=gl.getParameter(gl.MAX_TEXTURE_SIZE);
          if(max&&img.width>max){
            const temp=document.createElement('canvas');temp.width=max;temp.height=Math.round(img.height*max/img.width);
            const ctx=temp.getContext('2d');if(!ctx)throw new Error('Texture reduction unavailable');
            ctx.drawImage(img,0,0,temp.width,temp.height);bitmap=temp;
          }
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
          if(gl.getError()!==gl.NO_ERROR)throw new Error('GPU texture upload');
          renderer.loaded++;
          if(renderer.loaded===2){renderer.ready=true;state.refs.boot.classList.add('earth-visual-ready');state.refs.canvas.hidden=false;draw(clamp(state.elapsed/state.duration));}
        }catch(e){fail();}
      };
      img.onerror=fail;img.src=src;
    };
    renderer.initialize=()=>{load(ASSETS.surface,0,'uSurface');load(ASSETS.clouds,1,'uClouds');};
    renderer.destroy=()=>{
      renderer.disposed=true;
      renderer.images.forEach(img=>{img.onload=img.onerror=null;});
      renderer.tex.forEach(t=>gl.deleteTexture(t));gl.deleteBuffer(b);gl.deleteProgram(p);
    };
    return renderer;
  }
  function draw(t){
    const r=state.renderer;
    if(r?.ready&&!r.failed&&!r.disposed){
      try{
        const gl=r.gl;
        gl.viewport(0,0,state.refs.canvas.width,state.refs.canvas.height);
        gl.useProgram(r.p);gl.uniform2f(r.resolution,state.refs.canvas.width,state.refs.canvas.height);gl.uniform1f(r.time,t);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      }catch(e){switchFallback();}
    }
  }
  function resize(){
    if(!state.active||!state.refs)return;
    try{
      const c=state.refs.canvas,rect=c.getBoundingClientRect();
      const w=Math.max(1,rect.width||window.innerWidth),h=Math.max(1,rect.height||window.innerHeight);
      const mobile=w<700;
      const maxPixels=mobile?1900000:3200000;
      const dpr=Math.min(window.devicePixelRatio||1,mobile?1.45:1.65,Math.sqrt(maxPixels/(w*h)));
      if(w===state.width&&h===state.height&&Math.abs(dpr-state.dpr)<.01)return;
      state.width=w;state.height=h;state.dpr=dpr;
      c.width=Math.max(1,Math.round(w*dpr));c.height=Math.max(1,Math.round(h*dpr));draw(clamp(state.elapsed/state.duration));
    }catch(e){switchFallback();}
  }
  function videoSync(){
    const v=state.video;if(!v)return;
    try{
      const target=clamp(state.elapsed/state.duration)*14.5;
      if(v.readyState&&Math.abs((v.currentTime||0)-target)>.34)v.currentTime=target;
      v.playbackRate=14500/state.duration;
      if(state.paused||state.visibilityPaused||!state.active){v.pause();return;}
      const play=v.play();if(play&&play.catch)play.catch(()=>{if(state.video===v){v.hidden=true;state.refs?.boot.classList.remove('earth-visual-ready');state.refs?.boot.classList.add('earth-poster-only');}});
    }catch(e){v.hidden=true;state.refs?.boot.classList.remove('earth-visual-ready');state.refs?.boot.classList.add('earth-poster-only');}
  }
  function switchFallback(){
    if(!state.active||!state.refs)return;
    state.renderer?.destroy?.();state.renderer=null;
    state.refs.canvas.hidden=true;state.refs.boot.classList.remove('earth-visual-ready');
    state.refs.boot.dataset.renderer='compatibility';
    if(state.video)return;
    // A local silent pre-rendered 3D sequence, same camera path and textures
    // as the live shader. If the codec also fails, an actual rendered poster
    // remains visible and gently scales while the normal sequence continues.
    try{
      const v=document.createElement('video');
      v.className='core-boot-video';v.muted=true;v.defaultMuted=true;v.playsInline=true;v.preload='auto';v.src=ASSETS.movie;v.poster=ASSETS.hero;v.setAttribute('aria-hidden','true');
      v.addEventListener('loadedmetadata',()=>{if(state.video===v)videoSync();});
      v.addEventListener('playing',()=>{if(state.video===v){v.hidden=false;state.refs.boot.classList.remove('earth-poster-only');state.refs.boot.classList.add('earth-visual-ready');}});
      v.addEventListener('error',()=>{if(state.video===v){v.hidden=true;state.refs?.boot.classList.remove('earth-visual-ready');state.refs?.boot.classList.add('earth-poster-only');}});
      state.video=v;state.refs.boot.insertBefore(v,state.refs.canvas);videoSync();
    }catch(e){state.refs.boot.classList.add('earth-poster-only');}
  }
  function contextLost(e){e.preventDefault();switchFallback();}
  function detach(){
    cancelAnimationFrame(state.frame);state.frame=0;
    window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('keydown',keys);
    state.motionQuery?.removeEventListener?.('change',motionChange);state.motionQuery=null;
    state.refs?.canvas.removeEventListener('webglcontextlost',contextLost);
    state.refs?.pause?.removeEventListener('click',togglePause);state.refs?.skip?.removeEventListener('click',skip);
    state.renderer?.destroy?.();state.renderer=null;
    const v=state.video;state.video=null;if(v){try{v.pause();v.removeAttribute('src');v.load();v.remove();}catch(e){v.remove?.();}}
  }
  function restoreFocus(){
    const before=state.previousFocus;state.previousFocus=null;
    if(before&&before!==document.body&&before.isConnected&&typeof before.focus==='function'){
      try{before.focus({preventScroll:true});}catch(e){before.focus();}
    }
  }
  function complete(reason,notify=true){
    if(!state.active)return;
    const callback=state.callback;state.active=false;state.callback=null;detach();
    if(state.refs){state.refs.boot.hidden=true;state.refs.boot.classList.remove('is-paused','earth-poster-only','earth-visual-ready');}
    restoreFocus();
    if(notify){event('finish',{reason});if(typeof callback==='function')callback({reason});}else event('stop');
  }
  function motionChange(e){if(e.matches)complete('reduced-motion');}
  function stop(){complete('stop',false);}
  function skip(){complete('skip');}
  function keys(e){
    if(e.key==='Escape'){e.preventDefault();skip();return;}
    if(e.key!=='Tab'||!state.active)return;
    const b=Array.from(state.refs?.boot.querySelectorAll?.('button:not([disabled])')||[]);if(!b.length)return;
    const f=document.activeElement,first=b[0],last=b[b.length-1];
    if(!b.includes(f)){e.preventDefault();(e.shiftKey?last:first).focus();}
    else if(e.shiftKey&&f===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&f===last){e.preventDefault();first.focus();}
  }
  function togglePause(){
    if(!state.active)return;
    state.paused=!state.paused;state.refs.boot.classList.toggle('is-paused',state.paused);
    if(state.refs.pause){state.refs.pause.textContent=state.paused?'Продолжить':'Пауза';state.refs.pause.setAttribute('aria-pressed',String(state.paused));}
    if(state.paused){cancelAnimationFrame(state.frame);state.frame=0;event('pause',{reason:'manual'});}
    else if(!state.visibilityPaused){state.last=performance.now();event('resume',{reason:'manual'});state.frame=requestAnimationFrame(tick);}
    videoSync();
  }
  function visibility(){
    if(!state.active)return;
    state.visibilityPaused=document.hidden;
    if(state.visibilityPaused){cancelAnimationFrame(state.frame);state.frame=0;if(!state.paused)event('pause',{reason:'visibility'});}
    else if(!state.paused){state.last=performance.now();event('resume',{reason:'visibility'});state.frame=requestAnimationFrame(tick);}
    videoSync();
  }
  function tick(now){
    if(!state.active||state.paused||state.visibilityPaused)return;
    const dt=now-state.last,limit=state.width<700?30:18;
    if(dt>=limit){
      state.elapsed+=dt;state.last=now;const t=clamp(state.elapsed/state.duration);
      try{label(t);draw(t);}catch(e){complete('render-error');return;}
      if(t>=1){complete('complete');return;}
    }
    state.frame=requestAnimationFrame(tick);
  }
  function start(options={}){
    stop();
    const refs=getRefs();if(!refs){options.onComplete?.({reason:'unavailable'});return false;}
    state.refs=refs;state.active=true;state.elapsed=0;state.phase=-1;state.paused=false;state.visibilityPaused=document.hidden;
    state.callback=options.onComplete;state.previousFocus=document.activeElement||null;
    state.duration=Number.isFinite(options.duration)?clamp(options.duration,9000,21000):14500;
    refs.boot.hidden=false;refs.canvas.hidden=true;refs.boot.classList.remove('is-paused','earth-poster-only','earth-visual-ready');
    refs.boot.dataset.phase='0';refs.boot.dataset.renderer='poster';
    refs.boot.setAttribute('role','dialog');refs.boot.setAttribute('aria-modal','true');
    refs.phase?.setAttribute('aria-live','polite');
    if(refs.pause){refs.pause.textContent='Пауза';refs.pause.setAttribute('aria-pressed','false');}
    state.width=state.height=0;
    try{
      label(0);event('start',{duration:state.duration});
      state.motionQuery=window.matchMedia?.('(prefers-reduced-motion: reduce)');
      if(state.motionQuery?.matches){label(1);complete('reduced-motion');return true;}
      // Attach lifecycle controls before attempting GPU work, so a failure
      // cannot strand a fullscreen overlay.
      if(typeof refs.skip?.focus==='function'){try{refs.skip.focus({preventScroll:true});}catch(e){refs.skip.focus();}}
      state.motionQuery?.addEventListener?.('change',motionChange);
      window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);document.addEventListener('keydown',keys);
      refs.canvas.addEventListener('webglcontextlost',contextLost);
      refs.pause?.addEventListener('click',togglePause);refs.skip?.addEventListener('click',skip);
      // Hidden canvas rect is zero. Resize from the viewport, then reveal once
      // textures are ready; CSS shows the pre-rendered poster immediately.
      resize();
      state.renderer=newRenderer(refs.canvas);
      if(state.renderer){
        refs.boot.dataset.renderer='webgl';
        state.renderer.initialize();
      }else switchFallback();
      state.last=performance.now();
      if(!state.visibilityPaused)state.frame=requestAnimationFrame(tick);
    }catch(e){complete('render-error');}
    return true;
  }
  window.CoreBoot=Object.freeze({start,stop});
}());
