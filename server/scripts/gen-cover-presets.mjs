// Vygeneruje předpřipravené obálky výletů (ilustrace ve stylu plakátu)
// do public/covers/: <id>-480.webp (výběr), -1200.webp, -2400.webp a
// -og.jpg (1200×630, náhled odkazu). Výsledné soubory jsou v gitu, skript
// se pouští jen při změně ilustrací:  node server/scripts/gen-cover-presets.mjs
//
// Seznam id musí sedět s src/utils/coverPresets.js a server/lib/media.js
// (COVER_PRESETS). Kompozice drží důležité věci ve středním pásu, aby
// přežily ořez na banner (≈5:1), kartu (≈2,7:1) i náhled (1,9:1).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'public/covers');
const W = 2400;
const H = 1260;

// ── Pomocníci ───────────────────────────────────────────────
const rng = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// 1D hodnotový šum s kosinovou interpolací
const noise1d = (seed) => {
  const r = rng(seed);
  const v = Array.from({ length: 512 }, () => r() * 2 - 1);
  return (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const a = v[((i % 512) + 512) % 512];
    const b = v[(((i + 1) % 512) + 512) % 512];
    const t = (1 - Math.cos(f * Math.PI)) / 2;
    return a * (1 - t) + b * t;
  };
};

const hex = (c) => c.replace('#', '');
const toRgb = (c) => [0, 2, 4].map((i) => parseInt(hex(c).slice(i, i + 2), 16));
const mix = (a, b, t) => {
  const A = toRgb(a); const B = toRgb(b);
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};

// Hřeben: y(x) = base − výška; sharp = „ridged“ šum pro ostré štíty
const ridgeYs = ({ seed, base, amp, scale = 380, octaves = 4, sharp: isSharp = false, step = 8 }) => {
  const n = noise1d(seed);
  const ys = [];
  for (let x = -step; x <= W + step; x += step) {
    let h = 0; let a = 1; let f = 1; let norm = 0;
    for (let o = 0; o < octaves; o++) {
      let v = n((x / scale) * f + o * 37.1);
      if (isSharp) v = 1 - Math.abs(v) * 2;
      h += v * a; norm += a; a *= 0.5; f *= 2.1;
    }
    ys.push([x, base - (h / norm) * amp]);
  }
  return ys;
};

const fillBelow = (pts, fill, extra = '') =>
  `<path d="M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L')} L${W + 20},${H + 20} L-20,${H + 20} Z" fill="${fill}" ${extra}/>`;

const yAt = (pts, x) => {
  const i = Math.max(0, Math.min(pts.length - 2, Math.floor((x - pts[0][0]) / (pts[1][0] - pts[0][0]))));
  const [x0, y0] = pts[i]; const [x1, y1] = pts[i + 1];
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
};

const skyGradient = (id, stops) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;

const sun = (cx, cy, r, color, glow, glowR = 3.2) => `
  <radialGradient id="glow${cx}${cy}" cx="${cx}" cy="${cy}" r="${r * glowR}" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="${glow}" stop-opacity="0.55"/>
    <stop offset="1" stop-color="${glow}" stop-opacity="0"/>
  </radialGradient>
  <circle cx="${cx}" cy="${cy}" r="${r * glowR}" fill="url(#glow${cx}${cy})"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`;

const stars = (seed, count, maxY, color = '#ffffff') => {
  const r = rng(seed);
  let out = '';
  for (let i = 0; i < count; i++) {
    const s = r() < 0.08 ? 2.6 + r() * 1.6 : 0.9 + r() * 1.4;
    out += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * maxY).toFixed(0)}" r="${s.toFixed(1)}" fill="${color}" opacity="${(0.35 + r() * 0.6).toFixed(2)}"/>`;
  }
  return out;
};

// Řada smrků posazená na hřeben
const pines = (pts, { seed, fill, every = 26, min = 50, max = 120, jitter = 14, from = 0, to = W }) => {
  const r = rng(seed);
  let out = '';
  for (let x = from; x < to; x += every + r() * jitter) {
    const h = min + r() * (max - min);
    const w = h * (0.32 + r() * 0.08);
    const y = yAt(pts, x) + 6;
    const tiers = 4;
    let d = '';
    for (let t = 0; t < tiers; t++) {
      const top = y - h + (h * t) / (tiers + 0.6);
      const bot = top + h / 2.2;
      const ww = w * (0.45 + (t / tiers) * 0.6);
      d += `M${x.toFixed(1)},${top.toFixed(1)} L${(x + ww / 2).toFixed(1)},${bot.toFixed(1)} L${(x - ww / 2).toFixed(1)},${bot.toFixed(1)} Z `;
    }
    d += `M${(x - w * 0.06).toFixed(1)},${(y - h * 0.2).toFixed(1)} h${(w * 0.12).toFixed(1)} V${(y + 20).toFixed(1)} h${(-w * 0.12).toFixed(1)} Z`;
    out += `<path d="${d}" fill="${fill}"/>`;
  }
  return out;
};

// Zrnitost jako na tištěném plakátu
const grain = `
  <filter id="grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
    <feColorMatrix type="saturate" values="0"/>
    <feComponentTransfer><feFuncA type="table" tableValues="0 0.07"/></feComponentTransfer>
  </filter>`;

const svg = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>${grain}${defs}</defs>${body}<rect width="${W}" height="${H}" filter="url(#grain)"/></svg>`;

// Vrstvy hor s atmosférickou perspektivou (vzdálené splývají s oblohou)
const layers = (list, haze) =>
  list.map((l, i) => fillBelow(ridgeYs(l), mix(l.color, haze, l.haze ?? 0))).join('');

// ── Scény ───────────────────────────────────────────────────
const scenes = {
  // Alpské štíty za svítání
  mountains: () => {
    const sky = skyGradient('sky', [[0, '#9fb8e6'], [0.55, '#f4c6b4'], [0.8, '#fbe2c4']]);
    const back = ridgeYs({ seed: 11, base: 640, amp: 300, scale: 260, sharp: true, octaves: 5 });
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${sun(1560, 600, 70, '#fff3dc', '#ffd9a8')}
      ${fillBelow(back, '#b4b5d6')}
      ${fillBelow(back.map(([x, y]) => [x, y + 6]), '#b4b5d6')}
      ${layers([
        { seed: 23, base: 760, amp: 240, scale: 300, sharp: true, octaves: 5, color: '#7f86b8' },
        { seed: 37, base: 900, amp: 190, scale: 340, sharp: true, octaves: 4, color: '#565f97' },
        { seed: 41, base: 1040, amp: 120, scale: 420, octaves: 3, color: '#343c70' },
        { seed: 53, base: 1170, amp: 70, scale: 500, octaves: 3, color: '#1e2450' },
      ], '#f4c6b4')}`;
    return svg(sky, body);
  },

  // Moře, slunce a pláž
  sea: () => {
    const sky = skyGradient('sky', [[0, '#7cc3e8'], [0.62, '#cfeaf2']]);
    const sea = skyGradient('sea', [[0, '#2f8fc4'], [1, '#155e8f']]);
    let glints = '';
    const r = rng(5);
    for (let i = 0; i < 46; i++) {
      const y = 700 + Math.pow(r(), 1.6) * 330;
      const w = 30 + r() * 140 * (1 - (y - 700) / 600);
      const x = 1450 + (r() - 0.5) * (120 + (y - 700) * 1.3);
      glints += `<rect x="${(x - w / 2).toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="5" rx="2.5" fill="#fff6d8" opacity="${(0.35 + r() * 0.5).toFixed(2)}"/>`;
    }
    const dune = ridgeYs({ seed: 9, base: 1080, amp: 60, scale: 900, octaves: 2 });
    const foam = dune.map(([x, y]) => [x, y - 18]);
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${sun(1450, 470, 92, '#fffaf0', '#fff1c2', 3.6)}
      <rect y="700" width="${W}" height="${H - 700}" fill="url(#sea)"/>
      <rect y="700" width="${W}" height="3" fill="#cfeaf2" opacity="0.7"/>
      ${glints}
      ${fillBelow(foam, '#e9f6f7', 'opacity="0.85"')}
      ${fillBelow(dune, '#f1dcb5')}
      ${fillBelow(ridgeYs({ seed: 19, base: 1190, amp: 40, scale: 700, octaves: 2 }), '#e6c995')}`;
    return svg(sky + sea, body);
  },

  // Panorama města za soumraku
  city: () => {
    const sky = skyGradient('sky', [[0, '#2b2d6b'], [0.45, '#8a4f9e'], [0.78, '#f49a7a'], [1, '#ffcf9c']]);
    const r = rng(3);
    const row = (base, minH, maxH, color, lit, seedOff) => {
      const rr = rng(seedOff);
      let out = '';
      let x = -40;
      while (x < W + 40) {
        const w = 70 + rr() * 140;
        const h = minH + Math.pow(rr(), 1.4) * (maxH - minH);
        const y = base - h;
        out += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${(w + 2).toFixed(0)}" height="${(H - y).toFixed(0)}" fill="${color}"/>`;
        if (rr() < 0.25) out += `<rect x="${(x + w / 2 - 3).toFixed(0)}" y="${(y - 40 - rr() * 50).toFixed(0)}" width="6" height="${(90).toFixed(0)}" fill="${color}"/>`;
        if (rr() < 0.2) out += `<path d="M${x.toFixed(0)},${y.toFixed(0)} L${(x + w / 2).toFixed(0)},${(y - w * 0.45).toFixed(0)} L${(x + w).toFixed(0)},${y.toFixed(0)} Z" fill="${color}"/>`;
        if (lit) {
          for (let wy = y + 24; wy < base - 10; wy += 34) {
            for (let wx = x + 14; wx < x + w - 18; wx += 26) {
              if (rr() < lit) out += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="10" height="14" rx="1.5" fill="#ffd79a" opacity="${(0.55 + rr() * 0.45).toFixed(2)}"/>`;
            }
          }
        }
        x += w + 2 + rr() * 8;
      }
      return out;
    };
    void r;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${stars(8, 90, 380, '#fff')}
      ${sun(820, 860, 120, '#ffe0b0', '#ffb98a', 2.6)}
      ${row(980, 160, 420, '#7a4a8c', 0, 101)}
      ${row(1080, 140, 520, '#46305f', 0.12, 202)}
      ${row(1200, 90, 380, '#231a3a', 0.2, 303)}
      <rect y="1196" width="${W}" height="70" fill="#1a1430"/>`;
    return svg(sky, body);
  },

  // Jehličnatý les v mlze
  forest: () => {
    const sky = skyGradient('sky', [[0, '#cfe3d6'], [0.7, '#eef3e2']]);
    const ls = [
      { seed: 61, base: 720, amp: 140, scale: 520, octaves: 3, c: '#a9c7b4', t: [40, 90] },
      { seed: 67, base: 860, amp: 110, scale: 480, octaves: 3, c: '#7fa891', t: [70, 140] },
      { seed: 71, base: 1000, amp: 90, scale: 460, octaves: 3, c: '#4f7f69', t: [110, 210] },
      { seed: 73, base: 1160, amp: 60, scale: 520, octaves: 2, c: '#2a5444', t: [180, 330] },
    ];
    let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${sun(1700, 420, 80, '#fffbea', '#fff7d6')}`;
    ls.forEach((l, i) => {
      const pts = ridgeYs(l);
      body += pines(pts, { seed: 900 + i, fill: l.c, every: 18 + i * 10, min: l.t[0], max: l.t[1] });
      body += fillBelow(pts, l.c);
      if (i < 3) body += `<rect y="${l.base - 30}" width="${W}" height="200" fill="#eef3e2" opacity="0.18"/>`;
    });
    return svg(sky, body);
  },

  // Horské jezero se zrcadlením
  lake: () => {
    const sky = skyGradient('sky', [[0, '#5f9fd6'], [0.65, '#cfe6f2']]);
    const water = skyGradient('water', [[0, '#8fc0dc'], [1, '#2d6e96']]);
    const shore = 760;
    const m1 = ridgeYs({ seed: 81, base: 560, amp: 300, scale: 280, sharp: true, octaves: 5 });
    const m2 = ridgeYs({ seed: 83, base: 680, amp: 200, scale: 320, sharp: true, octaves: 4 });
    const hills = ridgeYs({ seed: 87, base: shore, amp: 50, scale: 300, octaves: 3 });
    // Sníh: pás podél hřebene, jen na vyšších štítech
    const snowLine = m1.map(([x, y]) => [x, y + 46 + 14 * Math.sin(x / 37)]);
    const mountains = `<g clip-path="url(#snowTop)">${fillBelow(m1, '#f4f8fc')}</g>${fillBelow(m1.map(([x, y]) => [x, Math.max(y, 470)]), '#9cb4d0')}<g clip-path="url(#snowTop)">${fillBelow(snowLine, '#9cb4d0')}</g>${fillBelow(m2, '#6c88a8')}${pines(hills, { seed: 5, fill: '#2f4f4a', every: 16, min: 40, max: 90 })}${fillBelow(hills, '#2f4f4a')}`;
    const snow = `<clipPath id="snowTop"><rect width="${W}" height="520"/></clipPath>`;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      <g clip-path="url(#upper)">${mountains}</g>
      <rect y="${shore}" width="${W}" height="${H - shore}" fill="url(#water)"/>
      <g transform="translate(0 ${shore * 2}) scale(1 -1)" opacity="0.45" clip-path="url(#upper)">${mountains}</g>
      ${Array.from({ length: 14 }, (_, i) => `<rect x="${(i * 173) % W}" y="${shore + 40 + i * 30}" width="${180 + (i % 4) * 90}" height="3" rx="1.5" fill="#e8f4fb" opacity="0.5"/>`).join('')}`;
    const defs = sky + water + snow + `<clipPath id="upper"><rect width="${W}" height="${shore}"/></clipPath>`;
    return svg(defs, body);
  },

  // Duny a velké slunce
  desert: () => {
    const sky = skyGradient('sky', [[0, '#f6c886'], [0.7, '#fbe6c0']]);
    const dunes = [
      { seed: 91, base: 760, amp: 120, scale: 700, octaves: 2, c: '#eab06f' },
      { seed: 93, base: 880, amp: 120, scale: 640, octaves: 2, c: '#de9552' },
      { seed: 97, base: 1010, amp: 110, scale: 600, octaves: 2, c: '#c97a3c' },
      { seed: 99, base: 1160, amp: 90, scale: 560, octaves: 2, c: '#a85f2b' },
    ];
    let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${sun(1200, 650, 190, '#fff1d6', '#ffd49a', 2.2)}`;
    dunes.forEach((d) => {
      const pts = ridgeYs(d);
      body += fillBelow(pts, d.c);
      body += fillBelow(pts.map(([x, y]) => [x + 60, y + 18]), mix(d.c, '#7a3d1a', 0.18), 'opacity="0.45"');
    });
    return svg(sky, body);
  },

  // Zasněžené kopce
  snow: () => {
    const sky = skyGradient('sky', [[0, '#b9cde8'], [0.7, '#eef3fb']]);
    const ls = [
      { seed: 111, base: 700, amp: 180, scale: 340, sharp: true, octaves: 4, c: '#d6e0f0' },
      { seed: 113, base: 850, amp: 110, scale: 520, octaves: 3, c: '#e8eef8' },
      { seed: 117, base: 1000, amp: 90, scale: 600, octaves: 3, c: '#f6f9fd' },
      { seed: 119, base: 1160, amp: 60, scale: 620, octaves: 2, c: '#ffffff' },
    ];
    let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${sun(700, 420, 70, '#ffffff', '#fdf7ea')}`;
    ls.forEach((l, i) => {
      const pts = ridgeYs(l);
      if (i === 1) body += pines(pts, { seed: 301, fill: '#7d93ad', every: 34, min: 40, max: 80, from: 1300, to: 2000 });
      if (i === 2) body += pines(pts, { seed: 303, fill: '#4f6680', every: 30, min: 70, max: 140, from: 200, to: 900 });
      body += fillBelow(pts, l.c);
      body += fillBelow(pts.map(([x, y]) => [x, y + 4]), mix(l.c, '#9fb3cf', 0.25), 'opacity="0.5"');
      body += fillBelow(pts.map(([x, y]) => [x, y + 10]), l.c);
    });
    const r = rng(77);
    for (let i = 0; i < 120; i++) body += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(2 + r() * 4).toFixed(1)}" fill="#fff" opacity="${(0.4 + r() * 0.5).toFixed(2)}"/>`;
    return svg(sky, body);
  },

  // Hvězdná noc s polární září
  aurora: () => {
    const sky = skyGradient('sky', [[0, '#070b24'], [0.6, '#122a4a'], [1, '#1b4a5e']]);
    const band = (d, c, op, blur) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="140" stroke-linecap="round" opacity="${op}" filter="url(#b${blur})"/>`;
    const defs = sky + [40, 70].map((b) => `<filter id="b${b}" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${b}"/></filter>`).join('');
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${stars(21, 420, 900)}
      ${band('M-100,620 C500,300 900,520 1300,360 S2100,240 2500,420', '#3ef0b0', 0.55, 70)}
      ${band('M-100,520 C400,380 1000,280 1500,420 S2200,520 2500,300', '#2ad3c8', 0.4, 40)}
      ${band('M200,420 C700,250 1200,350 1700,250 S2300,300 2500,200', '#9b6bff', 0.28, 70)}
      ${layers([
        { seed: 131, base: 900, amp: 220, scale: 320, sharp: true, octaves: 4, color: '#162944' },
        { seed: 137, base: 1060, amp: 130, scale: 400, octaves: 3, color: '#0d1a2e' },
      ], '#122a4a')}
      ${(() => { const p = ridgeYs({ seed: 139, base: 1200, amp: 50, scale: 500, octaves: 2 }); return pines(p, { seed: 7, fill: '#060d18', every: 22, min: 80, max: 180 }) + fillBelow(p, '#060d18'); })()}`;
    return svg(defs, body);
  },

  // Tropický ostrov s palmami
  tropic: () => {
    const sky = skyGradient('sky', [[0, '#4fc3e0'], [0.65, '#bdeef0']]);
    const sea = skyGradient('sea', [[0, '#3cc6c4'], [1, '#0f8a9e']]);
    const palm = (x, y, h, lean, seed) => {
      const r = rng(seed);
      const tx = x + lean; const ty = y - h;
      let d = `<path d="M${x - 14},${y} Q${x + lean * 0.3},${y - h * 0.5} ${tx - 6},${ty} L${tx + 6},${ty} Q${x + lean * 0.3 + 18},${y - h * 0.5} ${x + 14},${y} Z" fill="#5a3f2a"/>`;
      for (let i = 0; i < 7; i++) {
        const a = (-160 + i * 50 + (r() - 0.5) * 18) * (Math.PI / 180);
        const len = h * (0.42 + r() * 0.12);
        const ex = tx + Math.cos(a) * len; const ey = ty + Math.sin(a) * len * 0.55 + len * 0.28;
        const cx = tx + Math.cos(a) * len * 0.5; const cy = ty - len * 0.22;
        d += `<path d="M${tx},${ty} Q${cx},${cy - 30} ${ex},${ey} Q${cx},${cy + 20} ${tx},${ty} Z" fill="${i % 2 ? '#1f7a4c' : '#2a9a5d'}"/>`;
      }
      return d;
    };
    const island = `<path d="M900,820 C1000,720 1500,700 1640,820 Z" fill="#f2dfae"/><path d="M960,812 C1060,760 1420,740 1560,812 Z" fill="#7cc46a"/>`;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${sun(1820, 300, 80, '#fffdf2', '#fff6c8')}
      <rect y="800" width="${W}" height="${H - 800}" fill="url(#sea)"/>
      ${island}
      ${palm(1150, 790, 260, -70, 1)}${palm(1300, 780, 320, 40, 2)}${palm(1420, 795, 220, 90, 3)}
      ${Array.from({ length: 18 }, (_, i) => `<rect x="${(i * 211) % W}" y="${860 + i * 22}" width="${140 + (i % 5) * 60}" height="4" rx="2" fill="#e9fbfb" opacity="0.45"/>`).join('')}`;
    return svg(sky + sea, body);
  },

  // Zvlněná krajina s poli
  countryside: () => {
    const sky = skyGradient('sky', [[0, '#8fc6ee'], [0.7, '#e7f3f6']]);
    const hills = [
      { seed: 151, base: 720, amp: 90, scale: 600, octaves: 2, c: '#9cc98a' },
      { seed: 153, base: 860, amp: 110, scale: 560, octaves: 2, c: '#7db466' },
      { seed: 157, base: 1010, amp: 120, scale: 520, octaves: 2, c: '#d8c063' },
      { seed: 159, base: 1170, amp: 90, scale: 600, octaves: 2, c: '#5f9a4c' },
    ];
    let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${sun(560, 330, 76, '#fffbe8', '#fff2c4')}`;
    const r = rng(15);
    for (let i = 0; i < 5; i++) {
      const cx = 300 + i * 480 + r() * 120; const cy = 180 + r() * 200; const s = 0.7 + r() * 0.6;
      body += `<g opacity="0.9" fill="#ffffff"><ellipse cx="${cx}" cy="${cy}" rx="${110 * s}" ry="${34 * s}"/><ellipse cx="${cx - 50 * s}" cy="${cy - 18 * s}" rx="${60 * s}" ry="${36 * s}"/><ellipse cx="${cx + 40 * s}" cy="${cy - 26 * s}" rx="${70 * s}" ry="${44 * s}"/></g>`;
    }
    hills.forEach((h, i) => {
      const pts = ridgeYs(h);
      body += fillBelow(pts, h.c);
      if (i === 2) {
        for (let k = 1; k < 7; k++) body += fillBelow(pts.map(([x, y]) => [x, y + k * 34]), k % 2 ? '#cbb056' : '#d8c063', 'opacity="0.9"');
      }
      if (i === 1) {
        for (let k = 0; k < 14; k++) {
          const x = 140 + k * 170 + r() * 60; const y = yAt(pts, x) + 6;
          body += `<circle cx="${x}" cy="${y - 34}" r="${30 + r() * 16}" fill="#4f8a3e"/><rect x="${x - 4}" y="${y - 20}" width="8" height="26" fill="#4a3a28"/>`;
        }
      }
    });
    return svg(sky, body);
  },

  // Silnice do dálky (roadtrip)
  road: () => {
    const sky = skyGradient('sky', [[0, '#f59a6b'], [0.5, '#f9c68a'], [0.75, '#fde3b4']]);
    const hor = 720;
    const mesas = `<path d="M180,${hor} L260,560 L560,560 L620,${hor} Z" fill="#c9714f"/><path d="M1700,${hor} L1760,600 L1900,600 L1960,${hor} Z" fill="#c9714f"/><path d="M1960,${hor} L2020,500 L2240,500 L2300,${hor} Z" fill="#b25f42"/>`;
    const vx = 1200;
    let dashes = '';
    for (let i = 0; i < 9; i++) {
      const t0 = Math.pow(i / 9, 2); const t1 = Math.pow((i + 0.5) / 9, 2);
      const y0 = hor + t0 * (H - hor); const y1 = hor + t1 * (H - hor);
      const w0 = 2 + t0 * 22; const w1 = 2 + t1 * 22;
      dashes += `<path d="M${vx - w0 / 2},${y0} L${vx + w0 / 2},${y0} L${vx + w1 / 2},${y1} L${vx - w1 / 2},${y1} Z" fill="#fff3d4"/>`;
    }
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${sun(vx, 640, 150, '#fff4dc', '#ffd2a0', 2.6)}
      ${mesas}
      <rect y="${hor}" width="${W}" height="${H - hor}" fill="#e0a46c"/>
      ${fillBelow(ridgeYs({ seed: 171, base: hor + 30, amp: 14, scale: 300, octaves: 2 }), '#d6965e')}
      <path d="M${vx - 8},${hor} L${vx + 8},${hor} L${vx + 820},${H} L${vx - 820},${H} Z" fill="#4a4257"/>
      <path d="M${vx - 8},${hor} L${vx - 4},${hor} L${vx - 780},${H} L${vx - 820},${H} Z" fill="#f1e2c4" opacity="0.7"/>
      <path d="M${vx + 4},${hor} L${vx + 8},${hor} L${vx + 820},${H} L${vx + 780},${H} Z" fill="#f1e2c4" opacity="0.7"/>
      ${dashes}`;
    return svg(sky, body);
  },

  // Útesy na pobřeží při západu slunce
  sunset: () => {
    const sky = skyGradient('sky', [[0, '#5b4a9e'], [0.4, '#d9709a'], [0.7, '#ffa774'], [0.82, '#ffd59a']]);
    const sea = skyGradient('sea', [[0, '#e88d8a'], [1, '#4a3d7a']]);
    const hor = 800;
    let glints = '';
    const r = rng(41);
    for (let i = 0; i < 40; i++) {
      const y = hor + 10 + Math.pow(r(), 1.5) * 400;
      const w = 30 + r() * 160;
      const x = 1000 + (r() - 0.5) * (100 + (y - hor) * 1.2);
      glints += `<rect x="${(x - w / 2).toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="5" rx="2.5" fill="#ffe3b0" opacity="${(0.3 + r() * 0.5).toFixed(2)}"/>`;
    }
    const cliffs = `<path d="M1500,${hor + 10} L1560,640 L1680,600 L1740,520 L1900,500 L2000,440 L2200,430 L2420,420 L2420,${H} L1500,${H} Z" fill="#3b2a55"/>
      <path d="M1640,${hor + 10} L1700,700 L1820,660 L1980,640 L2420,620 L2420,${H} L1640,${H} Z" fill="#2a1d40"/>
      <path d="M-20,${hor - 10} L140,700 L300,690 L420,${hor - 4} Z" fill="#3b2a55"/>`;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${sun(1000, hor, 160, '#fff0c8', '#ffc58a', 2.6)}
      <rect y="${hor}" width="${W}" height="${H - hor}" fill="url(#sea)"/>
      ${glints}
      ${cliffs}`;
    return svg(sky + sea, body);
  },
};

// ── Výstup ──────────────────────────────────────────────────
const only = process.argv.slice(2);
await fs.mkdir(OUT, { recursive: true });
for (const [id, build] of Object.entries(scenes)) {
  if (only.length && !only.includes(id)) continue;
  const png = await sharp(Buffer.from(build()), { density: 72 }).png().toBuffer();
  const img = sharp(png);
  await Promise.all([
    img.clone().resize(2400).webp({ quality: 82 }).toFile(path.join(OUT, `${id}-2400.webp`)),
    img.clone().resize(1200).webp({ quality: 80 }).toFile(path.join(OUT, `${id}-1200.webp`)),
    img.clone().resize(480).webp({ quality: 76 }).toFile(path.join(OUT, `${id}-480.webp`)),
    img.clone().resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(OUT, `${id}-og.jpg`)),
  ]);
  console.log('✓', id);
}
