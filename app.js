/* ============================================================
   MÉTODO FRANKLIN · app de productividad personal
   Todo el estado vive en localStorage bajo la clave "franklin_state".
   ============================================================ */
'use strict';

const STORE_KEY = 'franklin_state';
const DAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];      // Lunes → Domingo
const DAY_FULL = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
const MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

const BLOCK_COLORS = {
  gold:  '#9C6B1E',   // rutina matutina
  navy:  '#1F3A5F',   // trabajo profundo
  ocre:  '#7D6A3F',   // trabajo superficial
  slate: '#5B6B7D',   // rutina nocturna
  dark:  '#3A3F4A',   // descanso
};

const DEFAULT_BLOCKS = [
  { id:'b1', title:'Rutina matutina', tag:'Inicio',  start:'04:00', end:'08:00', color:'#9C6B1E', deep:false, group:'morning',
    desc:'Meditación, planificación, aprendizaje, ejercicio y desayuno.' },
  { id:'b2', title:'Trabajo profundo I', tag:'Enfoque', start:'08:00', end:'12:00', color:'#1F3A5F', deep:true, group:'deep',
    desc:'Concentración total en la tarea más importante del día.' },
  { id:'b3', title:'Almuerzo y trabajo superficial', tag:'Ligero', start:'12:00', end:'14:00', color:'#7D6A3F', deep:false, group:'light',
    desc:'Correo, banca, mensajes y descanso para comer.' },
  { id:'b4', title:'Trabajo profundo II', tag:'Enfoque', start:'14:00', end:'18:00', color:'#1F3A5F', deep:true, group:'deep',
    desc:'Segundo bloque de enfoque. Termina ordenando el espacio de trabajo.' },
  { id:'b5', title:'Rutina nocturna', tag:'Cierre', start:'18:00', end:'22:00', color:'#5B6B7D', deep:false, group:'night',
    desc:'Cena, lectura, conversación. Sin pantallas.' },
  { id:'b6', title:'Descanso', tag:'Sueño', start:'22:00', end:'04:00', color:'#3A3F4A', deep:false, group:'sleep',
    desc:'Seis horas de sueño reparador.' },
];
// para migrar bloques ya guardados sin "group"
const GROUP_BY_ID = { b1:'morning', b2:'deep', b3:'light', b4:'deep', b5:'night', b6:'sleep' };

// roles con su plantilla de preparación (off = días respecto al evento)
const DEFAULT_ROLES = [
  { id:'predicar', name:'Predicación', color:'#1F3A5F', prep:[
    { off:-5, time:'20:00', title:'Escoger el pasaje' },
    { off:-4, time:'20:00', title:'Estudiar y meditar el texto' },
    { off:-2, time:'20:00', title:'Preparar el bosquejo' },
    { off:-1, time:'20:00', title:'Practicar la predicación' } ]},
  { id:'leccion', name:'Lección bíblica', color:'#4E6B54', prep:[
    { off:-4, time:'20:00', title:'Estudiar la lección' },
    { off:-2, time:'20:00', title:'Preparar la enseñanza' },
    { off:-1, time:'20:00', title:'Repasar la lección' } ]},
  { id:'dir-matutina', name:'Dirección matutina', color:'#9C6B1E', prep:[
    { off:-2, time:'20:00', title:'Preparar el orden del culto matutino' },
    { off:-1, time:'20:00', title:'Escoger himnos y lecturas de apertura' } ]},
  { id:'dir-vespertina', name:'Dirección vespertina', color:'#7D6A3F', prep:[
    { off:-2, time:'20:00', title:'Preparar el orden del culto vespertino' },
    { off:-1, time:'20:00', title:'Escoger himnos y lecturas' } ]},
  { id:'direccion', name:'Dirección de culto', color:'#5B6B7D', prep:[
    { off:-2, time:'20:00', title:'Preparar el orden del culto' },
    { off:-1, time:'20:00', title:'Escoger himnos y lecturas' } ]},
  { id:'alabanza', name:'Dirigir alabanza', color:'#C08A2E', prep:[
    { off:-5, time:'20:00', title:'Elegir las canciones' },
    { off:-4, time:'20:00', title:'Enviar el repertorio al equipo' },
    { off:-2, time:'19:00', title:'Ensayo con el equipo' } ]},
  { id:'ninos', name:'Clase de niños', color:'#5B6B7D', prep:[
    { off:-4, time:'20:00', title:'Elegir la lección' },
    { off:-2, time:'20:00', title:'Preparar materiales / manualidad' } ]},
  { id:'consejo', name:'Reunión con consejo', color:'#3A3F4A', prep:[
    { off:-2, time:'20:00', title:'Revisar puntos acordados' },
    { off:-1, time:'20:00', title:'Preparar temas a tratar' } ]},
];

const VIRTUES = [
  ['Templanza',    'No comer hasta la saciedad ni beber hasta embriagarse.'],
  ['Silencio',     'Hablar solo de aquello que beneficie a otros o a uno mismo; evitar la conversación trivial.'],
  ['Orden',        'Que cada cosa tenga su lugar y cada tarea su momento asignado.'],
  ['Resolución',   'Decidir con firmeza hacer lo que se debe y cumplir sin falta lo propuesto.'],
  ['Frugalidad',   'Gastar solo para hacer el bien a otros o a uno mismo; no desperdiciar nada.'],
  ['Industria',    'No perder el tiempo; estar siempre ocupado en algo útil y cortar lo innecesario.'],
  ['Sinceridad',   'No usar engaños dañinos; pensar con inocencia y justicia, y hablar en consecuencia.'],
  ['Justicia',     'No lastimar a nadie ni dejar de otorgar los beneficios que son deber propio.'],
  ['Moderación',   'Evitar los extremos y no resentirse por las ofensas más de lo debido.'],
  ['Limpieza',     'No tolerar la más mínima suciedad en el cuerpo, la ropa o la vivienda.'],
  ['Tranquilidad', 'No perturbarse por cosas triviales ni por accidentes comunes e inevitables.'],
  ['Castidad',     'Usar la sexualidad con mesura, cuidando la salud, la paz y la reputación propia y ajena.'],
  ['Humildad',     'Imitar a Jesús y a Sócrates. Franklin la añadió al final, tras notar que solía pecar de orgulloso.'],
];

/* ---------------- Audio en IndexedDB ---------------- */
let _db = null;
function idb(){
  return new Promise((res, rej)=>{
    if(_db) return res(_db);
    const r = indexedDB.open('franklin_audio', 1);
    r.onupgradeneeded = ()=>{ if(!r.result.objectStoreNames.contains('audio')) r.result.createObjectStore('audio'); };
    r.onsuccess = ()=>{ _db = r.result; res(_db); };
    r.onerror = ()=> rej(r.error);
  });
}
async function idbPut(key, blob){
  const db = await idb();
  return new Promise((res, rej)=>{ const tx=db.transaction('audio','readwrite'); tx.objectStore('audio').put(blob,key); tx.oncomplete=res; tx.onerror=()=>rej(tx.error); });
}
async function idbGet(key){
  const db = await idb();
  return new Promise((res, rej)=>{ const tx=db.transaction('audio','readonly'); const rq=tx.objectStore('audio').get(key); rq.onsuccess=()=>res(rq.result); rq.onerror=()=>rej(rq.error); });
}
async function idbDel(key){
  const db = await idb();
  return new Promise((res, rej)=>{ const tx=db.transaction('audio','readwrite'); tx.objectStore('audio').delete(key); tx.oncomplete=res; tx.onerror=()=>rej(tx.error); });
}

/* ---------------- Utilidades de fecha ---------------- */
function pad(n){ return String(n).padStart(2,'0'); }
function isoDate(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
function todayKey(){ return isoDate(new Date()); }
// Índice de día con Lunes = 0
function dowMon(d){ return (d.getDay()+6)%7; }
// Lunes de la semana que contiene d (clave ISO del lunes)
function weekStart(d){
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - dowMon(x));
  return x;
}
function weekKey(d){ return isoDate(weekStart(d)); }
function addDays(d, n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }
function minutes(hhmm){ const [h,m]=hhmm.split(':').map(Number); return h*60+m; }
function fmtDur(mins){ const h=Math.floor(mins/60), m=mins%60; return m? `${h}h ${m}m` : `${h}h`; }
function prettyDate(d){ return `${DAY_FULL[dowMon(d)]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`; }
function blockDuration(b){ let s=minutes(b.start), e=minutes(b.end); if(e<=s) e+=1440; return e-s; }

/* ---------------- Estado ---------------- */
let state = load();

function defaultState(){
  return {
    version: 1,
    theme: 'light',
    notifications: false,
    blocks: JSON.parse(JSON.stringify(DEFAULT_BLOCKS)),
    done: {},          // { 'YYYY-MM-DD': { blockId: true } }
    journal: {},       // { 'YYYY-MM-DD': { morning:'', night:'' } }
    log: {},           // { 'YYYY-MM-DD': [ {id, ts, text, audio, mime, dur} ] }
    virtues: {
      focusIndex: 0,
      focusWeek: weekKey(new Date()),
      autoRotate: true,
      cycles: 0,
      faults: {},      // { weekKey: { virtueIndex: { dayIndex: count } } }
    },
    breath: {          // respiración estilo Wim Hof
      rounds: 3, breaths: 30, pace: 'normal', sound: true, vibrate: true,
      sessions: [],    // [ {ts, rounds:[{retention, recovery}]} ]
    },
    tasks: {           // tareas / recordatorios estilo Reminders
      lists: [ { id:'l-inbox', name:'Recordatorios', color:'#1F3A5F' }, { id:'l-church', name:'Iglesia', color:'#5B6B7D' } ],
      items: [],       // [ {id,listId,title,notes,due,flagged,done,doneAt,repeat,createdAt,notified,eventId} ]
      filter: 'hoy',   // 'hoy'|'prog'|'todas'|'flag'|listId
      showDone: false,
      view: 'lista',   // 'lista' | 'cal'
    },
    events: [],        // eventos del calendario {id,date,time,title,role,notes,source,createdAt}
    roles: JSON.parse(JSON.stringify(DEFAULT_ROLES)),
    cal: { month: null, selected: null },
    blockTasks: {      // tareas dentro de cada bloque de Mi Día
      items: [],       // + campos de tiempo: duration(min objetivo), spent(seg acumulados)
    },
    blockTimer: null,  // { taskId, startedAt } del cronómetro en marcha
  };
}
function load(){
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if(!raw) return defaultState();
    const s = JSON.parse(raw);
    const d = defaultState();
    const merged = Object.assign(d, s, {
      virtues: Object.assign(d.virtues, s.virtues||{}),
      breath: Object.assign(d.breath, s.breath||{}),
      tasks: Object.assign(d.tasks, s.tasks||{}),
    });
    if(!merged.log) merged.log = {};
    if(!merged.tasks.lists || !merged.tasks.lists.length) merged.tasks.lists = [{ id:'l-inbox', name:'Recordatorios', color:'#1F3A5F' }];
    if(!Array.isArray(merged.tasks.items)) merged.tasks.items = [];
    if(!merged.blockTasks || !Array.isArray(merged.blockTasks.items)) merged.blockTasks = { items: [] };
    // asigna grupo a bloques guardados sin él
    (merged.blocks||[]).forEach(b=>{ if(!b.group) b.group = GROUP_BY_ID[b.id] || b.id; });
    // calendario y eventos
    if(!Array.isArray(merged.events)) merged.events = [];
    if(!Array.isArray(merged.roles) || !merged.roles.length) merged.roles = JSON.parse(JSON.stringify(DEFAULT_ROLES));
    else DEFAULT_ROLES.forEach(dr=>{ if(!merged.roles.some(r=>r.id===dr.id)) merged.roles.push(JSON.parse(JSON.stringify(dr))); });
    if(!merged.cal) merged.cal = { month: null, selected: null };
    if(!merged.tasks.view) merged.tasks.view = 'lista';
    if(!merged.tasks.lists.some(l=>l.id==='l-church')) merged.tasks.lists.push({ id:'l-church', name:'Iglesia', color:'#5B6B7D' });
    // migración: convierte el antiguo campo único "free" en una entrada del registro
    if(merged.journal){
      for(const k of Object.keys(merged.journal)){
        const j = merged.journal[k];
        if(j && j.free){
          (merged.log[k] || (merged.log[k]=[])).push({
            id: 'mig-'+k, ts: new Date(k+'T12:00:00').getTime(),
            text: j.free, audio: false, mime: '', dur: 0
          });
          delete j.free;
        }
      }
    }
    return merged;
  } catch(e){ return defaultState(); }
}
function save(){ localStorage.setItem(STORE_KEY, JSON.stringify(state)); }

/* ---------------- Estado derivado por día ---------------- */
function doneMap(dateKey){ return state.done[dateKey] || (state.done[dateKey]={}); }
function blockDoneCount(dateKey){
  const m = state.done[dateKey]||{};
  return state.blocks.filter(b=>m[b.id]).length;
}
// Bloque activo según la hora actual
function activeBlock(now){
  const cur = now.getHours()*60 + now.getMinutes();
  for(const b of state.blocks){
    let s=minutes(b.start), e=minutes(b.end);
    if(e<=s){ // cruza medianoche
      if(cur>=s || cur<e) return b;
    } else if(cur>=s && cur<e){ return b; }
  }
  return null;
}
function blockProgress(b, now){
  const cur = now.getHours()*60 + now.getMinutes() + now.getSeconds()/60;
  let s=minutes(b.start), e=minutes(b.end), c=cur;
  if(e<=s){ e+=1440; if(c<s) c+=1440; }
  return Math.max(0, Math.min(1, (c-s)/(e-s)));
}

/* ============================================================
   RENDER · MI DÍA
   ============================================================ */
function renderDia(){
  const now = new Date();
  const tk = todayKey();
  const active = activeBlock(now);
  const tl = document.getElementById('timeline');
  tl.innerHTML = '';

  state.blocks.forEach(b=>{
    const done = !!doneMap(tk)[b.id];
    const isNow = active && active.id===b.id;
    const dur = blockDuration(b);
    const bts = blockTaskStats(b);
    const timing = !!(state.blockTimer && (()=>{ const it=state.blockTasks.items.find(x=>x.id===state.blockTimer.taskId); return it && it.group===blockGroup(b); })());

    const row = document.createElement('div');
    row.className = 'block';
    row.innerHTML = `
      <div class="time-col">
        <div class="start">${b.start}</div>
        <div class="end">${b.end}</div>
        <div class="dur">${fmtDur(dur)}</div>
      </div>
      <div class="block-card ${isNow?'now':''} ${done?'done':''}" style="--block-color:${b.color}">
        <div class="block-head">
          <div class="block-title">${b.title}</div>
          <span class="tag">${b.tag}</span>
        </div>
        <div class="block-desc">${b.desc||''}</div>
        ${isNow ? `
          <div class="now-badge"><span class="pulse"></span>Ahora · queda ${fmtDur(Math.round(dur*(1-blockProgress(b,now))))}</div>
          <div class="progress"><span style="width:${(blockProgress(b,now)*100).toFixed(1)}%"></span></div>
        `:''}
        <div class="block-actions">
          <button class="check ${done?'on':''}" data-check="${b.id}">
            <span class="box">${done?'✓':''}</span>${done?'Cumplido':'Marcar cumplido'}
          </button>
          <button class="mini-btn tasks-btn ${bts.total&&bts.done>=bts.total?'complete':''} ${timing?'timing':''}" data-tasks="${b.id}">${timing?'⏱ ':'📋 '}${bts.total ? bts.done+'/'+bts.total+' tareas' : 'Tareas'}</button>
          <button class="mini-btn" data-edit="${b.id}">✎ Editar</button>
        </div>
      </div>`;
    tl.appendChild(row);
  });

  // resumen / anillo
  const doneN = blockDoneCount(tk);
  const total = state.blocks.length;
  const pct = Math.round(doneN/total*100);
  const arc = document.getElementById('ringArc');
  const circ = 201;
  arc.style.strokeDashoffset = String(circ - circ*pct/100);
  arc.style.stroke = pct===100 ? 'var(--gold)' : 'var(--primary)';
  document.getElementById('ringVal').textContent = pct+'%';
  document.getElementById('summaryTitle').textContent = pct===100 ? '¡Jornada completa!' : 'Tu jornada';
  document.getElementById('summaryText').textContent = `${doneN} de ${total} bloques cumplidos`;

  document.getElementById('topDate').textContent = prettyDate(now);

  // botones
  tl.querySelectorAll('[data-check]').forEach(el=>{
    el.onclick = ()=>{
      const id = el.getAttribute('data-check');
      const m = doneMap(tk);
      if(m[id]) delete m[id]; else m[id]=true;
      save(); renderDia();
    };
  });
  tl.querySelectorAll('[data-edit]').forEach(el=>{
    el.onclick = ()=> openBlockEditor(el.getAttribute('data-edit'));
  });
  tl.querySelectorAll('[data-tasks]').forEach(el=>{
    el.onclick = ()=> openBlockTasks(el.getAttribute('data-tasks'));
  });

  renderBreathToday();
}

/* ============================================================
   RENDER · DIARIO
   ============================================================ */
function renderDiario(){
  const tk = todayKey();
  const now = new Date();
  document.getElementById('diarioDateLabel').textContent = prettyDate(now);
  const entry = state.journal[tk] || {};
  document.getElementById('jMorning').value = entry.morning || '';
  document.getElementById('jNight').value = entry.night || '';
  updateFreeCount();

  renderTodayLog();

  // historial de días anteriores (preguntas + entradas del registro)
  const hist = document.getElementById('journalHistory');
  const dayHasContent = k => {
    const j = state.journal[k]||{}; const l = state.log[k]||[];
    return j.morning || j.night || l.length;
  };
  const keys = [...new Set([...Object.keys(state.journal), ...Object.keys(state.log)])]
    .filter(k => k !== tk && dayHasContent(k)).sort().reverse();

  if(!keys.length){
    hist.innerHTML = `<div class="empty">Aún no hay registros de días anteriores. Tus entradas quedarán aquí, ordenadas por fecha.</div>`;
    return;
  }
  hist.innerHTML = keys.map(k=>{
    const e = state.journal[k]||{};
    const [y,mo,da] = k.split('-').map(Number);
    const d = new Date(y,mo-1,da);
    const entries = (state.log[k]||[]).slice().sort((a,b)=>b.ts-a.ts);
    return `<div class="entry">
      <div class="date">${prettyDate(d)}</div>
      ${e.morning?`<div class="qa m"><span class="lbl">☀️ Haré</span><p>${escapeHtml(e.morning)}</p></div>`:''}
      ${e.night?`<div class="qa n"><span class="lbl">🌙 He hecho</span><p>${escapeHtml(e.night)}</p></div>`:''}
      ${entries.length?`<div style="margin-top:8px">${entries.map(logEntryHtml).join('')}</div>`:''}
    </div>`;
  }).join('');
  wireLogEntries(hist);
}
function escapeHtml(s){ return s.replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

/* ---- Registro del día (múltiples entradas con hora) ---- */
function renderTodayLog(){
  const tk = todayKey();
  const list = (state.log[tk]||[]).slice().sort((a,b)=>b.ts-a.ts);
  const el = document.getElementById('todayLog');
  if(!list.length){ el.innerHTML = ''; return; }
  el.innerHTML = `<div class="log-day-title">Hoy · ${list.length} entrada${list.length===1?'':'s'}</div>`
    + list.map(logEntryHtml).join('');
  wireLogEntries(el);
}
function logEntryHtml(e){
  const d = new Date(e.ts);
  const t = d.getHours()+':'+pad(d.getMinutes());
  return `<div class="log-entry" data-id="${e.id}">
    <div class="log-time">${t}</div>
    <div class="log-body">
      ${e.text?`<p>${escapeHtml(e.text)}</p>`:''}
      ${e.audio?`<audio controls preload="none" data-audio="${e.id}"></audio>`:(e.text?'':'<p style="color:var(--ink-soft);font-style:italic">(entrada vacía)</p>')}
    </div>
    <div class="log-tools">
      <button class="log-tool" data-share="${e.id}" title="Compartir o descargar">⤴</button>
      <button class="log-tool" data-del="${e.id}" title="Eliminar entrada">🗑</button>
    </div>
  </div>`;
}
function wireLogEntries(scope){
  scope.querySelectorAll('[data-del]').forEach(b=>{
    b.onclick = ()=> deleteLogEntry(b.getAttribute('data-del'));
  });
  scope.querySelectorAll('[data-share]').forEach(b=>{
    b.onclick = ()=> shareEntry(b.getAttribute('data-share'));
  });
  scope.querySelectorAll('audio[data-audio]').forEach(a=>{
    const id = a.getAttribute('data-audio');
    idbGet(id).then(blob=>{ if(blob) a.src = URL.createObjectURL(blob); }).catch(()=>{});
  });
}
function findLogEntry(id){
  for(const k of Object.keys(state.log)){
    const e = state.log[k].find(x=>x.id===id);
    if(e) return e;
  }
  return null;
}
// Compartir una entrada suelta (audio y/o texto). Usa la API nativa Share
// en móvil; si no, descarga el audio o copia el texto como alternativa.
async function shareEntry(id){
  const e = findLogEntry(id);
  if(!e) return;
  const d = new Date(e.ts);
  const stamp = `${d.getDate()}/${d.getMonth()+1}/${d.getFullYear()} ${d.getHours()}:${pad(d.getMinutes())}`;
  const text = e.text ? `[${stamp}] ${e.text}` : `Nota de diario · ${stamp}`;

  let blob = null, filename = null, file = null;
  if(e.audio){
    blob = await idbGet(id);
    if(blob){
      filename = `diario-${isoDate(d)}-${d.getHours()}${pad(d.getMinutes())}.${extFromMime(e.mime)}`;
      file = new File([blob], filename, { type: e.mime || blob.type || 'audio/webm' });
    }
  }

  // 1) API nativa Share (móvil): audio como archivo, o texto
  if(navigator.share){
    try {
      if(file && navigator.canShare && navigator.canShare({ files:[file] })){
        await navigator.share({ files:[file], text }); return;
      }
      if(!e.audio && e.text){ await navigator.share({ text }); return; }
    } catch(err){ if(err && err.name==='AbortError') return; }
  }

  // 2) Alternativas sin Share
  if(file && blob){ downloadBlob(blob, filename); toast('Audio descargado'); return; }
  if(e.text){
    try { await navigator.clipboard.writeText(text); toast('Texto copiado al portapapeles'); }
    catch(err){ downloadBlob(new Blob([text],{type:'text/plain'}), `diario-${isoDate(d)}.txt`); toast('Entrada descargada'); }
    return;
  }
  toast('Nada que compartir en esta entrada');
}
async function deleteLogEntry(id){
  if(!confirm('¿Eliminar esta entrada del diario? No se puede deshacer.')) return;
  for(const k of Object.keys(state.log)){
    const arr = state.log[k];
    const i = arr.findIndex(x=>x.id===id);
    if(i>=0){
      const [removed] = arr.splice(i,1);
      if(removed.audio){ try{ await idbDel(id); }catch(e){} }
      if(!arr.length) delete state.log[k];
      break;
    }
  }
  save(); renderDiario(); toast('Entrada eliminada');
}

function saveJournal(kind){
  const tk = todayKey();
  const e = state.journal[tk] || (state.journal[tk]={morning:'',night:''});
  if(kind==='morning'){ e.morning = document.getElementById('jMorning').value.trim(); flashSaved('mSaved'); }
  else { e.night = document.getElementById('jNight').value.trim(); flashSaved('nSaved'); }
  save(); renderDiario();
}
function updateFreeCount(){
  const ta = document.getElementById('jFree');
  const txt = ta.value.trim();
  const words = txt ? txt.split(/\s+/).length : 0;
  document.getElementById('freeCount').textContent = txt ? `${words} palabra${words===1?'':'s'}` : '';
}

/* ============================================================
   DIARIO · nueva entrada, grabación, dictado y adjuntos de audio
   ============================================================ */
let pendingAudio = null;            // { blob, mime, dur }
let mediaRecorder = null, recChunks = [], recStart = 0, recTimer = null;
let recognition = null, recognizing = false, recogBase = '';

async function addLogEntry(){
  const text = document.getElementById('jFree').value.trim();
  if(!text && !pendingAudio){ toast('Escribe algo o adjunta un audio'); return; }
  if(recognizing) stopDictation();

  const tk = todayKey();
  const ts = new Date().getTime();
  const id = 'e' + ts + Math.random().toString(36).slice(2,6);
  const entry = { id, ts, text, audio:false, mime:'', dur:0 };

  if(pendingAudio){
    try {
      await idbPut(id, pendingAudio.blob);
      entry.audio = true; entry.mime = pendingAudio.mime; entry.dur = pendingAudio.dur;
    } catch(err){ toast('No se pudo guardar el audio (¿espacio lleno?)'); }
  }

  (state.log[tk] || (state.log[tk]=[])).push(entry);
  save();
  document.getElementById('jFree').value = ''; updateFreeCount();
  clearPendingAudio();
  flashSaved('fSaved');
  renderDiario();
}

/* ---- Dictado por voz (transcripción en vivo) ---- */
function getRecognition(){
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if(!SR) return null;
  const r = new SR();
  r.lang = 'es-ES'; r.continuous = true; r.interimResults = true;
  return r;
}
function startDictation(){
  recognition = getRecognition();
  if(!recognition){ toast('Tu navegador no permite el dictado por voz'); return false; }
  const ta = document.getElementById('jFree');
  recogBase = ta.value; if(recogBase && !/\s$/.test(recogBase)) recogBase += ' ';
  recognition.onresult = ev=>{
    let interim = '';
    for(let i=ev.resultIndex; i<ev.results.length; i++){
      const tr = ev.results[i][0].transcript;
      if(ev.results[i].isFinal) recogBase += tr.trim() + ' '; else interim += tr;
    }
    ta.value = (recogBase + interim).replace(/\s+$/,' ');
    updateFreeCount();
  };
  recognition.onend = ()=>{ if(recognizing){ try{ recognition.start(); }catch(e){} } };
  recognition.onerror = ev=>{ if(ev.error==='not-allowed'||ev.error==='service-not-allowed'){ toast('Permiso de micrófono denegado'); stopDictation(); } };
  try { recognition.start(); recognizing = true; return true; }
  catch(e){ return false; }
}
function stopDictation(){
  recognizing = false;
  try { recognition && recognition.stop(); } catch(e){}
  const b = document.getElementById('dictBtn');
  if(b){ b.classList.remove('active'); b.textContent = '🎙️ Dictar'; }
}
function toggleDictation(){
  if(recognizing){ stopDictation(); return; }
  if(startDictation()){
    const b = document.getElementById('dictBtn');
    b.classList.add('active'); b.textContent = '🎙️ Escuchando…';
  }
}

/* ---- Grabación de audio (con transcripción simultánea si es posible) ---- */
async function toggleRecording(){
  if(mediaRecorder && mediaRecorder.state !== 'inactive'){ stopRecording(); return; }
  if(!navigator.mediaDevices || !window.MediaRecorder){ toast('Tu navegador no permite grabar audio'); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio:true }); }
  catch(e){ toast('No se pudo acceder al micrófono'); return; }

  recChunks = [];
  mediaRecorder = new MediaRecorder(stream);
  mediaRecorder.ondataavailable = e=>{ if(e.data && e.data.size) recChunks.push(e.data); };
  mediaRecorder.onstop = ()=>{
    const mime = mediaRecorder.mimeType || 'audio/webm';
    const blob = new Blob(recChunks, { type: mime });
    const dur = Math.round((Date.now() - recStart)/1000);
    setPendingAudio(blob, mime, dur);
    stream.getTracks().forEach(t=>t.stop());
  };
  recStart = Date.now();
  mediaRecorder.start();
  // transcribe en vivo mientras grabas
  if(startDictation()){ const b=document.getElementById('dictBtn'); b.classList.add('active'); b.textContent='🎙️ Escuchando…'; }
  showRecBar(true);
  recTimer = setInterval(updateRecTime, 500);
}
function stopRecording(){
  if(mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
  if(recognizing) stopDictation();
  clearInterval(recTimer); recTimer = null;
  showRecBar(false);
}
function updateRecTime(){
  const s = Math.round((Date.now() - recStart)/1000);
  document.getElementById('recTime').textContent = Math.floor(s/60)+':'+pad(s%60);
}
function showRecBar(on){
  document.getElementById('recBar').hidden = !on;
  const b = document.getElementById('recBtn');
  b.classList.toggle('active', on);
  b.textContent = on ? '⏹ Detener' : '⏺ Grabar';
}

/* ---- Audio adjunto pendiente de guardar ---- */
function setPendingAudio(blob, mime, dur){
  clearPendingAudio();
  pendingAudio = { blob, mime, dur };
  const wrap = document.getElementById('audioPending');
  const p = document.getElementById('apPlayer');
  p.src = URL.createObjectURL(blob);
  wrap.hidden = false;
}
function clearPendingAudio(){
  pendingAudio = null;
  const wrap = document.getElementById('audioPending');
  const p = document.getElementById('apPlayer');
  if(p && p.src){ URL.revokeObjectURL(p.src); p.removeAttribute('src'); }
  if(wrap) wrap.hidden = true;
}
function flashSaved(id){ const el=document.getElementById(id); el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),1800); }

/* ============================================================
   RENDER · VIRTUDES
   ============================================================ */
function maybeRotateFocus(){
  // Evalúa cierre de semana: si cambió la semana y la anterior no tuvo faltas
  // en la virtud en foco → avanza (y celebra). Cicla al terminar las 13.
  const v = state.virtues;
  const curWeek = weekKey(new Date());
  if(v.focusWeek === curWeek) return false;

  const prevFaults = (v.faults[v.focusWeek]||{})[v.focusIndex];
  const totalPrev = prevFaults ? Object.values(prevFaults).reduce((a,b)=>a+b,0) : 0;
  const clean = totalPrev === 0;

  if(v.autoRotate){
    if(clean){
      const wrapped = v.focusIndex === VIRTUES.length-1;
      v.focusIndex = (v.focusIndex+1) % VIRTUES.length;
      if(wrapped) v.cycles++;
      v.focusWeek = curWeek;
      save();
      setTimeout(()=>toast(`✦ Semana limpia en ${VIRTUES[(v.focusIndex+VIRTUES.length-1)%VIRTUES.length][0]}. Nueva virtud: ${VIRTUES[v.focusIndex][0]}`), 500);
      return true;
    } else {
      // repite la misma virtud otra semana
      v.focusWeek = curWeek;
      save();
    }
  } else {
    v.focusWeek = curWeek;
    save();
  }
  return false;
}

function renderVirtudes(){
  maybeRotateFocus();
  const v = state.virtues;
  const wk = weekKey(new Date());
  const weekFaults = v.faults[wk] || (v.faults[wk]={});
  const todayIdx = dowMon(new Date());

  // Focus card
  document.getElementById('focusName').textContent = VIRTUES[v.focusIndex][0];
  document.getElementById('focusPrecept').textContent = '“'+VIRTUES[v.focusIndex][1]+'”';
  const dots = document.getElementById('focusDots');
  const focusRow = weekFaults[v.focusIndex] || {};
  dots.innerHTML = DAYS.map((_,i)=>{
    let cls=''; if(i<=todayIdx){ cls = (focusRow[i]||0)>0 ? 'fault' : 'clean'; }
    return `<i class="${cls}"></i>`;
  }).join('');
  document.getElementById('focusAuto').style.opacity = v.autoRotate ? '1' : '.5';
  document.getElementById('focusAuto').textContent = v.autoRotate ? '↻ Rotación auto' : '↻ Rotación manual';

  // Cuadrícula
  const t = document.getElementById('vgrid');
  let head = '<thead><tr><th class="vname">Virtud</th>';
  DAYS.forEach((d,i)=> head += `<th class="${i===todayIdx?'today':''}">${d}</th>`);
  head += '</tr></thead>';
  let body = '<tbody>';
  VIRTUES.forEach((vt, vi)=>{
    const isFocus = vi===v.focusIndex;
    body += `<tr class="${isFocus?'focus':''}">
      <td class="vname"><div class="vname-inner"><span class="vnum">${vi+1}</span><span class="vlabel">${vt[0]}</span></div></td>`;
    DAYS.forEach((_,di)=>{
      const c = (weekFaults[vi]&&weekFaults[vi][di]) || 0;
      const mark = c===0?'':(c===1?'•':(c===2?'••':c));
      body += `<td><div class="cell ${di===todayIdx?'today-col':''}" data-v="${vi}" data-d="${di}">
        <span class="mark ${c>=2?'f2':''}">${mark}</span></div></td>`;
    });
    body += '</tr>';
  });
  body += '</tbody>';
  t.innerHTML = head+body;

  t.querySelectorAll('.cell').forEach(cell=>{
    cell.onclick = ()=>{
      const vi = +cell.getAttribute('data-v'), di = +cell.getAttribute('data-d');
      if(!weekFaults[vi]) weekFaults[vi]={};
      const cur = weekFaults[vi][di]||0;
      const next = cur>=3 ? 0 : cur+1;   // ciclo 0→1→2→3→0
      if(next===0) delete weekFaults[vi][di]; else weekFaults[vi][di]=next;
      save(); renderVirtudes();
    };
  });

  // Lista de preceptos
  const vl = document.getElementById('vlist');
  vl.innerHTML = VIRTUES.map((vt,vi)=>`
    <details class="vrow ${vi===v.focusIndex?'focus-row':''}">
      <summary><span class="chip">${vi+1}</span><span class="vt">${vt[0]}</span><span class="caret">›</span></summary>
      <div class="vdesc">${vt[1]}</div>
    </details>`).join('');
}

/* ============================================================
   RENDER · ESTADÍSTICAS
   ============================================================ */
function dayComplete(dateKey){
  const m = state.done[dateKey]||{};
  return state.blocks.length>0 && state.blocks.every(b=>m[b.id]);
}
function computeStreak(){
  let streak=0; let d=new Date();
  // si hoy aún no está completo, empieza a contar desde ayer
  if(!dayComplete(todayKey())) d = addDays(d,-1);
  while(dayComplete(isoDate(d))){ streak++; d=addDays(d,-1); }
  return streak;
}
function deepHoursForWeek(mondayDate){
  let mins=0;
  for(let i=0;i<7;i++){
    const key = isoDate(addDays(mondayDate,i));
    const m = state.done[key]||{};
    state.blocks.forEach(b=>{ if(b.deep && m[b.id]) mins += blockDuration(b); });
  }
  return mins/60;
}
function faultsForWeek(mondayDate){
  const wk = isoDate(mondayDate);
  const wf = state.virtues.faults[wk]||{};
  let total=0;
  Object.values(wf).forEach(row=> Object.values(row).forEach(n=> total+=n));
  return total;
}
function renderStats(){
  document.getElementById('stStreak').textContent = computeStreak();
  const thisMon = weekStart(new Date());
  document.getElementById('stDeep').textContent = deepHoursForWeek(thisMon).toFixed(1).replace('.0','')+'h';
  document.getElementById('stCycles').textContent = state.virtues.cycles;
  const perfect = Object.keys(state.done).filter(k=>dayComplete(k)).length;
  document.getElementById('stClean').textContent = perfect;

  // barras: últimas 6 semanas
  const weeks = [];
  for(let i=5;i>=0;i--) weeks.push(addDays(thisMon, -7*i));

  const deepData = weeks.map(w=>deepHoursForWeek(w));
  const maxDeep = Math.max(1, ...deepData);
  document.getElementById('deepBars').innerHTML = weeks.map((w,i)=>{
    const h = deepData[i]; const pct = h/maxDeep*100;
    return `<div class="bar gold">
      <div class="bval">${h?h.toFixed(0)+'h':''}</div>
      <div class="fill" style="height:${pct}%"></div>
      <div class="blab">${w.getDate()}/${w.getMonth()+1}</div></div>`;
  }).join('');

  const faultData = weeks.map(w=>faultsForWeek(w));
  const maxF = Math.max(1, ...faultData);
  document.getElementById('faultBars').innerHTML = weeks.map((w,i)=>{
    const f = faultData[i]; const pct = f/maxF*100;
    return `<div class="bar">
      <div class="bval">${f||''}</div>
      <div class="fill" style="height:${pct}%"></div>
      <div class="blab">${w.getDate()}/${w.getMonth()+1}</div></div>`;
  }).join('');

  // respiración
  const bt = breathTotals();
  document.getElementById('brRounds').textContent = bt.rounds;
  document.getElementById('brHold').textContent = fmtHold(bt.hold);
  document.getElementById('brBest').textContent = fmtClock(bt.best);
  document.getElementById('brSessions').textContent = bt.sessions;
  const bdays = [];
  for(let i=6;i>=0;i--) bdays.push(addDays(new Date(), -i));
  const bdata = bdays.map(d=> breathHoldByDay(isoDate(d)));
  const maxB = Math.max(1, ...bdata);
  document.getElementById('brBars').innerHTML = bdays.map((d,i)=>{
    const v = bdata[i], pct = v/maxB*100;
    return `<div class="bar gold"><div class="bval">${v?fmtClock(v):''}</div><div class="fill" style="height:${pct}%"></div><div class="blab">${DAYS[dowMon(d)]}</div></div>`;
  }).join('');
}

/* ============================================================
   MODALES · editar bloque y ajustes
   ============================================================ */
const modalBack = document.getElementById('modalBack');
const modalBody = document.getElementById('modalBody');
function openModal(){ modalBack.classList.add('open'); }
function closeModal(){ modalBack.classList.remove('open'); if(btTick){ clearInterval(btTick); btTick=null; } refreshDiaCards(); }
modalBack.addEventListener('click', e=>{ if(e.target===modalBack) closeModal(); });

const PALETTE = [
  ['Dorado','#9C6B1E'],['Azul marino','#1F3A5F'],['Ocre','#7D6A3F'],
  ['Gris azulado','#5B6B7D'],['Gris oscuro','#3A3F4A'],['Verde','#4E6B54'],['Vino','#7A3B3B'],
];

function openBlockEditor(id){
  const b = state.blocks.find(x=>x.id===id);
  if(!b) return;
  modalBody.innerHTML = `
    <h2>Editar bloque</h2>
    <div class="msub">Ajusta el horario y la descripción a tu realidad.</div>
    <div class="field"><label>Título</label><input id="fTitle" value="${escapeHtml(b.title)}" /></div>
    <div class="field"><label>Etiqueta</label><input id="fTag" value="${escapeHtml(b.tag)}" placeholder="Enfoque, Ligero…" /></div>
    <div class="field-row">
      <div class="field"><label>Inicio</label><input id="fStart" type="time" value="${b.start}" /></div>
      <div class="field"><label>Fin</label><input id="fEnd" type="time" value="${b.end}" /></div>
    </div>
    <div class="field"><label>Descripción</label><textarea id="fDesc" rows="2">${escapeHtml(b.desc||'')}</textarea></div>
    <div class="field"><label>Color</label>
      <div class="color-swatches" id="fColors">
        ${PALETTE.map(([n,c])=>`<div class="swatch ${c===b.color?'sel':''}" style="background:${c}" data-c="${c}" title="${n}"></div>`).join('')}
      </div>
    </div>
    <div class="field">
      <label class="set-item" style="border:none;padding:0;background:none">
        <span><span class="st">Cuenta como trabajo profundo</span><span class="ss">Suma a las horas de enfoque en estadísticas</span></span>
        <span class="switch"><input type="checkbox" id="fDeep" ${b.deep?'checked':''}/><span class="track"></span><span class="thumb"></span></span>
      </label>
    </div>
    <div class="modal-actions">
      <button class="btn ghost" id="mCancel">Cancelar</button>
      <button class="btn" id="mSave">Guardar</button>
    </div>`;
  let chosen = b.color;
  modalBody.querySelectorAll('.swatch').forEach(s=>{
    s.onclick = ()=>{ chosen = s.getAttribute('data-c');
      modalBody.querySelectorAll('.swatch').forEach(x=>x.classList.remove('sel')); s.classList.add('sel'); };
  });
  document.getElementById('mCancel').onclick = closeModal;
  document.getElementById('mSave').onclick = ()=>{
    b.title = document.getElementById('fTitle').value.trim() || b.title;
    b.tag   = document.getElementById('fTag').value.trim() || b.tag;
    b.start = document.getElementById('fStart').value || b.start;
    b.end   = document.getElementById('fEnd').value || b.end;
    b.desc  = document.getElementById('fDesc').value.trim();
    b.deep  = document.getElementById('fDeep').checked;
    b.color = chosen;
    save(); closeModal(); renderDia(); toast('Bloque actualizado');
  };
  openModal();
}

/* ---- Tareas por bloque (Mi Día) ---- */
function blockGroup(block){ return block.group || GROUP_BY_ID[block.id] || block.id; }
function blockItems(group){ return state.blockTasks.items.filter(i=>i.group===group); }
function blockTaskStats(block){
  const tk = todayKey(), items = blockItems(blockGroup(block));
  let total=0, done=0;
  items.forEach(i=>{
    if(i.kind==='routine'){ total++; if(i.doneDays && i.doneDays[tk]) done++; }
    else {
      const doneToday = i.done && i.doneAt && isoDate(new Date(i.doneAt))===tk;
      if(!i.done || doneToday){ total++; if(i.done) done++; }
    }
  });
  return { total, done };
}
function addBlockTask(group, title, kind, duration){
  const item = { id:'bt'+Date.now()+Math.random().toString(36).slice(2,5), group, kind, title, createdAt: Date.now(), spent:0 };
  if(duration>0) item.duration = duration;
  if(kind==='routine') item.doneDays = {}; else { item.done=false; item.doneAt=null; }
  state.blockTasks.items.push(item); save();
}
function toggleBlockTask(id){
  const i = state.blockTasks.items.find(x=>x.id===id); if(!i) return;
  const tk = todayKey();
  if(i.kind==='routine'){ i.doneDays = i.doneDays||{}; if(i.doneDays[tk]) delete i.doneDays[tk]; else i.doneDays[tk]=true; }
  else { i.done = !i.done; i.doneAt = i.done ? Date.now() : null; }
  const nowChecked = i.kind==='routine' ? !!(i.doneDays && i.doneDays[tk]) : i.done;
  if(nowChecked && state.blockTimer && state.blockTimer.taskId===id) stopTaskTimer();
  save();
}

/* --- Cronómetro por tarea --- */
function taskElapsed(item){
  let s = item.spent || 0;
  if(state.blockTimer && state.blockTimer.taskId===item.id) s += Math.floor((Date.now()-state.blockTimer.startedAt)/1000);
  return s;
}
function startTaskTimer(id){
  if(state.blockTimer){ if(state.blockTimer.taskId===id) return; stopTaskTimer(); }
  state.blockTimer = { taskId:id, startedAt: Date.now() }; save();
}
function stopTaskTimer(){
  if(!state.blockTimer) return;
  const it = state.blockTasks.items.find(x=>x.id===state.blockTimer.taskId);
  if(it) it.spent = (it.spent||0) + Math.floor((Date.now()-state.blockTimer.startedAt)/1000);
  state.blockTimer = null; save();
}
function toggleTaskTimer(id){
  if(state.blockTimer && state.blockTimer.taskId===id) stopTaskTimer();
  else startTaskTimer(id);
}
function deleteBlockTask(id){ state.blockTasks.items = state.blockTasks.items.filter(x=>x.id!==id); save(); }
function blockTasksListHtml(group){
  const tk = todayKey(), items = blockItems(group);
  const routines = items.filter(i=>i.kind==='routine');
  const pend = items.filter(i=>i.kind==='todo' && !i.done);
  const doneToday = items.filter(i=>i.kind==='todo' && i.done && i.doneAt && isoDate(new Date(i.doneAt))===tk);
  const row = i=>{
    const checked = i.kind==='routine' ? !!(i.doneDays && i.doneDays[tk]) : i.done;
    const carried = i.kind==='todo' && !i.done && isoDate(new Date(i.createdAt)) < tk;
    const tag = i.kind==='routine' ? '<span class="bt-tag rut">rutina</span>'
              : (carried ? '<span class="bt-tag carry">↪ de días previos</span>' : '');
    const running = state.blockTimer && state.blockTimer.taskId===i.id;
    const el = taskElapsed(i);
    const target = i.duration ? i.duration*60 : 0;
    const pct = target ? Math.min(100, el/target*100) : 0;
    const timeStr = fmtClock(el) + (i.duration ? ` / ${i.duration} min` : '');
    return `<div class="bt-item ${checked?'done':''} ${running?'running':''}">
      <button class="bt-check ${checked?'done':''}" data-bt="${i.id}">${checked?'✓':''}</button>
      <div class="bt-body">
        <div class="bt-title">${escapeHtml(i.title)}${tag}</div>
        <div class="bt-timer">
          <button class="bt-play" data-play="${i.id}">${running?'⏸':'▶'}</button>
          <span class="bt-time" data-time="${i.id}">${timeStr}</span>
          <button class="bt-goal" data-goal="${i.id}" title="Fijar minutos objetivo">🎯</button>
          ${target?`<div class="bt-bar" data-bar="${i.id}"><span style="width:${pct}%"></span></div>`:''}
        </div>
      </div>
      <button class="bt-del" data-btdel="${i.id}" title="Eliminar">🗑</button>
    </div>`;
  };
  let html = '';
  if(routines.length) html += `<div class="bt-sec">Rutina diaria</div>` + routines.map(row).join('');
  html += `<div class="bt-sec">Pendientes</div>`;
  html += pend.length ? pend.map(row).join('') : `<div class="bt-empty">Sin pendientes por ahora.</div>`;
  if(doneToday.length) html += `<div class="bt-sec">Completadas hoy</div>` + doneToday.map(row).join('');
  return html;
}
function openBlockTasks(blockId){
  const block = state.blocks.find(b=>b.id===blockId); if(!block) return;
  const group = blockGroup(block);
  const deep = group==='deep';
  modalBody.innerHTML = `
    <h2>${escapeHtml(block.title)}</h2>
    <div class="msub">${block.start}–${block.end}${deep?' · las tareas se comparten entre Trabajo profundo I y II':''}</div>
    <div id="btList"></div>
    <div class="bt-add">
      <input id="btInput" placeholder="Añadir tarea a este bloque…" />
      <div class="bt-add-row">
        <div class="seg" id="btKind">
          <button data-kind="todo" class="sel">Pendiente</button>
          <button data-kind="routine">Rutina diaria</button>
        </div>
        <input id="btMin" type="number" min="0" inputmode="numeric" placeholder="min" class="bt-min" />
      </div>
      <button class="btn" id="btAddBtn">Añadir tarea</button>
    </div>
    <div class="modal-actions"><button class="btn ghost" id="btClose">Listo</button></div>`;
  const draw = ()=>{
    const list = bEl('btList');
    list.innerHTML = blockTasksListHtml(group);
    list.querySelectorAll('[data-bt]').forEach(b=> b.onclick=()=>{ toggleBlockTask(b.getAttribute('data-bt')); draw(); refreshDiaCards(); });
    list.querySelectorAll('[data-btdel]').forEach(b=> b.onclick=()=>{ if(confirm('¿Eliminar esta tarea del bloque?')){ deleteBlockTask(b.getAttribute('data-btdel')); draw(); refreshDiaCards(); } });
    list.querySelectorAll('[data-play]').forEach(b=> b.onclick=()=>{ toggleTaskTimer(b.getAttribute('data-play')); draw(); refreshDiaCards(); });
    list.querySelectorAll('[data-goal]').forEach(b=> b.onclick=()=>{
      const id=b.getAttribute('data-goal'), it=state.blockTasks.items.find(x=>x.id===id); if(!it) return;
      const m=prompt('Minutos objetivo para esta tarea (vacío = ninguno):', it.duration||'');
      if(m===null) return;
      const n=parseInt(m,10);
      if(m.trim()==='' || isNaN(n) || n<=0) delete it.duration; else it.duration=n;
      save(); draw();
    });
  };
  let kind = 'todo';
  bEl('btKind').querySelectorAll('button').forEach(b=> b.onclick=()=>{ kind=b.dataset.kind; bEl('btKind').querySelectorAll('button').forEach(x=>x.classList.remove('sel')); b.classList.add('sel'); });
  const add = ()=>{
    const v = bEl('btInput').value.trim(); if(!v) return;
    const min = parseInt(bEl('btMin').value, 10);
    addBlockTask(group, v, kind, isNaN(min)?0:min);
    bEl('btInput').value=''; bEl('btMin').value=''; draw(); refreshDiaCards();
  };
  bEl('btAddBtn').onclick = add;
  bEl('btInput').addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); add(); } });
  bEl('btClose').onclick = closeModal;
  draw();
  openModal();
  // actualización en vivo del cronómetro en marcha
  if(btTick) clearInterval(btTick);
  btTick = setInterval(()=>{
    if(!state.blockTimer) return;
    const id = state.blockTimer.taskId, it = state.blockTasks.items.find(x=>x.id===id);
    if(!it) return;
    const span = modalBody.querySelector(`.bt-time[data-time="${id}"]`);
    if(span){ const el=taskElapsed(it); span.textContent = fmtClock(el) + (it.duration?` / ${it.duration} min`:''); }
    if(it.duration){ const bar = modalBody.querySelector(`.bt-bar[data-bar="${id}"] span`); if(bar) bar.style.width = Math.min(100, taskElapsed(it)/(it.duration*60)*100)+'%'; }
  }, 1000);
}
let btTick = null;
function refreshDiaCards(){ if(document.getElementById('view-dia').classList.contains('active')) renderDia(); }

function openSettings(){
  modalBody.innerHTML = `
    <h2>Configuración</h2>
    <div class="msub">Preferencias generales y datos de la app.</div>
    <div class="settings-list">
      <div class="set-item">
        <span><span class="st">Modo oscuro</span><span class="ss">Papel de noche, tinta clara</span></span>
        <span class="switch"><input type="checkbox" id="sDark" ${state.theme==='dark'?'checked':''}/><span class="track"></span><span class="thumb"></span></span>
      </div>
      <div class="set-item">
        <span><span class="st">Notificaciones del navegador</span><span class="ss">Aviso al inicio de cada bloque · 4:00 intención · 21:45 auditoría</span></span>
        <span class="switch"><input type="checkbox" id="sNotif" ${state.notifications?'checked':''}/><span class="track"></span><span class="thumb"></span></span>
      </div>
      <div class="set-item">
        <span><span class="st">Rotación automática de virtud</span><span class="ss">Avanza sola tras una semana limpia</span></span>
        <span class="switch"><input type="checkbox" id="sAuto" ${state.virtues.autoRotate?'checked':''}/><span class="track"></span><span class="thumb"></span></span>
      </div>
    </div>
    <div class="drag-block">
      <div class="field"><label>Datos</label></div>
      <div class="export-row">
        <button class="btn" id="sExport">⬇ Respaldo completo (con audios)</button>
        <button class="btn ghost" id="sImport">⬆ Importar respaldo</button>
      </div>
      <div class="export-row" style="margin-top:10px">
        <button class="btn ghost" id="sResetBlocks" style="color:var(--ocre)">↺ Restaurar horario por defecto</button>
      </div>
      <div class="export-row" style="margin-top:10px">
        <button class="btn ghost" id="sReset" style="color:#a33">🗑 Borrar todos los datos</button>
      </div>
    </div>
    <div class="modal-actions"><button class="btn" id="sClose">Listo</button></div>`;

  document.getElementById('sDark').onchange = e=>{ setTheme(e.target.checked?'dark':'light'); };
  document.getElementById('sNotif').onchange = async e=>{
    if(e.target.checked){
      const ok = await requestNotif();
      state.notifications = ok; e.target.checked = ok;
      if(ok) toast('Notificaciones activadas'); else toast('Permiso denegado por el navegador');
    } else { state.notifications=false; }
    save();
  };
  document.getElementById('sAuto').onchange = e=>{ state.virtues.autoRotate=e.target.checked; save(); };
  document.getElementById('sExport').onclick = exportFull;
  document.getElementById('sImport').onclick = ()=> document.getElementById('importFile').click();
  document.getElementById('sResetBlocks').onclick = ()=>{
    if(confirm('¿Restaurar los 6 bloques al horario original? Esto no borra tu diario ni tus virtudes.')){
      state.blocks = JSON.parse(JSON.stringify(DEFAULT_BLOCKS)); save(); closeModal(); renderAll(); toast('Horario restaurado');
    }
  };
  document.getElementById('sReset').onclick = ()=>{
    if(confirm('¿Borrar TODOS los datos (horario, diario, virtudes, estadísticas)? Esta acción no se puede deshacer.')){
      localStorage.removeItem(STORE_KEY); state=defaultState(); save(); closeModal(); setTheme(state.theme); renderAll(); toast('Datos borrados');
    }
  };
  document.getElementById('sClose').onclick = closeModal;
  openModal();
}

/* ============================================================
   Exportar / Importar
   ============================================================ */
function downloadBlob(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 4000);
}
function exportData(){
  downloadBlob(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}), `franklin-datos-${todayKey()}.json`);
  toast('Datos exportados (sin audios)');
}
function extFromMime(m){
  m = (m||'').toLowerCase();
  if(m.includes('webm')) return 'webm';
  if(m.includes('mp4')||m.includes('m4a')||m.includes('aac')) return 'm4a';
  if(m.includes('mpeg')||m.includes('mp3')) return 'mp3';
  if(m.includes('ogg')) return 'ogg';
  if(m.includes('wav')) return 'wav';
  return 'audio';
}
// Respaldo completo: ZIP con los datos + todos los audios
async function exportFull(){
  toast('Preparando respaldo…');
  try {
    const enc = new TextEncoder();
    const files = [{ name:'franklin-datos.json', bytes: enc.encode(JSON.stringify(state,null,2)) }];
    const manifest = [];
    for(const k of Object.keys(state.log||{})){
      for(const e of state.log[k]){
        if(!e.audio) continue;
        const blob = await idbGet(e.id);
        if(!blob) continue;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const name = 'audios/' + e.id + '.' + extFromMime(e.mime);
        files.push({ name, bytes });
        manifest.push({ id:e.id, file:name, mime: e.mime || blob.type || 'audio/webm' });
      }
    }
    files.push({ name:'audios/manifest.json', bytes: enc.encode(JSON.stringify(manifest,null,2)) });
    downloadBlob(makeZip(files), `franklin-respaldo-${todayKey()}.zip`);
    toast(manifest.length ? `Respaldo completo · ${manifest.length} audio(s)` : 'Respaldo completo exportado');
  } catch(err){ toast('No se pudo crear el respaldo'); }
}

/* --- ZIP método "store" (sin compresión, sin dependencias) --- */
function crc32(b){
  let c = ~0;
  for(let i=0;i<b.length;i++){ c ^= b[i]; for(let k=0;k<8;k++) c = (c>>>1) ^ (0xEDB88320 & -(c&1)); }
  return (~c) >>> 0;
}
function makeZip(files){
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for(const f of files){
    const nameB = enc.encode(f.name);
    const crc = crc32(f.bytes), size = f.bytes.length;
    const lh = new Uint8Array(30 + nameB.length);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, size, true);
    dv.setUint32(22, size, true);
    dv.setUint16(26, nameB.length, true);
    lh.set(nameB, 30);
    parts.push(lh, f.bytes);
    central.push({ nameB, crc, size, offset });
    offset += lh.length + size;
  }
  const cdOffset = offset; let cdSize = 0; const cd = [];
  for(const c of central){
    const h = new Uint8Array(46 + c.nameB.length);
    const dv = new DataView(h.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint32(16, c.crc, true);
    dv.setUint32(20, c.size, true);
    dv.setUint32(24, c.size, true);
    dv.setUint16(28, c.nameB.length, true);
    dv.setUint32(42, c.offset, true);
    h.set(c.nameB, 46);
    cd.push(h); cdSize += h.length;
  }
  const end = new Uint8Array(22);
  const dv = new DataView(end.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(8, central.length, true);
  dv.setUint16(10, central.length, true);
  dv.setUint32(12, cdSize, true);
  dv.setUint32(16, cdOffset, true);
  return new Blob([...parts, ...cd, end], { type:'application/zip' });
}
function readZip(buffer){
  const bytes = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  let eocd = -1;
  for(let i=bytes.length-22; i>=0; i--){ if(dv.getUint32(i,true)===0x06054b50){ eocd=i; break; } }
  if(eocd < 0) throw new Error('ZIP inválido');
  const count = dv.getUint16(eocd+10, true);
  let p = dv.getUint32(eocd+16, true);
  const dec = new TextDecoder();
  const out = {};
  for(let n=0;n<count;n++){
    if(dv.getUint32(p,true) !== 0x02014b50) throw new Error('ZIP corrupto');
    const size = dv.getUint32(p+24, true);
    const nameLen = dv.getUint16(p+28, true);
    const extraLen = dv.getUint16(p+30, true);
    const cmtLen = dv.getUint16(p+32, true);
    const lho = dv.getUint32(p+42, true);
    const name = dec.decode(bytes.subarray(p+46, p+46+nameLen));
    const lNameLen = dv.getUint16(lho+26, true);
    const lExtraLen = dv.getUint16(lho+28, true);
    const start = lho + 30 + lNameLen + lExtraLen;
    out[name] = bytes.slice(start, start + size);
    p += 46 + nameLen + extraLen + cmtLen;
  }
  return out;
}

/* --- Importar (detecta .zip completo o .json de solo datos) --- */
function applyImportedState(data){
  if(!data || !Array.isArray(data.blocks)) throw new Error('formato');
  const d = defaultState();
  state = Object.assign(d, data, { virtues: Object.assign(d.virtues, data.virtues||{}) });
  if(!state.log) state.log = {};
  save();
}
function finishImport(msg){ setTheme(state.theme); closeModal(); renderAll(); toast(msg); }
async function importBackup(file){
  const fname = (file.name||'').toLowerCase();
  try {
    if(fname.endsWith('.zip')){
      const files = readZip(await file.arrayBuffer());
      const dec = new TextDecoder();
      if(!files['franklin-datos.json']) throw new Error('sin datos');
      applyImportedState(JSON.parse(dec.decode(files['franklin-datos.json'])));
      let man = [];
      if(files['audios/manifest.json']){ try { man = JSON.parse(dec.decode(files['audios/manifest.json'])); } catch(e){} }
      const byId = {}; man.forEach(m=> byId[m.id]=m);
      let restored = 0;
      for(const name of Object.keys(files)){
        if(!name.startsWith('audios/') || name.endsWith('manifest.json')) continue;
        const id = name.slice(7).replace(/\.[^.]+$/, '');
        const mime = (byId[id] && byId[id].mime) || 'audio/webm';
        try { await idbPut(id, new Blob([files[name]], { type:mime })); restored++; } catch(e){}
      }
      finishImport(restored ? `Respaldo importado · ${restored} audio(s)` : 'Respaldo importado');
    } else {
      applyImportedState(JSON.parse(await file.text()));
      finishImport('Datos importados con éxito');
    }
  } catch(err){ toast('Archivo no válido'); }
}
document.getElementById('importFile').addEventListener('change', e=>{
  const file = e.target.files[0];
  if(file) importBackup(file);
  e.target.value = '';
});

/* ============================================================
   Tema, toast, notificaciones
   ============================================================ */
function setTheme(t){
  state.theme = t;
  document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name=theme-color]').setAttribute('content', t==='dark'?'#1A1D22':'#1F3A5F');
  save();
}
document.getElementById('themeBtn').onclick = ()=> setTheme(state.theme==='dark'?'light':'dark');

let toastTimer;
function toast(msg){
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(()=>el.classList.remove('show'), 2800);
}

async function requestNotif(){
  if(!('Notification' in window)) return false;
  if(Notification.permission==='granted') return true;
  if(Notification.permission==='denied') return false;
  const p = await Notification.requestPermission();
  return p==='granted';
}
// comprobación de recordatorios mientras la app está abierta
let lastNotifKey = '';
function checkNotifications(){
  if(!state.notifications || Notification.permission!=='granted') return;

  // recordatorios de tareas (se comprueban en cada tick, no solo al cambiar de minuto)
  const nowMs = Date.now();
  let dirty = false;
  state.tasks.items.forEach(t=>{
    if(t.done || t.notified || !t.due) return;
    if(t.due <= nowMs){ notify('✅ '+t.title, t.notes || 'Recordatorio de tarea'); t.notified = true; dirty = true; }
  });
  if(dirty) save();

  const now = new Date();
  const hhmm = pad(now.getHours())+':'+pad(now.getMinutes());
  const stamp = todayKey()+' '+hhmm;
  if(stamp===lastNotifKey) return;

  // inicio de bloque
  const b = state.blocks.find(x=>x.start===hhmm);
  if(b){ notify('▶ '+b.title, b.desc||'Comienza tu bloque'); lastNotifKey=stamp; }
  // intención de la mañana
  if(hhmm==='04:00'){ notify('☀️ ¿Qué bien harás hoy?', 'Escribe tu intención del día.'); lastNotifKey=stamp; }
  // auditoría nocturna
  if(hhmm==='21:45'){ notify('🌙 Auditoría del día', '¿Qué bien has hecho hoy? Revisa también tus virtudes.'); lastNotifKey=stamp; }
}
function notify(title, body){
  try { new Notification(title, { body, icon:'icon-192.png', badge:'icon-192.png' }); } catch(e){}
}

/* ============================================================
   RESPIRACIÓN · método estilo Wim Hof
   ============================================================ */
const PACE = { relajado: 2200, normal: 1700, rapido: 1300 }; // ms por media respiración
const RECOVERY_SECS = 15;
let breath = { phase:'idle', round:0, results:[], current:null, timer:null, tStart:0 };
let audioCtx = null;

function bEl(id){ return document.getElementById(id); }
function fmtClock(s){ return Math.floor(s/60)+':'+pad(s%60); }
function clearBreathTimer(){ if(breath.timer){ clearTimeout(breath.timer); clearInterval(breath.timer); breath.timer=null; } }

function beep(kind){
  if(!state.breath.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext||window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = kind==='in' ? 392 : kind==='out' ? 294 : kind==='hold' ? 220 : 523;
    o.type = 'sine';
    o.connect(g); g.connect(audioCtx.destination);
    const t = audioCtx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t+0.22);
    o.start(t); o.stop(t+0.24);
  } catch(e){}
}
function buzz(ms){ if(state.breath.vibrate && navigator.vibrate) try{ navigator.vibrate(ms); }catch(e){} }

/* --- Configuración (pantalla de inicio) --- */
function renderBreathSetup(){
  const c = state.breath;
  bEl('cfgRounds').textContent = c.rounds;
  bEl('cfgBreaths').textContent = c.breaths;
  bEl('cfgSound').checked = c.sound;
  bEl('cfgVibrate').checked = c.vibrate;
  bEl('cfgPace').querySelectorAll('button').forEach(b=> b.classList.toggle('sel', b.dataset.pace===c.pace));
  // mejor retención histórica
  let best = 0;
  (c.sessions||[]).forEach(s=> s.rounds.forEach(r=>{ if(r.retention>best) best=r.retention; }));
  bEl('breathLast').textContent = best ? `Tu mejor retención: ${fmtClock(best)} · ${c.sessions.length} sesión(es) registradas` : 'Aún no has registrado ninguna sesión.';
}
function showBreathScreen(which){
  bEl('breathSetup').hidden  = which!=='setup';
  bEl('breathActive').hidden = which!=='active';
  bEl('breathDone').hidden   = which!=='done';
}

/* --- Máquina de estados de la sesión --- */
function startBreath(){
  if(audioCtx && audioCtx.state==='suspended') audioCtx.resume();
  // "despertar" el audio con un beep silencioso (gesto del usuario)
  if(state.breath.sound){ try{ audioCtx = audioCtx || new (window.AudioContext||window.webkitAudioContext)(); }catch(e){} }
  breath.results = []; breath.round = 0; breath.current = null;
  showBreathScreen('active');
  startRound();
}
function startRound(){
  breath.round++;
  bEl('breathRoundLbl').textContent = `Ronda ${breath.round} / ${state.breath.rounds}`;
  bEl('breathAction').hidden = true;
  runBreathing();
}
function setCircle(cls){
  const c = bEl('breathCircle');
  c.classList.remove('small','big','hold-empty','hold-full');
  cls.split(' ').forEach(x=> x && c.classList.add(x));
}
function runBreathing(){
  breath.phase = 'breathing';
  const cfg = state.breath, pace = PACE[cfg.pace] || PACE.normal;
  const circle = bEl('breathCircle');
  circle.style.transitionDuration = pace+'ms';
  bEl('breathPhase').textContent = 'Respira';
  // botón para terminar las respiraciones cuando quieras y pasar a retener
  const act = bEl('breathAction');
  act.hidden = false; act.textContent = 'Terminar respiraciones ›';
  bEl('breathAction2').hidden = true;
  let n = 0;
  const nextBreath = ()=>{
    if(breath.phase !== 'breathing') return;
    n++;
    if(n > cfg.breaths){ toRetention(); return; }
    bEl('breathBig').textContent = n;
    bEl('breathHint').textContent = 'Inhala';
    setCircle('big'); beep('in');
    breath.timer = setTimeout(()=>{
      if(breath.phase !== 'breathing') return;
      bEl('breathHint').textContent = 'Suelta';
      setCircle('small'); beep('out');
      breath.timer = setTimeout(nextBreath, pace);
    }, pace);
  };
  nextBreath();
}
function toRetention(){
  breath.phase = 'retention';
  clearBreathTimer();
  const circle = bEl('breathCircle');
  circle.style.transitionDuration = '1400ms';
  setCircle('small hold-empty');
  bEl('breathPhase').textContent = 'Retén · sin aire';
  bEl('breathHint').textContent = 'Exhala y aguanta';
  buzz(250); beep('hold');
  const action = bEl('breathAction');
  action.hidden = false; action.textContent = 'Ya, inhalar ›';
  bEl('breathAction2').hidden = true;
  breath.tStart = Date.now();
  bEl('breathBig').textContent = '0:00';
  breath.timer = setInterval(()=>{
    bEl('breathBig').textContent = fmtClock(Math.floor((Date.now()-breath.tStart)/1000));
  }, 250);
}
function retentionDone(){
  clearBreathTimer();
  const secs = Math.round((Date.now()-breath.tStart)/1000);
  breath.current = { retention: secs };
  toRecovery();
}
function toRecovery(){
  breath.phase = 'recovery';
  bEl('breathAction').hidden = true;
  bEl('breathAction2').hidden = true;
  const circle = bEl('breathCircle');
  circle.style.transitionDuration = '2600ms';
  setCircle('big hold-full');
  bEl('breathPhase').textContent = 'Recupera';
  bEl('breathHint').textContent = 'Inhala profundo y aguanta';
  buzz(250); beep('rec');
  let left = RECOVERY_SECS;
  bEl('breathBig').textContent = left;
  breath.timer = setInterval(()=>{
    left--;
    bEl('breathBig').textContent = Math.max(0, left);
    if(left <= 0){ clearBreathTimer(); recoveryDone(); }
  }, 1000);
}
function recoveryDone(){
  breath.current.recovery = RECOVERY_SECS;
  breath.results.push(breath.current);
  buzz(150);
  if(breath.round < state.breath.rounds) toBetween();
  else finishBreath();
}
function endBreathsEarly(){
  if(breath.phase !== 'breathing') return;
  clearBreathTimer();
  toRetention();
}
// Pausa entre rondas: seguir o terminar (guardando lo hecho)
function toBetween(){
  breath.phase = 'between';
  clearBreathTimer();
  bEl('breathCircle').style.transitionDuration = '900ms';
  setCircle('small');
  const last = breath.results[breath.results.length-1];
  bEl('breathPhase').textContent = `Ronda ${breath.round} completada`;
  bEl('breathBig').textContent = '✓';
  bEl('breathHint').textContent = last ? `Retención: ${fmtClock(last.retention)} · descansa` : 'Descansa un momento';
  buzz(120);
  const a1 = bEl('breathAction'); a1.hidden = false; a1.textContent = 'Siguiente ronda ›';
  const a2 = bEl('breathAction2'); a2.hidden = false; a2.textContent = 'Terminar y guardar';
}
function finishBreath(){
  breath.phase = 'done';
  clearBreathTimer();
  const sess = { ts: new Date().getTime(), rounds: breath.results.slice() };
  state.breath.sessions = state.breath.sessions || [];
  state.breath.sessions.push(sess);
  if(state.breath.sessions.length > 100) state.breath.sessions = state.breath.sessions.slice(-100);
  save();
  beep('rec'); buzz([120,80,120]);
  bEl('breathSummary').innerHTML = sess.rounds.map((r,i)=>`
    <div class="bsum-round">
      <div class="bn">${i+1}</div>
      <div class="bt"><div class="rt">${fmtClock(r.retention)}</div><small>retención · recuperación ${r.recovery}s</small></div>
    </div>`).join('');
  showBreathScreen('done');
}
function stopBreath(){
  breath.phase = 'idle';
  clearBreathTimer();
  setCircle('small');
  renderBreathSetup();
  showBreathScreen('setup');
}

/* --- Estadísticas de respiración --- */
function fmtHold(s){
  const h=Math.floor(s/3600), m=Math.floor((s%3600)/60), sec=s%60;
  if(h) return `${h}h ${m}m`;
  return `${m}:${pad(sec)}`;
}
function breathTotals(){
  let rounds=0, hold=0, best=0;
  (state.breath.sessions||[]).forEach(s=> s.rounds.forEach(r=>{ rounds++; hold+=r.retention||0; if((r.retention||0)>best) best=r.retention; }));
  return { rounds, hold, best, sessions:(state.breath.sessions||[]).length };
}
function breathHoldByDay(dateKey){
  let sum=0;
  (state.breath.sessions||[]).forEach(s=>{ if(isoDate(new Date(s.ts))===dateKey) s.rounds.forEach(r=> sum+=r.retention||0); });
  return sum;
}
function breathRoundsByDay(dateKey){
  let n=0;
  (state.breath.sessions||[]).forEach(s=>{ if(isoDate(new Date(s.ts))===dateKey) n+=s.rounds.length; });
  return n;
}
function renderBreathToday(){
  const el = bEl('breathTodayCard'); if(!el) return;
  const tk = todayKey();
  const rounds = breathRoundsByDay(tk), hold = breathHoldByDay(tk);
  if(rounds){
    el.innerHTML = `<div class="bm-ic">🫁</div><div class="bm-txt"><b>Respiración de hoy</b><span>${rounds} ronda${rounds===1?'':'s'} · ${fmtHold(hold)} en retención</span></div><button class="bm-go" data-goto="respirar">Respirar ›</button>`;
  } else {
    el.innerHTML = `<div class="bm-ic">🫁</div><div class="bm-txt"><b>Respiración</b><span>Aún no has respirado hoy</span></div><button class="bm-go" data-goto="respirar">Comenzar ›</button>`;
  }
  el.querySelector('[data-goto]').onclick = ()=> switchTab('respirar');
}

// Botones de acción (según fase) y controles
bEl('breathAction').onclick = ()=>{
  if(breath.phase==='breathing') endBreathsEarly();
  else if(breath.phase==='retention') retentionDone();
  else if(breath.phase==='between') startRound();
};
bEl('breathAction2').onclick = ()=>{ if(breath.phase==='between') finishBreath(); };
bEl('breathStart').onclick = startBreath;
bEl('breathStop').onclick = ()=>{
  if(!confirm('¿Terminar la sesión de respiración?')) return;
  if(breath.results.length) finishBreath();  // guarda las rondas completadas
  else stopBreath();
};
bEl('breathAgain').onclick = startBreath;
bEl('breathFinish').onclick = stopBreath;
bEl('cfgSound').onchange = e=>{ state.breath.sound = e.target.checked; save(); };
bEl('cfgVibrate').onchange = e=>{ state.breath.vibrate = e.target.checked; if(e.target.checked) buzz(60); save(); };
bEl('cfgPace').querySelectorAll('button').forEach(b=>{
  b.onclick = ()=>{ state.breath.pace = b.dataset.pace; save(); renderBreathSetup(); };
});
document.querySelectorAll('#breathSetup [data-step]').forEach(b=>{
  b.onclick = ()=>{
    const [key, delta] = b.dataset.step.split(/(?=[+-])/); // "rounds","-1" / "breaths","+5"
    const d = parseInt(delta, 10);
    if(key==='rounds') state.breath.rounds = Math.max(1, Math.min(10, state.breath.rounds + d));
    if(key==='breaths') state.breath.breaths = Math.max(15, Math.min(100, state.breath.breaths + d));
    save(); renderBreathSetup();
  };
});

/* ============================================================
   TAREAS · recordatorios estilo Reminders
   ============================================================ */
const REPEAT_LABEL = { daily:'Cada día', weekly:'Cada semana', monthly:'Cada mes' };
function taskList(id){ return state.tasks.lists.find(l=>l.id===id); }
function listColor(id){ const l=taskList(id); return l ? l.color : 'var(--primary)'; }
function endOfToday(){ const d=new Date(); d.setHours(23,59,59,999); return d.getTime(); }
function toLocalInput(ms){ const d=new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function advanceDue(ms, rep){ const d=new Date(ms); if(rep==='daily') d.setDate(d.getDate()+1); else if(rep==='weekly') d.setDate(d.getDate()+7); else if(rep==='monthly') d.setMonth(d.getMonth()+1); return d.getTime(); }
function dueLabel(ms){
  const d=new Date(ms), now=new Date();
  const that=isoDate(d), today=isoDate(now), tom=isoDate(addDays(now,1)), yes=isoDate(addDays(now,-1));
  const time = `${d.getHours()}:${pad(d.getMinutes())}`;
  if(that===today) return `Hoy ${time}`;
  if(that===tom) return `Mañana ${time}`;
  if(that===yes) return `Ayer ${time}`;
  return `${d.getDate()}/${d.getMonth()+1} ${time}`;
}
function dueBadge(t){
  const over = !t.done && t.due < Date.now();
  return `<span class="due ${over?'over':''}">🕑 ${dueLabel(t.due)}</span>`;
}
function taskScope(){
  const f = state.tasks.filter, items = state.tasks.items, end = endOfToday();
  let pending, title, inScope;
  if(f==='hoy'){ inScope = t=> t.due && t.due<=end; title='Hoy'; }
  else if(f==='prog'){ inScope = t=> !!t.due; title='Programadas'; }
  else if(f==='flag'){ inScope = t=> t.flagged; title='Marcadas'; }
  else if(f==='todas'){ inScope = ()=> true; title='Todas'; }
  else { const l=taskList(f); inScope = t=> t.listId===f; title = l?l.name:'Lista'; }
  pending = items.filter(t=>!t.done && inScope(t)).sort((a,b)=> (a.due||8e15)-(b.due||8e15) || a.createdAt-b.createdAt);
  const doneItems = items.filter(t=>t.done && inScope(t)).sort((a,b)=> (b.doneAt||0)-(a.doneAt||0));
  return { title, pending, doneItems };
}
function taskItemHtml(t){
  const color = listColor(t.listId), list = taskList(t.listId);
  const smart = ['hoy','prog','todas','flag'].includes(state.tasks.filter);
  const meta = [];
  if(t.notes) meta.push(`<span class="note">${escapeHtml(t.notes.split('\n')[0])}</span>`);
  if(t.due) meta.push(dueBadge(t));
  if(t.repeat && t.repeat!=='none') meta.push(`<span class="rep">🔁 ${REPEAT_LABEL[t.repeat]}</span>`);
  if(smart && list) meta.push(`<span style="color:${color}">● ${escapeHtml(list.name)}</span>`);
  return `<div class="tk-item ${t.done?'done':''}" style="--tk-color:${color}">
    <button class="tk-check ${t.done?'done':''}" data-check="${t.id}">${t.done?'✓':''}</button>
    <div class="tk-main" data-edit="${t.id}">
      <div class="tk-title">${escapeHtml(t.title)}</div>
      ${meta.length?`<div class="tk-meta">${meta.join('')}</div>`:''}
    </div>
    ${t.flagged?`<span class="tk-flag">🚩</span>`:''}
  </div>`;
}
function renderTasks(){
  const T = state.tasks, items = T.items, end = endOfToday();
  bEl('tkNHoy').textContent = items.filter(t=>!t.done && t.due && t.due<=end).length;
  bEl('tkNProg').textContent = items.filter(t=>!t.done && t.due).length;
  bEl('tkNTodas').textContent = items.filter(t=>!t.done).length;
  bEl('tkNFlag').textContent = items.filter(t=>!t.done && t.flagged).length;
  document.querySelectorAll('.tk-tile').forEach(b=> b.classList.toggle('sel', b.dataset.smart===T.filter));

  bEl('tkLists').innerHTML = T.lists.map(l=>{
    const n = items.filter(t=>!t.done && t.listId===l.id).length;
    return `<div class="tk-list-row ${T.filter===l.id?'sel':''}" data-list="${l.id}">
      <span class="dot" style="background:${l.color}">☰</span>
      <span class="nm">${escapeHtml(l.name)}</span><span class="ct">${n}</span><span class="cv">›</span></div>`;
  }).join('');

  const { title, pending, doneItems } = taskScope();
  bEl('tkResultsTitle').textContent = title;
  const sd = bEl('tkShowDone');
  if(doneItems.length){ sd.hidden=false; sd.textContent = (T.showDone?'Ocultar':'Ver')+` completadas (${doneItems.length})`; }
  else sd.hidden = true;

  let html = pending.map(taskItemHtml).join('');
  if(T.showDone && doneItems.length) html += doneItems.map(taskItemHtml).join('');
  if(!html) html = `<div class="tk-empty">No hay tareas aquí todavía. Pulsa “+ Nueva tarea”.</div>`;
  bEl('tkResults').innerHTML = html;

  document.querySelectorAll('.tk-tile').forEach(b=> b.onclick=()=>{ T.filter=b.dataset.smart; T.showDone=false; save(); renderTasks(); });
  document.querySelectorAll('[data-list]').forEach(b=> b.onclick=()=>{ T.filter=b.getAttribute('data-list'); T.showDone=false; save(); renderTasks(); });
  bEl('tkResults').querySelectorAll('[data-check]').forEach(b=> b.onclick=e=>{ e.stopPropagation(); toggleTask(b.getAttribute('data-check')); });
  bEl('tkResults').querySelectorAll('[data-edit]').forEach(b=> b.onclick=()=> openTaskEditor(b.getAttribute('data-edit')));
}
function toggleTask(id){
  const t = state.tasks.items.find(x=>x.id===id); if(!t) return;
  if(t.done){ t.done=false; t.doneAt=null; }
  else {
    t.done = true; t.doneAt = Date.now(); buzz(60);
    if(t.repeat && t.repeat!=='none' && t.due){
      let nd = t.due; do { nd = advanceDue(nd, t.repeat); } while(nd <= Date.now());
      state.tasks.items.push({ id:'t'+Date.now()+Math.random().toString(36).slice(2,5),
        listId:t.listId, title:t.title, notes:t.notes, due:nd, flagged:t.flagged,
        repeat:t.repeat, done:false, doneAt:null, notified:false, createdAt:Date.now() });
    }
  }
  save(); renderTasks();
}
function deleteTask(id){ state.tasks.items = state.tasks.items.filter(t=>t.id!==id); save(); renderTasks(); toast('Tarea eliminada'); }
function openTaskEditor(id, presetDue){
  const editing = id ? state.tasks.items.find(t=>t.id===id) : null;
  const cur = editing || { title:'', notes:'', listId: (taskList(state.tasks.filter) ? state.tasks.filter : state.tasks.lists[0].id), due: presetDue||null, flagged:false, repeat:'none' };
  modalBody.innerHTML = `
    <h2>${editing?'Editar tarea':'Nueva tarea'}</h2>
    <div class="field"><label>Título</label><input id="tkTitle" value="${escapeHtml(cur.title)}" placeholder="¿Qué hay que hacer?"/></div>
    <div class="field"><label>Notas</label><textarea id="tkNotes" rows="2">${escapeHtml(cur.notes||'')}</textarea></div>
    <div class="field"><label>Lista</label><select id="tkList">${state.tasks.lists.map(l=>`<option value="${l.id}" ${l.id===cur.listId?'selected':''}>${escapeHtml(l.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Fecha y hora (recordatorio)</label><input id="tkDue" type="datetime-local" value="${cur.due?toLocalInput(cur.due):''}"/></div>
    <div class="field"><label>Repetir</label><select id="tkRepeat">
      <option value="none">No repetir</option><option value="daily">Cada día</option><option value="weekly">Cada semana</option><option value="monthly">Cada mes</option>
    </select></div>
    <div class="field">
      <label class="set-item" style="border:none;padding:0;background:none">
        <span><span class="st">Marcar como destacada</span><span class="ss">Aparecerá en “Marcadas”</span></span>
        <span class="switch"><input type="checkbox" id="tkFlag" ${cur.flagged?'checked':''}/><span class="track"></span><span class="thumb"></span></span>
      </label>
    </div>
    <div class="modal-actions">
      ${editing?`<button class="btn ghost" id="tkDelete" style="color:#a33">Eliminar</button>`:`<button class="btn ghost" id="tkCancel">Cancelar</button>`}
      <button class="btn" id="tkSave">Guardar</button>
    </div>`;
  bEl('tkRepeat').value = cur.repeat || 'none';
  bEl('tkSave').onclick = ()=>{
    const title = bEl('tkTitle').value.trim();
    if(!title){ toast('Escribe un título'); return; }
    const dueVal = bEl('tkDue').value;
    const data = { title, notes:bEl('tkNotes').value.trim(), listId:bEl('tkList').value,
      due: dueVal ? new Date(dueVal).getTime() : null, flagged:bEl('tkFlag').checked, repeat:bEl('tkRepeat').value };
    if(editing){ Object.assign(editing, data); editing.notified=false; }
    else state.tasks.items.push(Object.assign({ id:'t'+Date.now()+Math.random().toString(36).slice(2,5), done:false, doneAt:null, notified:false, createdAt:Date.now() }, data));
    save(); closeModal(); renderTasks(); toast(editing?'Tarea actualizada':'Tarea añadida');
  };
  if(editing) bEl('tkDelete').onclick = ()=>{ if(confirm('¿Eliminar esta tarea?')){ deleteTask(id); closeModal(); } };
  else bEl('tkCancel').onclick = closeModal;
  openModal();
}
function openListEditor(){
  let chosen = '#1F3A5F';
  modalBody.innerHTML = `
    <h2>Nueva lista</h2>
    <div class="msub">Agrupa tus tareas como en Recordatorios.</div>
    <div class="field"><label>Nombre</label><input id="tkLName" placeholder="Trabajo, Casa, Compras…"/></div>
    <div class="field"><label>Color</label><div class="color-swatches" id="tkLColors">${PALETTE.map(([n,c])=>`<div class="swatch ${c===chosen?'sel':''}" style="background:${c}" data-c="${c}" title="${n}"></div>`).join('')}</div></div>
    <div class="modal-actions"><button class="btn ghost" id="tkLCancel">Cancelar</button><button class="btn" id="tkLSave">Crear lista</button></div>`;
  modalBody.querySelectorAll('.swatch').forEach(s=> s.onclick=()=>{ chosen=s.dataset.c; modalBody.querySelectorAll('.swatch').forEach(x=>x.classList.remove('sel')); s.classList.add('sel'); });
  bEl('tkLCancel').onclick = closeModal;
  bEl('tkLSave').onclick = ()=>{
    const name = bEl('tkLName').value.trim(); if(!name){ toast('Escribe un nombre'); return; }
    const id = 'l'+Date.now();
    state.tasks.lists.push({ id, name, color: chosen });
    state.tasks.filter = id; save(); closeModal(); renderTasks(); toast('Lista creada');
  };
  openModal();
}
bEl('tkAdd').onclick = ()=> openTaskEditor(null);
bEl('tkAddList').onclick = openListEditor;
bEl('tkShowDone').onclick = ()=>{ state.tasks.showDone = !state.tasks.showDone; save(); renderTasks(); };

/* ============================================================
   CALENDARIO · dentro de Tareas, sincronizado con eventos y tareas
   ============================================================ */
function roleById(id){ return state.roles.find(r=>r.id===id); }
function roleColor(id){ const r=roleById(id); return r ? r.color : 'var(--gold)'; }
function ensureChurchList(){ if(!taskList('l-church')) state.tasks.lists.push({ id:'l-church', name:'Iglesia', color:'#5B6B7D' }); }
function eventsOn(dateKey){ return state.events.filter(e=>e.date===dateKey); }
function tasksOn(dateKey){ return state.tasks.items.filter(t=>t.due && isoDate(new Date(t.due))===dateKey); }

function setTaskView(v){
  state.tasks.view = v; save();
  bEl('tkListView').hidden = v!=='lista';
  bEl('tkCalView').hidden = v!=='cal';
  bEl('tkViewToggle').querySelectorAll('button').forEach(b=> b.classList.toggle('sel', b.dataset.view===v));
  if(v==='cal') renderCalendar(); else renderTasks();
}
function calMonth(){
  if(!state.cal.month){ const n=new Date(); state.cal.month = n.getFullYear()+'-'+pad(n.getMonth()+1); }
  const [y,m] = state.cal.month.split('-').map(Number);
  return { y, m };
}
function shiftMonth(delta){
  const { y, m } = calMonth();
  const d = new Date(y, m-1+delta, 1);
  state.cal.month = d.getFullYear()+'-'+pad(d.getMonth()+1); save(); renderCalendar();
}
function renderCalendar(){
  const { y, m } = calMonth();
  bEl('calTitle').textContent = `${MONTHS[m-1]} ${y}`;
  const startDow = dowMon(new Date(y, m-1, 1));
  const days = new Date(y, m, 0).getDate();
  const tk = todayKey();
  let cells = '';
  for(let i=0;i<startDow;i++) cells += `<div class="cal-cell blank"></div>`;
  for(let d=1; d<=days; d++){
    const dateKey = `${y}-${pad(m)}-${pad(d)}`;
    const isSat = new Date(y, m-1, d).getDay()===6;
    const evs = eventsOn(dateKey);
    const tks = tasksOn(dateKey).filter(t=>!t.done);
    const dots = evs.slice(0,3).map(e=>`<i style="background:${roleColor(e.role)}"></i>`);
    if(tks.length) dots.push(`<i style="background:var(--ink-soft)"></i>`);
    const evMark = evs.length ? `<span class="cal-ev" style="background:${roleColor(evs[0].role)}"></span>` : '';
    cells += `<div class="cal-cell ${dateKey===tk?'today':''} ${dateKey===state.cal.selected?'sel':''} ${isSat?'sat':''}" data-day="${dateKey}">
      ${evMark}<span class="cd">${d}</span><div class="cal-dots">${dots.join('')}</div>
    </div>`;
  }
  bEl('calGrid').innerHTML = cells;
  bEl('calGrid').querySelectorAll('[data-day]').forEach(c=> c.onclick=()=>{ state.cal.selected = c.getAttribute('data-day'); save(); renderCalendar(); });
  renderCalDay();
}
function renderCalDay(){
  const el = bEl('calDay'), sel = state.cal.selected;
  if(!sel){ el.innerHTML=''; return; }
  const [y,mo,da] = sel.split('-').map(Number), d = new Date(y, mo-1, da);
  const evs = eventsOn(sel);
  const tks = tasksOn(sel).sort((a,b)=>a.due-b.due);
  let rows = '';
  evs.forEach(e=>{
    const r = roleById(e.role);
    rows += `<div class="cal-ev-row">
      <span class="er-dot" style="background:${roleColor(e.role)}"></span>
      <div class="er-b"><div class="er-t">${escapeHtml(e.title)}</div>
      <div class="er-s">${e.time?e.time+' · ':''}${r?escapeHtml(r.name):'Evento'}${e.notes?' · '+escapeHtml(e.notes):''}</div></div>
      <button class="er-del" data-evedit="${e.id}">✎</button>
      <button class="er-del" data-evdel="${e.id}">🗑</button>
    </div>`;
  });
  tks.forEach(t=>{
    const dd = new Date(t.due);
    rows += `<div class="cal-ev-row">
      <button class="tk-check ${t.done?'done':''}" data-caldone="${t.id}" style="--tk-color:${listColor(t.listId)}">${t.done?'✓':''}</button>
      <div class="er-b"><div class="er-t" style="${t.done?'text-decoration:line-through;color:var(--ink-soft)':''}">${escapeHtml(t.title)}</div>
      <div class="er-s">${dd.getHours()}:${pad(dd.getMinutes())} · tarea</div></div>
    </div>`;
  });
  if(!rows) rows = `<div class="cal-empty">Nada programado este día.</div>`;
  el.innerHTML = `<div class="cal-day-card">
    <h3>${DAY_FULL[dowMon(d)]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}</h3>
    ${rows}
    <div class="cal-day-actions">
      <button class="btn" id="calAddEvent">+ Evento</button>
      <button class="btn ghost" id="calAddTask">+ Tarea</button>
    </div></div>`;
  el.querySelectorAll('[data-caldone]').forEach(b=> b.onclick=()=>{ toggleTask(b.getAttribute('data-caldone')); renderCalendar(); });
  el.querySelectorAll('[data-evdel]').forEach(b=> b.onclick=()=>{ if(confirm('¿Eliminar este evento y sus tareas de preparación?')){ deleteEvent(b.getAttribute('data-evdel')); renderCalendar(); } });
  el.querySelectorAll('[data-evedit]').forEach(b=> b.onclick=()=> openEventEditor(sel, b.getAttribute('data-evedit')));
  bEl('calAddEvent').onclick = ()=> openEventEditor(sel, null);
  bEl('calAddTask').onclick = ()=>{ const dd=new Date(y,mo-1,da,9,0,0,0); openTaskEditor(null, dd.getTime()); };
}
function genPrepTasks(ev){
  const role = roleById(ev.role); if(!role) return;
  ensureChurchList();
  role.prep.forEach((p,idx)=>{
    const d = new Date(ev.date+'T00:00:00'); d.setDate(d.getDate()+p.off);
    const [h,mm] = (p.time||'20:00').split(':').map(Number); d.setHours(h,mm,0,0);
    state.tasks.items.push({ id:'t'+Date.now()+idx+Math.random().toString(36).slice(2,5), listId:'l-church',
      title:p.title, notes:role.name+' · '+ev.title+' ('+ev.date+')', due:d.getTime(),
      flagged:false, repeat:'none', done:false, doneAt:null, notified:false, createdAt:Date.now(), eventId:ev.id });
  });
}
function removePrepTasks(eventId){ state.tasks.items = state.tasks.items.filter(t=>t.eventId!==eventId); }
function deleteEvent(id){ removePrepTasks(id); state.events = state.events.filter(e=>e.id!==id); save(); }
function openEventEditor(dateKey, eventId){
  const editing = eventId ? state.events.find(e=>e.id===eventId) : null;
  const cur = editing || { date:dateKey, time:'18:00', title:'', role:'', notes:'' };
  const [y,mo,da] = dateKey.split('-').map(Number), dd = new Date(y,mo-1,da);
  modalBody.innerHTML = `
    <h2>${editing?'Editar evento':'Nuevo evento'}</h2>
    <div class="msub">${DAY_FULL[dowMon(dd)]}, ${dd.getDate()} de ${MONTHS[dd.getMonth()]}</div>
    <div class="field"><label>Rol / responsabilidad</label><select id="evRole">
      <option value="">— Sin rol —</option>
      ${state.roles.map(r=>`<option value="${r.id}" ${r.id===cur.role?'selected':''}>${escapeHtml(r.name)}</option>`).join('')}
    </select></div>
    <div class="field"><label>Título</label><input id="evTitle" value="${escapeHtml(cur.title||'')}" placeholder="Servicio del sábado"/></div>
    <div class="field"><label>Hora</label><input id="evTime" type="time" value="${cur.time||'18:00'}"/></div>
    <div class="field"><label>Notas</label><textarea id="evNotes" rows="2">${escapeHtml(cur.notes||'')}</textarea></div>
    <label class="set-item" style="border:none;padding:0;background:none;margin-bottom:4px">
      <span><span class="st">Generar preparación</span><span class="ss">Crea las tareas de la semana según el rol</span></span>
      <span class="switch"><input type="checkbox" id="evPrep" checked/><span class="track"></span><span class="thumb"></span></span>
    </label>
    <div class="modal-actions">
      ${editing?`<button class="btn ghost" id="evDelete" style="color:#a33">Eliminar</button>`:`<button class="btn ghost" id="evCancel">Cancelar</button>`}
      <button class="btn" id="evSave">Guardar</button>
    </div>`;
  bEl('evSave').onclick = ()=>{
    const role = bEl('evRole').value;
    const title = bEl('evTitle').value.trim() || (roleById(role)?roleById(role).name:'Evento');
    const data = { date:dateKey, time:bEl('evTime').value, title, role, notes:bEl('evNotes').value.trim() };
    const genPrep = bEl('evPrep').checked;
    if(editing){ removePrepTasks(editing.id); Object.assign(editing, data); if(genPrep && role) genPrepTasks(editing); }
    else { const ev = Object.assign({ id:'ev'+Date.now()+Math.random().toString(36).slice(2,5), source:'manual', createdAt:Date.now() }, data); state.events.push(ev); if(genPrep && role) genPrepTasks(ev); }
    save(); closeModal(); renderCalendar(); renderTasks(); toast(editing?'Evento actualizado':'Evento añadido');
  };
  if(editing) bEl('evDelete').onclick = ()=>{ if(confirm('¿Eliminar evento y su preparación?')){ deleteEvent(eventId); closeModal(); renderCalendar(); } };
  else bEl('evCancel').onclick = closeModal;
  openModal();
}
function openImportProgram(){
  modalBody.innerHTML = `
    <h2>Importar programa</h2>
    <div class="msub">Pega el bloque de eventos (JSON) que te preparó tu asistente. Se añadirá al calendario y se generará la preparación de cada uno.</div>
    <div class="field"><textarea id="progJson" rows="8" placeholder='{ "events": [ {"date":"2026-07-12","role":"predicar","time":"18:00"} ] }' style="font-family:monospace;font-size:12.5px"></textarea></div>
    <div class="msub" style="font-size:12px">Roles válidos: ${state.roles.map(r=>r.id).join(', ')}</div>
    <div class="modal-actions"><button class="btn ghost" id="progCancel">Cancelar</button><button class="btn" id="progImport">Importar</button></div>`;
  bEl('progCancel').onclick = closeModal;
  bEl('progImport').onclick = ()=>{
    let data; try { data = JSON.parse(bEl('progJson').value); } catch(e){ toast('El texto no es un JSON válido'); return; }
    // roles opcionales en el JSON (upsert por id)
    if(data && Array.isArray(data.roles)){
      data.roles.forEach(nr=>{ if(!nr.id) return; const i=state.roles.findIndex(r=>r.id===nr.id); if(i>=0) state.roles[i]=nr; else state.roles.push(nr); });
    }
    const evs = Array.isArray(data) ? data : (data.events||[]);
    if(!evs.length){ toast('No se encontraron eventos'); return; }
    let added = 0;
    evs.forEach(e=>{
      if(!e.date) return;
      const role = e.role || '';
      if(state.events.some(x=>x.date===e.date && x.role===role)) return; // evita duplicados
      const ev = { id:'ev'+Date.now()+added+Math.random().toString(36).slice(2,4), date:e.date, time:e.time||'18:00',
        title:e.title || (roleById(role)?roleById(role).name:'Evento'), role, notes:e.notes||'', source:'program', createdAt:Date.now() };
      state.events.push(ev);
      if(role) genPrepTasks(ev);
      added++;
    });
    save(); closeModal(); renderCalendar(); renderTasks(); toast(`Importados ${added} evento(s) con su preparación`);
  };
  openModal();
}
bEl('tkViewToggle').querySelectorAll('button').forEach(b=> b.onclick=()=> setTaskView(b.dataset.view));
bEl('calPrev').onclick = ()=> shiftMonth(-1);
bEl('calNext').onclick = ()=> shiftMonth(1);
bEl('calImport').onclick = openImportProgram;

/* ============================================================
   Navegación por pestañas
   ============================================================ */
const TAB_TITLES = { dia:'Mi Día', diario:'Diario', virtudes:'Virtudes', respirar:'Respiración', stats:'Estadísticas' };
function switchTab(tab){
  // no dejar una sesión de respiración corriendo en segundo plano
  if(tab!=='respirar' && breath.phase!=='idle' && breath.phase!=='done') stopBreath();

  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.getElementById('view-'+tab).classList.add('active');
  document.querySelectorAll('.tabbar button').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
  document.getElementById('topTitle').textContent = TAB_TITLES[tab];
  window.scrollTo({top:0, behavior:'smooth'});
  if(tab==='dia') renderDia();
  if(tab==='diario') renderDiario();
  if(tab==='virtudes') renderVirtudes();
  if(tab==='tareas') setTaskView(state.tasks.view||'lista');
  if(tab==='stats') renderStats();
  if(tab==='respirar' && (breath.phase==='idle' || breath.phase==='done')){ renderBreathSetup(); showBreathScreen('setup'); }
}
document.querySelectorAll('.tabbar button').forEach(b=> b.onclick=()=>switchTab(b.dataset.tab));

/* ============================================================
   Enlaces de UI restantes
   ============================================================ */
document.getElementById('settingsBtn').onclick = openSettings;
document.getElementById('saveMorning').onclick = ()=>saveJournal('morning');
document.getElementById('saveNight').onclick = ()=>saveJournal('night');
document.getElementById('saveFree').onclick = addLogEntry;
document.getElementById('jFree').addEventListener('input', updateFreeCount);
document.getElementById('dictBtn').onclick = toggleDictation;
document.getElementById('recBtn').onclick = toggleRecording;
document.getElementById('recStop').onclick = stopRecording;
document.getElementById('apDel').onclick = clearPendingAudio;
document.getElementById('uploadBtn').onclick = ()=> document.getElementById('audioFile').click();
document.getElementById('audioFile').addEventListener('change', e=>{
  const f = e.target.files[0]; if(!f) return;
  if(!f.type.startsWith('audio/')){ toast('Selecciona un archivo de audio'); e.target.value=''; return; }
  setPendingAudio(f, f.type, 0);
  toast('Audio adjuntado · pulsa «Añadir»');
  e.target.value = '';
});
document.getElementById('exportBtn').onclick = exportData;
document.getElementById('exportFullBtn').onclick = exportFull;
document.getElementById('importBtn').onclick = ()=> document.getElementById('importFile').click();

// virtud: navegación manual del foco
document.getElementById('focusPrev').onclick = ()=>{ state.virtues.focusIndex=(state.virtues.focusIndex+VIRTUES.length-1)%VIRTUES.length; save(); renderVirtudes(); };
document.getElementById('focusNext').onclick = ()=>{ state.virtues.focusIndex=(state.virtues.focusIndex+1)%VIRTUES.length; save(); renderVirtudes(); };
document.getElementById('focusAuto').onclick = ()=>{ state.virtues.autoRotate=!state.virtues.autoRotate; save(); renderVirtudes(); toast(state.virtues.autoRotate?'Rotación automática activada':'Rotación manual'); };

/* ============================================================
   Arranque
   ============================================================ */
function renderAll(){ renderDia(); renderDiario(); renderVirtudes(); renderStats(); renderBreathSetup(); renderTasks(); }

function init(){
  setTheme(state.theme);
  renderAll();
  // reloj: refresca la vista Mi Día (barra de progreso, bloque activo)
  setInterval(()=>{
    if(document.getElementById('view-dia').classList.contains('active')) renderDia();
    checkNotifications();
  }, 30000);
  // registrar service worker (PWA)
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  }
}
init();
