/* ================= CONFIG =================
   server:   URL-ul API-ului PHP (server/phonetest.php urcat pe hostingul tău), ex. 'https://vanzari.team-mobile.ro/phonetest.php'
             Gol = raportul rămâne doar local (QR / PDF / copiere).
   techPin:  PIN pentru modul tehnician (atinge logo-ul de 5 ori). E o comoditate, NU o protecție reală:
             datele sensibile sunt protejate pe server prin cheia API.
   imeiApi:  endpoint propriu opțional pentru verificare IMEI (GET ?imei=..., răspuns JSON).
   price:    deduceri procentuale din prețul de piață, pe defect, pentru estimarea prețului de răscumpărare. */
const CONFIG = {
  shop: 'Team Mobile',
  server: '',
  techPin: '2580',
  imeiApi: '',
  price: {
    margin: 30,              // marja ta (%) aplicată după deduceri
    round: 10,               // rotunjire la 10 lei
    defects: { ecran:35, touch:30, refresh:10, multi:5, difuzor:12, stereo:4, loopback:6, microfon:10,
               camspate:15, camfata:8, focus:8, pete:5, senzori:4, gps:4, nfc:3, bt:5, net:3,
               perf:10, stres:12, incarcare:12, bio:10, vibratie:3, manual:10 },
    cosmetic: { impecabil:0, fine:5, vizibil:15, deteriorat:30 }
  }
};
const VERSION = 'PT2';

/* ================= UTILITARE ================= */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const params = new URLSearchParams(location.search);
const ticket = (params.get('id')||'').replace(/[^\w-]/g,'').slice(0,20);
const UA = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
const isAndroid = /Android/.test(UA);
const median = a => { const s=[...a].sort((x,y)=>x-y); return s.length ? s[Math.floor(s.length/2)] : 0; };
const avg = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : 0;
function toast(m, ms=2000){ const t=$('#toast'); t.textContent=m; t.classList.add('on'); clearTimeout(toast.h); toast.h=setTimeout(()=>t.classList.remove('on'),ms); }
function copy(t){ (navigator.clipboard?.writeText(t)||Promise.reject()).then(()=>toast('Copiat')).catch(()=>{ const a=document.createElement('textarea'); a.value=t; document.body.appendChild(a); a.select(); try{document.execCommand('copy');toast('Copiat');}catch(e){} a.remove(); }); }
function newAudioCtx(){ return new (window.AudioContext||window.webkitAudioContext)(); }

/* ================= STARE ================= */
let state = { results:{}, imei1:'', imei2:'', imeiStatus:'', notes:'', cosmetic:'', marketPrice:'', device:{}, started:Date.now() };
const KEY = 'phonetest2_' + (ticket||'x');
try { const s = JSON.parse(localStorage.getItem(KEY)||'null'); if (s) state = Object.assign(state, s); } catch(e){}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch(e){} };

/* ================= MOD TEHNICIAN ================= */
let tech = false;
try { tech = sessionStorage.getItem('pt_tech')==='1'; } catch(e){}
function setTech(on){ tech = on; try{ sessionStorage.setItem('pt_tech', on?'1':'0'); }catch(e){}
  document.body.classList.toggle('tech', on); $('#modeTag').textContent = on?'TEHNICIAN':'CLIENT'; $('#modeTag').classList.toggle('tech',on); renderReport(); }
function askPin(){ const p = prompt('PIN tehnician'); if (p===null) return; if (p===CONFIG.techPin) { setTech(true); toast('Mod tehnician activat'); } else toast('PIN greșit'); }

/* ================= BAZĂ MODELE ================= */
let MODELS = null;
async function loadModels(){ if (MODELS) return MODELS; try { MODELS = await (await fetch('models.json')).json(); } catch(e){ MODELS = {}; } return MODELS; }

// iPhone: dimensiune ecran (puncte CSS) + densitate → modele posibile, filtrate după versiunea iOS
// [w,h,dpr,nume,iOS minim,iOS maxim,ProMotion]
const IPHONES = [
 [320,568,2,'iPhone SE (gen. 1)',9,15,0],
 [375,667,2,'iPhone 6s',9,15,0],[375,667,2,'iPhone 7',10,15,0],[375,667,2,'iPhone 8',11,16,0],[375,667,2,'iPhone SE (gen. 2)',13,99,0],[375,667,2,'iPhone SE (gen. 3)',15,99,0],
 [414,736,3,'iPhone 6s Plus',9,15,0],[414,736,3,'iPhone 7 Plus',10,15,0],[414,736,3,'iPhone 8 Plus',11,16,0],
 [375,812,3,'iPhone X',11,16,0],[375,812,3,'iPhone XS',12,18,0],[375,812,3,'iPhone 11 Pro',13,99,0],[375,812,3,'iPhone 12 mini',14,99,0],[375,812,3,'iPhone 13 mini',15,99,0],
 [414,896,2,'iPhone XR',12,18,0],[414,896,2,'iPhone 11',13,99,0],
 [414,896,3,'iPhone XS Max',12,18,0],[414,896,3,'iPhone 11 Pro Max',13,99,0],
 [390,844,3,'iPhone 12',14,99,0],[390,844,3,'iPhone 12 Pro',14,99,0],[390,844,3,'iPhone 13',15,99,0],[390,844,3,'iPhone 13 Pro',15,99,1],[390,844,3,'iPhone 14',16,99,0],[390,844,3,'iPhone 16e',18,99,0],
 [428,926,3,'iPhone 12 Pro Max',14,99,0],[428,926,3,'iPhone 13 Pro Max',15,99,1],[428,926,3,'iPhone 14 Plus',16,99,0],
 [393,852,3,'iPhone 14 Pro',16,99,1],[393,852,3,'iPhone 15',17,99,0],[393,852,3,'iPhone 15 Pro',17,99,1],[393,852,3,'iPhone 16',18,99,0],
 [430,932,3,'iPhone 14 Pro Max',16,99,1],[430,932,3,'iPhone 15 Plus',17,99,0],[430,932,3,'iPhone 15 Pro Max',17,99,1],[430,932,3,'iPhone 16 Plus',18,99,0],
 [402,874,3,'iPhone 16 Pro',18,99,1],[402,874,3,'iPhone 17',26,99,1],[402,874,3,'iPhone 17 Pro',26,99,1],
 [440,956,3,'iPhone 16 Pro Max',18,99,1],[440,956,3,'iPhone 17 Pro Max',26,99,1],
 [420,912,3,'iPhone Air',26,99,1],
];
function iosVersion(){ const v = UA.match(/Version\/(\d+)/); if (v && /Safari/.test(UA) && !/CriOS|FxiOS|EdgiOS/.test(UA)) return +v[1]; const o = UA.match(/OS (\d+)_/); return o?+o[1]:0; }
function iphoneCandidates(hz){
  const w = Math.min(screen.width,screen.height), h = Math.max(screen.width,screen.height), d = Math.round(devicePixelRatio), v = iosVersion();
  let c = IPHONES.filter(m=>m[0]===w&&m[1]===h&&m[2]===d&&(!v||(v>=m[4]&&v<=m[5])));
  if (hz && hz>=100) c = c.filter(m=>m[6]);
  return c.map(m=>m[3]);
}

/* ================= GPU ================= */
function gpuInfo(){
  try { const c=document.createElement('canvas'); const gl=c.getContext('webgl2')||c.getContext('webgl'); if(!gl) return {};
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const v = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    return { renderer:String(r||''), vendor:String(v||''), maxTex:gl.getParameter(gl.MAX_TEXTURE_SIZE), webgl2: !!c.getContext('webgl2') };
  } catch(e){ return {}; }
}
function chipFromGpu(r){
  if (/Adreno/i.test(r)) return 'Qualcomm Snapdragon';
  if (/Xclipse/i.test(r)) return 'Samsung Exynos (AMD)';
  if (/Apple/i.test(r)) return 'Apple';
  if (/Maleoon/i.test(r)) return 'Huawei Kirin';
  if (/Mali/i.test(r)) return 'MediaTek / Exynos / Kirin / Tensor (Mali)';
  if (/PowerVR|IMG|DXT/i.test(r)) return 'PowerVR (MediaTek/Unisoc gamă joasă, sau Tensor G5)';
  return '';
}

/* ================= DISPOZITIV ================= */
async function deviceInfo(){
  const d = state.device || {};
  d.os = isIOS ? 'iOS ' + (iosVersion()||'?') : isAndroid ? 'Android ' + ((UA.match(/Android ([\d.]+)/)||[])[1]||'') : (navigator.platform||'?');
  d.code = '';
  if (isAndroid) { const m = UA.match(/Android [\d.]+; ([^;)]+)/); if (m && m[1].trim() !== 'K') d.code = m[1].replace(/ Build.*/,'').trim(); }
  try { if (navigator.userAgentData?.getHighEntropyValues) {
      const h = await navigator.userAgentData.getHighEntropyValues(['model','platformVersion']);
      if (h.model) d.code = h.model;
      if (h.platformVersion && isAndroid) d.os = 'Android ' + h.platformVersion.split('.')[0];
  } } catch(e){}
  d.brand = ''; d.name = ''; d.certified = null;
  if (isAndroid && d.code) {
    const M = await loadModels(); const n = M[d.code.toUpperCase()];
    d.certified = !!n || /^Pixel/i.test(d.code);
    d.name = n || (/^Pixel/i.test(d.code) ? 'Google ' + d.code : '');
  }
  if (isIOS) { d.brand = 'Apple'; const hz = state.results.refresh?.data?.hz; const c = iphoneCandidates(hz); d.candidates = c;
    d.name = c.length===1 ? c[0] : c.length ? c.join(' / ') : (/iPad/.test(UA)?'iPad':'iPhone (model nedeterminat – zoom ecran activ?)'); }
  d.model = d.name ? (d.code && !d.name.toUpperCase().includes(d.code.toUpperCase()) ? `${d.name} (${d.code})` : d.name) : (d.code||'?');
  d.browser = /SamsungBrowser/.test(UA) ? 'Samsung Internet' : /EdgA|EdgiOS/.test(UA) ? 'Edge' : /CriOS|Chrome/.test(UA) ? 'Chrome' : /FxiOS|Firefox/.test(UA) ? 'Firefox' : /Safari/.test(UA) ? 'Safari' : '?';
  const dpr = devicePixelRatio||1;
  d.screenPts = `${screen.width}×${screen.height}`;
  d.screen = Math.round(Math.min(screen.width,screen.height)*dpr) + '×' + Math.round(Math.max(screen.width,screen.height)*dpr) + ' px · dpr ' + (+dpr.toFixed(3));
  d.cores = navigator.hardwareConcurrency || 0;
  d.ram = navigator.deviceMemory || 0;
  d.touchPts = navigator.maxTouchPoints || 0;
  const g = gpuInfo(); d.gpu = g.renderer||''; d.chip = chipFromGpu(d.gpu);
  d.hdr = matchMedia('(dynamic-range: high)').matches; d.p3 = matchMedia('(color-gamut: p3)').matches;
  const c = navigator.connection; d.net = c ? [c.type, c.effectiveType].filter(Boolean).join(' ') : (navigator.onLine?'online':'offline');
  try { if (navigator.getBattery) { const b = await navigator.getBattery(); d.battery = Math.round(b.level*100) + '%' + (b.charging?' ⚡':''); } } catch(e){}
  try { if (!isIOS && navigator.storage?.estimate) { const e = await navigator.storage.estimate();
      // Chrome: o origine poate folosi până la 60% din spațiul total → estimăm capacitatea totală
      if (e.quota > 2e9 && /Chrome/.test(UA)) { const tot = e.quota/0.6/1e9; const std=[16,32,64,128,256,512,1024,2048]; d.storage = std.find(s=>s>=tot*0.98) || Math.round(tot); d.storageRaw = tot; } } } catch(e){}
  state.device = d; save();
  renderDevice(); renderAuth();
}
function renderDevice(){
  const d = state.device;
  const rows = [['Model', d.model], ['Sistem', d.os], ['Browser', d.browser], ['Ecran', d.screen + (d.hdr?' · HDR':'') + (d.p3?' · P3':'')],
    ['Rată refresh', state.results.refresh?.data?.hz ? state.results.refresh.data.hz + ' Hz' : ''],
    ['GPU', d.gpu], ['Platformă', d.chip], ['Procesor', d.cores ? d.cores + ' nuclee' : ''],
    ['RAM', d.ram ? (d.ram>=8 ? '≥ 8 GB' : '~' + d.ram + ' GB') + ' (raportat de browser)' : ''],
    ['Stocare', d.storage ? '~' + d.storage + ' GB (estimare)' : ''], ['Touch', d.touchPts ? d.touchPts + ' puncte' : ''],
    ['Rețea', d.net], ['Baterie', d.battery]];
  $('#devInfo').innerHTML = rows.filter(r=>r[1]).map(([k,v])=>`<b>${k}</b><span>${esc(v)}</span>`).join('');
}

/* ================= AUTENTICITATE / CLONE ================= */
const FLAGSHIP = /Galaxy (S\d|Z |Note|S2\d)|^Xiaomi 1\d(?!.*Lite)|^Xiaomi \d{2}( Pro| Ultra| T Pro)?$|Pixel [6-9]|Pixel 1\d|OnePlus \d{1,2}( Pro)?$|Find X|HUAWEI Mate|HUAWEI P[3-7]0|Xperia 1|ROG Phone|Zenfone \d|Nothing Phone/i;
function authChecks(){
  const d = state.device, f = [], gpu = d.gpu||'', name = d.name||'', code = d.code||'';
  const add = (lvl,msg)=>f.push({lvl,msg});
  if (isIOS) {
    if (!gpu) add('wr','GPU necitibil');
    else if (/Apple/i.test(gpu)) add('ok','GPU Apple – consistent cu un iPhone real');
    else add('no','Browserul pretinde iOS, dar GPU-ul nu e Apple ('+gpu+') → clonă sau emulator');
    if (d.candidates && !d.candidates.length) add('wr','Dimensiunea ecranului nu corespunde niciunui iPhone (zoom ecran activ, iPad sau dispozitiv neoriginal)');
    if (d.cores && d.cores < 4) add('wr','Doar '+d.cores+' nuclee raportate');
  }
  if (isAndroid) {
    if (/iphone|ios/i.test(code+name)) add('no','Telefon Android care se prezintă drept iPhone → clonă');
    if (d.certified === true) add('ok','Codul de model '+code+' există în lista Google Play certificată');
    else if (d.certified === false) add('wr','Codul „'+code+'” NU e în lista Google Play certificată: clonă, ROM modificat sau model foarte nou');
    else add('wr','Codul de model nu a putut fi citit');
    const flag = FLAGSHIP.test(name);
    if (flag) {
      const lowGpu = /PowerVR|IMG|Mali-(T|G[1-6]\d\b|G5)|Adreno \(TM\) [1-5]\d\d\b/i.test(gpu) && !/Pixel 1\d/i.test(name);
      if (lowGpu) add('no','GPU de gamă joasă ('+gpu+') pentru un model flagship → specificații false / clonă');
      else if (gpu) add('ok','GPU plauzibil pentru model ('+gpu.replace(/ \(TM\)/,'')+')');
      if (d.ram && d.ram < 4) add('no','RAM raportat ~'+d.ram+' GB – prea puțin pentru '+name);
      if (d.cores && d.cores < 8) add('wr','Doar '+d.cores+' nuclee – neobișnuit pentru '+name);
      const short = Math.round(Math.min(screen.width,screen.height)*devicePixelRatio);
      if (short < 1000) add('wr','Rezoluție '+short+'px pe latura mică – verifică dacă nu e setată rezoluția HD+ în Setări › Ecran');
      if (d.storage && d.storage < 64) add('wr','Stocare estimată ~'+d.storage+' GB – mică pentru '+name+' (estimarea browserului; verifică în Setări › Stocare)');
      const p = state.results.perf?.data; if (p && p.multi && p.multi < 300) add('wr','Scor procesor mic ('+p.multi+' Mops/s pe toate nucleele) pentru un flagship');
    }
  }
  const r = state.results.refresh?.data?.hz; if (r) add('ok','Rată refresh măsurată: '+r+' Hz');
  state.auth = { level: f.some(x=>x.lvl==='no')?'no':f.some(x=>x.lvl==='wr')?'wr':'ok', flags:f }; save();
  return state.auth;
}
function renderAuth(){
  const a = authChecks();
  const t = {ok:'✅ Fără indicii de clonă',wr:'⚠️ De verificat',no:'⛔ Indicii puternice de clonă / specificații false'}[a.level];
  $('#authBox').innerHTML = `<div class="flag ${a.level}" style="font-weight:700">${t}</div>` + a.flags.map(x=>`<div class="flag ${x.lvl}">${esc(x.msg)}</div>`).join('');
}

/* ================= IMEI ================= */
function luhn(n){ let s=0; for (let i=0;i<n.length;i++){ let d=+n[n.length-1-i]; if(i%2){d*=2;if(d>9)d-=9;} s+=d;} return s%10===0; }
function imeiCheck(v){
  const n = v.replace(/\D/g,'');
  if (!n) return {ok:null, html:''};
  if (n.length !== 15) return {ok:false, html:`<span class="wr">${n.length}/15 cifre</span>`};
  const ok = luhn(n);
  return {ok, n, html: ok ? `<span class="ok">✓ IMEI valid (cifra de control corectă)</span><br>TAC <b>${n.slice(0,8)}</b> · serie ${n.slice(8,14)} · control ${n[14]}`
    : `<span class="no">✗ Cifra de control greșită: IMEI tastat greșit sau modificat</span>`};
}
async function onImei(){
  const r1 = imeiCheck($('#imei1').value), r2 = imeiCheck($('#imei2').value);
  $('#imei1Info').innerHTML = r1.html; $('#imei2Info').innerHTML = r2.html;
  state.imei1 = $('#imei1').value.replace(/\D/g,''); state.imei2 = $('#imei2').value.replace(/\D/g,''); save();
  const box = $('#imeiChecks');
  if (r1.ok) {
    box.style.display = '';
    const im = r1.n, links = [['🛡 Blacklist GSMA (Swappa, gratuit)','https://swappa.com/imei'],['🔎 imei.info','https://www.imei.info/?imei='+im]];
    if (isIOS) links.push(['🍎 Apple – acoperire','https://checkcoverage.apple.com/']);
    $('#imeiLinks').innerHTML = links.map(([t,u])=>`<button data-u="${u}">${t}</button>`).join('');
    $$('#imeiLinks button').forEach(b=>b.onclick=()=>{ copy(im); window.open(b.dataset.u,'_blank','noopener'); });
    if (CONFIG.imeiApi && box.dataset.last !== im) {
      box.dataset.last = im; $('#imeiApiOut').textContent = 'Verific…';
      try { const j = await (await fetch(CONFIG.imeiApi + (CONFIG.imeiApi.includes('?')?'&':'?') + 'imei=' + im)).json(); state.imeiApi = j; save();
        $('#imeiApiOut').innerHTML = '<div class="kv">' + Object.entries(j).map(([k,v])=>`<b>${esc(k)}</b><span>${esc(typeof v==='object'?JSON.stringify(v):v)}</span>`).join('') + '</div>';
      } catch(e){ $('#imeiApiOut').innerHTML = '<span class="wr">Serviciul IMEI nu a răspuns</span>'; }
    }
  } else box.style.display = 'none';
  renderReport();
}

/* ================= STAGE ================= */
let cur = null, stopAll = false;
function openStage(test, bare){ $('#stTitle').textContent = test.icon + ' ' + test.name; $('#stBody').innerHTML=''; $('#stFoot').innerHTML='';
  $('#stage').className = 'on' + (bare?' bare':''); document.body.style.overflow = 'hidden'; }
function closeStage(){ $('#stage').className=''; document.body.style.overflow=''; if (document.fullscreenElement) document.exitFullscreen?.().catch(()=>{}); }
function foot(btns){ const f=$('#stFoot'); f.innerHTML=''; btns.forEach(([t,cls,fn])=>{ const b=document.createElement('button'); b.textContent=t; if(cls)b.className=cls; b.onclick=fn; f.appendChild(b); }); }
function body(html){ $('#stBody').innerHTML = html; return $('#stBody'); }
function goFull(){ try{ document.documentElement.requestFullscreen?.({navigationUI:'hide'}).catch(()=>{}); }catch(e){} }
function runTest(t){
  return new Promise(res=>{
    const ctx = { cleanups:[], ended:false };
    ctx.on = f => ctx.cleanups.push(f);
    ctx.done = (s, note='', data) => { if (ctx.ended) return; ctx.ended = true;
      ctx.cleanups.forEach(f=>{ try{f()}catch(e){} }); closeStage(); cur = null;
      res(s ? Object.assign({s, note, t:Date.now()}, data?{data}:{}) : null); };
    cur = ctx; openStage(t, t.bare);
    try { const p = t.run(ctx); if (p && p.catch) p.catch(e=>ctx.done('fail','eroare: '+e.message)); } catch(e){ ctx.done('fail','eroare: '+e.message); }
  });
}
const passFail = (ctx, okTxt='✓ Funcționează', noTxt='✗ Defect', note=()=> '', data=()=>undefined) => foot([[noTxt,'dng',()=>ctx.done('fail',note(),data())],[okTxt,'pri',()=>ctx.done('pass',note(),data())]]);

/* diagnoză când un senzor e refuzat */
async function permDiag(e, kind='microphone'){
  const NM = {microphone:'microfonul',camera:'camera',geolocation:'localizarea'}; const nm = NM[kind]||kind;
  let why = '';
  try { if (document.featurePolicy && !document.featurePolicy.allowsFeature(kind)) why = `Accesul la ${nm} e blocat de pagina gazdă (Permissions-Policy / previzualizare). Deschide linkul direct în Chrome/Safari.`; } catch(x){}
  if (!why) { try { const p = await navigator.permissions.query({name:kind}); if (p.state==='denied') why = `Permisiunea pentru ${nm} a fost refuzată pentru acest site. Apasă 🔒 / „aA” lângă adresă › Permisiuni › Permite, apoi reîncarcă.`; } catch(x){} }
  if (!why && /FBAN|FBAV|Instagram|WhatsApp|Messenger|; wv\)/.test(UA)) why = 'Linkul e deschis în browserul intern al unei aplicații. Deschide-l în Chrome sau Safari.';
  if (!why && e && e.name==='NotAllowedError') why = `Acces refuzat de browser sau sistem. Android: Setări › Aplicații › Chrome › Permisiuni. iPhone: Setări › Safari › ${kind==='camera'?'Cameră':'Microfon'}.`;
  if (!why && e && e.name==='NotReadableError') why = `${nm} e folosit de altă aplicație. Închide-o și reîncearcă.`;
  if (!why && e && e.name==='NotFoundError') why = `Nu a fost găsit niciun dispozitiv (${nm} posibil defect hardware).`;
  return `<span class="no">✗ ${esc(e?.name||'Eroare')}</span><br><span class="mut" style="font-size:13px">${why||esc(e?.message||'')}</span>`;
}

/* ================= LISTĂ TESTE ================= */
const LBL = {pass:'✓ OK', fail:'✗ Defect', skip:'— Sărit'};
function renderList(){
  let html = '', g = '';
  TESTS.forEach(t=>{ if (t.group!==g){ g=t.group; html += `<div class="grp">${g}</div>`; }
    const r = state.results[t.id];
    html += `<div class="t" data-id="${t.id}"><div class="ic">${t.icon}</div><div class="nm"><div>${t.name}</div><small>${esc(r&&r.note?r.note:t.desc)}</small></div><span class="pill ${r?r.s:''}">${r?LBL[r.s]:'Netestat'}</span></div>`; });
  $('#tests').innerHTML = html;
  $$('#tests .t').forEach(el=>el.onclick=()=>single(el.dataset.id));
  const n = TESTS.filter(t=>state.results[t.id]).length;
  $('#progTxt').textContent = n + '/' + TESTS.length; $('#progBar').style.width = (n/TESTS.length*100)+'%';
  $('#runAll').textContent = n===0 ? '▶ Pornește toate testele' : n<TESTS.length ? '▶ Continuă testele rămase ('+(TESTS.length-n)+')' : '↺ Toate testele au fost făcute';
  renderReport();
}
async function afterResult(id){ if (['refresh','perf'].includes(id)) { if (isIOS) await deviceInfo(); else { renderDevice(); renderAuth(); } } }
async function single(id){ const t = TESTS.find(x=>x.id===id); stopAll=false; const r = await runTest(t); if (r){ state.results[id]=r; save(); await afterResult(id); renderList(); } }
async function runAll(){
  stopAll = false;
  let list = TESTS.filter(t=>!state.results[t.id] && !t.optional);
  if (!list.length) list = TESTS.filter(t=>!state.results[t.id]);
  if (!list.length) { if (!confirm('Reiei toate testele de la început?')) return; list = TESTS.filter(t=>!t.optional); }
  for (const t of list) { if (stopAll) break; const r = await runTest(t); if (r){ state.results[t.id]=r; save(); await afterResult(t.id); renderList(); } await sleep(250); }
  if (TESTS.every(t=>state.results[t.id] || t.optional)) { $('#reportCard').scrollIntoView({behavior:'smooth'}); toast('Testare completă'); }
}

/* ================= NOTĂ + PREȚ ================= */
const MAJOR = ['ecran','touch','difuzor','loopback','microfon','camspate','camfata','incarcare','bio','stres'];
const MAJOR_MANUAL = ['Buton pornire','Butoane volum','Cască apel (sună pe cineva)','Microfon în apel','SIM / semnal rețea','Wi-Fi','Port încărcare / mufă căști'];
function grade(){
  const R = state.results, why = [];
  let g = 'A';
  const worse = (x, w) => { if ('ABCD'.indexOf(x) > 'ABCD'.indexOf(g)) g = x; why.push(w); };
  if (['blocat','icloud'].includes(state.imeiStatus)) worse('D', state.imeiStatus==='icloud'?'blocat iCloud/FRP':'IMEI pe lista neagră');
  if (state.imei1 && !luhn(state.imei1)) worse('D','IMEI invalid');
  if (state.auth?.level==='no') worse('D','indicii de clonă');
  Object.entries(R).forEach(([id,r])=>{ if (r.s!=='fail') return; const t = TESTS.find(x=>x.id===id); if (!t) return;
    if (id==='manual') { const bad = Object.entries(r.data?.items||{}).filter(([,v])=>v==='no').map(([k])=>k);
      bad.forEach(k=> worse(MAJOR_MANUAL.includes(k)?'C':'B', k)); return; }
    worse(MAJOR.includes(id)?'C':'B', t.name); });
  const cos = state.cosmetic; if (cos==='vizibil') worse('B','uzură estetică vizibilă'); if (cos==='deteriorat') worse('C','carcasă/sticlă deteriorată');
  if (R.stres?.data?.throttle > 45) worse('B','throttling puternic la încălzire');
  return { g, why };
}
function priceEstimate(){
  const P = CONFIG.price, base = parseFloat(String(state.marketPrice).replace(',','.'));
  if (!base) return null;
  const items = []; let pct = 0;
  Object.entries(state.results).forEach(([id,r])=>{ if (r.s==='fail' && P.defects[id]) { const t=TESTS.find(x=>x.id===id); items.push([t?t.name:id, P.defects[id]]); pct += P.defects[id]; } });
  if (state.cosmetic && P.cosmetic[state.cosmetic]) { items.push(['Estetic: '+state.cosmetic, P.cosmetic[state.cosmetic]]); pct += P.cosmetic[state.cosmetic]; }
  pct = Math.min(pct, 90);
  const afterDef = base*(1-pct/100), offer = Math.max(0, Math.round(afterDef*(1-P.margin/100)/P.round)*P.round);
  return { base, pct, items, offer, margin:P.margin };
}

/* ================= RAPORT ================= */
function report(){
  const gr = grade(), pr = priceEstimate();
  const r = {v:VERSION, shop:CONFIG.shop, ticket, date:new Date().toISOString(), device:state.device, imei1:state.imei1, imei2:state.imei2,
    imeiValid: state.imei1 ? luhn(state.imei1)&&state.imei1.length===15 : null, imeiStatus:state.imeiStatus,
    auth: state.auth, grade: gr.g, gradeWhy: gr.why, cosmetic: state.cosmetic, notes: state.notes, tests:{} };
  if (tech && pr) r.price = pr;
  TESTS.forEach(t=>{ const x=state.results[t.id]; r.tests[t.id] = x ? {s:x.s, note:x.note||'', data:x.data||null} : null; });
  return r;
}
function reportText(){
  const r = report(), sym={pass:'✅',fail:'❌',skip:'➖'};
  let s = `RAPORT TEST TELEFON${ticket?' · Fișa #'+ticket:''}\n${CONFIG.shop} · ${new Date().toLocaleString('ro-RO')}\n\n`;
  s += `Model: ${r.device.model||'?'}\nSistem: ${r.device.os||''}\nGPU: ${r.device.gpu||'?'}\nNotă: ${r.grade}${r.gradeWhy.length?' ('+r.gradeWhy.join(', ')+')':''}\nAutenticitate: ${({ok:'OK',wr:'de verificat',no:'SUSPECT'})[r.auth?.level]||'?'}\n`;
  if (r.imei1) s += `IMEI: ${r.imei1}${r.imeiValid?' (valid)':' (INVALID)'}${r.imei2?' / '+r.imei2:''}\nBlacklist: ${r.imeiStatus||'neverificat'}\n`;
  s += '\n' + TESTS.map(t=>{ const x=state.results[t.id]; return `${x?sym[x.s]:'⬜'} ${t.name}${x&&x.note?' – '+x.note:''}`; }).join('\n');
  if (r.notes) s += `\n\nObservații: ${r.notes}`;
  if (r.price) s += `\n\nPreț estimat răscumpărare: ${r.price.offer} lei (piață ${r.price.base} lei, deduceri ${r.price.pct}%, marjă ${r.price.margin}%)`;
  return s;
}
function compact(){ const c={pass:'P',fail:'F',skip:'S'};
  return [VERSION, ticket, state.imei1, state.imei2, state.imeiStatus, (state.device.code||state.device.name||'').slice(0,30), grade().g,
    TESTS.map(t=>t.id+':'+(state.results[t.id]?c[state.results[t.id].s]:'-')).join(','), (state.notes||'').slice(0,60)].join('|'); }
function renderReport(){
  const v = Object.values(state.results), p=v.filter(x=>x.s==='pass').length, f=v.filter(x=>x.s==='fail').length, s=v.filter(x=>x.s==='skip').length;
  $('#score').innerHTML = `<div><b class="ok">${p}</b>OK</div><div><b class="no">${f}</b>Defecte</div><div><b class="wr">${s}</b>Sărite</div><div><b>${TESTS.length-v.length}</b>Rămase</div>`;
  const gr = grade();
  $('#gradeBox').innerHTML = `<div class="grade ${gr.g}">${gr.g}</div><div><b>${({A:'Stare foarte bună',B:'Stare bună, defecte minore',C:'Defecte importante',D:'Blocat / suspect / nerecomandat'})[gr.g]}</b><div class="mut">${esc(gr.why.join(' · ')||'fără probleme detectate')}</div></div>`;
  const pr = priceEstimate();
  $('#priceOut').innerHTML = !pr ? '<span class="mut">Introdu prețul de piață (stare perfectă) ca să calculez oferta.</span>' :
    `<div class="huge" style="font-size:32px">${pr.offer} lei</div><table class="m"><tr><th>Preț piață</th><td>${pr.base} lei</td></tr>${pr.items.map(([n,x])=>`<tr><td>− ${esc(n)}</td><td>${x}%</td></tr>`).join('')}<tr><th>Total deduceri</th><td>${pr.pct}%</td></tr><tr><th>Marja ta</th><td>${pr.margin}%</td></tr></table>`;
}

/* ================= PDF (tipărire) ================= */
function printReport(){
  const r = report(), sym={pass:'✔ OK',fail:'✘ DEFECT',skip:'– sărit'};
  const d = r.device;
  const rows = TESTS.map(t=>{ const x=r.tests[t.id]; return `<tr><td>${t.icon} ${esc(t.name)}</td><td><b>${x?sym[x.s]:'netestat'}</b></td><td>${esc(x?.note||'')}</td></tr>`; }).join('');
  const man = state.results.manual?.data?.items ? Object.entries(state.results.manual.data.items).map(([k,v])=>`${esc(k)}: <b>${v==='ok'?'OK':'DEFECT'}</b>`).join(' · ') : '';
  $('#printArea').innerHTML = `
    <div class="ph"><div><h1>${esc(CONFIG.shop)} – Raport diagnoză telefon</h1><div>${ticket?'Fișa nr. <b>'+esc(ticket)+'</b> · ':''}${new Date().toLocaleString('ro-RO')}</div></div>
      <div style="display:flex;gap:10px;align-items:center"><div class="g">${r.grade}</div><div id="pQr"></div></div></div>
    <h3>Dispozitiv</h3>
    <table><tr><th>Model</th><td>${esc(d.model)}</td><th>Sistem</th><td>${esc(d.os)}</td></tr>
      <tr><th>IMEI 1</th><td>${esc(r.imei1||'-')} ${r.imei1?(r.imeiValid?'(valid)':'(INVALID)'):''}</td><th>IMEI 2</th><td>${esc(r.imei2||'-')}</td></tr>
      <tr><th>Blacklist</th><td>${esc(r.imeiStatus||'neverificat')}</td><th>Autenticitate</th><td>${({ok:'fără indicii de clonă',wr:'de verificat',no:'SUSPECT'})[r.auth?.level]||'-'}</td></tr>
      <tr><th>GPU / platformă</th><td>${esc(d.gpu||'-')}</td><th>Ecran</th><td>${esc(d.screen||'')}</td></tr>
      <tr><th>Stare estetică</th><td>${esc(r.cosmetic||'-')}</td><th>Notă</th><td><b>${r.grade}</b> ${esc(r.gradeWhy.join(', '))}</td></tr></table>
    <h3>Rezultate teste</h3><table><tr><th>Test</th><th>Rezultat</th><th>Detalii</th></tr>${rows}</table>
    ${man?`<h3>Verificări manuale</h3><p>${man}</p>`:''}
    ${r.notes?`<h3>Observații</h3><p>${esc(r.notes)}</p>`:''}
    ${r.price?`<h3>Ofertă răscumpărare</h3><p><b>${r.price.offer} lei</b> (preț piață ${r.price.base} lei, deduceri ${r.price.pct}%)</p>`:''}
    <p style="font-size:9pt;color:#444">Testele software verifică funcționarea componentelor la momentul testării. Nu pot detecta defecte intermitente, umiditate internă, piese neoriginale sau sănătatea exactă a bateriei.</p>
    <div class="sig"><div>Client</div><div>Tehnician</div></div>`;
  if (window.QRCode) new QRCode($('#pQr'),{text:compact(),width:110,height:110,correctLevel:QRCode.CorrectLevel.L});
  setTimeout(()=>window.print(), 300);
}

/* ================= SERVER ================= */
function techKey(){ let k=''; try{ k=localStorage.getItem('pt_key')||''; }catch(e){} if(!k){ k=prompt('Cheia API (din server/config.php)')||''; try{ localStorage.setItem('pt_key',k);}catch(e){} } return k; }
async function sendReport(){
  if (!CONFIG.server) return toast('Serverul nu e configurat (CONFIG.server)');
  try { const r = await fetch(CONFIG.server+'?action=save',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(report())});
    const j = await r.json(); toast(j.ok ? 'Raport salvat pe server (#'+j.id+')' : 'Eroare: '+(j.error||r.status)); }
  catch(e){ toast('Nu s-a putut trimite'); }
}
async function history(){
  if (!CONFIG.server) return toast('Serverul nu e configurat');
  const im = state.imei1 || prompt('IMEI de căutat'); if (!im) return;
  const out = $('#histOut'); out.innerHTML = 'Caut…';
  try { const r = await fetch(CONFIG.server+'?action=history&imei='+encodeURIComponent(im),{headers:{'X-Key':techKey()}}); const j = await r.json();
    if (!j.ok) { out.innerHTML = '<span class="no">'+esc(j.error||'eroare')+'</span>'; if (r.status===403) try{localStorage.removeItem('pt_key')}catch(e){}; return; }
    out.innerHTML = !j.items.length ? '<span class="mut">Niciun raport anterior pentru acest IMEI.</span>' :
      '<table class="m"><tr><th>Data</th><th>Fișă</th><th>Notă</th><th>Defecte</th></tr>' + j.items.map(x=>`<tr><td>${esc(x.created_at)}</td><td>${esc(x.ticket||'')}</td><td><b>${esc(x.grade)}</b></td><td>${esc(x.fails)}</td></tr>`).join('') + '</table>';
  } catch(e){ out.innerHTML = '<span class="no">Serverul nu răspunde</span>'; }
}

/* ================= INIT ================= */
function init(){
  if (ticket) $('#sub').textContent = 'Fișa #' + ticket + ' · ' + CONFIG.shop;
  $('#imei1').value = state.imei1||''; $('#imei2').value = state.imei2||''; $('#notes').value = state.notes||'';
  $('#imeiStatus').value = state.imeiStatus||''; $('#cosmetic').value = state.cosmetic||''; $('#marketPrice').value = state.marketPrice||'';
  $('#imei1').oninput = $('#imei2').oninput = onImei;
  $('#imeiStatus').onchange = e => { state.imeiStatus = e.target.value; save(); renderReport(); };
  $('#cosmetic').onchange = e => { state.cosmetic = e.target.value; save(); renderReport(); };
  $('#marketPrice').oninput = e => { state.marketPrice = e.target.value; save(); renderReport(); };
  $('#notes').oninput = e => { state.notes = e.target.value; save(); };
  $('#stSkip').onclick = ()=> cur && cur.done('skip','sărit');
  $('#stStop').onclick = ()=> { stopAll = true; cur && cur.done(null); };
  $('#runAll').onclick = runAll;
  $('#btnCopy').onclick = () => copy(reportText());
  $('#btnShare').onclick = () => navigator.share ? navigator.share({title:'Raport test telefon', text:reportText()}).catch(()=>{}) : copy(reportText());
  $('#btnJson').onclick = () => { const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(report(),null,2)],{type:'application/json'})); a.download='test-'+(ticket||state.imei1||Date.now())+'.json'; a.click(); };
  $('#btnPdf').onclick = printReport;
  $('#btnQr').onclick = () => { const o=$('#qrOut'); o.innerHTML='<div class="qr" id="rq"></div><p class="mut">Scanează din aplicația de service</p>';
    if (window.QRCode) new QRCode($('#rq'),{text:compact(),width:230,height:230,correctLevel:QRCode.CorrectLevel.L}); else o.innerHTML='<pre>'+esc(compact())+'</pre>'; };
  if (CONFIG.server) { $('#btnSend').style.display=''; $('#btnSend').onclick = sendReport; }
  $('#btnHist').onclick = history;
  $('#btnReset').onclick = () => { if (!confirm('Ștergi toate rezultatele?')) return; try{localStorage.removeItem(KEY);}catch(e){} location.reload(); };
  $('#btnExitTech').onclick = () => setTech(false);
  let taps = 0, tt; $('.logo').onclick = () => { taps++; clearTimeout(tt); tt=setTimeout(()=>taps=0,1500); if (taps>=5){ taps=0; tech?setTech(false):askPin(); } };
  if (params.has('tech') && !tech) setTimeout(askPin, 400);
  setTech(tech);
  if (!navigator.maxTouchPoints && innerWidth > 800) { $('#deskCard').style.display=''; $('#selfUrl').textContent = location.href;
    if (window.QRCode) new QRCode($('#selfQr'),{text:location.href,width:200,height:200}); }
  policyCheck();
  deviceInfo().then(onImei);
  renderList();
  if ('serviceWorker' in navigator && location.protocol==='https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
}
function policyCheck(){
  const fp = document.featurePolicy; if (!fp) return;
  const L = {camera:'cameră',microphone:'microfon',geolocation:'GPS',accelerometer:'accelerometru',gyroscope:'giroscop',magnetometer:'busolă'};
  const blocked = Object.keys(L).filter(k=>{ try { return fp.features().includes(k) && !fp.allowsFeature(k); } catch(e){ return false; } });
  if (!blocked.length) return;
  const c = document.createElement('div'); c.className='card'; c.style.borderColor='#6e2a2d';
  c.innerHTML = `<h2 class="no">⛔ Acces blocat: ${blocked.map(k=>L[k]).join(', ')}</h2><p class="mut" style="margin:0">${window.top!==window.self
    ? 'Pagina rulează într-o previzualizare (iframe) care blochează senzorii. Deschide linkul direct în Chrome/Safari.'
    : 'Serverul trimite headerul Permissions-Policy care blochează aceste funcții.'}</p>`;
  $('header').after(c);
}
