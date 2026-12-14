// Personagens 3D do casal: modelos estilizados (low-poly) gerados por código, sem arquivos externos.
// O Three.js é carregado só quando a aba Relacionamento precisa dele.
const THREE_URL = 'https://unpkg.com/three@0.160.0/build/three.module.js';
let _T = null;
export async function loadThree() {
  if (!_T) _T = await import(THREE_URL);
  return _T;
}

/* ============================================================
   Opções do criador
   ============================================================ */
export const SKINS = ['#ffe0c7', '#f6c9a3', '#e5a877', '#c98a5b', '#a96b3f', '#7d4a2a', '#5b3520', '#3b2315'];
export const HAIR_COLORS = ['#1a1210', '#3b2417', '#6b4226', '#a5682a', '#d9a441', '#f1d98a', '#8c8c8c', '#d94a4a', '#4a7bd9', '#c43d9a'];
export const CLOTH_COLORS = ['#ffffff', '#1c1c24', '#ff3d9a', '#ff9a3c', '#ffd23f', '#3ddc84', '#19e3d1', '#4da3ff', '#7a4dff', '#d94a4a', '#8b6b4a', '#5a6270'];
export const OPTIONS = {
  gender: [['auto', 'Automático'], ['f', 'Mulher'], ['m', 'Homem']],
  build: [['slim', 'Magro'], ['mid', 'Médio'], ['strong', 'Forte']],
  height: [['low', 'Baixa'], ['mid', 'Média'], ['tall', 'Alta']],
  hair: [['bald', 'Careca'], ['buzz', 'Raspado'], ['short', 'Curto'], ['long', 'Longo'], ['ponytail', 'Rabo'], ['bun', 'Coque'], ['curly', 'Cacheado'], ['afro', 'Black power'], ['curlylong', 'Cacheado longo'], ['wavy', 'Ondulado'], ['chanel', 'Chanel'], ['braids', 'Duas tranças'], ['sidebraid', 'Trança lateral'], ['boxbraids', 'Box braids']],
  beard: [['none', 'Sem'], ['stubble', 'Barba rala'], ['full', 'Barba cheia']],
  top: [['tee', 'Camiseta'], ['tank', 'Regata'], ['jacket', 'Jaqueta'], ['dress', 'Vestido']],
  bottom: [['pants', 'Calça'], ['shorts', 'Short'], ['skirt', 'Saia']],
  acc: [['none', 'Nenhum'], ['glasses', 'Óculos'], ['shades', 'Escuros'], ['cap', 'Boné']]
};

const pick = (list, v, d) => (list.some(([k]) => k === v) ? v : d);
const col = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);

// Garante que qualquer dado vindo do banco vira um avatar válido.
export function sanitizeAvatar(a) {
  a = a && typeof a === 'object' ? a : {};
  return {
    gender: pick(OPTIONS.gender, a.gender, 'auto'),
    build: pick(OPTIONS.build, a.build, 'mid'),
    height: pick(OPTIONS.height, a.height, 'mid'),
    skin: col(a.skin, SKINS[1]),
    hair: pick(OPTIONS.hair, a.hair, 'short'),
    hairColor: col(a.hairColor, HAIR_COLORS[1]),
    beard: pick(OPTIONS.beard, a.beard, 'none'),
    top: pick(OPTIONS.top, a.top, 'tee'),
    topColor: col(a.topColor, '#ff3d9a'),
    bottom: pick(OPTIONS.bottom, a.bottom, 'pants'),
    bottomColor: col(a.bottomColor, '#1c1c24'),
    shoeColor: col(a.shoeColor, '#ffffff'),
    acc: pick(OPTIONS.acc, a.acc, 'none'),
    // imagem própria (PNG/WebP/JPEG pequena em base64) que substitui o boneco 3D
    img: typeof a.img === 'string' && a.img.length < 260000 && /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(a.img) ? a.img : ''
  };
}
export const defaultAvatar = () => sanitizeAvatar({});

export function randomAvatar() {
  const r = list => list[Math.floor(Math.random() * list.length)];
  const o = k => r(OPTIONS[k])[0];
  return sanitizeAvatar({
    build: o('build'), height: o('height'), skin: r(SKINS), hair: o('hair'), hairColor: r(HAIR_COLORS),
    beard: o('beard'), top: o('top'), topColor: r(CLOTH_COLORS), bottom: o('bottom'),
    bottomColor: r(CLOTH_COLORS), shoeColor: r(CLOTH_COLORS), acc: o('acc')
  });
}

/* ============================================================
   Construção do personagem (pés em y = 0, olhando para +z)
   ============================================================ */
export function buildCharacter(THREE, avatar, ghost = false) {
  const a = sanitizeAvatar(avatar);
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);

  const shade = (hex, f) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({
    color: ghost ? '#6d5a95' : c,
    roughness: o.rough ?? 0.72,
    metalness: o.metal ?? 0,
    transparent: ghost || o.opacity != null,
    opacity: ghost ? 0.5 : (o.opacity ?? 1),
    side: o.side || THREE.FrontSide
  });
  const mesh = (geo, mat, parent, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
  };

  const W = { slim: 0.15, mid: 0.175, strong: 0.205 }[a.build]; // raio dos ombros
  const waist = W * 0.82;
  const dress = a.top === 'dress';
  const skin = M(a.skin), hairM = M(a.hairColor), topM = M(a.topColor), botM = M(a.bottomColor);
  const shoeM = M(a.shoeColor), soleM = M('#f2f2f2');

  /* ---- pernas e calçados ---- */
  const knees = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.088, 0.92, 0); body.add(leg);
    const upperMat = (!dress && a.bottom !== 'skirt') ? botM : skin;
    const lowerMat = (!dress && a.bottom === 'pants') ? botM : skin;
    mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.46, 14), upperMat, leg, 0, -0.23, 0);
    const knee = new THREE.Group(); knee.position.y = -0.46; leg.add(knee); knees.push(knee);
    mesh(new THREE.SphereGeometry(0.059, 12, 10), lowerMat, knee);
    mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.44, 14), lowerMat, knee, 0, -0.22, 0);
    mesh(new THREE.BoxGeometry(0.115, 0.07, 0.25), shoeM, knee, 0, -0.425, 0.045);
    mesh(new THREE.BoxGeometry(0.12, 0.02, 0.26), soleM, knee, 0, -0.455, 0.045);
  }

  /* ---- quadril, saia e vestido ---- */
  const hips = mesh(new THREE.CylinderGeometry(waist * 1.08, waist * 1.12, 0.16, 18), dress ? topM : botM, body, 0, 0.95, 0);
  hips.scale.z = 0.66;
  if (dress) {
    const sk = mesh(new THREE.CylinderGeometry(waist * 1.1, 0.3, 0.46, 22, 1, true), M(a.topColor, { side: THREE.DoubleSide }), body, 0, 0.72, 0);
    sk.scale.z = 0.85;
  } else if (a.bottom === 'skirt') {
    const sk = mesh(new THREE.CylinderGeometry(waist * 1.1, 0.27, 0.36, 20, 1, true), M(a.bottomColor, { side: THREE.DoubleSide }), body, 0, 0.76, 0);
    sk.scale.z = 0.85;
  }

  /* ---- tronco, braços e pescoço ---- */
  const torso = new THREE.Group(); torso.position.y = 1.17; body.add(torso);
  const tm = mesh(new THREE.CylinderGeometry(W, waist, 0.5, 20), topM, torso);
  tm.scale.z = 0.62;
  const fz = ((W + waist) / 2) * 0.62;
  if (a.top === 'jacket') {
    mesh(new THREE.BoxGeometry(0.1, 0.46, 0.01), M('#f2f2f2'), torso, 0, 0, fz + 0.002);
    const collar = mesh(new THREE.TorusGeometry(0.068, 0.02, 8, 18), topM, torso, 0, 0.245, 0);
    collar.rotation.x = Math.PI / 2;
  }
  mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.1, 12), skin, torso, 0, 0.29, 0);

  const arms = [], elbows = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * (W + 0.025), 0.21, 0); sh.rotation.z = s * 0.1; torso.add(sh);
    const full = a.top === 'jacket';
    const short = a.top === 'tee';
    const sleeveMat = full ? topM : skin;
    mesh(new THREE.SphereGeometry(0.056, 14, 12), (a.top === 'tank' || dress) ? skin : topM, sh);
    mesh(new THREE.CylinderGeometry(0.05, 0.044, 0.3, 12), sleeveMat, sh, 0, -0.15, 0);
    if (short) mesh(new THREE.CylinderGeometry(0.057, 0.055, 0.15, 12), topM, sh, 0, -0.085, 0);
    const elbow = new THREE.Group(); elbow.position.y = -0.3; elbow.rotation.x = -0.25; sh.add(elbow);
    mesh(new THREE.SphereGeometry(0.044, 12, 10), sleeveMat, elbow);
    mesh(new THREE.CylinderGeometry(0.043, 0.036, 0.27, 12), sleeveMat, elbow, 0, -0.135, 0);
    mesh(new THREE.SphereGeometry(0.043, 12, 10), skin, elbow, 0, -0.29, 0);
    arms.push(sh); elbows.push(elbow);
  }

  /* ---- cabeça e rosto ---- */
  const head = new THREE.Group(); head.position.set(0, 1.6, 0); body.add(head);
  mesh(new THREE.SphereGeometry(0.12, 28, 20), skin, head).scale.set(1, 1.14, 1.04);
  for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.026, 10, 8), skin, head, s * 0.118, -0.005, 0).scale.set(0.5, 1, 0.9);

  if (!ghost) {
    const mouthZ = a.beard !== 'none' ? 0.128 : 0.113;
    for (const s of [-1, 1]) {
      mesh(new THREE.SphereGeometry(0.021, 12, 10), M('#ffffff'), head, s * 0.045, 0.012, 0.116).scale.z = 0.55;
      mesh(new THREE.SphereGeometry(0.012, 10, 8), M('#1b1020'), head, s * 0.045, 0.012, 0.124);
      const brow = mesh(new THREE.BoxGeometry(0.05, 0.011, 0.012), hairM, head, s * 0.046, 0.05, 0.118);
      brow.rotation.z = -s * 0.12;
    }
    mesh(new THREE.SphereGeometry(0.02, 10, 8), M(shade(a.skin, 0.88)), head, 0, -0.012, 0.124);
    mesh(new THREE.BoxGeometry(0.045, 0.01, 0.01), M('#a5454f'), head, 0, -0.058, mouthZ);
  }

  /* ---- barba ---- */
  if (a.beard !== 'none') {
    const full = a.beard === 'full';
    const bm = full ? hairM : M(shade(a.skin, 0.7), { opacity: 0.75 });
    const geo = new THREE.SphereGeometry(0.127, 24, 14, 0, Math.PI * 2, Math.PI * (full ? 0.58 : 0.64), Math.PI * 0.4);
    mesh(geo, bm, head).scale.set(1, 1.14, 1.05);
  }

  /* ---- cabelo ---- */
  if (a.hair !== 'bald') {
    const base = new THREE.Group(); base.scale.set(1, 1.14, 1.05); head.add(base);
    const tilt = new THREE.Group(); tilt.rotation.x = -0.5; base.add(tilt);
    const cap = (r, th) => mesh(new THREE.SphereGeometry(r, 28, 16, 0, Math.PI * 2, 0, Math.PI * th), hairM, tilt);
    const ball = (r, x, y, z) => mesh(new THREE.SphereGeometry(r, 8, 8), hairM, head, x, y, z);
    // mechas em volta das laterais e da nuca (o rosto fica livre)
    const around = (n, R, fn) => { for (let i = 0; i < n; i++) { const t = Math.PI * (0.45 + 1.1 * i / (n - 1)); fn(Math.sin(t) * R, Math.cos(t) * R, i); } };
    const braid = (p, q, r, n) => {
      for (let i = 0; i <= n; i++) {
        const t = i / n, z = i % 2 ? r * 0.35 : -r * 0.35;
        ball(r * (1 - t * 0.3), p[0] + (q[0] - p[0]) * t + z, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t).scale.y = 1.2;
      }
      mesh(new THREE.SphereGeometry(r * 0.75, 8, 8), M('#ff3d9a'), head, q[0], q[1] - r * 0.8, q[2]);
    };
    switch (a.hair) {
      case 'curlylong': {
        cap(0.134, 0.47);
        for (let row = 0; row < 7; row++) around(9 + (row % 2), 0.13 + row * 0.006, (x, z) => ball(0.045, x, 0.06 - row * 0.062, z - 0.02 - row * 0.008));
        for (let i = -3; i <= 3; i++) ball(0.035, i * 0.036, 0.135 - Math.abs(i) * 0.012, 0.07);
        break;
      }
      case 'wavy': {
        cap(0.134, 0.47);
        for (let row = 0; row < 8; row++) around(9, 0.125 + (row % 2) * 0.018, (x, z) => ball(0.042, x, 0.03 - row * 0.052, z - 0.025 - row * 0.008));
        break;
      }
      case 'chanel': {
        cap(0.136, 0.48);
        around(13, 0.118, (x, z) => ball(0.05, x, -0.04, z - 0.01).scale.set(0.9, 2.1, 0.9));
        break;
      }
      case 'braids': {
        cap(0.134, 0.48);
        for (const s of [-1, 1]) braid([s * 0.12, -0.02, 0], [s * 0.12, -0.46, 0.13], 0.038, 11);
        break;
      }
      case 'sidebraid': {
        cap(0.134, 0.48);
        ball(0.075, -0.05, -0.04, -0.09);
        braid([0.09, -0.07, -0.06], [0.11, -0.5, 0.14], 0.052, 10);
        break;
      }
      case 'boxbraids': {
        cap(0.135, 0.48);
        around(15, 0.135, (x, z) => braid([x * 0.95, 0.02, z], [x * 1.25, -0.42, z * 1.1 - 0.05], 0.019, 14));
        break;
      }
      case 'buzz': cap(0.128, 0.45); break;
      case 'short': {
        cap(0.133, 0.46);
        mesh(new THREE.SphereGeometry(0.075, 14, 12), hairM, head, 0, 0.125, 0.04).scale.set(1.3, 0.7, 1.2);
        break;
      }
      case 'long': {
        cap(0.133, 0.47);
        mesh(new THREE.SphereGeometry(0.14, 16, 14), hairM, head, 0, -0.15, -0.08).scale.set(1, 1.9, 0.6);
        for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.05, 12, 10), hairM, head, s * 0.12, -0.09, -0.01).scale.set(0.6, 2.6, 1.2);
        break;
      }
      case 'ponytail': {
        cap(0.133, 0.47);
        mesh(new THREE.SphereGeometry(0.04, 10, 8), M(shade(a.hairColor, 0.6)), head, 0, 0.03, -0.125);
        const tail = mesh(new THREE.CapsuleGeometry(0.035, 0.18, 6, 10), hairM, head, 0, -0.03, -0.16);
        tail.rotation.x = 0.6;
        break;
      }
      case 'bun': {
        cap(0.133, 0.47);
        mesh(new THREE.SphereGeometry(0.06, 14, 12), hairM, head, 0, 0.15, -0.045);
        break;
      }
      case 'curly': {
        cap(0.13, 0.5);
        const rings = [[0, 1], [0.6, 6], [1.05, 10], [1.4, 14]];
        for (const [phi, n] of rings) {
          for (let i = 0; i < n; i++) {
            const psi = (i / n) * Math.PI * 2 + phi;
            const r = 0.128;
            mesh(new THREE.SphereGeometry(0.045, 8, 8), hairM, tilt, r * Math.sin(phi) * Math.cos(psi), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(psi));
          }
        }
        break;
      }
      case 'afro': {
        const af = mesh(new THREE.SphereGeometry(0.165, 20, 16), hairM, head, 0, 0.09, -0.06);
        af.scale.set(1, 1, 0.95);
        break;
      }
    }
  }

  /* ---- acessórios ---- */
  const dark = '#1b1b22';
  if (a.acc === 'glasses') {
    for (const s of [-1, 1]) {
      mesh(new THREE.TorusGeometry(0.034, 0.0052, 8, 20), M(dark), head, s * 0.046, 0.014, 0.126);
      mesh(new THREE.BoxGeometry(0.005, 0.005, 0.12), M(dark), head, s * 0.1, 0.016, 0.07);
    }
    mesh(new THREE.BoxGeometry(0.02, 0.005, 0.005), M(dark), head, 0, 0.02, 0.128);
  } else if (a.acc === 'shades') {
    for (const s of [-1, 1]) {
      mesh(new THREE.BoxGeometry(0.066, 0.04, 0.012), M('#0b0b10', { metal: 0.6, rough: 0.25 }), head, s * 0.046, 0.014, 0.13);
      mesh(new THREE.BoxGeometry(0.006, 0.008, 0.12), M(dark), head, s * 0.1, 0.02, 0.07);
    }
    mesh(new THREE.BoxGeometry(0.03, 0.006, 0.006), M(dark), head, 0, 0.026, 0.13);
  } else if (a.acc === 'cap') {
    const dome = mesh(new THREE.SphereGeometry(0.14, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), topM, head, 0, 0.05, 0);
    dome.scale.set(1, 1, 1.07); dome.rotation.x = -0.2;
    const brim = mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.01, 24, 1, false, -Math.PI * 0.55, Math.PI * 1.1), topM, head, 0, 0.052, 0.075);
    brim.scale.z = 1.2; brim.rotation.x = 0.12;
  }

  const hs = { low: 0.94, mid: 1, tall: 1.07 }[a.height];
  body.scale.setScalar(hs);
  g.userData = { head, torso, arms, elbows, knees, hs };
  return g;
}

// Imagem do usuário (recorte com fundo transparente) como cartaz em pé no palco.
function buildSprite(THREE, dataUrl) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.02, side: THREE.DoubleSide, opacity: 0 });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  plane.position.y = 0.98; plane.scale.set(0.0001, 1.96, 1);
  g.add(plane);
  new THREE.TextureLoader().load(dataUrl, tex => {
    tex.colorSpace = THREE.SRGBColorSpace;
    mat.map = tex; mat.opacity = 1; mat.needsUpdate = true;
    plane.scale.x = 1.96 * (tex.image.width / tex.image.height);
  });
  g.userData = { sprite: plane };
  return g;
}

function disposeTree(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.map?.dispose(); m.dispose(); });
  });
}

/* ============================================================
   Palco: canvas 3D com 1 ou 2 personagens
   mode 'pair'  → casal (você à esquerda, parceiro(a) à direita)
   mode 'single'→ editor (um personagem só)
   ============================================================ */
function fallback(el, msg) {
  el.innerHTML = `<div class="av-fallback">${msg}</div>`;
  return { el, setAvatars() {}, setMood() {}, resize() {}, dispose() {} };
}

export async function createStage({ mode = 'pair' } = {}) {
  const el = document.createElement('div');
  el.className = 'avatar-stage' + (mode === 'single' ? ' small' : '');
  let THREE;
  try { THREE = await loadThree(); } catch { return fallback(el, 'Não foi possível carregar o 3D. Confira a internet.'); }
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return fallback(el, 'Este aparelho não suporta gráficos 3D.'); }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  el.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  const pair = mode === 'pair';

  scene.add(new THREE.HemisphereLight(0xffd9b8, 0x3a1a5a, 1.15));
  const sun = new THREE.DirectionalLight(0xffb27a, 2.1); sun.position.set(3, 4, 3); scene.add(sun);
  const rimPink = new THREE.DirectionalLight(0xff3d9a, 1.6); rimPink.position.set(-3, 2, -3); scene.add(rimPink);
  const rimTeal = new THREE.DirectionalLight(0x19e3d1, 1.1); rimTeal.position.set(3, 2, -3); scene.add(rimTeal);

  const root = new THREE.Group(); scene.add(root);
  const slots = pair
    ? [{ x: -0.5, ry: 0.28, ring: 0x19e3d1 }, { x: 0.5, ry: -0.28, ring: 0xff3d9a }]
    : [{ x: 0, ry: 0.25, ring: 0xff3d9a }];
  const chars = slots.map(() => null);

  // anéis neon no chão
  slots.forEach(s => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.45, 48), new THREE.MeshBasicMaterial({ color: s.ring, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(s.x, 0.006, 0); root.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), new THREE.MeshBasicMaterial({ color: s.ring, transparent: true, opacity: 0.16, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(s.x, 0.005, 0); root.add(disc);
  });

  // coração flutuando entre os dois
  let heart = null;
  if (pair) {
    const sh = new THREE.Shape();
    sh.moveTo(0.25, 0.25);
    sh.bezierCurveTo(0.25, 0.25, 0.2, 0, 0, 0);
    sh.bezierCurveTo(-0.3, 0, -0.3, 0.35, -0.3, 0.35);
    sh.bezierCurveTo(-0.3, 0.55, -0.15, 0.77, 0.25, 0.95);
    sh.bezierCurveTo(0.6, 0.77, 0.8, 0.55, 0.8, 0.35);
    sh.bezierCurveTo(0.8, 0.35, 0.8, 0, 0.5, 0);
    sh.bezierCurveTo(0.35, 0, 0.25, 0.25, 0.25, 0.25);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
    geo.center(); geo.rotateZ(Math.PI);
    heart = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xff3d9a, emissive: 0xff3d9a, emissiveIntensity: 0.45, roughness: 0.4 }));
    heart.scale.setScalar(0.22); heart.position.set(0, 2.02, 0);
    root.add(heart);
  }

  /* ---- arrastar para girar ---- */
  let yaw = 0, targetYaw = 0, dragging = false, lastX = 0;
  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; try { canvas.setPointerCapture(e.pointerId); } catch {} });
  canvas.addEventListener('pointermove', e => { if (!dragging) return; targetYaw += (e.clientX - lastX) * 0.012; lastX = e.clientX; });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  /* ---- tamanho ---- */
  const resize = () => {
    const w = el.clientWidth || 320, h = el.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    // enquadra o casal inteiro em qualquer tamanho de tela
    const t = Math.tan((32 * Math.PI) / 360);
    const d = Math.max((pair ? 2.55 : 2.35) / 2 / t, (pair ? 2.2 : 1.3) / 2 / (t * camera.aspect));
    camera.position.set(0, pair ? 1.12 : 1.0, d);
    camera.lookAt(0, pair ? 1.0 : 0.95, 0);
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(el);
  resize();

  /* ---- poses conforme os corações do casal (1 a 5) ---- */
  let mood = 3, list = [null, null];
  const balloons = pair ? ['@#$%&!', '#@*!$#'].map((txt, i) => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.strokeStyle = '#1b1020'; x.lineWidth = 8;
    x.beginPath(); x.ellipse(160, 75, 150, 66, 0, 0, Math.PI * 2); x.fill(); x.stroke();
    const tx = i ? 110 : 210;
    x.beginPath(); x.moveTo(tx - 25, 134); x.lineTo(i ? 80 : 240, 176); x.lineTo(tx + 25, 137); x.fill(); x.stroke();
    x.fillStyle = i ? '#d9266f' : '#5b1a9b'; x.font = '900 54px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(txt, 160, 78);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    sp.scale.set(0.62, 0.35, 1); sp.position.set(i ? 0.5 : -0.5, 2.06, 0); sp.visible = false;
    root.add(sp); return sp;
  }) : [];

  // quem é "ela" no beijo: o que foi escolhido no perfil; no automático, deduz pelo visual
  const femScore = v => {
    const a = sanitizeAvatar(v || {});
    if (a.gender !== 'auto') return a.gender === 'f' ? 10 : -10;
    return (a.beard !== 'none' ? -3 : 0) + (a.top === 'dress' || a.bottom === 'skirt' ? 2 : 0) +
      (['long', 'ponytail', 'bun', 'curlylong', 'wavy', 'chanel', 'braids', 'sidebraid', 'boxbraids'].includes(a.hair) ? 1 : 0);
  };

  function applyPose() {
    if (!pair) return;
    const her = femScore(list[0]) > femScore(list[1]) ? 0 : 1;
    const x = [0, 0.27, 0.6, 0.5, 0.4, 0.14][mood];
    const face = Math.PI / 2;
    const ry = [0, -face, -0.75, 0.28, 0.6, face][mood];
    const meet = 1.6 * chars.reduce((n, c) => n + (c?.userData.hs || 1), 0) / 2;
    chars.forEach((c, i) => {
      if (!c) return;
      const u = c.userData, d = i ? 1 : -1; // d: lado do palco
      c.position.x = d * x; c.rotation.y = -d * ry;
      if (u.sprite) return;
      const inner = i ? 0 : 1; // braço virado para o par
      u.base = { hy: 0, hx: 0, hz: 0, arm: [0, 0] };
      u.head.position.y = 1.6;
      u.arms.forEach((sh, k) => {
        const s = k ? 1 : -1, el = u.elbows[k];
        sh.rotation.z = s * 0.1; el.rotation.set(-0.25, 0, 0);
        if (mood <= 2) { u.base.arm[k] = -0.35; el.rotation.set(-1.1, 0, -s * 1.25); }
        if (mood === 4 && k === inner) sh.rotation.z = s * 0.48;
        if (mood === 5) { u.base.arm[k] = -1.15; sh.rotation.z = -s * 0.08; el.rotation.x = -0.55; }
      });
      u.knees.forEach((kn, k) => { kn.rotation.x = mood === 5 && i === her && k === her ? 1.9 : 0; });
      if (mood === 1) u.base.hy = -d * face; // olha para a tela
      if (mood === 2) { u.base.hx = 0.22; u.base.hy = d * 0.3; }
      if (mood === 4) u.base.hy = -d * 0.4;
      if (mood === 5) { u.head.position.y = meet / u.hs; u.base.hz = 0.14; }
    });
    balloons.forEach((b, i) => { b.visible = mood === 1 && !!chars[i]; });
    heart.visible = mood >= 3;
  }

  function setMood(m) {
    const v = m == null ? 3 : Math.max(1, Math.min(5, Math.round(m)));
    if (v !== mood) { mood = v; applyPose(); }
  }

  /* ---- personagens ---- */
  let lastKey = '';
  function setAvatars({ a, b } = {}) {
    list = pair ? [a, b] : [a];
    const key = JSON.stringify(list);
    if (key === lastKey) return;
    lastKey = key;
    list.forEach((av, i) => {
      if (chars[i]) { root.remove(chars[i]); disposeTree(chars[i]); }
      const c = av && sanitizeAvatar(av).img ? buildSprite(THREE, sanitizeAvatar(av).img) : buildCharacter(THREE, av || {}, !av);
      c.position.x = slots[i].x; c.rotation.y = slots[i].ry;
      c.userData.phase = i * 1.7;
      root.add(c); chars[i] = c;
    });
    applyPose();
  }

  /* ---- loop ---- */
  let raf = 0, disposed = false;
  const t0 = performance.now();
  const tick = now => {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    if (!el.isConnected || !el.offsetParent || document.hidden) return;
    const t = (now - t0) / 1000;
    if (!dragging && pair) targetYaw += (0 - targetYaw) * 0.03;
    yaw += (targetYaw - yaw) * 0.15;
    root.rotation.y = yaw + (pair ? Math.sin(t * 0.4) * 0.05 : 0);
    chars.forEach(c => {
      if (!c) return;
      const u = c.userData, p = c.userData.phase || 0;
      if (u.sprite) { // a imagem sempre olha para a câmera
        u.sprite.rotation.y = -(root.rotation.y + c.rotation.y);
        u.sprite.position.y = 0.98 + Math.sin(t * 1.5 + p) * 0.006;
        return;
      }
      u.torso.scale.y = 1 + Math.sin(t * 1.7 + p) * 0.008;
      const b = u.base || { hy: 0, hx: 0, hz: 0, arm: [0, 0] };
      const calm = pair && (mood === 5 || mood === 1) ? 0.1 : 1;
      u.head.rotation.set(b.hx + Math.sin(t * 0.9 + p) * 0.03 * calm, b.hy + Math.sin(t * 0.6 + p) * 0.15 * calm, b.hz);
      u.arms[0].rotation.x = b.arm[0] + Math.sin(t * 1.2 + p) * 0.04 * calm;
      u.arms[1].rotation.x = b.arm[1] - Math.sin(t * 1.2 + p) * 0.04 * calm;
    });
    if (heart) { heart.rotation.y = t * 0.9; heart.position.y = 2.02 + Math.sin(t * 1.6) * 0.04; heart.scale.setScalar(0.22 * (1 + Math.sin(t * 3.2) * 0.04)); }
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(tick);

  function dispose() {
    disposed = true;
    cancelAnimationFrame(raf);
    ro?.disconnect();
    disposeTree(scene);
    renderer.dispose();
    try { renderer.forceContextLoss(); } catch {}
    el.remove();
  }

  return { el, setAvatars, setMood, resize, dispose };
}

// Miniaturas dos penteados, desenhadas com as cores do próprio personagem.
export async function hairThumbs(avatar) {
  const THREE = await loadThree();
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(144, 144, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff0e0, 0x553377, 2));
  const sun = new THREE.DirectionalLight(0xffd2aa, 1.6); sun.position.set(2, 3, 3); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
  cam.position.set(0, 1.48, 1.45); cam.lookAt(0, 1.44, 0);
  const out = {};
  for (const [hair] of OPTIONS.hair) {
    const c = buildCharacter(THREE, { ...avatar, hair, height: 'mid', acc: 'none' });
    c.rotation.y = 0.55; scene.add(c); r.render(scene, cam);
    out[hair] = r.domElement.toDataURL(); scene.remove(c); disposeTree(c);
  }
  r.dispose(); r.forceContextLoss();
  return out;
}
