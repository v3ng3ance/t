/* ===================== TESTE ===================== */

/* ---------- utilitare camere ---------- */
async function camList(){
  let devs = (await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
  if (devs.length && !devs[0].label) { // fără permisiune etichetele sunt goale
    const s = await navigator.mediaDevices.getUserMedia({video:true}); s.getTracks().forEach(t=>t.stop());
    devs = (await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
  }
  devs = devs.filter(d=>!/dual|triple|desk view/i.test(d.label)); // camere virtuale iOS
  const isFront = d => /front|user|facing front|față|selfie/i.test(d.label);
  return { back: devs.filter(d=>!isFront(d)), front: devs.filter(isFront), all: devs };
}
function lensName(label, i, side){
  const l = label.toLowerCase();
  if (/ultra ?wide|ultra/.test(l)) return 'Ultra-wide';
  if (/tele/.test(l)) return 'Teleobiectiv';
  if (/macro/.test(l)) return 'Macro';
  if (/depth|tof/.test(l)) return 'Senzor adâncime';
  return (side==='front'?'Frontală':'Principală') + (i?` #${i+1}`:'');
}
async function camMaxRes(track){
  try { if (window.ImageCapture) { const ic = new ImageCapture(track); const pc = await ic.getPhotoCapabilities();
      if (pc.imageWidth?.max) { const w=pc.imageWidth.max, h=pc.imageHeight.max; return {w,h,mp:+(w*h/1e6).toFixed(1),src:'foto'}; } } } catch(e){}
  try { const c = track.getCapabilities?.()||{}; if (c.width?.max) { const w=c.width.max, h=c.height.max; return {w,h,mp:+(w*h/1e6).toFixed(1),src:'video'}; } } catch(e){}
  const s = track.getSettings?.()||{}; return s.width ? {w:s.width,h:s.height,mp:+(s.width*s.height/1e6).toFixed(1),src:'curent'} : null;
}
async function openCam(deviceIdOrFacing){
  const f = deviceIdOrFacing || 'environment';
  const v = typeof f==='object' ? f : (f==='environment'||f==='user') ? {facingMode:{ideal:f}} : {deviceId:{exact:f}};
  return navigator.mediaDevices.getUserMedia({video:Object.assign({width:{ideal:1920},height:{ideal:1080}}, v), audio:false});
}
function grayFrame(video, cv, W){
  const H = Math.round(W * (video.videoHeight||3) / (video.videoWidth||4)); cv.width=W; cv.height=H;
  const c = cv.getContext('2d',{willReadFrequently:true}); c.drawImage(video,0,0,W,H);
  const d = c.getImageData(0,0,W,H).data, g = new Float32Array(W*H);
  for (let i=0,j=0;i<d.length;i+=4,j++) g[j] = .299*d[i]+.587*d[i+1]+.114*d[i+2];
  return {g,W,H};
}
function sharpness({g,W,H}){ let s=0,s2=0,n=0;
  for (let y=1;y<H-1;y++) for (let x=1;x<W-1;x++){ const i=y*W+x; const l = 4*g[i]-g[i-1]-g[i+1]-g[i-W]-g[i+W]; s+=l; s2+=l*l; n++; }
  const m=s/n; return s2/n - m*m; }

/* ---------- utilitare audio ---------- */
function fftPeakDb(an, freq, sr){ const bins = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(bins);
  const b = Math.round(freq / (sr/an.fftSize)); let m=-200; for (let k=Math.max(0,b-3);k<=Math.min(bins.length-1,b+3);k++) m=Math.max(m,bins[k]); return {db:m, bins}; }
async function micStream(){ return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}}).catch(()=>navigator.mediaDevices.getUserMedia({audio:true})); }

/* ---------- worker benchmark ---------- */
const WORKER_SRC = `onmessage=e=>{const ms=e.data.ms,step=e.data.step||0;let n=0,x=e.data.seed|1,y=0,t0=performance.now(),last=t0,cnt=0;
 while(true){for(let i=0;i<50000;i++){x^=x<<13;x^=x>>>17;x^=x<<5;y+=Math.sqrt(i+(x&255));}n++;cnt++;
 const now=performance.now(); if(step&&now-last>=step){postMessage({p:cnt*50000});cnt=0;last=now;} if(now-t0>=ms)break;}
 postMessage({done:n*50000,ms:performance.now()-t0,y});}`;
const workerURL = () => workerURL.u || (workerURL.u = URL.createObjectURL(new Blob([WORKER_SRC],{type:'text/javascript'})));
function cpuRun(nWorkers, ms){ return Promise.all(Array.from({length:nWorkers},(_,i)=>new Promise(res=>{ const w=new Worker(workerURL());
  w.onmessage=e=>{ if(e.data.done!==undefined){ res(e.data.done/e.data.ms/1000); w.terminate(); } }; w.postMessage({ms,seed:i+7}); }))).then(a=>a.reduce((x,y)=>x+y,0)); }
const GPU_FS = `precision highp float;uniform float t;varying vec2 v;void main(){vec2 p=v;float a=0.;for(int i=0;i<160;i++){p=vec2(p.x*p.x-p.y*p.y,2.*p.x*p.y)*.5+v+sin(t+float(i)*.1)*.01;a+=length(p);}gl_FragColor=vec4(fract(a*.01),fract(a*.013),fract(a*.017),1.);}`;
function gpuSetup(cv){
  const gl = cv.getContext('webgl',{antialias:false,preserveDrawingBuffer:false}); if (!gl) return null;
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);return o;};
  const pr=gl.createProgram(); gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0,1);}')); gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,GPU_FS));
  gl.linkProgram(pr); gl.useProgram(pr); const b=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW); const l=gl.getAttribLocation(pr,'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0);
  const u=gl.getUniformLocation(pr,'t'); const px=new Uint8Array(4);
  return { draw(t){ gl.uniform1f(u,t); gl.drawArrays(gl.TRIANGLE_STRIP,0,4); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); }, gl };
}
async function gpuBench(ms){
  const cv=document.createElement('canvas'); cv.width=cv.height=512; const g=gpuSetup(cv); if(!g) return 0;
  g.draw(0); let f=0; const t0=performance.now(); while(performance.now()-t0<ms){ g.draw(f*0.01); f++; if(f%4===0) await sleep(0); }
  const fps=f/((performance.now()-t0)/1000); return +(fps*512*512*160/1e9).toFixed(2);
}

/* ---------- vibrație scurtă ---------- */
const buzz = ms => navigator.vibrate && navigator.vibrate(ms);

/* ===================== LISTA TESTELOR ===================== */
const TESTS = [

/* ============ ECRAN ============ */
{ id:'ecran', group:'Ecran & touch', icon:'🖥', name:'Ecran – pixeli & uniformitate', desc:'Culori pe tot ecranul: pixeli morți, pete, burn-in, mura', bare:true,
  run(ctx){
    goFull();
    const cols = ['#ff0000','#00ff00','#0000ff','#ffffff','#000000','#101010','#808080','linear-gradient(90deg,#000,#fff)','linear-gradient(180deg,#f00,#0f0,#00f)'];
    const tips = ['Roșu: pixeli verzi/albaștri aprinși','Verde','Albastru','Alb: pete galbene, umbre, burn-in','Negru: pixeli aprinși, scurgeri de lumină','Gri foarte închis: neuniformitate OLED (mura), benzi','Gri mediu: burn-in, pete','Degrade: benzi de culoare','Degrade RGB'];
    let i = 0;
    const show = () => { body(`<div id="col" style="position:absolute;inset:0;background:${cols[i]}"></div><div class="hint" id="hnt">${i+1}/${cols.length} · ${tips[i]}<br><small>atinge pentru următoarea</small></div>`);
      setTimeout(()=>{ const h=$('#hnt'); if(h) h.style.opacity=0; }, 1800); $('#col').onclick = next; };
    const next = () => { i++; if (i < cols.length) return show();
      $('#stage').className = 'on';
      body('<div class="center"><div class="huge">🖥</div><p>Ai observat pixeli morți, pete, linii, burn-in, benzi sau zone decolorate?</p></div>');
      foot([['Da, defecte','dng',()=>ctx.done('fail','defecte vizuale')],['↺ Repetă','',()=>{ $('#stage').className='on bare'; i=0; show(); }],['Nu, curat','pri',()=>ctx.done('pass','')]]); };
    show();
  }},

{ id:'refresh', group:'Ecran & touch', icon:'⚡', name:'Rată de refresh', desc:'Măsoară 60 / 90 / 120 Hz real',
  run(ctx){
    body(`<div class="center"><div class="huge" id="hz">— Hz</div><p>Glisează continuu cu degetul în zona de mai jos timp de 4 secunde (unele telefoane trec la 120 Hz doar la atingere).</p></div>
      <div id="za" style="flex:1;min-height:38vh;border:1px dashed var(--line);border-radius:14px;touch-action:none;display:grid;place-items:center;color:var(--mut)">↕ glisează aici ↕</div><p class="mut center" id="hzn"></p>`);
    const ts = []; let raf, touching=false, start=0;
    const za = $('#za');
    za.addEventListener('pointerdown',()=>{ touching=true; if(!start) start=performance.now(); });
    za.addEventListener('pointermove',e=>e.preventDefault());
    ['pointerup','pointercancel'].forEach(e=>za.addEventListener(e,()=>touching=false));
    const loop = t => { if (touching) ts.push(t);
      if (ts.length>20){ const d=[]; for(let i=1;i<ts.length;i++) d.push(ts[i]-ts[i-1]); const live = 1000/median(d.slice(-60)); $('#hz').textContent = Math.round(live)+' Hz'; }
      if (start && performance.now()-start > 4000 && ts.length>60) return finish();
      raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); ctx.on(()=>cancelAnimationFrame(raf));
    const finish = () => {
      const d=[]; for(let i=1;i<ts.length;i++){ const x=ts[i]-ts[i-1]; if (x>2 && x<40) d.push(x); }
      d.sort((a,b)=>a-b); const fast = d[Math.floor(d.length*0.1)]||16.7, med = median(d);
      const STD=[48,50,60,72,90,120,144,165]; const snap = hz => STD.reduce((a,b)=>Math.abs(b-hz)<Math.abs(a-hz)?b:a);
      const hz = snap(1000/med), peak = snap(1000/fast);
      $('#hz').textContent = hz+' Hz';
      $('#hzn').innerHTML = `median ${(1000/med).toFixed(1)} Hz · vârf ${peak} Hz` + (isIOS && hz===60 ? '<br><span class="wr">Safari limitează de obicei animațiile la 60 Hz (Setări › Safari › Avansat › Feature Flags › „Prefer Page Rendering Updates near 60fps” = oprit pentru 120 Hz)</span>' : '');
      foot([['✗ Prea mic','dng',()=>ctx.done('fail',hz+' Hz (vârf '+peak+')',{hz,peak})],['✓ Corect','pri',()=>ctx.done('pass',hz+' Hz'+(peak>hz?' (vârf '+peak+')':''),{hz,peak})]]);
    };
    foot([['Sari','',()=>ctx.done('skip','nemăsurat')]]);
  }},

{ id:'touch', group:'Ecran & touch', icon:'👆', name:'Touchscreen + eșantionare', desc:'Zone moarte, frecvență touch, S Pen', bare:true,
  run(ctx){
    goFull();
    body('<div class="grid" id="g"></div><div class="float" id="fl"><b id="pc">0%</b><div class="mut" id="sr">Acoperă toate pătratele</div><button class="dng" id="giveup">Renunț</button></div>');
    const g = $('#g');
    setTimeout(()=>{
      const W = innerWidth, H = innerHeight, sz = 42;
      const C = Math.max(6, Math.round(W/sz)), R = Math.max(10, Math.round(H/sz));
      g.style.gridTemplateColumns = `repeat(${C},1fr)`; g.style.gridTemplateRows = `repeat(${R},1fr)`;
      g.innerHTML = '<div></div>'.repeat(C*R);
      const cells = [...g.children], fr = $('#fl').getBoundingClientRect();
      let total = 0, done = 0;
      cells.forEach(c=>{ const r=c.getBoundingClientRect(); const cx=r.left+r.width/2, cy=r.top+r.height/2;
        if (cx>fr.left&&cx<fr.right&&cy>fr.top&&cy<fr.bottom){ c.dataset.x=1; c.style.visibility='hidden'; } else total++; });
      const dts = []; let pen = false, maxP = 0, lastTs = {};
      const result = () => { const hz = dts.length>30 ? Math.round(1000/median(dts)) : 0; return {hz, pen, maxP:+maxP.toFixed(2)}; };
      const note = pct => { const r=result(); return pct + (r.hz?` · eșantionare ~${r.hz} Hz`:'') + (r.pen?' · stylus OK (presiune '+r.maxP+')':''); };
      const mark = (x,y) => { const c = document.elementFromPoint(x,y); if (c && c.parentNode===g && !c.classList.contains('on') && !c.dataset.x){ c.classList.add('on'); done++;
          $('#pc').textContent = Math.floor(done/total*100)+'%'; const r=result(); if (r.hz) $('#sr').textContent = 'eșantionare ~'+r.hz+' Hz'+(r.pen?' · ✎ stylus':'');
          if (done>=total){ buzz(80); setTimeout(()=>ctx.done('pass',note('100% acoperit'),result()),250);} } };
      const last = {};
      const move = e => { e.preventDefault(); const pts = e.getCoalescedEvents ? e.getCoalescedEvents() : []; const list = pts.length?pts:[e];
        if (e.pointerType==='pen'){ pen = true; }
        list.forEach(p=>{ if (p.pressure && e.pointerType==='pen') maxP=Math.max(maxP,p.pressure);
          const lt = lastTs[e.pointerId]; if (lt && p.timeStamp>lt){ const dt=p.timeStamp-lt; if (dt>1 && dt<30) dts.push(dt); } lastTs[e.pointerId]=p.timeStamp;
          const l = last[e.pointerId];
          if (l){ const dx=p.clientX-l[0], dy=p.clientY-l[1], n=Math.ceil(Math.hypot(dx,dy)/10); for(let k=1;k<=n;k++) mark(l[0]+dx*k/n, l[1]+dy*k/n); } else mark(p.clientX,p.clientY);
          last[e.pointerId]=[p.clientX,p.clientY]; }); };
      g.addEventListener('pointerdown', e=>{ last[e.pointerId]=null; lastTs[e.pointerId]=0; move(e); });
      g.addEventListener('pointermove', e=>{ if (e.pointerType!=='mouse' || e.buttons) move(e); });
      const up = e => { delete last[e.pointerId]; delete lastTs[e.pointerId]; };
      g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
      $('#giveup').onclick = () => ctx.done('fail', note('acoperit ' + Math.floor(done/total*100) + '% (zone moarte)'), result());
    }, 60);
  }},

{ id:'multi', group:'Ecran & touch', icon:'✋', name:'Multi-touch', desc:'Câte degete detectează simultan',
  run(ctx){
    let max = 0;
    body('<div id="mt" style="position:relative;flex:1;min-height:55vh;border:1px dashed var(--line);border-radius:14px;touch-action:none;overflow:hidden"><div class="float"><div class="huge" id="mx">0</div><div class="mut">Pune cât mai multe degete simultan</div></div></div>');
    const a = $('#mt');
    const draw = e => { e.preventDefault(); a.querySelectorAll('.dot').forEach(d=>d.remove()); const r=a.getBoundingClientRect();
      [...e.touches].forEach((t,i)=>{ const d=document.createElement('div'); d.className='dot'; d.style.left=(t.clientX-r.left)+'px'; d.style.top=(t.clientY-r.top)+'px'; d.textContent=i+1; a.appendChild(d); });
      if (e.touches.length>max){ max=e.touches.length; $('#mx').textContent=max; } };
    ['touchstart','touchmove','touchend','touchcancel'].forEach(ev=>a.addEventListener(ev,draw,{passive:false}));
    foot([['✗ Problemă','dng',()=>ctx.done('fail','max '+max+' puncte',{max})],['✓ Gata','pri',()=>ctx.done(max>=2?'pass':'fail','max '+max+' puncte',{max})]]);
  }},

/* ============ AUDIO ============ */
{ id:'difuzor', group:'Audio', icon:'🔊', name:'Difuzor', desc:'Numără bipurile + baleiaj pentru hârâit',
  run(ctx){
    let n = 0, tries = 0, ac;
    body('<div class="center"><div class="huge">🔊</div><p>Volum la maxim. Apasă <b>Redă</b> și numără bipurile.</p><button class="pri big" id="play">▶ Redă</button><p class="mut" id="sp" style="margin-top:14px"></p><div class="row" id="ans" style="justify-content:center;display:none"></div><hr style="border-color:var(--line);margin:18px 0"><p class="mut">Baleiaj 80 Hz → 16 kHz: ascultă dacă difuzorul hârâie, vibrează sau se întrerupe.</p><button id="sweep">〰 Baleiaj frecvențe</button></div>');
    const ctxA = async () => { ac = ac || newAudioCtx(); await ac.resume(); return ac; };
    const play = async () => { const a = await ctxA(); if (!n) n = 2 + Math.floor(Math.random()*4);
      const t0 = a.currentTime + 0.1;
      for (let k=0;k<n;k++){ const o=a.createOscillator(), g=a.createGain(); o.frequency.value = 880;
        g.gain.setValueAtTime(0,t0+k*.55); g.gain.linearRampToValueAtTime(.9,t0+k*.55+.02); g.gain.setValueAtTime(.9,t0+k*.55+.25); g.gain.linearRampToValueAtTime(0,t0+k*.55+.3);
        o.connect(g).connect(a.destination); o.start(t0+k*.55); o.stop(t0+k*.55+.32); }
      $('#play').textContent = '↺ Redă din nou'; $('#sp').textContent = 'Câte bipuri ai auzit?'; $('#ans').style.display='flex'; };
    $('#play').onclick = play;
    $('#sweep').onclick = async () => { const a = await ctxA(); const o=a.createOscillator(), g=a.createGain(); const t=a.currentTime+.05;
      o.frequency.setValueAtTime(80,t); o.frequency.exponentialRampToValueAtTime(16000,t+7); g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(.7,t+.1); g.gain.setValueAtTime(.7,t+6.9); g.gain.linearRampToValueAtTime(0,t+7);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t+7.05); };
    $('#ans').innerHTML = [1,2,3,4,5,6].map(i=>`<button style="width:52px" data-n="${i}">${i}</button>`).join('') + '<button data-n="0">Nimic</button>';
    $$('#ans button').forEach(x=>x.onclick=()=>{ const v=+x.dataset.n; tries++;
      if (v===n) return foot([['✗ Hârâie la baleiaj','dng',()=>ctx.done('fail','bipuri corecte, dar hârâie')],['✓ Sunet curat','pri',()=>ctx.done('pass', tries>1?'corect la a 2-a încercare':'')]]) || ($('#sp').innerHTML='<span class="ok">✓ Corect.</span> Pornește și baleiajul, apoi confirmă.');
      if (v===0 || tries>=2) return ctx.done('fail', v===0?'nu se aude':'răspuns greșit de 2 ori (sunet distorsionat?)');
      n = 0; $('#sp').innerHTML = '<span class="wr">Greșit. Mai încearcă o dată.</span>'; $('#ans').style.display='none'; $('#play').textContent='▶ Redă'; });
    ctx.on(()=>ac&&ac.close());
  }},

{ id:'stereo', group:'Audio', icon:'🎧', name:'Difuzoare stereo', desc:'Stânga / dreapta (telefoane cu 2 difuzoare)',
  run(ctx){
    let ac, seq = [], step = 0, ok = 0;
    body('<div class="center"><div class="huge">↔️</div><p>Ține telefonul <b>orizontal</b> (landscape), cu ambele difuzoare libere. Apasă Redă și spune din ce parte vine sunetul.</p><button class="pri big" id="pl">▶ Redă</button><p id="ss" class="mut" style="margin-top:12px"></p><div class="row" id="lr" style="justify-content:center;display:none"><button data-s="-1" style="flex:1">◀ Stânga</button><button data-s="1" style="flex:1">Dreapta ▶</button></div></div>');
    for (let i=0;i<4;i++) seq.push(Math.random()<.5?-1:1);
    const play = async () => { ac = ac || newAudioCtx(); await ac.resume(); const t=ac.currentTime+.05;
      const o=ac.createOscillator(), g=ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : null;
      o.type='sawtooth'; o.frequency.value=440; g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(.5,t+.03); g.gain.setValueAtTime(.5,t+.7); g.gain.linearRampToValueAtTime(0,t+.75);
      if (p){ p.pan.value = seq[step]; o.connect(g).connect(p).connect(ac.destination); } else o.connect(g).connect(ac.destination);
      o.start(t); o.stop(t+.8); $('#lr').style.display='flex'; $('#ss').textContent = `Sunetul ${step+1}/${seq.length}: din ce parte?`; };
    $('#pl').onclick = play;
    $$('#lr button').forEach(b=>b.onclick=()=>{ if (+b.dataset.s===seq[step]) ok++; step++; $('#lr').style.display='none';
      if (step>=seq.length) { const pass = ok===seq.length; return ctx.done(pass?'pass':'fail', ok+'/'+seq.length+' corecte'+(pass?'':' (un difuzor slab/defect sau telefon mono)'),{ok}); }
      play(); });
    foot([['Telefon mono','',()=>ctx.done('skip','un singur difuzor')]]);
    ctx.on(()=>ac&&ac.close());
  }},

{ id:'loopback', group:'Audio', icon:'📈', name:'Audio automat (difuzor → microfon)', desc:'Răspuns în frecvență + distorsiune, fără să asculți',
  async run(ctx){
    body(`<div class="center"><div class="huge">📈</div><p>Telefonul își redă singur tonuri și le înregistrează cu microfonul. Pune-l pe masă, volum la maxim, în liniște.</p><button class="pri big" id="go">▶ Pornește măsurarea</button></div><div id="lo"></div>`);
    let stream, ac;
    ctx.on(()=>{ stream&&stream.getTracks().forEach(t=>t.stop()); ac&&ac.close(); });
    $('#go').onclick = async () => {
      $('#go').disabled = true;
      try { stream = await micStream(); } catch(e){ $('#lo').innerHTML = await permDiag(e,'microphone'); return; }
      ac = newAudioCtx(); await ac.resume(); const sr = ac.sampleRate;
      const an = ac.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0; ac.createMediaStreamSource(stream).connect(an);
      const freqs = [250, 500, 1000, 2000, 4000, 8000, 12000];
      const bw = sr/an.fftSize, binP = (bins,hz) => { const b=Math.round(hz/bw); let m=-200; for(let k=Math.max(0,b-2);k<=Math.min(bins.length-1,b+2);k++) m=Math.max(m,bins[k]); return Math.pow(10,m/10); };
      const meas = async (f, dur=700, harm=false) => { let best=-200, F=0, Hm=0; const t0=performance.now(); while(performance.now()-t0<dur){ await sleep(60); const {db,bins}=fftPeakDb(an,f,sr); best=Math.max(best,db);
          if (harm){ F+=binP(bins,f); Hm+=binP(bins,2*f)+binP(bins,3*f)+binP(bins,4*f)+binP(bins,5*f); } } return harm ? {best, thd: F>0 ? Math.sqrt(Hm/F)*100 : null} : best; };
      $('#lo').innerHTML = '<p class="center mut" id="lst">Măsor zgomotul de fond…</p><table class="m" id="lt"><tr><th>Frecvență</th><th>Fond</th><th>Semnal</th><th>SNR</th><th></th></tr></table>';
      await sleep(400);
      const noise = {}; for (const f of freqs) noise[f] = await meas(f, 350);
      const res = [];
      for (const f of freqs) {
        $('#lst').textContent = `Redau ${f} Hz…`;
        const o=ac.createOscillator(), g=ac.createGain(); o.frequency.value=f; g.gain.value=0; o.connect(g).connect(ac.destination); o.start();
        g.gain.setTargetAtTime(0.6, ac.currentTime, 0.02); await sleep(250);
        let sig, thd = null;
        if (f===1000) { const m = await meas(f, 900, true); sig = m.best; if (sig - noise[f] >= 15 && m.thd!==null) thd = +m.thd.toFixed(1); }
        else sig = await meas(f, 700);
        g.gain.setTargetAtTime(0, ac.currentTime, 0.02); await sleep(120); o.stop();
        const snr = sig - noise[f], ok = snr >= (f>=8000 ? 8 : 15);
        res.push({f, noise:+noise[f].toFixed(0), sig:+sig.toFixed(0), snr:+snr.toFixed(0), ok, thd});
        $('#lt').insertAdjacentHTML('beforeend', `<tr><td>${f>=1000?f/1000+' kHz':f+' Hz'}</td><td>${noise[f].toFixed(0)} dB</td><td>${sig.toFixed(0)} dB</td><td><b class="${ok?'ok':'no'}">${snr.toFixed(0)} dB</b></td><td>${ok?'✓':'✗'}</td></tr>`);
      }
      const thd = res.find(r=>r.thd!==null)?.thd, bad = res.filter(r=>!r.ok && r.f<8000), badHi = res.filter(r=>!r.ok && r.f>=8000);
      const verdict = bad.length ? 'fail' : (thd!==null && thd > 15) ? 'fail' : 'pass';
      $('#lst').innerHTML = (thd===null ? 'Distorsiune: <span class="wr">nemăsurabilă (semnal prea slab la 1 kHz)</span>' : `Distorsiune (THD @1 kHz): <b class="${thd>15?'no':thd>8?'wr':'ok'}">${thd}%</b>`) + (badHi.length?' · <span class="wr">frecvențe înalte slabe</span>':'') +
        '<br><span class="mut">SNR ≥ 15 dB = semnal clar. Eșec la toate frecvențele: difuzor sau microfon defect. THD mare: difuzor spart/hârâit.' + (isIOS?' Pe iPhone, cu microfonul activ, sunetul poate ieși mai încet.':'') + '</span>';
      const note = (bad.length?'slab la '+bad.map(r=>r.f+'Hz').join(', ')+' · ':'') + (thd===null?'THD n/a':'THD '+thd+'%');
      foot([['✗ Defect','dng',()=>ctx.done('fail',note,{res,thd})],['↺ Repetă','',()=>{ stream.getTracks().forEach(t=>t.stop()); ac.close(); stream=ac=null; ctx.ended=false; TESTS.find(t=>t.id==='loopback').run(ctx); }],[verdict==='pass'?'✓ OK':'✓ Accept totuși','pri',()=>ctx.done(verdict==='pass'?'pass':'fail',note,{res,thd})]]);
    };
  }},

{ id:'microfon', group:'Audio', icon:'🎙', name:'Microfon', desc:'Nivel sunet + înregistrare și redare',
  run(ctx){
    let stream, ac, peak = 0, raf, rec, chunks=[], noiseFloor = 1;
    body('<div class="center"><div class="huge">🎙</div><p>Pornește microfonul și vorbește.</p></div><div class="bar" style="height:18px"><i id="lv"></i></div><p class="center" id="mst">—</p><div class="row" style="justify-content:center"><button class="pri" id="mon">Pornește microfonul</button><button id="rec" style="display:none">⏺ Înregistrează 3s</button></div><audio id="pb" controls style="width:100%;display:none"></audio>');
    $('#mon').onclick = async () => {
      try { stream = await micStream(); } catch(e){ $('#mst').innerHTML = await permDiag(e,'microphone'); return; }
      $('#mon').style.display='none'; if (window.MediaRecorder) $('#rec').style.display='';
      ac = newAudioCtx(); const an = ac.createAnalyser(); an.fftSize=1024; ac.createMediaStreamSource(stream).connect(an); const buf = new Float32Array(an.fftSize);
      const t0 = performance.now(); const quiet = [];
      const loop = () => { an.getFloatTimeDomainData(buf); let s=0; for(const v of buf) s+=v*v; const rms=Math.sqrt(s/buf.length); const lv=Math.min(1,rms*6);
        if (performance.now()-t0 < 600) quiet.push(rms); else if (noiseFloor===1) noiseFloor = Math.max(1e-5, median(quiet));
        $('#lv').style.width = (lv*100)+'%'; if (lv>peak) peak=lv;
        const dyn = noiseFloor<1 ? 20*Math.log10(Math.max(rms,1e-5)/noiseFloor) : 0;
        $('#mst').innerHTML = peak>0.25 ? `<span class="ok">✓ Sunet detectat (vârf ${Math.round(peak*100)}%, fond ${(20*Math.log10(noiseFloor)).toFixed(0)} dBFS)</span>` : 'Vorbește… vârf '+Math.round(peak*100)+'%';
        raf = requestAnimationFrame(loop); };
      loop();
    };
    $('#rec').onclick = () => { chunks=[]; rec = new MediaRecorder(stream); rec.ondataavailable=e=>chunks.push(e.data);
      rec.onstop = () => { const a=$('#pb'); a.src = URL.createObjectURL(new Blob(chunks,{type:rec.mimeType})); a.style.display=''; a.play().catch(()=>{}); $('#rec').disabled=false; $('#rec').textContent='⏺ Înregistrează 3s'; };
      rec.start(); $('#rec').disabled=true; $('#rec').textContent='Înregistrez…'; setTimeout(()=>rec.state!=='inactive'&&rec.stop(),3000); };
    ctx.on(()=>{ cancelAnimationFrame(raf); stream&&stream.getTracks().forEach(t=>t.stop()); ac&&ac.close(); });
    passFail(ctx,'✓ Funcționează','✗ Defect',()=>'vârf '+Math.round(peak*100)+'%',()=>({peak:+peak.toFixed(2)}));
  }},

/* ============ CAMERE ============ */
...['back','front'].map(side=>({ id: side==='front'?'camfata':'camspate', group:'Camere', icon: side==='front'?'🤳':'📷',
  name: side==='front'?'Camere frontale':'Camere spate + lanternă', desc: side==='front'?'Previzualizare + rezoluție maximă reală':'Toate lentilele, megapixeli reali, lanternă',
  async run(ctx){
    body('<div class="vwrap"><video id="vid" playsinline autoplay muted></video></div><p class="center" id="cst">Caut camerele…</p><div class="row" id="lens" style="justify-content:center"></div><div class="row" style="justify-content:center"><button id="trc" style="display:none">🔦 Lanternă</button></div><p class="mut center" style="font-size:12px">Verifică la fiecare lentilă: imagine clară, fără pete, linii, culori ciudate. Apasă OK sau Defect pentru fiecare.</p>');
    let stream, torch=false, lenses=[], idx=0; const res = {};
    ctx.on(()=>stream&&stream.getTracks().forEach(t=>t.stop()));
    try { const L = await camList(); lenses = L[side]; } catch(e){ $('#cst').innerHTML = await permDiag(e,'camera'); return foot([['Sari','',()=>ctx.done('skip','fără acces')]]); }
    if (!lenses.length) lenses = [{deviceId:'', label:''}];
    const names = lenses.map((d,i)=>lensName(d.label,i,side));
    const drawLens = () => { $('#lens').innerHTML = lenses.map((d,i)=>`<button data-i="${i}" class="${i===idx?'blu':''}">${res[i]?.ok===true?'✓ ':res[i]?.ok===false?'✗ ':''}${names[i]}${res[i]?.mp?' · '+res[i].mp+' MP':''}</button>`).join('');
      $$('#lens button').forEach(b=>b.onclick=()=>start(+b.dataset.i)); };
    const start = async i => {
      idx = i; stream && stream.getTracks().forEach(t=>t.stop()); torch=false; drawLens();
      try { stream = await openCam(lenses[i].deviceId || (side==='front'?'user':'environment')); }
      catch(e){ $('#cst').innerHTML = await permDiag(e,'camera'); res[i]={ok:false,err:e.name}; drawLens(); return; }
      $('#vid').srcObject = stream; const tr = stream.getVideoTracks()[0];
      const mr = await camMaxRes(tr); res[i] = Object.assign(res[i]||{}, {name:names[i], label:tr.label, mp:mr?.mp, res:mr?mr.w+'×'+mr.h:'', src:mr?.src});
      const cap = tr.getCapabilities?.()||{};
      $('#cst').innerHTML = `<b>${names[i]}</b> · ${esc(tr.label||'')}<br><span class="mut">${mr?`rezoluție maximă ${mr.w}×${mr.h} = <b>${mr.mp} MP</b> (${mr.src==='foto'?'foto':'video – foto poate fi mai mare'})`:''}${cap.zoom?` · zoom ${cap.zoom.min}–${cap.zoom.max}×`:''}${cap.focusMode?' · focus: '+cap.focusMode.join('/'):''}</span>`;
      $('#trc').style.display = cap.torch ? '' : 'none';
      drawLens();
    };
    $('#trc').onclick = async () => { torch=!torch; try{ await stream.getVideoTracks()[0].applyConstraints({advanced:[{torch}]}); $('#trc').classList.toggle('pri',torch); res[idx].torch=true; }catch(e){ toast('Lanterna nu răspunde'); } };
    const mark = ok => { res[idx] = Object.assign(res[idx]||{}, {ok}); const nx = lenses.findIndex((_,i)=>res[i]?.ok===undefined);
      if (nx>=0) return start(nx);
      const all = lenses.map((_,i)=>res[i]); const bad = all.filter(x=>x.ok===false);
      const note = all.map(x=>`${x.name}${x.mp?' '+x.mp+'MP':''}${x.ok?'':' ✗'}`).join(', ') + (side==='back' && all.some(x=>x.torch) ? ' · lanternă OK':'');
      ctx.done(bad.length?'fail':'pass', note, {lenses:all}); };
    foot([['✗ Defect','dng',()=>mark(false)],['✓ OK','pri',()=>mark(true)]]);
    start(0);
  }})),

{ id:'focus', group:'Camere', icon:'🎯', name:'Autofocus', desc:'Claritate măsurată aproape / departe',
  async run(ctx){
    body('<div class="vwrap"><video id="vid" playsinline autoplay muted></video><canvas id="ov"></canvas></div><div class="bar" style="height:14px"><i id="sb"></i></div><p class="center" id="fs">Ține camera la ~10 cm de un text tipărit, apoi îndreapt-o spre un obiect îndepărtat.</p><div class="kv" id="fk"></div>');
    let stream, raf; const cv = document.createElement('canvas'); let near=0, far=0, live=0, cnt=0; const hist=[];
    ctx.on(()=>{ cancelAnimationFrame(raf); stream&&stream.getTracks().forEach(t=>t.stop()); });
    try { stream = await openCam('environment'); } catch(e){ $('#fs').innerHTML = await permDiag(e,'camera'); return foot([['Sari','',()=>ctx.done('skip','fără acces')]]); }
    const v = $('#vid'); v.srcObject = stream; const tr = stream.getVideoTracks()[0]; const cap = tr.getCapabilities?.()||{};
    if (cap.focusMode?.includes('continuous')) try { await tr.applyConstraints({advanced:[{focusMode:'continuous'}]}); } catch(e){}
    v.parentNode.onclick = async e => { if (!cap.pointsOfInterest && !cap.focusMode) return; const r=v.getBoundingClientRect();
      try { await tr.applyConstraints({advanced:[{pointsOfInterest:[{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}], focusMode:'single-shot'}]}); toast('Focus pe punct'); } catch(x){} };
    const mode = $('#fk'); let phase = 'near';
    const loop = () => { if (v.videoWidth) { const s = sharpness(grayFrame(v, cv, 200)); hist.push(s); if (hist.length>8) hist.shift(); live = avg(hist); cnt++;
        if (phase==='near') near = Math.max(near, live); else far = Math.max(far, live);
        $('#sb').style.width = Math.min(100, live/8)+'%';
        mode.innerHTML = `<b>Claritate acum</b><span>${live.toFixed(0)}</span><b>Max. aproape</b><span>${near.toFixed(0)}</span><b>Max. departe</b><span>${far.toFixed(0)}</span><b>Moduri focus</b><span>${(cap.focusMode||['nedeclarat']).join(', ')}${cap.focusDistance?` · distanță ${cap.focusDistance.min}–${cap.focusDistance.max} m`:''}</span>`; }
      raf = requestAnimationFrame(loop); };
    loop();
    const verdict = () => { const ok = near > 150 && far > 60; return {ok, near:Math.round(near), far:Math.round(far)}; };
    foot([['Gata aproape → departe','blu',()=>{ phase='far'; $('#fs').textContent='Acum îndreaptă camera spre ceva la câțiva metri.';
      foot([['✗ Nu focalizează','dng',()=>{ const x=verdict(); ctx.done('fail',`claritate aproape ${x.near} / departe ${x.far}`,x); }],
            ['✓ Gata','pri',()=>{ const x=verdict(); ctx.done(x.ok?'pass':'fail',`claritate aproape ${x.near} / departe ${x.far}`+(x.ok?'':' (sub prag – verifică vizual)'),x); }]]); }]]);
  }},

{ id:'pete', group:'Camere', icon:'🔬', name:'Praf / pete pe senzor', desc:'Detectare automată pe o foaie albă',
  async run(ctx){
    body('<div class="vwrap"><video id="vid" playsinline autoplay muted></video><canvas id="ov"></canvas></div><p class="center" id="ps">Îndreaptă camera principală spre o <b>foaie albă sau un perete alb</b>, bine luminat, la 3–5 cm (să fie neclar). Petele de praf apar ca puncte închise.</p><p class="center huge" id="pn" style="font-size:28px">—</p>');
    let stream, tm; const cv = document.createElement('canvas'); let maxSpots = 0, lastSpots = [], uniformOk=false;
    ctx.on(()=>{ clearInterval(tm); stream&&stream.getTracks().forEach(t=>t.stop()); });
    try { stream = await openCam('environment'); } catch(e){ $('#ps').innerHTML = await permDiag(e,'camera'); return foot([['Sari','',()=>ctx.done('skip','fără acces')]]); }
    const v = $('#vid'), ov = $('#ov'); v.srcObject = stream;
    const analyze = () => { if (!v.videoWidth) return; const F = grayFrame(v, cv, 240), {g,W,H} = F;
      const I = new Float64Array((W+1)*(H+1)); for (let y=0;y<H;y++){ let row=0; for(let x=0;x<W;x++){ row+=g[y*W+x]; I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+row; } }
      const R = 10, mean = (x,y)=>{ const x0=Math.max(0,x-R),y0=Math.max(0,y-R),x1=Math.min(W,x+R+1),y1=Math.min(H,y+R+1); return (I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0])/((x1-x0)*(y1-y0)); };
      let gm=0; for (const x of g) gm+=x; gm/=g.length;
      const mask = new Uint8Array(W*H); const M = 8;
      for (let y=M;y<H-M;y++) for (let x=M;x<W-M;x++){ const m = mean(x,y); if (m - g[y*W+x] > Math.max(6, m*0.045)) mask[y*W+x]=1; }
      const spots = []; const seen = new Uint8Array(W*H);
      for (let i=0;i<mask.length;i++) if (mask[i] && !seen[i]) { const q=[i]; seen[i]=1; let n=0,sx=0,sy=0;
        while(q.length){ const k=q.pop(); n++; const x=k%W,y=(k/W)|0; sx+=x; sy+=y; for (const nb of [k-1,k+1,k-W,k+W]) if (nb>=0&&nb<mask.length&&mask[nb]&&!seen[nb]){ seen[nb]=1; q.push(nb); } }
        if (n>=3 && n<=400) spots.push({x:sx/n/W, y:sy/n/H, r:Math.sqrt(n)/W}); }
      uniformOk = gm > 110;
      const c = ov.getContext('2d'); ov.width = ov.clientWidth; ov.height = ov.clientHeight; c.clearRect(0,0,ov.width,ov.height);
      c.strokeStyle='#ff3b30'; c.lineWidth=2;
      if (uniformOk) spots.slice(0,60).forEach(s=>{ c.beginPath(); c.arc(s.x*ov.width, s.y*ov.height, Math.max(8,s.r*ov.width*3),0,7); c.stroke(); });
      lastSpots = spots; if (uniformOk) maxSpots = Math.max(maxSpots, Math.min(spots.length, 99));
      $('#pn').innerHTML = !uniformOk ? '<span class="wr">Prea întunecat – mai multă lumină / suprafață albă</span>' : spots.length ? `<span class="${spots.length>3?'no':'wr'}">${spots.length} pete posibile</span>` : '<span class="ok">Nicio pată detectată</span>'; };
    tm = setInterval(analyze, 500);
    const note = () => uniformOk ? (lastSpots.length ? lastSpots.length+' pete detectate' : 'fără pete') : 'condiții neadecvate';
    foot([['✗ Are pete','dng',()=>ctx.done('fail',note(),{spots:lastSpots.length})],['✓ Curat','pri',()=>ctx.done('pass',note(),{spots:lastSpots.length})]]);
  }},

/* ============ SENZORI & CONECTIVITATE ============ */
{ id:'senzori', group:'Senzori & conectivitate', icon:'🧭', name:'Senzori mișcare', desc:'Accelerometru, giroscop, busolă',
  run(ctx){
    let acc = {min:[99,99,99],max:[-99,-99,-99]}, gyro = 0, events = 0, head = null, passed=false, hz=0, t0=0;
    body('<p class="center">Înclină și rotește telefonul în toate direcțiile.</p><div class="level"><i id="bub"></i></div><div class="kv" id="sv" style="margin-top:10px"></div><p class="center" id="sst"></p><button class="pri big" id="sgo">Pornește senzorii</button>');
    const onMo = e => { if (!t0) t0=performance.now(); events++; hz = events/((performance.now()-t0)/1000||1);
      const a=e.accelerationIncludingGravity||{}; const v=[a.x||0,a.y||0,a.z||0];
      v.forEach((x,i)=>{ acc.min[i]=Math.min(acc.min[i],x); acc.max[i]=Math.max(acc.max[i],x); });
      const r=e.rotationRate||{}; gyro=Math.max(gyro,Math.abs(r.alpha||0),Math.abs(r.beta||0),Math.abs(r.gamma||0));
      const sx = isIOS?-1:1; $('#bub').style.left=(78+Math.max(-78,Math.min(78,-v[0]*8*sx)))+'px'; $('#bub').style.top=(78+Math.max(-78,Math.min(78,v[1]*8*sx)))+'px';
      const rng = Math.max(...acc.max.map((m,i)=>m-acc.min[i])), g = Math.hypot(...v);
      $('#sv').innerHTML = `<b>Accelerometru</b><span>x ${v[0].toFixed(1)} · y ${v[1].toFixed(1)} · z ${v[2].toFixed(1)} · |g| ${g.toFixed(2)}</span><b>Giroscop</b><span>max ${gyro.toFixed(0)}°/s</span><b>Busolă</b><span>${head==null?'—':Math.round(head)+'°'}</span><b>Frecvență</b><span>${hz.toFixed(0)} Hz</span>`;
      const okA = rng>8, okG = gyro>60;
      $('#sst').innerHTML = `<span class="${okA?'ok':'mut'}">${okA?'✓':'…'} accelerometru</span> &nbsp; <span class="${okG?'ok':'mut'}">${okG?'✓':'…'} giroscop</span> &nbsp; <span class="${head!=null?'ok':'mut'}">${head!=null?'✓':'…'} busolă</span>`;
      if (okA && okG && !passed){ passed=true; buzz(60); } };
    const onOr = e => { const h = e.webkitCompassHeading ?? (e.absolute && e.alpha!=null ? 360-e.alpha : null); if (h!=null) head = h; };
    $('#sgo').onclick = async () => {
      try { if (typeof DeviceMotionEvent!=='undefined' && DeviceMotionEvent.requestPermission){ const p = await DeviceMotionEvent.requestPermission(); if (p!=='granted') { $('#sst').innerHTML='<span class="no">Permisiune refuzată</span>'; return; } }
            if (typeof DeviceOrientationEvent!=='undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission().catch(()=>{}); } catch(e){}
      addEventListener('devicemotion',onMo); addEventListener('deviceorientationabsolute',onOr); addEventListener('deviceorientation',onOr);
      $('#sgo').style.display='none';
      setTimeout(()=>{ if(!events) $('#sst').innerHTML='<span class="no">Nu primesc date de la senzori</span>'; },3000);
    };
    ctx.on(()=>{ removeEventListener('devicemotion',onMo); removeEventListener('deviceorientationabsolute',onOr); removeEventListener('deviceorientation',onOr); });
    const note = () => `accel ${Math.max(...acc.max.map((m,i)=>m-acc.min[i]))>8?'ok':'?'}, giro ${gyro.toFixed(0)}°/s, busolă ${head==null?'n/a':'ok'}, ${hz.toFixed(0)} Hz`;
    foot([['✗ Defect','dng',()=>ctx.done('fail',note())],['✓ Gata','pri',()=>ctx.done(passed?'pass':(events?'fail':'skip'),note(),{gyro:Math.round(gyro),compass:head!=null,hz:Math.round(hz)})]]);
  }},

{ id:'gps', group:'Senzori & conectivitate', icon:'📍', name:'GPS / localizare', desc:'Poziție, precizie, timp până la fix',
  run(ctx){
    body('<div class="center"><div class="huge">📍</div><p>Ideal lângă geam sau afară. Poate dura până la 60 s.</p><button class="pri big" id="gg">Localizează</button><p id="gst" style="margin-top:12px"></p></div>');
    let wid, best=null, t0=0, ttf=null, fixes=0;
    $('#gg').onclick = () => { if(!navigator.geolocation) return $('#gst').textContent='Nesuportat';
      $('#gst').textContent='Caut semnal…'; $('#gg').style.display='none'; t0=performance.now();
      wid = navigator.geolocation.watchPosition(p=>{ fixes++; const a=Math.round(p.coords.accuracy); if(best===null||a<best) best=a; if (ttf===null) ttf=((performance.now()-t0)/1000).toFixed(1);
        $('#gst').innerHTML = `<span class="${best<=20?'ok':best<=100?'wr':'no'}">Precizie ${best} m</span> · prima poziție în ${ttf}s<br><span class="mut">${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}${p.coords.altitude!=null?' · alt. '+Math.round(p.coords.altitude)+' m':''}${p.coords.speed!=null?' · viteză '+(p.coords.speed*3.6).toFixed(1)+' km/h':''}</span><br><span class="mut">${best<=20?'precizie de GPS real':best<=100?'probabil Wi-Fi/rețea – ieși afară pentru GPS':'doar poziție aproximativă'}</span>`;
      }, async e=>{ $('#gst').innerHTML = e.code===1 ? await permDiag(e,'geolocation') : '<span class="no">'+esc(e.message||'eroare')+'</span>'; }, {enableHighAccuracy:true,timeout:60000,maximumAge:0}); };
    ctx.on(()=>wid!=null&&navigator.geolocation.clearWatch(wid));
    const note = () => best!=null ? `precizie ${best} m, fix în ${ttf}s` : 'fără poziție';
    foot([['✗ Nu merge','dng',()=>ctx.done('fail',note())],['✓ OK','pri',()=>ctx.done(best!=null?'pass':'skip',note(),{acc:best,ttf})]]);
  }},

{ id:'nfc', group:'Senzori & conectivitate', icon:'📶', name:'NFC', desc:'Apropie un card contactless',
  run(ctx){
    if (!('NDEFReader' in window)){ body('<div class="center"><div class="huge">📶</div><p>NFC nu poate fi testat din acest browser (doar Chrome pe Android).</p><p class="mut">Pe iPhone: verifică manual cu Apple Pay sau un tag NFC.</p></div>'); return foot([['✗ Defect','dng',()=>ctx.done('fail','manual')],['Sari','',()=>ctx.done('skip','nesuportat de browser')],['✓ OK manual','pri',()=>ctx.done('pass','verificat manual')]]); }
    const ab = new AbortController(); ctx.on(()=>ab.abort());
    body('<div class="center"><div class="huge">📶</div><p>Activează NFC din setări, apasă <b>Scanează</b> și apropie un card bancar sau o etichetă NFC de spatele telefonului.</p><button class="pri big" id="nf">Scanează</button><p id="nst" style="margin-top:12px"></p></div>');
    $('#nf').onclick = async () => { try { const r = new NDEFReader(); await r.scan({signal:ab.signal}); $('#nst').textContent='Apropie cardul…';
        r.onreading = e => { buzz(80); ctx.done('pass','tag citit'+(e.serialNumber?' ('+e.serialNumber+')':'')); };
        r.onreadingerror = () => { buzz(80); ctx.done('pass','tag detectat (card necitibil NDEF – normal la carduri bancare)'); };
      } catch(e){ $('#nst').innerHTML='<span class="no">'+esc(e.name==='NotAllowedError'?'Permisiune refuzată':e.name==='NotReadableError'?'NFC dezactivat sau lipsă':e.message)+'</span>'; } };
    passFail(ctx,'✓ OK','✗ Nu detectează');
  }},

{ id:'bt', group:'Senzori & conectivitate', icon:'🔵', name:'Bluetooth', desc:'Caută dispozitive din jur (opțional)', optional:true,
  async run(ctx){
    if (!navigator.bluetooth){ body('<div class="center"><div class="huge">🔵</div><p>Bluetooth nu poate fi testat din acest browser (doar Chrome pe Android).</p><p class="mut">Verifică manual: conectează o cască sau o boxă.</p></div>'); return foot([['✗ Defect','dng',()=>ctx.done('fail','manual')],['Sari','',()=>ctx.done('skip','nesuportat de browser')],['✓ OK manual','pri',()=>ctx.done('pass','verificat manual')]]); }
    let avail = null; try { avail = await navigator.bluetooth.getAvailability(); } catch(e){}
    body(`<div class="center"><div class="huge">🔵</div><p>${avail===false?'<span class="no">Bluetooth pare oprit sau lipsă. Pornește-l din setări.</span>':'Pornește Bluetooth și Localizarea, apasă Caută. Dacă apar dispozitive în listă, Bluetooth funcționează: alege oricare.'}</p><button class="pri big" id="bs">🔍 Caută dispozitive</button><p id="bst" style="margin-top:12px"></p></div>`);
    $('#bs').onclick = async () => { try { const d = await navigator.bluetooth.requestDevice({acceptAllDevices:true}); buzz(60); ctx.done('pass','dispozitiv găsit: '+(d.name||d.id.slice(0,8)));
      } catch(e){ $('#bst').innerHTML = e.name==='NotFoundError' ? '<span class="wr">Niciun dispozitiv ales. Dacă lista era goală, Bluetooth poate fi defect.</span>' : '<span class="no">'+esc(e.message)+'</span>'; } };
    passFail(ctx,'✓ Am văzut dispozitive','✗ Lista e goală');
  }},

{ id:'net', group:'Senzori & conectivitate', icon:'🌐', name:'Viteză internet', desc:'Ping, download, upload (Wi-Fi sau date)',
  run(ctx){
    const c = navigator.connection;
    body(`<div class="center"><div class="huge" id="sp">— Mbps</div><p class="mut">Conexiune: ${esc(c?[c.type,c.effectiveType].filter(Boolean).join(' '):'necunoscută')}. Pe date mobile consumă ~20–40 MB.</p><button class="pri big" id="go">▶ Pornește</button></div><div class="kv" id="nk" style="margin-top:8px"></div>`);
    const CF = 'https://speed.cloudflare.com';
    $('#go').onclick = async () => { $('#go').disabled = true; const out = {}; const show = () => $('#nk').innerHTML = Object.entries(out).map(([k,v])=>`<b>${k}</b><span>${v}</span>`).join('');
      try {
        const pings = []; for (let i=0;i<8;i++){ const t=performance.now(); await fetch(CF+'/__down?bytes=0&r='+Math.random(),{cache:'no-store'}); pings.push(performance.now()-t); }
        pings.shift(); out['Ping'] = Math.round(median(pings))+' ms'; out['Jitter'] = Math.round(avg(pings.slice(1).map((p,i)=>Math.abs(p-pings[i]))))+' ms'; show();
        const dl = async bytes => { const t=performance.now(); const r = await fetch(CF+'/__down?bytes='+bytes+'&r='+Math.random(),{cache:'no-store'}); const b = await r.arrayBuffer(); return b.byteLength*8/((performance.now()-t)/1000)/1e6; };
        let mb = await dl(1e6); const size = Math.min(25e6, Math.max(2e6, mb*1e6/8*4));
        const parts = await Promise.all([dl(size/2), dl(size/2)]); const down = Math.max(mb, parts[0]+parts[1]);
        out['Download'] = down.toFixed(1)+' Mbps'; $('#sp').textContent = down.toFixed(1)+' Mbps'; show();
        const ul = async bytes => { const data = new Uint8Array(bytes); const t=performance.now(); await fetch(CF+'/__up?r='+Math.random(),{method:'POST',body:data,mode:'no-cors'}); return bytes*8/((performance.now()-t)/1000)/1e6; };
        const up = await ul(Math.min(8e6, Math.max(1e6, down*1e6/8*2)));
        out['Upload'] = up.toFixed(1)+' Mbps'; show();
        const note = `↓${down.toFixed(1)} ↑${up.toFixed(1)} Mbps, ping ${out['Ping']}`;
        foot([['✗ Problemă','dng',()=>ctx.done('fail',note,{down:+down.toFixed(1),up:+up.toFixed(1)})],['✓ OK','pri',()=>ctx.done(down>1?'pass':'fail',note,{down:+down.toFixed(1),up:+up.toFixed(1)})]]);
      } catch(e){ $('#nk').innerHTML = '<span class="no">Test eșuat: '+esc(e.message)+' – fără internet?</span>'; foot([['✗ Fără internet','dng',()=>ctx.done('fail','fără conexiune')],['Sari','',()=>ctx.done('skip','')]]); }
    };
    foot([['Sari','',()=>ctx.done('skip','')]]);
  }},

/* ============ SISTEM ============ */
{ id:'perf', group:'Sistem & baterie', icon:'🚀', name:'Performanță', desc:'Scor procesor (1 nucleu / toate) + GPU',
  run(ctx){
    const n = navigator.hardwareConcurrency || 4;
    body(`<div class="center"><div class="huge">🚀</div><p>Durează ~10 secunde. Nu atinge telefonul.</p><button class="pri big" id="go">▶ Pornește</button></div><table class="m" id="pt" style="margin-top:10px"></table><p class="mut" style="font-size:12px">Scorurile sunt în milioane de operații/s (CPU) și miliarde de iterații shader/s (GPU). Sunt utile mai ales pentru comparații între telefoane de același model și pentru detectarea clonelor cu specificații false.</p>`);
    $('#go').onclick = async () => { $('#go').disabled = true; const T = $('#pt'); const row = (k,v)=>T.insertAdjacentHTML('beforeend',`<tr><th>${k}</th><td><b>${v}</b></td></tr>`);
      await sleep(300);
      const single = Math.round(await cpuRun(1, 2500)); row('CPU 1 nucleu', single);
      const multi = Math.round(await cpuRun(n, 3000)); row(`CPU ${n} fire`, multi); row('Scalare multi-core', (multi/single).toFixed(1)+'×');
      const gpu = await gpuBench(3000); row('GPU', gpu);
      const data = {single, multi, gpu, cores:n};
      foot([['↺ Repetă','',()=>{ ctx.ended=false; TESTS.find(t=>t.id==='perf').run(ctx); }],['✓ Salvează','pri',()=>ctx.done('pass',`CPU ${single}/${multi} · GPU ${gpu}`,data)]]);
    };
    foot([['Sari','',()=>ctx.done('skip','')]]);
  }},

{ id:'stres', group:'Sistem & baterie', icon:'🔥', name:'Stres termic', desc:'CPU+GPU la maxim: throttling și consum baterie (opțional)', optional:true,
  run(ctx){
    const n = navigator.hardwareConcurrency || 4;
    body(`<div class="center"><p>Încarcă procesorul și placa video la maxim. Arată cât scade performanța la încălzire (throttling) și cât consumă bateria. <b>Scoate încărcătorul.</b></p>
      <div class="row" style="justify-content:center"><button data-m="1">1 min</button><button data-m="3" class="pri">3 min</button><button data-m="5">5 min</button></div></div>
      <canvas class="chart" id="ch"></canvas><canvas id="gc" width="256" height="256" style="width:64px;height:64px;align-self:center;border-radius:8px"></canvas><div class="kv" id="sk"></div>`);
    let workers=[], raf, wake, running=false, batt=null, b0=null;
    const stop = () => { running=false; workers.forEach(w=>w.terminate()); workers=[]; cancelAnimationFrame(raf); try{ wake&&wake.release(); }catch(e){} };
    ctx.on(stop);
    $$('#stage [data-m]').forEach(b=>b.onclick=async()=>{
      if (running) return; running = true; const mins = +b.dataset.m, dur = mins*60000;
      $$('#stage [data-m]').forEach(x=>x.disabled=true);
      try { wake = await navigator.wakeLock?.request('screen'); } catch(e){}
      try { if (navigator.getBattery){ batt = await navigator.getBattery(); b0 = {lvl:batt.level, ch:batt.charging}; } } catch(e){}
      let ops = 0; for (let i=0;i<n;i++){ const w = new Worker(workerURL()); w.onmessage=e=>{ if(e.data.p) ops+=e.data.p; }; w.postMessage({ms:dur+2000,step:1000,seed:i+3}); workers.push(w); }
      const g = gpuSetup($('#gc')); let frames=0;
      const gl = t => { if (!running) return; if (g) g.draw(t/1000); frames++; raf = requestAnimationFrame(gl); }; raf = requestAnimationFrame(gl);
      const samples = []; const t0 = performance.now(); let lastOps=0, lastF=0, lastT=t0;
      const cv = $('#ch'), c = cv.getContext('2d');
      const draw = () => { cv.width = cv.clientWidth*devicePixelRatio; cv.height = cv.clientHeight*devicePixelRatio; c.clearRect(0,0,cv.width,cv.height);
        const mx = s => Math.max(...samples.map(x=>x[s]),1);
        [['cpu','#2ea043'],['fps','#388bfd']].forEach(([k,col])=>{ c.strokeStyle=col; c.lineWidth=2*devicePixelRatio; c.beginPath();
          samples.forEach((s,i)=>{ const x = i/Math.max(1,(dur/5000))*cv.width, y = cv.height - s[k]/mx(k)*cv.height*0.9 - 4; i?c.lineTo(x,y):c.moveTo(x,y); }); c.stroke(); }); };
      while (running && performance.now()-t0 < dur) {
        await sleep(5000); if (!running) return;
        const now = performance.now(), dt=(now-lastT)/1000; samples.push({cpu:(ops-lastOps)/dt/1e6, fps:(frames-lastF)/dt}); lastOps=ops; lastF=frames; lastT=now;
        const first = avg(samples.slice(0,Math.max(1,Math.ceil(samples.length*0.2))).map(s=>s.cpu)), lastS = avg(samples.slice(-Math.max(1,Math.ceil(samples.length*0.2))).map(s=>s.cpu));
        const thr = samples.length>2 ? Math.max(0,Math.round((1-lastS/first)*100)) : 0;
        const fpsF = avg(samples.slice(0,2).map(s=>s.fps)), fpsL = avg(samples.slice(-2).map(s=>s.fps));
        const left = Math.max(0, Math.round((dur-(now-t0))/1000));
        $('#sk').innerHTML = `<b>Timp rămas</b><span>${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}</span><b>CPU acum</b><span>${Math.round(samples.at(-1).cpu)} Mops/s</span><b>Throttling CPU</b><span class="${thr>45?'no':thr>25?'wr':'ok'}">${thr}%</span><b>GPU FPS</b><span>${fpsF.toFixed(0)} → ${fpsL.toFixed(0)}</span>` + (batt?`<b>Baterie</b><span>${Math.round(b0.lvl*100)}% → ${Math.round(batt.level*100)}%${batt.charging?' ⚡ (scoate încărcătorul!)':''}</span>`:'');
        draw();
      }
      stop();
      const first = avg(samples.slice(0,2).map(s=>s.cpu)), last = avg(samples.slice(-2).map(s=>s.cpu));
      const throttle = Math.max(0, Math.round((1-last/first)*100)), gpuDrop = Math.max(0, Math.round((1-avg(samples.slice(-2).map(s=>s.fps))/avg(samples.slice(0,2).map(s=>s.fps)))*100));
      const drop = batt && b0 && !b0.ch ? Math.round((b0.lvl-batt.level)*100) : null, perMin = drop!=null ? +(drop/mins).toFixed(1) : null;
      const note = `throttling CPU ${throttle}%, GPU ${gpuDrop}%` + (drop!=null?`, baterie −${drop}% în ${mins} min`:'');
      const data = {throttle, gpuDrop, drop, perMin, mins};
      $('#sk').insertAdjacentHTML('beforeend', `<b>Rezultat</b><span>${esc(note)}</span>`);
      const bad = throttle > 45 || (perMin!=null && perMin >= 3);
      foot([['✗ Problemă','dng',()=>ctx.done('fail',note,data)],['✓ Salvează','pri',()=>ctx.done(bad?'fail':'pass',note+(bad?' (peste limite)':''),data)]]);
    });
    foot([['Sari','',()=>ctx.done('skip','')]]);
  }},

{ id:'incarcare', group:'Sistem & baterie', icon:'🔌', name:'Baterie & încărcare', desc:'Nivel, detectare încărcător, viteză încărcare',
  run(ctx){
    if (!navigator.getBattery){ body('<div class="center"><div class="huge">🔌</div><p>Browserul nu expune bateria (iPhone/Safari).</p><p>Conectează încărcătorul: apare simbolul de încărcare?</p><p class="mut">Sănătatea bateriei: Setări › Baterie › Sănătatea și încărcarea bateriei.</p></div>'); return passFail(ctx,'✓ Se încarcă','✗ Nu se încarcă',()=>'verificat manual'); }
    let b, changed=false;
    body('<div class="center"><div class="huge" id="bl">…</div><p id="bs"></p><p class="mut">Conectează sau deconectează încărcătorul. Testul trece automat când e detectată schimbarea.</p><p class="mut" style="font-size:12px" id="be"></p><p class="mut" style="font-size:12px">Sănătatea bateriei (capacitate, cicluri) nu poate fi citită din browser. Android: Setări › Baterie (Samsung: Samsung Members › Diagnosticare).</p></div>');
    const upd = () => { $('#bl').textContent = Math.round(b.level*100)+'%'; $('#bs').innerHTML = b.charging ? '<span class="ok">⚡ Se încarcă</span>' : 'Pe baterie';
      const t = b.charging ? b.chargingTime : b.dischargingTime; $('#be').textContent = isFinite(t)&&t>0 ? (b.charging?'Plină în ':'Autonomie estimată ')+Math.floor(t/3600)+'h '+Math.round(t%3600/60)+'min (estimare sistem)' : ''; };
    const ch = () => { upd(); if(!changed){ changed=true; buzz(60); setTimeout(()=>ctx.done('pass','nivel '+Math.round(b.level*100)+'%, port de încărcare detectat',{level:Math.round(b.level*100)}),900);} };
    navigator.getBattery().then(x=>{ b=x; upd(); b.addEventListener('chargingchange',ch); b.addEventListener('levelchange',upd); b.addEventListener('chargingtimechange',upd); ctx.on(()=>{ b.removeEventListener('chargingchange',ch); b.removeEventListener('levelchange',upd); b.removeEventListener('chargingtimechange',upd); }); });
    passFail(ctx,'✓ Se încarcă','✗ Nu se încarcă',()=>b?'nivel '+Math.round(b.level*100)+'%':'');
  }},

{ id:'bio', group:'Sistem & baterie', icon:'🫆', name:'Amprentă / Face ID', desc:'Verificare biometrică reală (opțional)', optional:true,
  async run(ctx){
    let avail = false; try { avail = await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable(); } catch(e){}
    body(`<div class="center"><div class="huge">🫆</div><p>${avail?'Apare promptul de sistem: pune degetul pe senzor sau privește spre telefon (Face ID).':'<span class="wr">Telefonul nu raportează un senzor biometric configurat (sau blocare ecran lipsă).</span>'}</p>
      <p class="mut" style="font-size:12px">Testul creează o cheie de acces (passkey) de test pentru acest site. Poți șterge-o după din Setări › Parole (iPhone) sau Manager de parole Google („Test telefon”). Dacă apare doar PIN/parolă, biometria nu funcționează sau nu e configurată.</p>
      <button class="pri big" id="go" ${window.PublicKeyCredential?'':'disabled'}>Verifică biometria</button><p id="bst" style="margin-top:12px"></p></div>`);
    $('#go').onclick = async () => {
      try { const rnd = n => crypto.getRandomValues(new Uint8Array(n));
        const cred = await navigator.credentials.create({ publicKey: { challenge:rnd(32), rp:{name:'Test telefon'}, user:{id:rnd(16), name:'test-telefon', displayName:'Test telefon ('+new Date().toLocaleDateString('ro-RO')+')'},
          pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}], authenticatorSelection:{authenticatorAttachment:'platform', userVerification:'required', residentKey:'discouraged'}, timeout:60000, attestation:'none' } });
        let uv = null; try { const ad = new Uint8Array(cred.response.getAuthenticatorData()); uv = !!(ad[32] & 0x04); } catch(e){}
        buzz(60); $('#bst').innerHTML = '<span class="ok">✓ Verificare reușită'+(uv?' (utilizator verificat)':'')+'</span><br><span class="mut">Confirmă: a mers cu amprentă/Face ID, nu cu PIN?</span>';
        foot([['✗ A cerut doar PIN','dng',()=>ctx.done('fail','biometria nu a funcționat (fallback PIN)')],['✓ Cu biometrie','pri',()=>ctx.done('pass','verificare biometrică reușită',{uv})]]);
      } catch(e){ $('#bst').innerHTML = '<span class="no">'+esc(e.name==='NotAllowedError'?'Anulat sau eșuat (degetul/fața nu a fost recunoscut sau ai anulat)':e.message)+'</span>'; }
    };
    foot([['✗ Defect','dng',()=>ctx.done('fail','biometria nu funcționează')],['Sari','',()=>ctx.done('skip','')]]);
  }},

{ id:'vibratie', group:'Sistem & baterie', icon:'📳', name:'Vibrație', desc:'Motor de vibrație',
  run(ctx){
    if (!navigator.vibrate){ body('<div class="center"><div class="huge">📳</div><p>Browserul (iPhone/Safari) nu permite controlul vibrației.</p><p class="mut">Verifică manual: comutatorul Silent / butonul Acțiune.</p></div>'); return foot([['✗ Defect','dng',()=>ctx.done('fail','manual')],['Sari','',()=>ctx.done('skip','nesuportat de browser')],['✓ OK manual','pri',()=>ctx.done('pass','verificat manual')]]); }
    body('<div class="center"><div class="huge">📳</div><p>Ține telefonul în mână.</p><button class="pri big" id="vb">Vibrează</button><p class="mut">Vibrația trebuie să fie fermă, fără zgomot metalic.</p></div>');
    $('#vb').onclick = ()=> navigator.vibrate([500,200,500,200,500]);
    passFail(ctx,'✓ Am simțit','✗ Nu vibrează / zgomot');
  }},

{ id:'manual', group:'Verificări manuale', icon:'✅', name:'Verificări manuale', desc:'Butoane, cască apel, SIM, Wi-Fi, carcasă…',
  run(ctx){
    const items = ['Buton pornire','Butoane volum','Comutator silent / buton Acțiune','Cască apel (sună pe cineva)','Microfon în apel','Senzor proximitate (ecranul se stinge în apel)','Senzor lumină (luminozitate automată)','SIM / semnal rețea','Wi-Fi','Port încărcare / mufă căști','Încărcare wireless','Carcasă / ramă / sticlă spate','Fără umiditate (indicator lichid)'];
    const v = Object.assign({}, state.results.manual?.data?.items||{});
    body('<p class="mut" style="margin:0">Marchează ce ai verificat. Ce lași necompletat nu intră în rezultat.</p><div class="chk">' + items.map((t,i)=>`<div class="it" data-i="${i}"><span>${t}</span><button data-v="ok">OK</button><button data-v="no">Defect</button></div>`).join('') + '</div>');
    const paint = () => $$('.chk .it').forEach(r=>{ const k=items[r.dataset.i]; r.querySelectorAll('button').forEach(b=>b.className = v[k]===b.dataset.v ? (b.dataset.v==='ok'?'sel-ok':'sel-no') : ''); });
    $$('.chk .it button').forEach(b=>b.onclick=()=>{ const k=items[b.closest('.it').dataset.i]; v[k] = v[k]===b.dataset.v ? undefined : b.dataset.v; paint(); });
    paint();
    foot([['Toate OK','',()=>{ items.forEach(k=>{ if (!v[k]) v[k]='ok'; }); paint(); }],['✓ Salvează','pri',()=>{
      const bad = items.filter(k=>v[k]==='no'), ok = items.filter(k=>v[k]==='ok'), clean = {}; items.forEach(k=>{ if (v[k]) clean[k]=v[k]; });
      ctx.done(bad.length?'fail':ok.length?'pass':'skip', bad.length?'defect: '+bad.join(', '):ok.length+'/'+items.length+' verificate', {items:clean});
    }]]);
  }},
];
