import { firebaseConfig } from './firebase-config.js';
import { sceneHTML } from './scene.js';
import { createStage, hairThumbs, sanitizeAvatar, defaultAvatar, randomAvatar, SKINS, HAIR_COLORS, CLOTH_COLORS, OPTIONS } from './avatar3d.js';

/* ============================================================
   Utilidades
   ============================================================ */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const DEFAULT_CENTER = [-23.4745, -46.5845];
const EMOJIS = ['🥖', '🛒', '💊', '🍕', '☕', '💐', '🎁', '🧹', '🍦', '💋', '📦', '🚗', '🍿', '🐾'];
const STAR_LABELS = ['', 'Decepcionou 😤', 'Poderia ser melhor 😕', 'Ok, cumpriu 🙂', 'Muito bom! 😄', 'Perfeito, te amo! 😍'];
const QUICK = ['❤️', 'Tô indo! 🏃', 'Chegando 🚗', 'Missão aceita 🫡', 'Me liga?', 'Saudade 🥺'];

function distM(a, b) {
  const R = 6371000, t = x => x * Math.PI / 180;
  const dLat = t(b.lat - a.lat), dLng = t(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const fmtDist = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km`;
function ago(ts) {
  if (!ts) return '—';
  const d = Date.now() - ts;
  if (d < 45000) return 'agora mesmo';
  if (d < HOUR) return `há ${Math.round(d / MIN)} min`;
  if (d < DAY) return `há ${Math.round(d / HOUR)} h`;
  if (d < 7 * DAY) return `há ${Math.round(d / DAY)} dia${d >= 1.5 * DAY ? 's' : ''}`;
  return new Date(ts).toLocaleDateString('pt-BR');
}
const hhmm = ts => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fmtDur = ms => ms < HOUR ? `${Math.max(1, Math.round(ms / MIN))} min` : ms < DAY ? `${(ms / HOUR).toFixed(1).replace('.', ',')} h` : `${(ms / DAY).toFixed(1).replace('.', ',')} dias`;
const stars = (n, max = 5) => '★'.repeat(Math.round(n)) + '☆'.repeat(max - Math.round(n));
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

/* ============================================================
   Estado
   ============================================================ */
const S = {
  be: null, user: null, couple: null, partner: null,
  locations: {}, missions: [], messages: [],
  unsubs: [], map: null, layers: {}, playerMarkers: {}, accCircles: {},
  myPos: null, lastSent: null, lastAddr: null, watchId: null, beat: null,
  sharing: LS.get('mad_sharing', true),
  poisOn: false, pois: [], poiCache: {}, searchHits: [], tempMarker: null, places: {}, savedMarkers: {},
  drawerFilter: 'forme', drawerOpen: false, tab: 'map',
  draft: null, rateDraft: null, prompted: new Set(),
  centeredOnce: false, sessionStart: Date.now(), seenMsg: new Set(), seenMission: {},
  stage: null, stageP: null, avEditor: null, avatarAsked: false, avatarSynced: false
};
const me = () => S.user?.uid;
const nameOf = uid => (uid && S.couple?.names?.[uid]) || (uid === me() ? S.user?.name : 'Amor') || '…';
const partnerName = () => S.partner ? nameOf(S.partner) : 'seu amor';

/* ============================================================
   Inicialização
   ============================================================ */
async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const configured = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('COLE');
  try {
    if (configured) {
      const { createFirebaseBackend } = await import('./backend-firebase.js');
      S.be = await createFirebaseBackend(firebaseConfig);
    } else {
      const { createDemoBackend } = await import('./backend-demo.js');
      S.be = createDemoBackend();
    }
  } catch (e) {
    console.error(e);
    $('#splash').innerHTML = `<div class="card auth-card"><h2 class="h-gta">SEM CONEXÃO</h2><p class="muted">Não consegui carregar o app. Verifique a internet e abra de novo.</p><button class="btn primary" onclick="location.reload()">TENTAR DE NOVO</button></div>`;
    return;
  }
  S.be.onAuth(handleUser);
}

function showScreen(name) {
  $('#splash').classList.add('hidden');
  $('#screen-auth').classList.toggle('hidden', name !== 'auth');
  $('#screen-couple').classList.toggle('hidden', name !== 'couple');
  $('#app').classList.toggle('hidden', name !== 'app');
}

function handleUser(u) {
  stopSession();
  S.user = u;
  S.places = u?.places || {};
  if (!u) {
    showScreen('auth');
    const re = S.be.takeRedirectError?.();
    if (re) $('#auth-err').textContent = re;
    return;
  }
  if (!u.coupleId) {
    $('#couple-name').value = u.name || '';
    return showScreen('couple');
  }
  startSession();
}

/* ---------- Login ---------- */
let authMode = 'in';
function setAuthMode(m) {
  authMode = m;
  $$('#auth-seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $$('.up-only').forEach(e => e.classList.toggle('hidden', m !== 'up'));
  $('#auth-submit').textContent = m === 'up' ? 'CRIAR CONTA' : 'ENTRAR';
  $('#auth-form').pw.autocomplete = m === 'up' ? 'new-password' : 'current-password';
  $('#auth-err').textContent = '';
}
$('#auth-form').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, err = $('#auth-err'), btn = $('#auth-submit');
  err.textContent = '';
  const name = f.elements.nome.value.trim(), email = f.email.value.trim(), pw = f.pw.value;
  if (authMode === 'up' && !name) { err.textContent = 'Coloque seu nome.'; return; }
  btn.disabled = true;
  try {
    const u = authMode === 'up' ? await S.be.signUp(name, email, pw) : await S.be.signIn(email, pw);
    handleUser(u);
  } catch (x) { err.textContent = x.message; }
  btn.disabled = false;
});

/* ---------- Login por telefone ---------- */
function setAuthMethod(m) {
  $$('#method-seg button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('#email-box').classList.toggle('hidden', m !== 'email');
  $('#phone-box').classList.toggle('hidden', m !== 'phone');
  $('#auth-err').textContent = '';
}
function normalizePhone(raw) {
  const t = raw.trim();
  const d = t.replace(/\D/g, '');
  if (t.startsWith('+')) return '+' + d;
  if (d.length === 10 || d.length === 11) return '+55' + d;           // DDD + número
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return '+' + d;
  return '+' + d;
}
$('#phone-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#auth-err'), btn = $('#phone-send');
  err.textContent = '';
  const phone = normalizePhone(e.target.tel.value);
  if (phone.length < 12) { err.textContent = 'Digite o DDD e o número, ex: (11) 91234-5678.'; return; }
  btn.disabled = true; btn.textContent = 'ENVIANDO…';
  try {
    await S.be.sendPhoneCode(phone, 'recaptcha');
    $('#code-info').textContent = `Enviamos um código para ${phone}.`;
    $('#phone-form').classList.add('hidden');
    $('#code-form').classList.remove('hidden');
    $('#code-form').code.focus();
  } catch (x) { err.textContent = x.message; }
  btn.disabled = false; btn.textContent = 'ENVIAR CÓDIGO';
});
$('#code-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#auth-err'), btn = $('#code-send');
  err.textContent = '';
  const code = e.target.code.value.replace(/\D/g, '');
  if (code.length !== 6) { err.textContent = 'O código tem 6 números.'; return; }
  btn.disabled = true;
  try { handleUser(await S.be.confirmPhoneCode(code)); } catch (x) { err.textContent = x.message; }
  btn.disabled = false;
});

/* ---------- Conectar casal ---------- */
async function saveCoupleName() {
  const n = $('#couple-name').value.trim();
  if (!n) { $('#couple-err').textContent = 'Coloque seu nome primeiro.'; $('#couple-name').focus(); return null; }
  if (n !== S.user.name && S.be.setMyName) await S.be.setMyName(n);
  S.user.name = n;
  return n;
}
$('#join-form').addEventListener('submit', async e => {
  e.preventDefault();
  const code = e.target.code.value.trim();
  $('#couple-err').textContent = '';
  if (code.length < 6) { $('#couple-err').textContent = 'O código tem 6 caracteres.'; return; }
  try {
    const name = await saveCoupleName(); if (!name) return;
    const c = await S.be.joinCouple(code, name);
    S.user.coupleId = c; startSession(); toast('Casal conectado! ❤️');
  } catch (x) { $('#couple-err').textContent = x.message; }
});

/* ============================================================
   Sessão
   ============================================================ */
function startSession() {
  showScreen('app');
  $('#demo-banner').classList.toggle('hidden', S.be.mode !== 'demo');
  $('#avatar-btn').textContent = (S.user.name || '?')[0].toUpperCase();
  initMap();
  S.sessionStart = Date.now();
  S.unsubs.push(S.be.subCouple(c => {
    S.couple = c;
    S.partner = (c.members || []).find(x => x !== me()) || null;
    $('#avatar-btn').textContent = nameOf(me())[0].toUpperCase();
    renderPlayers(); renderMissions(); renderLoc(); renderChat(); renderRel();
    // Avatar: copia o seu para este casal (se já existir) ou convida a criar o primeiro.
    if (S.user?.avatar && !c.avatars?.[me()] && !S.avatarSynced) {
      S.avatarSynced = true; S.be.setAvatar?.(S.user.avatar).catch(() => {});
    } else if (!S.user?.avatar && !c.avatars?.[me()] && !S.avatarAsked) {
      S.avatarAsked = true;
      setTimeout(() => { if (S.user && !sheetOpen()) openAvatarEditor(true); }, 900);
    }
  }));
  S.unsubs.push(S.be.subLocations(l => { S.locations = l; renderPlayers(); renderLoc(); }));
  S.unsubs.push(S.be.subMessages(m => { notifyMessages(m); S.messages = m; renderChat(); }));
  S.unsubs.push(S.be.subMissions(m => { notifyMissions(m); S.missions = m; renderMissions(); renderRel(); checkPendingRatings(); }));
  startLocation();
  renderQuick();
}

function stopSession() {
  S.unsubs.forEach(u => { try { u(); } catch {} });
  S.unsubs = [];
  stopLocation();
  if (S.map) {
    Object.values(S.playerMarkers).forEach(m => m.remove());
    Object.values(S.accCircles).forEach(m => m.remove());
    S.playerMarkers = {}; S.accCircles = {};
    S.layers.missions?.clearLayers();
  }
  S.couple = null; S.partner = null; S.locations = {}; S.missions = []; S.messages = [];
  S.centeredOnce = false; S.avatarAsked = false; S.avatarSynced = false;
  S.stage?.setAvatars({ a: null, b: null });
}

/* ============================================================
   Abas
   ============================================================ */
function setTab(t) {
  S.tab = t;
  $$('.tab').forEach(s => s.classList.toggle('active', s.id === `tab-${t}`));
  $$('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  if (t === 'map' && S.map) setTimeout(() => S.map.invalidateSize(), 50);
  if (t === 'rel') setTimeout(() => S.stage?.resize(), 60);
  if (t === 'chat') {
    LS.set('mad_lastread', Date.now()); updateBadges();
    const l = $('#chat-list'); setTimeout(() => { l.scrollTop = l.scrollHeight; }, 30);
  }
}
$$('.tabbar button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

function updateBadges() {
  const lr = LS.get('mad_lastread', 0);
  const unread = S.tab === 'chat' ? 0 : S.messages.filter(m => m.from !== me() && m.ts > lr).length;
  const bc = $('#badge-chat'); bc.textContent = unread > 9 ? '9+' : unread; bc.classList.toggle('hidden', !unread);
  const pend = S.missions.filter(m => (m.assignedTo === me() && m.status === 'aberta') || (m.createdBy === me() && m.status === 'concluida')).length;
  const bm = $('#badge-map'); bm.textContent = pend; bm.classList.toggle('hidden', !pend);
}

/* ============================================================
   Mapa
   ============================================================ */
function initMap() {
  if (S.map) { setTimeout(() => S.map.invalidateSize(), 50); return; }
  if (!window.L) { $('#map').innerHTML = '<p class="pad muted">O mapa não carregou. Verifique a internet.</p>'; return; }
  const map = L.map('map', { zoomControl: false, attributionControl: true }).setView(DEFAULT_CENTER, 15);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'neon-tiles',
    attribution: '© OpenStreetMap'
  }).addTo(map);
  const tint = document.createElement('div'); tint.className = 'map-tint'; $('#map').appendChild(tint);
  S.layers.pois = L.layerGroup().addTo(map);
  S.layers.missions = L.layerGroup().addTo(map);
  S.layers.saved = L.layerGroup().addTo(map);
  map.on('contextmenu', e => {
    openMissionForm({ place: { name: 'Ponto marcado no mapa', lat: e.latlng.lat, lng: e.latlng.lng, cat: 'Ponto' } });
  });
  let t;
  map.on('moveend', () => { if (S.poisOn) { clearTimeout(t); t = setTimeout(loadPois, 500); } });
  S.map = map;
  renderSaved();
}

function playerIcon(uid, loc) {
  const isMe = uid === me();
  const heading = loc?.heading;
  const arrow = Number.isFinite(heading) ? `<i class="blip-dir" style="transform:rotate(${heading}deg)"></i>` : '';
  const fresh = loc && Date.now() - loc.updatedAt < 3 * MIN;
  return L.divIcon({
    className: 'blip-wrap', iconSize: [44, 44], iconAnchor: [22, 22],
    html: `<div class="blip ${isMe ? 'me' : 'her'} ${fresh ? 'live' : 'stale'}">${arrow}<span>${esc(nameOf(uid)[0].toUpperCase())}</span></div><div class="blip-label">${esc(isMe ? 'VOCÊ' : nameOf(uid))}</div>`
  });
}

function renderPlayers() {
  if (!S.map || !S.user) return;
  const locs = { ...S.locations };
  if (S.myPos) locs[me()] = { ...(locs[me()] || {}), ...S.myPos, updatedAt: Date.now() };
  for (const uid of [me(), S.partner].filter(Boolean)) {
    const l = locs[uid];
    if (!l || !Number.isFinite(l.lat)) continue;
    const ll = [l.lat, l.lng];
    if (!S.playerMarkers[uid]) {
      S.playerMarkers[uid] = L.marker(ll, { icon: playerIcon(uid, l), zIndexOffset: 1000 }).addTo(S.map)
        .on('click', () => { setTab('loc'); });
      S.accCircles[uid] = L.circle(ll, { radius: l.acc || 20, className: uid === me() ? 'acc me' : 'acc her', interactive: false }).addTo(S.map);
    } else {
      S.playerMarkers[uid].setLatLng(ll).setIcon(playerIcon(uid, l));
      S.accCircles[uid].setLatLng(ll).setRadius(Math.min(l.acc || 20, 300));
    }
  }
  updateHud();
}

function flyTo(lat, lng, z = 17) { if (S.map) S.map.flyTo([lat, lng], Math.max(z, S.map.getZoom()), { duration: 0.8 }); }
function centerOn(uid) {
  const l = uid === me() && S.myPos ? S.myPos : S.locations[uid];
  if (!l) return toast(uid === me() ? 'Ainda sem sua localização. Permita o GPS.' : `Sem localização de ${partnerName()} ainda.`);
  setTab('map'); flyTo(l.lat, l.lng, 16);
}
function fitAll() {
  const pts = [];
  if (S.myPos) pts.push([S.myPos.lat, S.myPos.lng]);
  if (S.partner && S.locations[S.partner]) pts.push([S.locations[S.partner].lat, S.locations[S.partner].lng]);
  S.missions.filter(m => m.place && ['aberta', 'concluida'].includes(m.status)).forEach(m => pts.push([m.place.lat, m.place.lng]));
  if (!pts.length) return toast('Nada para mostrar ainda.');
  if (pts.length === 1) return flyTo(pts[0][0], pts[0][1], 16);
  S.map.flyToBounds(pts, { padding: [60, 60], maxZoom: 17, duration: 0.8 });
}

function updateHud() {
  const open = S.missions.filter(m => m.status === 'aberta').length;
  const st = computeStats();
  let dist = '';
  if (S.partner && S.locations[S.partner] && (S.myPos || S.locations[me()])) {
    dist = `<span>♥ ${fmtDist(distM(S.myPos || S.locations[me()], S.locations[S.partner]))}</span>`;
  }
  $('#hud-stats').innerHTML = `<span>NV ${st.level}</span><span>🎯 ${open}</span>${dist}`;
}

/* ---------- Marcadores de missão ---------- */
function missionKind(m) {
  if (m.status === 'concluida') return m.createdBy === me() ? 'review' : 'waiting';
  return m.assignedTo === me() ? 'forme' : 'mine';
}
function missionIcon(m) {
  const k = missionKind(m);
  return L.divIcon({
    className: 'mpin-wrap', iconSize: [40, 48], iconAnchor: [20, 46],
    html: `<div class="mpin k-${k}"><span>${m.emoji || '🎯'}</span></div>`
  });
}
function renderMissionMarkers() {
  if (!S.map) return;
  S.layers.missions.clearLayers();
  S.missions.filter(m => m.place && Number.isFinite(m.place.lat) && ['aberta', 'concluida'].includes(m.status)).forEach(m => {
    L.marker([m.place.lat, m.place.lng], { icon: missionIcon(m), zIndexOffset: 500 })
      .on('click', () => openMissionDetail(m.id))
      .addTo(S.layers.missions);
  });
}

/* ---------- Comércios (OpenStreetMap / Overpass) ---------- */
const CAT = {
  bakery: ['🥖', 'Padaria'], supermarket: ['🛒', 'Mercado'], convenience: ['🏪', 'Conveniência'], butcher: ['🥩', 'Açougue'],
  greengrocer: ['🍎', 'Hortifruti'], pharmacy: ['💊', 'Farmácia'], chemist: ['🧴', 'Drogaria'], florist: ['💐', 'Floricultura'],
  restaurant: ['🍽️', 'Restaurante'], fast_food: ['🍔', 'Lanchonete'], cafe: ['☕', 'Café'], bar: ['🍺', 'Bar'], pub: ['🍺', 'Bar'],
  ice_cream: ['🍦', 'Sorveteria'], fuel: ['⛽', 'Posto'], beauty: ['💅', 'Beleza'], hairdresser: ['💇', 'Cabeleireiro'],
  pet: ['🐾', 'Pet shop'], veterinary: ['🐾', 'Veterinário'], clothes: ['👗', 'Roupas'], shoes: ['👟', 'Calçados'], hardware: ['🔧', 'Ferragens'],
  doityourself: ['🔧', 'Material de construção'], confectionery: ['🍬', 'Doceria'], pastry: ['🍰', 'Confeitaria'],
  marketplace: ['🧺', 'Feira'], bank: ['🏦', 'Banco'], mall: ['🛍️', 'Shopping'], alcohol: ['🍷', 'Adega'], beverages: ['🥤', 'Bebidas'],
  kiosk: ['📰', 'Banca'], variety_store: ['🏬', 'Variedades'], gift: ['🎁', 'Presentes'], cosmetics: ['💄', 'Cosméticos'],
  optician: ['👓', 'Ótica'], electronics: ['📱', 'Eletrônicos'], mobile_phone: ['📱', 'Celulares'], books: ['📚', 'Livraria'],
  stationery: ['✏️', 'Papelaria'], laundry: ['🧺', 'Lavanderia'], deli: ['🧀', 'Empório'], seafood: ['🐟', 'Peixaria'],
  dentist: ['🦷', 'Dentista'], post_office: ['📮', 'Correios'], hospital: ['🏥', 'Hospital'], clinic: ['🩺', 'Clínica']
};
function catOf(tags) {
  const k = tags.shop || tags.amenity || '';
  const c = CAT[k] || ['🏬', k ? k.replace(/_/g, ' ') : 'Comércio'];
  return { emoji: c[0], cat: c[1] };
}
function addrOf(tags) {
  const a = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(', ');
  return a || tags['addr:suburb'] || '';
}

async function loadPois() {
  if (!S.map || !S.poisOn) return;
  if (S.map.getZoom() < 15) { S.layers.pois.clearLayers(); toast('Aproxime o mapa para ver os comércios 🔍'); return; }
  const b = S.map.getBounds().pad(0.15);
  const key = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(n => n.toFixed(3)).join(',');
  let list = S.poiCache[key];
  if (!list) {
    $('#chip-pois').classList.add('loading');
    const amen = 'restaurant|cafe|fast_food|bar|pub|pharmacy|ice_cream|marketplace|fuel|bank|veterinary|dentist|clinic|post_office';
    const q = `[out:json][timeout:20];(node["shop"]["name"](${key});way["shop"]["name"](${key});node["amenity"~"^(${amen})$"]["name"](${key});way["amenity"~"^(${amen})$"]["name"](${key}););out center 300;`;
    try {
      const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      list = j.elements.map(e => {
        const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
        const { emoji, cat } = catOf(e.tags);
        return { name: e.tags.name, lat, lng, emoji, cat, address: addrOf(e.tags), osm: `${e.type}/${e.id}` };
      }).filter(p => Number.isFinite(p.lat));
      S.poiCache[key] = list;
    } catch (err) {
      console.warn(err); toast('Não consegui carregar os comércios agora. Tente de novo em instantes.');
      $('#chip-pois').classList.remove('loading'); return;
    }
    $('#chip-pois').classList.remove('loading');
    if (!list.length) toast('Nenhum comércio cadastrado aqui no OpenStreetMap. Use a busca ou segure no mapa.');
  }
  S.pois = list;
  S.layers.pois.clearLayers();
  list.forEach((p, i) => {
    L.marker([p.lat, p.lng], {
      icon: L.divIcon({ className: 'poi-wrap', iconSize: [30, 30], iconAnchor: [15, 15], html: `<div class="poi"><span>${p.emoji}</span></div>` })
    }).bindPopup(poiPopup(p, `poi:${i}`), { className: 'neon-pop' }).addTo(S.layers.pois);
  });
}
function poiPopup(p, ref) {
  return `<div class="pop"><div class="pop-cat">${p.emoji} ${esc(p.cat)}</div><div class="pop-name">${esc(p.name)}</div>${p.address ? `<div class="pop-addr">${esc(p.address)}</div>` : ''}<button class="btn primary sm" data-act="place-mission" data-ref="${ref}">🎯 CRIAR MISSÃO AQUI</button><div class="pop-row"><button class="btn sm" data-act="save-place" data-k="casa" data-ref="${ref}">🏠 Salvar como Casa</button><button class="btn sm" data-act="save-place" data-k="trabalho" data-ref="${ref}">💼 Salvar como Trabalho</button></div></div>`;
}
function togglePois() {
  S.poisOn = !S.poisOn;
  $('#chip-pois').classList.toggle('on', S.poisOn);
  if (S.poisOn) loadPois(); else S.layers.pois.clearLayers();
}

/* ---------- Busca (Nominatim + ViaCEP) ---------- */
const CEP_RE = /^\s*(?:cep\s*:?\s*)?(\d{5})[-.\s]?(\d{3})\s*$/i;
const NOMINATIM = 'https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=pt-BR&addressdetails=1&countrycodes=br';

function showHits(box, emptyMsg) {
  box.innerHTML = S.searchHits.length
    ? S.searchHits.map((h, i) => `<button class="sr" data-act="search-pick" data-i="${i}"><b>${h.emoji} ${esc(h.name)}</b><small>${esc(h.address)}</small></button>`).join('')
    : `<div class="sr muted">${emptyMsg}</div>`;
}
async function geocodeOne(q) {
  const r = await fetch(`${NOMINATIM}&limit=1&q=${encodeURIComponent(q)}`);
  const j = await r.json();
  return j[0] ? { lat: +j[0].lat, lng: +j[0].lon } : null;
}
// Busca por CEP: ViaCEP descobre a rua/bairro/cidade e o Nominatim acha o ponto no mapa.
async function searchCep(d8) {
  const fmt = `${d8.slice(0, 5)}-${d8.slice(5)}`;
  let a = null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d8}/json/`);
    const j = await r.json();
    if (!j.erro) a = j;
    else return { hits: [], msg: `CEP ${fmt} não encontrado.` };
  } catch { /* ViaCEP fora do ar: tenta direto pelo CEP no Nominatim */ }
  if (!a) {
    const r = await fetch(`${NOMINATIM}&limit=1&postalcode=${fmt}`);
    const j = await r.json();
    if (!j[0]) return { hits: [], msg: 'Não consegui consultar esse CEP agora. Tente de novo em instantes.' };
    return { hits: [{ name: `CEP ${fmt}`, lat: +j[0].lat, lng: +j[0].lon, emoji: '📮', cat: 'CEP', address: j[0].display_name.split(',').slice(0, 3).join(',').trim() }] };
  }
  const tries = [
    { parts: [a.logradouro, a.bairro, a.localidade, a.uf], exact: !!a.logradouro },
    { parts: [a.bairro, a.localidade, a.uf], exact: false },
    { parts: [a.localidade, a.uf], exact: false }
  ];
  for (const t of tries) {
    const q = t.parts.filter(Boolean).join(', ');
    if (!q || (!t.exact && t !== tries[0] && !t.parts[0])) continue;
    const pt = await geocodeOne(`${q}, Brasil`);
    if (pt) {
      const name = a.logradouro || a.bairro || a.localidade;
      const addr = [a.logradouro ? a.bairro : '', `${a.localidade} - ${a.uf}`, `CEP ${fmt}`].filter(Boolean).join(', ') + (t.exact ? '' : ' (local aproximado)');
      return { hits: [{ name, lat: pt.lat, lng: pt.lng, emoji: '📮', cat: 'CEP', address: addr }] };
    }
  }
  return { hits: [], msg: `Achei o CEP ${fmt}, mas não consegui localizar no mapa.` };
}

$('#search-form').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#search-input').value.trim();
  const box = $('#search-results');
  if (!q) { box.classList.add('hidden'); return; }
  box.innerHTML = '<div class="sr muted">Buscando…</div>'; box.classList.remove('hidden');
  const cep = q.match(CEP_RE);
  if (cep) {
    try {
      const { hits, msg } = await searchCep(cep[1] + cep[2]);
      S.searchHits = hits;
      showHits(box, msg || 'CEP não encontrado.');
      if (hits.length) pickSearch(0);
    } catch { box.innerHTML = '<div class="sr muted">Sem conexão com a busca.</div>'; }
    return;
  }
  const c = S.map.getCenter();
  const d = 0.25;
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=pt-BR&addressdetails=1&q=${encodeURIComponent(q)}&viewbox=${c.lng - d},${c.lat + d},${c.lng + d},${c.lat - d}`;
  try {
    const r = await fetch(url); const j = await r.json();
    S.searchHits = j.map(x => {
      const { emoji, cat } = catOf({ shop: x.type, amenity: x.type });
      const name = x.name || x.display_name.split(',')[0];
      return { name, lat: +x.lat, lng: +x.lon, emoji, cat: x.category === 'shop' || x.category === 'amenity' ? cat : 'Endereço', address: x.display_name.split(',').slice(1, 4).join(',').trim() };
    });
    showHits(box, 'Nada encontrado. Tente outro nome ou um CEP.');
  } catch { box.innerHTML = '<div class="sr muted">Sem conexão com a busca.</div>'; }
});
function pickSearch(i) {
  const h = S.searchHits[i]; if (!h) return;
  $('#search-results').classList.add('hidden');
  $('#search-input').blur();
  S.tempMarker?.remove();
  S.tempMarker = L.marker([h.lat, h.lng], {
    icon: L.divIcon({ className: 'poi-wrap', iconSize: [36, 36], iconAnchor: [18, 18], html: `<div class="poi big"><span>${h.emoji}</span></div>` })
  }).addTo(S.map).bindPopup(poiPopup(h, `search:${i}`), { className: 'neon-pop' });
  flyTo(h.lat, h.lng, 17);
  setTimeout(() => S.tempMarker?.openPopup(), 900);
}
/* ---------- Endereços salvos (Casa / Trabalho) ---------- */
const SAVED = { casa: ['🏠', 'Casa'], trabalho: ['💼', 'Trabalho'] };
function savedPopup(k, p) {
  return `<div class="pop"><div class="pop-cat">${p.emoji} ${esc(p.cat)}</div><div class="pop-name">${esc(p.name)}</div>${p.address ? `<div class="pop-addr">${esc(p.address)}</div>` : ''}<button class="btn primary sm" data-act="saved-mission" data-k="${k}">🎯 CRIAR MISSÃO AQUI</button><div class="pop-row"><button class="btn sm" data-act="saved-change" data-k="${k}">✏️ Alterar</button><button class="btn sm danger" data-act="saved-remove" data-k="${k}">🗑️ Remover</button></div></div>`;
}
function renderSaved() {
  if (!S.map || !S.layers.saved) return;
  S.layers.saved.clearLayers(); S.savedMarkers = {};
  for (const k of Object.keys(SAVED)) {
    const p = S.places?.[k];
    $(`#chip-${k}`)?.classList.toggle('saved', !!p);
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    S.savedMarkers[k] = L.marker([p.lat, p.lng], {
      icon: L.divIcon({ className: 'poi-wrap', iconSize: [36, 36], iconAnchor: [18, 18], html: `<div class="poi big saved"><span>${p.emoji}</span></div>` }),
      zIndexOffset: 400
    }).addTo(S.layers.saved).bindPopup(savedPopup(k, p), { className: 'neon-pop' });
  }
}
async function persistPlaces(next) {
  await S.be.setPlaces(next);
  S.places = next; if (S.user) S.user.places = next;
  renderSaved();
}
async function savePlace(k, p) {
  const [emoji, label] = SAVED[k];
  const address = [p.cat === 'CEP' || p.cat === 'Endereço' ? p.name : '', p.address].filter(Boolean).join(', ') || p.name || '';
  const place = { name: label, lat: p.lat, lng: p.lng, cat: label, emoji, address };
  try {
    await persistPlaces({ ...S.places, [k]: place });
    S.map.closePopup(); S.tempMarker?.remove(); S.tempMarker = null;
    flyTo(p.lat, p.lng, 17);
    setTimeout(() => S.savedMarkers[k]?.openPopup(), 900);
    toast(`${emoji} ${label} salvo!`);
  } catch (x) { toast(x.message || 'Não foi possível salvar o endereço.'); }
}
function gotoSaved(k) {
  const p = S.places?.[k];
  if (!p) {
    toast(`Busque o endereço (ou CEP) e toque em “Salvar como ${SAVED[k][1]}”.`, 4200);
    setTimeout(() => $('#search-input').focus(), 200);
    return;
  }
  setTab('map'); flyTo(p.lat, p.lng, 17);
  setTimeout(() => S.savedMarkers[k]?.openPopup(), 900);
}
function placeFromRef(ref) {
  const [kind, i] = ref.split(':');
  const p = kind === 'poi' ? S.pois[+i] : S.searchHits[+i];
  return p ? { name: p.name, lat: p.lat, lng: p.lng, cat: p.cat, emoji: p.emoji, address: p.address || '' } : null;
}

/* ============================================================
   Gaveta de missões
   ============================================================ */
function missionGroups() {
  const u = me();
  return {
    forme: S.missions.filter(m => m.assignedTo === u && m.status === 'aberta'),
    mine: S.missions.filter(m => m.createdBy === u && m.status === 'aberta'),
    review: S.missions.filter(m => m.status === 'concluida'),
    hist: S.missions.filter(m => ['avaliada', 'cancelada'].includes(m.status))
  };
}
function renderMissions() {
  if (!S.user) return;
  renderMissionMarkers();
  const g = missionGroups();
  const toRate = g.review.filter(m => m.createdBy === me()).length;
  $('#drawer-title').innerHTML = `MISSÕES ATIVAS · ${g.forme.length + g.mine.length}${g.forme.length ? ` <em>${g.forme.length} pra você</em>` : ''}${toRate ? ` <em class="g">${toRate} p/ avaliar</em>` : ''}`;
  const tabs = [['forme', 'Pra mim'], ['mine', 'Criei'], ['review', 'Avaliações'], ['hist', 'Histórico']];
  $('#drawer-seg').innerHTML = tabs.map(([k, l]) => `<button data-act="drawer-filter" data-k="${k}" class="${S.drawerFilter === k ? 'on' : ''}">${l} <small>${g[k].length}</small></button>`).join('');
  const list = g[S.drawerFilter];
  const empty = {
    forme: `Nenhuma missão pra você agora. Aproveite! 😎`,
    mine: `Você não tem missões abertas para ${esc(partnerName())}. Toque em <b>＋ NOVA MISSÃO</b>.`,
    review: 'Nada aguardando avaliação.',
    hist: 'O histórico aparece aqui depois das avaliações.'
  }[S.drawerFilter];
  $('#drawer-list').innerHTML = list.length ? list.map(missionRow).join('') : `<p class="empty">${empty}</p>`;
  updateBadges(); updateHud();
}
function statusPill(m) {
  const map = {
    aberta: m.assignedTo === me() ? ['Pra você', 'y'] : [`Com ${esc(partnerName())}`, 'b'],
    concluida: m.createdBy === me() ? ['Avaliar ⭐', 'g pulse'] : ['Aguardando nota', 'g'],
    avaliada: [stars(m.rating || 0), 'p'],
    cancelada: ['Cancelada', 'x']
  }[m.status] || ['', ''];
  return `<span class="pill ${map[1]}">${map[0]}</span>`;
}
function missionRow(m) {
  const late = m.status === 'aberta' && m.deadline && m.deadline < Date.now();
  return `<button class="mrow k-${missionKind(m)}" data-act="mission" data-id="${m.id}">
    <span class="memoji">${m.emoji || '🎯'}</span>
    <span class="mtext"><b>${esc(m.title)}</b><small>${m.place ? '📍 ' + esc(m.place.name) + ' · ' : ''}${ago(m.status === 'avaliada' ? m.ratedAt : m.createdAt)}${late ? ' · <i class="late">atrasada</i>' : ''}</small></span>
    ${statusPill(m)}
  </button>`;
}
function toggleDrawer(force) {
  S.drawerOpen = force ?? !S.drawerOpen;
  $('#drawer').classList.toggle('open', S.drawerOpen);
}

/* ============================================================
   Folha inferior
   ============================================================ */
function openSheet(html) {
  $('#sheet').innerHTML = `<div class="grab"></div>${html}`;
  $('#sheet-wrap').classList.remove('hidden');
  requestAnimationFrame(() => $('#sheet-wrap').classList.add('show'));
}
function closeSheet() {
  if (S.avEditor) { S.avEditor.stage?.dispose(); S.avEditor = null; }
  const w = $('#sheet-wrap'); w.classList.remove('show');
  setTimeout(() => w.classList.add('hidden'), 220);
}
const sheetOpen = () => !$('#sheet-wrap').classList.contains('hidden');

/* ---------- Nova missão ---------- */
function openMissionForm(opts = {}) {
  if (!S.partner) {
    openSheet(`<h2 class="h-gta">FALTA SEU AMOR</h2><p class="muted">Para criar missões, ${esc(partnerName())} precisa entrar no casal com o código <b class="code">${esc(S.user.coupleId)}</b>.</p><button class="btn primary big" data-act="copy-code">COPIAR CÓDIGO</button>`);
    return;
  }
  const d = S.draft = { title: '', desc: '', reward: '', deadline: '', emoji: '', place: null, ...(S.draft || {}), ...opts };
  if (opts.place && !opts.emoji) d.emoji = opts.place.emoji || d.emoji;
  const placeHtml = d.place
    ? `<div class="place-card"><span class="memoji">${d.place.emoji || '📍'}</span><span><b>${esc(d.place.name)}</b><small>${esc(d.place.cat || '')}${d.place.address ? ' · ' + esc(d.place.address) : ''}</small></span><button type="button" class="x" data-act="draft-clear-place">✕</button></div>`
    : `<div class="place-opts">
        <button type="button" class="btn sm" data-act="draft-pick-poi">🏪 Escolher comércio</button>
        <button type="button" class="btn sm" data-act="draft-pick-search">🔎 Buscar</button>
        <button type="button" class="btn sm" data-act="draft-my-loc">📍 Onde estou</button>
      </div><p class="hint">Opcional. Você também pode segurar o dedo no mapa para marcar um ponto.</p>`;
  openSheet(`
    <h2 class="h-gta grad">NOVA MISSÃO</h2>
    <p class="muted">Para <b class="her-c">${esc(partnerName())}</b></p>
    <form id="mission-form">
      <div class="lbl">Local</div>${placeHtml}
      <label class="f">Missão<input name="mtitle" required maxlength="80" placeholder="Ex: Buscar pão fresquinho" value="${esc(d.title)}"></label>
      <div class="lbl">Ícone</div>
      <div class="emoji-row">${EMOJIS.map(e => `<button type="button" data-act="draft-emoji" data-e="${e}" class="${d.emoji === e ? 'on' : ''}">${e}</button>`).join('')}</div>
      <label class="f">Detalhes <small>(opcional)</small><textarea name="desc" rows="2" maxlength="400" placeholder="Ex: 6 pãezinhos bem moreninhos">${esc(d.desc)}</textarea></label>
      <div class="row2">
        <label class="f">Recompensa <small>(opcional)</small><input name="reward" maxlength="60" placeholder="Ex: um cafuné" value="${esc(d.reward)}"></label>
        <label class="f">Prazo <small>(opcional)</small><input name="deadline" type="datetime-local" value="${esc(d.deadline)}"></label>
      </div>
      <button class="btn primary big" type="submit">🎯 CRIAR MISSÃO</button>
    </form>`);
  const f = $('#mission-form');
  f.addEventListener('input', () => { d.title = f.elements.mtitle.value; d.desc = f.desc.value; d.reward = f.reward.value; d.deadline = f.deadline.value; });
  f.addEventListener('submit', submitMission);
}
async function submitMission(e) {
  e.preventDefault();
  const d = S.draft; const f = e.target;
  const title = f.elements.mtitle.value.trim(); if (!title) return;
  const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
  const m = {
    title, desc: f.desc.value.trim(), reward: f.reward.value.trim(),
    deadline: f.deadline.value ? new Date(f.deadline.value).getTime() : null,
    emoji: d.emoji || d.place?.emoji || '🎯',
    place: d.place ? { name: d.place.name, lat: d.place.lat, lng: d.place.lng, cat: d.place.cat || '', address: d.place.address || '' } : null,
    createdBy: me(), assignedTo: S.partner, status: 'aberta', createdAt: Date.now(),
    doneAt: null, doneNote: '', rating: null, feedback: '', ratedAt: null
  };
  try {
    await S.be.createMission(m);
    S.be.sendMessage({ type: 'system', text: `🎯 Nova missão para ${nameOf(S.partner)}: ${title}${m.place ? ' — ' + m.place.name : ''}` });
    S.draft = null; closeSheet(); S.tempMarker?.remove();
    bigOverlay('NOVA MISSÃO', `enviada para ${partnerName()}`, 'pink');
    S.drawerFilter = 'mine'; renderMissions();
  } catch (x) { toast('Erro ao criar: ' + x.message); btn.disabled = false; }
}

/* ---------- Detalhe da missão ---------- */
function openMissionDetail(id) {
  const m = S.missions.find(x => x.id === id); if (!m) return;
  const u = me();
  const acts = [];
  if (m.status === 'aberta' && m.assignedTo === u) acts.push(`<label class="f">Recado ao concluir <small>(opcional)</small><input id="done-note" maxlength="140" placeholder="Ex: peguei os mais quentinhos!"></label><button class="btn success big" data-act="complete" data-id="${m.id}">✅ MARCAR COMO CONCLUÍDA</button>`);
  if (m.status === 'aberta' && m.createdBy === u) acts.push(`<p class="muted c">Aguardando ${esc(partnerName())} concluir.</p><button class="btn ghost" data-act="cancel-mission" data-id="${m.id}">Cancelar missão</button>`);
  if (m.status === 'concluida' && m.createdBy === u) acts.push(`<button class="btn primary big" data-act="rate" data-id="${m.id}">⭐ AVALIAR MISSÃO</button>`);
  if (m.status === 'concluida' && m.assignedTo === u) acts.push(`<p class="muted c">Concluída! Aguardando a avaliação de ${esc(partnerName())}.</p>`);
  const late = m.status === 'aberta' && m.deadline && m.deadline < Date.now();
  openSheet(`
    <div class="det-head"><span class="det-emoji k-${missionKind(m)}">${m.emoji || '🎯'}</span>
      <div><h2 class="h-gta">${esc(m.title)}</h2>${statusPill(m)}</div></div>
    <div class="det-meta">
      <div><small>DE</small><b>${esc(nameOf(m.createdBy))}</b></div>
      <div><small>PARA</small><b>${esc(nameOf(m.assignedTo))}</b></div>
      <div><small>CRIADA</small><b>${ago(m.createdAt)}</b></div>
      ${m.deadline ? `<div><small>PRAZO</small><b class="${late ? 'late' : ''}">${new Date(m.deadline).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</b></div>` : ''}
    </div>
    ${m.place ? `<div class="place-card"><span class="memoji">📍</span><span><b>${esc(m.place.name)}</b><small>${esc(m.place.cat || '')}${m.place.address ? ' · ' + esc(m.place.address) : ''}</small></span></div>
      <div class="row2"><button class="btn sm" data-act="goto" data-id="${m.id}">🗺️ Ver no mapa</button><a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${m.place.lat},${m.place.lng}">🧭 Rota</a></div>` : ''}
    ${m.desc ? `<div class="box"><small>DETALHES</small><p>${esc(m.desc)}</p></div>` : ''}
    ${m.reward ? `<div class="box reward"><small>RECOMPENSA</small><p>🎁 ${esc(m.reward)}</p></div>` : ''}
    ${m.doneAt ? `<div class="box"><small>CONCLUÍDA ${ago(m.doneAt).toUpperCase()} · EM ${fmtDur(m.doneAt - m.createdAt).toUpperCase()}</small>${m.doneNote ? `<p>“${esc(m.doneNote)}”</p>` : ''}</div>` : ''}
    ${m.status === 'avaliada' ? `<div class="box rated"><small>AVALIAÇÃO DE ${esc(nameOf(m.createdBy)).toUpperCase()}</small><div class="stars-big">${stars(m.rating)}</div><b>${STAR_LABELS[m.rating] || ''}</b>${m.feedback ? `<p>“${esc(m.feedback)}”</p>` : ''}</div>` : ''}
    ${acts.join('')}`);
}

async function completeMission(id) {
  const m = S.missions.find(x => x.id === id); if (!m) return;
  const note = ($('#done-note')?.value || '').trim();
  try {
    await S.be.updateMission(id, { status: 'concluida', doneAt: Date.now(), doneNote: note });
    S.be.sendMessage({ type: 'system', text: `✅ ${nameOf(me())} concluiu a missão: ${m.title}. Aguardando avaliação!` });
    closeSheet();
    bigOverlay('MISSÃO CONCLUÍDA', `${m.title}`, 'gold');
  } catch (x) { toast('Erro: ' + x.message); }
}
async function cancelMission(id) {
  const m = S.missions.find(x => x.id === id); if (!m) return;
  if (!confirm('Cancelar esta missão?')) return;
  await S.be.updateMission(id, { status: 'cancelada', ratedAt: Date.now() });
  S.be.sendMessage({ type: 'system', text: `✖️ ${nameOf(me())} cancelou a missão: ${m.title}` });
  closeSheet();
}

/* ---------- Avaliação ---------- */
function openRate(id) {
  const m = S.missions.find(x => x.id === id); if (!m) return;
  S.rateDraft = { id, n: 0 };
  openSheet(`
    <h2 class="h-gta grad">AVALIE A MISSÃO</h2>
    <p class="muted"><b class="her-c">${esc(nameOf(m.assignedTo))}</b> concluiu <b>${m.emoji || ''} ${esc(m.title)}</b> em ${fmtDur(m.doneAt - m.createdAt)}.</p>
    ${m.doneNote ? `<div class="box"><small>RECADO</small><p>“${esc(m.doneNote)}”</p></div>` : ''}
    <div class="lbl c">Seu nível de satisfação</div>
    <div class="rate-stars" id="rate-stars">${[1, 2, 3, 4, 5].map(n => `<button data-act="star" data-n="${n}">★</button>`).join('')}</div>
    <div class="rate-label" id="rate-label">Toque nas estrelas</div>
    <label class="f">Comentário <small>(opcional)</small><textarea id="rate-fb" rows="2" maxlength="200" placeholder="Ex: mandou bem demais!"></textarea></label>
    <button class="btn primary big" data-act="send-rate" id="send-rate" disabled>ENVIAR AVALIAÇÃO</button>`);
}
function setStar(n) {
  S.rateDraft.n = n;
  $$('#rate-stars button').forEach((b, i) => b.classList.toggle('on', i < n));
  $('#rate-label').textContent = STAR_LABELS[n];
  $('#send-rate').disabled = false;
}
async function sendRate() {
  const { id, n } = S.rateDraft || {}; if (!n) return;
  const m = S.missions.find(x => x.id === id); if (!m) return;
  const fb = $('#rate-fb').value.trim();
  try {
    await S.be.updateMission(id, { status: 'avaliada', rating: n, feedback: fb, ratedAt: Date.now() });
    S.be.sendMessage({ type: 'system', text: `${'⭐'.repeat(n)} ${nameOf(me())} avaliou “${m.title}”: ${STAR_LABELS[n]}${fb ? ' — ' + fb : ''}` });
    closeSheet();
    bigOverlay(stars(n), `+${n * 20 + 10} XP para o casal`, 'gold');
  } catch (x) { toast('Erro: ' + x.message); }
}
function checkPendingRatings() {
  if (sheetOpen()) return;
  const p = S.missions.find(m => m.createdBy === me() && m.status === 'concluida' && !S.prompted.has(m.id));
  if (p) { S.prompted.add(p.id); setTimeout(() => { if (!sheetOpen()) openRate(p.id); }, 600); }
}

/* ---------- Overlay grande ---------- */
function bigOverlay(title, sub, color = 'gold') {
  const o = $('#overlay');
  o.className = `big-overlay ${color}`;
  o.innerHTML = `<div class="bo-band"><div class="bo-title">${esc(title)}</div><div class="bo-sub">${esc(sub)}</div></div>`;
  void o.offsetWidth; o.classList.add('show');
  clearTimeout(bigOverlay._t); bigOverlay._t = setTimeout(() => { o.classList.remove('show'); setTimeout(() => o.classList.add('hidden'), 400); }, 2600);
}

/* ============================================================
   Localização
   ============================================================ */
function startLocation() {
  stopLocation();
  if (!S.sharing) return;
  if (!navigator.geolocation) { toast('Este aparelho não tem GPS disponível no navegador.'); return; }
  S.watchId = navigator.geolocation.watchPosition(onPos, onPosErr, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  S.beat = setInterval(() => { if (S.myPos) sendLocation(true); }, 60000);
}
function stopLocation() {
  if (S.watchId != null) navigator.geolocation.clearWatch(S.watchId);
  clearInterval(S.beat); S.watchId = null; S.beat = null;
}
function onPos(p) {
  const { latitude: lat, longitude: lng, accuracy, heading, speed } = p.coords;
  S.myPos = { lat, lng, acc: Math.round(accuracy), heading: Number.isFinite(heading) ? Math.round(heading) : null, speed: Number.isFinite(speed) ? speed : null };
  if (!S.centeredOnce && S.map) { S.centeredOnce = true; S.map.setView([lat, lng], 16); }
  renderPlayers();
  sendLocation(false);
}
function onPosErr(e) {
  if (e.code === 1) toast('Permita a localização para o app funcionar 📍', 4000);
  renderLoc();
}
async function reverseGeocode(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=pt-BR&lat=${lat}&lon=${lng}`);
    const j = await r.json(); const a = j.address || {};
    return [[a.road, a.house_number].filter(Boolean).join(', '), a.suburb || a.neighbourhood, a.city || a.town].filter(Boolean).join(' · ') || j.display_name || '';
  } catch { return ''; }
}
async function sendLocation(force) {
  if (!S.myPos || !S.sharing || !S.be) return;
  const now = Date.now(), last = S.lastSent;
  if (!force && last && now - last.t < 15000 && distM(last, S.myPos) < 25) return;
  if (force && last && now - last.t < 50000) return;
  S.lastSent = { ...S.myPos, t: now };
  if (!S.lastAddr || distM(S.lastAddr, S.myPos) > 150) {
    S.lastAddr = { ...S.myPos, address: await reverseGeocode(S.myPos.lat, S.myPos.lng) };
  }
  let battery = null, charging = null;
  try { if (navigator.getBattery) { const b = await navigator.getBattery(); battery = b.level; charging = b.charging; } } catch {}
  try { await S.be.setLocation({ ...S.myPos, address: S.lastAddr.address || '', battery, charging }); } catch (e) { console.warn(e); }
}

function locCard(uid, l, isMe) {
  const nm = isMe ? 'Você' : nameOf(uid);
  if (!l) {
    return `<div class="loc-card ${isMe ? 'me' : 'her'}"><div class="loc-top"><span class="blip ${isMe ? 'me' : 'her'} stale"><span>${esc(nameOf(uid)[0].toUpperCase())}</span></span><div><h3>${esc(nm)}</h3><small>${isMe ? (S.sharing ? 'Procurando GPS…' : 'Compartilhamento desligado') : 'Ainda sem localização'}</small></div></div></div>`;
  }
  const fresh = Date.now() - l.updatedAt < 3 * MIN;
  const bat = l.battery != null ? `<span>${l.charging ? '⚡' : '🔋'} ${Math.round(l.battery * 100)}%</span>` : '';
  return `<div class="loc-card ${isMe ? 'me' : 'her'}">
    <div class="loc-top"><span class="blip ${isMe ? 'me' : 'her'} ${fresh ? 'live' : 'stale'}"><span>${esc(nameOf(uid)[0].toUpperCase())}</span></span>
      <div><h3>${esc(nm)}</h3><small class="${fresh ? 'on' : ''}">${fresh ? '● ao vivo' : '○ visto ' + ago(l.updatedAt)}</small></div></div>
    <p class="addr">${esc(l.address || `${l.lat.toFixed(5)}, ${l.lng.toFixed(5)}`)}</p>
    <div class="loc-meta"><span>🎯 ±${Math.round(l.acc || 0)} m</span>${bat}${l.speed > 1 ? `<span>🚗 ${Math.round(l.speed * 3.6)} km/h</span>` : ''}<span>🕑 ${hhmm(l.updatedAt)}</span></div>
    <div class="row2"><button class="btn sm" data-act="${isMe ? 'center-me' : 'center-partner'}">🗺️ Ver no mapa</button>${isMe ? '' : `<a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}">🧭 Ir até ${esc(nameOf(uid))}</a>`}</div>
  </div>`;
}
function renderLoc() {
  if (!S.user) return;
  const myL = S.myPos ? { ...(S.locations[me()] || {}), ...S.myPos, updatedAt: S.lastSent?.t || Date.now(), address: S.lastAddr?.address || S.locations[me()]?.address } : S.locations[me()];
  const herL = S.partner ? S.locations[S.partner] : null;
  let between = '';
  if (myL && herL) {
    const d = distM(myL, herL);
    const msg = d < 80 ? 'Juntinhos ❤️' : d < 1000 ? 'Pertinho' : d < 10000 ? 'Na mesma região' : 'Saudade apertando';
    between = `<div class="between"><div class="h-gta">${fmtDist(d)}</div><small>${msg}</small></div>`;
  }
  const invite = !S.partner ? `<div class="card invite"><h3 class="h-gta">CONVIDE SEU AMOR</h3><p class="muted">Peça para ela criar uma conta e entrar com este código:</p><div class="code big">${esc(S.user.coupleId)}</div><button class="btn primary" data-act="copy-code">COPIAR CÓDIGO</button></div>` : '';
  $('#loc-view').innerHTML = `
    <h2 class="h-gta grad">LOCALIZAÇÃO</h2>
    ${invite}
    ${locCard(me(), myL, true)}
    ${between}
    ${S.partner ? locCard(S.partner, herL, false) : ''}
    <div class="card toggle-row"><div><b>Compartilhar minha localização</b><small>Atualiza enquanto o app estiver aberto.</small></div>
      <button class="switch ${S.sharing ? 'on' : ''}" data-act="toggle-sharing" aria-label="Compartilhar"><i></i></button></div>`;
}

/* ============================================================
   Chat
   ============================================================ */
function renderChat() {
  if (!S.user) return;
  const l = $('#chat-list');
  const nearBottom = l.scrollHeight - l.scrollTop - l.clientHeight < 120;
  let lastDay = '';
  l.innerHTML = S.messages.length ? S.messages.map(m => {
    const dk = dayKey(m.ts);
    const sep = dk !== lastDay ? `<div class="day">${new Date(m.ts).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })}</div>` : '';
    lastDay = dk;
    if (m.type === 'system') return `${sep}<div class="sys">${esc(m.text)}<small>${hhmm(m.ts)}</small></div>`;
    return `${sep}<div class="msg ${m.from === me() ? 'mine' : 'theirs'}"><p>${esc(m.text)}</p><small>${hhmm(m.ts)}</small></div>`;
  }).join('') : `<p class="empty">Diga oi para ${esc(partnerName())} 👋</p>`;
  if (nearBottom || S.tab !== 'chat') l.scrollTop = l.scrollHeight;
  if (S.tab === 'chat') LS.set('mad_lastread', Date.now());
  updateBadges();
}
function renderQuick() {
  $('#quick').innerHTML = QUICK.map(q => `<button data-act="quick" data-q="${esc(q)}">${esc(q)}</button>`).join('');
}
$('#chat-form').addEventListener('submit', async e => {
  e.preventDefault();
  const i = $('#chat-input'); const text = i.value.trim(); if (!text) return;
  i.value = '';
  try { await S.be.sendMessage({ type: 'text', text }); } catch (x) { toast('Não enviou: ' + x.message); i.value = text; }
});

/* ============================================================
   Relacionamento
   ============================================================ */
function computeStats() {
  const u = me(), p = S.partner;
  const all = S.missions.filter(m => m.status !== 'cancelada');
  const done = all.filter(m => ['concluida', 'avaliada'].includes(m.status));
  const rated = S.missions.filter(m => m.status === 'avaliada' && m.rating).sort((a, b) => a.ratedAt - b.ratedAt);
  const xp = rated.reduce((s, m) => s + m.rating * 20, 0) + done.length * 10;
  // Nível n exige 100·n·(n-1)/2 XP acumulado (100, 300, 600, 1000…)
  const level = Math.floor((1 + Math.sqrt(1 + 8 * xp / 100)) / 2);
  const cur = 100 * level * (level - 1) / 2, next = 100 * (level + 1) * level / 2;
  const recent = rated.slice(-10);
  const avg = arr => arr.length ? arr.reduce((s, m) => s + m.rating, 0) / arr.length : null;
  const recentAvg = avg(recent);
  const byDoer = uid => rated.filter(m => m.assignedTo === uid);
  // sequência de dias com missão concluída
  const days = new Set(done.map(m => dayKey(m.doneAt)));
  let streak = 0; let d = new Date();
  if (!days.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d.getTime()))) { streak++; d.setDate(d.getDate() - 1); }
  let run = 0, max5 = 0; rated.forEach(m => { run = m.rating === 5 ? run + 1 : 0; max5 = Math.max(max5, run); });
  const durs = done.map(m => m.doneAt - m.createdAt).filter(x => x > 0);
  const overdue = all.filter(m => m.status === 'aberta' && m.deadline && m.deadline < Date.now()).length;
  let status;
  const a = recentAvg;
  if (a == null) status = ['COMEÇANDO A JORNADA', 'Criem a primeira missão um pro outro!', '🌱', 'n'];
  else if (a >= 4.6 && overdue === 0) status = ['LENDÁRIOS', 'Sintonia nível máximo. Continuem assim!', '🔥', 'gold'];
  else if (a >= 4) status = ['EM SINTONIA', 'O casal está mandando muito bem.', '💞', 'pink'];
  else if (a >= 3.2) status = ['INDO BEM', 'Bom ritmo, dá pra caprichar mais.', '🙂', 'teal'];
  else if (a >= 2.4) status = ['PRECISA DE CARINHO', 'Que tal uma missão surpresa?', '🥺', 'orange'];
  else status = ['ALERTA NO RELACIONAMENTO', 'Hora de conversar e fazer as pazes.', '🚨', 'red'];
  return {
    xp, level, cur, next, recentAvg, status, rated, done: done.length, total: all.length, streak, max5, overdue,
    rate: all.length ? done.length / all.length : null,
    avgDur: durs.length ? durs.reduce((s, x) => s + x, 0) / durs.length : null,
    fastest: durs.length ? Math.min(...durs) : null,
    me: { avg: avg(byDoer(u)), n: byDoer(u).length, created: S.missions.filter(m => m.createdBy === u).length },
    her: { avg: avg(byDoer(p)), n: byDoer(p).length, created: S.missions.filter(m => m.createdBy === p).length },
    fives: rated.filter(m => m.rating === 5).length,
    bakery: done.filter(m => m.emoji === '🥖' || /padaria/i.test(m.place?.cat || m.place?.name || '')).length
  };
}
const ACH = [
  ['🎯', 'Primeira missão', s => s.done >= 1],
  ['🔟', '10 missões', s => s.done >= 10],
  ['💯', '50 missões', s => s.done >= 50],
  ['⭐', 'Nota máxima', s => s.fives >= 1],
  ['🔥', '3 notas 5 seguidas', s => s.max5 >= 3],
  ['🥖', 'Padeiro oficial', s => s.bakery >= 3],
  ['📅', '7 dias seguidos', s => s.streak >= 7],
  ['⚡', 'Missão em menos de 30 min', s => s.fastest != null && s.fastest < 30 * MIN]
];
function hearts(avg) {
  if (avg == null) return '<span class="hearts">♡♡♡♡♡</span>';
  return `<span class="hearts">${[1, 2, 3, 4, 5].map(i => `<i style="--f:${Math.max(0, Math.min(1, avg - i + 1)) * 100}%">♥</i>`).join('')}</span>`;
}
function renderRel() {
  if (!S.user) return;
  const s = computeStats();
  const pct = Math.round((s.xp - s.cur) / (s.next - s.cur) * 100);
  const last = s.rated.slice(-12);
  const pn = partnerName();
  const myAv = avatarOf(me());
  const openN = S.missions.filter(m => m.status === 'aberta').length;
  const avgS = s.recentAvg;
  const istars = [0, 1, 2, 3, 4].map(i => `<i style="--f:${Math.round(Math.max(0, Math.min(1, (avgS ?? 0) - i)) * 100)}%">★</i>`).join('');
  const heroHtml = `
  <section class="hero3d" id="rel-hero">
    ${sceneHTML()}
    <div class="hero-shade"></div>
    <div class="hero-top">
      <div class="intim">
        <div class="intim-t">Nível de Intimidade do Casal</div>
        <div class="intim-r"><span class="istars">${istars}</span><b>${avgS == null ? '—' : avgS.toFixed(1)}<small>/5</small></b><span class="ih">♥</span></div>
        <em>${esc(s.status[0])} · ${esc(s.status[1])}</em>
      </div>
    </div>
    <div class="hero-stage">
      <div id="avatar-slot" class="avatar-slot"></div>
      <button class="stage-edit" data-act="avatar-edit">✏️ ${myAv ? 'Editar meu personagem' : 'Criar meu personagem'}</button>
    </div>
    <div class="hero-panels">${hudPanel(me(), 'me')}${hudPanel(S.partner, 'her')}</div>
    <div class="hero-bottom">
      <div class="next">
        <div class="nx-ic">🎯</div>
        <div class="nx-b"><small>PRÓXIMO OBJETIVO</small><b>Nível ${s.level + 1} do casal</b>
          <div class="hbar"><i style="width:${pct}%"></i></div>
          <span>Faltam ${Math.max(0, s.next - s.xp)} XP · ${openN} ${openN === 1 ? 'missão aberta' : 'missões abertas'}</span></div>
      </div>
      <button class="scroll-hint" data-act="scroll-stats">ESTATÍSTICAS<br>▼</button>
    </div>
  </section>`;
  const missionCards = [me(), S.partner].map(u => `<div class="card"><div class="lbl">🏁 MISSÕES DE ${esc(u ? nameOf(u).toUpperCase() : 'AGUARDANDO…')}</div>${missionList(u)}</div>`).join('');
  $('#rel-view').innerHTML = heroHtml + `<div class="pad rel-stats" id="rel-stats">
    <h2 class="h-gta grad">RELACIONAMENTO</h2>
    <div class="rel-hero st-${s.status[3]}">
      <div class="rel-emoji">${s.status[2]}</div>
      <div class="rel-status">${s.status[0]}</div>
      <p>${s.status[1]}</p>
      ${hearts(s.recentAvg)}
      <small>${s.recentAvg != null ? `Média das últimas ${Math.min(10, s.rated.length)} avaliações: <b>${s.recentAvg.toFixed(1).replace('.', ',')}</b>` : 'Sem avaliações ainda'}</small>
      <div class="lvl"><b>NÍVEL ${s.level}</b><div class="bar"><i style="width:${pct}%"></i></div><small>${s.xp} / ${s.next} XP</small></div>
    </div>

    <div class="grid2">
      <div class="stat her"><small>SATISFAÇÃO DE ${esc(pn).toUpperCase()} COM VOCÊ</small><b>${s.me.avg != null ? s.me.avg.toFixed(1).replace('.', ',') + ' ★' : '—'}</b><span>${s.me.n} missões avaliadas</span></div>
      <div class="stat me"><small>SUA SATISFAÇÃO COM ${esc(pn).toUpperCase()}</small><b>${s.her.avg != null ? s.her.avg.toFixed(1).replace('.', ',') + ' ★' : '—'}</b><span>${s.her.n} missões avaliadas</span></div>
      <div class="stat"><small>CONCLUÍDAS</small><b>${s.done}</b><span>${s.rate != null ? Math.round(s.rate * 100) + '% das missões' : '—'}</span></div>
      <div class="stat"><small>SEQUÊNCIA</small><b>${s.streak} 🔥</b><span>dias seguidos</span></div>
      <div class="stat"><small>TEMPO MÉDIO</small><b>${s.avgDur ? fmtDur(s.avgDur) : '—'}</b><span>para concluir</span></div>
      <div class="stat"><small>CRIADAS</small><b>${s.me.created} · ${s.her.created}</b><span>você · ${esc(pn)}</span></div>
    </div>
    ${s.overdue ? `<div class="card warn">⏰ ${s.overdue} missão(ões) com prazo vencido.</div>` : ''}

    <div class="card">
      <div class="lbl">ÚLTIMAS AVALIAÇÕES</div>
      ${last.length ? `<div class="bars">${last.map(m => `<div class="bcol" title="${esc(m.title)}"><i class="${m.assignedTo === me() ? 'me' : 'her'}" style="height:${m.rating * 20}%"></i><span>${m.emoji || '🎯'}</span></div>`).join('')}</div>
      <div class="legend"><span><i class="me"></i>missões feitas por você</span><span><i class="her"></i>feitas por ${esc(pn)}</span></div>` : '<p class="empty">As notas aparecem aqui.</p>'}
    </div>

    <div class="card">
      <div class="lbl">CONQUISTAS</div>
      <div class="ach">${ACH.map(([e, t, f]) => `<div class="${f(s) ? 'got' : ''}"><span>${e}</span><small>${t}</small></div>`).join('')}</div>
    </div>

    <div class="card">
      <div class="lbl">RECADOS DAS AVALIAÇÕES</div>
      ${s.rated.filter(m => m.feedback).slice(-6).reverse().map(m => `<div class="fb"><b>${stars(m.rating)}</b> <span>${esc(nameOf(m.createdBy))} sobre “${esc(m.title)}”</span><p>“${esc(m.feedback)}”</p></div>`).join('') || '<p class="empty">Nenhum comentário ainda.</p>'}
    </div>
    <div class="mob-only">${missionCards}</div>
  </div>`;
  mountStage();
  updateHud();
}

function personStats(uid) {
  if (!uid) return null;
  const mine = S.missions.filter(m => m.assignedTo === uid && m.status !== 'cancelada');
  const done = mine.filter(m => ['concluida', 'avaliada'].includes(m.status));
  const rated = mine.filter(m => m.status === 'avaliada' && m.rating);
  const xp = rated.reduce((a, m) => a + m.rating * 20, 0) + done.length * 10;
  const level = Math.floor((1 + Math.sqrt(1 + 8 * xp / 100)) / 2);
  const cur = 100 * level * (level - 1) / 2, next = 100 * (level + 1) * level / 2;
  const clamp = v => Math.max(0, Math.min(100, Math.round(v)));
  const sat = rated.length ? clamp(rated.reduce((a, m) => a + m.rating, 0) / rated.length / 5 * 100) : null;
  const durs = done.map(m => (m.doneAt || 0) - m.createdAt).filter(x => x > 0);
  let speed = null;
  if (durs.length) {
    const min = durs.reduce((a, x) => a + x, 0) / durs.length / MIN;
    speed = min <= 30 ? 100 : clamp(100 - 80 * Math.log(min / 30) / Math.log(48));
  }
  const dl = mine.filter(m => m.deadline);
  const onTime = dl.filter(m => (m.doneAt ? m.doneAt <= m.deadline : m.deadline >= Date.now())).length;
  const punct = dl.length ? clamp(onTime / dl.length * 100) : null;
  const dedic = mine.length ? clamp(done.length / mine.length * 100) : null;
  const init = clamp(S.missions.filter(m => m.createdBy === uid).length * 10);
  return { xp, level, cur, next, sat, speed, punct, dedic, init };
}
const titleOf = lv => lv >= 10 ? 'Lenda do Casal' : lv >= 7 ? 'Mestre das Missões' : lv >= 5 ? 'Cúmplice' : lv >= 3 ? 'Parceiro de Missão' : 'Novato do Amor';

function missionList(uid) {
  if (!uid) return '<p class="empty">Ainda não entrou no casal.</p>';
  const list = S.missions.filter(m => m.assignedTo === uid && m.status !== 'cancelada').sort((a, b) => b.createdAt - a.createdAt).slice(0, 4);
  if (!list.length) return '<p class="empty">Nenhuma missão ainda.</p>';
  return list.map(m => {
    const ok = ['concluida', 'avaliada'].includes(m.status);
    return `<div class="hm ${ok ? 'ok' : ''}"><i>${ok ? '✓' : ''}</i><div><span>${esc(m.emoji || '🎯')} ${esc(m.title)}</span>${ok ? '<small>Concluída!</small>' : ''}</div><em>${ok ? '' : '0 / 1'}</em></div>`;
  }).join('');
}

function hudPanel(uid, cls) {
  const ps = personStats(uid);
  const name = uid ? nameOf(uid) : 'Aguardando…';
  const pct = ps ? Math.round((ps.xp - ps.cur) / (ps.next - ps.cur) * 100) : 0;
  const vals = ps ? [ps.sat, ps.speed, ps.punct, ps.dedic, ps.init] : [null, null, null, null, null];
  const meta = [['⭐', 'Satisfação'], ['⚡', 'Rapidez'], ['⏰', 'Pontualidade'], ['🎯', 'Dedicação'], ['💡', 'Iniciativa']];
  const rows = meta.map(([e, l], i) => `<div class="srow"><span class="si">${e}</span><span class="sl">${l}</span><div class="sbar"><i style="width:${vals[i] ?? 0}%"></i></div><b>${vals[i] == null ? '—' : vals[i] + '%'}</b></div>`).join('');
  return `<div class="hud-panel ${cls}">
    <div class="hp-head"><div><b class="hp-name">${esc(name)}</b><small>${ps ? titleOf(ps.level) : 'ainda não entrou'}${cls === 'me' ? ' · você' : ''}</small></div><span class="hp-heart">♡</span></div>
    <div class="hp-lvl"><b>Nível ${ps ? ps.level : '—'}</b><div class="hbar"><i style="width:${pct}%"></i></div><small>${ps ? `${ps.xp} / ${ps.next} XP` : ''}</small></div>
    <div class="sbars">${rows}</div>
    <div class="hud-missions"><div class="hm-t">🏁 Missões de ${esc(name)}</div>${missionList(uid)}</div>
  </div>`;
}

/* ============================================================
   Personagens 3D
   ============================================================ */
const avatarOf = uid => (uid && S.couple?.avatars?.[uid]) || (uid === me() ? S.user?.avatar : null) || null;

function mountStage() {
  if (!$('#avatar-slot')) return;
  if (!S.stageP) S.stageP = createStage({ mode: 'pair' }).then(st => (S.stage = st));
  S.stageP.then(st => {
    const slot = $('#avatar-slot');
    if (!slot || !S.user) return;
    if (st.el.parentNode !== slot) slot.appendChild(st.el);
    st.setAvatars({ a: avatarOf(me()), b: S.partner ? avatarOf(S.partner) : null });
    // para testar as poses: abra o app com ?coracoes=1 (até 5) no endereço
    const test = Number(new URLSearchParams(location.search).get('coracoes'));
    st.setMood(test || computeStats().recentAvg);
    st.resize();
  });
}

const AV_TABS = [['🧍', 'Corpo', ['gender', 'build', 'height', 'skin']], ['💇', 'Cabelo', ['hair', 'hairColor', 'beard']],
  ['👗', 'Roupas', ['top', 'topColor', 'bottom', 'bottomColor', 'shoeColor']], ['🕶️', 'Extras', ['acc']]];
const AV_LABELS = { gender: 'No beijo, você é', build: 'Corpo', height: 'Altura', skin: 'Pele', hair: 'Cabelo', hairColor: 'Cor do cabelo', beard: 'Barba', top: 'Roupa de cima', topColor: 'Cor da roupa de cima', bottom: 'Roupa de baixo', bottomColor: 'Cor da roupa de baixo', shoeColor: 'Calçado', acc: 'Acessório' };
const AV_SWATCH = { skin: SKINS, hairColor: HAIR_COLORS, topColor: CLOTH_COLORS, bottomColor: CLOTH_COLORS, shoeColor: CLOTH_COLORS };
const AV_ORDER = ['build', 'height', 'skin', 'hair', 'hairColor', 'beard', 'top', 'topColor', 'bottom', 'bottomColor', 'shoeColor', 'acc'];

function avRow(key, d) {
  const sw = AV_SWATCH[key];
  const items = sw
    ? sw.map(c => `<button type="button" class="sw" data-k="${key}" data-v="${c}" style="background:${c}" aria-label="${c}"></button>`)
    : OPTIONS[key].map(([v, l]) => `<button type="button" class="opt" data-k="${key}" data-v="${v}">${l}</button>`);
  return `<div class="lbl" data-row="${key}">${AV_LABELS[key]}</div><div class="av-row" data-row="${key}">${items.join('')}</div>`;
}

// Reduz a imagem para caber no banco (cada avatar precisa ficar abaixo de ~230 KB).
async function fileToSprite(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => err(new Error('Imagem inválida.')); i.src = url; });
    let h = Math.min(560, img.naturalHeight);
    for (let k = 0; k < 7; k++) {
      const w = Math.max(1, Math.round(img.naturalWidth * h / img.naturalHeight));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      const out = c.toDataURL('image/webp', 0.82);
      if (out.length < 230000) return out;
      h = Math.round(h * 0.8);
    }
    throw new Error('Imagem muito pesada. Use uma menor.');
  } finally { URL.revokeObjectURL(url); }
}

async function openAvatarEditor(first = false) {
  if (S.avEditor) return;
  const cur = sanitizeAvatar(avatarOf(me()) || defaultAvatar());
  const ed = S.avEditor = { draft: { ...cur }, stage: null, sync: () => {} };
  openSheet(`
    <h2 class="h-gta grad">${first ? 'CRIE SEU PERSONAGEM' : 'MEU PERSONAGEM'}</h2>
    <p class="muted" style="margin:0 0 8px">${first ? 'Esse será você no casal. ' : ''}Arraste o boneco para girar.</p>
    <div id="av-prev" class="av-prev"></div>
    <div class="av-tabs" role="tablist">${AV_TABS.map(([ic, l], i) => `<button type="button" role="tab" data-tab="${i}" class="${i ? '' : 'on'}"><span>${ic}</span>${l}</button>`).join('')}</div>
    <div id="av-controls">${AV_TABS.map(([, , keys], i) => `<div class="av-panel ${i ? 'hidden' : ''}" data-panel="${i}">${keys.map(k => avRow(k, ed.draft)).join('')}</div>`).join('')}</div>
    <div class="lbl">Ou use uma imagem sua</div>
    <div class="row2" style="margin-top:0"><label class="btn" for="av-file">🖼️ Escolher imagem</label><button type="button" class="btn" data-act="avatar-img-clear">Remover imagem</button></div>
    <input id="av-file" type="file" accept="image/*" hidden>
    <p class="hint">Funciona melhor com PNG de corpo inteiro e fundo transparente. A imagem substitui o boneco 3D.</p>
    <div class="row2 av-actions"><button class="btn" data-act="avatar-random">🎲 Aleatório</button><button class="btn primary" data-act="avatar-save">SALVAR</button></div>
    ${first ? '<button class="link" data-act="avatar-skip">Fazer depois</button>' : ''}`);
  const ctl = $('#av-controls');
  const tabs = $('.av-tabs');
  tabs.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]'); if (!t) return;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t));
    ctl.querySelectorAll('[data-panel]').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== t.dataset.tab));
  });
  let thumbKey = '';
  const thumbs = () => {
    const d = ed.draft, key = d.skin + d.hairColor + d.topColor;
    if (key === thumbKey) return;
    thumbKey = key;
    hairThumbs(d).then(map => ctl.querySelectorAll('[data-k="hair"]').forEach(b => {
      let img = b.querySelector('img');
      if (!img) { img = document.createElement('img'); img.alt = ''; b.prepend(img); }
      img.src = map[b.dataset.v];
    })).catch(() => {});
  };
  ed.sync = () => {
    ctl.querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', ed.draft[b.dataset.k] === b.dataset.v));
    const dress = ed.draft.top === 'dress';
    ctl.querySelectorAll('[data-row="bottom"],[data-row="bottomColor"]').forEach(x => x.classList.toggle('hidden', dress));
    ed.stage?.setAvatars({ a: ed.draft });
    thumbs();
  };
  ctl.addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    ed.draft[b.dataset.k] = b.dataset.v; ed.sync();
  });
  $('#av-file').addEventListener('change', async e => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { toast('Processando imagem…'); ed.draft.img = await fileToSprite(f); ed.sync(); }
    catch (x) { toast(x.message || 'Não foi possível usar essa imagem.'); }
  });
  ed.sync();
  const st = await createStage({ mode: 'single' });
  if (S.avEditor !== ed) { st.dispose(); return; }
  ed.stage = st; $('#av-prev').appendChild(st.el); st.setAvatars({ a: ed.draft });
}

/* ============================================================
   Perfil
   ============================================================ */
function openProfile() {
  const demo = S.be.mode === 'demo';
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  openSheet(`
    <h2 class="h-gta grad">PERFIL</h2>
    <form id="name-form" class="row2 tight"><label class="f">Seu nome<input name="n" maxlength="30" value="${esc(nameOf(me()))}"></label><button class="btn sm" type="submit">Salvar</button></form>
    <div class="box"><small>CÓDIGO DO CASAL</small><div class="code">${esc(S.user.coupleId)}</div>${S.partner ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><p style="margin:0">Conectado com <b class="her-c">${esc(partnerName())}</b> ❤️</p>${S.be.mode === 'demo' ? '' : '<button class="btn sm danger" data-act="leave-couple">Desconectar</button>'}</div>` : `<p>Envie este código para seu amor entrar.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn sm" data-act="copy-code">Copiar</button>${S.be.mode === 'demo' ? '' : '<button class="btn sm danger" data-act="leave-couple">Sair deste casal</button>'}</div>`}</div>
    <div class="card toggle-row"><div><b>Compartilhar localização</b><small>Só enquanto o app está aberto</small></div><button class="switch ${S.sharing ? 'on' : ''}" data-act="toggle-sharing"><i></i></button></div>
    ${perm !== 'unsupported' ? `<button class="btn" data-act="notif" ${perm === 'granted' ? 'disabled' : ''}>${perm === 'granted' ? '🔔 Notificações ativadas' : '🔔 Ativar notificações'}</button>` : ''}
    ${demo ? `<div class="box warn"><small>MODO DEMO</small><p>Os dados ficam só neste aparelho. Para sincronizar com sua esposa, configure o Firebase no arquivo <b>firebase-config.js</b> (veja o LEIA-ME).</p>
      <button class="btn" data-act="demo-switch">🔄 Testar como ${esc(partnerName())}</button>
      <button class="btn ghost" data-act="demo-reset">Recomeçar demo</button></div>`
      : `<button class="btn ghost" data-act="logout">Sair da conta</button>`}
    <p class="muted c tiny">Mapa © OpenStreetMap · CARTO</p>`);
  $('#name-form').addEventListener('submit', async e => {
    e.preventDefault(); const n = e.target.n.value.trim(); if (!n) return;
    await S.be.updateName(n); S.user.name = n; toast('Nome salvo'); closeSheet();
  });
}

/* ============================================================
   Notificações (enquanto o app está aberto ou em segundo plano recente)
   ============================================================ */
async function notify(title, body) {
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'mad-' + Date.now() });
    else new Notification(title, { body, icon: 'icons/icon-192.png' });
  } catch {}
  if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
}
function notifyMessages(list) {
  const first = S.seenMsg.size === 0;
  list.forEach(m => {
    if (S.seenMsg.has(m.id)) return;
    S.seenMsg.add(m.id);
    if (!first && m.from !== me() && m.ts > S.sessionStart && m.type === 'text') notify(nameOf(m.from), m.text);
  });
}
function notifyMissions(list) {
  const first = Object.keys(S.seenMission).length === 0;
  list.forEach(m => {
    const prev = S.seenMission[m.id];
    S.seenMission[m.id] = m.status;
    if (first || prev === m.status) return;
    if (!prev && m.assignedTo === me()) { notify('🎯 Nova missão!', `${m.title}${m.place ? ' — ' + m.place.name : ''}`); if (!document.hidden) toast(`🎯 Nova missão: ${m.title}`, 4000); }
    if (prev === 'aberta' && m.status === 'concluida' && m.createdBy === me()) notify('✅ Missão concluída', `${nameOf(m.assignedTo)} concluiu: ${m.title}. Avalie!`);
    if (prev === 'concluida' && m.status === 'avaliada' && m.assignedTo === me()) {
      notify('⭐ Você foi avaliado', `${stars(m.rating)} em ${m.title}`);
      if (!document.hidden) bigOverlay(stars(m.rating), `${nameOf(m.createdBy)} avaliou: ${m.title}`, 'gold');
    }
  });
}

/* ============================================================
   Ações (cliques)
   ============================================================ */
const actions = {
  'auth-mode': el => setAuthMode(el.dataset.mode),
  'reset-pw': async () => {
    const email = $('#auth-form').email.value.trim();
    if (!email) { $('#auth-err').textContent = 'Digite seu e-mail acima primeiro.'; return; }
    try { await S.be.resetPassword(email); toast('Enviamos um link para seu e-mail.'); } catch (x) { $('#auth-err').textContent = x.message; }
  },
  'auth-method': el => setAuthMethod(el.dataset.m),
  'phone-back': () => { $('#code-form').classList.add('hidden'); $('#phone-form').classList.remove('hidden'); $('#auth-err').textContent = ''; },
  'google': async el => {
    $('#auth-err').textContent = '';
    el.disabled = true;
    try { const u = await S.be.signInGoogle(); if (u) handleUser(u); }
    catch (x) { $('#auth-err').textContent = x.message; }
    el.disabled = false;
  },
  'couple-create': async el => {
    $('#couple-err').textContent = '';
    const name = await saveCoupleName(); if (!name) return;
    el.disabled = true;
    try { const c = await S.be.createCouple(name); S.user.coupleId = c; startSession(); setTab('loc'); }
    catch (x) { $('#couple-err').textContent = x.message; }
    el.disabled = false;
  },
  'leave-couple': async el => {
    const quem = S.partner ? partnerName() : 'este casal';
    if (!confirm(`Desconectar de ${quem}? Você sai do casal e poderá criar um novo ou entrar com outro código. A outra pessoa continua com o código atual.`)) return;
    el.disabled = true;
    try {
      await S.be.leaveCouple();
      closeSheet(); stopSession();
      S.user.coupleId = null;
      $('#couple-name').value = S.user.name || '';
      $('#couple-err').textContent = '';
      showScreen('couple');
      toast('Você saiu do casal.');
    } catch (x) { el.disabled = false; toast(x.message || 'Não foi possível desconectar.'); }
  },
  'avatar-edit': () => openAvatarEditor(false),
  'avatar-skip': () => closeSheet(),
  'avatar-img-clear': () => { const ed = S.avEditor; if (!ed) return; ed.draft.img = ''; ed.sync(); },
  'scroll-stats': () => $('#rel-stats')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
  'avatar-random': () => { const ed = S.avEditor; if (!ed) return; Object.assign(ed.draft, randomAvatar(), { gender: ed.draft.gender }); ed.sync(); },
  'avatar-save': async el => {
    const ed = S.avEditor; if (!ed) return;
    el.disabled = true;
    try {
      const av = sanitizeAvatar(ed.draft);
      await S.be.setAvatar(av);
      S.user.avatar = av;
      closeSheet(); renderRel();
      toast('Personagem salvo! 🎉');
    } catch (x) { el.disabled = false; toast(x.message || 'Não foi possível salvar.'); }
  },
  'logout': async () => { closeSheet(); stopSession(); await S.be.signOut(); },
  'profile': openProfile,
  'close-sheet': closeSheet,
  'toggle-drawer': () => toggleDrawer(),
  'drawer-filter': el => { S.drawerFilter = el.dataset.k; renderMissions(); toggleDrawer(true); },
  'mission': el => openMissionDetail(el.dataset.id),
  'new-mission': () => openMissionForm(),
  'toggle-pois': togglePois,
  'goto-place': el => gotoSaved(el.dataset.k),
  'save-place': el => { const p = placeFromRef(el.dataset.ref); if (p) savePlace(el.dataset.k, p); },
  'saved-mission': el => { const p = S.places?.[el.dataset.k]; S.map.closePopup(); if (p) openMissionForm({ place: { ...p }, emoji: p.emoji }); },
  'saved-change': el => { S.map.closePopup(); toast(`Busque o novo endereço (ou CEP) e toque em “Salvar como ${SAVED[el.dataset.k][1]}”.`, 4200); setTimeout(() => $('#search-input').focus(), 200); },
  'saved-remove': async el => {
    const k = el.dataset.k;
    if (!confirm(`Remover ${SAVED[k][1]} do mapa?`)) return;
    const next = { ...S.places }; delete next[k];
    try { await persistPlaces(next); S.map.closePopup(); toast('Endereço removido.'); } catch (x) { toast(x.message || 'Não foi possível remover.'); }
  },
  'pick-hint': () => toast('Segure o dedo em qualquer ponto do mapa para criar uma missão ali.'),
  'center-me': () => { closeSheet(); centerOn(me()); },
  'center-partner': () => { closeSheet(); if (S.partner) centerOn(S.partner); else toast('Seu amor ainda não entrou no casal.'); },
  'fit-all': fitAll,
  'search-pick': el => pickSearch(+el.dataset.i),
  'place-mission': el => { const p = placeFromRef(el.dataset.ref); S.map.closePopup(); if (p) openMissionForm({ place: p, emoji: p.emoji }); },
  'draft-emoji': el => { S.draft.emoji = el.dataset.e; $$('.emoji-row button').forEach(b => b.classList.toggle('on', b === el)); },
  'draft-clear-place': () => { S.draft.place = null; openMissionForm(); },
  'draft-pick-poi': () => {
    closeSheet(); setTab('map'); toggleDrawer(false);
    if (!S.poisOn) togglePois(); else loadPois();
    toast('Toque em um comércio no mapa e em “Criar missão aqui” 🏪', 4000);
  },
  'draft-pick-search': () => { closeSheet(); setTab('map'); toggleDrawer(false); setTimeout(() => $('#search-input').focus(), 250); },
  'draft-my-loc': () => {
    if (!S.myPos) return toast('Ainda sem sua localização.');
    S.draft.place = { name: S.lastAddr?.address?.split(' · ')[0] || 'Onde eu estava', lat: S.myPos.lat, lng: S.myPos.lng, cat: 'Ponto', emoji: '📍' };
    openMissionForm();
  },
  'goto': el => { const m = S.missions.find(x => x.id === el.dataset.id); closeSheet(); setTab('map'); toggleDrawer(false); if (m?.place) flyTo(m.place.lat, m.place.lng, 17); },
  'complete': el => completeMission(el.dataset.id),
  'cancel-mission': el => cancelMission(el.dataset.id),
  'rate': el => openRate(el.dataset.id),
  'star': el => setStar(+el.dataset.n),
  'send-rate': sendRate,
  'quick': el => S.be.sendMessage({ type: 'text', text: el.dataset.q }),
  'toggle-sharing': el => {
    S.sharing = !S.sharing; LS.set('mad_sharing', S.sharing);
    $$('[data-act=toggle-sharing]').forEach(b => b.classList.toggle('on', S.sharing));
    if (S.sharing) { startLocation(); toast('Compartilhando localização 📍'); } else { stopLocation(); toast('Localização pausada'); }
    renderLoc();
  },
  'copy-code': async () => {
    const txt = `Entra no nosso app Missões a Dois com o código: ${S.user.coupleId}`;
    try { if (navigator.share) await navigator.share({ text: txt }); else { await navigator.clipboard.writeText(S.user.coupleId); toast('Código copiado!'); } }
    catch { try { await navigator.clipboard.writeText(S.user.coupleId); toast('Código copiado!'); } catch { toast(S.user.coupleId); } }
  },
  'notif': async el => {
    const r = await Notification.requestPermission();
    if (r === 'granted') { el.textContent = '🔔 Notificações ativadas'; el.disabled = true; toast('Pronto! Você recebe avisos enquanto o app estiver rodando.'); }
  },
  'demo-switch': () => S.be.switchUser(),
  'demo-reset': () => { if (confirm('Apagar os dados de demonstração?')) S.be.reset(); }
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) {
    if (!e.target.closest('.search, .search-results')) $('#search-results').classList.add('hidden');
    return;
  }
  const fn = actions[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { renderLoc(); renderPlayers(); if (S.myPos) sendLocation(true); }
});
setInterval(() => { if (S.user && !document.hidden) { renderLoc(); renderPlayers(); } }, 30000);

boot();
