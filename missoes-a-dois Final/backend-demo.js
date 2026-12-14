// Backend de demonstração: tudo fica salvo só neste aparelho (localStorage).
// Serve para ver o app funcionando antes de configurar o Firebase.
// Dá para "trocar de pessoa" no perfil e testar o fluxo completo sozinho.
const KEY = 'mad_demo_v1';
const UKEY = 'mad_demo_uid';
const EU = 'demo-eu';
const ELA = 'demo-ela';

const rid = () => Math.random().toString(36).slice(2, 11);
const MIN = 60000, H = 60 * MIN, D = 24 * H;

function seed() {
  const now = Date.now();
  const base = { lat: -23.4745, lng: -46.5845 };
  const pad = { name: 'Padaria Jardim Brasil', lat: -23.4729, lng: -46.5862, cat: 'Padaria', emoji: '🥖' };
  const mk = (o) => ({ id: rid(), desc: '', reward: '', deadline: null, doneAt: null, rating: null, feedback: '', ratedAt: null, ...o });
  const missions = [
    mk({ title: 'Buscar pão fresquinho', emoji: '🥖', place: pad, createdBy: ELA, assignedTo: EU, status: 'aberta',
      desc: 'Uns 6 pãezinhos bem moreninhos, por favor!', reward: 'Um cafuné caprichado', createdAt: now - 25 * MIN }),
    mk({ title: 'Escolher o filme de hoje', emoji: '🍿', place: null, createdBy: EU, assignedTo: ELA, status: 'concluida',
      createdAt: now - 5 * H, doneAt: now - 40 * MIN, doneNote: 'Escolhi uma comédia romântica 😏' }),
    mk({ title: 'Comprar flores', emoji: '💐', place: { name: 'Floricultura da Praça', lat: -23.4768, lng: -46.5811, cat: 'Floricultura' },
      createdBy: ELA, assignedTo: EU, status: 'avaliada', createdAt: now - 3 * D, doneAt: now - 3 * D + 2 * H, rating: 5, feedback: 'Amei as rosas!', ratedAt: now - 3 * D + 3 * H }),
    mk({ title: 'Frutas da feira', emoji: '🍎', place: { name: 'Feira de Domingo', lat: -23.4712, lng: -46.5827, cat: 'Feira' },
      createdBy: EU, assignedTo: ELA, status: 'avaliada', createdAt: now - 2 * D, doneAt: now - 2 * D + 90 * MIN, rating: 4, feedback: 'Esqueceu a banana, mas ok 😂', ratedAt: now - 2 * D + 2 * H }),
    mk({ title: 'Remédio na farmácia', emoji: '💊', place: { name: 'Drogaria Central', lat: -23.4781, lng: -46.5880, cat: 'Farmácia' },
      createdBy: ELA, assignedTo: EU, status: 'avaliada', createdAt: now - D - 4 * H, doneAt: now - D - 3 * H, rating: 5, feedback: 'Rápido demais!', ratedAt: now - D }),
    mk({ title: 'Café especial', emoji: '☕', place: { name: 'Café Esquina', lat: -23.4751, lng: -46.5899, cat: 'Café' },
      createdBy: EU, assignedTo: ELA, status: 'avaliada', createdAt: now - 20 * H, doneAt: now - 18 * H, rating: 5, feedback: 'Perfeito', ratedAt: now - 17 * H })
  ];
  return {
    v: 1,
    couple: { members: [EU, ELA], names: { [EU]: 'Você', [ELA]: 'Esposa' }, createdAt: now - 7 * D },
    locations: {
      [ELA]: { lat: base.lat + 0.0032, lng: base.lng - 0.0041, acc: 12, address: 'Perto da praça', battery: 0.72, charging: false, updatedAt: now - 3 * MIN, seed: true },
      [EU]: { lat: base.lat, lng: base.lng, acc: 15, address: 'Jardim Brasil, São Paulo', battery: 0.55, charging: true, updatedAt: now - 1 * MIN, seed: true }
    },
    messages: [
      { id: rid(), type: 'text', text: 'Bom dia, amor ❤️', from: ELA, ts: now - 40 * MIN },
      { id: rid(), type: 'text', text: 'Bom diaaa! Já vi a missão 😂', from: EU, ts: now - 35 * MIN },
      { id: rid(), type: 'system', text: '🎯 Nova missão para Você: Buscar pão fresquinho — Padaria Jardim Brasil', from: ELA, ts: now - 25 * MIN }
    ],
    missions
  };
}

function distM(a, b) {
  const R = 6371000, t = x => x * Math.PI / 180;
  const dLat = t(b.lat - a.lat), dLng = t(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function createDemoBackend() {
  const subs = { couple: new Set(), locations: new Set(), messages: new Set(), missions: new Set() };
  let mem = null;

  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && d.v === 1) return d;
    } catch {}
    if (mem) return mem;
    const s = seed(); save(s); return s;
  }
  function save(d) { mem = d; try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} }
  let data = load();

  const uid = () => { try { return localStorage.getItem(UKEY) || EU; } catch { return EU; } };
  const clone = o => JSON.parse(JSON.stringify(o));
  function view(ch) {
    if (ch === 'couple') return clone(data.couple);
    if (ch === 'locations') return clone(data.locations);
    if (ch === 'messages') return clone(data.messages.slice(-250));
    return clone([...data.missions].sort((a, b) => b.createdAt - a.createdAt));
  }
  function emit(ch) { subs[ch].forEach(cb => cb(view(ch))); }
  function mut(ch, fn) { data = load(); fn(data); save(data); emit(ch); }
  function sub(ch, cb) { subs[ch].add(cb); setTimeout(() => cb(view(ch)), 0); return () => subs[ch].delete(cb); }

  window.addEventListener('storage', e => {
    if (e.key === KEY) { data = load(); Object.keys(subs).forEach(emit); }
  });

  return {
    mode: 'demo',
    onAuth(cb) {
      setTimeout(() => cb({ uid: uid(), name: data.couple.names[uid()], coupleId: 'DEMO42', avatar: data.couple.avatars?.[uid()] || null, places: data.couple.places?.[uid()] || {} }), 250);
    },
    signOut() { this.reset(); },
    subCouple: cb => sub('couple', cb),
    subLocations: cb => sub('locations', cb),
    subMessages: cb => sub('messages', cb),
    subMissions: cb => sub('missions', cb),
    async setLocation(loc) {
      mut('locations', d => {
        const me = uid(), other = me === EU ? ELA : EU;
        d.locations[me] = { ...loc, updatedAt: Date.now() };
        const o = d.locations[other];
        // Se a localização simulada da outra pessoa estiver longe, traz ela para perto de você.
        if (o && o.seed && distM(o, loc) > 3000) {
          d.locations[other] = { ...o, lat: loc.lat + 0.0032, lng: loc.lng - 0.0041, address: 'Perto de você (simulado)', updatedAt: Date.now() - 3 * MIN };
        }
      });
    },
    async sendMessage(m) { mut('messages', d => d.messages.push({ id: rid(), ...m, from: uid(), ts: Date.now() })); },
    async createMission(m) { const id = rid(); mut('missions', d => d.missions.push({ id, ...m })); return id; },
    async updateMission(id, p) { mut('missions', d => { const x = d.missions.find(m => m.id === id); if (x) Object.assign(x, p); }); },
    async updateName(n) { mut('couple', d => { d.couple.names[uid()] = n; }); },
    async leaveCouple() { this.reset(); },
    async setAvatar(av) { mut('couple', d => { d.couple.avatars = d.couple.avatars || {}; d.couple.avatars[uid()] = av; }); },
    async setPlaces(p) { mut('couple', d => { d.couple.places = d.couple.places || {}; d.couple.places[uid()] = p; }); },
    switchUser() { try { localStorage.setItem(UKEY, uid() === EU ? ELA : EU); } catch {} location.reload(); },
    reset() { try { localStorage.removeItem(KEY); localStorage.removeItem(UKEY); } catch {} location.reload(); }
  };
}
