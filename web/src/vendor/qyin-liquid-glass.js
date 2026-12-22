
/*!
MIT License

Copyright (c) 2026 Qyin24

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
(function(global) {
  'use strict';
  if (global.QyinGlass?.version === '3.0.0') return;
  const all = new Set(), byNode = new WeakMap();
  const media = s => global.matchMedia(s);
  const reduce = media('(prefers-reduced-motion: reduce)'), night = media('(prefers-color-scheme: dark)');
  const clamp = (v,a=0,b=1) => Math.min(b,Math.max(a,v));
  const node = x => typeof x==='string' ? document.querySelector(x) : x;
  const off = el => !!el.closest('[inert],[aria-disabled="true"]') || el.matches(':disabled');
  const defaults = {tabMode:'smooth',tabIconScale:1.18,tabTextScale:1.08,tabMask:true,tabAccent:true,contentMotion:'auto', reflection:'soft', appearance:'persistent', quality:'auto', theme:'auto',
    shine:1,ambient:true,glint:true,nesting:"blend",damping:1,thickness:1, refraction:1, frost:1, opacity:1, elasticity:1, follow:1, stretch:1, release:1};
  const localSource=Symbol('local backdrop');
  let settings = {};
  function resolve(type, options) {
    const cfg={...defaults,material:type==="surface"?.82:null}, layers=[settings,settings.components?.[type],options].filter(Boolean);
    const theme=options.theme || settings.components?.[type]?.theme || settings.theme || 'auto';
    const dark=theme==='auto'?night.matches:theme==='dark';
    // An undefined override resumes inheritance, including the active theme.
    for(const layer of layers) {
      for(const src of [layer,layer[dark?'dark':'light']]) {
        if(src)for(const key of Object.keys(src))
          if(key!=='__proto__' && src[key]!==undefined){
            cfg[key]=src[key];
            if(key==='backdrop'&&layer!==settings)cfg[localSource]=true;
          }
      }
    }
    for (const k of ['shine','thickness','refraction','frost','opacity','elasticity','follow','stretch','release'])
      cfg[k]=Number.isFinite(+cfg[k]) ? clamp(+cfg[k],k==='release'||k==='follow'?.35:0,2) : 1;
    for(const key of ['clarity','smoothing'])cfg[key]=Number.isFinite(cfg[key])?clamp(cfg[key]):0;
    if(type==='tabs'){
      cfg.tabIconScale=Number.isFinite(cfg.tabIconScale)?clamp(cfg.tabIconScale,1,1.2):1.18;
      cfg.tabTextScale=Number.isFinite(cfg.tabTextScale)?clamp(cfg.tabTextScale,1,1.15):1.08;
    }
    if(cfg.material!=null)cfg.material=Number.isFinite(cfg.material)?clamp(cfg.material):null;
    cfg.damping=Number.isFinite(cfg.damping)?clamp(cfg.damping,.65,1.5):1;
    cfg.reduced=reduce.matches || !!cfg.reduceMotion;
    return cfg;
  }

  class Spring {
    constructor(x=0,k=28,z=.78){this.reset(x);this.tune(k,z)}
    reset(x){this.x=this.t=x;this.v=0}
    tune(k,z){this.k=k;this.z=z}
    step(dt,damping=1){
      this.v+=dt*((this.t-this.x)*this.k*this.k-2*this.k*this.z*damping*this.v);
      this.x+=this.v*dt;
    }
    settle(){
      if(Math.abs(this.t-this.x)+Math.abs(this.v)*.02<.00065){this.reset(this.t);return false}
      return true;
    }
  }
  class Press {
    constructor(make) {
      this.p=make();this.x=make(0,37);this.y=make(0,37);this.wave=make(0,32,.325);
    }
    touch(reduced) {
      this.wait=false;this.p.tune(28,.78);this.p.t=1;
      if(!reduced)this.wave.v=clamp(this.wave.v+46,23,48);
    }
    move(dx,dy,width,cfg){
      for(const [a,d] of [[this.x,dx],[this.y,dy]]){
        a.tune(37*cfg.follow,.78);
        a.t=cfg.reduced?0:.19*Math.tanh(2.4*d/Math.max(1,width));
      }
    }
    lift(tap,cfg){
      this.wait=tap&&!cfg.reduced;
      if(!this.wait){this.p.tune(28/cfg.release,.78);this.p.t=0}
      this.x.t=this.y.t=0;
    }
    step(cfg){
      if(this.wait&&(this.p.x>=.71||cfg.reduced)){
        this.wait=false;this.p.t=0;this.p.tune(20/cfg.release,.59);
        this.wave.v=Math.max(-41,this.wave.v-19);
      }
    }
    geometry(cfg,play=false){
      const a=cfg.reduced?0:this.p.x,x=this.x.x,y=this.y.x;
      const pulse=cfg.reduced?0:clamp(this.wave.x,-.95,.99)*(1-clamp(Math.hypot(x,y)*8));
      const e=(play?.063:.078)*pulse*cfg.elasticity;
      return {a,x,y,pulse,sx:1+.105*a+(.44*Math.abs(x)-.16*Math.abs(y))*cfg.stretch+e,
        sy:1+.105*a+(.44*Math.abs(y)-.16*Math.abs(x))*cfg.stretch-e,mark:1+.058*a-.013*pulse};
    }
  }

  // A quiet screen never starts a timer. Use sustained frame pressure, not a
  // single dropped frame. The host can supply its actual display rate.
  class Quality {
    constructor(){this.reset()}
    reset(){this.level=(global.navigator?.deviceMemory<=2||global.navigator?.hardwareConcurrency<=2)?1:0;this.bad=this.good=this.cooldown=0;this.period=1000/60;this.samples=[];this.probe=this.retry=0}
    get tier(){return ['high','standard','light'][this.level]}
    rest(){
      if(!this.level)return false;
      this.level--;this.bad=this.good=this.cooldown=this.probe=this.retry=0;
      return true;
    }
    sample(ms,hz,recover=true){
      if(!Number.isFinite(ms)||ms<4||ms>300){this.bad=this.good=0;return false}
      if(hz>=24&&hz<=240)this.period=1000/hz;
      else if(ms>=4){
        this.samples.push(ms);
        if(this.samples.length===16){
          const fast=this.samples.sort((a,b)=>a-b)[4];
          if(fast<this.period*.91)this.period=Math.max(1000/240,fast);
          this.samples.length=0;
        }
      }
      const slow=ms>1.43*this.period;
      this.bad=slow?this.bad+1:Math.max(0,this.bad-2);
      this.good=slow||!recover?0:this.good+1;
      if(this.probe)this.probe--;
      if(this.cooldown>0){this.cooldown--;return false}
      const step=this.bad>=10 && this.level<2?1:this.good>=180+this.retry&&this.level>0?-1:0;
      if(!step)return false;
      // A failed promotion on a continuous workload needs a longer stable window.
      this.retry=step>0&&this.probe?Math.min(2700,720+2*this.retry):0;
      this.probe=step<0?120:0;
      this.level+=step;this.bad=this.good=0;this.cooldown=step<0?48:24;
      return true;
    }
  }
  const auto=new Quality();
  let frameId=0,queue=null;
  function radius(el,cfg,kind,w,h){
    let radii=cfg.radius;
    if(radii==null){
      if(kind!=='panel'&&kind!=='button')return null;
      const cs=getComputedStyle(el);
      radii=['TopLeft','TopRight','BottomRight','BottomLeft'].map(c=>{
        const s=cs['border'+c+'Radius'];
        return parseFloat(s)*(s.includes('%')?Math.min(w,h)*.01:1)||0;
      });
      if(kind==='button'&&radii.every(n=>n===0))return null;
    }
    const r=Array.isArray(radii)?radii:[radii,radii,radii,radii];
    if(r.length!==4||r.some(n=>!Number.isFinite(n)))return null;
    const a=r.map(n=>Math.max(0,n));
    const scale=Math.min(1,w/(a[0]+a[1]||1),w/(a[3]+a[2]||1),h/(a[0]+a[3]||1),h/(a[1]+a[2]||1));
    return a.map(v=>v*scale);
  }
  // Radial contour of the same field as the shader.
  function contour(w,h,radii,s){
    const points=[];
    for(let i=0;i<4;i++){
      const r=radii[i],x=i===0||i===3?r:w-r,y=i<2?r:h-r;
      for(let j=0;j<=20;j++){
        const a=Math.PI*(1+i/2+j/40),dx=Math.cos(a),dy=Math.sin(a);
        const length=r/(1-s+s*Math.sqrt(Math.sqrt(dx**4+dy**4)));
        points.push((x+dx*length).toFixed(2)+'px '+(y+dy*length).toFixed(2)+'px');
      }
    }
    return 'polygon('+points.join(',')+')';
  }
  // Sample only the marked label, before refraction. Never read the output GPU surface.
  function labelGuard(el,wake){
    const shield=document.createElement('span'),tiny=document.createElement('canvas');
    tiny.width=5;tiny.height=3;shield.className='qg-read';el.append(shield);
    const reader=tiny.getContext('2d',{willReadFrequently:true});
    let last=-Infinity,guard=0,timer;
    return {remove:()=>{clearTimeout(timer);shield.remove()},update(cfg){
      const [l,t,r,b]=cfg.readZone;
      shield.style.inset=[t,1-r,1-b,l].map(x=>x*100+'%').join(' ');
      function set(alpha){
        shield.style.setProperty('--qg-under','rgb('+(cfg.darkInk?'255 255 255':'0 0 0')+' / '+alpha+')');
      }
      cfg.sampleLabel=(src,x,y,sw,sh)=>{
        const now=performance.now();
        if(now-last>=150){
          clearTimeout(timer);timer=null;last=now;
          reader.drawImage(src,x+l*sw,y+t*sh,(r-l)*sw,(b-t)*sh,0,0,5,3);
          const data=reader.getImageData(0,0,5,3).data;
          let lo=1,hi=0;
          for(let i=0;i<data.length;i+=4){
            const lum=(.213*data[i]+.715*data[i+1]+.072*data[i+2])/255;
            lo=Math.min(lo,lum);hi=Math.max(hi,lum);
          }
          const risk=(cfg.darkInk?1-lo:hi)+.22*(hi-lo);
          const next=clamp((risk-.33)*1.12,.08,.68);
          if(Math.abs(guard-next)>.045)guard=next;
        }else if(!timer){
          timer=setTimeout(()=>{timer=null;wake()},Math.ceil(155-now+last));
        }
        set(guard);
      };
      return ()=>{last=-Infinity;set(.62)};
    }};
  }
  function parentSurface(el){
    return byNode.get(el.parentElement?.closest('.qg-surface'));
  }

  function refreshChildren(el){
    for(const child of all)if(child.el!==el&&el.contains(child.el))child.refresh();
  }

  // Only running instances schedule frames. Idle lenses redraw on explicit background changes.
  let scrollFrame=-10,restTimer=0,restPending=false;
  function scheduleRest(){
    if(!restPending||!all.size||document.hidden)return;
    clearTimeout(restTimer);
    // The still image may regain detail in two single draws. Never poll an idle page.
    restTimer=setTimeout(()=>{
      restTimer=0;
      if(ticks.size||activeFrame!==null||!all.size||document.hidden)return;
      if(auto.rest()){restPending=auto.level>0;redraw()}
    },560);
  }
  const redraw=event=>{
    if(event?.type==='scroll')scrollFrame=frameId;
    for(const entry of all){
      if(event?.type==='scroll')entry.scrollOwner?.(event.target);
      if(event?.type==='scroll'&&entry.type==='tabs')entry.reposition();
      else entry.refresh()
    }
  };
  // Use one frame timestamp for neighboring controls, including re-grabs during release.
  const ticks=new Set();
  let raf=0,previous=null,activeFrame=null,attached=false;
  function request(fn){
    ticks.add(fn);
    if(!raf)raf=requestAnimationFrame(run);
  }
  function run(time){
    raf=0;
    // Scroll/resize can request one new draw each display frame without a running spring.
    // Wait for scrolling, drags and springs to stop before restoring static detail.
    if(!ticks.size){activeFrame=null;scheduleRest();return}
    frameId++;
    let adaptive=false;
    for(const tick of ticks)if(tick.adaptive()){adaptive=true;break}
    if(adaptive&&activeFrame!==null && auto.sample(time-activeFrame,settings.refreshRate,frameId-scrollFrame>3)){
      restPending=auto.level>0;
      redraw();
    }
    activeFrame=adaptive?time:null;
    const dt=previous===null?.01:clamp((time-previous)*.001,0,.04);
    previous=time;
    const batch=Array.from(ticks);ticks.clear();
    // Delay simple image lenses until all their screen bounds are known. Custom painters
    // still run in place and never share a texture with a different host.
    queue=batch.length>=4&&q.optics?.batch?[]:null;
    try{for(const tick of batch)tick(dt)}
    finally{
      const list=queue;queue=null;
      if(list?.length)q.optics?.batch(list);
    }
    if(!ticks.size){
      previous=null;
      if(all.size&&!raf)raf=requestAnimationFrame(run);
    }
  }
  let signal,mediaSize;
  function watch(enabled) {
    if(enabled===attached)return;
    attached=enabled;
    // Some embedded engines update CSS without firing a MediaQueryList change.
    // A single hidden size signal tracks both media queries without idle polling.
    if(enabled && global.ResizeObserver && document.body){
      signal=document.createElement('span');
      signal.className='qg-media-signal';
      signal.setAttribute('aria-hidden','true');
      document.body.append(signal);
      let dark=night.matches,quiet=reduce.matches;
      mediaSize=new ResizeObserver(()=>{
        if(dark===night.matches && quiet===reduce.matches)return;
        dark=night.matches;quiet=reduce.matches;redraw();
      });
      mediaSize.observe(signal);
    }else if(!enabled){
      mediaSize?.disconnect();signal?.remove();mediaSize=signal=null;
    }
    for(const [target,type] of [[global,'resize'],[global,'pageshow'],[document,'visibilitychange'],[document,'scroll'],[night,'change'],[reduce,'change']])
      target[enabled?'addEventListener':'removeEventListener'](type,redraw,true);
  }
  // A source owns at most one frame callback. Only its visible consumers wake.
  // The producer publishes a completed scene, never a copy of the composed UI.
  const feeds=new WeakMap();
  function feed(source,type,limit=0){
    const clients=new Set();
    let time=-Infinity,state=limit?'missing':'ready',timer,revision=0,stopped=false;
    const wake=()=>{if(!q.optics?.unavailable)for(const m of clients)m.wake()};
    function check(){
      timer=undefined;
      if(state!=='live'||!clients.size)return;
      const left=limit-(performance.now()-time);
      if(left>0)timer=setTimeout(check,Math.ceil(left));
      else{state='late';wake()}
    }
    const record={
      source,type,clients,
      get state(){return state==='live'&&performance.now()-time>=limit?'late':state},
      get revision(){return revision},
      get age(){return Number.isFinite(time)?Math.max(0,performance.now()-time):null},
      get ready(){return ['ready','live','paused'].includes(this.state)},
      add(m){
        clients.add(m);
        if(clients.size===1&&!stopped){
          record.start?.();
          if(state==='live'&&!timer)check();
        }
      },
      remove(m){
        clients.delete(m);
        if(!clients.size){clearTimeout(timer);timer=undefined;record.stop?.()}
      },
      publish(stamp=performance.now()){
        const now=performance.now();
        if(stopped||!Number.isFinite(stamp)||stamp<time||stamp>now||limit&&now-stamp>=limit)return false;
        time=stamp;revision++;state=limit?'live':'ready';
        if(limit&&clients.size&&timer===undefined)check();
        wake();return true
      },
      pause(){
        if(!record.ready)return;
        state='paused';clearTimeout(timer);timer=undefined;wake()
      },
      unavailable(){
        if(stopped)return;
        clearTimeout(timer);timer=undefined;time=performance.now();state='missing';wake()
      },
      dispose(){
        if(stopped)return;
        record.unavailable();stopped=true;state='disposed';record.stop?.();
        record.source=null;clients.clear()
      }
    };
    return record;
  }
  function liveBackdrop(source,{maxAge=200}={}){
    if(!Number.isFinite(maxAge)||maxAge<16||maxAge>60000)throw new RangeError('maxAge in milliseconds');
    if(typeof source!=='function'&&source?.tagName!=='CANVAS')throw new TypeError('Expected canvas or background painter');
    const r=feed(source,'live',maxAge);
    const token={publish:r.publish,pause:r.pause,unavailable:r.unavailable,dispose:r.dispose,
      get status(){return {state:r.state,revision:r.revision,age:r.age,consumers:r.clients.size}}};
    feeds.set(token,r);return token;
  }
  function mediaFeed(el){
    const video=el.tagName==='VIDEO',r=feed(el,video?'video':'image');
    const events=video?['loadeddata','seeked','playing','pause','ended','emptied','error','seeking','waiting','stalled']:['load','error'];
    const native=video&&typeof el.requestVideoFrameCallback==='function'&&typeof el.cancelVideoFrameCallback==='function';
    let id=null,last=-1;
    const cancel=()=>{
      if(id!==null){
        if(native)el.cancelVideoFrameCallback(id);else cancelAnimationFrame(id);
        id=null;
      }
    };
    function next(){
      if(!video||q.optics?.unavailable||q.optics?.denied?.has(el)||document.hidden||el.paused||el.ended||el.error||id!==null||!r.clients.size)return;
      id=native?el.requestVideoFrameCallback(frame):requestAnimationFrame(frame)
    }
    function frame(){
      id=null;
      if(!el.seeking&&el.readyState>=2&&(native||el.currentTime!==last)){
        last=el.currentTime;r.publish()
      }
      next()
    }
    function change(event){
      if(event?.type==='loadeddata'||event?.type==='load')q.optics?.denied?.delete(el);
      // A slow network can still have plenty of buffered video to show.
      if(event?.type==='stalled'&&el.readyState>=3)return;
      cancel();
      const starved=video&&!el.paused&&(event?.type==='waiting'||event?.type==='stalled');
      if(video?starved||el.error||el.readyState<2||el.seeking:!el.complete||!el.naturalWidth)r.unavailable();
      else{r.publish();if(video&&el.paused)r.pause()}
      next()
    }
    r.cancelNext=cancel;
    r.start=()=>{
      q.optics?.denied?.delete(el);
      for(const e of events)el.addEventListener(e,change);
      if(video)document.addEventListener('visibilitychange',change);
      change()
    };
    r.stop=()=>{
      cancel();for(const e of events)el.removeEventListener(e,change);
      if(video)document.removeEventListener('visibilitychange',change);
    };
    feeds.set(el,r);return r;
  }
  function connect(m,bg){
    let stream=feeds.get(bg);
    if(!stream&&(bg?.tagName==='VIDEO'||bg?.tagName==='IMG'))stream=mediaFeed(bg);
    if(m.stream!==stream){
      m.stream?.remove(m);m.stream=stream;stream?.add(m);
    }
    return stream
  }
  // Diagnostic snapshot only. Do not read layout or styles during normal drawing.
  function inspect(target){
    const selected=target==null?all:[byNode.get(node(target))].filter(Boolean);
    return Array.from(selected,m=>{
      const host=m.host||m.el,s=getComputedStyle(host),warnings=[],src=m.stream;
      if(!m.hidden&&(!host.clientWidth||!host.clientHeight))warnings.push('zero-size');
      if(m.type==='button'){
        if([...host.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))warnings.push('bare-label');
        if(['::before','::after'].some(part=>{
          const pseudo=getComputedStyle(host,part);
          return pseudo.display!=='none'&&!['none','normal'].includes(pseudo.content)&&
            (pseudo.backgroundImage!=='none'||pseudo.backgroundColor!=='rgba(0, 0, 0, 0)'||pseudo.boxShadow!=='none');
        }))warnings.push('check-pseudo-paint');
        if(host.matches(':active')&&(s.transform!=='none'||s.scale!=='none'))warnings.push('check-double-transform');
        if(host.querySelector('input,textarea,select,button,a[href],[contenteditable=true]'))warnings.push('nested-control');
        if(m.cfg.contentMotion!=='fixed'&&s.overflow==='hidden')warnings.push('clipped-motion');
        if(host.classList.contains('qg-lifted')&&(s.boxShadow!=='none'||s.backgroundImage!=='none'||s.backgroundColor!=='rgba(0, 0, 0, 0)'))warnings.push('stationary-paint');
      }
      if(m.type==='surface'&&m.cfg.interactive&&host.querySelector('input,textarea,[contenteditable=true]'))
        warnings.push('check-input-gesture');
      const tabs=m.tabReport?.();
      if(tabs){
        if(tabs.native.length)warnings.push('native-tab-content');
        if(tabs.overflow.length)warnings.push('check-tab-fit');
        if(!tabs.mask&&tabs.mode!=='original'&&m.cfg.highlight!==false)warnings.push('check-tab-mask');
      }
      if(src&&!src.ready)warnings.push('background-'+src.state);
      if(q.optics?.denied?.has(src?.source))warnings.push('background-unreadable');
      else if(m.renderer==='layered'&&m.quality!=='light'&&m.visible&&src?.ready)warnings.push('check-backdrop');
      if(!src&&m.sourceType==='canvas')warnings.push('verify-frame-signal');
      return {type:m.type,id:m.el.id||null,hidden:!!m.hidden,renderer:m.renderer,quality:m.quality,
        ...(tabs?{tabs}:{}),source:src?.type||m.sourceType,state:src?.state,revision:src?.revision,age:src?.age,presented:m.presented,sampleAge:m.sampleAge,warnings}
    })
  }
  const q={liveBackdrop,inspect,
    registerBackdrop(source){
      const r=feed(source,'shared');feeds.set(source,r);return r;
    },
    version:'3.0.0', Spring,Press,clamp,off,Quality,
    get tier(){return auto.tier},get frameId(){return frameId},
    configure(options={}){settings={...settings,...options};redraw()},
    get:target=>byNode.get(node(target)), refresh:redraw,
    destroy(){for(const entry of [...all])entry.destroy()},
    register(type,mount) {
      q[type]=(target,options={})=>{
        const el=node(target);
        if(!el)throw Error('Qyin '+type+' target not found');
        const active=byNode.get(el);
        if(active&&active.type===type){active.update(options);return active}
        active?.destroy();
        let local={...options}, dead=false, needs=true;
        const undo=[], springs=[];
        let positionOnly=false;
        function frame(dt){
          if(dead||m.hidden)return;
          if(needs){
            needs=false;m.cfg=resolve(type,local);
            if(m.cfg.darkInk==null){
              const rgb=getComputedStyle(m.host||el).color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
              m.cfg.darkInk=!!rgb&&(.213*rgb[1]+.715*rgb[2]+.072*rgb[3])<128;
            }
            m.measure?.(positionOnly);positionOnly=false;
          }
          // Preview speed affects the spring clock only. Business callbacks stay synchronous.
          if(Number.isFinite(m.cfg.timeScale))dt*=clamp(m.cfg.timeScale,.1,1);
          let moving=false;
          if(m.cfg.reduced){
            m.step?.(0);for(const s of springs)s.reset(s.t);
          } else {
            const n=Math.max(1,Math.ceil(dt*240));
            for(let j=0;j<n;j++){m.step?.(dt/n);for(const s of springs)s.step(dt/n,m.cfg.damping)}
            for(const s of springs)if(s.settle())moving=true;
          }
          m.hasSource=false;
          m.paint?.();
          if(!m.hasSource&&m.stream)connect(m,null);
          if(moving||m.pending?.())m.wake();
        }
        const m={
          el,type,cfg:resolve(type,local), undo(fn){undo.push(fn)},
          spring(...v){const s=new Spring(...v);springs.push(s);return s},
          on(target,event,fn,opts){target.addEventListener(event,fn,opts);undo.push(()=>target.removeEventListener(event,fn,opts))},
          mark(target,name){if(!target.classList.contains(name)){target.classList.add(name);undo.push(()=>target.classList.remove(name))}},
          wake(){if(!dead&&!m.hidden)request(frame)},
          reposition(){if(!needs)positionOnly=true;needs=true;m.wake()},
          refresh(){positionOnly=false;needs=true;m.wake()},
          // An explicit, reversible trial on one existing binding. Do not guess at
          // source ownership, routing, compound layouts or application state.
          tryFix(warning){
            if(dead||!inspect(el)[0]?.warnings.includes(warning))return null;
            const key=type==='tabs'&&warning==='check-tab-mask'?'tabMask':
              type==='button'&&warning==='bare-label'&&!el.isContentEditable&&
              ![...el.children].some(n=>!n.classList.contains('qg-lens'))?'wrapText':null;
            if(!key||m.cfg[key]===true)return null;
            const before=local;
            m.update({[key]:true});
            const trial=local;
            return ()=>{
              if(dead||local!==trial)return false;
              local=before;m.refresh();return true
            }
          },
          update(change){local={...local,...change};m.cfg=resolve(type,local);m.refresh();if(type==='surface')refreshChildren(el)},
          destroy(){
            if(dead)return;
            dead=true;connect(m,null);ticks.delete(frame);
            if(!ticks.size&&raf){cancelAnimationFrame(raf);previous=activeFrame=null;raf=0;scheduleRest()}
            for(const fn of undo.reverse())fn();
            all.delete(m);byNode.delete(el);
            if(type==='surface')refreshChildren(el);
            if(!all.size){clearTimeout(restTimer);restTimer=0;restPending=false;scrollFrame=-10;activeFrame=null;watch(false);auto.reset();q.optics?.dispose()}
          }
        };
        frame.adaptive=()=>!m.hidden&&m.cfg.quality==='auto';
        try {
          mount(m);
          if(global.ResizeObserver){
            const obs=new ResizeObserver(()=>{m.refresh();if(type==='surface')refreshChildren(el)});
            obs.observe(m.host||el);m.undo(()=>obs.disconnect());
          }
          if(global.IntersectionObserver){
            const host=m.host||el,paused=host.classList.contains('qg-paused');
            m.undo(()=>host.classList.toggle('qg-paused',paused));
            const visibility=new IntersectionObserver(([entry])=>{
              if(dead)return;
              const hidden=!entry.isIntersecting;
              if(hidden===!!m.hidden)return;
              m.hidden=hidden;
              host.classList.toggle('qg-paused',hidden);
              if(hidden){connect(m,null);m.cancel?.()}else m.refresh();
            },{rootMargin:'48px'});
            const rect=(m.host||el).getBoundingClientRect();
            m.hidden=rect.bottom < -48 || rect.top > innerHeight+48 || rect.right < -48 || rect.left > innerWidth+48;
            if(m.hidden)host.classList.add('qg-paused');
            visibility.observe(host);m.undo(()=>visibility.disconnect());
          }
          byNode.set(el,m);all.add(m);watch(true);m.refresh();
          if(type==='surface')refreshChildren(el);
          return m;
        } catch(e){m.destroy();throw e}
      };
    },
    host(m,el){
      m.host=el;m.mark(el,'qg-host');
      if(getComputedStyle(el).position==='static')m.mark(el,'qg-relative');
    },
    layer(m,name,host=m.host) {
      const layer=document.createElement('span');
      layer.className=name;layer.setAttribute('aria-hidden','true');
      host.append(layer);m.undo(()=>layer.remove());return layer;
    },
    lens(m,kind='button',parentConfig=p=>p.cfg){
      const el=q.layer(m,'qg-lens qg-'+kind);
      let shapeKey,shape,shield;
      m.undo(()=>shield?.remove());
      const surface=document.createElement('canvas');
      surface.className='qg-optics';el.append(surface);
      return (cx,cy,w,h,sx,sy,pressure,lx=0,ly=0,pulse=0,overlay=null)=>{
        const a=clamp(pressure), interactive=m.cfg.appearance==='interaction';
        const parent=parentSurface(m.host);
        const cfg={...m.cfg};
        if(cfg.quality==='auto'){
          const pressed=a>.08&&kind!=='panel'&&kind!=='base';
          cfg.quality=pressed&&auto.tier==='light'?'standard':auto.tier;
        }
        m.quality=cfg.quality;
        if(parent){
          const base=parentConfig(parent);
          if(!cfg[localSource]){
            for(let next=parent;next;next=parentSurface(next.host)){
              if(next.cfg[localSource]){cfg.backdrop=next.cfg.backdrop;break}
            }
          }
          if(cfg.nesting!=='through' && (base.appearance!=='interaction'||parent.visible)){
            const mix=cfg.nesting==='inherit'?1:1-a;
            cfg.material=(1-mix)*(cfg.material??.1)+mix*(base.material??.82);
            cfg.frost=(1-mix)*cfg.frost+mix*base.frost;
            cfg.parentMix=mix;
            if(cfg.nesting==='blend'&&kind!=='panel')
              cfg.opacity*=1-.22*mix*clamp(base.opacity??1)*(1-clamp(base.clarity||0));
          }
        }
        const visible=interactive?a:1, style=el.style;
        m.visible=visible>0;
        style.opacity=String(visible);
        if(visible<=0||w<1||h<1){
          if(interactive&&cfg.prewarm===true&&w>=1&&h>=1&&cfg.backdrop&&cfg.quality!=='light'&&!cfg.clip)
            q.optics?.prepare?.();
          style.opacity='0';return;
        }
        if(cfg.reduced){lx=0;ly=0;pulse=0}
        style.width=w+'px';style.height=h+'px';
        style.transform='translate3d('+(cx-w/2)+'px,'+(cy-h/2)+'px,0) scale('+sx+','+sy+')';
        const radii=radius(m.host,cfg,kind,w,h);
        style.borderRadius=radii?radii.map(n=>n+'px').join(' '):'';
        const special=cfg.clip||((kind==='panel'||kind==='button')?getComputedStyle(m.host).clipPath:'none');
        const custom=special&&special!=='none';
        // Preserve round ends and release smoothing gradually near a capsule.
        cfg.smoothing=!custom&&radii?cfg.smoothing*clamp((1-2*Math.max(...radii)/Math.min(w,h))*5):0;
        if(cfg.smoothing){
          const key=[w,h,...radii,cfg.smoothing].join(',');
          if(key!==shapeKey){shape=contour(w,h,radii,cfg.smoothing);shapeKey=key}
        }
        style.clipPath=custom?special:cfg.smoothing?shape:'';
        if(custom||cfg.smoothing)style.borderRadius='0';
        const strength=(({crystal:1,soft:.56,subtle:.29})[cfg.reflection]??.56)*cfg.shine;
        const blurred=cfg.material==null?(kind==='thumb'?3:8):1+18*cfg.material;
        const blur=blurred*cfg.frost*(1-(cfg.parentMix||0));
        for(const [k,v] of Object.entries({shine:strength,mask:cfg.opacity,blur:blur+'px',
            heat:(cfg.reduced||!cfg.glint?0:a*strength),hotx:(50+42*lx)+'%',hoty:(50+42*ly)+'%',angle:(145+30*(lx-ly))+'deg'}))
          style.setProperty('--qg-'+k,v);
        let painted=false;
        if(kind==='panel'){
          el.classList.toggle('qg-pale',cfg.darkInk);
          el.classList.toggle('qg-fixed',!cfg.ambient);
          style.setProperty('--qg-shade',String((.23+.17*(cfg.material??.82))*(1-.62*(cfg.parentMix||0))));
        }
        const z=typeof cfg.readZone==='function'?cfg.readZone(w,h):cfg.readZone;
        cfg.readZone=z;
        let fallback;
        if((kind==='panel'||kind==='button')&&Array.isArray(z)&&z.length===4&&
          z.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&z[2]>z[0]&&z[3]>z[1]){
          shield??=labelGuard(el,m.wake);
          fallback=shield.update(cfg);
        }else if(shield){shield.remove();shield=null}
        el.classList.toggle('qg-clear',cfg.clarity>0);
        if(cfg.clarity)style.setProperty('--qg-clear',cfg.clarity);
        const bg=cfg.backdrop;
        const owner=byNode.get(m.el)||m;
        const stream=q.optics&&!custom&&m.cfg.quality!=='light'?connect(owner,bg):null;
        if(stream)owner.hasSource=true;
        m.sourceType=bg?.tagName?.toLowerCase()||(typeof bg==='function'?'painter':'none');
        if(stream)cfg.backdrop=stream.ready?stream.source:null;
        function present(ok){
          if(stream&&!stream.ready)ok=false;
          if(!ok){
            if(q.optics?.unavailable||q.optics?.denied?.has(bg))stream?.cancelNext?.();
            fallback?.();
          }
          el.classList.toggle('qg-rendered',ok);
          el.classList.toggle('qg-lite',cfg.quality==='light'||!!stream&&!stream.ready);
          if(!stream){m.presented=0;m.sampleAge=null}
          if(ok&&stream){m.presented=stream.revision;m.sampleAge=stream.age}
          if(!ok){m.presented=0;m.sampleAge=null}
          m.renderer=ok?'webgl':'layered';
        }
        if(!custom&&q.optics&&cfg.quality!=='light'&&cfg.backdrop){
          const rect=el.getBoundingClientRect(),g={w,h,sx,sy,kind,a,lx,ly,pulse,cfg,overlay,radii};
          if(queue&&!overlay&&(kind==='panel'||kind==='button')&&(typeof cfg.backdrop!=='function'||stream?.type==='shared')){
            queue.push({surface,rect,g,present});return;
          }
          painted=q.optics.draw(surface,rect,g);
        }
        present(painted);
      };
    },
    // One pointer owns a gesture. Release capture before invoking host code.
    gesture(m,el,hooks){
      let point=null;
      const finish=e=>{
        if(!point||(e?.pointerId!=null&&point.id!==e.pointerId))return;
        const p=point;point=null;
        if(el.hasPointerCapture?.(p.id))el.releasePointerCapture(p.id);
        hooks.end(e?.type==='pointerup'&&!off(m.el)?e:null,p);m.wake();
      };
      const cancel=()=>finish(null);
      m.cancel=cancel;
      m.on(el,'pointerdown',e=>{
        if(point&&point.id!==e.pointerId){cancel();return}
        if(point||off(m.el)||!e.isPrimary||e.button!==0)return;
        const p={id:e.pointerId,x:e.clientX,y:e.clientY,drag:false};
        if(hooks.start(e,p)===false)return;
        point=p;
        if(!hooks.native)try{el.setPointerCapture(e.pointerId)}catch{}
        m.wake();
      });
      m.on(el,'pointermove',e=>{
        const p=point;if(!p||p.id!==e.pointerId)return;
        const dx=e.clientX-p.x,dy=e.clientY-p.y;
        p.drag ||= Math.hypot(dx,dy)>7;
        if(off(m.el)){cancel();return}
        hooks.move(e,p,dx,dy);m.wake();
      });
      for(const event of ['pointerup','pointercancel'])m.on(window,event,finish,true);
      // A nested scroll taking ownership must not turn release into a click.
      m.scrollOwner=target=>{if(point&&(target===document||target?.contains?.(el)))cancel()};
      m.on(el,'lostpointercapture',finish);m.on(window,'blur',cancel);
      m.on(document,'visibilitychange',()=>{if(document.hidden)cancel()});
      m.on(document,'keydown',e=>{if(e.key==='Escape')cancel()});
      m.undo(cancel);
    }
  };
  global.QyinGlass=q;
})(window);

/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
(function(q){
  'use strict';
  const fragment=`precision highp float;
varying vec2 uvScreen;
uniform sampler2D scene,frosted;
uniform vec4 box,corners;
uniform float shine,amount,ambient,glint;
uniform vec2 stretch,light,atlasSize;
uniform float kind,power,pulse,pixel,bend,focus,finish,thickness,frost,coat,darkInk,clarity,smoothing;
const vec3 L=vec3(.2126,.7152,.0722);
float sq(float a){return a*a;}
float sat(float a){return clamp(a,0.,1.);}
float band(float x,float w){return exp(-sq(x/w));}
vec3 rich(vec3 rgb,float k){
 float y=dot(rgb,L);
 vec3 v=rgb-y;
 // Increase chroma without throwing away the dark detail in the photograph.
 float headroom=min(y/(.0001-min(0.,min(v.r,min(v.g,v.b)))),
                    (1.-y)/(.0001+max(0.,max(v.r,max(v.g,v.b)))));
 return y+v*min(k,max(1.,headroom));
}

// Only the reflected light goes through this curve.
vec3 temper(vec3 body,vec3 gleam,vec3 tint,float daylight,float pressure,float thin,float faint){
 float energy=max(0.,dot(gleam,L));
 float peak=mix(.563,.317,faint)+mix(.24,.187,faint)*daylight;
 peak+=pressure*mix(.16,.119,faint)*(1.-.48*daylight);
 float lobe=mix(mix(.395,.16,faint),1.,thin);
 float intensity=(1.-exp(-energy*mix(1.41,1.23,faint)))*peak*lobe;
 vec3 silver=tint+.13*(gleam-vec3(energy));
 return body+max(vec3(0.),1.-body)*intensity*silver;
}
vec4 lens(vec2 local){
 bool panel=kind>3.5,thumb=kind>2.5&&kind<3.5,button=kind<.5||thumb,base=kind>.5&&kind<1.5,tab=kind>1.5&&kind<2.5;
 float down=sat(power);
 // The material follows the exact resting silhouette after the button's transform.
 vec2 b=box.zw/stretch;
 vec2 u=local/box.zw;
 vec2 model=local/stretch;
 float r=min(b.x,b.y);
 // Rounded rectangle with independently normalized corners. This also handles
 // a radius extending beyond a quadrant, e.g. a single large top corner.
 vec2 q=model+b;
 vec2 gap=b-abs(model);
 float d=min(gap.x,gap.y);
 vec2 normal=gap.x<gap.y?vec2(sign(model.x),0.):vec2(0.,sign(model.y));
 float rad=-1.;
 vec2 delta=vec2(0.);
 if(q.x<corners.x&&q.y<corners.x){rad=corners.x;delta=q-vec2(rad);}
 else if(2.*b.x-q.x<corners.y&&q.y<corners.y){rad=corners.y;delta=q-vec2(2.*b.x-rad,rad);}
 else if(2.*b.x-q.x<corners.z&&2.*b.y-q.y<corners.z){rad=corners.z;delta=q-2.*b+vec2(rad);}
 else if(q.x<corners.w&&2.*b.y-q.y<corners.w){rad=corners.w;delta=q-vec2(rad,2.*b.y-rad);}
 if(rad>0.){
  float dist=length(delta);
  normal=delta;
  if(smoothing>0.){
   // Blend circular and fourth-order corner distances. Differentiate the
   // same field for the reflected light, including anisotropic press scale.
   vec2 v=delta/max(rad,.0001);
   float n4=sqrt(sqrt(dot(v*v,v*v)));
   normal=mix(delta/max(dist,.00001),v*v*v/max(n4*n4*n4,.00001),smoothing);
   dist=mix(dist,rad*n4,smoothing);
  }
  d=rad-dist;normal/=stretch;normal/=max(length(normal),.00001);
 }
 float aa=.62*pixel;
 if(d < -aa){
  return vec4(0.);
 }
 vec2 world=local+box.xy;
 // A spacious flat centre, then a rolled lip. Height controls the extent,
 // optical travel controls how much scenery is visible inside the lip.
 float height=min(.52*r,27.)*(1.+.20*down-.09*pulse);
 float travel=min(.86*r,49.)*(1.+.12*down-.08*pulse);
 if(panel){height=min(.38*r,15.);travel=min(.58*r,24.);}
 if(base){height=min(24.,r*.68);travel=23.;}
 if(tab){height=6.+6.*down;travel=4.+11.*down;}
 height=max(0.01,min(r,height*thickness*(1.-.36*clarity)));
 travel*=1.-.48*clarity;
 float t=sat(1.-max(0.,d)/height);
 float arc=t*(1.+(button?.68:.22)*(1.-t));
 float roll=1.-sqrt(max(0.,1.-arc*arc));
 float path=bend*travel*roll;
 vec2 ray=world-normal*path;
 if(thumb)ray=box.xy+(ray-box.xy)*vec2(1.-bend*down*.09,1.-bend*down*(.39-.16*u.x*u.x));
 vec2 uv=(ray)/atlasSize;
 // Blur before displacement. Even through a moving lens all samples
 // belong to the underlying photo, never to the button's transform.
 vec3 soft=texture2D(frosted,uv).rgb;
 vec3 clear=texture2D(scene,uv).rgb;
 vec3 c=mix(soft,clear,(.438+.13*down)*(1.-.44*t));
 if(thumb)c=mix(soft,clear,.78+.22*down);
 if(base||tab){
  vec2 off=vec2(4.3)/atlasSize;
  c=.28*soft+.18*(texture2D(frosted,uv+off).rgb+texture2D(frosted,uv-off).rgb+
    texture2D(frosted,uv+vec2(off.x,-off.y)).rgb+texture2D(frosted,uv+vec2(-off.x,off.y)).rgb);
  c=mix(c,soft,.20+(tab?.28*down:0.));
 }
 c=mix(clear,c,clamp(frost,0.,1.));
 if(amount>=0.){
  float mixIn=sat((.045+.955*amount)*frost);
  c=mix(clear,soft,mixIn);
  if(thumb)c=mix(c,clear,.45+.53*down);
 }
 // Preserve scene colours in the centre. Only the outer roll carries
 // the directional coating. Unknown materials retain their legacy blur.
 vec3 neutral=amount<0.?c:mix(clear,soft,sat(amount*frost)*(thumb?.55-.53*down:1.));
 neutral=mix(neutral,vec3(.5),min(1.,max(0.,coat-1.)*.22));
 c=rich(c,panel?1.11:button?1.40:1.29);
 // Neutral density rises on white clouds, surf and snow. Edge glints are added later.
 float bright=smoothstep(.29,.93,dot(c,L));
 c*=1.-ambient*bright*mix(button?.34:.38,.055,darkInk);
 vec2 sun=normalize(vec2(-.69,-.74)+light*.52);
 float cosine=dot(normal,sun);
 float alignment=abs(cosine);
 float head=max(cosine,0.),tail=max(-cosine,0.);
 float sheen=max(0.,dot(u,sun));
 float rim=band(d-.58,aa+.43);
 float sub=band(d-1.35,1.84);
 float nd=1.-t;
 float tilt=dot(normal,vec2(-sun.y,sun.x));
 float edgeWidth=.72+.22*tilt+.23*down-.07*pulse;
 float line1=band(d-1.35*edgeWidth,.48+.35*pixel);
 float line2=band(d-height*(.23+.048*tilt+.03*down),.65+.032*height);
 float meniscus=band(d-height*.21,height*.205);
 // Compress two nearby bands from this patch into the curved reflective edge.
 float scan=nd*2.25+.08*tilt+.05*pulse-.06*down;
 float glancing=band(.025+normal.y*(.484-scan*1.03)-.24*normal.x,.155);
 vec2 eye=box.xy+vec2(.96*local.x,0.);
 vec3 horizon=texture2D(frosted,(eye+vec2(0.,-22.+6.*normal.y))/atlasSize).rgb;
 vec3 lake=texture2D(frosted,(eye+vec2(0.,19.-5.*normal.y))/atlasSize).rgb;
 vec3 wall=mix(lake*.72,horizon,glancing);
 float haze=dot(c,L);
 vec2 spot=u-light;
 float touch=exp(-3.2*dot(spot,spot))*down*glint;
 float mirror=band(nd-.215,.13);
 float facet=pow(alignment,4.);
 vec3 reflection=texture2D(frosted,(eye+vec2(4.*normal.x,-15.*normal.y))/atlasSize).rgb;
 bool toned=finish>.5;
 float faint=step(1.5,finish);
 // Integrate colours on both sides of the bevel. A continuous curve and
 // prefiltered samples avoid a light/dark mode flip during a fast scroll.
 vec3 field=.34*soft+.22*horizon+.22*lake+.22*reflection;
 float day=mix(.45,smoothstep(.048,.82,dot(field,L)),ambient);
 vec3 tint=clamp(vec3(.944,.974,1.)+(field-dot(field,L))*.52*ambient,.74,1.115);
 float thin=max(band(d-.90,1.04+.45*aa),.56*line2);
 float lift=toned?mix(.64,.36,faint):1.;
 if(button){
  float large=smoothstep(34.,68.,r);
  // A narrow secondary reflection samples the environment opposite the light.
  vec2 envPoint=box.xy+vec2(.91*local.x,-1.4*local.y)-sun*(7.+r*.14);
  vec3 env=texture2D(frosted,(envPoint)/atlasSize).rgb;
  vec2 spectral=normal*bend*roll*(2.4+2.9*large)/atlasSize;
  vec3 through=vec3(texture2D(frosted,uv+spectral).r,soft.g,texture2D(frosted,uv-spectral).b);

  c+=(through-soft)*t*1.4;
  vec3 transparentBody=c;
  if(toned){
   c=mix(c,tint,mix(.032,.019,faint)+mix(.033,.015,faint)*sheen*sheen);
   c+=tint*(1.-day)*mix(.029,.020,faint);
  }else c=mix(c,vec3(.92,.96,1.),.032+.058*sheen*sheen);
  c=mix(transparentBody,c,coat);
  if(thumb)c=mix(c,tint,(.13-.09*down)*coat);
  c*=1.-.135*t*t-.075*band(nd-.32,.21);
  c=mix(c,env,.19*t*t*bend);
  c=mix(c,wall,(.465+.065*down)*meniscus*bend);
  // Fingertip light, with a soft shoulder to preserve the white symbols.
  c+=lift*(.046*down+.34*touch)*(1.-.72*smoothstep(.25,.93,haze));
  c*=1.-(.12-.09*darkInk)*exp(-dot(u,u)*2.8)*smoothstep(.38,.93,haze);
  vec3 material=c;
  float spark=pow(max(0.,dot(normal,normalize(vec2(-.82,-.49)+.38*light))),22.);
  float pool=pow(max(0.,dot(normal,normalize(vec2(.26,.96)-.4*light))),7.);
  c+=vec3(.92,.97,1.)*(.035+.27*head*head+.07*tail)*sub;
  c+=vec3(.65,.86,1.)*(.03+.22*pool)*band(nd-.235-.035*pulse,.073);
  c+=vec3(.93,.98,1.)*.55*spark*band(d-height*.17,1.27);
  c+=vec3(.62,.75,1.)*pool*(.17+.05*down)*band(nd-.51,.27);
  c+=rim*(.06+.81*facet);
  float entry=pow(head,5.);
  float exitLight=pow(tail,11.);
  c+=reflection*mirror*(.062+.068*(1.-alignment));
  c+=vec3(1.,.99,.95)*line1*(.64*entry+.12*exitLight);
  c+=vec3(.83,.91,1.)*line2*(.55*exitLight+.21*spark);
  c+=vec3(.86,.95,1.)*.125*sheen*sheen;
  c+=.14*band(nd-.47,.048)*spark;
  c+=vec3(1.,.92,.83)*band(d-1.35,1.08)*(.36*pow(tail,15.));
  c+=vec3(.82,.92,1.)*band(nd-.49,.20)*.19*pow(max(0.,dot(normal,normalize(vec2(-.92,-.34)+.25*light))),9.);
  if(toned){
   vec3 bounce=tint*pool*band(nd-.32,.13)*mix(.031,.016,faint)*(1.-day);
   c=temper(material+bounce,c-material,tint,day,down,thin,faint);
  }
  c=mix(material,c,shine);
 }
 if(base||tab){
  float proximity=band((world.x-focus)/max(1.,box.w*2.),1.22);
  c=mix(c,vec3(.055,.066,.127),(.19-.102*darkInk)*coat);
  if(toned){
   c+=tint*(mix(.048,.033,faint)+mix(.025,.014,faint)*sheen*sheen);
  }else c+=vec3(.88,.93,1.)*(.044+.066*sheen*sheen);
  c+=reflection*(base?.11:.13)*(t*t+.37*mirror);
  c=mix(c,wall,bend*meniscus*(base?.175:.18+.18*down));
  vec3 dockBody=c;
  if(!toned)c+=line1*facet*.19;
  if(base){
   c+=lift*power*proximity*.24;
   c*=1.-.14*t;
   dockBody=c;
   if(toned)c+=line1*facet*.19;
   c+=vec3(.88,.92,1.)*(rim*(.045+.59*alignment*alignment)+sub*(.04+.065*alignment));
   c+=vec3(.6,.78,1.)*band(nd-.16,.165)*.16*tail;
   if(toned)c=temper(dockBody,c-dockBody,tint,day,down,thin,faint);

  }else{
   // Foreground components draw their original text and glyphs independently.
   if(toned)c=mix(c,tint,mix( .142,.102,faint)*coat-.067*down*coat);
   else c=mix(c,vec3(.85,.92,1.),(.14-.11*down)*coat);
   // Move the soft edge highlight with the fingertip. Leave the central reading area alone.
   float drift=glint*down*light.x;
   float glimmer=band(u.y+.40+(.23-.085*drift)*u.x,.47);
   c+=lift*horizon*(.046+.09*down)*glimmer;
   c+=lift*vec3(.82,.91,1.)*(.035*glimmer+down*(.036+.245*exp(-3.7*dot(spot,spot))));
   dockBody=c;
   if(toned)c+=line1*facet*.19;
   c+=vec3(.68,.88,1.)*line2*(.055+.27*tail*down);
   c+=tint*sub*.062*max(0.,normal.x*drift);
   c*=1.-(.16+.24*down)*band(d-2.,3.+2.*down);
   c+=vec3(.91,.96,1.)*(rim*(.035+alignment*alignment*(.61+.27*down))+
      sub*(.05+(.08+.1*down)*head));
   c+=vec3(.65,.83,1.)*band(d-4.1,2.4)*(.19+.15*down)*tail;
   if(toned){
    dockBody*=1.-(.16+.24*down)*band(d-2.,3.+2.*down);
    c=temper(dockBody,c-dockBody,tint,day,down,thin,faint);
   }
  }
  c=mix(dockBody,c,shine);
 }
 if(panel){
  float veil=(.08+.135*max(amount,0.))*coat;
  vec3 tone=mix(vec3(.028,.065,.13),vec3(.974,.985,1.),darkInk);
  c=mix(c,tone,sat(veil+ambient*mix(.26*bright,.44*(1.-bright),darkInk)*coat));
  c=mix(c,wall,bend*meniscus*.17);
  c*=1.-.13*t*t;
  float edge=rim*(.15+.76*facet)+line1*(.12+.28*head)+.075*line2;
  vec3 gleam=edge*tint+.052*sub+.12*meniscus*tail;
  vec3 effect=toned?temper(c,gleam,tint,day,down,thin,faint):c+gleam;
  c=mix(c,effect,shine);
 }
 if(clarity>0.){
  float edge=max(smoothstep(.08,.94,t),1.-smoothstep(.3,2.6,d));
  c=mix(c,neutral,clarity*(1.-edge*.82));
 }
 c*=1.-darkInk*day*(.105*rim+.058*sub); float alpha=smoothstep(-aa,aa,d);
 return vec4(clamp(c,0.,1.)*alpha,alpha);
}
void main(){
 gl_FragColor=lens((uvScreen-.5)*box.zw*2.);
}`;
  const vertex=`attribute vec2 pos;varying vec2 uvScreen;
  void main(){uvScreen=.5+pos*vec2(.5,-.5);gl_Position=vec4(pos,0.,1.);}`;
  // A single context services visible patches. No DOM screenshot or full-screen texture.
  let gpu,failed=false,warm=null;
  // Only interaction-only glass with a background needs an idle start.
  // No sampling, screen copy, repaint loop or frame submission.
  function prepare(){
    if(gpu||failed||warm!==null||!window.requestIdleCallback||document.hidden)return;
    warm=requestIdleCallback(()=>{
      warm=null;
      if(!gpu&&!failed&&!document.hidden)try{gpu=start()}catch{failed=true}
    })
  }
  function start(){
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false});
    if(!gl)throw Error('WebGL unavailable');
    const program=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);gl.deleteShader(sh);
    }
    gl.bindAttribLocation(program,0,'pos');gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(0);
    const U={};
    for(const k of ['box','corners','amount','ambient','glint','shine','stretch','light','atlasSize','kind','power','pulse','pixel','bend','focus','finish','thickness','frost','coat','darkInk','clarity','smoothing','scene','frosted'])
      U[k]=gl.getUniformLocation(program,k);
    const textures=['scene','frosted'].map((key,i)=>{
      const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
      gl.uniform1i(U[key],i);return t;
    });
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();q.refresh()});
    canvas.addEventListener('webglcontextrestored',()=>{
      if(gpu?.canvas===canvas){gpu=null;failed=false;q.refresh()}
    });
    return {gl,U,canvas,close(){
      for(const t of textures)gl.deleteTexture(t);
      gl.deleteBuffer(buf);gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }};
  }
  let patch=document.createElement('canvas'), blur=document.createElement('canvas');
  const warned=new WeakSet(),denied=new WeakSet();
  function resize(canvas,w,h){
    // Shrink first so a change of orientation never allocates the two long edges together.
    if(canvas.height>h)canvas.height=h;
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
  }
  // Pack adjacent output rectangles into a bounded scratch surface. Reading it
  // only after several draws avoids a GPU/2D handoff for each individual lens.
  const border=32,limit=2097152;
  let sheet=null;
  function flush(){
    if(!sheet?.copies.length)return;
    const {canvas,gl}=gpu;
    for(const [out,x,y,w,h,present] of sheet.copies){
      try{
        if(gl.isContextLost()){present(false);continue}
        resize(out,w,h);
        const display=out.getContext('2d');
        display.globalCompositeOperation='copy';
        display.drawImage(canvas,x,canvas.height-h-y,w,h,0,0,w,h);
        present(true);
      }catch{present(false)}
    }
    sheet.copies.length=sheet.x=sheet.y=sheet.row=0;
  }
  function place(canvas,w,h){
    const side=sheet&&w<=1024&&h<=1024?1024:0;
    let width=Math.max(w,side,canvas.width),height=Math.max(h,side,canvas.height);
    if(width*height>limit){width=w;height=h}
    if(canvas.width!==width||canvas.height!==height){
      flush();
      resize(canvas,width,height);
    }
    if(!sheet)return;
    if(sheet.x+w>width){sheet.x=0;sheet.y+=sheet.row;sheet.row=0}
    if(sheet.y+h>height)flush();
  }
  // A tile lives for this one frame only. A new source, blur radius, scale,
  // overlay or clear colour always requires a fresh sample.
  function batch(list){
    if(list.length<3){
      for(const d of list)d.present(q.optics.draw(d.surface,d.rect,d.g));
      return;
    }
    // Bring interleaved independent buttons together. Each lens has its own
    // output canvas. Drawing order within this queue does not change DOM stacking.
    // Group *all* sample settings, even when two galleries are interleaved.
    // Move the whole active group forward, keeping its shared tile intact.
    const groups=new Map(),buckets=[];
    for(const d of list){
      const c=d.g.cfg;
      let sources=groups.get(c.backdrop);
      if(!sources)groups.set(c.backdrop,sources=new Map());
      const key=[c.material,c.frost,c.quality,c.backgroundColor].join('|');
      let bucket=sources.get(key);
      if(!bucket){bucket={active:false,rows:[]};sources.set(key,bucket);buckets.push(bucket)}
      if(d.g.a>.08)bucket.active=true;
      bucket.rows.push(d)
    }
    let cursor=0;
    for(const active of [true,false])for(const bucket of buckets)
      if(bucket.active===active)for(const row of bucket.rows)list[cursor++]=row;
    sheet={x:0,y:0,row:0,copies:[]};
    try{
      for(let i=0;i<list.length;){
        const first=list[i],{cfg}=first.g,b=first.rect;
        let end=i+1;
        const rect={left:b.left-border,top:b.top-border,width:b.width+2*border,height:b.height+2*border};
        if(b.width>0&&b.height>0&&rect.width<=512&&rect.height<=1216){
          while(end<list.length){
            const next=list[end],c=next.g.cfg,r=next.rect;
            if(c.backdrop!==cfg.backdrop||c.material!==cfg.material||c.frost!==cfg.frost||
                c.quality!==cfg.quality||c.backgroundColor!==cfg.backgroundColor)break;
            const x=Math.min(rect.left,r.left-border),y=Math.min(rect.top,r.top-border);
            const width=Math.max(rect.left+rect.width,r.right+border)-x;
            const height=Math.max(rect.top+rect.height,r.bottom+border)-y;
            if(width>512||height>1216)break;
            Object.assign(rect,{left:x,top:y,width,height});
            end++;
          }
        }
        // Keep the allocation stable as a row enters or leaves a scrolling column.
        if(end-i>1){
          rect.width=Math.ceil(rect.width/64)*64;
          rect.height=rect.height>600?1216:Math.ceil(rect.height/128)*128;
        }
        const tile=end-i>1?{rect,ready:false}:null;
        while(i<end){
          const d=list[i++];
          if(!q.optics.draw(d.surface,d.rect,d.g,tile,d.present))d.present(false);
        }
      }
    }finally{
      try{flush()}finally{sheet=null}
    }
  }
  function draw(out,rect,g,tile,present){
    if(!rect.width||!rect.height||rect.width>4096||rect.height>4096||failed)return false;
    if(!gpu)try{gpu=start()}catch(err){
      failed=true;console.warn('Qyin glass: using layered appearance.',err.message);return false;
    }
    const {gl,U,canvas}=gpu;
    if(gl.isContextLost())return false;
    const {cfg,kind,a}=g;
    const d=Math.min(devicePixelRatio||1,cfg.quality==='standard'?1.25:3,Math.sqrt(limit/(rect.width*rect.height)),4096/Math.max(rect.width,rect.height));
    const w=rect.width,h=rect.height;
    const bounds=tile?.rect||{left:rect.left-border,top:rect.top-border,width:w+2*border,height:h+2*border};
    const W=Math.ceil(w*d),H=Math.min(Math.ceil(h*d),Math.floor(limit/W)),rate=Math.min(d,cfg.quality==='standard'?1:1.4);
    const bg=cfg.backdrop,amount=cfg.material??-1;
    if(denied.has(bg))return false;
    const radius=amount<0?1.7*cfg.frost:(.8+15*amount)*cfg.frost;
    const scale=Math.min(rate,.8,1.7/Math.max(1,radius));
    // Register the prefilter with the viewport, independent of batch membership.
    const step=Math.max(1,Math.round(rate/scale)),pitch=step/rate;
    const left=Math.floor(bounds.left/pitch)*pitch,top=Math.floor(bounds.top/pitch)*pitch;
    const bw=Math.ceil((bounds.width+pitch)/pitch),bh=Math.ceil((bounds.height+pitch)/pitch);
    const tw=bw*pitch,th=bh*pitch;
    const r={left,top,width:tw,height:th};
    if(tw*th*rate*rate>3276800)return false;
    try{
      if(!tile?.ready){
        resize(patch,bw*step,bh*step);
        const c=patch.getContext('2d',{alpha:false});
        c.save();
        try{
          c.setTransform(patch.width/tw,0,0,patch.height/th,0,0);
          c.fillStyle=cfg.backgroundColor||'#17222c';c.fillRect(0,0,tw,th);
          c.translate(-r.left,-r.top);
          if(typeof bg==='function'){c.save();try{if(bg(c,r)===false)return false}finally{c.restore()}}
          else{
            const b=bg.getBoundingClientRect();
            if(!b.width||!b.height||bg.complete===false)return false;
            // Respect centred cover/contain for a borderless photo or video.
            // Arbitrary transforms and layered backgrounds need a host painter.
            if(bg.tagName==='VIDEO'||bg.tagName==='IMG'){
              const css=getComputedStyle(bg),fit=css.objectFit;
              const iw=bg.videoWidth||bg.naturalWidth,ih=bg.videoHeight||bg.naturalHeight;
              if(!iw||!ih)return false;
              if(fit==='cover'||fit==='contain'){
                const scale=(fit==='cover'?Math.max:Math.min)(b.width/iw,b.height/ih);
                const [px,py]=css.objectPosition.split(' ');
                const offset=(token,space)=>token?.endsWith('%')?parseFloat(token)*space/100:
                  token?.endsWith('px')?parseFloat(token):space/2;
                c.beginPath();c.rect(b.left,b.top,b.width,b.height);c.clip();
                c.drawImage(bg,b.left+offset(px,b.width-iw*scale),b.top+offset(py,b.height-ih*scale),iw*scale,ih*scale);
              }else c.drawImage(bg,b.left,b.top,b.width,b.height);
            }else c.drawImage(bg,b.left,b.top,b.width,b.height);
          }
          g.overlay?.(c,rect);
        }finally{c.restore()}
        // Downsample into a small filtered texture before displacing the ray.
        resize(blur,bw,bh);
        const f=blur.getContext('2d',{alpha:false});
        f.globalCompositeOperation='copy';
        f.filter=radius>0?'blur('+Math.max(.4,radius/pitch)+'px)':'none';
        f.drawImage(patch,0,0,blur.width,blur.height);
        for(const [i,src] of [patch,blur].entries()){
          gl.activeTexture(gl.TEXTURE0+i);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
        }
        if(tile)tile.ready=true;
      }
      cfg.sampleLabel?.(patch,(rect.left-r.left)*rate,(rect.top-r.top)*rate,w*rate,h*rate);
      place(canvas,W,H);
      if(gl.drawingBufferWidth<canvas.width||gl.drawingBufferHeight<canvas.height)return false;
      gl.viewport(sheet?.x||0,sheet?.y||0,W,H);
      const centerX=rect.left-r.left+w/2;
      gl.uniform4f(U.box,centerX,rect.top-r.top+h/2,w/2,h/2);
      const scaleX=w/(g.w*g.sx),scaleY=h/(g.h*g.sy);
      const rr=Math.min(w/g.sx,h/g.sy)/2;
      gl.uniform4f(U.corners,...(g.radii?g.radii.map(n=>n*Math.min(scaleX,scaleY)):[rr,rr,rr,rr]));
      gl.uniform1f(U.shine,cfg.shine);gl.uniform1f(U.amount,amount);
      gl.uniform1f(U.ambient,cfg.ambient?1:0);gl.uniform1f(U.glint,cfg.glint&&!cfg.reduced?1:0);
      gl.uniform2f(U.atlasSize,tw,th);gl.uniform2f(U.stretch,g.sx,g.sy);gl.uniform2f(U.light,g.lx,g.ly);
      gl.uniform1f(U.power,a);gl.uniform1f(U.pixel,1/d);gl.uniform1f(U.pulse,g.pulse);
      gl.uniform1f(U.focus,centerX);gl.uniform1f(U.bend,cfg.refraction);
      gl.uniform1f(U.kind,({base:1,pill:2,thumb:3,panel:4})[kind]||0);
      gl.uniform1f(U.finish,({crystal:0,soft:1,subtle:2})[cfg.reflection]??1);
      gl.uniform1f(U.thickness,cfg.thickness);gl.uniform1f(U.frost,cfg.frost);gl.uniform1f(U.coat,cfg.opacity);
      gl.uniform1f(U.clarity,cfg.clarity);gl.uniform1f(U.smoothing,cfg.smoothing);
      gl.uniform1f(U.darkInk,cfg.darkInk?1:0);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      if(sheet){
        sheet.copies.push([out,sheet.x,sheet.y,W,H,present]);
        sheet.x+=W;sheet.row=Math.max(sheet.row,H);
        return true;
      }
      resize(out,W,H);
      const display=out.getContext('2d');
      display.globalCompositeOperation='copy';
      display.drawImage(canvas,0,canvas.height-H,W,H,0,0,W,H);
      return !gl.isContextLost();
    } catch(err){
      // Cross-origin resources can taint a canvas. Do not contaminate the next lens.
      // Don't attempt another upload on every video frame after a denied read.
      // The next media load or a fresh subscription clears this source only.
      if(err.name==='SecurityError'&&!g.overlay&&(bg?.tagName==='VIDEO'||bg?.tagName==='IMG'))denied.add(bg);
      patch.width=1;blur.width=1;
      if(!warned.has(out)){warned.add(out);console.warn('Qyin glass: unavailable background.',err.message)}
      return false;
    }
  }
  // Draw a complex, registered backdrop once per revision. The host only
  // supplies its background layer. Device pixels and lifetime are bounded.
  q.sharedBackdrop=(host,paint)=>{
    const canvas=document.createElement('canvas');
    let dirty=true,disposed=false,box,frame=-1;
    function source(ctx){
      if(disposed)return false;
      if(frame!==q.frameId||dirty){
        frame=q.frameId;
        const rect=host.getBoundingClientRect();
        if(!rect.width||!rect.height){dirty=true;return false}
        const {left,top,width:w,height:h}=rect;
        if(dirty||!box||box.width!==w||box.height!==h){
          const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(2097152/(w*h)),4096/Math.max(w,h));
          resize(canvas,Math.ceil(w*ratio),Math.ceil(h*ratio));
          const layer=canvas.getContext('2d');
          layer.save();
          try{
            layer.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
            layer.clearRect(0,0,w,h);
            if(paint(layer,w,h)===false){dirty=true;return false}
            dirty=false;
          }catch(e){dirty=true;throw e}
          finally{layer.restore()}
        }
        box={left,top,width:w,height:h};
      }
      ctx.drawImage(canvas,box.left,box.top,box.width,box.height);
    }
    const cache=q.registerBackdrop(source);
    source.invalidate=()=>{if(!disposed){dirty=true;cache.publish()}};
    source.dispose=()=>{disposed=true;cache.dispose();canvas.width=canvas.height=1};
    return source;
  };
  q.optics={draw,batch,prepare,denied,get unavailable(){return failed},dispose(){if(warm!==null){cancelIdleCallback(warm);warm=null}const old=gpu;gpu=null;old?.close();failed=false;patch.width=blur.width=1},
    get canvas(){return gpu?.canvas}};
  q.refresh();
})(window.QyinGlass);

/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
// Optional portable styles. No selectors, callbacks, photos or device state in a recipe.
(function(root){
  'use strict';
  const types=['button','tabs','slider','switch','surface'];
  const rules={
    tabMode:['smooth','lens','original'],tabIconScale:[1,1.2],tabTextScale:[1,1.15],tabMask:true,tabAccent:true,
    contentMotion:['auto','follow','subtle','fixed'],
    reflection:['crystal','soft','subtle'],appearance:['persistent','interaction'],
    quality:['auto','high','standard','light'],nesting:['blend','through','inherit'],
    glint:true,ambient:true,reduceMotion:true,
    clarity:[0,1],smoothing:[0,1],material:[0,1],damping:[.65,1.5],follow:[.35,2],release:[.35,2],
    thickness:[0,2],refraction:[0,2],frost:[0,2],opacity:[0,2],
    elasticity:[0,2],stretch:[0,2],shine:[0,2]
  };
  function check(ok,key){if(!ok)throw new TypeError('Invalid Qyin recipe · '+key)}
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const name=k=>typeof k==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(k)&&!own(Object.prototype,k)&&k!=='prototype';
  function keys(o,allowed,path){
    check(o && typeof o==='object' && !Array.isArray(o) && [null,Object.prototype].includes(Object.getPrototypeOf(o)),path);
    const ks=Object.keys(o);check(ks.length<=256,path);
    for(const k of ks)check(allowed?allowed.includes(k):name(k),path+'.'+k);
    return ks;
  }
  function style(o,path,theme=true){
    const allowed=Object.keys(rules);if(theme)allowed.push('dark','light');
    for(const k of keys(o,allowed,path)){
      const v=o[k],r=rules[k];
      if(!r){style(v,path+'.'+k,false);continue}
      check(r===true ? typeof v==='boolean' : typeof r[0]==='string' ? r.includes(v)
        : Number.isFinite(v)&&v>=r[0]&&v<=r[1],path+'.'+k);
    }
  }
  function validate(o){
    keys(o,['schema','defaults','scenes'],'root');
    check(o.schema===3,'schema');style(o.defaults,'defaults');
    for(const id of keys(o.scenes,null,'scenes')){
      const s=o.scenes[id];keys(s,['defaults','groups','items'],id);
      style(s.defaults,id+'.defaults');
      for(const t of keys(s.groups,types,id+'.groups'))style(s.groups[t],id+'.'+t);
      for(const key of keys(s.items,null,id+'.items')){
        const entry=s.items[key],path=id+'.'+key;
        keys(entry,['type','style'],path);check(types.includes(entry.type),path+'.type');
        style(entry.style,path);
      }
    }
    return o;
  }
  function parse(text){
    check(typeof text==='string' && text.length<=262144,'length');
    return validate(JSON.parse(text.replace(/^\uFEFF/,'')));
  }
  // Resolve only values the author supplied. A missing item inherits its group.
  function resolve(o,scene,type,id,theme='light'){
    check(name(scene)&&name(id)&&types.includes(type)&&['light','dark'].includes(theme),'target');
    const s=o.scenes[scene],item=s?.items[id],result={};
    check(!item||item.type===type,scene+'.'+id+'.type');
    for(const layer of [o.defaults,s?.defaults,s?.groups[type],item?.style]){
      if(layer)for(const src of [layer,layer[theme]])if(src)for(const k of Object.keys(src))
        if(own(rules,k))result[k]=src[k];
    }
    return result;
  }
  function verifyTargets(o,targets){
    validate(o);
    for(const scene of keys(targets,null,'targets')){
      for(const key of keys(targets[scene],null,'targets.'+scene)){
        check(types.includes(targets[scene][key]),'invalid target '+scene+'.'+key);
      }
    }
    for(const [scene,s] of Object.entries(o.scenes)){
      check(own(targets,scene),'unmapped '+scene);
      for(const [id,v] of Object.entries(s.items))
        check(own(targets[scene],id)&&targets[scene][id]===v.type,'unmapped '+scene+'.'+id);
      for(const t of Object.keys(s.groups))
        check(Object.values(targets[scene]).includes(t),'unmapped '+scene+'.'+t);
    }
    return o;
  }
  const api={parse,resolve,validate,verifyTargets,types,rules};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QyinRecipe=api;
})(globalThis);

/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
(function(q){
  'use strict';
  const controls='a[href],button,input,select,textarea,label,[contenteditable]:not([contenteditable=false]),[role=button],[role=slider],[role=switch],[role=tab],[role=checkbox],[role=textbox],summary,video[controls],audio[controls],.qg-host,[data-qg-interactive]';
  q.register('surface',m=>{
    const el=m.el;
    if(el.matches('input,textarea,select,img,canvas,video,svg,table,tr,br,hr'))
      throw new TypeError('Use a layout container around this element');
    q.host(m,el);m.mark(el,'qg-surface');
    const draw=q.lens(m,'panel'), light=q.layer(m,'qg-light');
    const lens=light.previousElementSibling;
    // A host may replace its direct text or children without replacing the host.
    const content=new MutationObserver(()=>{
      if(lens.parentNode!==el||light.parentNode!==el){
        el.append(lens,light);m.refresh();
      }
    });
    content.observe(el,{childList:true});
    m.undo(()=>content.disconnect());
    const press=new q.Press(m.spring);
    let pointer=null,lx=0,ly=0,inspecting=false;
    const overChild=e=>{
      const c=e.target.closest?.(controls);
      return c&&c!==el&&el.contains(c);
    };
    function shine(e){
      if(inspecting)return;
      if(!m.cfg.glint||m.cfg.reduced||overChild(e)||q.off(el)||(m.cfg.appearance==='interaction'&&!m.visible)){hide();return}
      const b=el.getBoundingClientRect();
      lx=e.clientX-b.left;ly=e.clientY-b.top;
      light.style.setProperty('--qg-x',lx+'px');light.style.setProperty('--qg-y',ly+'px');
      light.style.opacity=String(q.clamp(m.cfg.shine*.95));
    }
    function hide(){if(!inspecting)light.style.opacity='0'}
    function end(e){
      if(!pointer || e?.pointerId!=null&&pointer.id!==e.pointerId)return;
      const hit=e?.type==='pointerup'&&!pointer.drag&&!overChild(e)&&el.contains(e.target)&&!q.off(el);
      press.lift(!!hit,m.cfg);
      pointer=null;m.wake();hide();
    }
    // Observe only. The host still decides gesture ownership, selection and activation.
    m.on(el,'pointerdown',e=>{
      if(pointer&&pointer.id!==e.pointerId){end();hide();return}
      if(!e.isPrimary||e.button!==0||q.off(el)||overChild(e))return;
      shine(e);
      if(!m.cfg.interactive)return;
      pointer={x:e.clientX,y:e.clientY,id:e.pointerId};
      press.touch(m.cfg.reduced);m.wake();
    },{passive:true});
    m.on(el,'pointermove',e=>{
      if(!e.isPrimary)return;
      shine(e);
      if(pointer&&pointer.id===e.pointerId){
        const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
        pointer.drag ||= Math.hypot(dx,dy)>7;
        press.move(dx,dy,Math.min(el.clientWidth,el.clientHeight),m.cfg);m.wake();
      }
    },{passive:true});
    if(m.cfg.inspectable)m.previewPress=on=>{
      if(inspecting===on)return;
      inspecting=on;
      if(on)press.touch(m.cfg.reduced);
      else{press.lift(false,m.cfg);hide()}
      m.wake();
    };
    m.cancel=()=>{end();hide()};
    m.on(el,'pointerleave',m.cancel);
    m.on(el,'pointercancel',m.cancel);
    m.on(el,'pointerup',e=>{end(e);hide()});
    m.on(window,'blur',m.cancel);m.on(document,'scroll',m.cancel,true);
    m.on(el,'focusin',()=>m.wake());
    m.on(el,'focusout',()=>m.wake());
    m.on(el,'click',e=>{
      if(!e.detail&&m.cfg.interactive&&!overChild(e)&&!q.off(el)){
        press.touch(m.cfg.reduced);press.lift(true,m.cfg);m.wake();
      }
    });
    // Use the common frame clock. Layout, focus, ARIA and gesture ownership
    // stay with the host. A re-grab samples the live position, never an endpoint.
    let opening,previous;
    const state=()=>opening??=m.spring(0,19,.92);
    m.expand=open=>{
      const s=state();s.t=open?1:0;
      if(m.cfg.reduced)s.reset(s.t);
      m.wake();
    };
    m.seekExpansion=value=>{
      if(!Number.isFinite(value))throw new TypeError('Expected finite progress');
      state().reset(q.clamp(value));m.wake();
    };
    m.releaseExpansion=(speed=0)=>{
      const s=state();s.v=Number.isFinite(speed)?q.clamp(speed,-4,4):0;
      const open=s.x+s.v*.12>=.5;m.expand(open);return open;
    };
    Object.defineProperty(m,'expansion',{get:()=>q.clamp(opening?.x??0)});
    const moveVars=['--qg-content-x','--qg-content-y'];
    const initial=moveVars.map(k=>[k,el.style.getPropertyValue(k),el.style.getPropertyPriority(k)]);
    let adjusted=false;
    function restore(){if(adjusted)for(const [k,v,priority] of initial)el.style.setProperty(k,v,priority);adjusted=false}
    m.undo(restore);
    m.step=()=>press.step(m.cfg);
    m.pending=()=>press.wait;
    m.paint=()=>{
      if(opening&&m.expansion!==previous){
        previous=m.expansion;
        // The host moves the shell. Content fades at its native scale.
        m.cfg.onExpansion?.(previous,q.clamp((previous-.32)/.68));
      }
      const w=el.clientWidth,h=el.clientHeight;
      if(!w||!h)return;
      if(inspecting){
        lx=w*.35;ly=h*.24;
        light.style.setProperty('--qg-x',lx+'px');light.style.setProperty('--qg-y',ly+'px');
        light.style.opacity=String(m.cfg.glint&&!m.cfg.reduced?q.clamp(m.cfg.shine*.95):0);
      }
      const g=press.geometry(m.cfg);
      const amount=m.cfg.interactive?.24:0;
      const focus=(q.holdsFocus?q.holdsFocus(el):el.matches(':focus-within'))?1:0; /* fork: Hearth tiles take focus on click; see styles/glassPolicy.ts holdsFocus */
      const gain=m.cfg.contentMotion==='follow'?1:m.cfg.contentMotion==='subtle'?.35:0;
      if(gain&&!focus){
        adjusted=true;
        el.style.setProperty(moveVars[0],g.x*9*gain+'px');el.style.setProperty(moveVars[1],g.y*9*gain+'px');
      }else restore();
      const visible=m.cfg.appearance==='interaction'?Math.max(focus,press.p.x):press.p.x;
      if(m.cfg.reduced||!m.cfg.glint)hide();
      draw(w/2+g.x*9,h/2+g.y*9,w,h,1+(g.sx-1)*amount*Math.min(1,160/w),
        1+(g.sy-1)*amount*Math.min(1,160/h),visible,
        g.a*(2*lx/w-1),g.a*(2*ly/h-1),g.pulse*amount);
      if(!m.visible)hide();
      light.style.borderRadius=lens.style.borderRadius;
      light.style.clipPath=lens.style.clipPath;
    };
  });
})(window.QyinGlass);

/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
(function(q) {
  'use strict';
  q.register('button',m=>{
    const el=m.el;
    q.host(m,el);m.mark(el,'qg-button');
    const press=new q.Press(m.spring);
    const lens=q.lens(m),decoration=el.lastElementChild;
    // The application may update a text-only label after an action.
    // Only opt in for plain DOM buttons. Leave framework-owned children alone.
    const wrapped=new Set();
    function syncLabel(){
      for(const span of wrapped){
        if(span.parentNode!==el||!m.cfg.wrapText){
          if(span.parentNode===el)span.replaceWith(...span.childNodes);
          wrapped.delete(span);
        }
      }
      if(!m.cfg.wrapText||el.isContentEditable)return;
      for(const text of Array.from(el.childNodes)){
        if(text.nodeType!==3||!text.data.trim())continue;
        const span=document.createElement('span');span.setAttribute('data-qg-glyph','');
        span.style.display='inline-block';text.replaceWith(span);span.append(text);wrapped.add(span);
      }
    }
    m.undo(()=>{for(const span of wrapped)if(span.parentNode===el)span.replaceWith(...span.childNodes)});
    const content=new MutationObserver(()=>{
      syncLabel();
      if(decoration.parentNode!==el){el.append(decoration);m.refresh()}
    });
    const hadIsolation=el.classList.contains('qg-isolate-press');
    m.measure=()=>{
      syncLabel();
      el.classList.toggle('qg-isolate-press',hadIsolation||!!m.cfg.isolatePress);
    };
    m.undo(()=>el.classList.toggle('qg-isolate-press',hadIsolation));
    content.observe(el,{childList:true});
    m.undo(()=>content.disconnect());
    let localX=0,localY=0,block=false,held=false,stopTimer;
    const initial=['--qg-tx','--qg-ty','--qg-scale'].map(k=>[k,el.style.getPropertyValue(k),el.style.getPropertyPriority(k)]);
    // Keep the hit target stationary. Only the visual layer follows the spring.
    // Host decoration is ambiguous (badges can be pseudo-elements). Only
    // suppress known duplicate paint and press transforms on explicit opt-in.
    const hadLift=el.classList.contains('qg-lifted');
    function lift(active){
      el.classList.toggle('qg-lifted',active && !m.cfg.keepHostPaint);
    }
    m.undo(()=>el.classList.toggle('qg-lifted',hadLift));
    const hadBare=el.classList.contains('qg-bare');
    const inside=e=>{
      const r=el.getBoundingClientRect();
      return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
    };
    function suppress(){
      block=true;clearTimeout(stopTimer);stopTimer=setTimeout(()=>block=false,600);
    }
    function keyboardPulse(){localX=localY=0;press.touch(m.cfg.reduced);press.lift(true,m.cfg);m.wake()}
    m.pulse=keyboardPulse;
    // An opt-in visual inspection. Never synthesize a pointer, focus or click.
    if(m.cfg.inspectable)m.previewPress=on=>{
      if(on){localX=localY=0;press.touch(m.cfg.reduced)}
      else press.lift(false,m.cfg);
      m.wake();
    };
    q.gesture(m,el,{
      start(e){
        const b=el.getBoundingClientRect();
        localX=q.clamp(2*(e.clientX-b.left)/b.width-1,-1,1);
        localY=q.clamp(2*(e.clientY-b.top)/b.height-1,-1,1);
        block=held=false;lift(true);
        press.touch(m.cfg.reduced);
      },
      move(e,p,dx,dy){
        const r=el.getBoundingClientRect();
        press.move(dx,dy,Math.min(r.width,r.height*1.45),m.cfg);
      },
      end(e,p){
        const tap=e&&inside(e)&&!p.drag&&!held;
        if(!tap)suppress();
        press.lift(!!tap,m.cfg);
      }
    });
    // Existing long-press handlers can indicate that their menu consumed this tap.
    m.consume=()=>{held=true;suppress()};
    m.on(el,'click',e=>{
      if(q.off(el)||(block&&e.detail)){
        e.preventDefault();e.stopImmediatePropagation();block=false;return;
      }
      if(!e.detail)keyboardPulse();
    },true);
    m.undo(()=>{clearTimeout(stopTimer);for(const [k,v,p] of initial)el.style.setProperty(k,v,p)});
    m.step=()=>press.step(m.cfg);
    m.pending=()=>press.wait;
    m.paint=()=>{
      const w=el.clientWidth,h=el.clientHeight, t=press.geometry(m.cfg,!!m.cfg.play);
      const span=Math.min(w,h*1.45),dx=span*t.x,dy=span*t.y;
      lift(press.p.x>0||press.p.t>0||dx!==0||dy!==0||t.pulse!==0);
      const ratio=span/Math.max(w,1);
      const lx=q.clamp(t.x*4+localX*(1-ratio)*t.a,-1,1);
      const ly=q.clamp(t.y*4+localY*(1-ratio)*t.a,-1,1);
      const gain=m.cfg.contentMotion==='fixed'?0:m.cfg.contentMotion==='subtle'?.35:1;
      el.style.setProperty('--qg-tx',dx*gain+'px');el.style.setProperty('--qg-ty',dy*gain+'px');
      el.style.setProperty('--qg-scale',gain===1?t.mark:1+(t.mark-1)*gain);
      el.classList.toggle('qg-bare',m.cfg.appearance==='interaction');
      lens(w/2+dx,h/2+dy,w,h,1+(t.sx-1)*ratio,t.sy,press.p.x,lx,ly,t.pulse);
    };
    m.undo(()=>el.classList.toggle('qg-bare',hadBare));
  });
})(window.QyinGlass);

/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
(function(q){
  'use strict';
  q.register('tabs',m=>{
    const el=m.el;
    q.host(m,el);m.mark(el,'qg-tabs');
    const base=q.lens(m,'base'),pill=q.lens(m,'pill');
    const pos=m.spring(0,39,.86),press=m.spring(),speed=m.spring(0,41,.9),width=m.spring(0,39,.86);
    const ink=q.layer(m,'qg-ink');
    ink.inert=true;
    let items=[],available=[],chosen=null,rect,origin,stride,hold=null,first=true,suppressed=false;
    const selector=()=>m.cfg.items||'[data-qg-tab],[role="tab"]';
    function getActual(){
      const index=m.cfg.getSelected?.();
      if(Number.isInteger(index))return items[index];
      return items.find(i=>i.node.matches('[aria-selected="true"],[aria-current]:not([aria-current="false"])'));
    }
    const u=e=>(e.clientX-rect.left-origin)/stride;
    function closest(x,prefer){
      let next=available[0];
      for(const it of available){
        const d=Math.abs(x-it.x),last=Math.abs(x-next.x);
        if(d<last-.00001||(Math.abs(d-last)<.00001&&prefer&&Math.abs(prefer.x-it.x)<Math.abs(prefer.x-next.x)))next=it;
      }
      return next;
    }
    function setTarget(it,immediate=false){
      if(!it)return;
      pos.t=it.x;width.t=it.w;
      if(immediate){pos.reset(it.x);width.reset(it.w)}
    }
    function select(it,notify){
      if(!it||q.off(it.node))return;
      const changed=chosen?.node!==it.node;
      chosen=it;
      if(notify&&changed){
        if(m.cfg.onSelect)m.cfg.onSelect(it.index,it.node);
        else it.node.click();
      }
      chosen=getActual()||it;
      if(!hold){setTarget(chosen);m.wake()}
    }
    m.sync=()=>{if(!hold)select(getActual()||items[chosen?.index]||available[0],false)};
    m.select=i=>{select(items[i],false)};
    const children=()=>Array.from(el.querySelectorAll(selector())).filter(n=>!ink.contains(n)&&!n.closest('[data-qg-action]'));
    // Real controls remain in place. Only inert, validated foreground fragments
    // are projected into the two complementary clips. No optical resampling.
    let dirty=true,faces=[],lightOffset=0,builds=0;
    const native=[],limited=[],overflow=[];
    m.tabReport=()=>({builds,native:native.slice(),limited:limited.slice(),overflow:overflow.slice(),
      mask:m.cfg.tabMask!==false,mode:m.cfg.tabMode});
    if(document.fonts?.addEventListener)m.on(document.fonts,'loadingdone',m.refresh);
    const hidden=new Set();
    const contrast=matchMedia('(forced-colors: active)');
    if(contrast.addEventListener)m.on(contrast,'change',m.refresh);
    function restore(){
      for(const n of hidden)n.classList.remove('qg-label-source');
      hidden.clear()
    }
    m.undo(restore);
    const ease=t=>{t=q.clamp(t);return t*t*(3-2*t)};
    function shape(x,y,w,h,rx,ry){
      const l=x-w/2,t=y-h/2,r=x+w/2,b=y+h/2,a='A'+rx+' '+ry+' 0 0 1 ';
      return 'M'+(l+rx)+' '+t+'H'+(r-rx)+a+r+' '+(t+ry)+'V'+(b-ry)+a+(r-rx)+' '+b+
        'H'+(l+rx)+a+l+' '+(b-ry)+'V'+(t+ry)+a+(l+rx)+' '+t+'Z'
    }
    function span(name,host){
      const n=document.createElement('span');n.className=name;host.append(n);return n
    }
    function parts(node){
      return [...node.querySelectorAll('.qg-label-icon,.qg-label-text')].map(n=>[n,n.classList.contains('qg-label-icon')])
    }
    function fragment(it){
      const src=it.node,cs=getComputedStyle(src);
      if(!it.w||!it.h||src.isContentEditable||src.hasAttribute('data-qg-native')||
        src.querySelector('button,a,input,video,audio,canvas,iframe,style,script,object,[contenteditable],[tabindex],[role=button]'))return;
      // Generated icons and SVG references may depend on host selectors or IDs.
      // Keep the original foreground visible when it cannot be projected safely.
      const generated=n=>['::before','::after'].some(p=>{
        const v=getComputedStyle(n,p).content;
        return v&&v!=='normal'&&v!=='none'&&v!=='""'&&v!=="''"
      });
      if(cs.display.includes('grid')||generated(src)||src.querySelector('svg [id],svg use,svg defs,svg image,svg a'))return;
      const mark=document.createElement('span');
      mark.className='qg-ink-item';
      const style=mark.style;
      for(const k of ['font','fontSize','fontWeight','fontFamily','fontStyle','lineHeight','letterSpacing','textAlign',
        'textIndent','textTransform','whiteSpace','alignItems','justifyContent','flexDirection','gap','padding',
        'fontVariantNumeric','fontFeatureSettings','wordSpacing','direction','opacity','textShadow'])
        style[k]=cs[k];
      if(!cs.display.includes('flex')){
        style.alignItems='center';style.justifyContent=cs.textAlign==='center'?'center':
          ['end','right'].includes(cs.textAlign)?'flex-end':'flex-start'
      }
      const px=k=>parseFloat(cs[k])||0;
      const l=px('borderLeftWidth'),t=px('borderTopWidth');
      style.left=it.cx-it.w/2+l+'px';style.top=it.top+t+'px';
      style.width=it.w-l-px('borderRightWidth')+'px';style.height=it.h-t-px('borderBottomWidth')+'px';
      for(const child of src.childNodes){
        if(child.nodeType===3){
          if(child.textContent.trim())span('qg-label-text',mark).textContent=child.textContent;
          continue
        }
        if(child.nodeType!==1)continue;
        if(!child.matches('svg,span,b,i,strong,small,em')||child.querySelector('foreignObject,animate,set,animateTransform'))return;
        const originals=[child,...child.querySelectorAll('*')];
        if(originals.some(n=>!n.matches('svg,svg *,span,b,i,strong,small,em')||n.localName.includes('-')||
          [...n.attributes].some(a=>/^(href|xlink:href|src|is)$/i.test(a.name)&&!a.value.startsWith('#'))))return;
        const copy=child.cloneNode(true),nodes=[copy,...copy.querySelectorAll('*')];
        let tagged=false;
        for(const [j,node] of nodes.entries()){
          const orig=originals[j],role=orig.hasAttribute('data-qg-icon')?'icon':orig.hasAttribute('data-qg-text')?'text':'';
          if(role){node.classList.add('qg-label-'+role);tagged=true}
          for(const attr of [...node.attributes])
            if(/^(id|name|role|tabindex|autofocus|on.*|aria-.*|data-qg-.*)$/i.test(attr.name))node.removeAttribute(attr.name);
          if(node instanceof HTMLElement){
            if(generated(orig))return;
            const s=getComputedStyle(orig);
            for(const k of ['fontSize','fontWeight','fontFamily','lineHeight','letterSpacing','whiteSpace',
              'alignItems','justifyContent','flexDirection','gap','overflow','textOverflow','opacity','textTransform'])
              node.style[k]=s[k];
            if(s.display!=='inline')node.style.display=s.display;
            if(s.color!==getComputedStyle(orig.parentElement).color)node.style.color=s.color;
            for(const k of ['fontStyle','fontVariantNumeric','fontFeatureSettings','wordSpacing','padding','margin','textAlign','verticalAlign','textShadow','borderRadius','boxShadow','backgroundColor'])
              node.style[k]=s[k];
            if(s.position==='absolute'||s.position==='relative'){
              node.style.position=s.position;
              if(s.position==='absolute')for(const k of ['top','left','width','height'])node.style[k]=s[k]
            }
            if(orig.hasAttribute('data-qg-icon')&&s.display!=='inline'){
              node.style.width=s.width;node.style.height=s.height
            }
          }
          if(node instanceof SVGElement && !node.matches('svg')){
            // Keep colour changes from host-only selectors, including two-tone strokes.
            const s=getComputedStyle(orig),parent=getComputedStyle(orig.parentElement);
            for(const k of ['fill','stroke','strokeWidth','fillOpacity','strokeOpacity','opacity','strokeLinecap','strokeLinejoin']){
              if(s[k]!==parent[k]||k==='opacity')node.style[k]=s[k]===s.color?'currentColor':s[k]
            }
          }
          if(node.matches('svg')){
            const s=getComputedStyle(orig);
            for(const k of ['width','height','strokeWidth','strokeLinecap','strokeLinejoin','display','flexShrink'])node.style[k]=s[k];
            for(const k of ['fill','stroke'])node.style[k]=s[k]===s.color?'currentColor':s[k];
          }
        }
        if(!tagged)copy.classList.add(child.matches('svg,i')||(!child.textContent.trim()&&child.querySelector('svg'))?'qg-label-icon':'qg-label-text');
        mark.append(copy)
      }
      return mark.childElementCount?{mark,color:cs.color}:null
    }
    function plane(cfg,side,divider){
      const half=span('qg-ink-plane',ink);
      if(side)half.style.clipPath=side<0?'inset(-50% '+(100-divider)+'% -50% -50%)':'inset(-50% -50% -50% '+divider+'%)';
      const lower=span('qg-ink-plane',half),upper=span('qg-ink-plane',half);
      upper.style.color=cfg.accent||'var(--qg-accent,currentColor)';
      return {lower,upper,cfg,list:[]}
    }
    function updateInk(){
      restore();ink.replaceChildren();faces=[];dirty=false;
      builds++;native.length=limited.length=overflow.length=0;
      if(m.cfg.highlight===false||!globalThis.CSS?.supports('clip-path','path(evenodd,"M0 0H1V1Z")')||
          contrast.matches)return;
      const compare=m.cfg.tabComparison?.(el);
      const legacy=!compare&&m.cfg.tabMode==='original';
      if(legacy&&m.cfg.tabAccent===false)return;
      if(compare)faces.push(plane(compare.style,-1,compare.percent));
      faces.push(plane(m.cfg,compare?1:0,compare?.percent));
      // Read all original styles together before concealing any source.
      const fragments=items.map(fragment);
      for(const [i,it] of items.entries()){
        const f=fragments[i];
        if(!f){if(it.enabled&&it.w&&it.h)native.push(i);continue}
        if(!legacy&&!it.node.classList.contains('qg-label-source')){
          hidden.add(it.node);it.node.classList.add('qg-label-source')
        }
        for(const view of faces){
          const low=legacy?null:f.mark.cloneNode(true),high=f.mark.cloneNode(true);
          if(low)low.style.color=f.color;
          if(!it.enabled||view.cfg.tabAccent===false)high.style.color=f.color;
          if(!legacy)view.lower.append(low);
          view.upper.append(high);
          if(!legacy)view.list.push({it,low:parts(low),high:parts(high),active:false})
        }
      }
      // Measure projected content only when it changes. Never shrink the host's font.
      for(const view of faces)for(const slot of view.list){
        const {it,high,low}=slot;
        if(!it.enabled)continue;
        for(const [i,part] of high.entries()){
          const [n,icon]=part,box=n.getBoundingClientRect(),width=box.width;
          const clipped=!icon&&(n.scrollWidth>n.clientWidth+1||box.height>it.h+1);
          const mid=box.left+width/2-rect.left-el.clientLeft;
          const spare=it.w*.94-width-2*Math.abs(mid-it.cx);
          const cap=clipped?0:width>0?Math.max(0,spare/width):0;
          part[2]=low[i][2]=cap;
          if(view.cfg===m.cfg&&m.cfg.tabMode!=='original'){
            if(cap+.001<(icon?m.cfg.tabIconScale:m.cfg.tabTextScale)-1&&!limited.includes(it.index))limited.push(it.index);
            if((clipped||width>it.w+1)&&!overflow.includes(it.index))overflow.push(it.index)
          }
        }
      }
    }
    function zoom(parts,art,text,offset){
      for(const [n,icon,cap=0] of parts){
        const amount=Math.min(icon?art:text,cap);
        n.style.translate=amount&&offset?amount*offset+'px':'';
        n.style.scale=amount?String(1+amount):''
      }
    }
    function paintInk(w,h,cx,W,H,sx,sy,focus){
      if(dirty){
        appearance.disconnect();
        updateInk();
        for(const it of items)appearance.observe(it.node,{subtree:true,attributeFilter:['class','style']})
      }
      const tw=W*sx,th=H*sy,r=Math.min(W,H)/2;
      if(!faces.length)return;
      const path=shape(cx,h/2,tw,th,r*sx,r*sy);
      for(const {cfg,lower,upper,list} of faces){
        const intensity=available.length?(cfg.appearance==='interaction'?focus:1):0;
        const original=cfg.tabMode==='original',lens=cfg.tabMode==='lens';
        const enabled=intensity>0&&tw>0;
        lower.style.clipPath=!original&&enabled&&cfg.tabMask!==false?
          'path(evenodd,"M-100 -100H'+(w+100)+'V'+(h+100)+'H-100Z'+path+'")':'';
        upper.style.opacity=original?(cfg.tabAccent===false?0:intensity):+enabled;
        upper.style.clipPath=original?'inset('+((h-th)/2)+'px '+(w-cx-tw/2)+'px '+((h-th)/2)+'px '+(cx-tw/2)+'px round 999px)':'path("'+path+'")';
        if(original)continue;
        if(cfg.appearance==='interaction'&&cfg.tabAccent!==false)
          upper.style.color='color-mix(in srgb,'+(cfg.accent||'var(--qg-accent,currentColor)')+' '+(100*intensity)+'%,currentColor)';
        for(const slot of list){
          const {it,low,high}=slot,dx=it.cx-cx,gap=Math.abs(dx),reach=(tw+it.w)/2;
          if(!enabled||!it.enabled||gap>reach+6){
            if(slot.active){zoom(low,0,0,0);zoom(high,0,0,0);slot.active=false}
            continue
          }
          slot.active=true;
          const edge=lens?ease((gap/Math.max(1,tw/2)-.28)/.69):0;
          const gain=intensity*(lens?1-.61*edge:ease(1-gap/Math.max(1,reach)));
          const art=(cfg.tabIconScale-1)*gain,text=(cfg.tabTextScale-1)*gain;
          zoom(high,art,text,lens?dx*(1-.90*edge):0);
          if(!lens&&cfg.tabMask!==false)zoom(low,art,text,0)
        }
      }
    }
    m.measure=(reuse=false)=>{
      const previous=chosen?.node,prior=items;
      rect=el.getBoundingClientRect();
      const before=el.clientLeft,top=el.clientTop;
      items=children().map((node,index)=>{
        const b=node.getBoundingClientRect();
        return {node,index,enabled:!q.off(node),cx:b.left-rect.left-before+b.width/2,w:b.width,h:b.height,top:b.top-rect.top-top}
      });
      available=items.filter(it=>it.w&&it.h&&!q.off(it.node)).sort((a,b)=>a.cx-b.cx);
      origin=available[0]?.cx??0;stride=Math.max(1,available[0]?.w||1);
      for(const it of items)it.x=(it.cx-origin)/stride;
      origin+=before;
      chosen=getActual()||items.find(it=>it.node===previous)||items[m.cfg.selected??0]||available[0];
      if(!hold&&chosen&&available.length)setTarget(chosen,first);
      if(available.length)first=false;
      if(!reuse||items.length!==prior.length||items.some((it,i)=>{
        const old=prior[i];
        return old.node!==it.node||old.enabled!==it.enabled||old.cx!==it.cx||old.top!==it.top||old.w!==it.w||old.h!==it.h
      }))dirty=true;
      if(!dirty)for(const view of faces)for(const slot of view.list)slot.it=items[slot.it.index];
    };
    let inspecting=false;
    if(m.cfg.inspectable)m.previewPress=on=>{
      if(hold)return;
      inspecting=on;
      if(on){press.tune(28,.78);press.t=1}
      m.wake();
    };
    m.step=()=>{
      if(!inspecting&&!hold&&press.t&&(m.cfg.reduced||(Math.abs(pos.x-pos.t)<.105&&Math.abs(pos.v)<2.8))){
        press.tune(18.5/m.cfg.release,.72);press.t=0;
      }
      speed.t=Math.min(1,Math.abs(pos.v)/8);
    };
    m.pending=()=>!inspecting&&!hold&&!!press.t;
    m.paint=()=>{
      const w=el.clientWidth,h=el.clientHeight;
      const a=m.cfg.reduced?0:press.x,stretch=speed.x*m.cfg.stretch;
      const sx=1+a*(.15+.28*stretch),sy=1+a*(.29-.24*stretch);
      const cx=origin-el.clientLeft+pos.x*stride,W=width.x,H=Math.max(1,h-2*(m.cfg.inset??6));
      const focus=q.clamp(press.x);
      const reveal=m.cfg.appearance==='interaction';
      base(w/2,h/2,w,h,1,1,reveal?focus:.35*focus);
      let light=q.clamp(pos.v/12,-1,1);
      if(m.cfg.glint&&!m.cfg.reduced&&m.cfg.tabMode!=='original')
        light+=lightOffset*focus*(1-Math.abs(light));
      pill(cx,h/2,available.length?W:0,H,sx,sy,focus,light);
      paintInk(w,h,cx,W,H,sx,sy,focus);
    };
    q.gesture(m,el,{
      start(e,p){
        if(e.target.closest('[data-qg-action],.qg-button'))return false;
        m.measure(true);
        if(!available.length||items.some(it=>it.node.contains(e.target)&&q.off(it.node)))return false;
        const t=u(e),near=closest(t,chosen);
        const pick=Math.abs(t-pos.x)<.51?pos.x:near.x;
        hold={offset:t-pick,from:chosen};
        lightOffset=q.clamp(hold.offset*1.6,-.72,.72);
        press.tune(28,.78);press.t=1;
        pos.tune(39*m.cfg.follow,.86);width.tune(39,.86);
        pos.t=pick;width.t=near.w;
        e.preventDefault();suppressed=false;
      },
      move(e,p,dx){
        const weight=Math.max(0,1-Math.abs(dx)/stride*2);
        lightOffset=q.clamp(hold.offset*1.6,-.72,.72)*weight;
        const t=u(e)-hold.offset*weight;
        const bounded=q.clamp(t,available[0].x,available[available.length-1].x);
        pos.t=bounded+.18*Math.tanh(t-bounded);
        width.t=closest(t,hold.from).w;
      },
      end(e,p){
        const from=hold.from;hold=null;
        const valid=e&&e.clientY>=rect.top-72&&e.clientY<=rect.bottom+72;
        const it=valid?closest(u(e),from):null;
        const picked=it&&!q.off(it.node)?it:getActual()||chosen;
        const cap=.55+6.8*Math.abs((picked?.x??0)-pos.x);
        pos.v=cap*Math.tanh(pos.v/cap);
        pos.tune((valid?17.8:23)/m.cfg.release,.85);width.tune(pos.k,.85);
        suppressed=true;
        if(it?.node===chosen?.node&&!p.drag&&m.cfg.reselect){
          if(m.cfg.onSelect)m.cfg.onSelect(it.index,it.node);else it.node.click();
        }
        select(picked,!!it);
        setTarget(getActual()||chosen);
      }
    });
    m.on(el,'click',e=>{
      if(e.target.closest('[data-qg-action],.qg-button'))return;
      if(suppressed&&e.detail){e.stopImmediatePropagation();e.preventDefault();suppressed=false;return}
      const item=items.find(it=>it.node.contains(e.target));
      if(!item)return;
      if(q.off(item.node)){e.preventDefault();e.stopImmediatePropagation();return}
      // Native keyboard and accessibility clicks also reach callback-only integrations.
      if(m.cfg.onSelect&&item.node!==chosen?.node)m.cfg.onSelect(item.index,item.node);
      queueMicrotask(()=>select(getActual()||item,false));
    },true);
    m.on(el,'keydown',e=>{
      if(!m.cfg.keyboard||!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
      const i=available.findIndex(it=>it.node.contains(e.target));
      if(i<0)return;
      const n=available.length;
      const j=e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowLeft'?-1:1)+n)%n;
      e.preventDefault();available[j].node.focus();select(available[j],true);
    });
    // Only observe host style mutations, never the per-frame transforms in the mirrors.
    const appearance=new MutationObserver(()=>{dirty=true;m.refresh()});
    const watch=new MutationObserver(records=>{
      if(records.every(r=>ink.contains(r.target)))return;
      dirty=true;
      if(hold&&records.some(r=>!ink.contains(r.target)&&(r.type==='childList'||['disabled','aria-disabled','hidden'].includes(r.attributeName))))m.cancel();
      m.refresh();
    });
    watch.observe(el,{subtree:true,childList:true,characterData:true,attributeFilter:['aria-selected','aria-current','disabled','aria-disabled','hidden','data-qg-native','data-qg-icon','data-qg-text','d','fill','stroke','viewBox']});
    m.undo(()=>{watch.disconnect();appearance.disconnect()});
  });
})(window.QyinGlass);

/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
(function(q){
  'use strict';
  // Keep the native input as the single keyboard, form and accessibility target.
  q.track=(m,toggle)=>{
    const el=m.el;
    if(el.type!==(toggle?'checkbox':'range'))throw TypeError('Use an input[type='+(toggle?'checkbox':'range')+']');
    const host=document.createElement('span'), focused=el===document.activeElement;
    host.className=toggle?'qg-switch':'qg-slider';
    if(!el.parentNode)throw Error('Mount the input in its form before applying Qyin glass');
    el.before(host);host.append(el);q.host(m,host);
    m.undo(()=>{if(el.parentNode===host&&host.parentNode)host.before(el);host.remove()});
    if(focused)el.focus({preventScroll:true});
    const bar=q.layer(m,'qg-bar'),fill=q.layer(m,'qg-fill',bar),lens=q.lens(m,'thumb');
    const resting=q.layer(m,'qg-resting');
    const pos=m.spring(0,toggle?27:55,toggle?.82:.92),press=m.spring();
    let rect,rtl,first=true,drag=null,changed=false,waiting=false,value=0;
    const lo=()=>el.min===''?0:+el.min;
    const hi=()=>el.max===''?100:+el.max;
    const percent=()=>toggle?Number(el.checked):q.clamp((el.valueAsNumber-lo())/(hi()-lo()||1));
    function readValue(){
      if(!drag)pos.t=percent();
      host.classList.toggle('qg-disabled',q.off(el));
    }
    function sync(){readValue();m.wake()}
    m.sync=sync;
    function measure(){
      rect=host.getBoundingClientRect();rtl=getComputedStyle(el).direction==='rtl';
      host.classList.toggle('qg-rtl',rtl);
      if(first){pos.reset(percent());first=false}
      readValue();
    }
    m.measure=measure;
    const tw=()=>toggle?Math.min(rect.height-6,rect.width*.52):Math.min(m.cfg.thumbWidth??42,rect.width*.45);
    const margin=()=>tw()/2+(toggle?3:0);
    const span=()=>Math.max(1,rect.width-2*margin());
    const at=e=>{
      const t=q.clamp((e.clientX-rect.left-margin())/span());
      return rtl?1-t:t;
    };
    const fire=name=>el.dispatchEvent(new Event(name,{bubbles:true}));
    const probe=document.createElement('input');probe.type='range';
    function range(t,commit=false){
      for(const name of ['min','max','step'])probe[name]=el[name];
      probe.valueAsNumber=lo()+t*(hi()-lo());
      value=probe.valueAsNumber;
      pos.t=q.clamp((value-lo())/(hi()-lo()||1));
      if(!commit)m.cfg.onPreview?.(value);
      if((!m.cfg.defer||commit)&&el.value!==probe.value){
        // Controlled inputs can track writes through an instance property.
        // Use the browser setter so the framework observes the native input event.
        const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
        setter.call(el,probe.value);changed=true;fire('input');
      }
    }
    q.gesture(m,host,{
      start(e,p){
        if(q.off(el))return false;
        e.preventDefault();el.focus({preventScroll:true});measure();
        drag=p;changed=false;waiting=false;p.value=percent();
        pos.tune(toggle?39:55,toggle?.86:.92);press.tune(28,.78);press.t=1;
        if(!toggle)range(at(e));
      },
      move(e,p,dx){
        if(toggle)pos.t=q.clamp(p.value+dx*(rtl?-1:1)/span());
        else range(at(e));
      },
      end(e,p){
        if(!drag)return;
        if(toggle){
          if(e&&Math.abs(e.clientY-(rect.top+rect.height/2))<=rect.height/2+72&&!q.off(el)){
            const target=p.drag?pos.t>=.5:!Boolean(p.value);
            if(target!==el.checked)el.click();
          }
          pos.tune(27/m.cfg.release,.82);waiting=true;
        }else{
          if(e&&Math.abs(e.clientY-(rect.top+rect.height/2))<=rect.height/2+72&&!q.off(el)){
            range(at(e),true);if(changed)fire('change');
          } else m.cfg.onCancel?.(el.valueAsNumber);
          press.tune(28/m.cfg.release,.78);press.t=0;
        }
        drag=null;sync();queueMicrotask(sync);
      }
    });
    // aria-disabled retains focus. Block native activation, including an associated label.
    const activationKeys=toggle?[' ','Enter']:['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'];
    function guard(e){
      if(q.off(el) && (e.type==='click'||activationKeys.includes(e.key))){
        e.preventDefault();e.stopImmediatePropagation();
      }
    }
    for(const event of ['click','keydown','keyup'])m.on(el,event,guard,true);
    m.on(host,'click',e=>{if(e.target!==el){e.preventDefault();e.stopPropagation()}});
    for(const evt of ['change','input'])m.on(el,evt,sync);
    if(el.form)m.on(el.form,'reset',()=>queueMicrotask(sync));
    const obs=new MutationObserver(()=>{if(q.off(el))m.cancel();m.refresh()});
    obs.observe(el,{attributeFilter:['min','max','step','dir','disabled','aria-disabled','checked','value']});
    m.undo(()=>obs.disconnect());
    m.step=()=>{
      if(waiting&&(m.cfg.reduced||Math.abs(pos.x-pos.t)<.105&&Math.abs(pos.v)<2.8)){
        waiting=false;press.tune(18.5/m.cfg.release,.72);press.t=0;
      }
    };
    if(m.cfg.inspectable)m.previewPress=on=>{
      if(drag)return;
      waiting=false;press.tune(on?28:28/m.cfg.release,.78);press.t=on?1:0;m.wake();
    };
    m.pending=()=>waiting;
    m.paint=()=>{
      const w=rect.width,h=rect.height;if(!w||!h)return;
      const t=q.clamp(pos.x),a=m.cfg.reduced?0:press.x,v=Math.min(1,Math.abs(pos.v)/8)*m.cfg.stretch;
      const x=margin()+span()*(rtl?1-t:t);
      const thumbW=tw(),thumbH=toggle?thumbW:Math.min(m.cfg.thumbHeight??29,h);
      host.style.setProperty('--qg-value',t);host.style.setProperty('--qg-pad',margin()+'px');
      bar.style.backgroundColor=toggle?'color-mix(in srgb,var(--qg-accent,#78dcd2) '+(t*85)+'%,var(--qg-track,#ffffff35))':'';
      fill.style.width=(100*t)+'%';
      resting.hidden=m.cfg.appearance!=='interaction';
      resting.style.opacity=1-press.x;
      resting.style.left=x+'px';
      resting.style.width=resting.style.height=(toggle?thumbW:Math.min(thumbH,16))+'px';
      const sx=1+a*((toggle?.18:.29)+.25*v),sy=1+a*((toggle?.15:.29)-.12*v);
      lens(x,h/2,thumbW,thumbH,sx,sy,press.x,q.clamp(pos.v/12,-1,1),0,0,(c)=>{
        for(const part of toggle?[bar]:[bar,fill]){
          const r=part.getBoundingClientRect();if(r.width<=0)continue;
          c.fillStyle=getComputedStyle(part).backgroundColor;c.beginPath();
          if(c.roundRect)c.roundRect(r.left,r.top,r.width,r.height,r.height/2);
          else c.rect(r.left,r.top,r.width,r.height);
          c.fill();
        }
      });
    };
  };
})(window.QyinGlass);

/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
window.QyinGlass.register('slider', m=>window.QyinGlass.track(m,false));

/*! Qyin Liquid Glass 3.0.0 | Copyright (c) 2026 Qyin24 | MIT */
window.QyinGlass.register('switch', m=>window.QyinGlass.track(m,true));

