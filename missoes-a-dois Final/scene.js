// Cenário de pôr do sol numa cidade neon (SVG gerado por código, sem imagens externas).
const rnd = seed => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
let cache = '';

function palm(cls) {
  const angles = [-172, -140, -105, -65, -25, 12, 48];
  const leaf = a => `<path transform="rotate(${a})" d="M0 0 C 30 -34, 95 -40, 150 12 C 95 -6, 40 2, 0 0Z" fill="#12051f"/>`;
  return `<svg class="palm ${cls}" viewBox="0 0 300 500" preserveAspectRatio="xMinYMax meet" aria-hidden="true">
    <path d="M52 500 C 72 380, 112 240, 165 128" stroke="#12051f" stroke-width="17" fill="none" stroke-linecap="round"/>
    <g transform="translate(165 126)">${angles.map(leaf).join('')}<circle r="9" fill="#12051f"/></g>
  </svg>`;
}

export function sceneHTML() {
  if (cache) return cache;
  const R = rnd(11);
  const H = 620; // linha do horizonte
  let back = '', front = '', wins = '', stars = '';

  for (let i = 0; i < 46; i++) stars += `<circle cx="${Math.round(R() * 1600)}" cy="${Math.round(R() * 300)}" r="${(0.6 + R() * 1.2).toFixed(1)}" fill="#fff" opacity="${(0.25 + R() * 0.6).toFixed(2)}"/>`;

  for (let x = 0; x < 1600;) {
    const w = 40 + R() * 50, h = 60 + R() * 160;
    back += `<rect x="${x.toFixed(0)}" y="${(H - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="#5a2488" opacity=".7"/>`;
    x += w + 3 + R() * 6;
  }
  for (let x = -10; x < 1600;) {
    const w = 36 + R() * 70, h = 90 + R() * 240, y = H - h;
    front += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="#230c44"/>`;
    for (let wy = y + 10; wy < H - 10; wy += 14) {
      for (let wx = x + 6; wx < x + w - 8; wx += 12) {
        if (R() < 0.22) wins += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="4" height="6" fill="${R() < 0.5 ? '#ffd27a' : '#ff7ac0'}" opacity=".85"/>`;
      }
    }
    x += w + 6 + R() * 8;
  }

  // roda-gigante
  let wheel = '<g transform="translate(1010 470)" opacity=".85"><circle r="92" fill="none" stroke="#ff9ad0" stroke-width="3"/><circle r="6" fill="#ff9ad0"/>';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, x = Math.cos(a) * 92, y = Math.sin(a) * 92;
    wheel += `<line x1="0" y1="0" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#ff9ad0" stroke-width="1.5"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#ffd27a"/>`;
  }
  wheel += '</g>';

  let reflect = '';
  for (let i = 0; i < 9; i++) reflect += `<rect x="${800 - 120 + i * 6}" y="${H + 14 + i * 26}" width="${240 - i * 12}" height="6" rx="3" fill="#ffd27a" opacity="${(0.45 - i * 0.04).toFixed(2)}"/>`;

  cache = `<div class="hero-scene" aria-hidden="true">
    <svg class="sky" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
      <defs>
        <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#1b0a3a"/><stop offset=".35" stop-color="#5a1a7e"/>
          <stop offset=".62" stop-color="#c9308a"/><stop offset=".78" stop-color="#ff6f7a"/><stop offset="1" stop-color="#ffb347"/>
        </linearGradient>
        <radialGradient id="hs-glow"><stop offset="0" stop-color="#ffd27a" stop-opacity=".75"/><stop offset="1" stop-color="#ff6f7a" stop-opacity="0"/></radialGradient>
        <linearGradient id="hs-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a5c"/><stop offset=".35" stop-color="#7a2a7e"/><stop offset="1" stop-color="#1b0a3a"/></linearGradient>
      </defs>
      <rect width="1600" height="${H}" fill="url(#hs-sky)"/>
      ${stars}
      <ellipse cx="300" cy="200" rx="190" ry="26" fill="#ff9ad0" opacity=".2"/><ellipse cx="1250" cy="150" rx="230" ry="30" fill="#ff9ad0" opacity=".18"/>
      <ellipse cx="760" cy="300" rx="260" ry="22" fill="#ffb347" opacity=".18"/>
      <circle cx="800" cy="${H - 60}" r="260" fill="url(#hs-glow)"/>
      <circle cx="800" cy="${H - 70}" r="84" fill="#ffe29a"/>
      ${back}${wheel}${front}${wins}
      <rect y="${H}" width="1600" height="${900 - H}" fill="url(#hs-water)"/>
      ${reflect}
    </svg>
    ${palm('l')}${palm('r')}
  </div>`;
  return cache;
}
