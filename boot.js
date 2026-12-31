/* CORE.OS — local cinematic 3D renderer. Canvas 2D perspective projection of
   shaded, depth-sorted geometry. No network, images, sensor or NFC APIs. */
(function () {
  "use strict";
  const TAU = Math.PI * 2;
  const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const ease = (x, a, b) => smooth((x - a) / (b - a));
  const V = (x, y, z) => [x, y, z];
  const add = (a,b) => V(a[0]+b[0],a[1]+b[1],a[2]+b[2]);
  const sub = (a,b) => V(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const mul = (v,s) => V(v[0]*s,v[1]*s,v[2]*s);
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => V(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]);
  const unit = a => mul(a, 1 / (Math.hypot(...a) || 1));
  const rotX = (p,a) => V(p[0],p[1]*Math.cos(a)-p[2]*Math.sin(a),p[1]*Math.sin(a)+p[2]*Math.cos(a));
  const rotY = (p,a) => V(p[0]*Math.cos(a)+p[2]*Math.sin(a),p[1],-p[0]*Math.sin(a)+p[2]*Math.cos(a));
  const rotZ = (p,a) => V(p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a),p[2]);
  const rotate = (p,x,y,z) => rotZ(rotY(rotX(p,x),y),z);
  const METALS = { dark: [40,47,45], graphite: [105,119,112], steel: [175,190,181], chrome: [225,236,224], lime: [199,255,56], amber: [255,189,81] };
  const LIGHT = unit(V(-.55, .85, 1));
  const state = { active:false, elapsed:0, frame:0, paused:false, visibilityPaused:false, last:0, width:0, height:0, dpr:1, callback:null, duration:12000, refs:null, phase:-1, previousFocus:null, motionQuery:null };
  // A face is genuine geometry (not a screen-space image); its material,
  // ring segment and local outward vector are preserved for assembly.
  const meshes = [];
  function face(points, material, offset = V(0,0,0), delay = 0) { return { points, material, offset, delay }; }
  function mesh(faces, offset, delay, tilt, spin, kind) { return { faces, offset, delay, tilt, spin, kind }; }
  function box(x,y,z,material='steel') {
    const pts = [V(-x,-y,-z),V(x,-y,-z),V(x,y,-z),V(-x,y,-z),V(-x,-y,z),V(x,-y,z),V(x,y,z),V(-x,y,z)];
    return [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]].map((f,i)=>face(f.map(k=>pts[k]),i===1?'chrome':i===2?'dark':material));
  }
  // Radially segmented rectangular toroids: 4 solid surfaces, caps and
  // illuminated insets create a machined silhouette and genuine depth.
  function ring(radius,width,depth,segments,tilt,spin,delay,type) {
    const faces=[], gap=.035;
    const point=(r,z,a)=>V(r*Math.cos(a),r*Math.sin(a),z);
    const inner=radius-width/2, outer=radius+width/2;
    for(let i=0;i<segments;i++){
      const a=i*TAU/segments+gap,b=(i+1)*TAU/segments-gap;
      const p=[point(inner,-depth,a),point(outer,-depth,a),point(outer,-depth,b),point(inner,-depth,b),
               point(inner,depth,a),point(outer,depth,a),point(outer,depth,b),point(inner,depth,b)];
      const mid=(a+b)/2, away=V(Math.cos(mid)*1.45,Math.sin(mid)*1.45,(i%2?1:-1)*.46);
      const d=delay+(i%3)*.018;
      [[0,3,2,1],[4,5,6,7],[1,2,6,5],[0,4,7,3],[0,1,5,4],[3,7,6,2]].forEach((idx,k)=>{
        faces.push(face(idx.map(n=>p[n]),k===1?(i%4===0?'chrome':'steel'):k===2?'graphite':k===3?'dark':'graphite',away,d));
      });
      if(i%3!==1){
        const rr=inner+width*.58, w=width*.20;
        const accent=i%8===0&&type===2?'amber':'lime';
        for(const za of [-depth-.014,depth+.014]){
          faces.push(face([point(rr,za,a+.022),point(rr+w,za,a+.022),point(rr+w,za,b-.022),point(rr,za,b-.022)],accent,away,d));
          // slim silver chamfer trace, visible from either side
          faces.push(face([point(outer-width*.08,za,a),point(outer,za,a),point(outer,za,b),point(outer-width*.08,za,b)],'chrome',away,d));
        }
        // emissive stripe is on the outer rim, not only the front surface.
        faces.push(face([point(outer+.012,-depth*.19,a+.02),point(outer+.012,depth*.19,a+.02),point(outer+.012,depth*.19,b-.02),point(outer+.012,-depth*.19,b-.02)],accent,away,d));
      }
    }
    // Fine unbroken rails inside each ring, illuminated only at selected points.
    for(let i=0;i<segments*2;i++){
      const a=i*TAU/(segments*2),b=(i+1)*TAU/(segments*2);
      faces.push(face([point(inner-.08,.025,a),point(inner-.065,.045,a),point(inner-.065,.045,b),point(inner-.08,.025,b)],i%5===0?'lime':'chrome',V(0,0,0),delay));
    }
    return mesh(faces,V(0,0,0),delay,tilt,spin,'ring');
  }
  meshes.push(ring(1.95,.20,.09,20,[.08,.15,0],.15,.24,0));
  meshes.push(ring(1.52,.19,.11,16,[1.14,.36,.2],-.20,.28,1));
  meshes.push(ring(1.16,.18,.12,14,[.45,1.45,-.25],.28,.2,2));
  // Solid central icosahedral reactor, one semitransparent-looking shell
  // (dark facets + bright chamfer lines) surrounding the phosphorescent core.
  const phi=(1+Math.sqrt(5))/2;
  const vertices=[V(-1,phi,0),V(1,phi,0),V(-1,-phi,0),V(1,-phi,0),
                 V(0,-1,phi),V(0,1,phi),V(0,-1,-phi),V(0,1,-phi),
                 V(phi,0,-1),V(phi,0,1),V(-phi,0,-1),V(-phi,0,1)].map(v=>mul(unit(v),.82));
  const tris=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  const coreFaces=[];
  tris.forEach((tri,i)=>{
    const p=tri.map(k=>vertices[k]), center=mul(add(add(p[0],p[1]),p[2]),1/3), normal=unit(center);
    const bordered=p.map(v=>lerpVec(v,center,.07));
    const inset=p.map(v=>lerpVec(v,center,.19));
    coreFaces.push(face(p,i%4===0?'chrome':'steel',mul(normal,1.95),.17+(i%4)*.02));
    coreFaces.push(face(inset,i%3===0?'lime':i%3===1?'graphite':'dark',mul(normal,1.95),.17+(i%4)*.02));
    // chamfer bevel highlighted along one edge
    coreFaces.push(face([p[0],p[1],bordered[1],bordered[0]],'chrome',mul(normal,1.95),.17+(i%4)*.02));
  });
  function lerpVec(a,b,t){return V(lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t));}
  meshes.push(mesh(coreFaces,V(0,0,0),.17,[.45,.1,0],-.27,'core'));
  // Clamp structures on six axes: machined boxes with lime rail LEDs.
  [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach((axis,i)=>{
    const tilt=i<2?[0,0,i===0?-Math.PI/2:Math.PI/2]:i>3?[i===4?Math.PI/2:-Math.PI/2,0,0]:[0,0,i===3?Math.PI:0];
    const offset=mul(axis,1.04);
    const faces=box(.17,.24,.14,'graphite');
    faces.push(face([V(-.065,-.14,.146),V(.065,-.14,.146),V(.065,.14,.146),V(-.065,.14,.146)],'lime'));
    meshes.push(mesh(faces,offset,.24+i*.018,tilt,.0,'clamp'));
  });
  // Deterministic star/data particles in actual 3D positions.
  const particles = Array.from({length:42},(_,i)=>{
    const angle=(i*2.39996323)%TAU, u=((i*17)%41)/41, z=((i*29)%43)/43*2-1, r=2.6+u*2.6, d=Math.sqrt(1-z*z);
    return {v:V(Math.cos(angle)*r*d,Math.sin(angle)*r*d,z*r),speed:.06+(i%5)*.035,i};
  });
  const phases=[
    {at:0,title:'СИГНАЛ ОБНАРУЖЕН',detail:'01 / СИГНАЛ • запуск визуального интерфейса',code:'SIGNAL ROUTING'},
    {at:.16,title:'СБОРКА ЯДРА',detail:'02 / CORE • формирование модулей и геометрии',code:'CORE ASSEMBLY'},
    {at:.42,title:'ИНИЦИАЛИЗАЦИЯ МОДУЛЕЙ',detail:'03 / INDEX • профиль, проекты, навыки, показатели',code:'MODULE INITIALIZATION'},
    {at:.75,title:'ИНТЕРФЕЙС ГОТОВ',detail:'04 / DESKTOP • переход в персональную оболочку',code:'DESKTOP HANDOFF'}
  ];
  function getRefs(){
    const boot=document.getElementById('core-boot'), canvas=document.getElementById('core-boot-canvas');
    if(!boot || !canvas || typeof canvas.getContext!=='function') return null;
    let ctx=null;try{ctx=canvas.getContext("2d",{alpha:false});}catch(error){/* graceful static handoff */}
    return {boot,canvas,ctx,phase:document.getElementById('core-boot-phase'),detail:document.getElementById('core-boot-detail'),progress:document.getElementById('core-boot-progress'),percent:document.getElementById('core-boot-percent'),pause:document.getElementById('core-boot-pause'),skip:document.getElementById('core-boot-skip')};
  }
  function dispatch(type,detail={}){document.dispatchEvent(new CustomEvent('coreboot:'+type,{detail}));}
  function resize(){
    if(!state.refs)return;
    const canvas=state.refs.canvas, rect=canvas.getBoundingClientRect();
    const w=Math.max(1,rect.width||window.innerWidth), h=Math.max(1,rect.height||window.innerHeight);
    const dpr=Math.min(window.devicePixelRatio||1,w<800?1.45:1.65,Math.sqrt(2200000/(w*h)));
    if(w===state.width && h===state.height && Math.abs(dpr-state.dpr)<.01)return;
    state.width=w;state.height=h;state.dpr=dpr;
    canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));
    state.refs.ctx&&state.refs.ctx.setTransform(dpr,0,0,dpr,0,0);
    if(state.active&&(state.paused||state.visibilityPaused))render(clamp(state.elapsed/state.duration));
  }
  function label(t){
    let idx=0;
    phases.forEach((p,i)=>{if(t>=p.at)idx=i;});
    if(idx!==state.phase){
      state.phase=idx;
      const r=state.refs,p=phases[idx];
      if(r.phase)r.phase.textContent=p.title;
      if(r.detail)r.detail.textContent=p.detail;
      r.boot.dataset.phase=String(idx);
    }
    const value=Math.min(100,Math.floor(t*100));
    if(state.refs.progress)state.refs.progress.style.width=value+'%';
    if(state.refs.percent)state.refs.percent.textContent=String(value).padStart(2,'0')+'%';
  }
  function line(ctx,a,b,color,width=1){ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
  function rgba(color,a){return `rgba(${color[0]},${color[1]},${color[2]},${a})`;}
  function background(ctx,w,h,t,cx,cy){
    ctx.fillStyle='#060807';ctx.fillRect(0,0,w,h);
    const halo=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.min(w,h)*.67);
    halo.addColorStop(0,'#252c20');halo.addColorStop(.34,'#10150f');halo.addColorStop(1,'#060807');
    ctx.fillStyle=halo;ctx.fillRect(0,0,w,h);
    // Sparse drafting grid and horizon lines give a fixed camera frame.
    const spacing=Math.max(43,Math.min(w,h)*.075);
    ctx.lineWidth=1;ctx.strokeStyle='rgba(201,213,201,.045)';
    ctx.beginPath();
    for(let x=cx%spacing;x<w;x+=spacing){ctx.moveTo(x,0);ctx.lineTo(x,h);}
    for(let y=cy%spacing;y<h;y+=spacing){ctx.moveTo(0,y);ctx.lineTo(w,y);}
    ctx.stroke();
    const gridY=cy+Math.min(w,h)*.26;
    ctx.strokeStyle='rgba(199,255,56,.12)';ctx.beginPath();
    for(let i=-7;i<=7;i++){ctx.moveTo(cx+i*spacing*.22,gridY);ctx.lineTo(cx+i*spacing*1.3,h);}
    for(let j=0;j<7;j++){const y=gridY+(h-gridY)*(j*j/49);ctx.moveTo(0,y);ctx.lineTo(w,y);}
    ctx.stroke();
    // A measured pulse on the opening signal. No flashing/strobing.
    const pulse=ease(t,0,.16);
    if(t<.20){
      const r=lerp(6,Math.min(w,h)*.41,pulse);
      ctx.strokeStyle='rgba(199,255,56,'+(1-pulse)*.76+')';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.stroke();
      ctx.strokeStyle='rgba(231,238,227,'+(1-pulse)*.33+')';ctx.beginPath();ctx.arc(cx,cy,r*.68,0,TAU);ctx.stroke();
      ctx.fillStyle='#c7ff38';ctx.beginPath();ctx.arc(cx,cy,2+3*(1-pulse),0,TAU);ctx.fill();
    }
    // Peripheral timeline details for large displays.
    const margin=Math.max(18,w*.045), top=h*.27, length=Math.min(115,w*.15);
    ctx.strokeStyle='rgba(226,235,223,.24)';ctx.lineWidth=1;
    [[margin,top,1,1],[w-margin,top,-1,1],[margin,h*.71,1,-1],[w-margin,h*.71,-1,-1]].forEach(([x,y,a,b])=>{
      ctx.beginPath();ctx.moveTo(x,y+b*27);ctx.lineTo(x,y);ctx.lineTo(x+a*length,y);ctx.stroke();
    });
  }
  function render(t){
    const r=state.refs, ctx=r&&r.ctx;
    if(!ctx)return;
    const w=state.width,h=state.height,mobile=w<700;
    const cx=w*.5,cy=h*(mobile?.41:.43);
    background(ctx,w,h,t,cx,cy);
    const visible=ease(t,.06,.23);
    let cam=lerp(8.8,6.25,ease(t,.10,.42));
    cam=lerp(cam,7.1,ease(t,.50,.78));
    cam=lerp(cam,4.2,ease(t,.78,1));
    const focal=Math.min(w,h)*(mobile?.88:.97);
    const yaw=-.5+t*4.7+Math.sin(t*TAU)*.24, pitch=.26+Math.sin(t*TAU*1.2)*.38, roll=Math.sin(t*5)*.12;
    const camera=(p)=>rotate(p,pitch,yaw,roll);
    const project=(p)=>{const z=cam-p[2];return z<.55?null:[cx+p[0]*focal/z,cy-p[1]*focal/z,z];};
    // Underlay scale/reticle measures orbit, remains screen space by design.
    const reticle=Math.min(w,h)*(.275+.08*ease(t,.15,.6));
    ctx.globalAlpha=visible*.75;
    ctx.strokeStyle='rgba(199,255,56,.3)';ctx.lineWidth=1;ctx.setLineDash([7,11]);ctx.beginPath();ctx.arc(cx,cy,reticle,0,TAU);ctx.stroke();ctx.setLineDash([]);
    for(let i=0;i<48;i++){
      const a=i*TAU/48, rr=reticle+6, L=i%4===0?12:4;
      line(ctx,[cx+Math.cos(a)*rr,cy+Math.sin(a)*rr],[cx+Math.cos(a)*(rr+L),cy+Math.sin(a)*(rr+L)],i%4===0?'rgba(199,255,56,.45)':'rgba(173,184,171,.22)');
    }
    ctx.globalAlpha=1;
    // Dark scattering around the object; deterministic particle paths.
    for(const p of particles){
      let pos=camera(rotY(p.v,t*p.speed*TAU));
      pos=mul(pos,lerp(1.55,.92,ease(t,.12,.55)));
      const q=project(pos);if(!q)continue;
      const size=clamp(focal/q[2]*.008,1,3.2);
      ctx.fillStyle=p.i%5===0?`rgba(199,255,56,${visible*.48})`:`rgba(224,233,223,${visible*.25})`;
      ctx.fillRect(q[0],q[1],size,size);
    }
    // Assemble each part from its outward position. Ring local rotation and
    // global camera rotation are independent, so the camera orbit shows
    // actual near/far surfaces and the modules interpenetrate in perspective.
    const renderFaces=[];
    for(const m of meshes){
      for(const f of m.faces){
        const assembly=ease(t,m.delay+f.delay*.20,.48+f.delay*.12);
        const localScale=lerp(.83,1,assembly);
        const offset=mul(f.offset,(1-assembly)*1.50);
        let origin=m.offset;
        if(m.kind==='clamp')origin=mul(origin,lerp(3.3,1,assembly));
        const points=f.points.map(p=>{
          let local=add(mul(p,localScale),offset);
          local=rotate(local,m.tilt[0],m.tilt[1],m.tilt[2]+t*m.spin*TAU);
          return camera(add(local,origin));
        });
        const q=points.map(project);if(q.some(v=>!v))continue;
        const normal=unit(cross(sub(points[1],points[0]),sub(points[2],points[0])));
        const depth=q.reduce((s,v)=>s+v[2],0)/q.length;
        const lit=Math.abs(dot(normal,LIGHT));
        const facing=Math.abs(normal[2]);
        renderFaces.push({q,depth,lit,facing,material:f.material,assembly});
      }
    }
    renderFaces.sort((a,b)=>b.depth-a.depth);
    ctx.globalAlpha=visible;
    for(const f of renderFaces){
      const pts=f.q, base=METALS[f.material], emissive=f.material==='lime'||f.material==='amber';
      const shade=emissive?(.85+.15*f.lit):(.54+.54*f.lit);
      const c=base.map(x=>Math.round(clamp(x*shade+12*f.facing,0,255)));
      ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);pts.slice(1).forEach(p=>ctx.lineTo(p[0],p[1]));ctx.closePath();
      ctx.fillStyle=rgba(c,emissive?.95:1);ctx.fill();
      ctx.strokeStyle=emissive?'rgba(223,255,155,.32)':f.material==='chrome'?'rgba(229,243,223,.38)':'rgba(8,13,9,.56)';ctx.lineWidth=emissive?.65:.6;ctx.stroke();
    }
    ctx.globalAlpha=1;
    // Sweeping scanline intersects the core during module initialization.
    if(t>.43&&t<.72){
      const p=(t-.43)/.29, yy=cy+(p-.5)*reticle*2;
      const g=ctx.createLinearGradient(cx-reticle*1.2,0,cx+reticle*1.2,0);
      g.addColorStop(0,'rgba(199,255,56,0)');g.addColorStop(.5,'rgba(199,255,56,.7)');g.addColorStop(1,'rgba(199,255,56,0)');
      ctx.strokeStyle=g;ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(cx-reticle*1.2,yy);ctx.lineTo(cx+reticle*1.2,yy);ctx.stroke();
    }
    // In the last phase the virtual camera passes toward the center; expanding
    // outlines hand off to the real website. Never block interaction thereafter.
    if(t>.76){
      const p=ease(t,.76,1), radius=lerp(reticle*.55,Math.max(w,h),p);
      ctx.strokeStyle=`rgba(199,255,56,${(1-p)*.65})`;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(cx,cy,radius,0,TAU);ctx.stroke();
      if(t>.91){ctx.fillStyle=`rgba(6,8,7,${ease(t,.91,1)*.92})`;ctx.fillRect(0,0,w,h);}
    }
    // Readable non-interactive 3D annotation labels on desktop only.
    if(!mobile&&t>.37&&t<.86){
      const a=visible*(1-ease(t,.75,.86));
      ctx.globalAlpha=a;
      ctx.font=`600 ${Math.max(13,Math.min(18,w*.011))}px ui-monospace, monospace`;
      ctx.fillStyle='#dbe4d9';ctx.textBaseline='middle';
      const labels=[['CORE / 01',cx-reticle*.78,cy-reticle*.6,-1],['SYSTEM / 02',cx+reticle*.78,cy+reticle*.40,1],['INDEX / 03',cx+reticle*.69,cy-reticle*.77,1]];
      labels.forEach(([txt,x,y,d],i)=>{
        const offset=w*.12*d;
        line(ctx,[x,y],[x+offset*.48,y+i*3], 'rgba(199,255,56,.52)');
        line(ctx,[x+offset*.48,y+i*3],[x+offset,y+i*3],'rgba(199,255,56,.52)');
        ctx.textAlign=d>0?'left':'right';ctx.fillText(txt,x+offset+8*d,y+i*3);
        ctx.fillStyle='#c7ff38';ctx.fillRect(x-2,y-2,4,4);ctx.fillStyle='#dbe4d9';
      });
      ctx.globalAlpha=1;ctx.textAlign='left';
    }
  }
  function detach(){
    cancelAnimationFrame(state.frame);state.frame=0;
    window.removeEventListener('resize',resize);
    document.removeEventListener('visibilitychange',visibility);
    document.removeEventListener('keydown',keys);
    state.motionQuery?.removeEventListener?.('change',motionChange);state.motionQuery=null;
    if(state.refs?.pause)state.refs.pause.removeEventListener('click',togglePause);
    if(state.refs?.skip)state.refs.skip.removeEventListener('click',skip);
  }
  function restoreFocus(){
    const before=state.previousFocus;state.previousFocus=null;
    if(before&&before!==document.body&&before.isConnected&&typeof before.focus==='function'){
      try{before.focus({preventScroll:true});}catch(e){before.focus();}
    }
  }
  function motionChange(e){if(e.matches)finish('reduced-motion');}
  function finish(reason){
    if(!state.active)return;
    const callback=state.callback;
    state.active=false;state.callback=null;detach();
    if(state.refs){state.refs.boot.hidden=true;state.refs.boot.classList.remove('is-paused');}
    restoreFocus();dispatch('finish',{reason});
    if(typeof callback==='function')callback({reason});
  }
  function stop(){
    if(!state.active)return;
    state.active=false;state.callback=null;detach();
    if(state.refs){state.refs.boot.hidden=true;state.refs.boot.classList.remove('is-paused');}
    restoreFocus();dispatch('stop');
  }
  function skip(){finish('skip');}
  function keys(e){
    if(e.key==='Escape'){e.preventDefault();skip();return;}
    if(e.key!=='Tab'||!state.active)return;
    const buttons=Array.from(state.refs?.boot.querySelectorAll?.('button:not([disabled])')||[]);
    if(!buttons.length)return;
    const focus=document.activeElement, first=buttons[0],last=buttons[buttons.length-1];
    if(!buttons.includes(focus)){e.preventDefault();(e.shiftKey?last:first).focus();}
    else if(e.shiftKey&&focus===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&focus===last){e.preventDefault();first.focus();}
  }
  function togglePause(){
    if(!state.active)return;
    state.paused=!state.paused;
    state.refs?.boot.classList.toggle('is-paused',state.paused);
    if(state.refs?.pause){state.refs.pause.textContent=state.paused?'Продолжить':'Пауза';state.refs.pause.setAttribute('aria-pressed',String(state.paused));}
    if(state.paused){cancelAnimationFrame(state.frame);state.frame=0;dispatch('pause',{reason:'manual'});}
    else if(!state.visibilityPaused){state.last=performance.now();dispatch('resume',{reason:'manual'});state.frame=requestAnimationFrame(tick);}
  }
  function visibility(){
    if(!state.active)return;
    state.visibilityPaused=document.hidden;
    if(state.visibilityPaused){cancelAnimationFrame(state.frame);state.frame=0;if(!state.paused)dispatch('pause',{reason:'visibility'});}
    else if(!state.paused){state.last=performance.now();dispatch('resume',{reason:'visibility'});state.frame=requestAnimationFrame(tick);}
  }
  function tick(now){
    if(!state.active||state.paused||state.visibilityPaused)return;
    // Skip some frames on high-refresh/low-power screens. Elapsed remains
    // wall-clock based while the tab is visible, independent of rendering.
    const dt=now-state.last;
    const limit=state.width<700?26:16;
    if(dt>=limit){
      state.elapsed+=dt;state.last=now;
      const t=clamp(state.elapsed/state.duration);
      label(t);render(t);
      if(t>=1){finish('complete');return;}
    }
    state.frame=requestAnimationFrame(tick);
  }
  function start(options={}){
    stop();
    const refs=getRefs();
    if(!refs){if(typeof options.onComplete==='function')options.onComplete({reason:'unavailable'});return false;}
    state.refs=refs;state.active=true;state.elapsed=0;state.phase=-1;state.paused=false;state.visibilityPaused=document.hidden;
    state.callback=options.onComplete;state.previousFocus=document.activeElement||null;
    state.duration=Number.isFinite(options.duration)?clamp(options.duration,8500,20000):(window.innerWidth<700?9800:12000);
    refs.boot.hidden=false;refs.boot.classList.remove('is-paused');
    refs.boot.dataset.phase='0';
    refs.boot.setAttribute('role','dialog');refs.boot.setAttribute('aria-modal','true');
    refs.phase?.setAttribute('aria-live','polite');
    if(refs.pause){refs.pause.textContent='Пауза';refs.pause.setAttribute('aria-pressed','false');}
    state.width=state.height=0;
    resize();label(0);dispatch('start',{duration:state.duration});
    state.motionQuery=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if(state.motionQuery?.matches||!refs.ctx){
      label(1);
      if(refs.ctx)render(.58);
      finish('reduced-motion');
      return true;
    }
    render(0);
    if(typeof refs.skip?.focus==='function'){try{refs.skip.focus({preventScroll:true});}catch(e){refs.skip.focus();}}
    state.motionQuery?.addEventListener?.('change',motionChange);
    window.addEventListener('resize',resize);
    document.addEventListener('visibilitychange',visibility);
    document.addEventListener('keydown',keys);
    refs.pause?.addEventListener('click',togglePause);refs.skip?.addEventListener('click',skip);
    state.last=performance.now();
    if(!state.visibilityPaused)state.frame=requestAnimationFrame(tick);
    return true;
  }
  window.CoreBoot=Object.freeze({start,stop});
}());
