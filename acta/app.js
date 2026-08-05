/* ============================================================
   ACTA · Reuniones con IA
   - Modo nube: Supabase (cuentas, sync, transcripción y chat IA)
   - Modo demo: todo local (localStorage + IndexedDB), IA simulada
   ============================================================ */
'use strict';

/* ---------------- utilidades ---------------- */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
  }));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (sameDay) return `hoy ${hh}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== today.getFullYear() ? ' ' + d.getFullYear() : ''} · ${hh}`;
}
function fmtDur(secs) {
  if (secs == null) return '';
  const m = Math.floor(secs / 60), s = Math.round(secs % 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : `${s} s`;
}
function mmss(ms) {
  const t = Math.floor(ms / 1000);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

const STATUS_LABEL = {
  planned: 'Planificada', uploading: 'Subiendo…', transcribing: 'Transcribiendo…',
  summarizing: 'Generando acta…', ready: 'Lista', error: 'Error',
};
const PROCESSING = ['uploading', 'transcribing', 'summarizing'];

/* ---------------- IndexedDB (chunks de grabación + audio demo) ---------------- */
const idb = (() => {
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('acta_db', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('chunks', { keyPath: 'key' });      // key: `${sid}:${idx}`
        db.createObjectStore('sessions', { keyPath: 'id' });     // grabaciones en curso
        db.createObjectStore('demoAudio', { keyPath: 'id' });    // blobs de audio en modo demo
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined);
      t.onerror = () => rej(t.error);
    });
  }
  return {
    put: (store, val) => tx(store, 'readwrite', (s) => s.put(val)),
    del: (store, key) => tx(store, 'readwrite', (s) => s.delete(key)),
    get: async (store, key) => {
      const db = await open();
      return new Promise((res, rej) => {
        const r = db.transaction(store).objectStore(store).get(key);
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    },
    all: async (store) => {
      const db = await open();
      return new Promise((res, rej) => {
        const r = db.transaction(store).objectStore(store).getAll();
        r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error);
      });
    },
  };
})();

async function collectChunks(sid) {
  const all = await idb.all('chunks');
  return all.filter((c) => c.key.startsWith(sid + ':'))
    .sort((a, b) => a.idx - b.idx).map((c) => c.blob);
}
async function deleteSession(sid) {
  const all = await idb.all('chunks');
  await Promise.all(all.filter((c) => c.key.startsWith(sid + ':')).map((c) => idb.del('chunks', c.key)));
  await idb.del('sessions', sid);
}

/* ---------------- estado global ---------------- */
const CFG = window.ACTA_CONFIG || {};
const CLOUD_READY = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);
const supa = CLOUD_READY ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;

const state = {
  mode: null,            // 'cloud' | 'demo'
  user: null,            // {id, email, name}
  meetings: [],          // lista ligera
  teams: [],             // [{id,name,invite_code,owner,role}]
  current: null,         // reunión abierta (detalle completo)
  currentTab: 'resumen',
  chat: [],              // mensajes de la reunión abierta
  view: 'home',
  stack: [],
  pollTimer: null,
  audioUrlCache: {},     // meetingId -> {url, expires}
};

/* ============================================================
   CAPA DE DATOS · demo
   ============================================================ */
const DEMO_KEY = 'acta_demo_state';

const demoSeed = () => {
  const mid = uuid();
  const now = Date.now();
  return {
    user: { id: 'demo-user', email: 'demo@acta.app', name: 'Tú (demo)' },
    teams: [{ id: 'demo-team', name: 'Mi equipo (demo)', invite_code: 'DEMO1234', owner: 'demo-user', role: 'owner', members: [{ user_id: 'demo-user', name: 'Tú (demo)', role: 'owner' }] }],
    chat: {},
    meetings: [{
      id: mid, owner: 'demo-user', team_id: 'demo-team', shared: true,
      title: 'Ejemplo · Reunión de coordinación semanal',
      status: 'ready', source: 'recording',
      created_at: new Date(now - 864e5).toISOString(),
      scheduled_at: null, duration_secs: 1260,
      prep: {
        objective: 'Repartir los reclamos activos de la semana y definir fechas de inspección.',
        attendees: ['Franklin', 'Ricardo', 'María'],
        agenda: ['Revisión de reclamos activos (10 min)', 'Asignación de inspecciones (10 min)', 'Pendientes de supplements (5 min)'],
        expected: ['Cada reclamo con un responsable asignado', 'Fechas de inspección confirmadas'],
      },
      audio_path: null,
      transcript: {
        language: 'es',
        utterances: [
          { s: 'A', t0: 0, t1: 12000, text: 'Bien, empezamos. El objetivo de hoy es repartir los reclamos de la semana y dejar cerradas las fechas de inspección.' },
          { s: 'B', t0: 12500, t1: 30000, text: 'Perfecto. Yo tengo pendiente el supplement de la casa de Newark, el adjuster ya respondió y hay que mandar la revisión antes del viernes.' },
          { s: 'A', t0: 30500, t1: 48000, text: 'Ok, ese te lo quedas tú, Ricardo. María, ¿puedes tomar la inspección de Elizabeth el miércoles a las 10?' },
          { s: 'C', t0: 48500, t1: 60000, text: 'Sí, el miércoles me funciona. Llevo el dron y hago también las fotos del HIVECheck.' },
          { s: 'B', t0: 60500, t1: 76000, text: 'Entonces quedamos así: yo cierro el supplement el viernes y tú me pasas las fotos el mismo miércoles en la tarde.' },
          { s: 'A', t0: 76500, t1: 90000, text: 'De acuerdo. Queda pendiente decidir qué hacemos con el reclamo de Paterson, eso lo vemos la próxima semana con más información.' },
        ],
      },
      speakers: { A: 'Franklin', B: 'Ricardo', C: 'María' },
      summary: {
        resumen: 'Reunión breve de coordinación del equipo. Se repartieron los reclamos activos de la semana: Ricardo queda a cargo del supplement de Newark con fecha límite el viernes, y María realizará la inspección de Elizabeth el miércoles a las 10, incluyendo fotos con dron para el HIVECheck.\n\nSe cumplió el objetivo planteado en la preparación (asignar responsables y fechas), salvo por el reclamo de Paterson, que quedó pospuesto para la próxima semana.',
        temas: ['Reclamos activos de la semana', 'Supplement de Newark', 'Inspección de Elizabeth', 'Reclamo de Paterson'],
        acuerdos: ['Ricardo enviará la revisión del supplement de Newark antes del viernes.', 'María hará la inspección de Elizabeth el miércoles a las 10 con dron y fotos HIVECheck.', 'María pasará las fotos a Ricardo el mismo miércoles por la tarde.'],
        tareas: [
          { texto: 'Cerrar y enviar el supplement de Newark', responsable: 'Ricardo', fecha: 'viernes', hecha: false },
          { texto: 'Inspección de Elizabeth con dron y fotos HIVECheck', responsable: 'María', fecha: 'miércoles 10:00', hecha: false },
          { texto: 'Enviar fotos de la inspección a Ricardo', responsable: 'María', fecha: 'miércoles por la tarde', hecha: false },
        ],
        pendientes: ['Definir qué se hará con el reclamo de Paterson (se retoma la próxima semana).'],
        comparacion: 'De la preparación se cumplieron los dos resultados esperados: los reclamos quedaron con responsable y las fechas de inspección confirmadas. El único punto sin resolver fue Paterson.',
      },
      error: null,
    }],
  };
};

function demoLoad() {
  try { const raw = localStorage.getItem(DEMO_KEY); if (raw) return JSON.parse(raw); } catch (e) { /* seed */ }
  const d = demoSeed(); localStorage.setItem(DEMO_KEY, JSON.stringify(d)); return d;
}
function demoSave(d) { localStorage.setItem(DEMO_KEY, JSON.stringify(d)); }

const DEMO_NOTE = '💡 Estás en modo demo: la transcripción y la IA son simuladas. Conecta Supabase (ver SETUP.md) para usarlas de verdad.';

const demoApi = {
  async init() {
    const d = demoLoad();
    // completar procesos que quedaron a medias
    let touched = false;
    for (const m of d.meetings) {
      if (PROCESSING.includes(m.status)) { demoFinishTranscription(d, m); touched = true; }
    }
    if (touched) demoSave(d);
    state.user = d.user;
  },
  async listMeetings() { return demoLoad().meetings.slice().sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')); },
  async getMeeting(id) { return demoLoad().meetings.find((m) => m.id === id) || null; },
  async createMeeting(obj) {
    const d = demoLoad();
    const m = { id: uuid(), owner: d.user.id, team_id: null, shared: false, status: 'planned', created_at: new Date().toISOString(), source: 'recording', prep: null, transcript: null, speakers: null, summary: null, error: null, ...obj };
    d.meetings.push(m); demoSave(d); return m;
  },
  async updateMeeting(id, patch) {
    const d = demoLoad();
    const m = d.meetings.find((x) => x.id === id);
    if (m) { Object.assign(m, patch); demoSave(d); }
    return m;
  },
  async deleteMeeting(id) {
    const d = demoLoad();
    d.meetings = d.meetings.filter((m) => m.id !== id);
    delete d.chat[id]; demoSave(d);
    idb.del('demoAudio', id).catch(() => {});
  },
  async uploadAudio(id, blob, ext, mime) {
    await idb.put('demoAudio', { id, blob, mime });
    return demoApi.updateMeeting(id, { audio_path: 'local:' + id });
  },
  async audioUrl(m) {
    const rec = await idb.get('demoAudio', m.id);
    return rec ? URL.createObjectURL(rec.blob) : null;
  },
  async startTranscription(id) {
    const d = demoLoad();
    const m = d.meetings.find((x) => x.id === id);
    if (!m) return;
    m.status = 'transcribing'; demoSave(d);
    setTimeout(() => {
      const d2 = demoLoad();
      const m2 = d2.meetings.find((x) => x.id === id);
      if (m2 && m2.status === 'transcribing') { m2.status = 'summarizing'; demoSave(d2); }
      setTimeout(() => {
        const d3 = demoLoad();
        const m3 = d3.meetings.find((x) => x.id === id);
        if (m3) { demoFinishTranscription(d3, m3); demoSave(d3); }
        refreshIfRelevant(id);
      }, 2500);
      refreshIfRelevant(id);
    }, 4000);
  },
  async aiPrep(input) {
    return {
      agenda: [
        'Apertura y repaso del objetivo (2 min)',
        `Tema central: ${input.objective.slice(0, 80)} (15 min)`,
        'Asignación de responsables y fechas (8 min)',
        'Acuerdos y cierre (5 min)',
      ],
      expected: ['Cada punto con un responsable claro', 'Fechas límite acordadas por todos'],
      consejos: ['Cierra cada tema con un acuerdo explícito antes de pasar al siguiente.', DEMO_NOTE],
    };
  },
  async aiChat(meeting, messages) {
    const q = messages[messages.length - 1]?.content || '';
    const t = meeting.summary;
    if (t) {
      return `(${'Respuesta simulada'} — en modo nube, Claude responde con la transcripción real)\n\nSobre "${q.slice(0, 60)}": según el acta, los acuerdos fueron:\n- ${t.acuerdos.join('\n- ')}\n\n${DEMO_NOTE}`;
    }
    return 'Esta reunión aún no tiene transcripción. ' + DEMO_NOTE;
  },
  async aiResummarize(meeting, speakers) {
    await demoApi.updateMeeting(meeting.id, { speakers });
    return (await demoApi.getMeeting(meeting.id)).summary;
  },
  async listChat(meetingId) { return demoLoad().chat[meetingId] || []; },
  async addChat(meetingId, role, content) {
    const d = demoLoad();
    (d.chat[meetingId] = d.chat[meetingId] || []).push({ id: uuid(), role, content, created_at: new Date().toISOString(), user_name: role === 'user' ? d.user.name : 'Acta' });
    demoSave(d);
  },
  async myTeams() { return demoLoad().teams; },
  async createTeam() { toast('En modo demo ya tienes un equipo de ejemplo'); return null; },
  async joinTeam() { toast('Unirse a equipos requiere el modo nube'); return null; },
  async teamMembers(teamId) { return (demoLoad().teams.find((t) => t.id === teamId) || {}).members || []; },
  async updateName(name) { const d = demoLoad(); d.user.name = name; demoSave(d); state.user = d.user; },
  async signOut() { /* volver a auth */ },
};

function demoFinishTranscription(d, m) {
  m.status = 'ready';
  m.duration_secs = m.duration_secs || 32;
  m.transcript = m.transcript || {
    language: 'es',
    utterances: [
      { s: 'A', t0: 0, t1: 9000, text: '(Transcripción simulada del modo demo.) Aquí aparecería, palabra por palabra, todo lo que se dijo en tu grabación.' },
      { s: 'B', t0: 9500, t1: 20000, text: 'Cada intervención viene separada por hablante y con su marca de tiempo, lista para saltar al audio.' },
      { s: 'A', t0: 20500, t1: 32000, text: 'Al conectar Supabase con AssemblyAI y Claude, esto se genera de verdad con tu audio en español o inglés.' },
    ],
  };
  m.speakers = m.speakers || { A: 'Hablante A', B: 'Hablante B' };
  m.summary = m.summary || {
    resumen: 'Resumen simulado (modo demo). Al conectar la nube, Claude genera aquí el acta real: de qué se habló, qué se acordó y qué tareas quedaron.',
    temas: ['Demostración de Acta'],
    acuerdos: ['Configurar Supabase siguiendo SETUP.md para activar la IA real.'],
    tareas: [{ texto: 'Conectar Supabase y las llaves de AssemblyAI y Claude', responsable: 'Tú', fecha: null, hecha: false }],
    pendientes: [],
    comparacion: null,
  };
}

/* ============================================================
   CAPA DE DATOS · nube (Supabase)
   ============================================================ */
const LIST_COLS = 'id, owner, team_id, shared, title, status, scheduled_at, created_at, duration_secs, source, error, summary';

const cloudApi = {
  async init() {
    const { data: { session } } = await supa.auth.getSession();
    if (!session) return false;
    const u = session.user;
    let name = u.user_metadata?.name || '';
    const { data: prof } = await supa.from('profiles').select('name').eq('id', u.id).maybeSingle();
    if (prof) name = prof.name || name;
    else await supa.from('profiles').insert({ id: u.id, name: name || u.email.split('@')[0] }).then(() => {});
    state.user = { id: u.id, email: u.email, name: name || u.email.split('@')[0] };
    return true;
  },
  async listMeetings() {
    const { data, error } = await supa.from('meetings').select(LIST_COLS).order('created_at', { ascending: false }).limit(200);
    if (error) { toast('Error cargando reuniones: ' + error.message); return []; }
    return data;
  },
  async getMeeting(id) {
    const { data, error } = await supa.from('meetings').select('*').eq('id', id).single();
    if (error) { toast('No se pudo abrir la reunión'); return null; }
    return data;
  },
  async createMeeting(obj) {
    const row = { id: uuid(), owner: state.user.id, ...obj };
    const { data, error } = await supa.from('meetings').insert(row).select().single();
    if (error) { toast('Error al crear la reunión: ' + error.message); return null; }
    return data;
  },
  async updateMeeting(id, patch) {
    const { data, error } = await supa.from('meetings').update(patch).eq('id', id).select().maybeSingle();
    if (error) toast('Error al guardar: ' + error.message);
    return data;
  },
  async deleteMeeting(id) {
    const m = state.meetings.find((x) => x.id === id) || state.current;
    if (m?.audio_path) await supa.storage.from('audios').remove([m.audio_path]).catch(() => {});
    const { error } = await supa.from('meetings').delete().eq('id', id);
    if (error) toast('Error al borrar: ' + error.message);
  },
  async uploadAudio(id, blob, ext, mime) {
    const path = `${id}/audio.${ext}`;
    const { error } = await supa.storage.from('audios').upload(path, blob, { contentType: mime, upsert: true });
    if (error) throw new Error('Subida fallida: ' + error.message);
    return cloudApi.updateMeeting(id, { audio_path: path });
  },
  async audioUrl(m) {
    if (!m.audio_path) return null;
    const hit = state.audioUrlCache[m.id];
    if (hit && hit.expires > Date.now()) return hit.url;
    const { data, error } = await supa.storage.from('audios').createSignedUrl(m.audio_path, 3600);
    if (error || !data) return null;
    state.audioUrlCache[m.id] = { url: data.signedUrl, expires: Date.now() + 3300e3 };
    return data.signedUrl;
  },
  async startTranscription(id) {
    const { data, error } = await supa.functions.invoke('transcribe', { body: { meeting_id: id } });
    if (error || data?.error) throw new Error(data?.error || error.message);
  },
  async aiPrep(input) {
    const { data, error } = await supa.functions.invoke('ai', { body: { mode: 'prep', ...input } });
    if (error || data?.error) throw new Error(data?.error || error.message);
    return data.result;
  },
  async aiChat(meeting, messages) {
    const { data, error } = await supa.functions.invoke('ai', { body: { mode: 'chat', meeting_id: meeting.id, messages } });
    if (error || data?.error) throw new Error(data?.error || error.message);
    return data.result;
  },
  async aiResummarize(meeting, speakers) {
    const { data, error } = await supa.functions.invoke('ai', { body: { mode: 'resummarize', meeting_id: meeting.id, speakers } });
    if (error || data?.error) throw new Error(data?.error || error.message);
    return data.result;
  },
  async listChat(meetingId) {
    const { data } = await supa.from('chat_messages').select('*').eq('meeting_id', meetingId).order('created_at');
    return data || [];
  },
  async addChat(meetingId, role, content) {
    await supa.from('chat_messages').insert({ meeting_id: meetingId, user_id: state.user.id, role, content });
  },
  async myTeams() {
    const { data, error } = await supa.from('team_members').select('role, teams(id, name, invite_code, owner)').eq('user_id', state.user.id);
    if (error || !data) return [];
    return data.filter((r) => r.teams).map((r) => ({ ...r.teams, role: r.role }));
  },
  async createTeam(name) {
    const { data: team, error } = await supa.from('teams').insert({ name, owner: state.user.id }).select().single();
    if (error) { toast('Error al crear el equipo: ' + error.message); return null; }
    await supa.from('team_members').insert({ team_id: team.id, user_id: state.user.id, role: 'owner' });
    return team;
  },
  async joinTeam(code) {
    const { data, error } = await supa.rpc('join_team_with_code', { code });
    if (error) { toast(error.message.includes('válido') ? 'Código no válido' : 'Error: ' + error.message); return null; }
    return data;
  },
  async teamMembers(teamId) {
    const { data: rows } = await supa.from('team_members').select('user_id, role').eq('team_id', teamId);
    if (!rows?.length) return [];
    const { data: profs } = await supa.from('profiles').select('id, name').in('id', rows.map((r) => r.user_id));
    const nameOf = Object.fromEntries((profs || []).map((p) => [p.id, p.name]));
    return rows.map((r) => ({ user_id: r.user_id, role: r.role, name: nameOf[r.user_id] || 'Miembro' }));
  },
  async updateName(name) {
    await supa.from('profiles').upsert({ id: state.user.id, name });
    state.user.name = name;
  },
  async signOut() { await supa.auth.signOut(); },
};

const api = () => (state.mode === 'cloud' ? cloudApi : demoApi);

/* ============================================================
   NAVEGACIÓN
   ============================================================ */
const VIEWS = ['home', 'tasks', 'team', 'settings', 'plan', 'record', 'meeting'];
const TAB_VIEWS = ['home', 'tasks', 'team', 'settings'];
const TITLES = { home: 'Acta', tasks: 'Tareas', team: 'Equipo', settings: 'Ajustes', plan: 'Planificar reunión', record: 'Grabadora', meeting: 'Reunión' };

function render(view) {
  VIEWS.forEach((v) => { $(`#view-${v}`).hidden = v !== view; });
  $('#tabbar').style.display = TAB_VIEWS.includes(view) ? '' : 'none';
  $$('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $('#top-back').hidden = TAB_VIEWS.includes(view);
  $('#top-title').textContent = view === 'meeting' && state.current ? state.current.title : TITLES[view];
  const act = $('#top-action'); act.hidden = true; act.onclick = null;
  if (view === 'meeting' && state.current && state.current.owner === state.user?.id) {
    act.hidden = false; act.textContent = '⋯';
    act.onclick = meetingMenu;
  }
  state.view = view;
}

function showTab(view) {
  state.stack = [];
  render(view);
  if (view === 'home') renderHome();
  if (view === 'tasks') renderTasks();
  if (view === 'team') renderTeam();
  if (view === 'settings') renderSettings();
}

function push(view) { state.stack.push(state.view); render(view); }
function back() {
  if (recState.active) { toast('Detén la grabación antes de salir'); return; }
  const prev = state.stack.pop() || 'home';
  if (TAB_VIEWS.includes(prev)) showTab(prev); else render(prev);
  if (prev === 'home') renderHome();
  stopMeetingPoll();
}
$('#top-back').onclick = back;
$$('#tabbar button').forEach((b) => { b.onclick = () => showTab(b.dataset.view); });

/* ============================================================
   MODALES
   ============================================================ */
function openModal(html) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-back"><div class="modal"><div class="drag"></div>${html}</div></div>`;
  root.querySelector('.modal-back').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeModal(); });
  return root;
}
function closeModal() { $('#modal-root').innerHTML = ''; }

/* ============================================================
   AUTENTICACIÓN
   ============================================================ */
let authMode = 'login';

function showAuth(msg, kind) {
  $('#view-auth').hidden = false;
  $('#app-shell').hidden = true;
  $('#auth-banner').innerHTML = msg ? `<div class="banner ${kind || 'info'}">${msg}</div>` : '';
  $('#auth-config-note').textContent = CLOUD_READY ? '' :
    'Aún no hay proyecto Supabase configurado (config.js): solo está disponible el modo demo.';
  $('#auth-submit').disabled = !CLOUD_READY;
}

$('#auth-toggle').onclick = (e) => {
  e.preventDefault();
  authMode = authMode === 'login' ? 'signup' : 'login';
  $('#auth-name-field').hidden = authMode === 'login';
  $('#auth-submit').textContent = authMode === 'login' ? 'Entrar' : 'Crear cuenta';
  $('#auth-alt-text').textContent = authMode === 'login' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?';
  $('#auth-toggle').textContent = authMode === 'login' ? 'Crear cuenta' : 'Entrar';
};

$('#auth-submit').onclick = async () => {
  const email = $('#auth-email').value.trim();
  const pass = $('#auth-pass').value;
  if (!email || !pass) { toast('Escribe correo y contraseña'); return; }
  $('#auth-submit').disabled = true;
  try {
    if (authMode === 'signup') {
      const name = $('#auth-name').value.trim() || email.split('@')[0];
      const { data, error } = await supa.auth.signUp({ email, password: pass, options: { data: { name } } });
      if (error) throw error;
      if (!data.session) { showAuth('Cuenta creada. Revisa tu correo para confirmarla y luego entra.', 'info'); return; }
    } else {
      const { error } = await supa.auth.signInWithPassword({ email, password: pass });
      if (error) throw error;
    }
    await enterApp('cloud');
  } catch (e) {
    showAuth(e.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : 'Error: ' + e.message, 'err');
  } finally { $('#auth-submit').disabled = !CLOUD_READY; }
};

$('#auth-demo').onclick = () => enterApp('demo');

async function enterApp(mode) {
  state.mode = mode;
  localStorage.setItem('acta_mode', mode);
  await api().init();
  $('#view-auth').hidden = true;
  $('#app-shell').hidden = false;
  state.teams = await api().myTeams();
  showTab('home');
  checkRecovery();
}

/* ============================================================
   INICIO · lista de reuniones
   ============================================================ */
async function renderHome() {
  const list = $('#home-list');
  state.meetings = await api().listMeetings();
  const banner = $('#home-banner');
  banner.innerHTML = state.mode === 'demo'
    ? `<div class="banner warn">${DEMO_NOTE}</div>` : '';

  const planned = state.meetings.filter((m) => m.status === 'planned');
  const rest = state.meetings.filter((m) => m.status !== 'planned');

  if (!state.meetings.length) {
    list.innerHTML = `<div class="empty"><div class="big">🎙️</div>
      <p><strong>Sin reuniones todavía</strong></p>
      <p class="muted">Graba tu primera reunión, planifícala con IA<br/>o sube un audio para transcribirlo.</p></div>`;
    return;
  }

  const card = (m) => {
    const chip = `<span class="chip status-${m.status}">${PROCESSING.includes(m.status) ? '<span class="spin"></span> ' : ''}${STATUS_LABEL[m.status] || m.status}</span>`;
    const shared = m.shared ? '<span class="chip">👥 equipo</span>' : '';
    const nTasks = m.summary?.tareas?.length ? `<span class="chip">☑️ ${m.summary.tareas.filter(t=>!t.hecha).length} tareas</span>` : '';
    const when = m.status === 'planned' && m.scheduled_at ? fmtDate(m.scheduled_at) : fmtDate(m.created_at);
    return `<div class="card meeting-card" data-id="${m.id}">
      <div class="row1"><h3>${esc(m.title)}</h3></div>
      <div class="meta">${chip}${shared}${nTasks}
        <span class="muted small">${when}${m.duration_secs ? ' · ' + fmtDur(m.duration_secs) : ''}</span>
      </div>
      ${m.status === 'error' ? `<p class="muted small" style="color:var(--danger)">${esc(m.error || 'Error en el procesamiento')}</p>` : ''}
    </div>`;
  };

  list.innerHTML =
    (planned.length ? `<div class="section-title">Planificadas</div>` + planned.map(card).join('') : '') +
    (rest.length ? `<div class="section-title">Grabaciones</div>` + rest.map(card).join('') : '');

  $$('#home-list .meeting-card').forEach((el) => {
    el.onclick = () => openMeeting(el.dataset.id);
  });

  scheduleHomePoll();
}

let homePollTimer = null;
function scheduleHomePoll() {
  clearTimeout(homePollTimer);
  if (state.view === 'home' && state.meetings.some((m) => PROCESSING.includes(m.status))) {
    homePollTimer = setTimeout(renderHome, 6000);
  }
}
function refreshIfRelevant(meetingId) {
  if (state.view === 'home') renderHome();
  if (state.view === 'meeting' && state.current?.id === meetingId) openMeeting(meetingId, true);
  if (state.view === 'tasks') renderTasks();
}

$('#qa-record').onclick = () => openRecorder();
$('#qa-plan').onclick = () => openPlanner();
$('#qa-upload').onclick = () => $('#upload-input').click();

/* ============================================================
   PLANIFICADOR (con asistente IA)
   ============================================================ */
let planDraft = null; // {agenda:[], expected:[], consejos:[]}

function openPlanner() {
  planDraft = null;
  ['#plan-title', '#plan-when', '#plan-attendees', '#plan-objective', '#plan-notes'].forEach((s) => { $(s).value = ''; });
  $('#plan-ai-result').innerHTML = '';
  push('plan');
}

function editableList(title, items, key) {
  return `<div class="card"><h3>${title}</h3><div id="pl-${key}" style="margin-top:10px">
    ${items.map((it, i) => `<div class="prep-list-item"><input value="${esc(it)}" data-k="${key}" data-i="${i}"/><button class="rm" data-k="${key}" data-i="${i}">✕</button></div>`).join('')}
  </div><button class="btn secondary sm" data-add="${key}">+ Añadir punto</button></div>`;
}

function renderPlanDraft() {
  const box = $('#plan-ai-result');
  if (!planDraft) { box.innerHTML = ''; return; }
  box.innerHTML =
    editableList('📋 Agenda propuesta', planDraft.agenda, 'agenda') +
    editableList('🎯 Resultados esperados', planDraft.expected, 'expected') +
    (planDraft.consejos?.length ? `<div class="card"><h3>💡 Consejos para dirigirla</h3><ul class="sum-list">${planDraft.consejos.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>` : '');
  box.querySelectorAll('input[data-k]').forEach((inp) => {
    inp.onchange = () => { planDraft[inp.dataset.k][+inp.dataset.i] = inp.value; };
  });
  box.querySelectorAll('button.rm').forEach((b) => {
    b.onclick = () => { planDraft[b.dataset.k].splice(+b.dataset.i, 1); renderPlanDraft(); };
  });
  box.querySelectorAll('button[data-add]').forEach((b) => {
    b.onclick = () => { planDraft[b.dataset.add].push(''); renderPlanDraft(); };
  });
}

$('#plan-ai').onclick = async () => {
  const objective = $('#plan-objective').value.trim();
  if (!objective) { toast('Escribe primero el objetivo de la reunión'); return; }
  const btn = $('#plan-ai');
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Pensando…';
  try {
    const res = await api().aiPrep({
      title: $('#plan-title').value.trim(),
      objective,
      attendees: $('#plan-attendees').value.split(',').map((s) => s.trim()).filter(Boolean),
      notes: $('#plan-notes').value.trim(),
    });
    planDraft = { agenda: res.agenda || [], expected: res.expected || [], consejos: res.consejos || [] };
    renderPlanDraft();
  } catch (e) { toast('Error de la IA: ' + e.message); }
  btn.disabled = false; btn.innerHTML = '✨ Generar agenda y resultados con IA';
};

$('#plan-save').onclick = async () => {
  const title = $('#plan-title').value.trim();
  if (!title) { toast('Ponle un título a la reunión'); return; }
  const when = $('#plan-when').value;
  const m = await api().createMeeting({
    title,
    status: 'planned',
    scheduled_at: when ? new Date(when).toISOString() : null,
    prep: {
      objective: $('#plan-objective').value.trim() || null,
      attendees: $('#plan-attendees').value.split(',').map((s) => s.trim()).filter(Boolean),
      agenda: (planDraft?.agenda || []).filter(Boolean),
      expected: (planDraft?.expected || []).filter(Boolean),
      notes: $('#plan-notes').value.trim() || null,
    },
  });
  if (m) { toast('Reunión planificada'); showTab('home'); }
};

/* ============================================================
   GRABADORA
   ============================================================ */
const recState = {
  active: false, paused: false, sid: null, rec: null, stream: null,
  chunkIdx: 0, startTs: 0, accMs: 0, timerInt: null,
  audioCtx: null, analyser: null, raf: null, mime: '', ext: 'webm',
  wakeLock: null,
};

function pickMime() {
  const candidates = [
    ['audio/mp4', 'm4a'],                    // Safari/iOS
    ['audio/webm;codecs=opus', 'webm'],
    ['audio/webm', 'webm'],
    ['audio/ogg;codecs=opus', 'ogg'],
  ];
  for (const [mime, ext] of candidates) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  }
  return { mime: '', ext: 'webm' };
}

function openRecorder() {
  const sel = $('#rec-link');
  const planned = state.meetings.filter((m) => m.status === 'planned' && m.owner === state.user.id);
  sel.innerHTML = '<option value="">Nueva grabación (sin planificar)</option>' +
    planned.map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join('');
  sel.onchange = () => { $('#rec-title-field').hidden = !!sel.value; };
  $('#rec-title-field').hidden = false;
  $('#rec-title').value = '';
  $('#rec-timer').textContent = '00:00';
  $('#rec-state').textContent = 'Lista para grabar';
  $('#rec-main').textContent = '●';
  $('#rec-pause').hidden = true; $('#rec-stop').hidden = true;
  $('#rec-levels').innerHTML = Array.from({ length: 24 }, () => '<span></span>').join('');
  push('record');
}

$('#rec-main').onclick = async () => {
  if (!recState.active) return startRecording();
  // botón central mientras graba = pausa/reanuda (igual que el lateral)
  togglePause();
};
$('#rec-pause').onclick = () => togglePause();
$('#rec-stop').onclick = () => stopRecording();

async function startRecording() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    });
  } catch (e) {
    toast('No se pudo acceder al micrófono. Revisa los permisos.');
    return;
  }
  const { mime, ext } = pickMime();
  const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  const sid = uuid();
  Object.assign(recState, {
    active: true, paused: false, sid, rec, stream, chunkIdx: 0,
    startTs: Date.now(), accMs: 0, mime: rec.mimeType || mime, ext,
  });
  await idb.put('sessions', {
    id: sid, title: currentRecTitle(), linked: $('#rec-link').value || null,
    startedAt: new Date().toISOString(), mime: recState.mime, ext, finalized: false,
  });

  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) {
      idb.put('chunks', { key: `${sid}:${String(recState.chunkIdx).padStart(6, '0')}`, idx: recState.chunkIdx, blob: e.data });
      recState.chunkIdx++;
    }
  };
  rec.start(5000);

  // medidor de nivel
  try {
    recState.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = recState.audioCtx.createMediaStreamSource(stream);
    recState.analyser = recState.audioCtx.createAnalyser();
    recState.analyser.fftSize = 64;
    src.connect(recState.analyser);
    drawLevels();
  } catch (e) { /* sin medidor */ }

  // evitar que la pantalla se apague
  try { recState.wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) { /* opcional */ }

  $('#rec-state').innerHTML = '<span class="rec-dot"></span>Grabando';
  $('#rec-main').textContent = '⏸';
  $('#rec-stop').hidden = false;
  $('#rec-link').disabled = true; $('#rec-title').disabled = true;
  recState.timerInt = setInterval(updateTimer, 250);
}

function currentRecTitle() {
  const linked = $('#rec-link').value;
  if (linked) {
    const m = state.meetings.find((x) => x.id === linked);
    if (m) return m.title;
  }
  return $('#rec-title').value.trim() || 'Reunión ' + new Date().toLocaleDateString('es');
}

function updateTimer() {
  const ms = recState.accMs + (recState.paused ? 0 : Date.now() - recState.startTs);
  $('#rec-timer').textContent = mmss(ms);
}

function drawLevels() {
  const bars = $$('#rec-levels span');
  const data = new Uint8Array(recState.analyser.frequencyBinCount);
  const loop = () => {
    if (!recState.active) return;
    recState.analyser.getByteFrequencyData(data);
    bars.forEach((b, i) => {
      const v = data[Math.floor(i * data.length / bars.length)] / 255;
      b.style.height = `${8 + v * 54}px`;
    });
    recState.raf = requestAnimationFrame(loop);
  };
  loop();
}

function togglePause() {
  if (!recState.active) return;
  if (recState.paused) {
    recState.rec.resume();
    recState.paused = false;
    recState.startTs = Date.now();
    $('#rec-state').innerHTML = '<span class="rec-dot"></span>Grabando';
    $('#rec-main').textContent = '⏸';
  } else {
    recState.rec.pause();
    recState.paused = true;
    recState.accMs += Date.now() - recState.startTs;
    $('#rec-state').textContent = 'En pausa';
    $('#rec-main').textContent = '●';
  }
}

async function stopRecording() {
  if (!recState.active) return;
  const { rec, stream, sid } = recState;
  const durSecs = Math.round((recState.accMs + (recState.paused ? 0 : Date.now() - recState.startTs)) / 1000);
  $('#rec-state').textContent = 'Guardando…';
  clearInterval(recState.timerInt);
  cancelAnimationFrame(recState.raf);

  await new Promise((res) => {
    rec.onstop = res;
    try { rec.stop(); } catch (e) { res(); }
  });
  stream.getTracks().forEach((t) => t.stop());
  recState.audioCtx?.close().catch(() => {});
  recState.wakeLock?.release().catch(() => {});
  recState.active = false;

  // pequeño margen para que el último ondataavailable persista
  await new Promise((r) => setTimeout(r, 350));
  const chunks = await collectChunks(sid);
  if (!chunks.length) { toast('No se capturó audio'); await deleteSession(sid); back(); return; }
  const blob = new Blob(chunks, { type: recState.mime || 'audio/webm' });
  const linked = $('#rec-link').value || null;

  await finalizeAudio({ blob, ext: recState.ext, mime: recState.mime || 'audio/webm', title: currentRecTitle(), linkedId: linked, durSecs, sid, source: 'recording' });
}

/* Guarda un audio (grabado o recuperado o subido) y lanza la transcripción */
async function finalizeAudio({ blob, ext, mime, title, linkedId, durSecs, sid, source }) {
  let meeting = null;
  try {
    if (linkedId) {
      meeting = await api().updateMeeting(linkedId, { status: 'uploading', duration_secs: durSecs || null, source });
    } else {
      meeting = await api().createMeeting({ title, status: 'uploading', duration_secs: durSecs || null, source });
    }
    if (!meeting) throw new Error('No se pudo crear la reunión');
    toast('Subiendo audio…');
    await api().uploadAudio(meeting.id, blob, ext, mime);
    await api().startTranscription(meeting.id);
    if (sid) await deleteSession(sid);
    toast('Audio guardado. Transcribiendo…');
    state.stack = [];
    showTab('home');
    openMeeting(meeting.id);
  } catch (e) {
    if (meeting) await api().updateMeeting(meeting.id, { status: 'error', error: String(e.message || e) });
    toast('Error: ' + (e.message || e));
    // los chunks quedan en el dispositivo: se ofrecerá recuperar
    state.stack = []; showTab('home');
  }
}

/* ---- recuperación de grabaciones interrumpidas ---- */
async function checkRecovery() {
  const sessions = (await idb.all('sessions')).filter((s) => !s.finalized);
  if (!sessions.length) return;
  const s = sessions[0];
  const chunks = await collectChunks(s.id);
  if (!chunks.length) { await deleteSession(s.id); return checkRecovery(); }
  const mins = Math.round(chunks.length * 5 / 60);
  openModal(`
    <h2>🎙️ Grabación sin guardar</h2>
    <p class="muted">Se encontró una grabación interrumpida de <strong>${esc(s.title)}</strong>
    (~${mins || '<1'} min, ${fmtDate(s.startedAt)}). ¿Qué quieres hacer?</p>
    <button class="btn block" id="rc-save" style="margin-bottom:10px">Guardar y transcribir</button>
    <button class="btn danger block" id="rc-discard">Descartarla</button>`);
  $('#rc-save').onclick = async () => {
    closeModal();
    const blob = new Blob(chunks, { type: s.mime || 'audio/webm' });
    await finalizeAudio({ blob, ext: s.ext || 'webm', mime: s.mime || 'audio/webm', title: s.title, linkedId: s.linked, durSecs: chunks.length * 5, sid: s.id, source: 'recording' });
  };
  $('#rc-discard').onclick = async () => { await deleteSession(s.id); closeModal(); toast('Grabación descartada'); };
}

/* ============================================================
   SUBIR AUDIO
   ============================================================ */
$('#upload-input').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const defTitle = file.name.replace(/\.[^.]+$/, '');
  openModal(`
    <h2>⬆️ Subir audio</h2>
    <p class="muted">${esc(file.name)} · ${(file.size / 1048576).toFixed(1)} MB</p>
    <div class="field"><label>Título de la reunión</label>
      <input id="up-title" value="${esc(defTitle)}" /></div>
    <button class="btn block" id="up-go">Subir y transcribir</button>`);
  $('#up-go').onclick = async () => {
    const title = $('#up-title').value.trim() || defTitle;
    closeModal();
    const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
    await finalizeAudio({ blob: file, ext, mime: file.type || 'audio/mpeg', title, linkedId: null, durSecs: null, sid: null, source: 'upload' });
  };
};

/* ============================================================
   DETALLE DE REUNIÓN
   ============================================================ */
async function openMeeting(id, silent) {
  const m = await api().getMeeting(id);
  if (!m) return;
  state.current = m;
  if (!silent || state.view !== 'meeting') {
    state.currentTab = m.status === 'planned' ? 'prep' : 'resumen';
    state.chat = await api().listChat(id);
    if (state.view !== 'meeting') push('meeting');
  }
  render('meeting');
  renderMeeting();
  scheduleMeetingPoll();
}

let meetingPollTimer = null;
function scheduleMeetingPoll() {
  clearTimeout(meetingPollTimer);
  if (state.view === 'meeting' && state.current && PROCESSING.includes(state.current.status)) {
    meetingPollTimer = setTimeout(() => openMeeting(state.current.id, true), 5000);
  }
}
function stopMeetingPoll() { clearTimeout(meetingPollTimer); }

async function renderMeeting() {
  const m = state.current;
  // estado
  const st = $('#mt-status');
  if (PROCESSING.includes(m.status)) {
    st.innerHTML = `<div class="banner info"><span class="spin"></span> ${STATUS_LABEL[m.status]} — puedes salir; el proceso sigue en la nube y la app se actualizará sola.</div>`;
  } else if (m.status === 'error') {
    st.innerHTML = `<div class="banner err">⚠️ ${esc(m.error || 'Error en el procesamiento')}
      ${m.owner === state.user.id && m.audio_path ? '<br/><button class="btn sm danger" id="mt-retry" style="margin-top:8px">Reintentar transcripción</button>' : ''}</div>`;
    $('#mt-retry') && ($('#mt-retry').onclick = async () => {
      try { await api().startTranscription(m.id); toast('Reintentando…'); openMeeting(m.id, true); }
      catch (e) { toast('Error: ' + e.message); }
    });
  } else if (m.status === 'ready' && m.error) {
    st.innerHTML = `<div class="banner warn">${esc(m.error)}</div>`;
  } else if (m.status === 'planned') {
    st.innerHTML = `<div class="banner info">🧭 Reunión planificada${m.scheduled_at ? ' para ' + fmtDate(m.scheduled_at) : ''}. Cuando llegue el momento, grábala desde aquí.
      <br/><button class="btn sm" id="mt-rec-now" style="margin-top:8px">🎙️ Grabar esta reunión</button></div>`;
    $('#mt-rec-now').onclick = () => {
      openRecorder();
      $('#rec-link').value = m.id;
      $('#rec-link').onchange();
    };
  } else st.innerHTML = '';

  // reproductor
  const playerBox = $('#mt-player');
  if (m.audio_path) {
    const url = await api().audioUrl(m);
    if (url) { playerBox.hidden = false; const a = $('#mt-audio'); if (a.src !== url) a.src = url; }
    else playerBox.hidden = true;
  } else playerBox.hidden = true;

  // pestañas
  $$('#mt-tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === state.currentTab);
    b.onclick = () => { state.currentTab = b.dataset.tab; renderMeeting(); };
  });

  const body = $('#mt-body');
  const tab = state.currentTab;
  if (tab === 'resumen') renderSummaryTab(body, m);
  if (tab === 'transcripcion') renderTranscriptTab(body, m);
  if (tab === 'chat') renderChatTab(body, m);
  if (tab === 'prep') renderPrepTab(body, m);
}

/* ---- pestaña resumen ---- */
function renderSummaryTab(body, m) {
  const s = m.summary;
  if (!s) {
    body.innerHTML = `<div class="empty"><div class="big">📝</div><p class="muted">${
      m.status === 'planned' ? 'Aún no hay grabación: el acta aparecerá aquí después de la reunión.'
      : PROCESSING.includes(m.status) ? 'El acta se está generando…' : 'Sin resumen disponible.'}</p></div>`;
    return;
  }
  const isOwner = m.owner === state.user.id;
  const list = (arr) => arr?.length ? `<ul class="sum-list">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted small">Ninguno.</p>';
  body.innerHTML = `
    <div class="card"><h3>Resumen</h3><p style="white-space:pre-wrap;font-size:14.5px">${esc(s.resumen || '')}</p>
      ${s.temas?.length ? `<div style="margin-top:8px">${s.temas.map((t) => `<span class="chip" style="margin:2px">${esc(t)}</span>`).join('')}</div>` : ''}
    </div>
    ${s.comparacion ? `<div class="card"><h3>🎯 Contra lo planificado</h3><p class="muted" style="font-size:14px">${esc(s.comparacion)}</p></div>` : ''}
    <div class="card"><h3>🤝 Acuerdos</h3>${list(s.acuerdos)}</div>
    <div class="card"><h3>☑️ Tareas</h3><div id="sum-tasks">${
      s.tareas?.length ? s.tareas.map((t, i) => `
        <div class="task-line ${t.hecha ? 'done' : ''}">
          <input type="checkbox" data-i="${i}" ${t.hecha ? 'checked' : ''} ${isOwner ? '' : 'disabled'} />
          <div class="tx">${esc(t.texto)}<br/><span class="who">${esc(t.responsable || 'Sin responsable')}${t.fecha ? ' · ' + esc(t.fecha) : ''}</span></div>
        </div>`).join('') : '<p class="muted small">No se detectaron tareas.</p>'
    }</div></div>
    <div class="card"><h3>⏳ Quedó pendiente</h3>${list(s.pendientes)}</div>
    ${isOwner && m.transcript ? '<button class="btn secondary block" id="sum-regen">↻ Regenerar acta con IA</button>' : ''}`;

  body.querySelectorAll('#sum-tasks input[type="checkbox"]').forEach((cb) => {
    cb.onchange = async () => {
      const s2 = structuredClone(m.summary);
      s2.tareas[+cb.dataset.i].hecha = cb.checked;
      m.summary = s2;
      await api().updateMeeting(m.id, { summary: s2 });
      renderSummaryTab(body, m);
    };
  });
  const regen = body.querySelector('#sum-regen');
  if (regen) regen.onclick = async () => {
    regen.disabled = true; regen.innerHTML = '<span class="spin"></span> Regenerando…';
    try {
      m.summary = await api().aiResummarize(m, m.speakers);
      toast('Acta regenerada');
    } catch (e) { toast('Error: ' + e.message); }
    renderMeeting();
  };
}

/* ---- pestaña transcripción ---- */
function renderTranscriptTab(body, m) {
  const t = m.transcript;
  if (!t?.utterances?.length) {
    body.innerHTML = `<div class="empty"><div class="big">🗒️</div><p class="muted">${
      PROCESSING.includes(m.status) ? 'Transcribiendo el audio…' : 'Aún no hay transcripción.'}</p></div>`;
    return;
  }
  const isOwner = m.owner === state.user.id;
  const nameOf = (sp) => m.speakers?.[sp] || `Hablante ${sp}`;
  body.innerHTML = `
    ${isOwner ? '<button class="btn secondary sm" id="tr-rename" style="margin-bottom:12px">✏️ Renombrar hablantes</button>' : ''}
    <div class="card" style="padding:8px 14px">${t.utterances.map((u) => `
      <div class="utt" data-t="${u.t0}">
        <div class="who"><span class="nm spk-${esc(u.s)}">${esc(nameOf(u.s))}</span><span class="tm">${mmss(u.t0)}</span></div>
        <p>${esc(u.text)}</p>
      </div>`).join('')}
    </div>`;
  body.querySelectorAll('.utt').forEach((el) => {
    el.onclick = () => seekAudio(+el.dataset.t);
  });
  const rn = body.querySelector('#tr-rename');
  if (rn) rn.onclick = () => renameSpeakers(m);
}

function seekAudio(ms) {
  const a = $('#mt-audio');
  if (!a.src) { toast('El audio no está disponible'); return; }
  a.currentTime = ms / 1000;
  a.play().catch(() => {});
}

function renameSpeakers(m) {
  const speakers = [...new Set(m.transcript.utterances.map((u) => u.s))];
  openModal(`
    <h2>✏️ ¿Quién es quién?</h2>
    <p class="muted">Ponles nombre a los hablantes detectados. La transcripción y el acta usarán estos nombres.</p>
    ${speakers.map((sp) => `<div class="field"><label>Hablante ${esc(sp)}</label>
      <input data-sp="${esc(sp)}" value="${esc(m.speakers?.[sp] || '')}" placeholder="Nombre" /></div>`).join('')}
    <button class="btn block" id="rn-save">Guardar</button>
    <button class="btn gold block" id="rn-save-regen" style="margin-top:10px">Guardar y regenerar el acta</button>`);
  const collect = () => {
    const map = { ...(m.speakers || {}) };
    $$('#modal-root input[data-sp]').forEach((inp) => {
      const v = inp.value.trim();
      if (v) map[inp.dataset.sp] = v; else delete map[inp.dataset.sp];
    });
    return map;
  };
  $('#rn-save').onclick = async () => {
    m.speakers = collect();
    await api().updateMeeting(m.id, { speakers: m.speakers });
    closeModal(); renderMeeting(); toast('Hablantes actualizados');
  };
  $('#rn-save-regen').onclick = async () => {
    const map = collect();
    closeModal(); toast('Regenerando el acta…');
    try {
      m.speakers = map;
      m.summary = await api().aiResummarize(m, map);
      toast('Acta regenerada con los nombres');
    } catch (e) { toast('Error: ' + e.message); }
    renderMeeting();
  };
}

/* ---- pestaña chat ---- */
const CHAT_SUGGESTIONS = [
  '¿De qué fue esta reunión?',
  '¿Qué acordamos exactamente?',
  '¿Qué tareas quedaron y de quién?',
  '¿Qué quedó sin resolver?',
];

function renderChatTab(body, m) {
  if (!m.transcript) {
    body.innerHTML = `<div class="empty"><div class="big">💬</div><p class="muted">El chat se activa cuando la reunión está transcrita.</p></div>`;
    return;
  }
  const cite = (text) => esc(text).replace(/\[(\d{1,2}:\d{2})\]/g, (_, t) => `<span class="cite" data-t="${t}">[${t}]</span>`);
  body.innerHTML = `
    <div class="chat-log" id="chat-log">${
      state.chat.length ? state.chat.map((msg) => `
        <div class="msg ${msg.role}">${msg.role === 'assistant' ? cite(msg.content) : esc(msg.content)}</div>`).join('')
      : '<p class="muted" style="text-align:center;padding:16px">Pregúntale lo que quieras a esta reunión.</p>'}
    </div>
    <div class="chat-sugs">${CHAT_SUGGESTIONS.map((s) => `<button>${s}</button>`).join('')}</div>
    <div class="chat-input">
      <input id="chat-q" placeholder="Escribe tu pregunta…" autocomplete="off" />
      <button class="btn" id="chat-send" style="border-radius:999px">➤</button>
    </div>`;
  const send = async (q) => {
    q = (q || $('#chat-q').value).trim();
    if (!q) return;
    $('#chat-q').value = '';
    state.chat.push({ role: 'user', content: q });
    await api().addChat(m.id, 'user', q);
    renderChatTab(body, m);
    const log = $('#chat-log');
    log.insertAdjacentHTML('beforeend', '<div class="msg assistant"><span class="spin"></span> Pensando…</div>');
    log.lastElementChild.scrollIntoView({ block: 'end' });
    try {
      const history = state.chat.map((c) => ({ role: c.role, content: c.content }));
      const answer = await api().aiChat(m, history);
      state.chat.push({ role: 'assistant', content: answer });
      await api().addChat(m.id, 'assistant', answer);
    } catch (e) {
      state.chat.push({ role: 'assistant', content: '⚠️ Error de la IA: ' + e.message });
    }
    renderChatTab(body, m);
    $('#chat-log').lastElementChild?.scrollIntoView({ block: 'end' });
  };
  $('#chat-send').onclick = () => send();
  $('#chat-q').onkeydown = (e) => { if (e.key === 'Enter') send(); };
  body.querySelectorAll('.chat-sugs button').forEach((b) => { b.onclick = () => send(b.textContent); });
  body.querySelectorAll('.cite').forEach((c) => {
    c.onclick = () => {
      const [mm, ss] = c.dataset.t.split(':').map(Number);
      seekAudio((mm * 60 + ss) * 1000);
    };
  });
  $('#chat-log').lastElementChild?.scrollIntoView({ block: 'end' });
}

/* ---- pestaña preparación ---- */
function renderPrepTab(body, m) {
  const p = m.prep;
  if (!p || (!p.objective && !p.agenda?.length && !p.expected?.length)) {
    body.innerHTML = `<div class="empty"><div class="big">🧭</div>
      <p class="muted">Esta reunión no se preparó con anticipación.<br/>
      Las próximas puedes planificarlas con IA desde el inicio:<br/>objetivo → agenda → resultados esperados.</p></div>`;
    return;
  }
  const list = (arr) => arr?.length ? `<ul class="sum-list">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted small">—</p>';
  body.innerHTML = `
    ${p.objective ? `<div class="card"><h3>🎯 Objetivo</h3><p style="font-size:14.5px">${esc(p.objective)}</p></div>` : ''}
    ${p.attendees?.length ? `<div class="card"><h3>👥 Asistentes</h3><div style="margin-top:6px">${p.attendees.map((a) => `<span class="chip" style="margin:2px">${esc(a)}</span>`).join('')}</div></div>` : ''}
    <div class="card"><h3>📋 Agenda planificada</h3>${list(p.agenda)}</div>
    <div class="card"><h3>✅ Resultados esperados</h3>${list(p.expected)}</div>
    ${p.notes ? `<div class="card"><h3>🗒️ Contexto</h3><p class="muted" style="font-size:14px">${esc(p.notes)}</p></div>` : ''}`;
}

/* ---- menú ⋯ de la reunión ---- */
function meetingMenu() {
  const m = state.current;
  const hasTeam = state.teams.length > 0;
  openModal(`
    <h2>${esc(m.title)}</h2>
    <div class="field"><label>Título</label><input id="mm-title" value="${esc(m.title)}" /></div>
    ${hasTeam ? `
      <div class="field"><label>Compartir con el equipo</label>
        <select id="mm-share">
          <option value="">Privada (solo tú)</option>
          ${state.teams.map((t) => `<option value="${t.id}" ${m.shared && m.team_id === t.id ? 'selected' : ''}>👥 ${esc(t.name)}</option>`).join('')}
        </select></div>`
      : '<p class="muted small">Crea un equipo en la pestaña Equipo para compartir reuniones.</p>'}
    <button class="btn block" id="mm-save">Guardar</button>
    <button class="btn danger block" id="mm-delete" style="margin-top:10px">🗑️ Borrar reunión</button>`);
  $('#mm-save').onclick = async () => {
    const patch = { title: $('#mm-title').value.trim() || m.title };
    if (hasTeam) {
      const teamId = $('#mm-share').value;
      patch.shared = !!teamId;
      patch.team_id = teamId || m.team_id;
    }
    Object.assign(m, patch);
    await api().updateMeeting(m.id, patch);
    closeModal(); render('meeting'); renderMeeting(); toast('Guardado');
  };
  $('#mm-delete').onclick = async () => {
    if (!confirm('¿Borrar esta reunión, su audio y su acta? Esta acción no se puede deshacer.')) return;
    await api().deleteMeeting(m.id);
    closeModal(); toast('Reunión borrada');
    state.stack = []; showTab('home');
  };
}

/* ============================================================
   TAREAS (agregadas de todas las reuniones)
   ============================================================ */
async function renderTasks() {
  const box = $('#tasks-list');
  state.meetings = await api().listMeetings();
  const withTasks = state.meetings.filter((m) => m.summary?.tareas?.length);
  if (!withTasks.length) {
    box.innerHTML = `<div class="empty"><div class="big">☑️</div>
      <p><strong>Sin tareas todavía</strong></p>
      <p class="muted">Cuando la IA detecte tareas en tus reuniones,<br/>aparecerán todas aquí.</p></div>`;
    return;
  }
  box.innerHTML = withTasks.map((m) => `
    <div class="section-title">${esc(m.title)} <span class="muted" style="text-transform:none;font-weight:400">· ${fmtDate(m.created_at)}</span></div>
    <div class="card">${m.summary.tareas.map((t, i) => `
      <div class="task-line ${t.hecha ? 'done' : ''}">
        <input type="checkbox" data-m="${m.id}" data-i="${i}" ${t.hecha ? 'checked' : ''} ${m.owner === state.user.id ? '' : 'disabled'} />
        <div class="tx">${esc(t.texto)}<br/><span class="who">${esc(t.responsable || 'Sin responsable')}${t.fecha ? ' · ' + esc(t.fecha) : ''}</span></div>
      </div>`).join('')}
    </div>`).join('');
  box.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.onchange = async () => {
      const m = state.meetings.find((x) => x.id === cb.dataset.m);
      const s2 = structuredClone(m.summary);
      s2.tareas[+cb.dataset.i].hecha = cb.checked;
      m.summary = s2;
      await api().updateMeeting(m.id, { summary: s2 });
      renderTasks();
    };
  });
}

/* ============================================================
   EQUIPO
   ============================================================ */
async function renderTeam() {
  const box = $('#team-content');
  state.teams = await api().myTeams();
  if (!state.teams.length) {
    box.innerHTML = `
      <div class="empty" style="padding-bottom:10px"><div class="big">👥</div>
        <p><strong>Trabaja en equipo</strong></p>
        <p class="muted">Crea un equipo para compartir reuniones, actas y tareas,<br/>o únete al equipo de alguien más con su código.</p></div>
      <button class="btn block" id="tm-create" style="margin-bottom:10px">Crear un equipo</button>
      <button class="btn secondary block" id="tm-join">Unirme con un código</button>`;
    $('#tm-create').onclick = createTeamModal;
    $('#tm-join').onclick = joinTeamModal;
    return;
  }
  const cards = await Promise.all(state.teams.map(async (t) => {
    const members = await api().teamMembers(t.id);
    return `<div class="card">
      <h3>👥 ${esc(t.name)}</h3>
      ${members.map((mb) => `
        <div class="member-row">
          <div class="avatar">${esc((mb.name || '?')[0].toUpperCase())}</div>
          <span class="nm">${esc(mb.name)}${mb.user_id === state.user.id ? ' (tú)' : ''}</span>
          <span class="chip">${mb.role === 'owner' ? 'dueño' : 'miembro'}</span>
        </div>`).join('')}
      <p class="muted small" style="margin:12px 0 4px">Código de invitación — compártelo con tu equipo:</p>
      <div class="invite-code">${esc(t.invite_code)}</div>
      <button class="btn secondary sm" data-copy="${esc(t.invite_code)}">Copiar código</button>
    </div>`;
  }));
  box.innerHTML = cards.join('') + `
    <button class="btn secondary block" id="tm-join" style="margin-top:4px">Unirme a otro equipo con un código</button>`;
  box.querySelectorAll('button[data-copy]').forEach((b) => {
    b.onclick = () => { navigator.clipboard?.writeText(b.dataset.copy); toast('Código copiado'); };
  });
  $('#tm-join').onclick = joinTeamModal;
}

function createTeamModal() {
  openModal(`
    <h2>Crear equipo</h2>
    <div class="field"><label>Nombre del equipo</label><input id="ct-name" placeholder="RestorHive" /></div>
    <button class="btn block" id="ct-go">Crear</button>`);
  $('#ct-go').onclick = async () => {
    const name = $('#ct-name').value.trim();
    if (!name) { toast('Ponle nombre al equipo'); return; }
    const t = await api().createTeam(name);
    closeModal();
    if (t) { toast('Equipo creado'); renderTeam(); }
  };
}

function joinTeamModal() {
  openModal(`
    <h2>Unirme a un equipo</h2>
    <p class="muted">Pídele el código de invitación al dueño del equipo.</p>
    <div class="field"><label>Código</label><input id="jt-code" placeholder="ABC12345" style="text-transform:uppercase" /></div>
    <button class="btn block" id="jt-go">Unirme</button>`);
  $('#jt-go').onclick = async () => {
    const code = $('#jt-code').value.trim();
    if (!code) return;
    const t = await api().joinTeam(code);
    closeModal();
    if (t) { toast('¡Bienvenido al equipo!'); renderTeam(); }
  };
}

/* ============================================================
   AJUSTES
   ============================================================ */
function renderSettings() {
  $('#set-name').value = state.user?.name || '';
  $('#set-account-info').textContent = state.mode === 'demo'
    ? 'Modo demo: los datos viven solo en este dispositivo.'
    : `Sesión iniciada como ${state.user.email}. Tus reuniones se sincronizan en todos tus dispositivos.`;
  updateThemeButton();
}
$('#set-save-name').onclick = async () => {
  const name = $('#set-name').value.trim();
  if (!name) return;
  await api().updateName(name);
  toast('Nombre guardado');
};
$('#set-logout').onclick = async () => {
  await api().signOut();
  localStorage.removeItem('acta_mode');
  state.mode = null; state.user = null; state.meetings = [];
  showAuth();
};

/* tema claro/oscuro */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem('acta_theme', t);
  updateThemeButton();
}
function updateThemeButton() {
  const cur = document.documentElement.dataset.theme || 'light';
  const btn = $('#set-theme');
  if (btn) btn.textContent = cur === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
}
$('#set-theme').onclick = () => applyTheme((document.documentElement.dataset.theme || 'light') === 'dark' ? 'light' : 'dark');

/* ============================================================
   ARRANQUE
   ============================================================ */
window.addEventListener('beforeunload', (e) => {
  if (recState.active) { e.preventDefault(); e.returnValue = ''; }
});

(async function init() {
  applyTheme(localStorage.getItem('acta_theme') ||
    (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  const savedMode = localStorage.getItem('acta_mode');
  if (savedMode === 'cloud' && CLOUD_READY) {
    const ok = await cloudApi.init();
    if (ok) { await enterApp('cloud'); return; }
  }
  if (savedMode === 'demo') { await enterApp('demo'); return; }
  showAuth();
})();
