// DeskMate Phase 1 frontend (vanilla JS + Vite).
// Runs in a normal browser for preview, and inside Tauri on Windows.
// Tauri-only features (tray, autostart, native notifications, file dialogs)
// are loaded dynamically and guarded, so the web preview never crashes.

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const isTauri = () => Boolean(window.__TAURI_INTERNALS__);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const CITIES = [
  ['Karachi, Pakistan',24.8608,67.0011,5],['Lahore, Pakistan',31.5204,74.3587,5],
  ['Islamabad, Pakistan',33.7294,73.0931,5],['Rawalpindi, Pakistan',33.5651,73.0169,5],
  ['Faisalabad, Pakistan',31.4504,73.1350,5],['Multan, Pakistan',30.1575,71.5249,5],
  ['Peshawar, Pakistan',34.0151,71.5249,5],['Quetta, Pakistan',30.1798,66.9750,5],
  ['Hyderabad, Pakistan',25.3960,68.3578,5],['Sialkot, Pakistan',32.4945,74.5229,5],
  ['Gujranwala, Pakistan',32.1877,74.1945,5],['Makkah, Saudi Arabia',21.4225,39.8262,3],
  ['Madinah, Saudi Arabia',24.5247,39.5692,3],['Dubai, UAE',25.2048,55.2708,4],
  ['Doha, Qatar',25.2854,51.5310,3],['Kuwait City, Kuwait',29.3759,47.9774,3],
  ['Istanbul, Türkiye',41.0082,28.9784,3],['Cairo, Egypt',30.0444,31.2357,2],
  ['Dhaka, Bangladesh',23.8103,90.4125,6],['Delhi, India',28.6139,77.2090,5.5],
  ['Kuala Lumpur, Malaysia',3.1390,101.6869,8],['Jakarta, Indonesia',-6.2088,106.8456,7],
  ['London, UK',51.5074,-0.1278,0],['Berlin, Germany',52.5200,13.4050,1],
  ['New York, USA',40.7128,-74.0060,-5],['Toronto, Canada',43.6532,-79.3832,-5],
  ['Sydney, Australia',-33.8688,151.2093,10]
];
const METHODS = { karachi:[18,18], mwl:[18,17], isna:[15,15], makkah:[18.5,null], egypt:[19.5,17.5], dubai:[18.2,18.2] };
const KAABA = { lat: 21.4225, lon: 39.8262 };

const defaults = {
  theme:'light', todos:[], notes:[], snippets:[], reminders:[], syncJobs:[],
  focusMinutes:0, focusSessions:0,
  location:{ name:'Karachi, Pakistan', lat:24.8608, lon:67.0011, tz:5, source:'Manual city' },
  method:'karachi', asr:2, azanOn:true, azanEarly:5, azanPaused:false,
  jumuahTime:'', jumuahEarly:45, jumuahThu:true,
  eyeOn:true, waterOn:true, stretchOn:true,
  closeTray:true, autostart:false, notifyOn:true
};
let state = load();
function load(){ try{ return {...defaults, ...JSON.parse(localStorage.getItem('deskmate-v1')||'{}')}; }catch{ return {...defaults}; } }
function save(){ localStorage.setItem('deskmate-v1', JSON.stringify(state)); }

// ---------- Navigation ----------
const SECTIONS = [
  ['home','🏠 Home','Your PC, calm and organised.'],['focus','🎯 Focus & breaks','Timer plus eye, water and stretch guardian.'],
  ['tasks','✅ Tasks & notes','To-do, notes and clipboard snippets.'],['password','🔐 Password tools','Generate and check, never saved.'],
  ['scheduler','⏰ Scheduler','Reminders that survive in the tray.'],['prayer','🕌 Prayer & Azan','Times, Qibla and Jumu\u2019ah.'],
  ['toolbox','🧰 File toolbox','Images, PDFs, units and text — on-device.'],['sync','☁️ Cloud sync','Multiple folders/files to Drive or OneDrive.'],
  ['settings','⚙️ Settings','Windows behaviour and notifications.']
];
$('#nav').innerHTML = SECTIONS.map(([id,label])=>`<button type="button" data-nav="${id}" class="${id==='home'?'active':''}">${label}</button>`).join('');
function go(id){
  $$('.page').forEach(p=>p.classList.toggle('active', p.dataset.page===id));
  $$('#nav button').forEach(b=>b.classList.toggle('active', b.dataset.nav===id));
  const s = SECTIONS.find(x=>x[0]===id); $('#pageTitle').textContent = s[1].replace(/^\S+\s/,''); $('#pageSub').textContent = s[2];
}
document.addEventListener('click',(e)=>{
  const nav=e.target.closest('[data-nav]'); if(nav) go(nav.dataset.nav);
  const jump=e.target.closest('[data-go]'); if(jump) go(jump.dataset.go);
});
function banner(msg){ const b=$('#banner'); b.textContent=msg; b.hidden=false; setTimeout(()=>b.hidden=true,6000); }
function modal(title,body){ $('#modalTitle').textContent=title; $('#modalBody').textContent=body; $('#modal').hidden=false; }
$('#modalClose').onclick=()=>$('#modal').hidden=true;

// ---------- Theme ----------
function applyTheme(){ document.documentElement.dataset.theme=state.theme; $('#themeBtn').textContent = state.theme==='dark'?'☀️ Light mode':'🌙 Dark mode'; }
$('#themeBtn').onclick=()=>{ state.theme=state.theme==='dark'?'light':'dark'; save(); applyTheme(); };

// ---------- Notifications (Tauri plugin, browser fallback) ----------
async function notify(title, body){
  banner(`${title} — ${body}`);
  if(!state.notifyOn) return;
  try{
    if(isTauri()){
      const n = await import('@tauri-apps/plugin-notification');
      let ok = await n.isPermissionGranted();
      if(!ok) ok = (await n.requestPermission())==='granted';
      if(ok) n.sendNotification({title, body});
    } else if('Notification' in window){
      if(Notification.permission==='default') await Notification.requestPermission();
      if(Notification.permission==='granted') new Notification(title,{body});
    }
  }catch(err){ console.warn('Notification failed', err); }
}

// ---------- Prayer calculation (offline astronomical approximation) ----------
// Standard solar-position method (as used by PrayTimes-style calculators).
// Accuracy is typically within a minute or two; users can verify against
// their local masjid and use the method/Asr settings. Phase 2 can add
// per-prayer minute adjustments UI on top of these values.
const rad=(d)=>d*Math.PI/180, deg=(r)=>r*180/Math.PI;
function julian(y,m,d){ if(m<=2){y--;m+=12;} const A=Math.floor(y/100),B=2-A+Math.floor(A/4);
  return Math.floor(365.25*(y+4716))+Math.floor(30.6001*(m+1))+d+B-1524.5; }
function sunPos(jd){ const D=jd-2451545.0, g=rad((357.529+0.98560028*D)%360), q=((280.459+0.98564736*D)%360+360)%360;
  const L=rad((q+1.915*Math.sin(g)+0.020*Math.sin(2*g))%360), e=rad(23.439-0.00000036*D);
  const raHours=((deg(Math.atan2(Math.cos(e)*Math.sin(L),Math.cos(L)))/15)%24+24)%24;
  const decl=Math.asin(Math.sin(e)*Math.sin(L));
  let eqt=q/15-raHours; eqt=((eqt+12)%24+24)%24-12; return {decl, eqt}; }
function haHours(angle, lat, decl){ const c=(Math.sin(rad(-angle))-Math.sin(rad(lat))*Math.sin(decl))/(Math.cos(rad(lat))*Math.cos(decl));
  return deg(Math.acos(Math.max(-1,Math.min(1,c))))/15; }
function prayerTimes(date=new Date()){
  const {lat,lon,tz}=state.location, [fajrAngle,ishaAngle]=METHODS[state.method]||METHODS.karachi;
  const jd=julian(date.getFullYear(),date.getMonth()+1,date.getDate())-lon/(15*24);
  const {decl,eqt}=sunPos(jd), noon=12+tz-lon/15-eqt;
  const t=(h)=>{ const d=new Date(date); d.setHours(0,0,0,0); d.setMinutes(Math.round(h*60)); return d; };
  const sunrise=noon-haHours(0.833,lat,decl), maghrib=noon+haHours(0.833,lat,decl);
  // Asr: sun altitude whose shadow = factor + noon shadow.
  const asrAlt=deg(Math.atan(1/(Number(state.asr)+Math.tan(rad(Math.abs(lat-deg(decl)))))));
  const asr=noon+haHours(-asrAlt,lat,decl);
  return [
    ['Fajr','الفجر',t(noon-haHours(fajrAngle,lat,decl))],['Sunrise','الشروق',t(sunrise)],
    ['Dhuhr','الظهر',t(noon)],['Asr','العصر',t(asr)],['Maghrib','المغرب',t(maghrib)],
    ['Isha','العشاء',t(ishaAngle===null?maghrib+1.5:noon+haHours(ishaAngle,lat,decl))]
  ];
}
const fmt=(d)=>d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
function nextPrayer(){ const now=new Date(), today=prayerTimes(now);
  for(const p of today) if(p[2]>now) return {name:p[0],time:p[2]};
  const tm=prayerTimes(new Date(now.getTime()+864e5)); return {name:tm[0][0],time:tm[0][2]}; }
function countdownText(target){ let s=Math.max(0,Math.floor((target-Date.now())/1000));
  const h=Math.floor(s/3600),m=Math.floor(s%3600/60),sec=s%60;
  return h?`in ${h}h ${m}m`:`in ${m}m ${sec}s`; }
function qibla(){ const {lat,lon}=state.location, dLon=rad(KAABA.lon-lon);
  const y=Math.sin(dLon), x=Math.cos(rad(lat))*Math.tan(rad(KAABA.lat))-Math.sin(rad(lat))*Math.cos(dLon);
  const bearing=(deg(Math.atan2(y,x))+360)%360;
  const R=6371, dLat=rad(KAABA.lat-lat), a=Math.sin(dLat/2)**2+Math.cos(rad(lat))*Math.cos(rad(KAABA.lat))*Math.sin(dLon/2)**2;
  return {bearing, km:Math.round(2*R*Math.asin(Math.sqrt(a)))}; }
function compassPoint(b){ return ['N','NE','E','SE','S','SW','W','NW'][Math.round(b/45)%8]; }

let azanAudio=null, azanObjectUrl=null, lastAzanKey='', lastEarlyKey='';
function playAzan(test=false){
  stopAzan();
  if(azanObjectUrl){ azanAudio=new Audio(azanObjectUrl); azanAudio.play().catch(()=>banner('Tap Test Azan again — browser blocked autoplay.')); return; }
  // Gentle test tone only. No copyrighted recording is bundled.
  const ctx=new (window.AudioContext||window.webkitAudioContext)(), o=ctx.createOscillator(), g=ctx.createGain();
  o.frequency.value=523.25; g.gain.setValueAtTime(.12,ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+(test?2.5:6));
  o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime+(test?2.5:6));
  azanAudio={pause:()=>{try{o.stop()}catch{}}};
}
function stopAzan(){ try{azanAudio?.pause()}catch{} azanAudio=null; }

// ---------- Render: clock, prayer, home ----------
function renderPrayer(){
  const times=prayerTimes(), next=nextPrayer(), q=qibla();
  $('#prayerTable').innerHTML=times.map(([n,ar,t])=>
    `<div class="prayer-row ${n===next.name&&Math.abs(t-next.time)<60000?'next':''}"><span>${n} <small>${ar}</small></span><span>${fmt(t)}</span></div>`).join('');
  $('#nextPrayerLine').textContent=`${next.name} ${fmt(next.time)} · ${countdownText(next.time)}`;
  $('#sidePrayer').textContent=`${next.name} ${fmt(next.time)}`;
  $('#sideCountdown').textContent=countdownText(next.time);
  $('#topPrayer').textContent=`🕌 ${next.name} ${fmt(next.time)}`;
  $('#homePrayer').textContent=`${next.name} ${fmt(next.time)}`;
  $('#homePrayerSub').textContent=`${countdownText(next.time)} · ${state.location.name}`;
  $('#locSource').textContent=`${state.location.source}: ${state.location.name}`;
  try{ $('#hijriLine').textContent=new Intl.DateTimeFormat('en-u-ca-islamic',{day:'numeric',month:'long',year:'numeric'}).format(new Date()); }catch{ $('#hijriLine').textContent=''; }
  $('#qiblaNeedle').style.transform=`rotate(${q.bearing-90}deg)`;
  $('#qiblaLine').textContent=`${Math.round(q.bearing)}° ${compassPoint(q.bearing)}`;
  $('#qiblaSub').textContent=`${q.km.toLocaleString()} km to Makkah from ${state.location.name}. Align the needle, then face that way.`;
  renderJumuah(); updateTray(next);
  return {times,next};
}
async function updateTray(next){
  if(!isTauri()) return;
  try{ const {invoke}=await import('@tauri-apps/api/core');
    await invoke('update_tray_label',{label:`Next prayer: ${next.name} ${fmt(next.time)}`}); }catch{}
}
function nextFriday(){ const d=new Date(); d.setHours(12,0,0,0);
  let add=(5-d.getDay()+7)%7; if(add===0&&Date.now()>d.getTime()) add=7; d.setDate(d.getDate()+add); return d; }
function renderJumuah(){
  const fri=nextFriday(), dhuhr=prayerTimes(fri).find(p=>p[0]==='Dhuhr')[2];
  const label=state.jumuahTime?state.jumuahTime:fmt(dhuhr);
  $('#jumuahLine').textContent=`Friday ${fri.toLocaleDateString([], {day:'numeric',month:'short'})} · ${label}`;
  $('#jumuahCheck').innerHTML=['Ghusl / clean clothes','Surah Al-Kahf','Arrive early for khutbah','Durood on the Prophet ﷺ']
    .map(x=>`<li><span>${x}</span><input type="checkbox" style="width:auto" /></li>`).join('');
}
function renderHome(){
  const nextRem=[...state.reminders].filter(r=>new Date(r.when)>new Date()).sort((a,b)=>new Date(a.when)-new Date(b.when))[0];
  $('#homeReminder').textContent=nextRem?nextRem.title:'None';
  $('#homeReminderSub').textContent=nextRem?new Date(nextRem.when).toLocaleString():'Add one in Scheduler.';
  $('#topReminder').textContent=nextRem?`⏰ ${nextRem.title}`:'No reminder';
  $('#homeFocus').textContent=`${state.focusMinutes} min`; $('#homeSessions').textContent=state.focusSessions;
  const items=[...state.todos.filter(t=>!t.done).slice(0,4).map(t=>`✅ ${esc(t.text)}`),
    ...state.reminders.slice(0,3).map(r=>`⏰ ${esc(r.title)} — ${new Date(r.when).toLocaleString()}`)];
  $('#todayList').innerHTML=items.length?items.map(x=>`<li><span>${x}</span></li>`).join(''):'<li><span class="muted">Nothing yet — add a task or reminder.</span></li>';
}
function tickClock(){ const now=new Date();
  $('#clock').textContent=now.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  $('#dateLine').textContent=now.toLocaleDateString([], {weekday:'short',day:'numeric',month:'short',year:'numeric'});
  const {times,next}=renderPrayer(); renderHome(); checkAlarms(times,next,now);
}
function checkAlarms(times,next,now){
  // Azan at prayer time + early reminder. Runs while app lives in tray.
  for(const [name,,t] of times){
    const key=`${now.toDateString()}-${name}`;
    if(Math.abs(now-t)<25000 && lastAzanKey!==key){ lastAzanKey=key;
      notify(`${name} prayer time`,`It's time for ${name} in ${state.location.name}.`);
      if(state.azanOn&&!state.azanPaused) playAzan(); }
    const early=new Date(t.getTime()-Number(state.azanEarly||0)*60000), ekey=key+'-early';
    if(Number(state.azanEarly)>0&&Math.abs(now-early)<25000&&lastEarlyKey!==ekey){ lastEarlyKey=ekey;
      notify(`${name} in ${state.azanEarly} minutes`,`${name} is at ${fmt(t)}.`); }
  }
  // Scheduler reminders
  let changed=false;
  for(const r of state.reminders){
    if(!r.fired && new Date(r.when)<=now){ r.fired=true; changed=true; notify('Reminder',r.title);
      if(r.repeat!=='once'){ const d=new Date(r.when);
        d.setDate(d.getDate()+(r.repeat==='weekly'?7:1));
        if(r.repeat==='weekdays'){ while([0,6].includes(d.getDay())) d.setDate(d.getDate()+1); }
        r.when=d.toISOString(); r.fired=false; } }
  }
  if(changed){ save(); renderReminders(); }
  // Jumu'ah Thursday prep (Thu 19:00) — simple once-per-week guard.
  if(state.jumuahThu&&now.getDay()===4&&now.getHours()===19&&now.getMinutes()===0){
    const k='jumuah-thu-'+now.toDateString();
    if(localStorage.getItem(k)!=='1'){ localStorage.setItem(k,'1'); notify("Jumu'ah tomorrow",'Prepare for Friday: clothes, Surah Al-Kahf, early arrival.'); } }
}

// ---------- Location / prayer settings ----------
$('#citySelect').innerHTML=CITIES.map(([n],i)=>`<option value="${i}">${n}</option>`).join('');
function syncLocInputs(){ $('#latInput').value=state.location.lat; $('#lonInput').value=state.location.lon; $('#tzInput').value=state.location.tz;
  const i=CITIES.findIndex(c=>c[0]===state.location.name); if(i>=0) $('#citySelect').value=i;
  $('#methodSelect').value=state.method; $('#asrSelect').value=String(state.asr);
  $('#azanOn').checked=state.azanOn; $('#azanEarly').value=state.azanEarly;
  $('#jumuahTime').value=state.jumuahTime; $('#jumuahEarly').value=state.jumuahEarly; $('#jumuahThu').checked=state.jumuahThu; }
$('#citySelect').onchange=(e)=>{ const [name,lat,lon,tz]=CITIES[Number(e.target.value)];
  state.location={name,lat,lon,tz,source:'Manual city'}; save(); syncLocInputs(); renderPrayer(); };
$('#locSave').onclick=()=>{ state.location={name:state.location.name,lat:Number($('#latInput').value),lon:Number($('#lonInput').value),tz:Number($('#tzInput').value),source:'Manual coordinates'};
  state.method=$('#methodSelect').value; state.asr=Number($('#asrSelect').value); save(); renderPrayer(); banner('Location saved. Prayer times recalculated.'); };
$('#methodSelect').onchange=$('#asrSelect').onchange=()=>{ state.method=$('#methodSelect').value; state.asr=Number($('#asrSelect').value); save(); renderPrayer(); };
$('#gpsBtn').onclick=()=>{
  if(!navigator.geolocation){ banner('GPS is not available in this browser/WebView. Choose a city instead.'); return; }
  banner('Asking Windows/browser for location permission…');
  navigator.geolocation.getCurrentPosition((pos)=>{
    const {latitude:lat,longitude:lon}=pos.coords;
    let best=CITIES[0],bd=1e9; for(const c of CITIES){ const d=(c[1]-lat)**2+(c[2]-lon)**2; if(d<bd){bd=d;best=c;} }
    state.location={name:best[0],lat:+lat.toFixed(5),lon:+lon.toFixed(5),tz:-new Date().getTimezoneOffset()/60,source:'GPS'};
    save(); syncLocInputs(); renderPrayer(); banner(`GPS location set near ${best[0]}. You can change it manually anytime.`);
  },()=>banner('Location permission denied or timed out. Choose your city manually instead.'),
  {timeout:10000,maximumAge:300000});
};
$('#azanTest').onclick=()=>playAzan(true); $('#azanStop').onclick=stopAzan;
$('#azanUpload').onchange=(e)=>{ const f=e.target.files[0]; if(!f) return;
  if(azanObjectUrl) URL.revokeObjectURL(azanObjectUrl);
  azanObjectUrl=URL.createObjectURL(f); banner(`Your Azan file “${f.name}” is ready for this session. Tap Test Azan.`); };
$('#azanOn').onchange=(e)=>{state.azanOn=e.target.checked;save();};
$('#azanEarly').onchange=(e)=>{state.azanEarly=Number(e.target.value);save();};
$('#jumuahTime').onchange=(e)=>{state.jumuahTime=e.target.value;save();renderJumuah();};
$('#jumuahEarly').onchange=(e)=>{state.jumuahEarly=Number(e.target.value);save();};
$('#jumuahThu').onchange=(e)=>{state.jumuahThu=e.target.checked;save();};
$('#compassBtn').onclick=async()=>{
  try{
    if(typeof DeviceOrientationEvent!=='undefined'&&typeof DeviceOrientationEvent.requestPermission==='function')
      await DeviceOrientationEvent.requestPermission();
    window.addEventListener('deviceorientation',(ev)=>{
      const heading=ev.webkitCompassHeading??(ev.alpha!=null?360-ev.alpha:null);
      if(heading==null) return; const q=qibla();
      $('#qiblaNeedle').style.transform=`rotate(${q.bearing-heading-90}deg)`;
      $('#qiblaSub').textContent=`Live heading ${Math.round(heading)}° · Qibla ${Math.round(q.bearing)}° ${compassPoint(q.bearing)} · ${q.km.toLocaleString()} km to Makkah.`;
    },{passive:true});
    banner('Live heading enabled if this device has a compass sensor. On most PCs, use the bearing from North.');
  }catch{ banner('Compass sensor not available here. Use the Qibla bearing from North.'); }
};

// ---------- Focus + breaks ----------
let focusTotal=25*60, focusLeft=focusTotal, focusTimer=null, breakStart=Date.now();
function drawFocus(){ $('#focusTime').textContent=`${String(Math.floor(focusLeft/60)).padStart(2,'0')}:${String(focusLeft%60).padStart(2,'0')}`;
  $('#focusToggle').textContent=focusTimer?'Pause':'Start'; }
function toggleFocus(){
  if(focusTimer){ clearInterval(focusTimer); focusTimer=null; drawFocus(); return; }
  focusTimer=setInterval(()=>{ focusLeft--;
    if(focusLeft<=0){ clearInterval(focusTimer); focusTimer=null;
      state.focusMinutes+=Math.round(focusTotal/60); state.focusSessions++; save();
      focusLeft=focusTotal; notify('Focus complete','Well done. Take a short break.'); modal('Focus complete','Well done. Stand up, stretch, and look far away for 20 seconds.'); }
    drawFocus(); },1000);
  drawFocus();
}
$('#focusToggle').onclick=toggleFocus;
$('#focusReset').onclick=()=>{ clearInterval(focusTimer); focusTimer=null; focusLeft=focusTotal; drawFocus(); };
$('#focusPreset').onchange=(e)=>{ focusTotal=focusLeft=Number(e.target.value)*60; clearInterval(focusTimer); focusTimer=null; drawFocus(); };
function eyeBreak(){ modal('👀 20-20-20 eye break','Look at something about 20 feet (6 metres) away for 20 seconds. Blink slowly.'); notify('Eye break','Look 20 feet away for 20 seconds.'); }
$('#eyeNow').onclick=eyeBreak;
$('#breakReset').onclick=()=>{ breakStart=Date.now(); banner('Break timers reset.'); };
for(const [id,key] of [['eyeOn','eyeOn'],['waterOn','waterOn'],['stretchOn','stretchOn']]){
  $('#'+id).checked=state[key]; $('#'+id).onchange=(e)=>{state[key]=e.target.checked;save();};
}
setInterval(()=>{ const mins=Math.floor((Date.now()-breakStart)/60000);
  $('#breakNext').textContent=`Break guardian running for ${mins} min. Next eye break in ${20-(mins%20)} min.`;
  if(mins>0&&mins%20===0&&state.eyeOn&&!window.__eyeMark){ window.__eyeMark=mins; eyeBreak(); }
  if(mins>0&&mins%45===0&&state.waterOn&&window.__waterMark!==mins){ window.__waterMark=mins; notify('Water reminder','Drink a glass of water.'); }
  if(mins>0&&mins%60===0&&state.stretchOn&&window.__stretchMark!==mins){ window.__stretchMark=mins; notify('Stretch reminder','Stand up and stretch for a minute.'); }
},30000);

// ---------- To-Do / Notes / Snippets ----------
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
function renderLists(){
  $('#todoList').innerHTML=state.todos.map(t=>`<li><span style="${t.done?'text-decoration:line-through':''}">${esc(t.text)}</span>
    <span><button class="btn small" data-todo="${t.id}">${t.done?'Undo':'Done'}</button> <button class="btn small" data-todo-del="${t.id}">✕</button></span></li>`).join('')||'<li><span class="muted">No tasks yet.</span></li>';
  $('#noteList').innerHTML=state.notes.map(n=>`<li><span><strong>${esc(n.title||'Note')}</strong><br>${esc(n.body)}</span><button class="btn small" data-note-del="${n.id}">✕</button></li>`).join('')||'<li><span class="muted">No notes yet.</span></li>';
  $('#snipList').innerHTML=state.snippets.map(n=>`<li><span><strong>${esc(n.title||'Snippet')}</strong><br>${esc(n.body)}</span>
    <span><button class="btn small" data-snip-copy="${n.id}">Copy</button> <button class="btn small" data-snip-del="${n.id}">✕</button></span></li>`).join('')||'<li><span class="muted">No snippets yet.</span></li>';
  renderHome();
}
$('#todoForm').onsubmit=(e)=>{e.preventDefault();state.todos.unshift({id:uid(),text:$('#todoInput').value.trim(),done:false});$('#todoInput').value='';save();renderLists();};
$('#noteForm').onsubmit=(e)=>{e.preventDefault();state.notes.unshift({id:uid(),title:$('#noteTitle').value,body:$('#noteBody').value});e.target.reset();save();renderLists();};
$('#snipForm').onsubmit=(e)=>{e.preventDefault();state.snippets.unshift({id:uid(),title:$('#snipTitle').value,body:$('#snipBody').value});e.target.reset();save();renderLists();};
document.addEventListener('click',async(e)=>{
  const t=e.target;
  if(t.dataset.todo){ const x=state.todos.find(v=>v.id===t.dataset.todo); if(x)x.done=!x.done; }
  else if(t.dataset.todoDel) state.todos=state.todos.filter(v=>v.id!==t.dataset.todoDel);
  else if(t.dataset.noteDel) state.notes=state.notes.filter(v=>v.id!==t.dataset.noteDel);
  else if(t.dataset.snipDel) state.snippets=state.snippets.filter(v=>v.id!==t.dataset.snipDel);
  else if(t.dataset.snipCopy){ const x=state.snippets.find(v=>v.id===t.dataset.snipCopy);
    if(x){ await navigator.clipboard.writeText(x.body).catch(()=>{}); banner('Snippet copied.'); } return; }
  else return;
  save(); renderLists();
});

// ---------- Password tools ----------
$('#pwGen').onclick=()=>{ const len=Math.max(8,Math.min(64,Number($('#pwLen').value)||16));
  let chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  if($('#pwSymbols').checked) chars+='!@#$%^&*()-_=+[]{};:,.?';
  const buf=new Uint32Array(len); crypto.getRandomValues(buf);
  $('#pwOut').textContent=[...buf].map(n=>chars[n%chars.length]).join(''); };
$('#pwCopy').onclick=async()=>{ if($('#pwOut').textContent){ await navigator.clipboard.writeText($('#pwOut').textContent).catch(()=>{}); banner('Password copied.'); } };
$('#pwCheck').oninput=(e)=>{ const v=e.target.value; let s=0;
  if(v.length>=8)s++; if(v.length>=12)s++; if(v.length>=16)s++;
  if(/[a-z]/.test(v)&&/[A-Z]/.test(v))s++; if(/\d/.test(v))s++; if(/[^A-Za-z0-9]/.test(v))s++;
  $('#pwMeter').style.width=`${Math.min(100,s*17)}%`;
  $('#pwStrength').textContent=v?['Very weak','Weak','Fair','Good','Strong','Excellent','Excellent'][Math.min(6,s)]:'—'; };

// ---------- Scheduler ----------
function renderReminders(){
  const sorted=[...state.reminders].sort((a,b)=>new Date(a.when)-new Date(b.when));
  $('#remList').innerHTML=sorted.map(r=>`<li><span><strong>${esc(r.title)}</strong><br><small>${new Date(r.when).toLocaleString()} · ${esc(r.repeat)}</small></span>
    <span><button class="btn small" data-rem-snooze="${r.id}">Snooze 10m</button> <button class="btn small" data-rem-del="${r.id}">✕</button></span></li>`).join('')
    ||'<li><span class="muted">No reminders yet.</span></li>';
  renderHome();
}
$('#remForm').onsubmit=(e)=>{e.preventDefault();
  state.reminders.push({id:uid(),title:$('#remTitle').value.trim(),when:new Date($('#remWhen').value).toISOString(),repeat:$('#remRepeat').value,fired:false});
  e.target.reset(); save(); renderReminders(); banner('Reminder added. It will notify while DeskMate runs in the tray.');};
document.addEventListener('click',(e)=>{
  if(e.target.dataset.remDel){ state.reminders=state.reminders.filter(r=>r.id!==e.target.dataset.remDel); save(); renderReminders(); }
  if(e.target.dataset.remSnooze){ const r=state.reminders.find(v=>v.id===e.target.dataset.remSnooze);
    if(r){ r.when=new Date(Date.now()+10*60000).toISOString(); r.fired=false; save(); renderReminders(); } }
});

// ---------- File toolbox (all client-side) ----------
function download(blob,name){ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000); }
$('#imgConvert').onclick=()=>{
  const f=$('#imgInput').files[0]; if(!f){ banner('Choose an image first.'); return; }
  const img=new Image(); img.onload=()=>{
    const scale=Math.min(1,Number($('#imgWidth').value||1280)/img.width);
    const c=document.createElement('canvas'); c.width=Math.round(img.width*scale); c.height=Math.round(img.height*scale);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    c.toBlob((b)=>{ download(b,'deskmate-'+f.name.replace(/\.[^.]+$/,'')+($('#imgFormat').value.includes('png')?'.png':$('#imgFormat').value.includes('webp')?'.webp':'.jpg'));
      $('#imgInfo').textContent=`${img.width}×${img.height} → ${c.width}×${c.height}, ${(b.size/1024).toFixed(1)} KB`; },$('#imgFormat').value,.88);
  }; img.src=URL.createObjectURL(f);
};
function simplePdf(text){
  const lines=String(text||'DeskMate').replace(/[^\x20-\x7E\n]/g,'').split('\n').slice(0,45);
  const stream='BT /F1 12 Tf 50 800 Td '+lines.map(l=>`(${l.replace(/[()\\]/g,'\\$&')}) Tj 0 -16 Td`).join(' ')+' ET';
  const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf='%PDF-1.4\n', offsets=[];
  objs.forEach((o,i)=>{ offsets.push(pdf.length); pdf+=`${i+1} 0 obj\n${o}\nendobj\n`; });
  const xref=pdf.length; pdf+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`;
  offsets.forEach(o=>pdf+=`${String(o).padStart(10,'0')} 00000 n \n`);
  pdf+=`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf],{type:'application/pdf'});
}
$('#pdfMake').onclick=()=>download(simplePdf($('#pdfText').value),'deskmate.pdf');
$('#pdfInput').onchange=async(e)=>{ const f=e.target.files[0]; if(!f)return;
  const buf=await f.arrayBuffer(), head=new TextDecoder().decode(buf.slice(0,8));
  const pages=(new TextDecoder('latin1').decode(buf).match(/\/Type\s*\/Page[^s]/g)||[]).length;
  $('#pdfInfo').textContent=head.startsWith('%PDF')?`${f.name}: valid PDF header, about ${pages||'?'} page(s), ${(f.size/1024).toFixed(1)} KB.`:'That file does not look like a PDF.'; };
function drawUnit(){ const v=Number($('#unitVal').value||0), k=$('#unitKind').value;
  const out={'km-mi':v*0.621371,'mi-km':v*1.60934,'kg-lb':v*2.20462,'c-f':v*9/5+32,'mb-gb':v/1024}[k];
  $('#unitOut').textContent=Number.isFinite(out)?out.toFixed(3).replace(/\.?0+$/,''):'—'; }
$('#unitVal').oninput=$('#unitKind').onchange=drawUnit;
$('#tidyBtn').onclick=()=>{ $('#tidyText').value=$('#tidyText').value.replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim(); };

// ---------- Cloud Sync Center (Phase 1 UI/state, Phase 2 watcher) ----------
let syncSelection=[];
function drawSyncSelection(){ $('#syncSelection').textContent=syncSelection.length
  ? `${syncSelection.length} item(s) selected: ${syncSelection.slice(0,6).map(x=>x.name).join(', ')}${syncSelection.length>6?'…':''}`
  : 'No folder/files selected yet.'; }
async function tauriPick(directory){
  const {open}=await import('@tauri-apps/plugin-dialog');
  const picked=await open({directory,multiple:!directory,title:directory?'Choose a folder to sync':'Choose files to sync'});
  if(!picked) return [];
  return (Array.isArray(picked)?picked:[picked]).map(p=>({name:String(p).split(/[\\/]/).pop(),path:String(p),kind:directory?'folder':'file'}));
}
$('#pickFolder').onclick=async()=>{
  if(isTauri()){ try{ syncSelection.push(...await tauriPick(true)); drawSyncSelection(); return; }catch(err){ console.warn(err); } }
  $('#syncFolderInput').click();
};
$('#pickFiles').onclick=async()=>{
  if(isTauri()){ try{ syncSelection.push(...await tauriPick(false)); drawSyncSelection(); return; }catch(err){ console.warn(err); } }
  $('#syncFileInput').click();
};
$('#syncFileInput').onchange=(e)=>{ syncSelection.push(...[...e.target.files].map(f=>({name:f.name,path:f.name,kind:'file',size:f.size}))); drawSyncSelection(); };
$('#syncFolderInput').onchange=(e)=>{ const files=[...e.target.files];
  const root=files[0]?.webkitRelativePath?.split('/')[0]||'Folder';
  syncSelection.push({name:root,path:root,kind:'folder',size:files.reduce((a,f)=>a+f.size,0),count:files.length}); drawSyncSelection(); };
function renderSync(){
  $('#syncJobs').innerHTML=state.syncJobs.map(j=>`<div class="sync-job">
    <strong>${esc(j.provider)} → ${esc(j.dest)}</strong> <small>${j.auto?'Auto-sync on':'Manual'} · Conflict: ${esc(j.conflict)}</small>
    <ul class="list">${j.items.map(i=>`<li><span>${i.kind==='folder'?'📁':'📄'} ${esc(i.name)}${i.count?` (${i.count} files)`:''}</span><small>${esc(j.status)}</small></li>`).join('')}</ul>
    <div class="row"><button class="btn small" data-sync-now="${j.id}">Sync now</button>
    <button class="btn small" data-sync-pause="${j.id}">${j.paused?'Resume':'Pause'}</button>
    <button class="btn small" data-sync-del="${j.id}">Remove job</button></div></div>`).join('')
    ||'<p class="muted">No sync jobs yet. Add a folder or files above.</p>';
}
$('#syncForm').onsubmit=(e)=>{e.preventDefault();
  if(!syncSelection.length){ banner('Select a folder or files first.'); return; }
  state.syncJobs.unshift({id:uid(),provider:$('#syncProvider').value,dest:$('#syncDest').value||'DeskMate',
    auto:$('#syncAuto').checked,conflict:$('#syncConflict').value,items:syncSelection,paused:false,
    status:'Queued — Phase 2 upload'});
  syncSelection=[]; drawSyncSelection(); save(); renderSync();
  banner('Sync job created. Phase 1 queues it honestly; silent upload watcher lands in Phase 2.');};
document.addEventListener('click',(e)=>{
  const j=state.syncJobs.find(v=>v.id===(e.target.dataset.syncNow||e.target.dataset.syncPause||e.target.dataset.syncDel));
  if(!j) return;
  if(e.target.dataset.syncDel) state.syncJobs=state.syncJobs.filter(v=>v.id!==j.id);
  if(e.target.dataset.syncPause){ j.paused=!j.paused; j.status=j.paused?'Paused':'Queued — Phase 2 upload'; }
  if(e.target.dataset.syncNow) j.status=j.provider==='OneDrive'
    ? 'Queued — OneDrive sign-in arrives in Phase 2'
    : 'Queued — connect Google Drive OAuth in Phase 2 Windows build';
  save(); renderSync();
});

// ---------- Settings / Windows behaviour ----------
async function applyWindowsSettings(){
  $('#closeTray').checked=state.closeTray; $('#autostart').checked=state.autostart; $('#notifyOn').checked=state.notifyOn;
  if(!isTauri()){ $('#settingsMsg').textContent='Web preview: tray/autostart/notifications activate in the Windows Tauri build.'; return; }
  try{ const {invoke}=await import('@tauri-apps/api/core');
    await invoke('set_close_to_tray',{enabled:state.closeTray}); }catch{}
}
$('#closeTray').onchange=async(e)=>{ state.closeTray=e.target.checked; save(); applyWindowsSettings(); };
$('#notifyOn').onchange=(e)=>{ state.notifyOn=e.target.checked; save(); };
$('#autostart').onchange=async(e)=>{
  state.autostart=e.target.checked; save();
  if(!isTauri()){ banner('Start with Windows activates in the Tauri build.'); return; }
  try{ const a=await import('@tauri-apps/plugin-autostart');
    if(state.autostart) await a.enable(); else await a.disable();
    banner(state.autostart?'DeskMate will start with Windows.':'Start with Windows turned off.');
  }catch(err){ banner('Could not change autostart: '+err); }
};
$('#notifyTest').onclick=()=>notify('DeskMate','Windows notifications are working.');
$('#openDataNote').onclick=()=>modal('Your data','Phase 1 settings, tasks, notes, snippets, reminders and sync jobs are stored locally in the app WebView storage on this PC. Cloud files only leave the PC for folders/files you explicitly select for sync. See PRIVACY.md.');

// Tray events from Rust (focus toggle / pause Azan).
async function listenTray(){
  if(!isTauri()) return;
  try{ const {listen}=await import('@tauri-apps/api/event');
    await listen('tray-focus-toggle',()=>{ go('focus'); toggleFocus(); });
    await listen('tray-pause-azan',()=>{ state.azanPaused=!state.azanPaused; save();
      banner(state.azanPaused?'Azan paused from tray.':'Azan resumed.'); });
  }catch(err){ console.warn('Tray listen failed',err); }
}

// ---------- Init ----------
applyTheme(); syncLocInputs(); renderLists(); renderReminders(); renderSync(); drawFocus(); drawUnit(); applyWindowsSettings(); listenTray();
tickClock(); setInterval(tickClock,1000);
