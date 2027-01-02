'use strict';

/* ============================================================
   GRAYHAVEN — a pixel noir murder mystery
   big-screen build v0.9.9

   - Two screens: a TV (host) screen with room code + QR,
     and a phone screen where detectives scan and join
   - Animated monochrome city scene (canvas, low-res + upscale)
   - Six pixel detective portraits
   - Two noir scores, A/B-switchable: a procedural WebAudio loop and a
     recorded instrumental (music/noir.mp3); plus rain
   - Multiplayer over public MQTT brokers (host-authoritative;
     the host tab is the room). ntfy.sh was the first choice, but it
     403-blocks every publish that comes from a web page, by design.
   ============================================================ */

/* ---------------- tiny helpers ---------------- */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[randInt(0, arr.length - 1)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
const makeCode = () =>
  Array.from({ length: 4 }, () => pick(CODE_ALPHABET)).join('');
const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function cleanName(raw) {
  return String(raw || '')
    .replace(/[<>"'`&\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 10); // detective names are short, like the rail
}

const cleanCode = (raw) =>
  String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

/* ---------------- pixel sprites ---------------- */
const PAL = {
  k: '#0b0b0d', // ink / outline
  d: '#26262b', // dark
  g: '#4a4a52', // mid-dark
  m: '#77777f', // mid
  s: '#a8a8b0', // light
  p: '#d6d6da', // pale
  w: '#f2f2f5', // white
  t: '#d9a878', // skin
  r: '#7a1518', // blood red (deep)
  R: '#b82830', // house red
  e: '#e05a4a', // faded red (highlights)
  c: '#2a7f7f', b: '#7fd6d0', // teal
  o: '#c95a1f', y: '#f2c84b', // orange / gold
  v: '#7a4fb8', j: '#c9a8f0', // violet
  f: '#3f7a3a', h: '#8fd07a', // forest
  n: '#2f5aa8', a: '#7aa8f0', // navy
  l: '#a83a7a', i: '#e08ac0', // plum
  u: '#b8860b', // ochre
  q: '#b57a4e', z: '#8a5a34', x: '#5e3a22', // skin tones
};

// Normalise rows to a common width so a stray typo can't break the art.
function normalizeRows(rows) {
  const w = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => (r + '.'.repeat(w)).slice(0, w));
}

function drawSprite(ctx, rows, x, y, scale = 1) {
  // Origins snap to whole pixels and blocks overlap by the rounding
  // amount, so fractional scales (1.5x tokens) never leave gaps.
  const px = Math.round(x), py = Math.round(y), sz = Math.max(1, Math.ceil(scale));
  for (let ry = 0; ry < rows.length; ry++) {
    const row = rows[ry];
    for (let rx = 0; rx < row.length; rx++) {
      const c = row[rx];
      if (c === '.') continue;
      ctx.fillStyle = PAL[c] || '#f0f';
      ctx.fillRect(px + Math.round(rx * scale), py + Math.round(ry * scale), sz, sz);
    }
  }
}

function makeAvatarCanvas(rows, scale) {
  const cv = document.createElement('canvas');
  cv.width = rows[0].length * scale;
  cv.height = rows.length * scale;
  drawSprite(cv.getContext('2d'), rows, 0, 0, scale);
  return cv;
}

/* Full-body suspects: 12x16 body + 4 rows of legs. The walk frames are
   the same body with the legs mid-stride, so tokens actually walk. */
/* Full-body detectives: 14x20 — hat, face, neck, torso, legs.
   The walk frames are the same body with the legs mid-stride, so
   tokens actually walk. A/B/T are placeholders recoloured per
   build (see CHAR_COLORS): every detective gets their own colour
   and skin tone instead of sharing the house palette. */
/* Full-body detectives: 14x20 — hat, face, neck, coat (with arms
   and hands), legs. Four walk frames (step, pass, step, pass) so
   the stride reads instead of snapping between two poses. A/B/T
   are placeholders recoloured per assigned colour (CHAR_COLORS). */
/* Full-body detectives: 14x22 — hat, face (ears, brows, nose, mouth,
   chin), scarf, coat (lapels, buttons, pockets, cuffs), legs (belt,
   shading). Four walk frames (step, pass, step, pass). A/B/T are
   placeholders recoloured per assigned colour (CHAR_COLORS). */
const SPRITE_LEGS = {
  boots: {
    idle: ['....kBkkBk....', '....kk..kk....', '...kgk..kgk...', '...kgk..kgk...', '..kgkk..kgkk..'],
    walk: [
      ['....kBkkBk....', '...kk....kk...', '...kk....kk...', '..kgk....kgk..', '.kgkk....kgkk.'],
      ['....kBkkBk....', '.....kkkk.....', '.....kkkk.....', '....kkkkkk....', '...kkkkkkkk...'],
      ['....kBkkBk....', '....kk....kk..', '....kk....kk..', '..kgk....kgk..', 'kgkk....kgkk..'],
      ['....kBkkBk....', '.....kkkk.....', '.....kkkk.....', '....kkkkkk....', '...kkkkkkkk...'],
    ],
  },
  male: {
    idle: ['....kBkkBk....', '....dg..gd....', '...ddd..ddd...', '...ddg..gdd...', '...BBB..BBB...'],
    walk: [
      ['....kBkkBk....', '...dd....dd...', '...dd....dd...', '..ddg....gdd..', '.BBB....BBB...'],
      ['....kBkkBk....', '.....dddd.....', '.....dddd.....', '....dddddd....', '....BBBBBB....'],
      ['....kBkkBk....', '....dd....dd..', '....dd....dd..', '..ddg....gdd..', 'BBB....BBB....'],
      ['....kBkkBk....', '.....dddd.....', '.....dddd.....', '....dddddd....', '....BBBBBB....'],
    ],
  },
  dress: {
    idle: ['....kBkkBk....', '...AAAAAAAA...', '..AAAAAAAAAA..', '.AAAAAAAAAAAA.', '...kk......kk.'],
    walk: [
      ['....kBkkBk....', '...AAAAAAAA...', '..AAAAAAAAAA..', '.AAAAAAAAAAAA.', '..kk........kk'],
      ['....kBkkBk....', '...AAAAAAAA...', '..AAAAAAAAAA..', '.AAAAAAAAAAAA.', '....kkkkkk....'],
      ['....kBkkBk....', '...AAAAAAAA...', '..AAAAAAAAAA..', '.AAAAAAAAAAAA.', 'kk..........kk'],
      ['....kBkkBk....', '...AAAAAAAA...', '..AAAAAAAAAA..', '.AAAAAAAAAAAA.', '....kkkkkk....'],
    ],
  },
};
function spriteFrames(body, kind, recolor) {
  const R = recolor || ((rows) => rows);
  const legs = SPRITE_LEGS[kind] || SPRITE_LEGS.male;
  return {
    rows: normalizeRows(R(body).concat(R(legs.idle))),
    walk: legs.walk.map((f) => normalizeRows(R(body).concat(R(f)))),
  };
}

/* ---------------- character builder ----------------
   No presets: every detective is assembled from parts — hat, coat
   and legs. The id is just the parts, so a built character travels
   in the join message and renders anywhere avatarById is used.
   A/B/T placeholders are recoloured from CHAR_COLORS by hash of
   the build id, so no two builds share the same colour scheme. */
const CHAR_FACE = ['...kkkkkkkk...', '..TkTmTTmTkT..', '..TkTkTTkTkT..', '..TkTTTmTTkT..', '...kTTkkTTk...', '....kkkkkk....'];
const CHAR_HATS = {
  fedora: ['....kkkkkk....', '...kAABAAAk...', '...kABBBABk...', '.kkkkkkkkkkkk.'],
  bob:    ['...kAAAAAAk...', '..kABAAAAAAk..', '..kAAAAAAAAk..', '..kAAkkkkAAk..'],
  cap:    ['....kAABAk....', '...kAABAAAk...', '..kABBBAAk....', '..kkkkkkkkkk..'],
  veil:   ['...kkkkkkkk...', '..kBkkkkkkBk..', '..kBBBBBBBBk..', '...kkkkkkkk...'],
  beret:  ['....kAAAAk....', '...kABAAABk...', '..kAAAAAAk....', '..kAAAAAAAAk..'],
  bare:   ['...kkkkkkkk...', '...kBBBBBBk...', '...kBTTTTBk...', '..............'],
};
const CHAR_COATS = {
  trench:  ['..kAAAAAAAAk..', '.kAAwBBwwAAk..', '.kAAwkwkwAAAk.', '.kgAwkwkwAAkg.', '.TkAAAAAAAAkT.', '..kkkkkkkkkk..'],
  dress:   ['..kAAAAAAAk...', '.kAAABBBAAk...', '.kAAAAkAAAk...', '.kAAAAAAAAAk..', '.TkAAAAAAAkT..', '..kkkkkkkkkk..'],
  suit:    ['..kdddddddk...', '.kddBwwBddddk.', '.kddBBBBdddk..', '.kddddddddk...', '.TkddddddddkT.', '..kkkkkkkkkk..'],
  black:   ['..kkkkkkkkkk..', '.kkkBBBBkkk...', '.kkkBBBBkkk...', '.kkkkkkkkkk...', '.TkkkBBBBkkkT.', '..kkkkkkkkkk..'],
  white:   ['..kwwwwwwwwk..', '.kwwwBBBBwwwk.', '.kwwwBBBBwwwk.', '.kwwwwwwwwk...', '.TkwwwwwwwwkT.', '..kkkkkkkkkk..'],
  crimson: ['..kAAAAAAAAk..', '.kAAwwBBwwAAk.', '.kAAwkwkwAAAk.', '.kgAwkwkwAAkg.', '.TkAAAAAAAAkT.', '..kkkkkkkkkk..'],
};
const CHAR_LEGS = { trousers: 'male', boots: 'boots', skirt: 'dress' };
const CHAR_PARTS = [
  ['hat', 'HAT', CHAR_HATS],
  ['coat', 'COAT', CHAR_COATS],
  ['legs', 'LEGS', CHAR_LEGS],
];
const DEFAULT_BUILD = { hat: 'fedora', coat: 'trench', legs: 'trousers' };
function buildId(b) { return 'build:' + b.hat + ':' + b.coat + ':' + b.legs; }
function parseBuild(id) {
  const p = String(id || '').split(':');
  if (p.length !== 4 || p[0] !== 'build') return null;
  if (!CHAR_HATS[p[1]] || !CHAR_COATS[p[2]] || !CHAR_LEGS[p[3]]) return null;
  return { hat: p[1], coat: p[2], legs: p[3] };
}
/* [primary, accent, skin] — one scheme per build, hashed from the id */
const CHAR_COLORS = [
  ['R', 'e', 't'], ['c', 'b', 'q'], ['o', 'y', 'z'], ['v', 'j', 't'],
  ['f', 'h', 'q'], ['n', 'a', 'z'], ['l', 'i', 'x'], ['u', 'y', 'q'], ['m', 's', 't'],
];
function buildAvatar(b, colorIdx) {
  const kind = CHAR_LEGS[b.legs] || 'male';
  let col;
  if (typeof colorIdx === 'number' && isFinite(colorIdx)) {
    col = CHAR_COLORS[Math.abs(colorIdx) % CHAR_COLORS.length];
  } else { // preview fallback before the host assigns a colour
    const id = buildId(b);
    let hash = 0; for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    col = CHAR_COLORS[hash % CHAR_COLORS.length];
  }
  const recolor = (rows) => rows.map((r) => r.replaceAll('A', col[0]).replaceAll('B', col[1]).replaceAll('T', col[2]));
  return { id: buildId(b), tagline: '', ...spriteFrames(CHAR_HATS[b.hat].concat(CHAR_FACE, ['....kBBBBk....'], CHAR_COATS[b.coat]), kind, recolor) };
}
function randomBuildId() {
  const pickFrom = (o) => Object.keys(o)[Math.floor(Math.random() * Object.keys(o).length)];
  return buildId({ hat: pickFrom(CHAR_HATS), coat: pickFrom(CHAR_COATS), legs: pickFrom(CHAR_LEGS) });
}

/* Resolve any character id: built ones assemble from parts, anything
   else (old saved presets) falls back to the default build. */
/* Old preset ids (bots) map to distinct builds, so each persona
   keeps their own hat, coat and colour instead of all defaulting. */
const LEGACY_BUILDS = {
  detective: { hat: 'fedora', coat: 'trench', legs: 'trousers' },
  reporter:  { hat: 'cap', coat: 'crimson', legs: 'boots' },
  sergeant:  { hat: 'beret', coat: 'suit', legs: 'boots' },
  widow:     { hat: 'veil', coat: 'dress', legs: 'skirt' },
  butler:    { hat: 'fedora', coat: 'black', legs: 'trousers' },
  doctor:    { hat: 'bare', coat: 'trench', legs: 'trousers' },
};
const avatarById = (id, colorIdx) => {
  const b = parseBuild(id);
  if (b) return buildAvatar(b, colorIdx);
  return buildAvatar(LEGACY_BUILDS[id] || DEFAULT_BUILD, colorIdx);
};

/* ---------------- the city scene ---------------- */
const sceneCv = $('#scene');
const sceneCtx = sceneCv.getContext('2d');
const joinCv = $('#scene-join');
const joinCtx = joinCv.getContext('2d');
const flashEl = $('#flash');
const PX = 4; // css pixels per game pixel

let SW = 0, SH = 0; // scene size in game pixels
let farBuildings = [], nearBuildings = [];
let drops = [], fogs = [], splashes = [];
let lampX = 0, groundY = 0;
let carX = -60, carSpeed = 0, carNext = rand(6, 14); // next passing car
let horrorDrops = []; // heavier rain, lobby only
/* The grounds sequence: lobby (cars drop guests off, they wander),
   gate (doors swing open, camera pushes into the mansion), manor
   (the zoomed-in house behind the intro). */
const Scene = { mode: 'grounds', gateT: -1, zoom: 1, zoomZ: 0, fade: 1, arrivals: [], walkers: [], seenIds: new Set() };
let flashLevel = 0, nextFlash = rand(5, 12);
let lastT = performance.now();

function makeBuilding(x, h, w, layer) {
  const windows = [];
  const step = layer === 'far' ? 5 : 6;
  for (let wy = 3; wy < h - 4; wy += step) {
    for (let wx = 2; wx < w - 3; wx += step) {
      if (Math.random() < (layer === 'far' ? 0.1 : 0.14)) {
        windows.push({ x: wx, y: wy, ph: rand(0, Math.PI * 2), sp: rand(0.3, 1.4) });
      }
    }
  }
  return { x, h, w, windows, layer };
}

function makeDrop(anywhere) {
  return {
    x: rand(-6, SW + 6),
    y: anywhere ? rand(-SH, groundY || SH) : rand(-24, -2),
    v: rand(55, 95),
    len: randInt(2, 4),
    a: rand(0.12, 0.26),
  };
}

function buildCity() {
  farBuildings = [];
  nearBuildings = [];

  let x = -4;
  while (x < SW + 8) {
    const w = randInt(14, 30);
    const h = randInt(Math.max(8, Math.floor(SH * 0.18)), Math.max(12, Math.floor(SH * 0.38)));
    farBuildings.push(makeBuilding(x, h, w, 'far'));
    x += w + randInt(0, 3);
  }

  x = -6;
  while (x < SW + 8) {
    const w = randInt(18, 40);
    const h = randInt(Math.max(12, Math.floor(SH * 0.3)), Math.max(18, Math.floor(SH * 0.55)));
    nearBuildings.push(makeBuilding(x, h, w, 'near'));
    x += w + randInt(2, 6);
  }

  lampX = Math.floor(SW * 0.72);
  groundY = Math.floor(SH * 0.70); // foreground road is 30% of the frame

  const count = Math.min(80, Math.max(30, Math.floor((SW * SH) / 1400)));
  drops = Array.from({ length: count }, () => makeDrop(true));
  horrorDrops = Array.from({ length: 40 }, () => makeDrop(true));
  splashes = [];

  fogs = [
    { y: Math.floor(SH * 0.52), h: randInt(6, 10), v: rand(2, 4), a: 0.05, off: rand(0, 200) },
    { y: Math.floor(SH * 0.68), h: randInt(8, 14), v: rand(3, 6), a: 0.06, off: rand(0, 200) },
  ];
}

function resizeScene() {
  SW = Math.max(120, Math.ceil(window.innerWidth / PX));
  SH = Math.max(80, Math.ceil(window.innerHeight / PX));
  sceneCv.width = SW;
  sceneCv.height = SH;
  joinCv.width = SW;
  joinCv.height = SH;
  buildCity();
}

function drawBuilding(ctx, b, gy, t) {
  const top = gy - b.h;
  ctx.fillStyle = b.layer === 'far' ? '#0d0d10' : '#0a0a0c';
  ctx.fillRect(b.x, top, b.w, b.h);
  ctx.fillStyle = b.layer === 'far' ? '#131318' : '#101014';
  ctx.fillRect(b.x, top, b.w, 1);
  ctx.fillStyle =
    b.layer === 'far' ? 'rgba(125,125,138,0.35)' : 'rgba(165,165,178,0.5)';
  for (const w of b.windows) {
    if (Math.sin(t * w.sp + w.ph) < -0.25) continue; // most stay dark
    ctx.fillRect(b.x + w.x, top + w.y, 2, 2);
  }
}

function drawLamp(ctx, t, x = lampX) {
  const cx = x + 1;
  const topY = groundY - 40;
  const flick = 0.85 + 0.15 * Math.sin(t * 7.3) * Math.sin(t * 3.1);

  // light cone (pixel trapezoid, row by row)
  const rows = groundY - (topY + 3);
  ctx.fillStyle = `rgba(222,222,232,${0.05 * flick})`;
  for (let i = 0; i < rows; i++) {
    const wdt = 6 + Math.floor(((34 - 6) * i) / rows);
    ctx.fillRect(cx - Math.floor(wdt / 2), topY + 3 + i, wdt, 1);
  }
  ctx.fillStyle = `rgba(232,232,242,${0.05 * flick})`;
  for (let i = 0; i < rows; i++) {
    const wdt = 3 + Math.floor(((16 - 3) * i) / rows);
    ctx.fillRect(cx - Math.floor(wdt / 2), topY + 3 + i, wdt, 1);
  }

  // pole + head
  ctx.fillStyle = '#101014';
  ctx.fillRect(x, topY, 2, groundY - topY);
  ctx.fillStyle = '#1a1a20';
  ctx.fillRect(x - 3, topY - 2, 8, 3);
  // bulb
  ctx.fillStyle = `rgba(235,235,244,${0.8 * flick})`;
  ctx.fillRect(x - 1, topY + 1, 4, 2);

  // pool of light on the wet ground
  ctx.fillStyle = `rgba(205,205,216,${0.1 * flick})`;
  ctx.fillRect(cx - 14, groundY, 28, 2);
  ctx.fillStyle = `rgba(205,205,216,${0.05 * flick})`;
  ctx.fillRect(cx - 18, groundY + 2, 36, 1);
}

function drawMoon(ctx) {
  const cx = Math.floor(SW * 0.82), cy = Math.max(14, Math.floor(SH * 0.15)), r = 15;
  ctx.fillStyle = 'rgba(210,210,210,0.04)';
  ctx.fillRect(cx - r - 7, cy - r - 7, (r + 7) * 2, (r + 7) * 2);
  ctx.fillStyle = 'rgba(210,210,210,0.07)';
  ctx.fillRect(cx - r - 3, cy - r - 3, (r + 3) * 2, (r + 3) * 2);
  ctx.fillStyle = '#e8e8e8';
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(cx - w, cy + dy, w * 2 + 1, 1);
  }
  ctx.fillStyle = '#b2b2b2';
  ctx.fillRect(cx - 5, cy - 4, 4, 3);
  ctx.fillRect(cx + 4, cy + 5, 3, 3);
  ctx.fillRect(cx + 1, cy - 7, 2, 2);
  ctx.fillRect(cx - 8, cy + 6, 2, 1);
  ctx.fillStyle = '#c9c9c9';
  ctx.fillRect(cx - 2, cy + r - 1, 8, 1);
}
function drawCar(ctx) {
  if (carSpeed === 0) return;
  const x = Math.floor(carX), gy = groundY;
  // headlight cone sweeping ahead of the car
  ctx.fillStyle = 'rgba(232,232,242,0.06)';
  for (let i = 0; i < 12; i++) {
    ctx.fillRect(x + 22 + i * 2, gy - 4 - Math.floor(i / 3), 2, 3 + Math.floor(i / 3));
  }
  // body + cabin, silhouette against the wet street
  ctx.fillStyle = '#0d0d10';
  ctx.fillRect(x, gy - 5, 22, 4);
  ctx.fillRect(x + 5, gy - 8, 11, 3);
  ctx.fillStyle = '#1c1c22';
  ctx.fillRect(x + 6, gy - 7, 4, 2);
  ctx.fillRect(x + 12, gy - 7, 4, 2);
  ctx.fillStyle = '#050507';
  ctx.fillRect(x + 3, gy - 2, 4, 2);
  ctx.fillRect(x + 15, gy - 2, 4, 2);
  // headlight + taillight
  ctx.fillStyle = 'rgba(240,240,248,0.9)';
  ctx.fillRect(x + 21, gy - 4, 1, 1);
  ctx.fillStyle = '#3a3a42';
  ctx.fillRect(x, gy - 4, 1, 1);
}

function triggerFlash() {
  flashLevel = 1;
  if (Sound.on) Sound.thunder(rand(0.4, 1.6));
}

/* The manor hallway — the phone join/seat background. Inside the
   house, not the rainy street: wallpaper, doors, portraits, and a
   flickering chandelier. Quiet and dark behind the avatar picker. */
function horizonY() {
  // flat distant ground the mansion stands on — high on the screen, so
  // the house reads far behind the gate instead of hiding behind it
  return groundY - Math.floor(SH * 0.21);
}

/* Phone join/seat background: a STILL picture of the spooky gate —
   no rain, no flicker, no walking. Painted once per resize, then
   left alone, so the phone screen is calm while you type. */
function drawJoinScene() {
  if (joinCtx._stillKey === SW + 'x' + SH) return; // already painted
  joinCtx._stillKey = SW + 'x' + SH;
  const ctx = joinCtx;
  // night sky bands
  ['#333333', '#3d3d3d', '#474747', '#515151', '#5a5a5a'].forEach((c, i) => {
    ctx.fillStyle = c; ctx.fillRect(0, Math.floor(i * SH / 5), SW, Math.ceil(SH / 5) + 1);
  });
  drawMoon(ctx);
  // flat distant ground, hedge row, and the path to the house
  const hy = horizonY();
  ctx.fillStyle = '#141414'; ctx.fillRect(0, hy, SW, groundY - hy);
  ctx.fillStyle = '#3a3a3a'; ctx.fillRect(0, hy, SW, 1);
  const hedgeY = hy + 34;
  ctx.fillStyle = '#0d0d0d';
  ctx.fillRect(0, hedgeY, Math.floor(SW * 0.5) - 14, 4);
  ctx.fillRect(Math.floor(SW * 0.5) + 14, hedgeY, SW - Math.floor(SW * 0.5) - 14, 4);
  for (let y = horizonY() + 20; y <= groundY; y++) {
    const f = (y - horizonY() - 20) / Math.max(1, groundY - horizonY() - 20);
    ctx.fillStyle = '#4a4a4a'; ctx.fillRect(Math.floor(SW * 0.5) - Math.floor(4 + f * 4) / 2, y, Math.round(4 + f * 4), 1);
  }
  drawMansion(ctx, 1);
  // trees behind the wall, not over the house
  drawBareTree(ctx, 4, Math.floor(SH * 0.62), 1);
  drawBareTree(ctx, SW - 9, Math.floor(SH * 0.58), -1);
  drawBareTree(ctx, Math.floor(SW * 0.18), Math.floor(SH * 0.5), 1, hy + 4);
  drawBareTree(ctx, Math.floor(SW * 0.82), Math.floor(SH * 0.52), -1, hy + 4);
  // sidewalk and the road below it
  ctx.fillStyle = '#2a2a30'; ctx.fillRect(0, groundY + 10, SW, 8);
  ctx.fillStyle = '#55555f'; ctx.fillRect(0, groundY + 10, SW, 1);
  ctx.fillStyle = '#1c1c22'; ctx.fillRect(0, groundY + 18, SW, SH - groundY - 18);
  ctx.fillStyle = 'rgba(216,216,222,0.35)';
  for (let x = 4; x < SW; x += 18) ctx.fillRect(x, groundY + 38, 9, 1);
  // brick wall, arched iron gate, lamp posts — the spooky gate itself
  const gw = Math.floor(SW * 0.24);
  drawFence(ctx, Math.floor(SW * 0.5) - gw / 2 - 12, Math.floor(SW * 0.5) + gw / 2 + 12);
  drawGate(ctx, 0);
  drawLampPost(ctx, 1, Math.floor(SW * 0.50 - SW * 0.30));
  drawLampPost(ctx, 1, Math.floor(SW * 0.50 + SW * 0.30));
}

function drawMansion(ctx, t) {
  const cx = Math.floor(SW * 0.5), base = horizonY();
  const bx = cx - 32; // main block: 64 wide
  const win = (x, y, lit, w = 3, h = 4) => {
    ctx.fillStyle = '#555555'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = lit ? '#f2f2f2' : '#0b0b0b';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(x + Math.floor(w / 2), y, 1, h);
    if (h >= 5) ctx.fillRect(x, y + Math.floor(h / 2), w, 1);
  };
  const roof = (x, y, w, h) => { // pitched roof, base at y, apex at y - h
    for (let r = 0; r < h; r++) {
      const rw = Math.max(1, w - Math.floor((2 * r * w) / h));
      const rx = x + Math.floor((w - rw) / 2);
      ctx.fillStyle = '#0d0d0d'; ctx.fillRect(rx, y - h + r, rw, 1);
      if (r > 0 && r < h - 1) { ctx.fillStyle = '#6f6f6f'; ctx.fillRect(rx, y - h + r, 1, 1); }
    }
    ctx.fillStyle = '#6f6f6f'; ctx.fillRect(x + Math.floor(w / 2), y - h, 1, 1);
  };
  const cone = (x, y, w, h) => { // steep turret roof, base at y
    for (let r = 0; r < h; r++) {
      const rw = Math.max(1, Math.round(1 + (w - 1) * (r / Math.max(1, h - 1))));
      const rx = x + Math.floor((w - rw) / 2);
      ctx.fillStyle = '#0d0d0d'; ctx.fillRect(rx, y - h + r, rw, 1);
      ctx.fillStyle = '#6f6f6f'; ctx.fillRect(rx, y - h + r, 1, 1);
    }
  };
  const finial = (x, yTop) => { // ball + spike + cross above a roof apex
    ctx.fillStyle = '#a8a8a8';
    ctx.fillRect(x - 1, yTop - 2, 3, 2);
    ctx.fillStyle = '#0d0d0d'; ctx.fillRect(x, yTop - 5, 1, 3);
    ctx.fillRect(x - 1, yTop - 4, 3, 1);
  };
  const miniTree = (x) => {
    // solid trunk, branches as connected stair-lines from the trunk top
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(x, base - 18, 2, 18);
    const limb = (dx, len) => {
      for (let i = 0; i < len; i++) ctx.fillRect(x + 1 + dx * i, base - 18 - Math.floor(i * 0.6), 1, 1);
    };
    limb(-1, 6); limb(1, 6);
    ctx.fillStyle = '#4a4a4a'; ctx.fillRect(x + 1, base - 18, 1, 18);
  };
  miniTree(cx - Math.floor(SW * 0.30));
  miniTree(cx + Math.floor(SW * 0.30));

  // wings, then main block
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(bx - 12, base - 14, 12, 14);
  ctx.fillRect(bx + 64, base - 14, 12, 14);
  ctx.fillStyle = '#1e1e1e';
  ctx.fillRect(bx, base - 20, 64, 20);
  // corner quoins + string course so the walls read as stone, not a blob
  ctx.fillStyle = '#3d3d3d';
  for (let y = base - 18; y < base; y += 4) {
    ctx.fillRect(bx, y, 1, 2); ctx.fillRect(bx + 63, y, 1, 2);
  }
  ctx.fillRect(bx, base - 10, 64, 1);
  // turrets at the corners
  ctx.fillStyle = '#222222';
  ctx.fillRect(bx - 8, base - 28, 10, 28);
  ctx.fillRect(bx + 58, base - 30, 10, 30);
  // central tower
  ctx.fillStyle = '#242424';
  ctx.fillRect(bx + 22, base - 36, 20, 36);
  // roofs — height must scale with width or a pitched roof collapses
  roof(bx - 2, base - 20, 68, 12);
  roof(bx - 14, base - 14, 16, 8);
  roof(bx + 62, base - 14, 16, 8);
  cone(bx - 10, base - 28, 14, 8);
  cone(bx + 56, base - 30, 14, 9);
  cone(bx + 20, base - 36, 24, 12);
  finial(bx + 30, base - 48);
  finial(bx - 3, base - 36);
  finial(bx + 62, base - 39);
  // chimneys poking through the main roof
  ctx.fillStyle = '#242424';
  ctx.fillRect(bx + 6, base - 27, 3, 6); ctx.fillRect(bx + 48, base - 27, 3, 6);
  ctx.fillStyle = '#555555';
  ctx.fillRect(bx + 5, base - 28, 5, 1); ctx.fillRect(bx + 47, base - 28, 5, 1);

  // windows: framed 4x5, most lit — a distant landmark needs them bright
  win(bx + 5, base - 17, true); win(bx + 15, base - 17, false);
  win(bx + 48, base - 17, true); win(bx + 58, base - 17, false);
  win(bx + 5, base - 9, false); win(bx + 15, base - 9, true);
  win(bx + 48, base - 9, false); win(bx + 58, base - 9, true);
  win(bx + 28, base - 32, true, 3, 5); win(bx + 34, base - 32, false, 3, 5);
  win(bx + 28, base - 24, Math.sin(t * 0.9) > -0.3, 3, 5); win(bx + 34, base - 24, true, 3, 5);
  win(bx - 6, base - 24, true); win(bx - 6, base - 17, false); win(bx - 6, base - 10, true);
  win(bx + 61, base - 26, true); win(bx + 61, base - 19, false); win(bx + 61, base - 12, true);
  win(bx - 10, base - 11, true); win(bx + 68, base - 11, false);

  // entrance: lit door, steps, tiny porch roof
  ctx.fillStyle = '#555555'; ctx.fillRect(cx - 4, base - 9, 8, 9);
  ctx.fillStyle = 'rgba(240,240,240,0.9)'; ctx.fillRect(cx - 3, base - 8, 6, 8);
  ctx.fillStyle = '#0b0b0b'; ctx.fillRect(cx - 1, base - 8, 2, 1);
  roof(cx - 5, base - 9, 10, 2);
  ctx.fillStyle = '#4a4a4a';
  ctx.fillRect(cx - 5, base - 1, 10, 1); ctx.fillRect(cx - 6, base, 12, 1);

  // the path: door -> gate. Wide, edged, with stepping stones, so the
  // grounds read as a place people walk, not an empty field
  for (let y = base + 1; y <= groundY; y++) {
    const f = (y - base) / Math.max(1, groundY - base);
    const px = cx + Math.round(4 * Math.sin(f * 2.4));
    const wdt = Math.round(4 + f * 4); // widens toward the gate
    ctx.fillStyle = '#4a4a4a'; ctx.fillRect(px - Math.floor(wdt / 2), y, wdt, 1);
    ctx.fillStyle = '#6f6f6f'; ctx.fillRect(px - 1, y, 2, 1);
    ctx.fillStyle = '#111111';
    ctx.fillRect(px - Math.floor(wdt / 2) - 1, y, 1, 1);
    ctx.fillRect(px + Math.floor(wdt / 2), y, 1, 1);
    if (y % 4 === 0) { ctx.fillStyle = '#7d7d7d'; ctx.fillRect(px - 2, y, 4, 1); }
  }
}
/* Detectives who have joined walk the street in their built
   character — the lobby comes alive as people arrive. */
function drawLobbyWalkers(ctx, t) {
  if (typeof Game === 'undefined' || !Game.state || !Array.isArray(Game.state.players)) return;
  Game.state.players.forEach((p, i) => {
    const a = avatarById(p.avatar, p.color);
    const dir = i % 2 ? 1 : -1;
    const speed = 10 + (i % 3) * 3;
    const span = SW + 40;
    const pos = ((t * speed + i * 173) % span);
    const x = Math.floor(dir > 0 ? pos - 20 : SW + 20 - pos);
    const y = groundY - 22 - (i % 3) * 2;
    const frame = a.walk[Math.floor(t * 8 + i * 1.3) % 4];
    drawSprite(ctx, frame, x, y, 1);
    ctx.fillStyle = 'rgba(216,216,222,0.6)'; // a name tag in the rain
    ctx.fillRect(x + 2, y - 4, 8, 1);
  });
}

/* ---------------- the mansion grounds ----------------
   Lobby: a spooky house on a hill behind an iron gate, lamp posts,
   rain. Cars drop joined detectives off and they walk
   the grounds. On BEGIN, the gate opens and the camera zooms into
   the mansion; the street fades away and the intro starts. */
function drawFence(ctx, gateLeft, gateRight) {
  // Substantial brick wall, iron spikes on top — the grounds' boundary.
  // Drawn symmetrically about the gate: the same piers, mirrored, on
  // both sides, and brick joints / spikes on one global grid.
  const gy = groundY, wallTop = gy - 32;
  const leftPiers = [];
  for (let px = 22; px < gateLeft - 3; px += 44) leftPiers.push(px);
  const rightPiers = leftPiers.map((px) => SW - px - 4).sort((a, b) => a - b);
  const segment = (x0, x1, piers) => {
    if (x1 <= x0) return;
    ctx.fillStyle = '#262626'; ctx.fillRect(x0, wallTop, x1 - x0, gy - wallTop);
    ctx.fillStyle = '#0a0a0a';
    for (let y = wallTop + 3; y < gy; y += 3) ctx.fillRect(x0, y, x1 - x0, 1);
    let row = 0;
    for (let y = wallTop; y < gy; y += 3, row++) {
      const off = row % 2 ? 3 : 0;
      for (let x = off + 6; x < x1; x += 12) {
        if (x >= x0) ctx.fillRect(x, y, 1, Math.min(3, gy - y));
      }
    }
    // cap course
    ctx.fillStyle = '#4a4a4a'; ctx.fillRect(x0, wallTop - 2, x1 - x0, 2);
    ctx.fillStyle = '#777777'; ctx.fillRect(x0, wallTop - 2, x1 - x0, 1);
    ctx.fillStyle = '#0d0d0d'; ctx.fillRect(x0, gy - 2, x1 - x0, 2);
    // stone piers breaking the wall into bays (mirrored left/right)
    for (const px of piers) {
      if (px < x0 || px + 4 > x1) continue;
      ctx.fillStyle = '#3d3d3d'; ctx.fillRect(px, wallTop - 2, 4, gy - wallTop + 2);
      ctx.fillStyle = '#0d0d0d'; ctx.fillRect(px + 3, wallTop - 2, 1, gy - wallTop + 2);
      ctx.fillStyle = '#555555'; ctx.fillRect(px - 1, wallTop - 4, 6, 2);
    }
    // iron spikes on top, on the global grid so both sides line up
    ctx.fillStyle = '#050505';
    for (let x = 2; x < x1; x += 5) {
      if (x < x0) continue;
      ctx.fillRect(x, wallTop - 9, 1, 7);
      ctx.fillRect(x - 1, wallTop - 8, 1, 1); ctx.fillRect(x + 1, wallTop - 8, 1, 1);
      ctx.fillRect(x, wallTop - 10, 1, 1);
    }
  };
  segment(0, gateLeft, leftPiers);
  segment(gateRight, SW, rightPiers);
}
function drawGate(ctx, open) {
  const cx = Math.floor(SW * 0.5), gw = Math.floor(SW * 0.24);
  const gl = cx - gw / 2, gr = cx + gw / 2, gy = groundY;
  const pillar = (px) => {
    ctx.fillStyle = '#3d3d3d'; ctx.fillRect(px, gy - 42, 12, 42);
    ctx.fillStyle = '#5f5f5f'; ctx.fillRect(px, gy - 42, 2, 42);
    ctx.fillStyle = '#161616'; ctx.fillRect(px + 10, gy - 42, 2, 42);
    ctx.fillStyle = '#0a0a0a';
    for (let y = gy - 38; y < gy; y += 4) ctx.fillRect(px, y, 12, 1);
    for (let y = gy - 42; y < gy; y += 8) ctx.fillRect(px + 6, y, 1, 4);
    // lantern window in the pillar
    ctx.fillStyle = '#555555'; ctx.fillRect(px + 4, gy - 34, 5, 7);
    ctx.fillStyle = 'rgba(245,245,245,0.95)'; ctx.fillRect(px + 5, gy - 33, 3, 5);
    ctx.fillStyle = '#0a0a0a'; ctx.fillRect(px + 6, gy - 33, 1, 5);
    // cornice, cap, ball finial, spike
    ctx.fillStyle = '#555555'; ctx.fillRect(px - 1, gy - 46, 14, 4);
    ctx.fillStyle = '#777777'; ctx.fillRect(px - 1, gy - 46, 14, 1);
    ctx.fillStyle = '#6f6f6f'; ctx.fillRect(px + 2, gy - 50, 8, 4);
    ctx.fillStyle = '#a8a8a8';
    ctx.fillRect(px + 5, gy - 54, 2, 1);
    ctx.fillRect(px + 4, gy - 53, 4, 2);
    ctx.fillRect(px + 5, gy - 51, 2, 1);
    ctx.fillStyle = '#0d0d0d';
    ctx.fillRect(px + 5, gy - 60, 1, 5); ctx.fillRect(px + 5, gy - 61, 1, 1);
    // plinth
    ctx.fillStyle = '#2a2a2a'; ctx.fillRect(px - 1, gy - 3, 14, 3);
  };
  pillar(gl - 12);
  pillar(gr);
  // The signature shape: a true semicircle arch over the gate.
  // Spring line at gy - 38, radius gw / 2, apex just above the finials.
  const R = Math.floor(gw / 2), archCy = gy - 38;
  const archY = (x, r = R) => archCy - Math.floor(Math.sqrt(Math.max(0, r * r - (x - cx) * (x - cx))));
  const doorBot = gy - 4, half = Math.floor(gw / 2);
  // No black box behind the gate: the doors are iron bars, so the
  // house, ground and path drawn in the layers behind show through.
  // doors hinge on their pillars: they swing in, bars crowding together
  const lw = Math.max(1, Math.floor(half * (1 - open * 0.97)));
  const rw = Math.max(1, Math.floor(half * (1 - open * 0.97)));
  const step = Math.max(1, Math.round(3 - open * 2));
  const door = (x0, width) => {
    // bars follow the curve: each bar starts under the arch at its own x
    for (let x = x0; x < x0 + width; x += step) {
      ctx.fillStyle = '#050505';
      ctx.fillRect(x, archY(x) + 2 - Math.round(open * 3), 1, doorBot - archY(x) - 2 + Math.round(open * 3));
    }
    for (const ry of [gy - 20, doorBot - 1]) {
      ctx.fillStyle = '#1a1a1a'; ctx.fillRect(x0, ry, width, 2);
      ctx.fillStyle = '#4a4a4a'; ctx.fillRect(x0, ry, width, 1);
    }
    ctx.fillStyle = '#8a8a8a';
    for (let x = x0 + 6; x < x0 + width - 5; x += 12) {
      ctx.fillRect(x, gy - 26, 1, 1); ctx.fillRect(x + 1, gy - 27, 1, 1);
      ctx.fillRect(x + 1, gy - 25, 1, 1); ctx.fillRect(x + 2, gy - 26, 1, 1);
    }
  };
  door(gl + 1, lw);
  door(gr - rw, rw); // anchored at gr (right pillar)
  if (open < 0.6) { // centre post under the keystone, gone once the doors swing
    ctx.fillStyle = '#050505'; ctx.fillRect(cx - 1, archY(cx) + 3, 3, doorBot - archY(cx) - 3);
    ctx.fillStyle = '#8a8a8a'; ctx.fillRect(cx - 1, archY(cx) + 1, 3, 2);
  }
  // fixed arch frame, drawn over the doors: outer rail, inner rail, keystone
  for (let x = gl; x <= gr; x++) {
    const y = archY(x);
    ctx.fillStyle = '#1a1a1a'; ctx.fillRect(x, y, 1, 2);
    ctx.fillStyle = '#6f6f6f'; ctx.fillRect(x, y, 1, 1);
    const yi = archY(x, R - 5);
    ctx.fillStyle = '#2c2c2c'; ctx.fillRect(x, yi, 1, 1);
  }
  // spring-point bosses where the arch meets the pillars
  ctx.fillStyle = '#8a8a8a';
  for (const sx of [gl, gr]) {
    ctx.fillRect(sx - 1, archCy - 2, 3, 1); ctx.fillRect(sx - 2, archCy - 1, 5, 1);
    ctx.fillRect(sx - 1, archCy, 3, 1);
  }
  // keystone: a diamond at the apex
  const ky = archCy - R;
  ctx.fillStyle = '#a8a8a8';
  ctx.fillRect(cx - 1, ky - 2, 3, 1);
  ctx.fillRect(cx - 2, ky - 1, 5, 1);
  ctx.fillRect(cx - 2, ky, 5, 2);
  ctx.fillRect(cx - 1, ky + 2, 3, 1);
  ctx.fillStyle = '#0d0d0d'; ctx.fillRect(cx, ky, 1, 2);
}
function drawLampPost(ctx, t, x) {
  const gy = groundY, flick = 0.85 + 0.15 * Math.sin(t * 7.3 + x) * Math.sin(t * 3.1);
  // stepped halo + widening light cone
  ctx.fillStyle = `rgba(235,235,235,${0.05 * flick})`;
  ctx.fillRect(x - 14, gy - 74, 28, 28);
  ctx.fillStyle = `rgba(235,235,235,${0.03 * flick})`;
  ctx.fillRect(x - 22, gy - 82, 44, 44);
  ctx.fillStyle = `rgba(235,235,235,${0.05 * flick})`;
  for (let i = 0; i < 50; i++) {
    const wdt = 4 + Math.floor(((48 - 4) * i) / 50);
    ctx.fillRect(x - Math.floor(wdt / 2), gy - 52 + i, wdt, 1);
  }
  // stepped base, pole, collars, scroll arms
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(x - 6, gy - 3, 12, 3);
  ctx.fillRect(x - 4, gy - 6, 8, 3);
  ctx.fillRect(x - 3, gy - 9, 6, 3);
  ctx.fillRect(x - 1, gy - 54, 3, 45);
  ctx.fillRect(x - 4, gy - 18, 9, 2);
  ctx.fillRect(x - 3, gy - 38, 7, 2);
  ctx.fillRect(x - 7, gy - 31, 6, 1); ctx.fillRect(x + 1, gy - 31, 6, 1);
  ctx.fillRect(x - 7, gy - 32, 1, 1); ctx.fillRect(x + 6, gy - 32, 1, 1);
  // lantern: pyramid cap, glowing glass, sill, finial
  const capW = [14, 12, 10, 8];
  capW.forEach((w, i) => { ctx.fillStyle = '#0a0a0a'; ctx.fillRect(x - Math.floor(w / 2), gy - 68 + i, w, 1); });
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(x - 6, gy - 64, 12, 12);
  ctx.fillRect(x - 7, gy - 52, 14, 2);
  ctx.fillRect(x, gy - 73, 1, 5); ctx.fillRect(x - 1, gy - 71, 3, 1);
  ctx.fillStyle = `rgba(245,245,245,${0.9 * flick})`;
  ctx.fillRect(x - 5, gy - 63, 10, 10);
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(x, gy - 63, 1, 10); ctx.fillRect(x - 5, gy - 58, 10, 1);
  // pool of light on the wet ground
  ctx.fillStyle = `rgba(215,215,215,${0.12 * flick})`;
  ctx.fillRect(x - 18, gy, 36, 2);
  ctx.fillStyle = `rgba(215,215,215,${0.07 * flick})`;
  ctx.fillRect(x - 24, gy + 2, 48, 2);
  ctx.fillRect(x - 12, gy + 4, 24, 1);
}
function drawBareTree(ctx, x, h, flip, baseY) {
  const gy = baseY === undefined ? groundY : baseY;
  const seed = (n) => { const v = Math.sin(x * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
  const top = gy - h;
  // trunk: tapered, leaning with flip, flared roots at the base
  ctx.fillStyle = '#050505';
  for (let y = gy; y > top; y--) {
    const depth = gy - y;
    const w = depth < 8 ? 5 : depth < 24 ? 4 : depth < 48 ? 3 : 2;
    const shift = flip * Math.min(2, Math.floor(depth / 38));
    ctx.fillRect(x + shift, y, w, 1);
  }
  ctx.fillRect(x - 2, gy - 1, 8, 1);
  ctx.fillRect(x - 3, gy, 10, 1);
  // rim light along the lit edge
  ctx.fillStyle = '#555555';
  for (let y = gy - 2; y > top + 3; y--) {
    const depth = gy - y;
    const w = depth < 8 ? 5 : depth < 24 ? 4 : depth < 48 ? 3 : 2;
    const shift = flip * Math.min(2, Math.floor(depth / 38));
    ctx.fillRect(x + shift + (flip > 0 ? w - 1 : 0), y, 1, 1);
  }
  // recursive limbs: each branch forks twice, thinning as it goes.
  // Angles are seeded from the tree's x, so a tree's shape is stable.
  const limb = (bx, by, ang, len, w, depth) => {
    let px = bx, py = by;
    for (let i = 0; i < len; i++) {
      px += Math.cos(ang); py += Math.sin(ang);
      ctx.fillStyle = '#050505';
      ctx.fillRect(Math.round(px), Math.round(py), w, w);
      ctx.fillStyle = '#555555';
      ctx.fillRect(Math.round(px), Math.round(py) - 1, 1, 1); // pale upper edge
      if (depth < 3 && (i === Math.floor(len * 0.55) || i === Math.floor(len * 0.85))) {
        limb(px, py, ang + (seed(depth * 7 + i) > 0.5 ? 0.55 : -0.55), Math.max(3, Math.floor(len * 0.55)), Math.max(1, w - 1), depth + 1);
      }
    }
  };
  const lean = flip * 0.12;
  limb(x + 2, top + 4, -Math.PI / 2 + lean, Math.floor(h * 0.42), 2, 0);
  limb(x + 2, top + 10, -Math.PI / 2 + lean - 0.42 * flip, Math.floor(h * 0.34), 2, 0);
  limb(x + 2, top + 10, -Math.PI / 2 + lean + 0.42 * flip, Math.floor(h * 0.34), 2, 0);
  limb(x + 2, top + 20, -Math.PI / 2 + lean - 0.6 * flip, Math.floor(h * 0.26), 1, 0);
  limb(x + 2, top + 20, -Math.PI / 2 + lean + 0.6 * flip, Math.floor(h * 0.26), 1, 0);
}

function spawnArrival(p) {
  const dir = Scene.arrivals.length % 2 ? -1 : 1;
  Scene.arrivals.push({
    id: p.id, avatar: p.avatar, color: p.color, dir,
    x: dir > 0 ? -34 : SW + 4, target: Math.floor(SW * 0.5) + dir * 16,
    state: 'in', t: 0,
  });
}
function updateArrivals(dt, t) {
  for (const a of Scene.arrivals) {
    if (a.state === 'in') {
      a.x += a.dir * 34 * dt;
      if ((a.dir > 0 && a.x >= a.target) || (a.dir < 0 && a.x <= a.target)) { a.state = 'alight'; a.t = 0; }
    } else if (a.state === 'alight') {
      a.t += dt;
      if (a.t > 0.9) {
        Scene.walkers.push({ avatar: a.avatar, color: a.color, x: a.target + a.dir * 8, dir: -a.dir, speed: rand(6, 11), target: rand(SW * 0.2, SW * 0.8), pause: 0 });
        a.state = 'out';
      }
    } else if (a.state === 'out') {
      a.x += a.dir * 34 * dt;
      if ((a.dir > 0 && a.x > SW + 34) || (a.dir < 0 && a.x < -34)) a.done = true;
    }
  }
  Scene.arrivals = Scene.arrivals.filter((a) => !a.done);
  for (const w of Scene.walkers) {
    if (Scene.gateT >= 0) {
      // the gate is open: everyone walks through it toward the house
      if (w.through) {
        w.walkY = (w.walkY || 0) + w.speed * 1.6 * dt;
        w.x += (Math.floor(SW * 0.5) - w.x) * 0.04;
      } else {
        w.dir = w.x < Math.floor(SW * 0.5) ? 1 : -1;
        w.x += w.dir * Math.max(w.speed, 14) * dt;
        if (Math.abs(w.x - Math.floor(SW * 0.5)) < 6 && (Scene.gateOpen || 0) > 0.4) w.through = true;
      }
      continue;
    }
    if (w.pause > 0) { w.pause -= dt; continue; }
    w.x += w.dir * w.speed * dt;
    if ((w.dir > 0 && w.x >= w.target) || (w.dir < 0 && w.x <= w.target)) {
      w.dir *= -1; w.target = rand(SW * 0.15, SW * 0.85);
      if (Math.random() < 0.4) w.pause = rand(0.5, 2.5);
    }
  }
  Scene.walkers = Scene.walkers.filter((w) => !(w.through && (w.walkY || 0) > 46));
}
function drawArrivalCars(ctx, t) {
  // Cars sit ON the road, big and close to the viewer (base at
  // groundY + 24, drawn at 4x) — big enough that the passenger
  // stepping out stays hidden behind it until it drives away.
  // Walkers stand on the sidewalk itself: feet at groundY + 10.
  const carBaseY = groundY + 24;
  const walkFeetY = groundY + 10;
  for (const a of Scene.arrivals) {
    if (a.state === 'alight') {
      const frame = avatarById(a.avatar, a.color).walk[Math.floor(t * 8) % 4];
      drawSprite(ctx, frame, Math.floor(a.x + a.dir * 44), carBaseY - frame.length * 2, 2); // behind the car
    }
    ctx.save();
    ctx.translate(Math.floor(a.x), carBaseY);
    if (a.dir < 0) { ctx.scale(-4, 4); ctx.translate(-22, 0); } else ctx.scale(4, 4);
    ctx.fillStyle = '#0d0d10';
    ctx.fillRect(0, -5, 22, 4);
    ctx.fillRect(5, -8, 11, 3);
    ctx.fillStyle = '#1c1c22';
    ctx.fillRect(6, -7, 4, 2);
    ctx.fillRect(12, -7, 4, 2);
    ctx.fillStyle = '#050507';
    ctx.fillRect(3, -2, 4, 2);
    ctx.fillRect(15, -2, 4, 2);
    ctx.fillStyle = 'rgba(240,240,248,0.9)';
    ctx.fillRect(21, -4, 1, 1);
    ctx.restore();
  }
  // joined detectives wander the sidewalk, 3x, feet planted on it;
  // ones walking through the gate rise (and shrink toward) the house
  for (const w of Scene.walkers) {
    const idx = Math.floor(t * 8 + w.x * 0.3) % 4;
    const frame = avatarById(w.avatar, w.color).walk[idx];
    const scale = w.through ? 1 : 2; // 14x22 at 2x = 28x44 game px: human-sized vs the gate
    const feet = walkFeetY - (w.walkY || 0) - (idx % 2 ? 0 : 1); // step bob
    drawSprite(ctx, frame, Math.floor(w.x), feet - frame.length * scale, scale);
  }
}

function drawScene(now) {
  if (document.body.classList.contains('phone-join')) {
    drawJoinScene(now);
    requestAnimationFrame(drawScene);
    return;
  }
  const dt = clamp((now - lastT) / 1000, 0, 0.05); // capped: a hitch slows the rain instead of teleporting it
  lastT = now;
  const t = now / 1000;
  const ctx = sceneCtx;
  // The board is the whole screen: once play begins, the grounds
  // backdrop is gone entirely — plain black behind the board.
  if (typeof Game !== 'undefined' && Game.state && Game.state.phase === 'play'
      && !document.querySelector('#screen-game')?.classList.contains('hidden')) {
    ctx.fillStyle = '#050507'; ctx.fillRect(0, 0, SW, SH);
    requestAnimationFrame(drawScene);
    return;
  }
  const inLobby = !document.querySelector('#screen-lobby')?.classList.contains('hidden')
    || (typeof Game !== 'undefined' && Game.state && Game.state.phase === 'intro');
  // the grounds (house, gate, wall, lamps, trees) are the backdrop for
  // the menu as well as the lobby — only the game screens replace it
  const showGrounds = inLobby
    || !document.querySelector('#screen-menu')?.classList.contains('hidden');
  document.body.classList.toggle('lobby-scene', inLobby);

  // Gate sequence: the doors swing slowly open (2.8s, ease-in-out),
  // then the camera pushes through the gate toward the house over
  // 5.2s in all; the street fades out as the push-in completes.
  if (Scene.gateT >= 0) {
    Scene.gateT += dt;
    const ot = Math.min(Scene.gateT / 2.8, 1);
    Scene.gateOpen = ot < 0.5 ? 4 * ot * ot * ot : 1 - Math.pow(-2 * ot + 2, 3) / 2;
    Scene.zoomZ = 1 - Math.pow(1 - Math.min(Scene.gateT / 5.2, 1), 3);
    Scene.zoom = 1 + 0.9 * Scene.zoomZ;
    Scene.fade = 1 - clamp((Scene.gateT - 3.0) / 2.2, 0, 1);
    if (Scene.gateT >= 5.2) { Scene.mode = 'manor'; Scene.gateT = -1; Scene.arrivals = []; Scene.walkers = []; }
  }
  const manorOnly = Scene.mode === 'manor';

  const bands = showGrounds ? ['#333333', '#3d3d3d', '#474747', '#515151', '#5a5a5a'] : ['#020202', '#040404', '#060606', '#080808', '#0a0a0a'];
  const bh = Math.ceil(SH / bands.length);
  bands.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0, i * bh, SW, bh); });

  // Parallax: each depth layer zooms around the house focal point at
  // its own rate — sky slowest, the house medium, the gate/wall and
  // road fastest — so the push-in reads as travelling forward.
  const pz = (depth) => {
    ctx.save();
    if (Scene.zoomZ > 0) {
      const fx = Math.floor(SW * 0.5), fy = Math.floor(groundY - SH * 0.35);
      const s = 1 + 1.3 * Scene.zoomZ * depth;
      ctx.translate(fx, fy); ctx.scale(s, s); ctx.translate(-fx, -fy);
    }
  };
  pz(0.25); // sky
  drawMoon(ctx);
  ctx.restore();
  pz(0.55); // distant ground, house, and trees behind the wall
  if (showGrounds) {
    // flat distant ground — no hill: a straight horizon, shrubs, then the house
    const hy = horizonY();
    ctx.fillStyle = '#141414'; ctx.fillRect(0, hy, SW, groundY - hy);
    ctx.fillStyle = '#3a3a3a'; ctx.fillRect(0, hy, SW, 1);
    // receding field lines, so the flat ground has depth
    for (const off of [12, 26, 40]) {
      ctx.fillStyle = '#1e1e1e'; ctx.fillRect(0, hy + off, SW, 1);
    }
    // a low hedge row on the flat ground, interrupted by the path — it
    // sits ON the ground line, it does not float over it
    const hedgeY = hy + 34;
    ctx.fillStyle = '#0d0d0d';
    ctx.fillRect(0, hedgeY, Math.floor(SW * 0.5) - 14, 4);
    ctx.fillRect(Math.floor(SW * 0.5) + 14, hedgeY, SW - Math.floor(SW * 0.5) - 14, 4);
    ctx.fillStyle = '#333333';
    ctx.fillRect(0, hedgeY, Math.floor(SW * 0.5) - 14, 1);
    ctx.fillRect(Math.floor(SW * 0.5) + 14, hedgeY, SW - Math.floor(SW * 0.5) - 14, 1);
    // Distant trees scattered on the flat ground BELOW the horizon
    // line, behind the house — no row on the line itself. Each entry is
    // [x fraction, height, flip, pixels below the horizon]: the lower
    // the root, the nearer the tree, so those are drawn taller.
    for (const [fx, h, flip, drop] of [
      [0.03, 0.15, 1, 12], [0.06, 0.13, -1, 9], [0.09, 0.11, -1, 5], [0.15, 0.19, 1, 22], [0.18, 0.14, 1, 13], [0.21, 0.10, -1, 4],
      [0.27, 0.16, 1, 16], [0.30, 0.13, -1, 7], [0.33, 0.12, -1, 8], [0.38, 0.18, 1, 20], [0.64, 0.11, -1, 6],
      [0.70, 0.17, 1, 18], [0.72, 0.13, -1, 11], [0.76, 0.12, -1, 7], [0.82, 0.20, 1, 24], [0.87, 0.14, 1, 13], [0.89, 0.11, -1, 5],
      [0.95, 0.16, 1, 14],
    ]) {
      drawBareTree(ctx, Math.floor(SW * fx), Math.floor(SH * h), flip, hy + drop);
    }
    drawMansion(ctx, t);
    // Mid-distance trees behind the wall, clear of the mansion's face.
    // Each has its own base: baseY 0 sits at the wall (nearest, tallest),
    // negative offsets lift the root higher on the ground plane, so the
    // tree reads as standing farther away and is drawn shorter. The wall
    // itself is drawn later and occludes their trunks, as it should.
    if (showGrounds) {
      for (const [fx, h, flip, baseOff] of [
        [0.07, 0.30, 1, 0], [0.12, 0.17, 1, -6], [0.16, 0.18, 1, -8], [0.24, 0.21, 1, -12], [0.28, 0.17, 1, -10], [0.33, 0.15, 1, -20],
        [0.67, 0.15, -1, -20], [0.72, 0.17, -1, -10], [0.76, 0.21, -1, -12], [0.84, 0.18, -1, -8], [0.88, 0.17, -1, -6], [0.92, 0.30, -1, 0],
      ]) {
        drawBareTree(ctx, Math.floor(SW * fx), Math.floor(SH * h), flip, groundY + baseOff);
      }
    }
  }
  ctx.restore();
  if (!manorOnly) {
    pz(1.15); // foreground: sidewalk, road, gate, lamps — nearest, fastest
    // foreground: sidewalk band in front of the wall, then a cobbled road
    ctx.fillStyle = '#0d0d0d'; ctx.fillRect(0, groundY, SW, SH - groundY);
    ctx.fillStyle = '#1f1f1f'; ctx.fillRect(0, groundY, SW, 12);
    ctx.fillStyle = '#4a4a4a'; ctx.fillRect(0, groundY, SW, 1);
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, groundY + 11, SW, 1);
    for (let x = 10; x < SW; x += 20) ctx.fillRect(x, groundY + 1, 1, 10);
    ctx.fillStyle = '#333333';
    for (let x = 5; x < SW; x += 20) ctx.fillRect(x, groundY + 1, 1, 2);
    // one flat asphalt surface below the sidewalk — no striped courses,
    // just a single faint seam where the road meets the bottom edge.
    ctx.fillStyle = '#1a1a1a'; ctx.fillRect(0, groundY + 12, SW, SH - groundY - 12);
    ctx.fillStyle = '#242424'; ctx.fillRect(0, groundY + 12, SW, 1);
    // the road runs straight across the bottom, edge to edge:
    // a dashed centre line, like any street.
    const cxr = Math.floor(SW * 0.5);
    if (groundY + 38 < SH) {
      ctx.fillStyle = 'rgba(216,216,222,0.35)';
      for (let x = 4; x < SW; x += 18) ctx.fillRect(x, groundY + 38, 9, 1);
    }
    // wet patches under the lamps and in front of the gate: flat, wide
    // and shallow — a wet sheen on the road, not a stacked triangle.
    const puddle = (x, wdt) => {
      ctx.fillStyle = `rgba(235,235,235,${0.10 + 0.02 * Math.sin(t * 2.1)})`;
      ctx.fillRect(x - Math.floor(wdt / 2), groundY + 20, wdt, 2);
      ctx.fillStyle = `rgba(235,235,235,${0.06 + 0.015 * Math.sin(t * 2.1 + 1)})`;
      ctx.fillRect(x - Math.floor(wdt / 2) + 3, groundY + 23, Math.max(4, wdt - 6), 1);
    };
    puddle(Math.floor(SW * 0.20), 28);
    puddle(Math.floor(SW * 0.80), 28);
    puddle(cxr, 32);
    ctx.globalAlpha = Scene.fade;
    if (showGrounds) {
      drawBareTree(ctx, 4, Math.floor(SH * 0.62), 1);
      drawBareTree(ctx, SW - 9, Math.floor(SH * 0.58), -1);
      const gw = Math.floor(SW * 0.24);
      drawFence(ctx, Math.floor(SW * 0.5) - gw / 2 - 12, Math.floor(SW * 0.5) + gw / 2 + 12);
      drawGate(ctx, Scene.gateOpen || 0);
      // new joiners get dropped off, then walk the grounds
      if (typeof Game !== 'undefined' && Game.state && Array.isArray(Game.state.players) && Scene.mode === 'grounds') {
        for (const p of Game.state.players) {
          if (!Scene.seenIds.has(p.id)) { Scene.seenIds.add(p.id); spawnArrival(p); }
        }
      }
      updateArrivals(dt, t);
      drawArrivalCars(ctx, t);
      // lamp posts stand in front of the wall, mirrored about the gate
      drawLampPost(ctx, t, Math.floor(SW * 0.50 - SW * 0.30));
      drawLampPost(ctx, t, Math.floor(SW * 0.50 + SW * 0.30));
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // rain, with water rings where drops land — splashes keep the y
  // they landed at, so they bloom across the sidewalk and the road
  // in front of the wall, not just on one line at the wall's base.
  const splashAt = (d) => {
    if (splashes.length < 50 && Math.random() < 0.35) {
      splashes.push({ x: d.x, y: Math.min(SH - 2, Math.max(groundY + 2, d.y)), r: 1, a: 0.5 });
    }
  };
  ctx.fillStyle = '#c8c8d2';
  for (const d of drops) {
    d.y += d.v * dt;
    d.x += d.v * dt * 0.16;
    if (d.y > groundY + 2 || d.x > SW + 8) {
      if (d.y > groundY + 2) splashAt(d);
      Object.assign(d, makeDrop(false));
    }
    ctx.globalAlpha = d.a * (manorOnly ? 0.5 : 1);
    ctx.fillRect(Math.floor(d.x), Math.floor(d.y), 1, d.len);
  }
  ctx.globalAlpha = 1;
  if (splashes.length) {
    for (const s of splashes) {
      s.r += 18 * dt;
      s.a *= Math.exp(-dt * 2.6);
      ctx.globalAlpha = Math.max(0, s.a);
      ctx.fillStyle = '#c8c8d2';
      ctx.fillRect(Math.floor(s.x - s.r), Math.floor(s.y), Math.max(1, Math.round(s.r * 2)), 1);
      ctx.fillRect(Math.floor(s.x - s.r * 0.55), Math.floor(s.y) - 1, Math.max(1, Math.round(s.r * 1.1)), 1);
    }
    splashes = splashes.filter((s) => s.a > 0.03 && s.r < 9);
    ctx.globalAlpha = 1;
  }
  if (inLobby && !manorOnly) {
    ctx.fillStyle = '#c8c8d2';
    for (const d of horrorDrops) {
      d.y += d.v * 1.15 * dt; d.x += d.v * dt * 0.08;
      if (d.y > groundY + 2 || d.x > SW + 8) {
        if (d.y > groundY + 2) splashAt(d);
        Object.assign(d, makeDrop(false));
      }
      ctx.globalAlpha = 0.4 * Scene.fade;
      ctx.fillRect(Math.floor(d.x), Math.floor(d.y), 1, d.len);
    }
    ctx.globalAlpha = 1;
  }

  // lightning
  nextFlash -= dt;
  if (nextFlash <= 0) {
    triggerFlash();
    nextFlash = showGrounds ? rand(4, 9) : rand(9, 22);
  }
  if (flashLevel > 0.01) flashLevel *= Math.exp(-dt * 5);
  else flashLevel = 0;
  flashEl.style.opacity = String(flashLevel * 0.4);

  requestAnimationFrame(drawScene);
}

/* ---------------- sound (WebAudio, all generated) ---------------- */
const Sound = {
  ctx: null,
  on: false,
  master: null,
  rain: null,

  ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      return true;
    } catch {
      return false;
    }
  },

  noiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  },

  startRain() {
    if (!this.ensure()) return false;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.rain) return true;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer(2);
      src.loop = true;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(lp).connect(gain).connect(this.master);
      src.start();
      gain.gain.linearRampToValueAtTime(0.07, this.ctx.currentTime + 1.5);
      this.rain = { src, gain };
      return true;
    } catch {
      return false;
    }
  },

  stopRain() {
    if (!this.rain) return;
    try {
      const { src, gain } = this.rain;
      gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.4);
      setTimeout(() => { try { src.stop(); } catch {} }, 600);
    } catch {}
    this.rain = null;
  },

  thunder(delay = 0) {
    if (!this.on || !this.ensure()) return;
    try {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer(3);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 160;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + rand(1.8, 3));
      src.connect(lp).connect(g).connect(this.master);
      src.start(t0);
      src.stop(t0 + 3.2);
    } catch {}
  },

  resume() {
    try {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    } catch {}
  },

  setRainLevel(v) {
    // Phase mood: the storm settles over the verdict, loosens for the floor.
    if (!this.rain || !this.ctx) return;
    try {
      this.rain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.rain.gain.setTargetAtTime(0.07 * v, this.ctx.currentTime, 0.6);
    } catch {}
  },

  toneAt(freq, delay, dur, type, gain, slideTo) {
    if (!this.on || !this.ensure()) return;
    this.resume();
    try {
      const ctx = this.ctx, t0 = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(this.master);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    } catch {}
  },

  noiseAt(delay, dur, gain, filterFreq) {
    if (!this.on || !this.ensure()) return;
    this.resume();
    try {
      const ctx = this.ctx, t0 = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer(dur + 0.1);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = filterFreq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(lp).connect(g).connect(this.master);
      src.start(t0);
      src.stop(t0 + dur + 0.1);
    } catch {}
  },

  /* Generated one-shot effects for game beats — no audio files needed. */
  sfx(name) {
    if (!this.on || !this.ensure()) return;
    switch (name) {
      case 'reveal':
        this.toneAt(95, 0, 0.28, 'sine', 0.3, 42);
        this.noiseAt(0, 0.12, 0.12, 400);
        this.toneAt(660, 0.02, 0.06, 'square', 0.04);
        break;
      case 'floor':
        this.toneAt(440, 0, 0.12, 'square', 0.05);
        this.toneAt(660, 0.12, 0.16, 'square', 0.05);
        break;
      case 'accuse':
        this.toneAt(220, 0, 0.3, 'sawtooth', 0.06, 110);
        this.toneAt(110, 0.25, 0.35, 'sine', 0.12, 55);
        break;
      case 'verdict':
        this.thunder(0.1);
        this.toneAt(58, 0, 0.7, 'sine', 0.25, 34);
        this.toneAt(196, 0.15, 0.5, 'square', 0.04, 98);
        break;
      case 'pin':
        this.toneAt(880, 0, 0.07, 'square', 0.06);
        this.toneAt(440, 0.07, 0.09, 'square', 0.05);
        break;
      case 'question':
        this.toneAt(520, 0, 0.18, 'square', 0.05, 360);
        break;
      case 'rumor':
        this.toneAt(180, 0, 0.35, 'sine', 0.12, 90);
        break;
      case 'deal':
        [523, 659, 784].forEach((f, i) => this.toneAt(f, i * 0.08, 0.18, 'triangle', 0.08));
        break;
      case 'lock':
        this.toneAt(820, 0, 0.08, 'square', 0.06);
        this.toneAt(520, 0.08, 0.12, 'square', 0.05);
        break;
      case 'chat':
        this.tick();
        break;
    }
  },

  click(freq = 660) {
    if (!this.on || !this.ensure()) return;
    this.resume();
    try {
      const ctx = this.ctx;
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(freq, t0);
      o.frequency.exponentialRampToValueAtTime(freq * 0.4, t0 + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.06, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
      o.connect(g).connect(this.master);
      o.start(t0);
      o.stop(t0 + 0.09);
    } catch {}
  },

  /* a barely-there typewriter tick for the stage lines */
  tick() {
    if (!this.on || !this.ensure()) return;
    this.resume();
    try {
      const ctx = this.ctx;
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(1300 + Math.random() * 400, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.014, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);
      o.connect(g).connect(this.master);
      o.start(t0);
      o.stop(t0 + 0.035);
    } catch {}
  },

  setOn(v) {
    // Phones are effects-only: no sound button, no music, no rain bed,
    // no voice. The first tap just unlocks the audio context so the
    // click / dice / refute effects can play.
    if (typeof Game !== 'undefined' && Game.mode === 'phone') {
      this.on = !!v;
      if (v) { this.ensure(); this.resume(); }
      return this.on;
    }
    this.on = v;
    if (v) {
      if (!this.startRain()) this.on = false;
      else { startMusic(); }
    } else {
      this.stopRain();
      stopMusic();
    }
    return this.on;
  },
};

/* ---------------- the score: a recreation of the house track ----------------
   No audio files — every note is scheduled with WebAudio. This is a synth
   recreation of the recorded noir instrumental (music/noir.mp3): the same
   song, the same tempo, the same key — C minor, 99 BPM, one 32-step (4-bar)
   loop: Cm | Ab | Fm7 | Gm7. The track never empties out: a sustained pad
   swells under every bar, a walking bass moves on every beat with a
   semitone approach into the next chord, a quiet ninth-tinted arpeggio
   pulses on every eighth, and the melody is legato — its notes overlap so
   the line never lifts off. A low boom marks each bar (the dread under the
   floor) and brushed ticks keep the brushed-drum feel. The G4 closes the
   loop and hands back to the tonic when the score starts over.

   The score data lives at top level so the headless harness can verify it
   (coverage: every step of the loop has something sounding under it).   */
const NOIR_CHORDS = [
  // bass: root | fifth (above) | lead: semitone approach into the next bar
  // arp: chord tones incl. the color tone (9th / maj7 / b7); pad: sustained
  { bass: 130.81, fifth: 196.00, lead: 98.00,
    arp: [261.63, 311.13, 392.00, 466.16], pad: [261.63, 311.13, 392.00] }, // Cm
  { bass: 103.83, fifth: 155.56, lead: 98.00,
    arp: [207.65, 261.63, 311.13, 349.23], pad: [207.65, 261.63, 311.13] }, // Ab
  { bass: 87.31, fifth: 130.81, lead: 103.83,
    arp: [174.61, 207.65, 261.63, 311.13], pad: [174.61, 207.65, 261.63] }, // Fm7
  { bass: 98.00, fifth: 146.83, lead: 116.54,
    arp: [196.00, 233.08, 293.66, 349.23], pad: [196.00, 233.08, 293.66] }, // Gm7
];
const NOIR_ARP_PAT = [0, 1, 2, 3, 2, 3, 1, 2];
// [step, freq, durInSteps] — 32 steps per loop (8 eighth-notes per bar).
// Consecutive notes overlap: the melody is one continuous line.
const NOIR_MELODY = [
  [0, 392.00, 3],   // G4 — the fifth, open
  [3, 415.30, 3],   // Ab4 — the bVI color, noir
  [6, 466.16, 2],   // Bb4
  [8, 523.25, 4],   // C5 — the tonic, the peak
  [12, 466.16, 4],  // Bb4
  [16, 415.30, 3],  // Ab4
  [19, 349.23, 3],  // F4
  [22, 311.13, 2],  // Eb4
  [24, 293.66, 4],  // D4
  [28, 392.00, 4],  // G4 — held across the loop; hands back to the tonic
];
// [step, freq, durInSteps] — a sparse low counter-line (cello register) that
// answers the melody. It does NOT tile the loop: a few long notes drifting
// under the bars, the inner voice that keeps the score from feeling thin.
const NOIR_COUNTER = [
  [0, 196.00, 8],   // G3 — the low fifth
  [10, 174.61, 6],  // F3 — drifts under the Ab / Fm
  [18, 207.65, 6],  // Ab3 — under the Fm / Gm
  [26, 155.56, 6],  // Eb3 — leans back toward the tonic
];

const Music = {
  playing: false,
  timer: null,
  nextTime: 0,
  step: 0,
  bpm: 99, // the house track's tempo, measured off music/noir.mp3
  bus: null,
  echoIn: null,
  echoNodes: [],
  melMap: null,
  counterMap: null,

  chords: NOIR_CHORDS,
  arpPat: NOIR_ARP_PAT,
  melody: NOIR_MELODY,
  counter: NOIR_COUNTER,

  stepDur() {
    return 60 / this.bpm / 2; // eighth-note
  },

  /* the loop length in steps, derived from the chord chart so the score and
     the engine can never drift out of sync */
  loopSteps() {
    return this.chords.length * 8;
  },

  ensureBus() {
    if (this.bus) return true;
    if (!Sound.ensure()) return false;
    try {
      const ctx = Sound.ctx;
      this.bus = ctx.createGain();
      this.bus.gain.value = 0.85;
      this.bus.connect(Sound.master);

      // muffled feedback echo, dotted-eighth time
      const d = ctx.createDelay(1.5);
      d.delayTime.value = this.stepDur() * 1.5;
      const fb = ctx.createGain();
      fb.gain.value = 0.32;
      const fbLp = ctx.createBiquadFilter();
      fbLp.type = 'lowpass';
      fbLp.frequency.value = 850;
      const wet = ctx.createGain();
      wet.gain.value = 0.2;
      const wetLp = ctx.createBiquadFilter();
      wetLp.type = 'lowpass';
      wetLp.frequency.value = 1500;
      d.connect(fb);
      fb.connect(fbLp);
      fbLp.connect(d);
      d.connect(wet);
      wet.connect(wetLp);
      wetLp.connect(this.bus);
      this.echoIn = d;
      this.echoNodes = [d, fb, fbLp, wet, wetLp];
      return true;
    } catch {
      return false;
    }
  },

  tone(freq, t, type, gain, dur, lpf, toEcho) {
    const ctx = Sound.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let head = o;
    if (lpf) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lpf;
      o.connect(f);
      head = f;
    }
    head.connect(g);
    g.connect(this.bus);
    if (toEcho && this.echoIn) g.connect(this.echoIn);
    o.start(t);
    o.stop(t + dur + 0.1);
  },

  /* a soft brushed-drum tick */
  tick(t, gain) {
    try {
      const ctx = Sound.ctx;
      const src = ctx.createBufferSource();
      src.buffer = Sound.noiseBuffer(0.06);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5000;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.bus);
      src.start(t);
      src.stop(t + 0.07);
    } catch {}
  },

  /* the sustained pad: detuned triangles swelling under the whole bar —
     the glue that keeps the track from ever emptying out. A shared lowpass
     glues the voices into one warm bed, and the root gets a second, detuned
     voice so the chorus is thicker. */
  pad(freqs, t, dur) {
    const ctx = Sound.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    lp.connect(this.bus);
    const voices = freqs.concat([freqs[0]]); // the root again — a thicker chorus
    voices.forEach((f) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      o.detune.setValueAtTime(rand(-7, 7), t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022, t + 0.4); // slow swell, no click
      g.gain.setValueAtTime(0.022, t + dur - 0.4);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
  },

  /* the low boom on every bar — sine diving 58 -> 36 Hz, felt not heard */
  boom(t) {
    try {
      const ctx = Sound.ctx;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(58, t);
      o.frequency.exponentialRampToValueAtTime(36, t + 0.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      o.connect(g);
      g.connect(this.bus);
      o.start(t);
      o.stop(t + 0.6);
    } catch {}
  },

  playStep(step, t) {
    const sd = this.stepDur();
    const bar = Math.floor(step / 8);
    const e = step % 8;
    const ch = this.chords[bar];

    // the pad swells under the whole bar
    if (e === 0) this.pad(ch.pad, t, sd * 8);

    // walking bass: root, fifth, then a semitone approach into the next bar
    if (e === 0) this.tone(ch.bass, t, 'triangle', 0.10, sd * 3.7, 500, false);
    if (e === 4) this.tone(ch.fifth, t, 'triangle', 0.075, sd * 3.7, 500, false);
    if (e === 7) this.tone(ch.lead, t, 'triangle', 0.06, sd * 0.95, 500, false);

    // quiet ninth-tinted arpeggio pulse on every eighth
    this.tone(ch.arp[this.arpPat[e]], t, 'square', 0.015, sd * 0.55, 1300, false);

    // the legato melody (gets the echo) — notes overlap, the line never lifts
    const m = this.melMap.get(step);
    if (m) this.tone(m[0], t, 'square', 0.055, m[1] * sd * 1.06, 2200, true);

    // the low counter-line answers the melody — sparse, long, mournful
    const c = this.counterMap.get(step);
    if (c) this.tone(c[0], t, 'triangle', 0.05, c[1] * sd * 1.04, 700, false);

    // the dread under the floor, and the brushed ticks
    if (e === 0) this.boom(t);
    if (e === 2) this.tick(t, 0.01);
    if (e === 6) this.tick(t, 0.014);
  },

  pump() {
    if (!this.playing) return;
    const sd = this.stepDur();
    const horizon = Sound.ctx.currentTime + 0.25;
    while (this.nextTime < horizon) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % this.loopSteps();
      this.nextTime += sd;
    }
  },

  start() {
    if (this.playing) return true;
    if (!this.ensureBus()) return false;
    try {
      if (Sound.ctx.state === 'suspended') Sound.ctx.resume();
      this.melMap = new Map(this.melody.map(([s, f, d]) => [s, [f, d]]));
      this.counterMap = new Map(this.counter.map(([s, f, d]) => [s, [f, d]]));
      this.playing = true;
      // the step is deliberately NOT reset here: a switched-in score resumes
      // where the loop left off instead of restarting from the top
      this.nextTime = Sound.ctx.currentTime + 0.12;
      this.timer = setInterval(() => this.pump(), 60);
      this.pump();
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  },

  stop() {
    if (!this.playing && !this.bus) return;
    this.playing = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const bus = this.bus;
    const nodes = this.echoNodes;
    this.bus = null;
    this.echoIn = null;
    this.echoNodes = [];
    if (bus && Sound.ctx) {
      try {
        const t = Sound.ctx.currentTime;
        bus.gain.cancelScheduledValues(t);
        bus.gain.setValueAtTime(bus.gain.value, t);
        bus.gain.linearRampToValueAtTime(0.0001, t + 0.5);
      } catch {}
      setTimeout(() => {
        try { bus.disconnect(); } catch {}
        for (const n of nodes) { try { n.disconnect(); } catch {} }
      }, 700);
    }
  },
};

/* ---------------- the track: the house orchestra (recorded score) ----------
   The lobby score: "Noir Jazz Detective Midnight Mystery" by alex-morgan
   (Pixabay Content License), played through
   WebAudio. The engine crossfades the tail into the head so the loop is
   seamless — the track never empties out and never clicks. If the file
   cannot be loaded, it falls back to the code score so the house is never
   silent. The owner can A/B this against the procedural score.            */
const TRACK_SRC = 'music/lobby-noir.mp3?v=93';
const Track = {
  buffer: null,
  bus: null,
  playing: false,
  sources: [],
  timer: null,
  loadPromise: null,
  nextStart: 0,
  XFADE: 2.5,
  PEAK: 0.85,

  ensureBus() {
    if (this.bus) return true;
    if (!Sound.ensure()) return false;
    try {
      this.bus = Sound.ctx.createGain();
      this.bus.gain.value = this.PEAK;
      this.bus.connect(Sound.master);
      return true;
    } catch {
      return false;
    }
  },

  load() {
    if (this.buffer) return Promise.resolve(this.buffer);
    if (this.loadPromise) return this.loadPromise;
    if (!Sound.ensure()) return Promise.resolve(null);
    this.loadPromise = fetch(TRACK_SRC)
      .then((r) => {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.arrayBuffer();
      })
      .then((arr) => Sound.ctx.decodeAudioData(arr))
      .then((buf) => {
        this.buffer = buf;
        return buf;
      })
      .catch(() => {
        this.loadPromise = null;
        this.buffer = null;
        return null;
      });
    return this.loadPromise;
  },

  /* one looping voice of the track: a source plus its crossfade envelope.
     Linear ramps keep the in+out gains summing to ~1, so the crossfade has
     no loudness dip in the middle. */
  spawn(t0, fadeIn) {
    const ctx = Sound.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    if (fadeIn > 0.05) g.gain.linearRampToValueAtTime(1, t0 + fadeIn);
    else g.gain.setValueAtTime(1, t0);
    src.connect(g);
    g.connect(this.bus);
    src.start(t0);
    const rec = { src, gain: g, t0 };
    this.sources.push(rec);
    return rec;
  },

  /* keep one voice always scheduled: as the current one nears its end, fade
     it out while the next fades in, so the loop point is a smooth crossfade
     rather than a click or a hole */
  tick() {
    if (!this.playing || !this.buffer) return;
    const ctx = Sound.ctx;
    const dur = this.buffer.duration;
    const period = dur - this.XFADE;
    const horizon = ctx.currentTime + this.XFADE + 2.0;
    if (this.sources.length === 0) {
      this.nextStart = ctx.currentTime + 0.08;
      this.spawn(this.nextStart, 1.4);
    }
    let last = this.sources[this.sources.length - 1];
    while (last.t0 + period < horizon) {
      const nt = last.t0 + period;
      try {
        last.gain.gain.cancelScheduledValues(nt);
        last.gain.gain.setValueAtTime(1, nt);
        last.gain.gain.linearRampToValueAtTime(0.0001, nt + this.XFADE);
        last.src.stop(nt + this.XFADE + 0.15);
      } catch {}
      last = this.spawn(nt, this.XFADE);
    }
    this.sources = this.sources.filter((r) => r.t0 + dur > ctx.currentTime - 1);
  },

  start() {
    this.playing = true;
    if (!this.ensureBus()) {
      this.playing = false;
      return false;
    }
    try {
      if (Sound.ctx.state === 'suspended') Sound.ctx.resume();
    } catch {}
    if (this.timer) return true;
    if (this.buffer) {
      this.tick();
      this.timer = setInterval(() => this.tick(), 350);
      return true;
    }
    this.load().then((buf) => {
      if (!this.playing) return;
      if (!buf) {
        // the recorded score could not be loaded — fall back to the code score
        this.playing = false;
        if (Game.musicMode === 'track' && Sound.on) Music.start();
        return;
      }
      this.tick();
      this.timer = setInterval(() => this.tick(), 350);
    });
    return true;
  },

  stop() {
    this.playing = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const ctx = Sound.ctx;
    const now = ctx ? ctx.currentTime : 0;
    for (const r of this.sources) {
      try {
        r.gain.gain.cancelScheduledValues(now);
        r.gain.gain.setValueAtTime(Math.max(r.gain.gain.value, 0.0001), now);
        r.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
        r.src.stop(now + 0.7);
      } catch {}
    }
    this.sources = [];
  },
};

/* ---------------- the music switch: code score vs recorded track ----------
   'code' is the procedural WebAudio loop; 'track' is the recorded
   instrumental. Both run forever; the choice is remembered between visits. */
function startMusic() {
  if (Game.mode === 'phone') return; // phones never play music
  if (Game.musicMode === 'track') {
    if (!Track.start()) Music.start();
    return;
  }
  Music.start();
}

function stopMusic() {
  Track.stop();
  Music.stop();
}

/* Smooth A/B: bring the incoming score up while the outgoing one is still
   down-fading, so the switch morphs instead of hole-and-restart. Each engine
   keeps its own place — the code score resumes where the loop left off — so
   neither version lurches back to the top when you flip. */
function switchMusic(toMode) {
  if (toMode === Game.musicMode) return;
  Game.musicMode = toMode;
  try { localStorage.setItem('gh-music', toMode); } catch {}
  updateMusicButtons();
  if (!Sound.on) return;
  if (toMode === 'code') {
    Music.start(); // up: the code score fades its notes in
    Track.stop();  // down: the recording ramps out underneath
  } else {
    Track.start(); // up: the recording swells in
    Music.stop();  // down: the code score ramps out underneath
  }
}

function toggleMusicMode() {
  switchMusic(Game.musicMode === 'track' ? 'code' : 'track');
}

function updateMusicButtons() {
  const label = 'MUSIC: ' + (Game.musicMode === 'track' ? 'TRACK' : 'CODE');
  for (const sel of ['#btn-music', '#btn-music-game']) {
    const el = $(sel);
    if (el) el.textContent = label;
  }
}

/* ---------------- networking ----------------
   Transport: MQTT 3.1.1 (QoS 0) over WebSocket on public brokers —
   no account, no API key, and no CORS (WebSocket is exempt).
   Why not ntfy.sh: it 403-blocks every publish that carries a
   browser Origin header, by design (docs.ntfy.sh/publish).
   Everyone's client walks the same broker list, so host and guests
   always land on the same one. State messages are timestamped and
   retained, so late joiners get the roster instantly and dead rooms
   can be told apart from live ones.
   Packet codec verified end-to-end against both brokers.          */

const MQTT_BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];
const ROOM_PREFIX = 'grayhaven-case-';
const STALE_MS = 15000; // retained state older than this = a dead room

const mqttBytes = (s) => new TextEncoder().encode(s);
const mqttText = (b) => new TextDecoder().decode(Uint8Array.from(b));

function mqttLen(n) {
  const out = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
}

function mqttStr(s) {
  const b = mqttBytes(s);
  return [(b.length >> 8) & 0xff, b.length & 0xff, ...b];
}

function mqttConnectPacket(clientId) {
  const vh = [0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, 0x02, 0x00, 0x3c];
  const pl = mqttStr(clientId);
  return [0x10, ...mqttLen(vh.length + pl.length), ...vh, ...pl];
}

let mqttPacketSeq = 0;
const nextPacketId = () => (mqttPacketSeq = (mqttPacketSeq % 65534) + 1); // 1..65534

function mqttSubPacket(topic) {
  const id = nextPacketId();
  const body = [(id >> 8) & 0xff, id & 0xff, ...mqttStr(topic), 0x00];
  return [0x82, ...mqttLen(body.length), ...body];
}

function mqttUnsubPacket(topic) {
  const id = nextPacketId();
  const body = [(id >> 8) & 0xff, id & 0xff, ...mqttStr(topic)];
  return [0xa2, ...mqttLen(body.length), ...body];
}

function mqttPubPacket(topic, payload, retain) {
  const body = [...mqttStr(topic), ...mqttBytes(payload)];
  return [0x30 | (retain ? 1 : 0), ...mqttLen(body.length), ...body];
}

// Incremental parser: push Uint8Array chunks in, events out.
function makeMqttParser(onEvent) {
  let buf = [];
  return {
    push(chunk) {
      buf.push(...chunk);
      let i = 0;
      while (i < buf.length) {
        const b0 = buf[i];
        let mult = 1, len = 0, j = i + 1, extra;
        for (;;) {
          if (j >= buf.length) return; // incomplete; wait for more
          extra = buf[j];
          len += (extra & 0x7f) * mult;
          mult *= 128;
          j++;
          if ((extra & 0x80) === 0) break;
          if (j - i > 4) { buf = []; return; } // malformed; drop
        }
        const total = j + len;
        if (buf.length < total) return; // incomplete; wait for more
        const body = buf.slice(j, total);
        i = total;
        const type = b0 >> 4;
        if (type === 2) onEvent({ type: 'connack', code: body[1] });
        else if (type === 3) {
          const tl = (body[0] << 8) | body[1];
          onEvent({
            type: 'publish',
            topic: mqttText(body.slice(2, 2 + tl)),
            payload: mqttText(body.slice(2 + tl)),
          });
        }
        else if (type === 12) onEvent({ type: 'pingresp' });
        // SUBACK needs no action
      }
      buf = buf.slice(i);
    },
  };
}

const Net = {
  ws: null,
  // Persisted per tab: a refresh re-joins under the existing seat (host
  // updates by id) instead of creating a duplicate or losing first-joiner
  // control. A new tab gets a new id, as it should.
  myId: (() => {
    try {
      let v = sessionStorage.getItem('gh-myid');
      if (!v) { v = uid(); sessionStorage.setItem('gh-myid', v); }
      return v;
    } catch { return uid(); }
  })(),
  topic: null, // primary topic we publish to (the room)
  topics: new Set(), // every topic we're subscribed to (room + private deals)
  handler: null, // (msg) => void for incoming messages
  ready: false,
  queue: [],
  pingTimer: null,
  reconnectTimer: null,
  connectPromise: null,
  closedByUser: false,
  primaryUrl: null,
  auxWs: null, // second socket on the other broker — the bridge
  auxReady: false,
  auxOpening: false,
  pingPending: false,
  seen: new Map(), // dedupe keys for bridged messages
  auxTimer: null, // pending bridge retry after an aux drop

  send(bytes) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(new Uint8Array(bytes));
      return true;
    }
    return false;
  },

  sendTo(ws, bytes) {
    if (ws && ws.readyState === 1) {
      ws.send(new Uint8Array(bytes));
      return true;
    }
    return false;
  },

  /* The bridge: every message that lands on one socket is re-published on
     the other, so two clients that landed on different brokers still hear
     each other. Copies of the same message are deduped for a few seconds. */
  relay(topic, payload, from) {
    // Dedupe on sender too: two players may legitimately send identical text.
    let fromId = '';
    try { fromId = JSON.parse(payload).from || ''; } catch {}
    const key = topic + '|' + fromId + '|' + payload;
    const now = Date.now();
    for (const [k, t] of this.seen) if (now - t > 4000) this.seen.delete(k);
    if (this.seen.has(key)) return;
    this.seen.set(key, now);
    if (this.seen.size > 400) this.seen.delete(this.seen.keys().next().value);
    const other = from === 'primary' ? this.auxWs : this.ws;
    const otherReady = from === 'primary' ? this.auxReady : this.ready;
    if (!otherReady || !other) return;
    let m = null;
    try { m = JSON.parse(payload); } catch {}
    if (m) this.sendTo(other, mqttPubPacket(topic, payload, m.t === 'state'));
  },

  auxClose() {
    this.auxReady = false;
    if (this.auxWs) {
      const ws = this.auxWs;
      this.auxWs = null;
      try { ws.close(); } catch {}
    }
  },

  openAux() {
    if (this.auxReady || this.auxOpening || this.closedByUser) return;
    const url = MQTT_BROKERS.find((u) => u !== this.primaryUrl);
    if (!url) return;
    this.auxOpening = true;
    let ws;
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch {
      this.auxOpening = false;
      return;
    }
    ws.binaryType = 'arraybuffer';
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      this.auxOpening = false;
      try { ws.close(); } catch {}
    };
    const timer = setTimeout(fail, 3000);
    ws.onopen = () => {
      try {
        ws.send(new Uint8Array(mqttConnectPacket('gh-' + this.myId + '-x')));
      } catch {
        fail();
      }
    };
    const parser = makeMqttParser((ev) => {
      if (ev.type === 'connack') {
        if (ev.code !== 0) return fail();
        settled = true;
        clearTimeout(timer);
        this.auxOpening = false;
        this.auxWs = ws;
        this.auxReady = true;
        for (const t of this.topics) this.sendTo(ws, mqttSubPacket(t));
      } else if (ev.type === 'publish') {
        this.relay(ev.topic, ev.payload, 'aux');
      } else if (ev.type === 'pingresp') {
        // alive
      }
    });
    ws.onmessage = (e) => {
      try { parser.push(new Uint8Array(e.data)); } catch {}
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      this.auxReady = false;
      if (this.auxWs === ws) this.auxWs = null;
      // The bridge must not die silently for the rest of the game.
      if (!this.closedByUser && this.ready) {
        clearTimeout(this.auxTimer);
        this.auxTimer = setTimeout(() => this.openAux(), 3000);
      }
    };
  },

  // Send on both sockets when the bridge is up: outbound messages must not
  // depend on the broker echoing them back for the relay to forward them
  // (notably private deal topics, which the host never subscribes to).
  sendBoth(topic, payload, retain) {
    const pkt = mqttPubPacket(topic, payload, retain);
    this.send(pkt);
    if (this.auxReady) this.sendTo(this.auxWs, pkt);
  },

  publish(obj) {
    obj.from = this.myId;
    const retain = obj.t === 'state';
    const payload = JSON.stringify(obj);
    if (this.ready && this.topic) {
      this.sendBoth(this.topic, payload, retain);
      return Promise.resolve();
    }
    // not connected yet: queue it (latest state wins, rest capped)
    if (retain) this.queue = this.queue.filter((q) => !q.retain);
    this.queue.push({ topic: this.topic, payload, retain });
    if (this.queue.length > 40) this.queue.splice(0, this.queue.length - 40);
    this.connect().catch(() => {});
    return Promise.resolve();
  },

  // publish to an explicit topic (private role deals never touch the room)
  publishTo(topic, obj) {
    obj.from = this.myId;
    const payload = JSON.stringify(obj);
    if (this.ready) {
      this.sendBoth(topic, payload, false);
      return Promise.resolve();
    }
    this.queue.push({ topic, payload, retain: false });
    if (this.queue.length > 40) this.queue.splice(0, this.queue.length - 40);
    this.connect().catch(() => {});
    return Promise.resolve();
  },

  subscribe(topic, onMsg) {
    this.topics.add(topic);
    if (!this.topic) this.topic = topic; // first topic is the room we publish to
    this.handler = onMsg;
    if (this.ready) this.send(mqttSubPacket(topic));
    if (this.auxReady) this.sendTo(this.auxWs, mqttSubPacket(topic));
    if (!this.ready) this.connect().catch(() => {});
  },

  unsubscribe(topic) {
    this.topics.delete(topic);
    if (this.ready) this.send(mqttUnsubPacket(topic));
    if (this.auxReady) this.sendTo(this.auxWs, mqttUnsubPacket(topic));
  },

  connect() {
    if (this.ready) return Promise.resolve();
    if (this.connectPromise) return this.connectPromise;
    this.closedByUser = false;

    const run = async () => {
      let lastErr = null;
      for (const url of MQTT_BROKERS) {
        for (const proto of ['mqtt', null]) {
          if (this.closedByUser) throw new Error('closed');
          try {
            await this.openOnce(url, proto);
            this.primaryUrl = url;
            this.openAux(); // bridge: mirror messages on the other broker
            return;
          } catch (e) {
            lastErr = e;
            if (e.hard) break; // broker unreachable: skip to the next one
          }
        }
      }
      throw lastErr || new Error('no broker reachable');
    };

    this.connectPromise = run().then(
      () => { this.connectPromise = null; },
      (e) => {
        this.connectPromise = null;
        // A failed walk must not be the last attempt: guests publish rarely,
        // so without this a transient broker outage would strand them forever.
        if (!this.closedByUser) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = setTimeout(() => {
            this.connect().catch(() => {});
          }, 3000);
        }
        throw e;
      }
    );
    return this.connectPromise;
  },

  openOnce(url, proto) {
    return new Promise((resolve, reject) => {
      let ws;
      try {
        ws = proto ? new WebSocket(url, proto) : new WebSocket(url);
      } catch (e) {
        reject(e);
        return;
      }
      ws.binaryType = 'arraybuffer';
      let settled = false;

      const finish = (ok, err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) {
          try { ws.close(); } catch {}
          reject(err || new Error('failed'));
          return;
        }
        if (this.closedByUser) {
          try { ws.close(); } catch {}
          reject(new Error('closed'));
          return;
        }
        this.ws = ws;
        this.ready = true;
        this.startKeepalive();
        for (const t of this.topics) this.send(mqttSubPacket(t));
        const q = this.queue;
        this.queue = [];
        for (const item of q) {
          if (item.topic) this.send(mqttPubPacket(item.topic, item.payload, item.retain));
        }
        resolve();
      };

      const timer = setTimeout(() => {
        const e = new Error('timeout');
        e.hard = true;
        finish(false, e);
      }, 3000);

      const parser = makeMqttParser((ev) => {
        if (ev.type === 'connack') {
          if (ev.code !== 0) finish(false, new Error('broker refused: ' + ev.code));
          else finish(true);
        } else if (ev.type === 'publish') {
          this.pingPending = false; // any traffic proves the socket is alive
          this.relay(ev.topic, ev.payload, 'primary');
          if (!this.handler) return;
          let m;
          try { m = JSON.parse(ev.payload); } catch { return; }
          if (m && m.from !== this.myId) this.handler(m);
        } else if (ev.type === 'pingresp') {
          this.pingPending = false;
        }
      });

      ws.onopen = () => {
        try {
          ws.send(new Uint8Array(mqttConnectPacket('gh-' + this.myId)));
        } catch {
          finish(false, new Error('send failed'));
        }
      };
      ws.onmessage = (e) => {
        try { parser.push(new Uint8Array(e.data)); } catch {}
      };
      ws.onerror = () => {
        if (!settled) finish(false, new Error('ws error'));
      };
      ws.onclose = () => {
        if (!settled) {
          finish(false, new Error('closed early'));
        } else if (this.ws === ws) {
          // dropped after a successful connection: reconnect
          this.ready = false;
          this.ws = null;
          this.stopKeepalive();
          this.auxClose();
          if (!this.closedByUser) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = setTimeout(() => {
              this.connect().catch(() => {});
            }, 1500);
          }
        }
      };
    });
  },

  startKeepalive() {
    this.stopKeepalive();
    this.pingPending = false;
    this.pingTimer = setInterval(() => {
      if (this.pingPending) {
        // Zombie socket: the connection is open but silent — no traffic at
        // all since the last PINGREQ. Drop it and walk the brokers again;
        // a zombie broker fails fast now and we land on a healthy one.
        this.ready = false;
        const ws = this.ws;
        this.ws = null;
        try { ws.close(); } catch {}
        this.stopKeepalive();
        this.auxClose();
        if (!this.closedByUser) this.connect().catch(() => {});
        return;
      }
      this.pingPending = true;
      this.send([0xc0, 0x00]);
    }, 15000);
  },

  stopKeepalive() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  },

  close() {
    this.closedByUser = true;
    this.stopKeepalive();
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    clearTimeout(this.auxTimer);
    this.auxTimer = null;
    this.ready = false;
    this.auxClose();
    this.queue = [];
    this.topics.clear();
    this.topic = null;
    this.handler = null;
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try { ws.close(1000, 'bye'); } catch {}
    }
  },
};

/* ---------------- game state ---------------- */
const Game = {
  mode: 'tv', // 'tv' = big screen / host, 'phone' = detective controller
  urlCode: '', // room code from the URL (?join= / ?room=)
  isHost: false,
  code: null,
  state: null, // { phase, host, players:[{id,name,avatar,isBot}], case:{...} }
  lastStateTs: 0,
  heartbeat: null,
  watchdog: null,
  joinTimeout: null,
  joinCount: null, // join countdown interval
  joinHint: null, // 5s 'check the code' hint while knocking
  joining: false, // a join was published and not yet confirmed seated
  lastJoinRetry: 0, // throttle for re-publishing a dropped join
  gatePending: false, // host: phase is intro but gate zoom has not landed
  joinOrder: [], // host-only: first-seen join order (tombstoned on leave)
  name: '',
  avatar: 'build:fedora:trench:trousers',
  builder: { hat: 'fedora', coat: 'trench', legs: 'trousers' },
  musicMode: 'track', // 'code' = procedural score, 'track' = recorded instrumental
  hostLost: false,

  // --- case (chapter one) ---
  myRole: null, // private 'deal' for this client: { role, trait, alibi, secret }
  accuseTarget: null, // phone: suspect picked in the accusation grid
  rumorSel: null, // phone: rumor target being picked ('' = picker open)
  questionSel: null, // phone: third-degree target being picked ('' = picker open)
  boardSel: null, // phone: the board — exhibit being pinned ('' = clue picker open)
  viewRoom: null, // phone: manor room the detective is looking inside
  findings: {}, // phone: roomId -> private search finding
  plantSel: null, // phone: murderer picking a plant victim in a room
  myHand: [], // phone: private Clue cards dealt by the host
  seen: {}, // phone: cards shown to me in refutations (not in the envelope)
  refutePrompt: null, // phone: a suggestion I may have to refute
  suggestSel: null, // phone: suggestion picker { person, weapon }
  accuseSel: null, // phone: accusation picker { person, weapon, room }
  localHands: null, // host-only: playerId -> [cardIds]
  localEnvelope: null, // host-only: { person, weapon, room } until the verdict
  localSeen: null, // host-only: playerId -> Set of cards shown to them
  clueTimer: null, // host: bot turn scheduling
  refuteTimer: null, // host: refutation deadline
  voted: false, // phone: this client has locked in its accusation
  rumorUsed: false, // this client (the murderer) has planted its rumor
  lastPhase: null, // phone: last seen phase (for resetting pick state)
  localMurdererId: null, // host-only: who killed Victor
  localSusp: null, // host-only: the bots' suspicion model
  localAccusations: null, // host-only: votes cast so far
  localObjectives: null, // host-only: each seat's private objective (v0.6.0)
  localClues: null, // host-only: full clue deck incl. genuine/pointsTo
  localDeals: null, // host-only: per-seat private deal payloads (re-dealable)
  rumorPlanted: false, // host-only: rumor already planted this case
  pinnedHost: null, // guest-only: host id pinned from the first state seen
  lastStateMsgTs: 0, // guest-only: last accepted state ts (monotonic guard)
  remoteVotedIds: null, // guest-only: ids that have voted (targets stay secret)
  lastRedealAt: 0, // guest-only: throttle for deal re-requests
  botTimer: null,
  clock: null, // the 1s wall-clock tick (host: enforces, all: paints)

  // --- story mode: the cast intro ---
  introStep: 0, // which beat of the introduction is on screen
  introTimer: null,
  typeTimer: null, // the stage typewriter, while a line is being typed
};

const TIPS = [
  '\u201CThree suspects. One body. The rain won\u2019t stop.\u201D',
  '\u201CEveryone lies. Some of them in pixel.\u201D',
  '\u201CSix people were in that house. None of them are telling the truth.\u201D',
  '\u201CThe ledger is missing. So is half the story.\u201D',
  '\u201CA murder solves itself. The trick is proving who.\u201D',
];

/* ---------------- which screen are we? ---------------- */
function detectMode() {
  try {
    const p = new URLSearchParams(location.search);
    if (p.get('phone') === '1') return 'phone';
    if (p.get('tv') === '1') return 'tv';
    const coarse =
      window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const small =
      Math.min(window.innerWidth, window.innerHeight) <= 560 ||
      window.innerWidth <= 700;
    return coarse && small ? 'phone' : 'tv';
  } catch {
    return 'tv';
  }
}

/* ---------------- screens ---------------- */
function showScreen(name) {
  $('#screen-menu').classList.toggle('hidden', name !== 'menu');
  $('#screen-lobby').classList.toggle('hidden', name !== 'lobby');
  $('#screen-briefing').classList.toggle('hidden', name !== 'briefing');
  $('#screen-phone').classList.toggle('hidden', name !== 'phone');
  $('#screen-game').classList.toggle('hidden', name !== 'game');
}

function showPhoneView(which) {
  document.body.classList.toggle('phone-paper',
    Game.mode === 'phone' && which === 'join');
  document.body.classList.toggle('phone-join',
    Game.mode === 'phone' && (which === 'join' || which === 'seat'));
  $('#phone-join').classList.toggle('hidden', which !== 'join');
  $('#phone-seat').classList.toggle('hidden', which !== 'seat');
  $('#phone-game').classList.toggle('hidden', which !== 'game');
}

function setConn(mode, text) {
  for (const id of ['conn', 'conn2']) {
    const el = $('#' + id);
    if (!el) continue;
    el.classList.toggle('live', mode === 'live');
    el.classList.toggle('err', mode === 'err');
  }
  const t = $('#conn-text');
  if (t) t.textContent = text;
  const c2 = $('#conn2-text');
  if (c2) c2.textContent = text;
}

function showJoinError(msg) {
  if (Game.mode === 'phone') {
    // make sure the code field is visible so the code can be fixed
    $('#code-field').classList.remove('hidden');
    const el = $('#phone-error');
    el.textContent = msg;
    el.classList.remove('hidden');
  } else {
    $('#quick-join').classList.remove('hidden');
    const el = $('#join-error');
    el.textContent = msg;
    el.classList.remove('hidden');
  }
}

function hideJoinError() {
  for (const id of ['join-error', 'phone-error']) {
    const el = $('#' + id);
    if (el) el.classList.add('hidden');
  }
}

/* ---------------- character builder (menu + phone) ----------------
   Swap hat, coat and legs; the preview rebuilds live and the build
   id becomes Game.avatar, which is what travels in the join. */
function syncBuilderAvatar() {
  Game.avatar = buildId(Game.builder);
  savePrefs();
}
function renderBuilder() {
  // TV quick-join only: chip rows for hat / coat / legs, live preview.
  const row = $('#avatar-row');
  if (!row) return;
  row.textContent = '';
  const box = document.createElement('div');
  box.className = 'builder';
  const prev = document.createElement('div');
  prev.className = 'builder-preview';
  prev.appendChild(makeAvatarCanvas(avatarById(Game.avatar, Game.color).rows, 5));
  box.appendChild(prev);
  const parts = document.createElement('div');
  parts.className = 'builder-parts';
  for (const [key, label, opts] of CHAR_PARTS) {
    const r = document.createElement('div');
    r.className = 'builder-row';
    const cap = document.createElement('span');
    cap.className = 'builder-cap';
    cap.textContent = label;
    r.appendChild(cap);
    for (const opt of Object.keys(opts)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'builder-opt' + (Game.builder[key] === opt ? ' selected' : '');
      b.textContent = opt.toUpperCase();
      b.addEventListener('click', () => {
        Sound.click(520);
        Game.builder[key] = opt;
        syncBuilderAvatar();
        renderBuilder();
      });
      r.appendChild(b);
    }
    parts.appendChild(r);
  }
  box.appendChild(parts);
  const rnd = document.createElement('button');
  rnd.type = 'button';
  rnd.className = 'pixel-btn builder-random';
  rnd.textContent = 'RANDOMIZE';
  rnd.addEventListener('click', () => {
    Sound.click(640);
    Game.builder = parseBuild(randomBuildId()) || { ...DEFAULT_BUILD };
    syncBuilderAvatar();
    renderBuilder();
  });
  box.appendChild(rnd);
  row.appendChild(box);
  row.classList.add('builder-slot');
}

/* Phone join, step 2: a random detective up front, changed with big
   tap arrows flanking each part. The preview rebuilds on every tap. */
function phoneSfx() {
  // first tap unlocks audio — phones are effects-only, no music
  if (!Sound.on) Sound.setOn(true);
}
function cyclePhonePart(key, dir) {
  const opts = CHAR_PARTS.find((c) => c[0] === key)[2];
  const keys = Object.keys(opts);
  const i = keys.indexOf(Game.builder[key]);
  Game.builder[key] = keys[(i + dir + keys.length) % keys.length];
  syncBuilderAvatar();
  renderPhoneBuilder();
}
function renderPhoneBuilder() {
  const row = $('#phone-avatar-row');
  if (!row) return;
  row.textContent = '';
  const box = document.createElement('div');
  box.className = 'builder-phone';
  const prevWrap = document.createElement('div');
  prevWrap.className = 'builder-phone-preview';
  prevWrap.appendChild(makeAvatarCanvas(avatarById(Game.avatar, Game.color).rows, 8));
  const cap = document.createElement('div');
  cap.className = 'builder-phone-cap';
  cap.textContent = 'YOUR DETECTIVE';
  prevWrap.appendChild(cap);
  box.appendChild(prevWrap);
  for (const [key, label] of CHAR_PARTS) {
    const r = document.createElement('div');
    r.className = 'arrow-row';
    const mkArrow = (dir) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'arrow-btn';
      b.textContent = dir < 0 ? '\u25C0' : '\u25B6';
      b.setAttribute('aria-label', label + (dir < 0 ? ' previous' : ' next'));
      b.addEventListener('click', () => { phoneSfx(); Sound.click(520); cyclePhonePart(key, dir); });
      return b;
    };
    const val = document.createElement('div');
    val.className = 'arrow-value';
    const lab = document.createElement('span');
    lab.className = 'arrow-cap';
    lab.textContent = label;
    const cur = document.createElement('span');
    cur.className = 'arrow-current';
    cur.textContent = String(Game.builder[key]).toUpperCase();
    val.appendChild(lab);
    val.appendChild(cur);
    r.appendChild(mkArrow(-1));
    r.appendChild(val);
    r.appendChild(mkArrow(1));
    box.appendChild(r);
  }
  const rnd = document.createElement('button');
  rnd.type = 'button';
  rnd.className = 'pixel-btn builder-random';
  rnd.textContent = 'RANDOM';
  rnd.addEventListener('click', () => {
    phoneSfx(); Sound.click(640);
    Game.builder = parseBuild(randomBuildId()) || { ...DEFAULT_BUILD };
    syncBuilderAvatar();
    renderPhoneBuilder();
  });
  box.appendChild(rnd);
  row.appendChild(box);
}

/* Phone join steps: 1) name (and code, if it was not scanned),
   2) the random detective. Enter on the name advances. */
function setPhoneJoinStep(step) {
  $('#phone-step-name').classList.toggle('hidden', step !== 'name');
  $('#phone-step-character').classList.toggle('hidden', step !== 'character');
  if (step === 'character') {
    Game.builder = parseBuild(randomBuildId()) || { ...DEFAULT_BUILD };
    syncBuilderAvatar();
    renderPhoneBuilder();
  } else {
    $('#inp-phone-name').focus();
  }
}
function advancePhoneJoin() {
  phoneSfx();
  hideJoinError();
  if (!Game.urlCode && !cleanCode($('#inp-phone-code').value)) {
    showJoinError('ENTER THE ROOM CODE FIRST');
    $('#inp-phone-code').focus();
    return;
  }
  if (!cleanName($('#inp-phone-name').value)) {
    showJoinError('TYPE YOUR NAME FIRST');
    $('#inp-phone-name').focus();
    return;
  }
  getName();
  Sound.click(760);
  setPhoneJoinStep('character');
}

/* ---------------- QR code (host lobby) ---------------- */
let qrRenderedFor = null;

function joinLink() {
  return location.origin + location.pathname + '?join=' + (Game.code || '');
}

function renderQR() {
  const url = joinLink();
  if (qrRenderedFor === url) return; // cached redraw
  const cv = $('#qr-canvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height); // no white tile — the QR prints on the folder itself
  if (typeof qrcode !== 'function') {
    const ql = $('#qr-label'); if (ql) ql.textContent = 'QR UNAVAILABLE \u2014 USE THE CODE';
    return;
  }
  try {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    const quiet = 4; // quiet zone, in modules
    const total = n + quiet * 2;
    const scale = Math.max(2, Math.floor(Math.min(cv.width, cv.height) / total));
    const off = Math.floor((Math.min(cv.width, cv.height) - total * scale) / 2);
    ctx.fillStyle = '#0b0b0d';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(off + (quiet + c) * scale, off + (quiet + r) * scale, scale, scale);
        }
      }
    }
    qrRenderedFor = url;
  } catch {
    const ql2 = $('#qr-label'); if (ql2) ql2.textContent = 'QR FAILED \u2014 USE THE CODE';
  }
}

/* ---------------- lobby rendering (TV screen) ---------------- */
function renderLobby() {
  const s = Game.state;
  if (!s) return;

  $('#room-code').textContent = Game.code || '----';
  $('#player-count').textContent = `${s.players.length} / ${SUSPECT_MAX}`;

  // the QR is for the host's screen only
  const qrBox = $('#qr-box');
  if (Game.isHost) {
    qrBox.classList.remove('hidden');
    renderQR();
  } else {
    qrBox.classList.add('hidden');
  }

  // Jackbox rail: exactly SUSPECT_MAX seat bars, filled or waiting.
  const grid = $('#players');
  grid.textContent = '';
  const seat = (i) => {
    const row = document.createElement('div');
    row.className = 'slot seat-' + i;
    const dot = document.createElement('div');
    dot.className = 'dot';
    row.appendChild(dot);
    return [row, dot];
  };
  s.players.forEach((p, i) => {
    const [row, dot] = seat(i);
    row.classList.add('filled');
    dot.appendChild(makeAvatarCanvas(avatarById(p.avatar, p.color).rows, 2));
    const nm = document.createElement('div');
    nm.className = 'slot-name';
    nm.textContent = p.name;
    row.appendChild(nm);
    if (Game.isHost) {
      const rm = document.createElement('button');
      rm.className = 'foot-btn rm';
      rm.type = 'button';
      rm.textContent = '\u2715';
      rm.title = 'Remove ' + p.name + ' from the lobby';
      rm.addEventListener('click', () => removePlayer(p.id));
      row.appendChild(rm);
    }
    grid.appendChild(row);
  });
  for (let i = s.players.length; i < SUSPECT_MAX; i++) {
    const [row] = seat(i);
    row.classList.add('empty');
    const join = document.createElement('div');
    join.className = 'join';
    join.textContent = 'JOIN TO PLAY!';
    row.appendChild(join);
    grid.appendChild(row);
  }

  // No buttons on the big screen: the first detective to join drives
  // the case from their phone (see the rc-* handlers in onHostMessage).
  let status;
  if (Game.hostLost) {
    status = 'HOST LOST \u2014 THEIR TAB MAY HAVE CLOSED.';
  } else if (s.players.length === 0) {
    status = 'WAITING FOR DETECTIVES\u2026 SCAN THE QR OR TYPE THE CODE.';
  } else {
    status = `${s.players.length} AT THE TABLE. THE FIRST DETECTIVE CONTROLS THE BIG SCREEN.`;
  }
  const ls = $('#lobby-status'); if (ls) ls.textContent = status;
  const ft = $('#folder-tab');
  if (ft) ft.textContent = 'CASE FILE \u2014 ' + (Game.code || '----');
}

/* ---------------- seat rendering (phone screen) ---------------- */
/* The first detective to join controls the big screen from their
   phone, so the TV never needs touching. First human seat in join
   order; if they leave, control passes to the next detective. */
function isFirstJoiner(s) {
  if (!s || !Array.isArray(s.players)) return false;
  const first = s.players.find((p) => !p.isBot);
  return !!first && first.id === Net.myId;
}
function sendRemoteControl(action) {
  if (!Game.state) return;
  Net.publish({ t: 'rc-' + action, id: Net.myId });
  Sound.click(620);
}

function renderSeat() {
  const s = Game.state;
  if (!s) return;
  $('#seat-code').textContent = Game.code || '----';

  const me = s.players.find((p) => p.id === Net.myId);
  const av = $('#seat-avatar');
  av.textContent = '';
  av.appendChild(makeAvatarCanvas(avatarById(me ? me.avatar : Game.avatar, me ? me.color : Game.color).rows, 4));
  $('#seat-name').textContent = me ? me.name : '\u2014';

  let status;
  if (Game.hostLost) {
    status = 'HOST LOST \u2014 THEIR TAB MAY HAVE CLOSED.';
  } else if (s.phase === 'briefing') {
    status = 'THE CASE IS OPEN \u2014 EYES ON THE BIG SCREEN.';
  } else {
    status = 'SEATED. WAITING FOR THE HOST\u2026';
  }
  $('#seat-status').textContent = status;
  const ctl = $('#seat-controls');
  if (ctl) {
    const key = [s.phase, s.players.length, isFirstJoiner(s) ? 1 : 0].join(':');
    if (ctl.dataset.key !== key) {
      ctl.dataset.key = key;
      ctl.textContent = '';
      ctl.classList.toggle('hidden', !(isFirstJoiner(s) && s.phase === 'lobby'));
      if (isFirstJoiner(s) && s.phase === 'lobby') {
        ctl.appendChild(mkEl('div', 'rc-head', 'YOU JOINED FIRST \u2014 YOU CONTROL THE BIG SCREEN. NO TOUCHING THE TV.'));
        const botBtn = mkEl('button', 'pixel-btn', 'SEAT A BOT');
        botBtn.type = 'button'; botBtn.disabled = s.players.length >= SUSPECT_MAX;
        botBtn.addEventListener('click', () => sendRemoteControl('seat-bot'));
        ctl.appendChild(botBtn);
        const startBtn = mkEl('button', 'pixel-btn primary', 'BEGIN INVESTIGATION');
        startBtn.type = 'button';
        startBtn.addEventListener('click', () => sendRemoteControl('start'));
        ctl.appendChild(startBtn);
        const closeBtn = mkEl('button', 'pixel-btn danger', 'CLOSE CASE');
        closeBtn.type = 'button';
        closeBtn.addEventListener('click', () => sendRemoteControl('close'));
        ctl.appendChild(closeBtn);
      }
    }
  }
}

/* ---------------- host logic ---------------- */
// Public projection of the case: revealed clues travel with text/room only.
// The full deck (genuine + pointsTo, unrevealed clues) stays host-side in
// Game.localClues — publishing s.case wholesale would hand the murderer to
// anyone who subscribes to the room topic.
function publicCase(c) {
  if (!c) return null;
  return {
    ...c,
    // Who is being asked to refute is secret until they act.
    pending: c.pending ? {
      entryId: c.pending.entryId, by: c.pending.by,
      person: c.pending.person, weapon: c.pending.weapon, room: c.pending.room,
    } : null,
    clues: (c.clues || []).map((clue, i) =>
      i < c.cluesRevealed
        ? { text: clue.text, room: clue.room || null, prop: clue.prop || null }
        : { text: '', room: null }
    ),
  };
}

function broadcastState() {
  const s = Game.state;
  if (!s) return;
  if (Game.gatePending && Game.isHost && s.phase === 'intro') {
    // Gate zoom still running: phones must stay on the lobby until the
    // 5.3s timeout broadcasts, or intro runs on two different clocks.
    renderLobby();
    return;
  }
  Net.publish({
    t: 'state',
    ts: Date.now(),
    phase: s.phase,
    host: s.host,
    players: s.players,
    case: publicCase(s.case),
    // Who has voted, not for whom: lets phones confirm their lock-in and
    // guest TVs show progress without leaking targets.
    votedIds: Game.localAccusations ? Object.keys(Game.localAccusations) : [],
  });
  if (s.phase === 'intro' || s.phase === 'evidence' || s.phase === 'discussion' ||
      s.phase === 'accusation' || s.phase === 'verdict' || s.phase === 'play') {
    renderGame();
  } else {
    renderLobby();
  }
}

function onHostMessage(m) {
  const s = Game.state;
  if (!s) return;
  // The public broker trusts no one: an action's claimed id must be the
  // socket identity that published it, or anyone could vote/chat as anyone.
  if (!m.id || m.id !== m.from) return;

  if (m.t === 'redeal') {
    // A guest who missed its QoS 0 deal (disconnect, broker switch) asks
    // again; only a real human seat in an open case gets a fresh copy.
    const p = s.players.find((q) => q.id === m.id);
    if (p && !p.isBot) {
      if (s.phase === 'play' && Game.localHands && Game.localHands[m.id]) {
        sendSecret(m.id, { kind: 'hand', hand: Game.localHands[m.id] });
      } else if (s.phase !== 'lobby' && Game.localDeals && Game.localDeals[m.id]) {
        Net.publishTo(ROOM_PREFIX + Game.code + '-deal-' + m.id, {
          t: 'deal', to: m.id, ...Game.localDeals[m.id],
        });
      }
    }
    return;
  }

  if (m.t === 'join') {
    // the case is already open — no new houseguests mid-game
    if (s.phase !== 'lobby') {
      Net.publish({ t: 'deny', to: m.id, reason: 'THE CASE IS ALREADY OPEN, DETECTIVE.' });
      return;
    }
    const existing = s.players.find((p) => p.id === m.id);
    if (existing) {
      let nm = cleanName(m.name) || existing.name;
      const taken = new Set(s.players.filter((pl) => pl.id !== m.id).map((pl) => pl.name.toLowerCase()));
      if (taken.has(nm.toLowerCase())) {
        let i = 2;
        while (taken.has((nm + ' ' + i).toLowerCase())) i++;
        nm += ' ' + i;
      }
      existing.name = nm;
      existing.avatar = m.avatar || existing.avatar;
    } else {
      if (s.players.length >= SUSPECT_MAX) {
        Net.publish({ t: 'deny', to: m.id, reason: 'THE HOUSE IS FULL, DETECTIVE.' });
        return;
      }
      let name = cleanName(m.name) || 'Detective';
      const taken = new Set(s.players.map((p) => p.name.toLowerCase()));
      if (taken.has(name.toLowerCase())) {
        let i = 2;
        while (taken.has((name + ' ' + i).toLowerCase())) i++;
        name += ' ' + i;
      }
      // Colour is assigned here, on first join — never chosen by the
      // player: the first free colour in the pool, so everyone differs.
      const usedColors = new Set(s.players.map((pl) => pl.color));
      const color = CHAR_COLORS.findIndex((_, i) => !usedColors.has(i));
      const player = { id: m.id, name, avatar: parseBuild(m.avatar) ? m.avatar : buildId(DEFAULT_BUILD), isBot: false, color: color >= 0 ? color : 0 };
      // Keep first-seen join order across leaves: a refresh that flushed
      // its `leave` must not demote the first joiner (control = first
      // non-bot in players order). joinOrder is tombstoned on leave.
      if (!Array.isArray(Game.joinOrder)) Game.joinOrder = [];
      if (!Game.joinOrder.includes(m.id)) Game.joinOrder.push(m.id);
      const rank = Game.joinOrder.indexOf(m.id);
      const at = s.players.filter((pl) => Game.joinOrder.indexOf(pl.id) < rank).length;
      s.players.splice(at, 0, player);
    }
    broadcastState();
  } else if (m.t === 'leave') {
    s.players = s.players.filter((p) => p.id !== m.id);
    broadcastState();
  } else if (m.t.startsWith('rc-')) {
    // remote host control: only the first detective to join may drive
    const first = Array.isArray(s.players) && s.players.find((p) => !p.isBot);
    if (!first || first.id !== m.id) return;
    if (m.t === 'rc-seat-bot') addBot();
    else if (m.t === 'rc-start') startGame();
    else if (m.t === 'rc-begin') beginInvestigation();
    else if (m.t === 'rc-skip-intro') skipIntro();
    else if (m.t === 'rc-new-case') returnToLobby();
    else if (m.t === 'rc-close') leaveRoom();
  } else if (m.t === 'chat') {
    if (s.phase === 'evidence' || s.phase === 'discussion' || s.phase === 'play') {
      const sender = s.players.find((p) => p.id === m.id);
      const text = String(m.text || '').replace(/[<>]/g, '').trim().slice(0, 140);
      if (sender && text) {
        const pa = s.case && s.case.pendingAnswer;
        if (s.phase === 'discussion' && pa && pa.to === m.id) {
          // the witness stand: this line is the answer to the question
          s.case.pendingAnswer = null;
          clearTimeout(Game.witnessTimer);
          addChat(sender, text, 'answer');
          broadcastState();
        } else {
          onHumanChat(sender, text);
        }
      }
    }
  } else if (m.t === 'question') {
    handleQuestion(m);
  } else if (m.t === 'pin') {
    handlePin(m);
  } else if (m.t === 'unpin') {
    handleUnpin(m);
  } else if (m.t === 'search') {
    handleSearch(m);
  } else if (m.t === 'plant') {
    handlePlant(m);
  } else if (m.t === 'accuse') {
    if (s.phase === 'accusation' && !Game.localAccusations[m.id]) {
      const target = s.players.find((p) => p.id === m.to);
      if (target && target.id !== m.id) {
        Game.localAccusations[m.id] = m.to;
        broadcastState();
        maybeAllAccused();
      }
    }
  } else if (m.t === 'rumor') {
    handleRumor(m);
  } else if (m.t === 'roll') {
    handleRoll(m);
  } else if (m.t === 'move') {
    handleMove(m);
  } else if (m.t === 'endturn') {
    handleEndTurn(m);
  } else if (m.t === 'suggest') {
    handleSuggest(m);
  } else if (m.t === 'refute') {
    handleRefute(m);
  } else if (m.t === 'accuse-clue') {
    handleAccuseClue(m);
  }
}

/* a human (the murderer) plants a rumor: shift the bots' suspicion */
function handleRumor(m) {
  const s = Game.state;
  if (!s || s.phase !== 'discussion') return;
  if (Game.localMurdererId !== m.id) return; // only the murderer may plant
  if (Game.rumorPlanted || s.case.rumorPlanted) return; // once per case
  const target = s.players.find((p) => p.id === m.to);
  if (!target || target.id === m.id) return;
  Game.rumorPlanted = true;
  s.case.rumorPlanted = true;
  Sound.sfx('rumor');
  // the whisper lands on the whole room: it lifts the target and drags
  // suspicion off the murderer, giving the room a new name to lean on
  rumorShiftInto(Game.localSusp, s.players, Game.localMurdererId, target.id);
  const me = s.players.find((p) => p.id === m.id);
  if (me) {
    addChat(me, `I hesitate to say it\u2026 but I saw ${target.name} loitering near the study that night. Draw your own conclusions.`);
  }
  broadcastState();
}

/* ---------------- the board ----------------
   Every detective can stake three theories in the open: pin a pulled
   exhibit to a suspect, in plain sight. The pins ride the case state
   for the whole room to read - the heat builds, and so does the
   murderer's nerve. Pull a pin and the theory is withdrawn. */
const PIN_LINES = [
  'I pin {exhibit} to {target}. The evidence does not lie. Except when it does.',
  '{exhibit} belongs to {target}. I said what I said.',
  'Pin it on {target}. {exhibit} does not lie. Probably.',
  '{target}. {exhibit}. I am not the only one who can see it.',
];

function handlePin(m) {
  const s = Game.state;
  if (!s || !s.case) return;
  if (s.phase !== 'evidence' && s.phase !== 'discussion') return;
  const pins = s.case.pins || (s.case.pins = []);
  if (pins.filter((p) => p.by === m.id).length >= PINS_PER_DETECTIVE) return;
  const clueIdx = Number(m.clue);
  if (!Number.isInteger(clueIdx) || clueIdx < 0 || clueIdx >= s.case.cluesRevealed) return;
  const target = s.players.find((p) => p.id === m.to);
  if (!target || target.id === m.id) return;
  if (pins.some((p) => p.by === m.id && p.clue === clueIdx && p.to === target.id)) return;
  pins.push({ id: uid(), by: m.id, clue: clueIdx, to: target.id });
  Sound.sfx('pin');
  const me = s.players.find((p) => p.id === m.id);
  if (me) {
    addChat(me, pick(PIN_LINES)
      .replaceAll('{exhibit}', 'EXHIBIT ' + (EXHIBITS[clueIdx] || clueIdx + 1))
      .replaceAll('{target}', target.name), 'pin');
  }
  broadcastState();
}

function handleUnpin(m) {
  const s = Game.state;
  if (!s || !s.case) return;
  if (s.phase !== 'evidence' && s.phase !== 'discussion') return;
  const pins = s.case.pins || (s.case.pins = []);
  const i = pins.findIndex((p) => p.id === m.pin && p.by === m.id);
  if (i === -1) return;
  pins.splice(i, 1);
  broadcastState();
}

/* ---------------- room investigation ----------------
   A detective searches a room once per case. The finding is dealt
   privately over the find topic — the room hears about it only if the
   detective chooses to speak. The murderer may instead PLANT a false
   find in a room, framing whoever they choose. */
function handleSearch(m) {
  const s = Game.state;
  if (!s || !s.case || (s.phase !== 'evidence' && s.phase !== 'discussion')) return;
  if (!houseRoom(m.room)) return;
  const me = s.players.find((p) => p.id === m.id);
  if (!me || me.isBot) return;
  const seen = s.case.searches || (s.case.searches = {});
  const mine = seen[m.id] || (seen[m.id] = []);
  if (mine.includes(m.room)) return;
  mine.push(m.room);
  Net.publishTo(ROOM_PREFIX + Game.code + '-find-' + m.id, {
    t: 'finding', to: m.id, room: m.room,
    text: roomFinding(m.room, s.players, Game.localMurdererId, Game.localHotRooms),
  });
  broadcastState();
}

function handlePlant(m) {
  const s = Game.state;
  if (!s || !s.case || (s.phase !== 'evidence' && s.phase !== 'discussion')) return;
  if (Game.localMurdererId !== m.id) return; // only the murderer plants
  if ((s.case.plants || []).some((p) => p.by === m.id)) return; // once per case
  if (!houseRoom(m.room)) return;
  const target = s.players.find((p) => p.id === m.to);
  if (!target || target.id === m.id) return;
  (s.case.plants = s.case.plants || []).push({ id: uid(), by: m.id, room: m.room, to: target.id });
  rumorShiftInto(Game.localSusp, s.players, Game.localMurdererId, target.id);
  broadcastState();
}

/* ---------------- the third degree ----------------
   Every detective gets exactly one question per case. Put to a
   suspect, it is answered in character: the innocent answer for
   themselves; the murderer turns the question back on the room —
   seven times in ten, which is the tell. A sharp detective learns
   to listen for the habit. */
function handleQuestion(m) {
  const s = Game.state;
  if (!s || s.phase !== 'discussion' || !s.case) return;
  const asked = s.case.asked || (s.case.asked = {});
  if (asked[m.id]) return; // one question per detective, per case
  // no second question while a witness is already on the stand
  if (s.case.pendingAnswer) return;
  const asker = s.players.find((p) => p.id === m.id);
  const target = s.players.find((p) => p.id === m.to);
  if (!asker || !target || target.id === m.id) return;
  asked[m.id] = target.id;
  Sound.sfx('question');
  addChat(asker, pick(QUESTION_TPL).replaceAll('{target}', target.name), 'question');
  if (target.isBot) {
    // the answer lands after a beat — the room leans in
    setTimeout(() => {
      const st = Game.state;
      // the answer lands even if the floor slipped into the naming - it is
      // still on the record, and the room still hears it if it can
      if (!st || st.phase === 'verdict' || !st.case) return;
      const t = st.players.find((p) => p.id === target.id);
      if (!t) return;
      addChat(t, botAnswerFor(t, st.players), 'answer');
      broadcastState();
    }, rand(1400, 2800));
  } else {
    // a human turns and faces the floor: their phone becomes the stand
    s.case.pendingAnswer = { from: m.id, to: target.id };
    scheduleWitnessTimeout();
  }
  broadcastState();
}

/* a witness who never answers hangs the floor open and swallows the next line
   they type. Fifteen seconds of silence and the house speaks for them. */
function scheduleWitnessTimeout() {
  const s = Game.state;
  if (!s || !s.case) return;
  clearTimeout(Game.witnessTimer);
  Game.witnessTimer = setTimeout(() => {
    const st = Game.state;
    if (!st || !st.case || !st.case.pendingAnswer || st.phase !== 'discussion') return;
    const w = st.players.find((p) => p.id === st.case.pendingAnswer.to);
    st.case.pendingAnswer = null;
    if (w) addChat(HOUSE, w.name + ' keeps their counsel. THE WITNESS STAYS SILENT.');
    broadcastState();
  }, 15000);
}

/* the suspect's answer: innocents speak for themselves; the murderer
   deflects — and that habit is the fair, learnable tell */
function botAnswerFor(target, suspects) {
  const isMurderer = target.id === Game.localMurdererId;
  const other = pick(suspects.filter((p) => p.id !== target.id));
  const deflect = isMurderer ? Math.random() < 0.7 : Math.random() < 0.3;
  if (deflect) return pick(ANSWER_DEFLECT).replaceAll('{other}', other.name);
  if (isMurderer) return pick(ANSWER_MURDERER_VAGUE);
  const alibi = Game.localAlibi && Game.localAlibi[target.id];
  return alibi && Math.random() < 0.6 ? alibi : pick(ANSWER_STRAIGHT);
}

/* a human speaks: log it, then have a bot or two answer */
function onHumanChat(sender, text) {
  addChat(sender, text);
  broadcastState();
  const bots = Game.state.players.filter((p) => p.isBot && p.id !== sender.id);
  if (!bots.length) return;
  // if the message names a suspect, that suspect answers first
  const lower = text.toLowerCase();
  const named = bots.find((p) => lower.includes(p.name.toLowerCase()));
  const n = named ? 1 : randInt(1, 2);
  let delay = rand(700, 1500);
  for (let i = 0; i < n; i++) {
    const speaker = i === 0 && named ? named : pick(bots);
    setTimeout(() => {
      if (!Game.state || (Game.state.phase !== 'discussion' && Game.state.phase !== 'evidence')) return;
      addChat(speaker, botLineFor(speaker, Game.state.players, Game.localMurdererId, lastRevealedClue(), recentChatTexts()));
      broadcastState();
    }, delay);
    delay += rand(700, 1600);
  }
}

function addChat(speaker, text, kind) {
  const c = Game.state.case;
  const line = { id: uid(), from: speaker.id, name: speaker.name, text, isBot: !!speaker.isBot, ts: Date.now() };
  if (kind) line.kind = kind;
  c.chat.push(line);
  if (c.chat.length > 80) c.chat.splice(0, c.chat.length - 80);
}

function lastRevealedClue() {
  const c = Game.state && Game.state.case;
  return c && c.cluesRevealed > 0 ? c.clues[c.cluesRevealed - 1] : null;
}

/* ---------------- case phases (host-driven) ---------------- */
// Rain mood per phase: settles over the verdict, loosens for the floor.
function setRainForPhase(phase) {
  const lvl = { intro: 0.9, evidence: 1, discussion: 1.1, accusation: 1.2, verdict: 1.35, lobby: 0.8, play: 1.1 }[phase];
  if (lvl) Sound.setRainLevel(lvl);
}

function revealNextClue() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'evidence' || !s.case) return;
  const deck = Game.localClues || s.case.clues;
  if (s.case.cluesRevealed >= deck.length) return;
  s.case.cluesRevealed++;
  const clue = deck[s.case.cluesRevealed - 1];
  // every innocent detective weighs the fresh exhibit on their private board
  weighClueInto(Game.localSusp, s.players, Game.localMurdererId, clue);
  Sound.sfx('reveal');
  triggerFlash();
  broadcastState();
  // one bot mutters about the fresh clue
  setTimeout(() => {
    const st = Game.state;
    if (!st || st.phase !== 'evidence') return;
    const bots = st.players.filter((p) => p.isBot);
    if (!bots.length) return;
    const speaker = pick(bots);
    addChat(speaker, botLineFor(speaker, st.players, Game.localMurdererId, clue, recentChatTexts()));
    broadcastState();
  }, rand(900, 2000));
}

function openFloor() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'evidence') return;
  s.phase = 'discussion';
  if (s.case) s.case.discEndsAt = Date.now() + DISCUSSION_SECS * 1000;
  Sound.sfx('floor');
  setRainForPhase('discussion');
  broadcastState();
  scheduleBotChat();
}

/* The host may buy the floor one extra minute, once per case — enough for
   humans to actually argue, without reopening the stalemate problem. */
function extendFloor() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'discussion' || !s.case || s.case.floorExtended) return;
  if (!s.case.discEndsAt) return;
  s.case.floorExtended = true;
  s.case.discEndsAt += 60 * 1000;
  Sound.click(700);
  broadcastState();
}

function callAccusations() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'discussion') return;
  s.phase = 'accusation';
  if (s.case) s.case.accEndsAt = Date.now() + ACCUSE_SECS * 1000;
  Game.localAccusations = {};
  Sound.sfx('accuse');
  setRainForPhase('accusation');
  broadcastState();
  scheduleBotAccusations();
}

function takeVotes() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'accusation' || !s.case) return;
  // any detective who hasn't named anyone caves to the evidence (no stalemates)
  for (const p of s.players) {
    if (!Game.localAccusations[p.id]) {
      Game.localAccusations[p.id] = botAccusation(p, s.players, Game.localMurdererId, Game.localSusp, Game.localObjectives);
    }
  }
  const result = tallyVotes(Game.localAccusations, Game.localMurdererId, s.case.pins);
  s.case.revealed = true;
  s.case.murdererId = Game.localMurdererId;
  s.case.votes = { ...Game.localAccusations };
  s.case.result = result;
  // v0.6.0 — the hidden objectives come home to roost: reveal what each seat
  // was playing at, and whether they pulled it off. This is the reveal; it is
  // public now. The murderer and the hiders win by not being named; the
  // detectives win by naming the killer.
  const accused = result.accusedId; // the face the room named (null on a mistrial)
  s.case.objectives = s.players.map((p) => {
    const obj = (Game.localObjectives && Game.localObjectives[p.id]) || 'solve';
    const won = obj === 'solve'
      ? Game.localAccusations[p.id] === Game.localMurdererId
      : accused !== p.id;
    return { id: p.id, obj, won };
  });
  // cross-case record: how often each detective named the murderer right.
  // It rides on the player objects, so it survives into the next case.
  for (const p of s.players) {
    p.cases = (p.cases || 0) + 1;
    if (Game.localAccusations[p.id] === Game.localMurdererId) {
      p.solves = (p.solves || 0) + 1;
    }
  }
  s.phase = 'verdict';
  s.case.method = Game.localMethod;
  Sound.sfx('verdict');
  setRainForPhase('verdict');
  broadcastState();
}

/* ---------------- the bots ---------------- */
function scheduleBotChat() {
  clearTimeout(Game.botTimer);
  const tick = () => {
    Game.botTimer = null;
    const s = Game.state;
    if (!s || s.phase !== 'discussion') return;
    const bots = s.players.filter((p) => p.isBot);
    if (bots.length) {
      const speaker = pick(bots);
      addChat(speaker, botLineFor(speaker, s.players, Game.localMurdererId, lastRevealedClue(), recentChatTexts()));
      broadcastState();
    }
    Game.botTimer = setTimeout(tick, rand(2500, 6000));
  };
  Game.botTimer = setTimeout(tick, rand(1200, 2600));
}

function scheduleBotAccusations() {
  const s = Game.state;
  if (!s) return;
  const bots = s.players.filter((p) => p.isBot);
  let delay = rand(800, 2000);
  for (const bot of bots) {
    setTimeout(() => {
      const st = Game.state;
      if (!st || st.phase !== 'accusation') return;
      if (Game.localAccusations[bot.id]) return;
      Game.localAccusations[bot.id] = botAccusation(bot, st.players, Game.localMurdererId, Game.localSusp, Game.localObjectives);
      broadcastState();
    }, delay);
    delay += rand(600, 1400);
  }
}

/* when every seat has named someone, the votes are taken — no stalemates */
function maybeAllAccused() {
  const s = Game.state;
  if (!s || s.phase !== 'accusation') return;
  if (s.players.every((p) => Game.localAccusations[p.id])) takeVotes();
}

/* ---------------- the wall clock (1s tick) ---------------- */
function fmtClock(secs) {
  const m = Math.floor(secs / 60);
  const r = secs % 60;
  return m + ':' + String(r).padStart(2, '0');
}

function clockTick() {
  const s = Game.state;
  // the host is the law: when the clock runs out, the case moves
  if (Game.isHost && s && s.case) {
    if (s.phase === 'discussion' && s.case.discEndsAt && Date.now() >= s.case.discEndsAt) {
      s.case.discEndsAt = null; // fired — never fire twice
      paintCountdown(); // the clock stops the instant the house speaks
      addChat(HOUSE, 'The clock runs out on small talk. NAME SOMEONE.');
      broadcastState(); // the house gets its final word on every screen
      setTimeout(() => {
        const st = Game.state;
        if (st && st.phase === 'discussion') callAccusations();
      }, 1800);
      return;
    }
    if (s.phase === 'accusation' && s.case.accEndsAt && Date.now() >= s.case.accEndsAt) {
      takeVotes();
      paintCountdown(); // the verdict is in — the clock is done
      return;
    }
  }
  paintCountdown();
}

function paintCountdown() {
  const s = Game.state;
  const end =
    s && s.case
      ? s.phase === 'discussion'
        ? s.case.discEndsAt
        : s.phase === 'accusation'
          ? s.case.accEndsAt
          : null
      : null;
  let left = null;
  if (end) left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
  for (const el of [$('#countdown'), $('#pg-countdown')]) {
    if (!el) continue;
    if (end === null) {
      el.classList.add('hidden');
      continue;
    }
    el.classList.remove('hidden');
    el.classList.toggle('critical', left <= 10);
    const verb = s.phase === 'discussion' ? 'THE FLOOR CLOSES IN' : 'THE NAMING CLOSES IN';
    el.textContent = verb + ' \u2014 ' + fmtClock(left);
  }
  // the last five seconds tick like a held breath, the pitch climbing
  if (left !== null && left > 0 && left <= 5) Sound.click(700 + (5 - left) * 90);
}

/* ---------------- game rendering (shared pieces) ---------------- */
const PHASE_LABEL = {
  intro: 'THE CAST',
  evidence: 'THE EVIDENCE',
  discussion: 'THE FLOOR IS OPEN',
  accusation: 'THE ACCUSATION',
  play: 'THE BOARD',
  verdict: 'THE VERDICT',
};

/* ---------------- the wall clock ----------------
   The house does not wait for anyone. The floor and the naming both run on
   the clock: every screen shows the same countdown, and when it hits zero
   the host advances the case itself — no stalemates, no dithering. */
const DISCUSSION_SECS = 120;
const ACCUSE_SECS = 60;
const PINS_PER_DETECTIVE = 3; // theories each detective can stake on the board
const HOUSE = { id: 'the-house', name: 'THE HOUSE', isBot: false };

/* ---------------- story mode: the cast introduction ---------------- */
/* The intro is the board-game briefing, not a story: who, with what,
   and where. No poetry — just the setup of Clue. */
const INTRO_OPENING =
  'ASHFORD MANOR. A GUEST IS DEAD. SIX GUESTS ARE HERE — ' +
  'AND ONE OF THEM DID IT. FIND OUT WHO, WITH WHAT, AND WHERE.';
const INTRO_BODY =
  'A GUEST IS DEAD. THE DOOR WAS LOCKED FROM THE INSIDE. ' +
  'SIX GUESTS WERE IN THE HOUSE. ALL SIX ARE STILL HERE. ONE OF THEM DID IT.';
const INTRO_QUESTION =
  'ONE PERSON. ONE WEAPON. ONE ROOM — SEALED IN THE ENVELOPE. ' +
  'SUGGEST IN ROOMS TO LEARN WHAT OTHERS HOLD. ACCUSE WHEN YOU KNOW.';
const INTRO_CLOSING =
  'SIX GUESTS. EIGHTEEN CARDS. ONE ENVELOPE. ' +
  'THE FIRST CORRECT ACCUSATION WINS THE HOUSE.';

function introTotal() { return 3; } // manor, facts, cast
const INTRO_BEATS = ['THE MANOR', 'THE FACTS', 'THE CAST'];

function startIntro() {
  stopIntro();
  Game.introStep = 0;
  renderIntro();
  Game.introTimer = setInterval(() => {
    if (Game.introStep < introTotal() - 1) {
      Game.introStep++;
      renderIntro();
      Sound.click(300 + Game.introStep * 40);
    } else {
      stopIntro();
      renderIntro(); // re-render so the host's continue button enables
    }
  }, 5200); // five seconds a beat — time to actually read it
}

function stopIntro() {
  clearInterval(Game.introTimer);
  Game.introTimer = null;
  delete document.body.dataset.intro;
}

/* re-render whichever screen is live (called as the intro advances) */
function renderIntro() {
  if (!Game.state || Game.state.phase !== 'intro') return;
  if (Game.mode === 'phone') renderPhoneGame();
  else renderGame();
}

function mkIntroEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}

/* One beat per screen, everything on it at once. Beat 0: the manor.
   Beat 1: the facts — crime, house, weapons — laid out in columns.
   Beat 2: the whole cast in a grid, plus the envelope question. */
function renderIntroFrame(el) {
  const s = Game.state;
  const step = Game.introStep;
  document.body.dataset.intro = String(step);
  const key = (s.case && s.case.id ? s.case.id : 'x') + ':' + step;
  if (el.dataset.introKey === key) return;
  el.dataset.introKey = key;
  el.textContent = '';
  const wrap = document.createElement('div');
  wrap.className = 'intro-frame';
  wrap.dataset.beat = step;
  wrap.appendChild(mkIntroEl('div', 'intro-progress',
    'INTRO ' + (step + 1) + ' / ' + introTotal() + ' \u2014 ' + INTRO_BEATS[step]));

  if (step === 0) {
    wrap.appendChild(mkIntroEl('div', 'intro-title', 'ASHFORD MANOR'));
    wrap.appendChild(mkIntroEl('div', 'intro-text intro-opening', INTRO_OPENING));
    wrap.appendChild(mkIntroEl('div', 'intro-text', 'ROLL THE DIE. MOVE. ENTER A ROOM AND SUGGEST. ACCUSE FROM ANYWHERE WHEN YOU KNOW.'));
    const stats = mkIntroEl('div', 'intro-stats');
    for (const [big, small] of [['6', 'GUESTS'], ['6', 'WEAPONS'], ['9', 'ROOMS']]) {
      const st = mkIntroEl('div', 'intro-stat', big);
      const sm = document.createElement('small'); sm.textContent = small;
      st.appendChild(sm); stats.appendChild(st);
    }
    wrap.appendChild(stats);
    wrap.appendChild(mkIntroEl('div', 'intro-text',
      'EIGHTEEN CARDS DEALT \u2014 THREE TO EVERY GUEST. THREE SEALED IN THE ENVELOPE.'));
  } else if (step === 1) {
    wrap.appendChild(mkIntroEl('div', 'intro-title', 'THE FACTS'));
    const scene = drawRoomCanvas('hall', 'body');
    scene.className = 'intro-scene room-thumb';
    wrap.appendChild(scene);
    const grid = mkIntroEl('div', 'intro-facts');
    const col = (title, items) => {
      const c = mkIntroEl('div', 'intro-fact');
      c.appendChild(mkIntroEl('h3', null, title));
      const ul = document.createElement('ul');
      for (const it of items) ul.appendChild(mkIntroEl('li', null, it));
      c.appendChild(ul); grid.appendChild(c);
    };
    col('THE CRIME', ['A GUEST IS DEAD.', 'THE DOOR WAS LOCKED FROM THE INSIDE.',
      'SIX GUESTS WERE IN THE HOUSE.', 'ALL SIX ARE STILL HERE.', 'ONE OF THEM DID IT.']);
    col('THE HOUSE', HOUSE_ROOMS.map((r) => r.name));
    col('THE WEAPONS', WEAPONS.map((w) => w.name));
    wrap.appendChild(grid);
    wrap.appendChild(mkIntroEl('div', 'intro-text intro-question', INTRO_QUESTION));
  } else {
    wrap.appendChild(mkIntroEl('div', 'intro-title', 'THE CAST'));
    const grid = mkIntroEl('div', 'intro-cast');
    for (const p of s.players || []) {
      const card = mkIntroEl('div', 'intro-card');
      card.appendChild(makeAvatarCanvas(avatarById(p.avatar, p.color).rows, 2));
      const who = mkIntroEl('div', 'intro-who');
      who.appendChild(mkIntroEl('div', 'intro-name', p.name));
      who.appendChild(mkIntroEl('div', 'intro-tagline', avatarById(p.avatar, p.color).tagline || ''));
      card.appendChild(who);
      grid.appendChild(card);
    }
    wrap.appendChild(grid);
    wrap.appendChild(mkIntroEl('div', 'intro-text intro-question', INTRO_QUESTION));
    wrap.appendChild(mkIntroEl('div', 'intro-text', INTRO_CLOSING));
  }
  el.appendChild(wrap);
}

const EXHIBITS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/* the evidence list: revealed clues only, numbered as exhibits */
function renderEvidenceList(el, c) {
  // rebuild only when a new exhibit lands — the fresh slam plays once
  const key = c.id + ':' + c.cluesRevealed;
  if (el.dataset.evKey === key) return;
  el.dataset.evKey = key;
  el.textContent = '';
  const revealed = c.clues.slice(0, c.cluesRevealed);
  if (!revealed.length) {
    const empty = document.createElement('div');
    empty.className = 'hint';
    empty.textContent = 'THE CASE FILE IS SEALED. PULL THE FIRST EXHIBIT.';
    el.appendChild(empty);
    return;
  }
  revealed.forEach((clue, i) => {
    const row = document.createElement('div');
    row.className = 'exhibit';
    if (i === c.cluesRevealed - 1) row.classList.add('fresh'); // the newest exhibit slams down
    if (clue.room) row.appendChild(drawRoomCanvas(roomIdFromName(clue.room), clue.prop || null));
    const tag = document.createElement('span');
    tag.className = 'exhibit-tag';
    tag.textContent = 'EXHIBIT ' + (EXHIBITS[i] || i + 1);
    row.appendChild(tag);
    if (clue.room) {
      const rm = document.createElement('span');
      rm.className = 'exhibit-room';
      rm.textContent = clue.room.replace(/^the\s+/, '').toUpperCase();
      row.appendChild(rm);
    }
    const txt = document.createElement('span');
    txt.className = 'exhibit-text';
    txt.textContent = clue.text;
    row.appendChild(txt);
    el.appendChild(row);
  });
}

/* ---------------- the house: pixel rooms for every exhibit ----------------
   Each clue comes from a room of Ashford Manor. The room is drawn, not
   described — a 48×36 pixel scene per room, with the clue's prop marked. */
const HOUSE_ROOMS = [
  { id: 'study', name: 'THE STUDY', line: 'Victor\u2019s desk. The safe. The ledger was kept here.' },
  { id: 'library', name: 'THE LIBRARY', line: 'Shelves to the ceiling, and a pipe in every corner.' },
  { id: 'pantry', name: 'THE PANTRY', line: 'Decanters, jars, and the cook\u2019s eye on everything.' },
  { id: 'dining-room', name: 'THE DINING ROOM', line: 'A table set for six, and a decanter nobody poured from.' },
  { id: 'card-room', name: 'THE CARD ROOM', line: 'Six chairs, one table, and a great deal of debt.' },
  { id: 'billiard-room', name: 'THE BILLIARD ROOM', line: 'Chalk, cloth, and a cue that never lies.' },
  { id: 'conservatory', name: 'THE CONSERVATORY', line: 'Glass all around. The rain is the only witness.' },
  { id: 'sunroom', name: 'THE SUNROOM', line: 'A round window and a curtain drawn from inside.' },
  { id: 'hall', name: 'THE HALL', line: 'The front door, the coat rack, and every footstep in the house.' },
];
const roomIdFromName = (name) =>
  String(name || '').toLowerCase().replace(/^the\s+/, '').replace(/\s+/g, '-');
const houseRoom = (id) => HOUSE_ROOMS.find((r) => r.id === id) || null;

/* Room investigation: every detective may search each room once. Two rooms
   per case are "hot" — searching one names the murderer indirectly. The
   rest yield flavour that may point at an innocent. Findings are private
   until the detective tells the room about them in chat. */
const ROOM_FINDINGS_HOT = {
  'study': 'The safe combination is scratched into the desk drawer — only {name} would know to look there.',
  'library': 'A page torn from the ledger, still warm. It was in {name}\u2019s pocket.',
  'pantry': 'The brandy bottle was opened with a key only {name} carries.',
  'corridor': 'A footprint in the wet — size ten. {name} wears a ten.',
  'card-room': '{name}\u2019s chair was pushed back. {name} was the last one up.',
  'billiard-room': 'Chalk dust on {name}\u2019s sleeve. {name} was playing alone.',
  'conservatory': 'The door was locked from inside. Only {name} was ever in here.',
  'sunroom': 'A curtain torn — {name} was watching from the dark.',
};
const ROOM_FINDINGS_COLD = {
  'study': '{name} left a glove by the desk. No prints, no answers.',
  'library': '{name} borrowed a book. Nothing more.',
  'pantry': '{name} took a decanter. The cook saw nothing.',
  'corridor': 'A dropped glove on the runner. {name} said they were never here.',
  'card-room': '{name} lost heavily. That is all.',
  'billiard-room': '{name} racked a ball once. That is all.',
  'conservatory': 'A watering can, empty. {name} said they were never here.',
  'sunroom': '{name} left a cigarette. The rain took the rest.',
};
const PLANT_TEXTS = {
  'study': 'A muddy boot print, size ten — {name}\u2019s, or so it seems.',
  'library': 'A torn page with {name}\u2019s handwriting on it.',
  'pantry': 'A decanter, poured and left — {name} was here, late.',
  'corridor': 'A glove on the runner — {name} dropped it, or so it seems.',
  'card-room': 'A marked card left in {name}\u2019s chair.',
  'billiard-room': 'Chalk dust on the rail — {name} was playing alone.',
  'conservatory': 'Footprints in the wet — {name} came in from the rain.',
  'sunroom': 'A curtain torn where {name} stood.',
};

function roomFinding(roomId, suspects, murdererId, hotRooms) {
  const hot = (hotRooms || []).includes(roomId);
  const tpl = hot
    ? (ROOM_FINDINGS_HOT[roomId] || ROOM_FINDINGS_HOT.study)
    : (ROOM_FINDINGS_COLD[roomId] || ROOM_FINDINGS_COLD.study);
  const named = hot
    ? suspects.find((s) => s.id === murdererId)
    : pick(suspects.filter((s) => s.id !== murdererId));
  return tpl.replaceAll('{name}', named ? named.name : 'Someone');
}

const PROP_MARKS = {
  window: [24, 9], safe: [38, 22], print: [24, 30], mud: [24, 30], pipe: [14, 26], body: [24, 31],
  brandy: [30, 24], shelf: [18, 16], note: [34, 22], cufflink: [32, 25],
  voices: [24, 15], car: [40, 29], cards: [24, 22], dealer: [24, 22],
  cue: [30, 20], door: [24, 12], curtain: [10, 14], plant: [8, 26],
};

function drawRoomCanvas(roomId, prop) {
  const cv = document.createElement('canvas');
  cv.width = 48; cv.height = 36;
  cv.className = 'room-thumb';
  drawRoomScene(cv.getContext('2d'), roomId, prop);
  return cv;
}

function drawRoomScene(ctx, roomId, prop) {
  const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const INK = '#0b0b0d', WALL = '#141418', FLOOR = '#0a0a0d', MID = '#3a3a42', LIGHT = '#a8a8b0', PALE = '#d6d6da';
  // wall, baseboard, floor
  R(0, 0, 48, 24, WALL);
  R(0, 24, 48, 2, MID);
  R(0, 26, 48, 10, FLOOR);
  R(0, 29, 48, 1, '#1c1c22');
  const windowAt = (x, y, w, h) => {
    R(x - 1, y - 1, w + 2, h + 2, MID);
    R(x, y, w, h, '#22222a');
    R(x + Math.floor(w / 2), y, 1, h, MID);
    R(x, y + Math.floor(h / 2), w, 1, MID);
    ctx.fillStyle = 'rgba(200,200,210,0.35)';
    for (let i = 0; i < 3; i++) ctx.fillRect(x + 2 + i * Math.floor(w / 3), y + 2, 1, 3);
  };
  const doorAt = (x) => {
    R(x, 10, 8, 16, INK);
    R(x + 1, 11, 6, 14, '#101014');
    R(x + 5, 17, 1, 1, PALE);
  };
  const shelfAt = (x, y) => {
    R(x, y, 12, 1, MID); R(x, y + 5, 12, 1, MID); R(x, y + 10, 12, 1, MID);
    for (let i = 0; i < 6; i++) R(x + 1 + i * 2, y - 3 + (i % 2) * 5, 1, 3, i % 2 ? LIGHT : MID);
  };
  const lampAt = (x, y) => {
    R(x + 2, y, 1, 8, INK);
    R(x, y - 2, 5, 2, PALE);
    R(x - 1, y, 7, 1, 'rgba(235,235,244,0.35)');
  };
  const plantAt = (x) => {
    R(x + 1, 22, 4, 5, INK);
    R(x, 18, 6, 4, MID); R(x - 1, 15, 2, 3, LIGHT); R(x + 4, 14, 2, 3, LIGHT);
  };
  switch (roomId) {
    case 'study':
      shelfAt(2, 10); doorAt(40);
      R(14, 20, 16, 3, MID); R(15, 23, 2, 3, INK); R(26, 23, 2, 3, INK); // desk
      R(34, 18, 9, 8, '#1c1c22'); R(35, 19, 7, 6, INK); // safe
      R(38, 21, 2, 2, PALE); // dial
      windowAt(20, 3, 10, 9); lampAt(10, 16);
      break;
    case 'library':
      shelfAt(2, 9); shelfAt(34, 9);
      windowAt(20, 3, 10, 9);
      R(19, 21, 10, 4, MID); R(20, 25, 2, 1, INK); R(27, 25, 2, 1, INK); // chair
      lampAt(14, 17);
      break;
    case 'pantry':
      shelfAt(2, 8); shelfAt(24, 8);
      R(6, 20, 20, 3, MID); R(8, 23, 2, 3, INK); R(22, 23, 2, 3, INK); // sideboard
      R(10, 17, 2, 3, LIGHT); R(15, 17, 2, 3, PALE); R(20, 17, 2, 3, LIGHT); // decanters
      R(38, 21, 6, 5, INK); doorAt(40);
      break;
    case 'corridor':
      doorAt(3); doorAt(37);
      R(16, 28, 16, 6, '#1c1c22'); R(16, 28, 16, 1, MID); // runner
      R(23, 0, 1, 8, INK); R(21, 8, 5, 3, PALE); // hanging lamp
      windowAt(20, 3, 8, 7);
      break;
    case 'card-room':
      windowAt(20, 3, 10, 9);
      R(13, 19, 22, 6, '#1c1c22'); R(13, 19, 22, 1, MID); // table
      R(18, 21, 4, 2, PALE); R(25, 21, 4, 2, LIGHT); // cards
      R(14, 26, 5, 3, INK); R(29, 26, 5, 3, INK); // chairs
      lampAt(8, 16);
      break;
    case 'billiard-room':
      R(6, 14, 36, 10, '#22222a'); R(6, 14, 36, 1, MID); R(6, 23, 36, 1, MID); // table
      R(8, 16, 32, 6, '#141418');
      R(12, 18, 2, 2, PALE); R(22, 17, 2, 2, LIGHT); R(30, 19, 2, 2, MID); R(36, 18, 2, 2, LIGHT); // balls
      R(32, 15, 12, 1, MID); // cue
      windowAt(20, 3, 10, 8);
      break;
    case 'conservatory':
      windowAt(14, 2, 20, 14); // the big glass wall
      plantAt(4); plantAt(38);
      R(18, 25, 12, 2, MID); // bench
      break;
    case 'sunroom':
      R(20, 3, 8, 8, '#22222a'); R(20, 3, 8, 1, MID); R(20, 10, 8, 1, MID); // round window
      R(20, 3, 1, 8, MID); R(27, 3, 1, 8, MID);
      R(4, 4, 4, 18, MID); R(40, 4, 4, 18, MID); // curtains
      plantAt(8);
      R(28, 21, 9, 4, MID); R(29, 25, 2, 1, INK); // chair
      break;
    default:
      windowAt(20, 3, 10, 9); doorAt(38); lampAt(8, 16);
  }
  if (prop === 'body') {
    // Victor, prone by the desk — the intro's first image
    R(16, 30, 14, 3, '#1c1c22'); R(18, 29, 10, 2, INK);
    R(15, 29, 3, 3, '#26262b'); // head
    R(28, 30, 4, 1, '#26262b'); // outstretched arm
  }
  // rug, then the prop marker — a white diamond on the thing that matters
  if (prop && PROP_MARKS[prop]) {
    const [mx, my] = PROP_MARKS[prop];
    ctx.strokeStyle = PALE; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx, my - 4); ctx.lineTo(mx + 4, my); ctx.lineTo(mx, my + 4); ctx.lineTo(mx - 4, my);
    ctx.closePath(); ctx.stroke();
    R(mx, my, 1, 1, PALE);
  }
}

/* the manor floor-plan: every room, what the exhibits say about it.
   TV: highlights the room the newest exhibit came from. Phones: tap a
   room to look inside it — each detective explores on their own. */
function renderHouseMap(el, s, c, opts) {
  opts = opts || {};
  const revealed = c.clues.slice(0, c.cluesRevealed);
  const latestRoom = revealed.length ? roomIdFromName(revealed[revealed.length - 1].room) : '';
  const key = [c.id, c.cluesRevealed, latestRoom, opts.selected || ''].join(':');
  if (el.dataset.mapKey === key) return;
  el.dataset.mapKey = key;
  el.textContent = '';
  for (const room of HOUSE_ROOMS) {
    const found = revealed.filter((cl) => roomIdFromName(cl.room) === room.id);
    const tile = document.createElement('div');
    tile.className = 'room-tile' +
      (found.length ? ' found' : '') +
      (room.id === latestRoom ? ' fresh' : '') +
      (room.id === opts.selected ? ' selected' : '');
    if (opts.interactive) {
      tile.classList.add('tap');
      tile.dataset.room = room.id;
    }
    tile.appendChild(drawRoomCanvas(room.id, found.length ? found[found.length - 1].prop : null));
    const nm = document.createElement('div');
    nm.className = 'room-name';
    nm.textContent = room.name;
    tile.appendChild(nm);
    const st = document.createElement('div');
    st.className = 'room-status';
    st.textContent = found.length
      ? found.length + (found.length === 1 ? ' EXHIBIT' : ' EXHIBITS')
      : 'UNEXPLORED';
    tile.appendChild(st);
    el.appendChild(tile);
  }
}

function renderHouseBox(body, s, c) {
  const box = document.createElement('div');
  box.className = 'game-box house-box';
  const label = document.createElement('div');
  label.className = 'field-label';
  label.textContent = 'ASHFORD MANOR — TAP A ROOM TO LOOK INSIDE';
  box.appendChild(label);
  const map = document.createElement('div');
  map.className = 'house-map';
  box.appendChild(map);
  renderHouseMap(map, s, c, { interactive: true, selected: Game.viewRoom });
  if (Game.viewRoom && houseRoom(Game.viewRoom)) {
    const room = houseRoom(Game.viewRoom);
    const detail = document.createElement('div');
    detail.className = 'room-detail';
    detail.appendChild(drawRoomCanvas(room.id, null));
    const info = document.createElement('div');
    info.className = 'room-detail-info';
    const nm = document.createElement('div');
    nm.className = 'room-detail-name';
    nm.textContent = room.name;
    info.appendChild(nm);
    const ln = document.createElement('div');
    ln.className = 'hint';
    ln.textContent = room.line;
    info.appendChild(ln);
    const found = c.clues.slice(0, c.cluesRevealed)
      .filter((cl) => roomIdFromName(cl.room) === room.id);
    for (const cl of found) {
      const ex = document.createElement('div');
      ex.className = 'room-exhibit';
      ex.textContent = cl.text;
      info.appendChild(ex);
    }
    if (!found.length) {
      const none = document.createElement('div');
      none.className = 'hint';
      none.textContent = 'NOTHING PULLED FROM HERE YET.';
      info.appendChild(none);
    }
    // plants left in the open — public once planted, planter never named
    for (const p of (c.plants || [])) {
      if (p.room !== room.id) continue;
      const tpl = PLANT_TEXTS[room.id] || PLANT_TEXTS.study;
      const target = s.players.find((pl) => pl.id === p.to);
      const plant = document.createElement('div');
      plant.className = 'room-plant';
      plant.textContent = (p.by === Net.myId ? 'YOUR PLANT — ' : 'LEFT HERE — ') +
        tpl.replaceAll('{name}', target ? target.name : 'Someone');
      info.appendChild(plant);
    }
    // your own investigation: search once per room, find stays private
    const canInvestigate = s.phase === 'evidence' || s.phase === 'discussion';
    const searched = ((c.searches || {})[Net.myId] || []).includes(room.id);
    const finding = Game.findings[room.id];
    if (finding) {
      const f = document.createElement('div');
      f.className = 'room-finding';
      f.textContent = 'YOUR FIND — ' + finding;
      info.appendChild(f);
      const share = document.createElement('button');
      share.className = 'pixel-btn';
      share.type = 'button';
      share.dataset.act = 'finding-share';
      share.dataset.room = room.id;
      share.textContent = 'TELL THE ROOM';
      info.appendChild(share);
      const keep = document.createElement('div');
      keep.className = 'hint';
      keep.textContent = 'ONLY YOU HAVE SEEN THIS. SAY IT, OR KEEP IT TO YOURSELF.';
      info.appendChild(keep);
    } else if (searched && canInvestigate) {
      const wait = document.createElement('div');
      wait.className = 'hint';
      wait.textContent = 'SEARCHING… YOUR FIND IS ON ITS WAY.';
      info.appendChild(wait);
    } else if (canInvestigate && !searched) {
      const btn = document.createElement('button');
      btn.className = 'pixel-btn primary';
      btn.type = 'button';
      btn.dataset.act = 'room-search';
      btn.dataset.room = room.id;
      btn.textContent = 'SEARCH THIS ROOM';
      info.appendChild(btn);
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = 'ONE SEARCH PER ROOM. WHAT YOU FIND, ONLY YOU SEE — UNTIL YOU SPEAK.';
      info.appendChild(hint);
    }
    // the murderer's dirty trick: plant a false find on someone else
    const myPlant = (c.plants || []).find((p) => p.by === Net.myId);
    if (Game.myRole && Game.myRole.role === 'murderer' && !myPlant && canInvestigate) {
      if (Game.plantSel === null) {
        const btn = document.createElement('button');
        btn.className = 'pixel-btn';
        btn.type = 'button';
        btn.dataset.act = 'plant-open';
        btn.textContent = 'PLANT A FALSE FIND HERE';
        info.appendChild(btn);
      } else if (Game.plantSel === '') {
        const names = document.createElement('div');
        names.className = 'rumor-names';
        for (const p of s.players) {
          if (p.id === Net.myId) continue;
          const n = document.createElement('button');
          n.className = 'foot-btn rumor-name';
          n.type = 'button';
          n.dataset.act = 'plant-pick';
          n.dataset.id = p.id;
          n.textContent = p.name;
          names.appendChild(n);
        }
        info.appendChild(names);
        const cancel = document.createElement('button');
        cancel.className = 'foot-btn wide';
        cancel.type = 'button';
        cancel.dataset.act = 'plant-cancel';
        cancel.textContent = 'NEVER MIND';
        info.appendChild(cancel);
      } else {
        const target = s.players.find((p) => p.id === Game.plantSel);
        const btn = document.createElement('button');
        btn.className = 'pixel-btn primary';
        btn.type = 'button';
        btn.dataset.act = 'plant-do';
        btn.dataset.id = Game.plantSel;
        btn.textContent = 'PLANT IT ON ' + (target ? target.name : '????');
        info.appendChild(btn);
        const cancel = document.createElement('button');
        cancel.className = 'foot-btn wide';
        cancel.type = 'button';
        cancel.dataset.act = 'plant-cancel';
        cancel.textContent = 'NEVER MIND';
        info.appendChild(cancel);
      }
    }
    detail.appendChild(info);
    box.appendChild(detail);
  }
  body.appendChild(box);
}

/* the murmur ticker: while the exhibits are being pulled the chat log is
   dark, but the bots are still talking about the fresh clue — one line at
   a time, under the evidence list, so the room is never silently waiting. */
function renderMurmurTicker(c) {
  let box = $('#murmur-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'murmur-box';
    box.className = 'murmur-box hidden';
    const list = $('#evidence-list');
    list.parentNode.insertBefore(box, list.nextSibling);
  }
  const chat = c.chat || [];
  const last = chat.length ? chat[chat.length - 1] : null;
  const key = last ? c.id + ':' + last.id : 'none';
  if (box.dataset.mKey === key) return; // the heartbeat re-renders must not restart it
  box.dataset.mKey = key;
  box.textContent = '';
  if (!last) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  const tag = document.createElement('span');
  tag.className = 'murmur-tag';
  tag.textContent = 'THE ROOM MUTTERS';
  box.appendChild(tag);
  const who = document.createElement('span');
  who.className = 'murmur-who';
  who.textContent = last.name;
  box.appendChild(who);
  const tx = document.createElement('span');
  tx.className = 'murmur-text';
  tx.textContent = last.text;
  box.appendChild(tx);
}

/* ---------------- story mode: the stage ----------------
   The big screen's discussion view: the whole cast stands in a row,
   the current speaker is under the spotlight, and their line types
   itself out large — a visual-novel stage for the party screen. */
function renderStage(el, s, c) {
  const chat = c.chat || [];
  const latest = chat.length ? chat[chat.length - 1] : null;
  const key = latest ? latest.id : 'empty';
  // Rebuild only when a new line lands — the 3.5s heartbeat re-renders
  // must not restart the CSS animations or the typewriter.
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.textContent = '';

  // the cast, in a row; the speaker is lit
  const row = document.createElement('div');
  row.className = 'stage-row';
  for (const p of s.players) {
    const face = document.createElement('div');
    face.className = 'stage-face';
    if (latest && latest.from === p.id) face.classList.add('speaking');
    face.appendChild(makeAvatarCanvas(avatarById(p.avatar, p.color).rows, 2));
    const nm = document.createElement('div');
    nm.className = 'stage-name';
    nm.textContent = p.name;
    face.appendChild(nm);
    row.appendChild(face);
  }
  el.appendChild(row);

  // the speech box: big portrait + name + the line, typed out
  const speech = document.createElement('div');
  speech.className = 'speech';
  if (latest) {
    const sp = s.players.find((p) => p.id === latest.from);
    if (sp) {
      const av = document.createElement('div');
      av.className = 'speech-avatar';
      av.appendChild(makeAvatarCanvas(avatarById(sp.avatar, sp.color).rows, 3));
      speech.appendChild(av);
    }
    const body = document.createElement('div');
    body.className = 'speech-body';
    if (latest.kind) {
      // the third degree: the stage labels the exchange
      const tag = document.createElement('div');
      tag.className = 'speech-tag ' + latest.kind;
      tag.textContent = latest.kind === 'question' ? 'THE THIRD DEGREE'
        : latest.kind === 'pin' ? 'THE BOARD' : 'THE ANSWER';
      body.appendChild(tag);
    }
    const nm = document.createElement('div');
    nm.className = 'speech-name';
    nm.textContent = latest.name;
    const tx = document.createElement('div');
    tx.className = 'speech-line';
    body.appendChild(nm);
    body.appendChild(tx);
    speech.appendChild(body);
    el.appendChild(speech);
    typeLine(tx, latest.text);
  } else {
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'THE FLOOR IS OPEN. SOMEONE HAS TO BREAK THE SILENCE.';
    speech.appendChild(hint);
    el.appendChild(speech);
  }
}

/* the current line types itself out, one glyph at a time */
function typeLine(el, text) {
  stopTyping();
  el.textContent = '';
  let i = 0;
  Game.typeTimer = setInterval(() => {
    i++;
    el.textContent = text.slice(0, i);
    if (i % 3 === 0) Sound.tick();
    if (i >= text.length) stopTyping();
  }, 26);
}

function stopTyping() {
  clearInterval(Game.typeTimer);
  Game.typeTimer = null;
}

/* the chat log — visual-novel style: each line carries the speaker's face.
   Newest at the bottom, auto-scrolled. */
function renderChatLog(el, chat, players) {
  // The heartbeat re-renders the discussion every few seconds; rebuilding
  // up to 80 avatar canvases each time is pure waste. Skip when unchanged.
  const lastId = chat.length ? chat[chat.length - 1].id : 'empty';
  const key = chat.length + ':' + lastId;
  if (el.dataset.chatKey === key) return;
  el.dataset.chatKey = key;
  el.textContent = '';
  if (!chat.length) {
    const empty = document.createElement('div');
    empty.className = 'hint';
    empty.textContent = 'NOBODY HAS SAID ANYTHING YET.';
    el.appendChild(empty);
    return;
  }
  for (const line of chat) {
    const row = document.createElement('div');
    row.className = 'chat-line';
    if (line.kind) row.classList.add(line.kind);
    const sp = players ? players.find((p) => p.id === line.from) : null;
    if (sp) {
      const av = document.createElement('div');
      av.className = 'chat-avatar';
      av.appendChild(makeAvatarCanvas(avatarById(sp.avatar, sp.color).rows, 1));
      row.appendChild(av);
    }
    const body = document.createElement('div');
    body.className = 'chat-body';
    const nm = document.createElement('span');
    nm.className = 'chat-name';
    nm.textContent = line.name;
    const tx = document.createElement('span');
    tx.className = 'chat-text';
    tx.textContent = line.text;
    body.appendChild(nm);
    body.appendChild(tx);
    row.appendChild(body);
    el.appendChild(row);
  }
  el.scrollTop = el.scrollHeight;
}

/* the suspect grid. opts: { interactive, selected, onSelect, voteCounts } */
function renderSuspectGrid(el, s, opts) {
  el.textContent = '';
  for (const p of s.players) {
    const card = document.createElement('div');
    card.className = 'suspect';
    if (opts.interactive) card.classList.add('tap');
    if (opts.selected === p.id) card.classList.add('selected');
    card.dataset.id = p.id;

    card.appendChild(makeAvatarCanvas(avatarById(p.avatar, p.color).rows, 2));

    const nm = document.createElement('div');
    nm.className = 'suspect-name';
    nm.textContent = p.name;
    card.appendChild(nm);

    if (p.isBot) {
      const tag = document.createElement('div');
      tag.className = 'ptag';
      tag.textContent = 'BOT';
      card.appendChild(tag);
    }
    if (opts.voteCounts && opts.voteCounts[p.id]) {
      const votes = document.createElement('div');
      votes.className = 'suspect-votes';
      votes.textContent = opts.voteCounts[p.id] +
        (opts.voteCounts[p.id] === 1 ? ' VOTE' : ' VOTES');
      card.appendChild(votes);
    }
    if (opts.revealedMurdererId === p.id) card.classList.add('murderer');
    el.appendChild(card);
  }
}

/* the verdict panel: who did it, and how the room voted */
function renderVerdictPanel(el, s, c) {
  // the verdict drama plays once: rebuild only when the result or the
  // tally changes, not on every heartbeat
  if (c.envelope) {
    const eKey = c.id + ':envelope:' + (c.winner || 'x');
    if (el.dataset.verKey === eKey) return;
    el.dataset.verKey = eKey;
    el.textContent = '';
    const winner = s.players.find((p) => p.id === c.winner);
    const murderer = s.players.find((p) => p.id === c.envelope.person);
    const title = document.createElement('div');
    title.className = 'verdict-title';
    title.textContent = !winner ? 'THE HOUSE KEEPS ITS SECRET'
      : c.winnerByAccusation ? 'CASE CLOSED' : 'LAST ONE STANDING';
    el.appendChild(title);
    const lines = [
      ['IT WAS', murderer ? murderer.name : '??????'],
      ['WITH', cardName(weaponCard(c.envelope.weapon), s.players)],
      ['IN', (houseRoom(c.envelope.room) || {}).name || c.envelope.room.toUpperCase()],
    ];
    for (const [label, value] of lines) {
      const row = document.createElement('div');
      row.className = 'verdict-how';
      row.textContent = label + ' \u2014 ' + value;
      el.appendChild(row);
    }
    if (winner) {
      const w = document.createElement('div');
      w.className = 'verdict-name';
      w.textContent = c.winnerByAccusation
        ? winner.name + ' ACCUSED ' + (murderer ? murderer.name : '??????') +
          ' \u2014 WITH ' + cardName(weaponCard(c.envelope.weapon), s.players) +
          ' \u2014 IN ' + ((houseRoom(c.envelope.room) || {}).name || c.envelope.room.toUpperCase()) +
          ' \u2014 AND WAS RIGHT.'
        : winner.name + ' OUTLASTED THE HOUSE.';
      el.appendChild(w);
    }
    return;
  }
  const key = c.id + ':' + (c.result ? 'r' : 'a') + ':' + Object.keys(c.votes || {}).length;
  if (el.dataset.verKey === key) return;
  el.dataset.verKey = key;
  el.textContent = '';
  const murderer = s.players.find((p) => p.id === c.murdererId);
  const caught = c.result && c.result.caught;
  const mistrial = c.result && c.result.mistrial;

  const title = document.createElement('div');
  title.className = 'verdict-title';
  title.textContent = mistrial ? 'MISTRIAL' : caught ? 'CASE CLOSED' : 'THE MURDERER WALKS FREE';
  el.appendChild(title);

  const reveal = document.createElement('div');
  reveal.className = 'verdict-reveal';
  const av = document.createElement('div');
  av.className = 'verdict-avatar';
  if (murderer) av.appendChild(makeAvatarCanvas(avatarById(murderer.avatar, murderer.color).rows, 2));
  reveal.appendChild(av);
  const who = document.createElement('div');
  who.className = 'verdict-who';
  const line1 = document.createElement('div');
  line1.className = 'hint';
  line1.textContent = 'THE MURDERER WAS';
  const line2 = document.createElement('div');
  line2.className = 'verdict-name';
  line2.textContent = murderer ? murderer.name : '??????';
  who.appendChild(line1);
  who.appendChild(line2);
  reveal.appendChild(who);
  el.appendChild(reveal);

  if (c.method) {
    const how = document.createElement('div');
    how.className = 'verdict-how';
    how.textContent = 'AND THE HOW — ' + c.method;
    el.appendChild(how);
  }

  if (c.votes) {
    const tally = document.createElement('div');
    tally.className = 'vote-list';
    const rows = Object.entries(c.votes)
      .map(([voterId, accusedId]) => ({
        voter: s.players.find((p) => p.id === voterId),
        accused: s.players.find((p) => p.id === accusedId),
      }))
      .filter((r) => r.voter && r.accused)
      .sort((a, b) => a.voter.name.localeCompare(b.voter.name));
    rows.forEach((r, i) => {
      const line = document.createElement('div');
      line.className = 'vote-line';
      line.style.animationDelay = i * 90 + 'ms'; // the votes land one by one
      line.textContent = r.voter.name + ' \u2192 ' + r.accused.name;
      tally.appendChild(line);
    });
    el.appendChild(tally);
  }

  // v0.6.0 — the objectives, revealed: what each seat was playing at
  if (c.objectives) {
    const objHead = document.createElement('div');
    objHead.className = 'objective-head';
    objHead.textContent = 'THE OBJECTIVES — WHAT EACH OF YOU WAS PLAYING AT';
    el.appendChild(objHead);
    const list = document.createElement('div');
    list.className = 'objective-list';
    const rows = c.objectives
      .slice()
      .sort((a, b) => (a.won === b.won ? 0 : a.won ? -1 : 1))
      .map((o) => ({ o, player: s.players.find((p) => p.id === o.id) }))
      .filter((r) => r.player);
    rows.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'objective-row ' + (r.o.won ? 'won' : 'lost');
      row.style.animationDelay = i * 80 + 'ms'; // the objectives land one by one
      const obj = OBJECTIVES[r.o.obj] || OBJECTIVES.solve;
      row.textContent =
        r.player.name + ' \u2014 ' + obj.title + ' \u2014 ' +
        (r.o.won ? 'PULLED IT OFF' : 'COME UP SHORT');
      list.appendChild(row);
    });
    el.appendChild(list);
  }

  const records = s.players.filter((p) => p.cases);
  if (records.length) {
    const rec = document.createElement('div');
    rec.className = 'hint verdict-records';
    rec.textContent =
      'RECORDS — ' +
      records
        .slice()
        .sort((a, b) => (b.solves || 0) - (a.solves || 0))
        .map((p) => p.name + ' ' + (p.solves || 0) + '/' + p.cases)
        .join(' · ');
    el.appendChild(rec);
  }
}

/* the board (TV): where the room is pointing — every suspect and the pins
   they have received. Rebuild only when the pins actually change. */
function renderBoardTV(el, s, c) {
  const pins = c.pins || [];
  const key = c.id + ':' + pins.map((p) => p.id).join(',');
  if (el.dataset.boardKey === key) return;
  el.dataset.boardKey = key;
  el.textContent = '';
  for (const p of s.players) {
    const row = document.createElement('div');
    row.className = 'board-row';
    const av = document.createElement('div');
    av.className = 'board-avatar';
    av.appendChild(makeAvatarCanvas(avatarById(p.avatar, p.color).rows, 1));
    row.appendChild(av);
    const nm = document.createElement('div');
    nm.className = 'board-name';
    nm.textContent = p.name;
    row.appendChild(nm);
    const theirs = pins.filter((pin) => pin.to === p.id);
    const pinsEl = document.createElement('div');
    pinsEl.className = 'board-pins';
    if (!theirs.length) {
      const none = document.createElement('span');
      none.className = 'board-none';
      none.textContent = 'NO PINS';
      pinsEl.appendChild(none);
    } else {
      for (const pin of theirs) {
        const by = s.players.find((q) => q.id === pin.by);
        const chip = document.createElement('span');
        chip.className = 'board-pin';
        chip.textContent = 'EXHIBIT ' + (EXHIBITS[pin.clue] || pin.clue + 1) +
          (by ? ' — ' + by.name : '');
        pinsEl.appendChild(chip);
      }
    }
    row.appendChild(pinsEl);
    el.appendChild(row);
  }
}

/* ============================================================
   CLUE — the board game, on the big screen.
   Six suspects, six weapons, nine rooms. One person, one weapon
   and one room are sealed in the envelope; the other 18 cards are
   dealt three each. Roll the die, walk your piece through the
   corridors, suggest in a room, and watch who refutes. Accuse
   wrong and you are eliminated. Accuse right and the house is
   yours. The host tab is authoritative; hands and the envelope
   never ride the public state until the verdict.
   ============================================================ */
const WEAPONS = [
  { id: 'dagger', name: 'THE DAGGER' },
  { id: 'revolver', name: 'THE REVOLVER' },
  { id: 'candlestick', name: 'THE CANDLESTICK' },
  { id: 'rope', name: 'THE ROPE' },
  { id: 'poison', name: 'THE POISON' },
  { id: 'wrench', name: 'THE WRENCH' },
];

/* 11x11 board: 3x3 rooms on a corridor grid (x=3, x=7, y=3, y=7).
   Entry tiles sit on the corridor edge; stepping on one puts you
   in the room and ends the move, exactly like the board game. */
/* 11x11 board with rooms of different sizes: 4x2 library, 2x3 pantry
   and card room, 4x3 billiard and hall, 3x3 the rest. Corridors
   (every non-room tile) stay fully connected; entry tiles sit on a
   corridor edge, and stepping on one puts you in the room and ends
   the move, exactly like the board game. */
const BOARD_ROOMS = [
  { id: 'study', x: 0, y: 0, w: 3, h: 3, entry: { x: 2, y: 1 } },
  { id: 'library', x: 4, y: 0, w: 4, h: 2, entry: { x: 4, y: 1 } },
  { id: 'pantry', x: 9, y: 0, w: 2, h: 3, entry: { x: 9, y: 1 } },
  { id: 'card-room', x: 0, y: 4, w: 2, h: 3, entry: { x: 1, y: 4 } },
  { id: 'billiard-room', x: 3, y: 4, w: 4, h: 3, entry: { x: 5, y: 4 } },
  { id: 'conservatory', x: 8, y: 4, w: 3, h: 3, entry: { x: 9, y: 4 } },
  { id: 'hall', x: 0, y: 8, w: 4, h: 3, entry: { x: 3, y: 8 } },
  { id: 'dining-room', x: 5, y: 8, w: 3, h: 3, entry: { x: 5, y: 8 } },
  { id: 'sunroom', x: 9, y: 8, w: 2, h: 3, entry: { x: 9, y: 8 } },
];
const BOARD_STARTS = [
  { x: 3, y: 0 }, { x: 8, y: 0 }, { x: 4, y: 10 }, { x: 8, y: 10 },
  { x: 0, y: 3 }, { x: 10, y: 3 },
];
const boardRoomAt = (x, y) =>
  BOARD_ROOMS.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) || null;
const boardEntryRoom = (x, y) =>
  BOARD_ROOMS.find((r) => r.entry.x === x && r.entry.y === y) || null;
const tileKey = (x, y) => x + ',' + y;

function boardReachable(from, steps) {
  // BFS over corridors. Room tiles are terminal destinations only via
  // their entry tile; you cannot walk through a room.
  const seen = new Map();
  if (!from || steps <= 0) return seen;
  const queue = [{ x: from.x, y: from.y, d: 0 }];
  seen.set(tileKey(from.x, from.y), { dist: 0, prev: null });
  while (queue.length) {
    const cur = queue.shift();
    if (cur.d >= steps) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx > 10 || ny > 10) continue;
      const k = tileKey(nx, ny);
      if (seen.has(k)) continue;
      const room = boardRoomAt(nx, ny);
      if (room && !boardEntryRoom(nx, ny)) continue;
      seen.set(k, { dist: cur.d + 1, prev: cur });
      if (!room) queue.push({ x: nx, y: ny, d: cur.d + 1 }); // entries are terminal
    }
  }
  seen.delete(tileKey(from.x, from.y));
  return seen;
}

function boardPath(from, to, steps) {
  const reach = boardReachable(from, steps);
  const rec = reach.get(tileKey(to.x, to.y));
  if (!rec) return null;
  const path = [];
  let cur = rec;
  let pos = to;
  while (cur) {
    path.unshift(pos);
    if (!cur.prev) break;
    pos = { x: cur.prev.x, y: cur.prev.y };
    cur = reach.get(tileKey(pos.x, pos.y));
  }
  // The origin is deleted from `reach`, so the loop exits before
  // unshifting it — put it back at the front.
  if (!path.length || path[0].x !== from.x || path[0].y !== from.y) {
    path.unshift({ x: from.x, y: from.y });
  }
  return path;
}

const personCard = (id) => 'person:' + id;
const weaponCard = (id) => 'weapon:' + id;
const roomCard = (id) => 'room:' + id;

function cardName(card, players) {
  const [kind, id] = String(card || '').split(':');
  if (kind === 'person') {
    const p = (players || []).find((q) => q.id === id);
    return p ? p.name : 'UNKNOWN';
  }
  if (kind === 'weapon') {
    const w = WEAPONS.find((q) => q.id === id);
    return w ? w.name : id.toUpperCase();
  }
  if (kind === 'room') {
    const r = houseRoom(id) || BOARD_ROOMS.find((q) => q.id === id);
    return r ? r.name : id.toUpperCase();
  }
  return String(card || '').toUpperCase();
}

function clueLog(c, text, kind) {
  c.log = c.log || [];
  c.log.push({ id: uid(), text, kind: kind || 'move' });
  if (c.log.length > 60) c.log.splice(0, c.log.length - 60);
}

function sendSecret(id, payload) {
  if (!id || !Game.code) return;
  Net.publishTo(ROOM_PREFIX + Game.code + '-secret-' + id, {
    t: 'secret', to: id, ...payload,
  });
}

function dealClueCards(players) {
  const envelope = {
    person: pick(players).id,
    weapon: pick(WEAPONS).id,
    room: pick(BOARD_ROOMS).id,
  };
  const deck = shuffle([
    ...players.map((p) => personCard(p.id)),
    ...WEAPONS.map((w) => weaponCard(w.id)),
    ...BOARD_ROOMS.map((r) => roomCard(r.id)),
  ].filter((c) =>
    c !== personCard(envelope.person) &&
    c !== weaponCard(envelope.weapon) &&
    c !== roomCard(envelope.room)));
  const hands = {};
  players.forEach((p, i) => { hands[p.id] = deck.slice(i * 3, i * 3 + 3); });
  return { envelope, hands };
}

function dealHands() {
  for (const p of Game.state.players) {
    if (p.isBot || !Game.localHands) continue;
    sendSecret(p.id, { kind: 'hand', hand: Game.localHands[p.id] || [] });
  }
}

function currentPlayer(s) {
  return s && s.case ? s.players[s.case.turn] : null;
}

function advanceTurn() {
  const s = Game.state;
  if (!s || !s.case || s.phase !== 'play') return;
  clearTimeout(Game.clueTimer);
  clearTimeout(Game.refuteTimer);
  const active = s.players.filter((p) => !p.eliminated);
  if (active.length <= 1) { endClueGame(active[0] || null); return; }
  let i = s.case.turn;
  do { i = (i + 1) % s.players.length; } while (s.players[i].eliminated);
  s.case.turn = i;
  s.players[i].room = null; // leave the room: next turn starts on the board
  s.case.rolled = false;
  s.case.dice = 0;
  s.case.stepsLeft = 0;
  s.case.enteredRoom = false;
  s.case.pending = null;
  broadcastState();
  scheduleBotTurn();
}

function endClueGame(winner, byAccusation) {
  const s = Game.state;
  if (!s || !s.case || s.phase === 'verdict') return;
  clearTimeout(Game.clueTimer);
  clearTimeout(Game.refuteTimer);
  s.phase = 'verdict';
  s.case.envelope = Game.localEnvelope;
  s.case.winner = winner ? winner.id : null;
  s.case.winnerByAccusation = !!byAccusation;
  s.case.pending = null;
  clueLog(s.case, winner
    ? (byAccusation ? winner.name + ' NAMED IT AND WON THE HOUSE.'
                    : winner.name + ' IS THE LAST ONE STANDING.')
    : 'THE HOUSE KEEPS ITS SECRET.', 'verdict');
  Sound.sfx('verdict');
  triggerFlash();
  broadcastState();
}

function scheduleBotTurn() {
  clearTimeout(Game.clueTimer);
  Game.clueTimer = null;
  const s = Game.state;
  if (!s || s.phase !== 'play' || !s.case) return;
  const cur = currentPlayer(s);
  if (!cur || !cur.isBot || cur.eliminated) return;
  Game.clueTimer = setTimeout(botTakeTurn, 900);
}

function botTakeTurn() {
  const s = Game.state;
  if (!s || s.phase !== 'play' || !s.case || s.case.pending) return;
  const cur = currentPlayer(s);
  if (!cur || !cur.isBot || cur.eliminated || s.case.rolled) return;
  s.case.dice = randInt(1, 6);
  s.case.stepsLeft = s.case.dice;
  s.case.rolled = true;
  clueLog(s.case, cur.name + ' ROLLED A ' + s.case.dice + '.', 'roll');
  broadcastState();
  Game.clueTimer = setTimeout(botMove, 700);
}

function botMove() {
  const s = Game.state;
  if (!s || s.phase !== 'play' || !s.case || s.case.pending) return;
  const cur = currentPlayer(s);
  if (!cur || !cur.isBot || cur.eliminated || !s.case.rolled) return;
  const reach = boardReachable(cur.pos, s.case.stepsLeft);
  const entries = [];
  for (const [k, rec] of reach) {
    const [x, y] = k.split(',').map(Number);
    const room = boardEntryRoom(x, y);
    if (room) entries.push({ x, y, room, dist: rec.dist });
  }
  let dest = null;
  if (entries.length) {
    // Prefer a room whose card this bot has not pinned down yet:
    // suggesting there teaches the most. Then a fresh room, then any.
    const unknown = entries.filter((e) => botPossibleHolders(roomCard(e.room.id), cur.id).length >= 2);
    const fresh = entries.filter((e) => !(s.case.visitedRooms || []).includes(e.room.id));
    dest = pick((unknown.length ? unknown : fresh.length ? fresh : entries));
  } else if (reach.size) {
    let best = null;
    for (const [k, rec] of reach) {
      if (!best || rec.dist > best.dist) {
        const [x, y] = k.split(',').map(Number);
        best = { x, y, dist: rec.dist };
      }
    }
    dest = best;
  }
  if (dest) {
    cur.pos = { x: dest.x, y: dest.y };
    if (dest.room) {
      cur.room = dest.room.id;
      s.case.enteredRoom = true;
      s.case.stepsLeft = 0;
      s.case.visitedRooms = s.case.visitedRooms || [];
      if (!s.case.visitedRooms.includes(dest.room.id)) s.case.visitedRooms.push(dest.room.id);
      clueLog(s.case, cur.name + ' ENTERED ' + (houseRoom(dest.room.id) || {}).name + '.', 'move');
    } else {
      cur.room = null;
      s.case.stepsLeft -= dest.dist;
      clueLog(s.case, cur.name + ' MOVES \u2014 ' + s.case.stepsLeft + ' STEPS LEFT.', 'move');
    }
    broadcastState();
  }
  Game.clueTimer = setTimeout(() => {
    const st = Game.state;
    if (!st || st.phase !== 'play') return;
    const me = currentPlayer(st);
    if (me && me.id === cur.id) {
      // A deduced accusation needs no room: name who, with what, and
      // where, from anywhere on the board, like the board game.
      const deduced = botDeducedAccusation();
      if (deduced && resolveAccusation(cur.id, deduced.person, deduced.weapon, deduced.room)) return;
      if (deduced) { advanceTurn(); return; } // rejected (should not happen) — never stall
      if (me.room && st.case.enteredRoom) {
        const guess = botGuessAccusation();
        if (guess && resolveAccusation(cur.id, guess.person, guess.weapon, cur.room)) return;
        botSuggest();
      } else advanceTurn();
    } else advanceTurn();
  }, 700);
}

function botSuggest() {
  const s = Game.state;
  const cur = currentPlayer(s);
  if (!cur || !cur.isBot || !cur.room) { advanceTurn(); return; }
  const ruledOut = botRuledOut(cur.id);
  // Suggest even in a room whose card the bot already knows: the
  // person/weapon half of the suggestion still teaches something.
  // (The no-refutation envelope deduction is guarded on the
  // suggester's hand separately, in askNextRefuter.)
  const people = s.players.filter((p) => p.id !== cur.id && !ruledOut.has(personCard(p.id)));
  const weapons = WEAPONS.filter((w) => !ruledOut.has(weaponCard(w.id)));
  if (!people.length || !weapons.length) { advanceTurn(); return; }
  // Suggest the least-pinned-down person and weapon: the refutation
  // (or the pass) teaches the most about cards still in play.
  const mostAmbiguous = (list, cardOf) => list.slice().sort((a, b) =>
    botPossibleHolders(cardOf(b), cur.id).length - botPossibleHolders(cardOf(a), cur.id).length)[0];
  doSuggestion(cur.id, mostAmbiguous(people, (p) => personCard(p.id)).id,
    mostAmbiguous(weapons, (w) => weaponCard(w.id)).id, cur.room);
}

// A bot accuses only when deduction leaves exactly one person, one weapon
// and one room unknown — and it is standing in that room. Returns the
// accusation to make, or null. (Bots never guess: a wrong guess would
// just gift the game to whoever is left.)
// Cards a bot can rule out of the envelope: its own hand, cards shown
// to it, and cards deduced to be held by someone else.
function botRuledOut(id) {
  // Only what THIS bot knows: its own hand and cards shown to it.
  // Using other seats' deduced holds would let bots learn from
  // refutations made to other players.
  const out = new Set(Game.localHands[id] || []);
  for (const c of Game.localSeen[id] || []) out.add(c);
  return out;
}

// Which players could still hold `card`, given everything this bot
// has learned? A player is out if they were asked and passed on it,
// if someone else is known to hold it, or if the bot holds it itself.
function botPossibleHolders(card, botId) {
  const s = Game.state;
  const hand = new Set(Game.localHands[botId] || []);
  if (hand.has(card)) return []; // the bot holds it: not the envelope
  // Pass facts (localNoHold) are host-only until now; a bot may only
  // rule out its own hand. Everyone else stays a possible holder.
  return s.players.filter((p) => p.id !== botId);
}

// Resolve one envelope slot (person / weapon / room). A card is held
// only if the bot holds it or someone is known to hold it. A card is
// the envelope card if nobody can possibly hold it, or if it is the
// only card in the slot that is not provably held.
function botResolveSlot(cards, botId) {
  const knownEnv = Game.localKnownEnvelope || new Set();
  const fromEnvelope = cards.find((c) => knownEnv.has(c));
  if (fromEnvelope) return fromEnvelope;
  const hand = new Set(Game.localHands[botId] || []);
  // Known held by someone (not the envelope): the bot's own hand and
  // cards shown to it. Other seats' deductions are not this bot's.
  const knownHeld = new Set([...hand, ...(Game.localSeen[botId] || [])]);
  const unheld = [];
  for (const c of cards) {
    if (hand.has(c) || knownHeld.has(c)) continue; // provably held
    if (botPossibleHolders(c, botId).length === 0) return c; // nobody can hold it
    unheld.push(c);
  }
  return unheld.length === 1 ? unheld[0] : null;
}

function botDeducedAccusation() {
  const s = Game.state;
  const cur = currentPlayer(s);
  if (!cur || !cur.isBot || cur.eliminated) return null;
  const person = botResolveSlot(s.players.map((p) => personCard(p.id)), cur.id);
  const weapon = botResolveSlot(WEAPONS.map((w) => weaponCard(w.id)), cur.id);
  const room = botResolveSlot(BOARD_ROOMS.map((r) => roomCard(r.id)), cur.id);
  if (!person || !weapon || !room) return null;
  if (person === personCard(cur.id)) return null; // never accuse yourself
  return { person: person.slice('person:'.length), weapon: weapon.slice('weapon:'.length),
           room: room.slice('room:'.length) };
}

// When deduction is close but not certain, a bot takes a calculated
// guess instead of circling forever: it stands in a room that could
// be the envelope room, with at most two candidate people and two
// candidate weapons. Right wins the house; wrong eliminates the bot.
// (Humans who deduce first still win — bots are the cannon fodder.)
// Termination safety valve: most games resolve by deduction well
// before 60 suggestions. If the room is still circling after that,
// a bot in a room guesses its best unheld person and weapon. Right
// wins the house; wrong eliminates the bot. (Humans who deduce
// first still win — this only fires in games deduction alone
// has not closed.)
function botGuessAccusation() {
  const s = Game.state;
  const cur = currentPlayer(s);
  if (!cur || !cur.isBot || cur.eliminated || !cur.room) return null;
  if (!s.case || (s.case.suggestions || []).length < 60) return null;
  const hand = new Set(Game.localHands[cur.id] || []);
  const knownHeld = new Set([...hand, ...(Game.localSeen[cur.id] || [])]);
  const unheld = (cards) => cards.filter((c) => !hand.has(c) && !knownHeld.has(c));
  const people = unheld(s.players.filter((p) => p.id !== cur.id).map((p) => personCard(p.id)))
    .concat(s.players.filter((p) => p.id !== cur.id && !hand.has(personCard(p.id))).map((p) => personCard(p.id)))
    .filter((c, i, arr) => arr.indexOf(c) === i);
  const weapons = unheld(WEAPONS.map((w) => weaponCard(w.id)))
    .concat(WEAPONS.filter((w) => !hand.has(weaponCard(w.id))).map((w) => weaponCard(w.id)))
    .filter((c, i, arr) => arr.indexOf(c) === i);
  if (!people.length || !weapons.length) return null;
  // Prefer a slot that deduction already resolved (sound); guess only
  // the slot(s) that are still open.
  const person = botResolveSlot(s.players.map((pl) => personCard(pl.id)), cur.id);
  const weapon = botResolveSlot(WEAPONS.map((w) => weaponCard(w.id)), cur.id);
  return {
    person: (person && person !== personCard(cur.id) ? person : pick(people)).slice('person:'.length),
    weapon: (weapon ? weapon : pick(weapons)).slice('weapon:'.length),
  };
}

/* ---- host handlers: roll / move / end turn / suggest / refute / accuse ---- */
function handleRoll(m) {
  const s = Game.state;
  if (!s || !s.case || s.phase !== 'play' || s.case.pending) return;
  const cur = currentPlayer(s);
  if (!cur || cur.id !== m.id || cur.eliminated || s.case.rolled) return;
  s.case.dice = randInt(1, 6);
  s.case.stepsLeft = s.case.dice;
  s.case.rolled = true;
  clueLog(s.case, cur.name + ' ROLLED A ' + s.case.dice + '.', 'roll');
  Sound.sfx('dice');
  broadcastState();
}

function handleMove(m) {
  const s = Game.state;
  if (!s || !s.case || s.phase !== 'play' || s.case.pending) return;
  const cur = currentPlayer(s);
  if (!cur || cur.id !== m.id || cur.eliminated || !s.case.rolled || s.case.stepsLeft <= 0) return;
  if (typeof m.x !== 'number' || typeof m.y !== 'number') return;
  const reach = boardReachable(cur.pos, s.case.stepsLeft);
  const rec = reach.get(tileKey(m.x, m.y));
  if (!rec) return; // not a legal square — the host is the referee
  cur.pos = { x: m.x, y: m.y };
  const room = boardEntryRoom(m.x, m.y);
  if (room) {
    cur.room = room.id;
    s.case.enteredRoom = true;
    s.case.stepsLeft = 0;
    s.case.visitedRooms = s.case.visitedRooms || [];
    if (!s.case.visitedRooms.includes(room.id)) s.case.visitedRooms.push(room.id);
    clueLog(s.case, cur.name + ' ENTERED ' + (houseRoom(room.id) || {}).name + '.', 'move');
  } else {
    cur.room = null;
    s.case.stepsLeft -= rec.dist;
    clueLog(s.case, cur.name + ' MOVES \u2014 ' + s.case.stepsLeft + ' STEPS LEFT.', 'move');
  }
  Sound.sfx('step');
  broadcastState();
}

function handleEndTurn(m) {
  const s = Game.state;
  if (!s || !s.case || s.phase !== 'play' || s.case.pending) return;
  const cur = currentPlayer(s);
  if (!cur || cur.id !== m.id || cur.eliminated || !s.case.rolled) return;
  clueLog(s.case, cur.name + ' ENDS THE TURN.', 'move');
  advanceTurn();
}

function handleSuggest(m) {
  const s = Game.state;
  if (!s || !s.case || s.phase !== 'play' || s.case.pending) return;
  const cur = currentPlayer(s);
  if (!cur || cur.id !== m.id || cur.eliminated) return;
  if (!cur.room || !s.case.enteredRoom || s.case.stepsLeft !== 0) return;
  const target = s.players.find((p) => p.id === m.person);
  const weapon = WEAPONS.find((w) => w.id === m.weapon);
  if (!target || target.id === m.id || !weapon) return;
  const myHand = Game.localHands[m.id] || [];
  if (myHand.includes(personCard(target.id)) || myHand.includes(weaponCard(weapon.id))) return;
  doSuggestion(m.id, target.id, weapon.id, cur.room);
}

function doSuggestion(byId, person, weapon, room) {
  const s = Game.state;
  const c = s.case;
  const by = s.players.find((p) => p.id === byId);
  if (!by) return;
  const order = [];
  for (let i = 1; i <= s.players.length; i++) {
    const p = s.players[(s.players.indexOf(by) + i) % s.players.length];
    // Eliminated players take no turns and cannot suggest or accuse,
    // but they still refute — their hands stay in play, and only
    // asking everyone keeps "no one could refute" a sound deduction.
    if (p.id !== byId) order.push(p.id);
  }
  const entry = {
    id: uid(), by: byId, person, weapon, room,
    refutedBy: null, status: 'waiting',
  };
  // The named suspect comes into the room, as in the board game.
  // (Their token walks there; they do not get an extra turn for it.)
  const named = s.players.find((pl) => pl.id === person);
  const roomDef = BOARD_ROOMS.find((r) => r.id === room);
  if (named && !named.eliminated && roomDef && named.room !== room) {
    named.pos = { ...roomDef.entry };
    named.room = room;
  }
  c.suggestions = c.suggestions || [];
  c.suggestions.push(entry);
  c.pending = { entryId: entry.id, by: byId, person, weapon, room, order, index: 0, refuterId: null };
  clueLog(c, by.name + ' SUGGESTS: ' +
    cardName(personCard(person), s.players) + ' \u2014 ' + cardName(weaponCard(weapon), s.players) +
    ' \u2014 ' + (houseRoom(room) || {}).name + '.', 'suggest');
  broadcastState();
  askNextRefuter();
}

function askNextRefuter() {
  const s = Game.state;
  if (!s || !s.case || !s.case.pending) return;
  const c = s.case;
  clearTimeout(Game.refuteTimer);
  while (c.pending.index < c.pending.order.length) {
    const refuterId = c.pending.order[c.pending.index];
    const hand = Game.localHands[refuterId] || [];
    const matches = [personCard(c.pending.person), weaponCard(c.pending.weapon), roomCard(c.pending.room)]
      .filter((card) => hand.includes(card));
    if (!matches.length) {
      // Asked and passed: this player holds none of the three.
      // That negative fact is half of all Clue deduction.
      if (Game.localNoHold) {
        if (!Game.localNoHold[refuterId]) Game.localNoHold[refuterId] = new Set();
        for (const card of [personCard(c.pending.person), weaponCard(c.pending.weapon), roomCard(c.pending.room)]) {
          Game.localNoHold[refuterId].add(card);
        }
      }
      c.pending.index++; continue;
    }
    c.pending.refuterId = refuterId;
    const refuter = s.players.find((p) => p.id === refuterId);
    clueLog(c, 'THE FLOOR TURNS TO ' + (refuter ? refuter.name : '????') + '.', 'suggest');
    broadcastState();
    if (refuter && refuter.isBot) {
      Game.refuteTimer = setTimeout(() => {
        const st = Game.state;
        if (!st || !st.case || !st.case.pending || st.case.pending.refuterId !== refuterId) return;
        resolveRefutation(refuterId, pick(matches));
      }, 1000);
    } else {
      sendSecret(refuterId, {
        kind: 'refute-request', entryId: c.pending.entryId,
        by: c.pending.by, person: c.pending.person,
        weapon: c.pending.weapon, room: c.pending.room, cards: matches,
      });
      Game.refuteTimer = setTimeout(() => {
        const st = Game.state;
        if (!st || !st.case || !st.case.pending || st.case.pending.refuterId !== refuterId) return;
        resolveRefutation(refuterId, matches[0]);
      }, 30000);
    }
    return;
  }
  // nobody could refute: only sound as "all three in the envelope" if
  // the suggester holds none of the three themselves (e.g. a suggester
  // standing in a room whose card they hold proves nothing about it).
  const entry = (c.suggestions || []).find((e) => e.id === c.pending.entryId);
  if (entry) { entry.refutedBy = 'none'; entry.status = 'resolved'; }
  const suggesterHand = Game.localHands[c.pending.by] || [];
  const suggesterHoldsOne = suggesterHand.includes(personCard(c.pending.person)) ||
    suggesterHand.includes(weaponCard(c.pending.weapon)) ||
    suggesterHand.includes(roomCard(c.pending.room));
  clueLog(c, suggesterHoldsOne
    ? 'NO ONE COULD REFUTE — BUT YOU HOLD ONE OF THOSE CARDS, SO THIS PROVES NOTHING ABOUT IT.'
    : 'NO ONE COULD REFUTE. THOSE THREE CARDS ARE IN THE ENVELOPE.', 'suggest');
  if (Game.localKnownEnvelope && !suggesterHand.includes(personCard(c.pending.person)) &&
      !suggesterHand.includes(weaponCard(c.pending.weapon)) &&
      !suggesterHand.includes(roomCard(c.pending.room))) {
    Game.localKnownEnvelope.add(personCard(c.pending.person));
    Game.localKnownEnvelope.add(weaponCard(c.pending.weapon));
    Game.localKnownEnvelope.add(roomCard(c.pending.room));
  }
  c.pending = null;
  broadcastState();
  advanceTurn();
}

function resolveRefutation(refuterId, card) {
  const s = Game.state;
  if (!s || !s.case || !s.case.pending || s.case.pending.refuterId !== refuterId) return;
  const c = s.case;
  const hand = Game.localHands[refuterId] || [];
  const matches = [personCard(c.pending.person), weaponCard(c.pending.weapon), roomCard(c.pending.room)];
  if (!hand.includes(card) || !matches.includes(card)) return; // timer stays armed
  clearTimeout(Game.refuteTimer);
  const entry = (c.suggestions || []).find((e) => e.id === c.pending.entryId);
  if (entry) { entry.refutedBy = refuterId; entry.status = 'resolved'; }
  if (!Game.localSeen) Game.localSeen = {};
  if (!Game.localSeen[c.pending.by]) Game.localSeen[c.pending.by] = new Set();
  Game.localSeen[c.pending.by].add(card);
  if (Game.localKnownHolds) {
    if (!Game.localKnownHolds[refuterId]) Game.localKnownHolds[refuterId] = new Set();
    Game.localKnownHolds[refuterId].add(card);
    if (Game.localNoHold && Game.localNoHold[refuterId]) Game.localNoHold[refuterId].delete(card);
  }
  // Every observer learns the refuter holds one of the three. If an
  // observer already knows the refuter does not hold two of them (they
  // hold them themselves, or have deduced it before), the third card
  // is pinned to the refuter. Sound, and it is how Clue is actually won.
  if (Game.localKnownHolds) {
    const triple = [personCard(c.pending.person), weaponCard(c.pending.weapon), roomCard(c.pending.room)];
    for (const obs of s.players) {
      if (obs.id === c.pending.by || obs.id === refuterId) continue;
      const known = new Set([...(Game.localHands[obs.id] || []), ...((Game.localKnownHolds[obs.id]) || [])]);
      const held = triple.filter((t) => known.has(t));
      if (held.length === 2) {
        const third = triple.find((t) => !known.has(t));
        if (third && !Game.localKnownHolds[refuterId]) Game.localKnownHolds[refuterId] = new Set();
        if (third) Game.localKnownHolds[refuterId].add(third);
      }
    }
  }
  const refuter = s.players.find((p) => p.id === refuterId);
  clueLog(c, (refuter ? refuter.name : '????') + ' REFUTES \u2014 AND SHOWS A CARD TO ' +
    (s.players.find((p) => p.id === c.pending.by) || {}).name + '.', 'suggest');
  sendSecret(c.pending.by, {
    kind: 'refuted', by: refuterId, card,
    person: c.pending.person, weapon: c.pending.weapon, room: c.pending.room,
  });
  c.pending = null;
  Sound.sfx('refute');
  broadcastState();
  advanceTurn();
}

function handleRefute(m) {
  const s = Game.state;
  if (!s || !s.case || !s.case.pending) return;
  if (s.case.pending.refuterId !== m.id) return;
  resolveRefutation(m.id, m.card);
}

function handleAccuseClue(m) {
  const s = Game.state;
  if (!s || !s.case || s.phase !== 'play' || s.case.pending) return;
  const cur = currentPlayer(s);
  if (!cur || cur.id !== m.id || cur.eliminated) return;
  resolveAccusation(m.id, m.person, m.weapon, m.room);
}

// Shared by human accusations (via the phone) and bots that have deduced
// the envelope. As in the board game, an accusation names a person, a
// weapon and a room, and may be made from anywhere on the board.
function resolveAccusation(byId, personId, weaponId, roomId) {
  const s = Game.state;
  if (!s || !s.case || s.phase !== 'play' || s.case.pending) return false;
  const cur = s.players.find((p) => p.id === byId);
  if (!cur || cur.eliminated || currentPlayer(s) !== cur) return false; // current player only
  const target = s.players.find((p) => p.id === personId);
  const weapon = WEAPONS.find((w) => w.id === weaponId);
  const room = BOARD_ROOMS.find((r) => r.id === roomId);
  if (!target || target.id === byId || !weapon || !room) return false;
  const env = Game.localEnvelope || {};
  const right = env.person === target.id && env.weapon === weapon.id && env.room === room.id;
  clueLog(s.case, cur.name + ' ACCUSES: ' + target.name + ' \u2014 ' +
    weapon.name + ' \u2014 ' + (houseRoom(room.id) || {}).name + '!', 'accuse');
  if (right) {
    broadcastState();
    endClueGame(cur, true);
  } else {
    cur.eliminated = true;
    clueLog(s.case, 'WRONG. ' + cur.name + ' IS ELIMINATED.', 'accuse');
    broadcastState();
    advanceTurn();
  }
  return true;
}

/* ---- phone senders ---- */
function sendRoll() {
  if (!Game.state) return;
  Net.publish({ t: 'roll', id: Net.myId });
  Sound.click(520);
}
function sendMove(x, y) {
  if (!Game.state) return;
  Net.publish({ t: 'move', id: Net.myId, x, y });
  Sound.click(520);
}
function sendEndTurn() {
  if (!Game.state) return;
  Net.publish({ t: 'endturn', id: Net.myId });
  Sound.click(360);
}
function sendSuggest(person, weapon) {
  if (!Game.state) return;
  Net.publish({ t: 'suggest', id: Net.myId, person, weapon });
  Sound.sfx('pin');
  Game.suggestSel = null;
}
function sendRefute(card) {
  if (!Game.state) return;
  Net.publish({ t: 'refute', id: Net.myId, card });
  Sound.click(520);
  Game.refutePrompt = null;
}
function sendAccuseClue(person, weapon, room) {
  if (!Game.state) return;
  Net.publish({ t: 'accuse-clue', id: Net.myId, person, weapon, room });
  Sound.sfx('lock');
  Game.accuseSel = null;
}

/* ---- the board, drawn ---- */
const boardLastPos = {};
const boardAnims = {}; // playerId -> { path, start }
let boardLastDraw = null;

/* Per-room dressing, drawn in the lower part of each room so the
   label and the door diamond stay readable. Grayscale, pixel-simple. */
const ROOM_STYLE = {
  study:          { floor: '#cfcfd4', alt: '#c2c2ca', wall: '#2c2c34', rug: '#8f1d22', rugIn: '#6e1418' },
  library:        { floor: '#d0d0d6', alt: '#c4c4cc', wall: '#2c2c34', rug: '#a02028', rugIn: '#74181e' },
  pantry:         { floor: '#ccccd2', alt: '#bfbfc7', wall: '#2c2c34', rug: '#55504a', rugIn: '#3d3934' },
  'card-room':    { floor: '#cdccd2', alt: '#c0bfc7', wall: '#2c2c34', rug: '#8f1d22', rugIn: '#6e1418' },
  'billiard-room':{ floor: '#d1d0d4', alt: '#c4c3cb', wall: '#2c2c34', rug: '#a02028', rugIn: '#74181e' },
  conservatory:   { floor: '#d2d2d6', alt: '#c5c5cd', wall: '#2c2c34', rug: '#55554a', rugIn: '#3d3d36' },
  hall:           { floor: '#cfcfd4', alt: '#c2c2ca', wall: '#2c2c34', rug: '#8f1d22', rugIn: '#6e1418' },
  'dining-room':  { floor: '#ceccd2', alt: '#c1bfc7', wall: '#2c2c34', rug: '#8f1d22', rugIn: '#6e1418' },
  sunroom:        { floor: '#d2d2d6', alt: '#c5c5cd', wall: '#2c2c34', rug: '#55554a', rugIn: '#3d3d36' },
};

function drawRoomInterior(ctx, r, cell) {
  const st = ROOM_STYLE[r.id] || ROOM_STYLE.study;
  const ox = r.x * cell, oy = r.y * cell, rw = r.w * cell, rh = r.h * cell;
  const cx = ox + rw / 2, cy = oy + rh / 2;
  const wallH = Math.max(10, Math.round(cell * 0.42));
  const W = 5; // thick stone frame on the sides and bottom
  // light stone-tile floor with grout lines
  ctx.fillStyle = st.floor; ctx.fillRect(ox, oy, rw, rh);
  ctx.fillStyle = st.alt;
  for (let ty = 0; ty < r.h; ty++) for (let tx = 0; tx < r.w; tx++) {
    if ((tx + ty) % 2) ctx.fillRect(ox + tx * cell, oy + ty * cell, cell, cell);
  }
  ctx.fillStyle = '#9a9aa2';
  for (let gx = ox; gx <= ox + rw; gx += cell) ctx.fillRect(gx, oy, 1, rh);
  for (let gy = oy; gy <= oy + rh; gy += cell) ctx.fillRect(ox, gy, rw, 1);
  // rug: red field with an ornate stepped border
  const rugX = ox + W + rw * 0.08, rugY = oy + wallH + 5, rugW = rw - 2 * W - rw * 0.16, rugH = rh - wallH - 15;
  if (rugH > 8) {
    ctx.fillStyle = st.rug; ctx.fillRect(rugX, rugY, rugW, rugH);
    ctx.fillStyle = st.rugIn; ctx.fillRect(rugX + 3, rugY + 3, rugW - 6, rugH - 6);
    ctx.fillStyle = '#d6a84b';
    for (let bx = rugX + 6; bx < rugX + rugW - 4; bx += 9) { ctx.fillRect(bx, rugY + 6, 3, 3); ctx.fillRect(bx, rugY + rugH - 9, 3, 3); }
    for (let by = rugY + 9; by < rugY + rugH - 6; by += 9) { ctx.fillRect(rugX + 6, by, 3, 3); ctx.fillRect(rugX + rugW - 9, by, 3, 3); }
    ctx.fillStyle = st.rug; ctx.strokeRect(rugX + 1.5, rugY + 1.5, rugW - 3, rugH - 3);
  }
  // stone walls: bevelled top band, brick courses, shadow onto the floor
  ctx.fillStyle = st.wall; ctx.fillRect(ox, oy, rw, wallH);
  ctx.fillStyle = '#8a8a8a'; ctx.fillRect(ox, oy, rw, 2);
  ctx.fillStyle = '#0a0a0d';
  for (let bx = ox + 9; bx < ox + rw; bx += 18) ctx.fillRect(bx, oy + 3, 1, wallH - 5);
  for (let by = oy + 8; by < oy + wallH - 2; by += 8) ctx.fillRect(ox, by, rw, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(ox, oy + wallH, rw, 2);
  ctx.fillStyle = '#3a3a42';
  ctx.fillRect(ox, oy, W, rh); ctx.fillRect(ox + rw - W, oy, W, rh);
  ctx.fillRect(ox, oy + rh - W, rw, W);
  ctx.fillStyle = '#8a8a8a';
  ctx.fillRect(ox + W, oy, 1, rh); ctx.fillRect(ox + rw - W - 1, oy, 1, rh);
  ctx.fillRect(ox, oy + rh - W - 1, rw, 1);
  const SHORT = { study: 'STUDY', library: 'LIBRARY', pantry: 'PANTRY', 'card-room': 'CARD',
    'billiard-room': 'BILLIARD', conservatory: 'CONSERVATORY', hall: 'HALL',
    'dining-room': 'DINING', sunroom: 'SUNROOM' };
  const label = SHORT[r.id] || r.id.toUpperCase();
  // doorway on the wall edge the entry tile touches
  const doorW = cell * 0.8;
  ctx.fillStyle = '#050506'; ctx.strokeStyle = '#8a8a8a';
  if (r.entry.y === r.y) {
    ctx.fillRect(r.entry.x * cell + (cell - doorW) / 2, oy, doorW, wallH + 3);
    ctx.strokeRect(r.entry.x * cell + (cell - doorW) / 2 + 0.5, oy + 0.5, doorW - 1, wallH + 2);
  } else if (r.entry.y === r.y + r.h - 1) {
    ctx.fillRect(r.entry.x * cell + (cell - doorW) / 2, oy + rh - wallH - 3, doorW, wallH + 3);
    ctx.strokeRect(r.entry.x * cell + (cell - doorW) / 2 + 0.5, oy + rh - wallH - 2.5, doorW - 1, wallH + 2);
  } else if (r.entry.x === r.x) {
    ctx.fillRect(ox, r.entry.y * cell + (cell - doorW) / 2, wallH + 3, doorW);
    ctx.strokeRect(ox + 0.5, r.entry.y * cell + (cell - doorW) / 2 + 0.5, wallH + 2, doorW - 1);
  } else {
    ctx.fillRect(ox + rw - wallH - 3, r.entry.y * cell + (cell - doorW) / 2, wallH + 3, doorW);
    ctx.strokeRect(ox + rw - wallH - 2.5, r.entry.y * cell + (cell - doorW) / 2 + 0.5, wallH + 2, doorW - 1);
  }
  // --- 3D-ish furniture: drop shadow, extruded side, lit top face ---
  const WOOD = '#7d5a38', WOOD_D = '#4a3220', WOOD_S = '#5d4028';
  const shadow = (x, y, w, h) => { ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.fillRect(x + 3, y + 4, w, h); };
  const box = (x, y, w, h, top, side, edge) => { // top-down block with a 2px extrusion
    shadow(x, y, w, h);
    ctx.fillStyle = side || WOOD_S; ctx.fillRect(x + 2, y + 2, w, h);
    ctx.fillStyle = top || WOOD; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = edge || '#a8845a'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x + w - 1, y, 1, h);
  };
  const books = (x, y, w, h) => { // wooden shelf unit, spines on every row
    box(x, y, w, h, WOOD, WOOD_D);
    const cols = ['#7a1518', '#55555f', '#b82830', '#8a8a8a', '#3a3a42', '#d6d6da'];
    for (let sy = y + 4; sy + 8 < y + h - 1; sy += 12) {
      for (let bx = x + 3; bx < x + w - 4; bx += 4) {
        ctx.fillStyle = cols[(Math.floor(bx / 4) + Math.floor(sy / 12) * 2) % 6];
        ctx.fillRect(bx, sy, 3, 7);
      }
      ctx.fillStyle = '#2c2014'; ctx.fillRect(x + 2, sy + 8, w - 4, 1);
    }
  };
  const plant = (x, y, s) => { // potted plant: terracotta pot, leafy crown
    box(x - s * 0.32, y, s * 0.64, s * 0.42, '#a8573a', '#7a3a24', '#d6a884');
    ctx.fillStyle = '#3f7a3a';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x - s * 0.5 + i * s * 0.25, y - s * 0.85);
      ctx.lineTo(x + s * 0.5 - (4 - i) * s * 0.25, y - s * 0.85); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#8fd07a'; ctx.fillRect(x - 1, y - s * 0.6, 2, 2);
  };
  const chair = (x, y, s, back) => { // y = seat centre, back faces up the room
    shadow(x - s / 2, y - s * 0.3, s, s * 0.5);
    box(x - s / 2, y - s * 0.68, s, s * 0.4, back || '#7a1518', WOOD_D); // back
    box(x - s / 2, y - s * 0.3, s, s * 0.32, back || '#7a1518', WOOD_D); // seat
    ctx.fillStyle = WOOD_D; ctx.fillRect(x - s / 2 + 1, y + s * 0.02, 2, s * 0.3); ctx.fillRect(x + s / 2 - 3, y + s * 0.02, 2, s * 0.3);
  };
  const armchair = (x, y, s) => {
    shadow(x - s / 2, y - s * 0.4, s, s * 0.55);
    box(x - s / 2, y - s * 0.78, s, s * 0.5, '#8f1d22', WOOD_D);
    box(x - s / 2, y - s * 0.34, s, s * 0.36, '#b82830', WOOD_D);
    ctx.fillStyle = WOOD; ctx.fillRect(x - s / 2, y - s * 0.5, s * 0.16, s * 0.5); ctx.fillRect(x + s / 2 - s * 0.16, y - s * 0.5, s * 0.16, s * 0.5);
  };
  const bench = (x, y, w) => box(x - w / 2, y, w, 7, '#b82830', WOOD_D);
  const settee = (x, y, w) => {
    shadow(x - w / 2, y - 8, w, 10);
    box(x - w / 2, y - 10, w, 8, '#8f1d22', WOOD_D);
    box(x - w / 2, y - 2, w, 6, '#b82830', WOOD_D);
    ctx.fillStyle = '#2c2014'; ctx.fillRect(x, y - 2, 1, 6);
  };
  const sconce = (x, y) => {
    ctx.fillStyle = 'rgba(242,200,75,0.14)'; ctx.fillRect(x - 6, y - 5, 13, 13);
    ctx.fillStyle = '#77777f'; ctx.fillRect(x, y, 1, 5);
    ctx.fillStyle = '#f2c84b'; ctx.fillRect(x - 1, y - 2, 3, 2);
    ctx.fillStyle = '#e05a4a'; ctx.fillRect(x, y - 3, 1, 1);
  };
  const candelabra = (x, y) => {
    shadow(x - 6, y + 4, 12, 3);
    ctx.fillStyle = '#77777f'; ctx.fillRect(x, y, 1, 6); ctx.fillRect(x - 5, y + 2, 11, 1);
    for (const dx of [-5, 0, 5]) {
      ctx.fillStyle = '#8a8a8a'; ctx.fillRect(x + dx, y - 2, 1, 3);
      ctx.fillStyle = '#f2c84b'; ctx.fillRect(x + dx - 1, y - 4, 3, 2);
    }
  };
  const chandelier = (x, yTop) => {
    ctx.fillStyle = 'rgba(242,200,75,0.10)'; ctx.fillRect(x - 10, yTop + 8, 20, 12);
    ctx.fillStyle = '#55555f'; ctx.fillRect(x, yTop, 1, 7); ctx.fillRect(x - 7, yTop + 7, 15, 1);
    for (const dx of [-6, -2, 2, 6]) { ctx.fillStyle = '#8a8a8a'; ctx.fillRect(x + dx, yTop + 4, 1, 4); ctx.fillStyle = '#f2c84b'; ctx.fillRect(x + dx - 1, yTop + 2, 3, 2); }
  };
  const fireplace = (x, y, w, h) => { // stone surround, glowing fire
    ctx.fillStyle = 'rgba(242,120,60,0.18)'; ctx.fillRect(x - 4, y + 4, w + 8, h + 4);
    box(x, y, w, h, '#8a8a8a', '#4a4a52', '#b0b0b8');
    ctx.fillStyle = '#0a0a0d'; ctx.fillRect(x + 4, y + 4, w - 8, h - 6);
    ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x + 5, y + h - 6, w - 10, 2);
    ctx.fillStyle = '#7a1518'; ctx.fillRect(x + w / 2 - 4, y + h - 8, 8, 4);
    ctx.fillStyle = '#e05a4a'; ctx.fillRect(x + w / 2 - 3, y + h - 12, 6, 4);
    ctx.fillStyle = '#f2c84b'; ctx.fillRect(x + w / 2 - 1, y + h - 15, 3, 3);
    ctx.fillStyle = '#8a8a8a'; ctx.fillRect(x + 2, y + h - 5, 1, 2); ctx.fillRect(x + w - 3, y + h - 5, 1, 2);
    box(x - 2, y - 2, w + 4, 3, '#9a9aa2', '#55555f'); // mantel shelf
    ctx.fillStyle = '#f2c84b'; ctx.fillRect(x + w - 6, y - 6, 2, 4); // candle on the mantel
  };
  const statue = (x, y, s) => { // on a stepped stone pedestal
    box(x - s * 0.34, y - s * 0.16, s * 0.68, s * 0.16, '#9a9aa2', '#4a4a52');
    box(x - s * 0.44, y - s * 0.07, s * 0.88, s * 0.07, '#77777f', '#3a3a42');
    ctx.fillStyle = '#8a8a8a'; ctx.fillRect(x - s * 0.24, y - s * 0.86, s * 0.48, s * 0.7);
    ctx.fillStyle = '#9a9aa2'; ctx.fillRect(x - s * 0.31, y - s * 0.86, s * 0.62, s * 0.12);
    ctx.fillStyle = '#55555f'; ctx.fillRect(x - s * 0.42, y - s * 0.78, 2, s * 0.42); ctx.fillRect(x + s * 0.42 - 2, y - s * 0.78, 2, s * 0.42);
    ctx.fillStyle = '#d6d6da'; ctx.fillRect(x - 2, y - s - 4, 4, 4);
  };
  const portrait = (x, y, w, h) => {
    box(x, y, w, h, '#3a2c1a', '#2c2014', '#a8845a');
    ctx.fillStyle = '#1d1d22'; ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    ctx.fillStyle = '#3a3a42'; ctx.fillRect(x + w / 2 - 2, y + 5, 4, 2);
    ctx.fillStyle = '#d6d6da'; ctx.fillRect(x + w / 2 - 2, y + 7, 4, 4);
    ctx.fillStyle = (x % 2) ? '#7a1518' : '#55555f'; ctx.fillRect(x + 4, y + h - 8, w - 8, 5);
  };
  const tableLamp = (x, y) => {
    ctx.fillStyle = 'rgba(242,200,75,0.14)'; ctx.fillRect(x - 8, y - 18, 16, 16);
    ctx.fillStyle = '#4a3220'; ctx.fillRect(x - 3, y - 2, 6, 2); ctx.fillRect(x, y - 10, 1, 8);
    ctx.fillStyle = '#f2c84b'; ctx.fillRect(x - 4, y - 15, 8, 4);
  };
  const globe = (x, y) => {
    ctx.fillStyle = '#4a3220'; ctx.fillRect(x - 1, y - 6, 2, 6); ctx.fillRect(x - 4, y - 1, 8, 1);
    ctx.beginPath(); ctx.arc(x, y - 12, 6, 0, Math.PI * 2); ctx.fillStyle = '#2f5aa8'; ctx.fill(); ctx.strokeStyle = '#a8845a'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x, y - 6); ctx.stroke();
    ctx.fillStyle = '#3f7a3a'; ctx.fillRect(x - 4, y - 14, 3, 3); ctx.fillRect(x + 1, y - 11, 3, 3);
  };
  const barrel = (x, y, s) => {
    box(x - s / 2, y - s, s, s, '#8a6a42', '#4a3220');
    ctx.fillStyle = '#77777f'; ctx.fillRect(x - s / 2, y - s * 0.68, s, 1); ctx.fillRect(x - s / 2, y - s * 0.32, s, 1);
  };
  const sack = (x, y, s) => box(x - s / 2, y - s, s, s, '#8a8a92', '#55555f');
  const vine = (x, y, h) => {
    ctx.fillStyle = '#55555f'; ctx.fillRect(x, y, 1, h);
    ctx.fillStyle = '#3f7a3a';
    for (let i = 0; i * 9 < h; i++) { ctx.fillRect(x - 3, y + 3 + i * 9, 3, 4); ctx.fillRect(x + 1, y + 7 + i * 9, 3, 4); }
  };
  const fountain = (x, y) => {
    box(x - 12, y, 24, 6, '#9a9aa2', '#4a4a52');
    ctx.fillStyle = '#8a8a8a'; ctx.fillRect(x - 10, y + 1, 20, 2);
    box(x - 7, y - 8, 14, 4, '#9a9aa2', '#4a4a52');
    ctx.fillStyle = '#55555f'; ctx.fillRect(x - 1, y - 15, 2, 7); ctx.fillRect(x - 3, y - 17, 6, 2);
    ctx.fillStyle = '#d6d6da'; ctx.fillRect(x - 1, y - 20, 2, 3);
  };
  const teaTable = (x, y) => {
    ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.fillRect(x - cell * 0.3 + 3, y - cell * 0.3 + 4, cell * 0.6, cell * 0.6);
    ctx.beginPath(); ctx.arc(x, y, cell * 0.3, 0, Math.PI * 2); ctx.fillStyle = WOOD; ctx.fill(); ctx.strokeStyle = '#a8845a'; ctx.stroke();
    box(x - 3, y - 2, 6, 4, '#8a8a8a', '#55555f'); ctx.fillStyle = '#f2c84b'; ctx.fillRect(x + 4, y - 2, 2, 2);
  };
  const wineRack = (x, y, w, h) => {
    box(x, y, w, h, '#3a2c1a', '#2c2014');
    for (let ry = y + 4; ry + 6 < y + h - 1; ry += 9) {
      for (let bx = x + 3; bx < x + w - 4; bx += 4) {
        ctx.fillStyle = (bx % 8) ? '#7a1518' : '#55555f'; ctx.fillRect(bx, ry, 3, 5);
      }
      ctx.fillStyle = '#2c2014'; ctx.fillRect(x + 2, ry + 6, w - 4, 1);
    }
  };
  const sideboard = (x, y, w) => {
    box(x, y, w, 8, WOOD, WOOD_D);
    ctx.fillStyle = '#2c2014'; ctx.fillRect(x + w / 2 - 1, y + 3, 2, 2);
  };
  const fy = oy + wallH;
  switch (r.id) {
    case 'study':
      books(ox + W + 1, fy + 2, rw * 0.24, rh - wallH - 14);
      books(ox + rw - W - rw * 0.24 - 1, fy + 2, rw * 0.24, rh - wallH - 14);
      fireplace(cx - rw * 0.16, oy + wallH - 4, rw * 0.32, 18);
      box(cx - rw * 0.2, fy + rh * 0.42, rw * 0.4, 10, WOOD, WOOD_D);
      ctx.fillStyle = '#f2f2f5'; ctx.fillRect(cx - 7, fy + rh * 0.42 - 3, 14, 4);
      ctx.fillStyle = '#0a0a0d'; ctx.fillRect(cx + 2, fy + rh * 0.42 - 2, 1, 3);
      tableLamp(cx - rw * 0.16, fy + rh * 0.42);
      globe(cx + rw * 0.3, fy + rh * 0.55);
      armchair(cx - rw * 0.3, fy + rh * 0.74, cell * 0.55); armchair(cx + rw * 0.3, fy + rh * 0.74, cell * 0.55);
      sideboard(ox + W + 2, oy + rh - 18, rw * 0.28); plant(ox + W + 8, oy + rh - 18, cell * 0.4);
      plant(ox + rw - W - 8, fy + 6, cell * 0.45);
      sconce(ox + W + 2, fy + 3); sconce(ox + rw - W - 3, fy + 3);
      break;
    case 'library':
      books(ox + W + 1, fy + 2, rw - 2 * W - 2, 34);
      books(ox + W + 1, fy + 48, rw * 0.3, rh - wallH - 52);
      box(cx - rw * 0.22, cy + 4, rw * 0.44, 8, WOOD, WOOD_D);
      ctx.fillStyle = '#f2f2f5'; ctx.fillRect(cx - 6, cy, 12, 4);
      tableLamp(cx - rw * 0.18, cy + 4);
      armchair(ox + W + cell * 0.42, cy + 8, cell * 0.5); armchair(ox + rw - W - cell * 0.42, cy + 8, cell * 0.5);
      // ladder leaning on the top shelf
      ctx.fillStyle = '#7d5a38'; ctx.fillRect(cx + rw * 0.28, fy + 2, 2, 40); ctx.fillRect(cx + rw * 0.28 + 8, fy + 2, 2, 40);
      ctx.fillStyle = '#a8845a'; for (let ly = fy + 8; ly < fy + 38; ly += 7) ctx.fillRect(cx + rw * 0.28, ly, 10, 1);
      portrait(ox + rw - W - 14, oy + 4, 10, 14);
      sconce(ox + W + 2, fy + 2); sconce(ox + rw - W - 3, fy + 2);
      break;
    case 'pantry':
      for (const side of [0, 1]) {
        const sx = side ? ox + rw - W - cell * 0.7 : ox + W + 1;
        box(sx, fy + 2, cell * 0.7, rh - wallH - 10, '#5d4028', '#3a2c1a');
        for (let jy = fy + 6; jy < oy + rh - 10; jy += 10) {
          ctx.fillStyle = '#77777f'; ctx.fillRect(sx + 3, jy, 5, 6);
          ctx.fillStyle = '#b82830'; ctx.fillRect(sx + 3, jy + 3, 5, 1);
        }
      }
      box(cx - rw * 0.22, fy + rh * 0.34, rw * 0.44, 8, '#8a8a8a', '#4a4a52');
      for (const dx of [-0.12, 0, 0.12]) { ctx.fillStyle = '#77777f'; ctx.fillRect(cx + dx * rw - 2, fy + rh * 0.34 - 6, 5, 6); ctx.fillStyle = '#b82830'; ctx.fillRect(cx + dx * rw - 2, fy + rh * 0.34 - 3, 5, 1); }
      sack(cx - rw * 0.3, fy + rh * 0.58, 13); sack(cx + rw * 0.3, fy + rh * 0.58, 13);
      barrel(ox + W + cell * 0.32, oy + rh - 14, 16); barrel(ox + rw - W - cell * 0.32, oy + rh - 14, 16);
      vine(cx, oy + wallH, 20);
      sconce(cx, fy + 2);
      break;
    case 'card-room':
      chandelier(cx, oy);
      portrait(ox + W + 1, fy + rh * 0.28, 9, 12); portrait(ox + rw - W - 10, fy + rh * 0.28, 9, 12);
      box(cx - rw * 0.32, cy - rh * 0.12, rw * 0.64, rh * 0.26, '#7a1518', WOOD_D);
      ctx.fillStyle = '#b82830'; ctx.fillRect(cx - rw * 0.28, cy - rh * 0.09, rw * 0.56, rh * 0.2);
      chair(cx - rw * 0.32, cy - rh * 0.3, cell * 0.5); chair(cx + rw * 0.32, cy - rh * 0.3, cell * 0.5);
      chair(cx - rw * 0.32, cy + rh * 0.22, cell * 0.5); chair(cx + rw * 0.32, cy + rh * 0.22, cell * 0.5);
      ctx.fillStyle = '#f2f2f5'; ctx.fillRect(cx - 2, cy - 2, 4, 4);
      for (const dx of [-0.16, 0.16]) for (let k = 0; k < 3; k++) {
        ctx.fillStyle = ['#d6d6da', '#f2f2f5', '#55555f'][k]; ctx.fillRect(cx + dx * rw - 2, cy + k * 2 - 2, 4, 2);
      }
      box(ox + W + 2, fy + rh * 0.62, 16, 5, WOOD, WOOD_D);
      tableLamp(ox + W + 10, fy + rh * 0.62);
      break;
    case 'billiard-room':
      for (const side of [0, 1]) {
        const rx = side ? ox + rw - W - 5 : ox + W + 1;
        ctx.fillStyle = '#4a3220'; ctx.fillRect(rx, fy + rh * 0.28, 3, rh * 0.4);
        ctx.fillStyle = '#d6d6da';
        for (let i = 0; i < 4; i++) ctx.fillRect(side ? rx - 7 : rx + 1, fy + rh * 0.3 + i * 9, 8, 1);
      }
      portrait(ox + W + 8, oy + 4, 12, 16); portrait(ox + rw - W - 20, oy + 4, 12, 16);
      sconce(ox + rw - W - 3, fy + 3); sconce(ox + W + 2, fy + 3);
      box(cx - rw * 0.36, cy - rh * 0.2, rw * 0.72, rh * 0.4, '#7a1518', WOOD_D);
      ctx.fillStyle = '#7a1518'; ctx.fillRect(cx - rw * 0.32, cy - rh * 0.16, rw * 0.64, rh * 0.32);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.fillStyle = '#0a0a0d'; ctx.fillRect(cx + dx * rw * 0.32 - 2, cy + dy * rh * 0.16 - 2, 4, 4);
      }
      ctx.fillStyle = '#f2f2f5'; ctx.fillRect(cx - 2, cy - 2, 4, 4);
      ctx.fillStyle = '#b82830'; ctx.fillRect(cx + rw * 0.12, cy - 2, 4, 4);
      ctx.fillStyle = '#d6d6da'; ctx.fillRect(cx - rw * 0.1, cy - 2, 4, 4);
      ctx.fillStyle = '#d6d6da'; ctx.fillRect(cx + rw * 0.1, cy - rh * 0.05, 8, 2);
      armchair(ox + rw - W - cell * 0.3, fy + rh * 0.74, cell * 0.5);
      break;
    case 'conservatory': {
      const baseY = oy + rh * 0.42, rad = Math.min(rw, rh) * 0.42;
      ctx.beginPath(); ctx.arc(cx, baseY, rad, Math.PI, 0);
      ctx.fillStyle = 'rgba(200,210,220,0.12)'; ctx.fill();
      ctx.strokeStyle = '#8a8a8a'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, baseY, rad, Math.PI, 0); ctx.stroke();
      for (const f of [-0.8, -0.4, 0, 0.4, 0.8]) {
        ctx.beginPath(); ctx.moveTo(cx + f * rad, oy + wallH); ctx.lineTo(cx + f * rad, baseY); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(cx - rad, oy + wallH + 4); ctx.lineTo(cx + rad, oy + wallH + 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - rad, baseY); ctx.lineTo(cx + rad, baseY); ctx.stroke();
      vine(cx - rad * 0.6, baseY, 20); vine(cx + rad * 0.6, baseY, 20);
      box(ox + W + 1, fy + rh * 0.3, 10, rh * 0.42, '#5d4028', '#3a2c1a');
      box(ox + rw - W - 11, fy + rh * 0.3, 10, rh * 0.42, '#5d4028', '#3a2c1a');
      plant(ox + W + 6, fy + rh * 0.32, cell * 0.55); plant(ox + rw - W - 6, fy + rh * 0.32, cell * 0.55);
      plant(ox + W + 6, fy + rh * 0.62, cell * 0.55); plant(ox + rw - W - 6, fy + rh * 0.62, cell * 0.55);
      plant(ox + W + cell * 0.4, oy + rh - 8, cell * 0.7); plant(ox + rw - W - cell * 0.4, oy + rh - 8, cell * 0.7);
      fountain(cx, cy + rh * 0.12);
      bench(cx, oy + rh - 26, rw * 0.4);
      teaTable(ox + W + cell * 0.4, cy);
      break; }
    case 'hall':
      ctx.fillStyle = '#8f1d22'; ctx.fillRect(cx - rw * 0.16, fy + 2, rw * 0.32, rh - wallH - 12);
      ctx.fillStyle = '#b82830'; ctx.fillRect(cx - rw * 0.16 + 2, fy + 4, rw * 0.32 - 4, rh - wallH - 16);
      ctx.fillStyle = '#8f1d22';
      for (let sy = fy + 12; sy < oy + rh - 12; sy += 9) ctx.fillRect(cx - rw * 0.16 + 2, sy, rw * 0.32 - 4, 1);
      statue(ox + rw * 0.22, oy + rh * 0.62, cell * 0.85); statue(ox + rw * 0.78, oy + rh * 0.62, cell * 0.85);
      chandelier(cx, oy);
      portrait(ox + W + 10, oy + 4, 12, 16); portrait(ox + rw - W - 22, oy + 4, 12, 16);
      box(ox + W + 1, fy + 2, 10, rh - wallH - 14, '#3a2c1a', '#2c2014');
      ctx.fillStyle = '#d6d6da'; ctx.fillRect(ox + W + 4, fy + 6, 4, 6);
      ctx.fillStyle = '#55555f'; ctx.fillRect(ox + W + 5, fy + 14, 1, rh - wallH - 26);
      candelabra(ox + rw * 0.22, fy + 4); candelabra(ox + rw * 0.78, fy + 4);
      bench(cx, oy + rh - 26, rw * 0.3);
      break;
    case 'dining-room':
      sideboard(cx - rw * 0.3, fy + 2, rw * 0.6);
      for (const dx of [-0.2, 0, 0.2]) { ctx.fillStyle = '#8a8a8a'; ctx.fillRect(cx + dx * rw, fy - 2, 1, 2); ctx.fillStyle = '#f2c84b'; ctx.fillRect(cx + dx * rw - 1, fy - 4, 3, 2); }
      chandelier(cx, oy);
      box(cx - rw * 0.36, cy - rh * 0.14, rw * 0.72, rh * 0.28, WOOD, WOOD_D);
      ctx.fillStyle = '#f2f2f5';
      for (let i = -1; i <= 1; i++) { ctx.fillRect(cx + i * rw * 0.22 - 3, cy - rh * 0.05, 6, 3); ctx.fillRect(cx + i * rw * 0.22 - 3, cy + rh * 0.06, 6, 3); }
      ctx.fillStyle = '#8a8a8a';
      for (let i = -1; i <= 1; i++) { ctx.fillRect(cx + i * rw * 0.22, cy - rh * 0.1, 1, 3); ctx.fillRect(cx + i * rw * 0.22, cy + rh * 0.1, 1, 3); }
      candelabra(cx, cy - 3);
      for (const dx of [-0.36, 0, 0.36]) {
        chair(cx + dx * rw, cy - rh * 0.3, cell * 0.5);
        chair(cx + dx * rw, cy + rh * 0.3, cell * 0.5);
      }
      wineRack(ox + rw - W - 12, fy + rh * 0.3, 10, rh * 0.4);
      sconce(ox + W + 2, fy + 3); sconce(ox + rw - W - 3, fy + 3);
      break;
    case 'sunroom':
      ctx.strokeStyle = '#77777f';
      ctx.strokeRect(ox + W + 2, oy + 1, rw - 2 * W - 4, wallH - 1);
      ctx.beginPath(); ctx.moveTo(cx, oy + 1); ctx.lineTo(cx, oy + wallH); ctx.moveTo(ox + W + 2, oy + wallH / 2); ctx.lineTo(ox + rw - W - 2, oy + wallH / 2); ctx.stroke();
      ctx.fillStyle = 'rgba(235,235,242,0.25)'; ctx.fillRect(ox + W + 4, oy + 2, rw - 2 * W - 8, wallH - 3);
      box(ox + W + 3, fy + 1, rw * 0.3, 5, '#5d4028', '#3a2c1a');
      box(ox + rw - W - 3 - rw * 0.3, fy + 1, rw * 0.3, 5, '#5d4028', '#3a2c1a');
      plant(ox + W + 9, fy + 3, cell * 0.4); plant(ox + rw - W - 9, fy + 3, cell * 0.4);
      teaTable(cx, cy);
      armchair(ox + W + cell * 0.5, cy, cell * 0.5); armchair(ox + rw - W - cell * 0.5, cy, cell * 0.5);
      plant(ox + W + cell * 0.4, oy + rh - 8, cell * 0.7); plant(ox + rw - W - cell * 0.4, oy + rh - 8, cell * 0.7);
      settee(cx, oy + rh - 28, rw * 0.5);
      break;
  }

  // name plaque: dark plate with a red border, bottom centre
  let fs = Math.max(9, Math.round(cell * 0.16));
  // On small (phone) boards the floor would clip long labels: shrink
  // only until the measured text fits the room, never below 6px.
  ctx.font = fs + 'px "Press Start 2P", monospace';
  while (fs > 6 && ctx.measureText(label).width + 10 > rw - 8) {
    fs -= 1;
    ctx.font = fs + 'px "Press Start 2P", monospace';
  }
  const plateW = Math.min(rw - 8, label.length * fs + 10);
  const plateY = oy + rh - (fs + 4);
  ctx.fillStyle = '#0c0c0f'; ctx.fillRect(cx - plateW / 2, plateY, plateW, fs + 4);
  ctx.strokeStyle = '#b82830'; ctx.lineWidth = 1;
  ctx.strokeRect(cx - plateW / 2 + 0.5, plateY + 0.5, plateW - 1, fs + 3);
  ctx.fillStyle = '#e6e6ea'; ctx.font = fs + 'px "Press Start 2P", monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, plateY + fs / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

/* The board, drawn. A camera eases toward the player whose turn it
   is (zoom 1.12, clamped so the manor always fills the canvas), so
   the action glides between turns instead of cutting. Tokens walk
   along their path with stride-synced frames and a step bob. */
const boardFx = {}; // playerId -> time a room-entry ring started
const boardDiceFx = {}; // playerId -> time the dice started tumbling
function drawBoard(cv, s, c, opts) {
  if (!cv || !s || !s.case) return;
  // Fill whatever box CSS gives the canvas: internal resolution tracks
  // the displayed size so the board stretches edge to edge instead of
  // sitting as a square in the middle of a wide screen.
  if (cv.clientWidth > 0 && (cv.width !== cv.clientWidth || cv.height !== cv.clientHeight)) {
    cv.width = cv.clientWidth; cv.height = cv.clientHeight;
  }
  boardLastDraw = { cv, s, c, opts: opts || {} };
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const cell = W / 11;
  // The whole manor, always: the board is the screen. No camera
  // zoom into rooms — every room stays visible at all times.
  const curP = s.players[s.case.turn];
  const camScale = 1;
  const tx = 0, ty = 0;
  if (!cv._cam) cv._cam = { x: tx, y: ty, scale: camScale };
  const cam = cv._cam;
  const camDist = Math.hypot(tx - cam.x, ty - cam.y);
  if (camDist > 0.4 || Math.abs(camScale - cam.scale) > 0.005) {
    cam.x += (tx - cam.x) * 0.07; cam.y += (ty - cam.y) * 0.07;
    cam.scale += (camScale - cam.scale) * 0.06;
  } else { cam.x = tx; cam.y = ty; cam.scale = camScale; }
  cv._camDrawn = { x: cam.x, y: cam.y, scale: cam.scale, width: W, height: H };
  ctx.fillStyle = '#0a0a0d';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-W / 2 - cam.x, -H / 2 - cam.y);
  // corridors: checkerboard stone
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 11; x++) {
      if (boardRoomAt(x, y)) continue;
      ctx.fillStyle = (x + y) % 2 ? '#1c1c22' : '#22222a';
      ctx.fillRect(x * cell, y * cell, cell, cell);
      ctx.strokeStyle = '#141418';
      ctx.strokeRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
    }
  }
  // rooms: proper interiors — floors, walls, doors, furniture
  for (const r of BOARD_ROOMS) {
    drawRoomInterior(ctx, r, cell, cell);
  }
  // reachable highlights for the player about to move
  // TV (non-interactive) shows the mover's legal squares; a phone
  // shows them only on its own turn.
  const myTurn = s.players[s.case.turn] &&
    (!opts.interactive || s.players[s.case.turn].id === Net.myId) &&
    !s.case.pending &&
    s.case.rolled && s.case.stepsLeft > 0 && !s.players[s.case.turn].eliminated;
  if (myTurn) {
    const me = s.players[s.case.turn];
    const reach = boardReachable(me.pos, s.case.stepsLeft);
    const pulse = 0.5 + 0.3 * Math.sin(performance.now() / 220);
    for (const k of reach.keys()) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(214,58,63,' + pulse.toFixed(2) + ')';
      ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, cell - 6);
    }
  }
  // tokens, animated along their path when a move lands
  const byTile = {};
  for (const p of s.players) {
    const last = boardLastPos[p.id];
    if (!last || !p.pos || (last.x !== p.pos.x || last.y !== p.pos.y)) {
      if (last && p.pos && !boardAnims[p.id]) {
        const path = boardPath(last, p.pos, 99) || [last, p.pos];
        if (path.length > 1) boardAnims[p.id] = { path, start: performance.now() };
      }
      boardLastPos[p.id] = { x: p.pos.x, y: p.pos.y };
    }
  }
  let anyAnim = camDist > 0.4 || Math.abs(camScale - cam.scale) > 0.005;
  for (const p of s.players) {
    if (!p.pos) continue;
    let disp = { x: p.pos.x, y: p.pos.y };
    let moving = false, bob = 0, strideFrac = 0;
    const anim = boardAnims[p.id];
    if (anim) {
      const elapsed = performance.now() - anim.start;
      const segMs = 140;
      const seg = Math.min(anim.path.length - 2, Math.floor(elapsed / segMs));
      const raw = Math.min(1, (elapsed - seg * segMs) / segMs);
      // ease each step in and out: a step, a settle, a step
      strideFrac = raw;
      const frac = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      const a = anim.path[seg], b = anim.path[seg + 1] || a;
      disp = { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac };
      bob = -2 * Math.sin(raw * Math.PI);
      moving = true;
      if (elapsed >= (anim.path.length - 1) * segMs) {
        delete boardAnims[p.id];
        if (p.room) boardFx[p.id] = performance.now(); // room-entry ring
      } else anyAnim = true;
    }
    const sameTile = (byTile[tileKey(Math.round(disp.x), Math.round(disp.y))] || 0);
    byTile[tileKey(Math.round(disp.x), Math.round(disp.y))] = sameTile + 1;
    const ox = sameTile ? (sameTile - 1) * 14 - 7 : 0;
    const oy = sameTile ? -(sameTile - 1) * 6 : 0;
    const av = avatarById(p.avatar, p.color);
    const rows = moving && av.walk ? av.walk[Math.min(3, Math.floor(strideFrac * 4))] : av.rows;
    const scale = cell >= 40 ? 1.5 : 1; // small on the board: 21x30 (TV) / 14x20 (phone)
    const w = rows[0].length * scale, h = rows.length * scale;
    const px = Math.round((disp.x + 0.5) * cell - w / 2 + ox);
    const py = Math.max(0, Math.round((disp.y + 1) * cell - h + 2 + bob + oy)); // top row: never clip the head
    ctx.save();
    if (p.eliminated) ctx.globalAlpha = 0.35;
    drawSprite(ctx, rows, px, py, scale);
    ctx.restore();
    if (s.players[s.case.turn] && s.players[s.case.turn].id === p.id && !p.eliminated) {
      ctx.strokeStyle = '#f2f2f5';
      ctx.lineWidth = 2;
      ctx.strokeRect((disp.x + 0.5) * cell - w / 2 - 2, (disp.y + 1) * cell - h - 4, w + 4, h + 4);
    }
    if (p.eliminated) {
      ctx.strokeStyle = '#f2f2f5';
      ctx.lineWidth = 2;
      const cx = (disp.x + 0.5) * cell, cy = (disp.y + 1) * cell - h / 2;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 8); ctx.lineTo(cx + 8, cy + 8);
      ctx.moveTo(cx + 8, cy - 8); ctx.lineTo(cx - 8, cy + 8);
      ctx.stroke();
    }
    // dice: tumbles above the rolling player's head, settles on the roll
    if (s.players[s.case.turn] && s.players[s.case.turn].id === p.id && c.rolled && c.dice) {
      if (!boardDiceFx[p.id]) boardDiceFx[p.id] = performance.now();
      const age = performance.now() - boardDiceFx[p.id];
      { // tumble, then stay settled until turn ends
        const face = age < 650 ? 1 + Math.floor(age / 90) % 6 : c.dice;
        const dy = age < 650 ? Math.round(Math.sin(age / 90) * 2) : 0;
        const size = Math.max(12, Math.round(cell * 0.4));
        const dx = (disp.x + 0.5) * cell - size / 2, dyy = Math.max(2, py - size - 8 + dy);
        ctx.save();
        // no fade-out: the die stays settled until the turn ends
        ctx.fillStyle = '#f2f2f5'; ctx.fillRect(dx, dyy, size, size);
        ctx.strokeStyle = '#0a0a0d'; ctx.lineWidth = 2; ctx.strokeRect(dx + 1, dyy + 1, size - 2, size - 2);
        ctx.fillStyle = '#d63a3f';
        const pip = (gx, gy) => ctx.fillRect(dx + size * (0.25 + 0.25 * gx), dyy + size * (0.25 + 0.25 * gy), Math.max(2, size * 0.14), Math.max(2, size * 0.14));
        const PIPS = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]] };
        for (const [gx, gy] of PIPS[face] || []) pip(gx, gy);
        ctx.restore();
        if (age < 1100) anyAnim = true;
      }
    } else if (boardDiceFx[p.id]) delete boardDiceFx[p.id];
    // room-entry ring: a diamond opens around the newcomer and fades
    if (boardFx[p.id]) {
      const age = performance.now() - boardFx[p.id];
      if (age < 650) {
        const r = 8 + (age / 650) * 18;
        ctx.strokeStyle = 'rgba(242,242,245,' + (1 - age / 650).toFixed(2) + ')';
        ctx.lineWidth = 2;
        const cx = (p.pos.x + 0.5) * cell, cy = (p.pos.y + 0.5) * cell;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy);
        ctx.closePath(); ctx.stroke();
        if (age < 650) anyAnim = true;
      } else delete boardFx[p.id];
    }
  }
  ctx.restore();
  if (anyAnim && !drawBoard._running) {
    drawBoard._running = true;
    requestAnimationFrame(() => {
      drawBoard._running = false;
      if (boardLastDraw) drawBoard(boardLastDraw.cv, boardLastDraw.s, boardLastDraw.c, boardLastDraw.opts);
    });
  }
}

function renderPlayTV(s, c) {
  const banner = $('#play-banner');
  const cur = currentPlayer(s);
  if (banner) {
    if (!cur) banner.textContent = 'ASHFORD MANOR';
    else if (c.pending) {
      const asker = c.pending.refuterId && s.players.find((p) => p.id === c.pending.refuterId);
      banner.textContent = asker
        ? 'A SUGGESTION IS ON THE FLOOR \u2014 ' + asker.name + ' IS BEING ASKED TO REFUTE'
        : 'A SUGGESTION IS ON THE FLOOR \u2014 WAITING FOR A REFUTATION';
    } else if (cur.eliminated) banner.textContent = cur.name + ' IS ELIMINATED';
    else if (!c.rolled) banner.textContent = cur.name + '\u2019S TURN \u2014 ROLL THE DIE';
    else if (cur.room) banner.textContent = cur.name + ' IS IN ' + (houseRoom(cur.room) || {}).name;
    else banner.textContent = cur.name + ' \u2014 ROLLED A ' + c.dice + ' \u2014 ' + c.stepsLeft + ' STEPS LEFT';
  }
  const log = $('#play-log');
  if (log) {
    const key = (c.log || []).length + ':' + (c.suggestions || []).length;
    if (log.dataset.key !== key) {
      log.dataset.key = key;
      log.textContent = '';
      for (const entry of (c.log || []).slice(-9)) {
        const line = document.createElement('div');
        line.className = 'play-log-line ' + (entry.kind || 'move');
        line.textContent = entry.text;
        log.appendChild(line);
      }
      log.scrollTop = log.scrollHeight;
    }
  }
  // detective rail: who is whose turn, who is where, who is out
  const rail = $('#play-rail');
  if (rail) {
    const key = s.players.map((pl) => pl.id + ':' + (pl.room || '') + ':' + (pl.eliminated ? 1 : 0)).join('|') + '#' + s.case.turn;
    if (rail.dataset.key !== key) {
      rail.dataset.key = key;
      rail.innerHTML = '';
      rail.appendChild(mkEl('div', 'field-label', 'DETECTIVES'));
      for (const pl of s.players) {
        const row = mkEl('div', 'rail-row' + (pl.id === (s.players[s.case.turn] || {}).id ? ' active' : '') + (pl.eliminated ? ' out' : ''));
        row.appendChild(makeAvatarCanvas(avatarById(pl.avatar, pl.color).rows, 2));
        const meta = mkEl('div', 'rail-meta');
        meta.appendChild(mkEl('div', 'rail-name', pl.name));
        meta.appendChild(mkEl('div', 'rail-status', pl.eliminated ? 'ELIMINATED' : pl.room ? 'IN ' + (houseRoom(pl.room) || {}).name : 'ON THE FLOOR'));
        row.appendChild(meta);
        rail.appendChild(row);
      }
    }
  }
  drawBoard($('#board-canvas'), s, c, { interactive: false });
}

function mkEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}

/* Phone play is a sequence of steps, never a scroll: roll, move,
   decide — one decision at a time, everything else hidden. The full
   board only appears on the move step, and only as a compact square. */
function renderCluePhone(body, s, c) {
  const me = s.players.find((p) => p.id === Net.myId);
  const cur = currentPlayer(s);
  const myTurn = !!cur && cur.id === Net.myId && !cur.eliminated && !c.pending;

  const stepCard = (title, hint) => {
    const box = mkEl('div', 'game-box phone-step');
    box.appendChild(mkEl('div', 'field-label', title));
    if (hint) box.appendChild(mkEl('div', 'hint', hint));
    return box;
  };
  const btn = (parent, cls, text, act, extra) => {
    const b = mkEl('button', cls, text); b.type = 'button'; b.dataset.act = act;
    if (extra) Object.assign(b.dataset, extra); parent.appendChild(b); return b;
  };
  const hand = () => {
    const box = mkEl('div', 'game-box');
    box.appendChild(mkEl('div', 'field-label', 'YOUR HAND — ONLY YOU SEE THIS'));
    if (!Game.myHand.length) box.appendChild(mkEl('div', 'hint', 'DEALING…'));
    else for (const card of Game.myHand) box.appendChild(mkEl('div', 'clue-card', cardName(card, s.players)));
    const seen = Object.keys(Game.seen || {});
    if (seen.length) {
      box.appendChild(mkEl('div', 'hint', 'SHOWN TO YOU (NOT IN THE ENVELOPE):'));
      for (const card of seen) box.appendChild(mkEl('div', 'clue-card seen', cardName(card, s.players)));
    }
    for (const [kind, cards] of [['person', s.players.map((p2) => personCard(p2.id))],
                                 ['weapon', WEAPONS.map((w) => weaponCard(w.id))],
                                 ['room', BOARD_ROOMS.map((r) => roomCard(r.id))]]) {
      const left = cards.filter((c2) => !Game.myHand.includes(c2) && !Game.seen[c2]);
      if (left.length === 1) box.appendChild(mkEl('div', 'clue-certain',
        'DEDUCED — THE ONLY ' + kind.toUpperCase() + ' LEFT IS ' + cardName(left[0], s.players) + '. IT IS IN THE ENVELOPE.'));
    }
    return box;
  };
  const suggestions = () => {
    if (!(c.suggestions || []).length) return null;
    const sb = mkEl('div', 'game-box');
    sb.appendChild(mkEl('div', 'field-label', 'SUGGESTIONS SO FAR'));
    for (const sg of c.suggestions.slice(-3)) {
      const by = s.players.find((p2) => p2.id === sg.by);
      sb.appendChild(mkEl('div', 'hint', (by ? by.name : '????') + ': ' +
        cardName(personCard(sg.person), s.players) + ' — ' + cardName(weaponCard(sg.weapon), s.players) + ' — ' +
        (houseRoom(sg.room) || {}).name + (sg.status === 'resolved'
          ? (sg.refutedBy === 'none' ? ' — NO REFUTATION' : ' — REFUTED BY ' + ((s.players.find((p2) => p2.id === sg.refutedBy) || {}).name || '????'))
          : ' — WAITING')));
    }
    return sb;
  };

  // 1. A refutation is waiting on you — nothing else matters.
  if (Game.refutePrompt) {
    const rp = Game.refutePrompt;
    const box = stepCard('REFUTE — ' + ((s.players.find((p2) => p2.id === rp.by) || {}).name || '?') + ' SUGGESTED',
      cardName(personCard(rp.person), s.players) + ' — ' + cardName(weaponCard(rp.weapon), s.players) + ' — ' +
      (houseRoom(rp.room) || {}).name + '. YOU HOLD A MATCH. SHOW ONE:');
    for (const card of rp.cards) btn(box, 'pixel-btn primary', 'SHOW ' + cardName(card, s.players), 'refute-show', { card });
    body.appendChild(box);
    body.appendChild(hand());
    return;
  }

  // 2. Picking a suggestion: person, then weapon, then confirm.
  // Only the active group renders, so the confirm is never below fold.
  if (Game.suggestSel) {
    const sel = Game.suggestSel;
    const known = new Set([...(Game.myHand || []), ...Object.keys(Game.seen || {})]);
    let hint;
    if (!sel.person) hint = 'WHO DID IT? PICK A PERSON.';
    else if (!sel.weapon) hint = 'PERSON: ' + cardName(personCard(sel.person), s.players) + '. PICK A WEAPON.';
    else hint = 'PERSON: ' + cardName(personCard(sel.person), s.players) + ' — WEAPON: ' + cardName(weaponCard(sel.weapon), s.players) + '. CONFIRM?';
    const box = stepCard('SUGGEST — ' + (houseRoom(me.room) || {}).name, hint);
    if (!sel.person) {
      for (const p2 of s.players) {
        if (p2.id === Net.myId || known.has(personCard(p2.id))) continue; // you hold / know them
        btn(box, 'pick-btn', p2.name, 'suggest-person', { id: p2.id });
      }
    } else if (!sel.weapon) {
      for (const w of WEAPONS) {
        if (known.has(weaponCard(w.id))) continue; // you hold / know it
        btn(box, 'pick-btn', w.name, 'suggest-weapon', { id: w.id });
      }
    } else {
      btn(box, 'pixel-btn primary', 'MAKE THE SUGGESTION', 'suggest-do');
    }
    btn(box, 'pick-btn', 'NEVER MIND', 'suggest-cancel');
    body.appendChild(box);
    return;
  }

  // 3. Picking an accusation: person, then weapon, then room, then confirm.
  // Only the active group renders, so the irreversible confirm is never
  // below the fold. Cards you hold or have seen are filtered out.
  if (Game.accuseSel) {
    const sel = Game.accuseSel;
    const known = new Set([...(Game.myHand || []), ...Object.keys(Game.seen || {})]);
    let hint;
    if (!sel.person) hint = 'NAME WHO, WITH WHAT, AND WHERE. PICK A PERSON.';
    else if (!sel.weapon) hint = 'PERSON: ' + cardName(personCard(sel.person), s.players) + '. PICK A WEAPON.';
    else if (!sel.room) hint = 'PERSON: ' + cardName(personCard(sel.person), s.players) + ' — WEAPON: ' + cardName(weaponCard(sel.weapon), s.players) + '. PICK A ROOM.';
    else hint = cardName(personCard(sel.person), s.players) + ' — ' + cardName(weaponCard(sel.weapon), s.players) + ' — ' + (houseRoom(sel.room) || {}).name + '. ACCUSE?';
    const box = stepCard('ACCUSATION — FINAL. WRONG IS ELIMINATION.', hint);
    if (!sel.person) {
      for (const p2 of s.players) {
        if (p2.id === Net.myId || known.has(personCard(p2.id))) continue;
        btn(box, 'pick-btn', p2.name, 'accuse-person', { id: p2.id });
      }
    } else if (!sel.weapon) {
      for (const w of WEAPONS) {
        if (known.has(weaponCard(w.id))) continue;
        btn(box, 'pick-btn', w.name, 'accuse-weapon', { id: w.id });
      }
    } else if (!sel.room) {
      for (const r of BOARD_ROOMS) {
        if (known.has(roomCard(r.id))) continue;
        btn(box, 'pick-btn', (houseRoom(r.id) || {}).name || r.id.toUpperCase(), 'accuse-room', { id: r.id });
      }
    } else {
      btn(box, 'pixel-btn danger', 'ACCUSE — NO TAKING IT BACK', 'accuse-do');
    }
    btn(box, 'pick-btn', 'NEVER MIND', 'accuse-cancel');
    body.appendChild(box);
    return;
  }

  // 4. Your turn: STEP 1 — roll.
  if (myTurn && !c.rolled) {
    const box = stepCard('STEP 1 OF 3 — YOUR TURN', 'ROLL THE DIE. THE BIG SCREEN SHOWS THE DICE.');
    btn(box, 'pixel-btn primary', 'ROLL THE DIE', 'roll-die');
    body.appendChild(box);
    body.appendChild(hand());
    const sg = suggestions(); if (sg) body.appendChild(sg);
    return;
  }

  // 5. Your turn: STEP 2 — move on the compact board.
  if (myTurn && c.rolled && c.stepsLeft > 0 && me && !me.room) {
    const box = stepCard('STEP 2 OF 3 — WALK', 'YOU ROLLED A ' + c.dice + '. ' + c.stepsLeft + ' STEPS LEFT. TAP A HIGHLIGHTED SQUARE.');
    const cv = document.createElement('canvas');
    cv.id = 'pg-board'; cv.width = 396; cv.height = 396; cv.className = 'pg-board';
    box.appendChild(cv);
    btn(box, 'pixel-btn', 'END TURN', 'end-turn');
    btn(box, 'pixel-btn danger', 'MAKE AN ACCUSATION', 'accuse-open');
    body.appendChild(box);
    drawBoard(cv, s, c, { interactive: true });
    body.appendChild(hand());
    return;
  }

  // 6. Your turn: STEP 3 — in a room, or out of steps: decide.
  if (myTurn && c.rolled) {
    const box = stepCard(me && me.room ? 'STEP 3 OF 3 — IN ' + (houseRoom(me.room) || {}).name : 'STEP 3 OF 3 — OUT OF STEPS',
      me && me.room ? 'SUGGEST, ACCUSE, OR END YOUR TURN.' : 'YOU CAN ACCUSE, OR END YOUR TURN.');
    if (me && me.room && c.enteredRoom && c.stepsLeft === 0) btn(box, 'pixel-btn primary', 'SUGGEST IN ' + (houseRoom(me.room) || {}).name, 'suggest-open');
    btn(box, 'pixel-btn danger', 'MAKE AN ACCUSATION', 'accuse-open');
    btn(box, 'pixel-btn', 'END TURN', 'end-turn');
    body.appendChild(box);
    body.appendChild(hand());
    const sg = suggestions(); if (sg) body.appendChild(sg);
    return;
  }

  // 7. Not your turn: watch, hand only.
  const box = stepCard(!cur ? 'ASHFORD MANOR' : (cur.name + '’S TURN'),
    !cur ? 'WAITING…' : c.pending ? 'A SUGGESTION IS BEING REFUTED…'
      : cur.eliminated ? 'ELIMINATED — WATCH AND LEARN.'
      : me && me.eliminated ? 'YOU ARE OUT — BUT YOU MAY STILL WATCH.'
      : 'WATCH THE BIG SCREEN — ' + (c.rolled ? c.stepsLeft + ' STEPS LEFT.' : 'ROLLING…'));
  body.appendChild(box);
  body.appendChild(hand());
  const sg = suggestions(); if (sg) body.appendChild(sg);
}

/* ---------------- game rendering (TV screen) ---------------- */
function renderGame() {
  const s = Game.state;
  if (!s || !s.case) return;
  const c = s.case;

  $('#game-phase').textContent = PHASE_LABEL[s.phase] || '';

  const evBox = $('#evidence-box');
  const chatBox = $('#chat-box');
  const susBox = $('#suspect-box');
  const verBox = $('#verdict-box');
  const introBox = $('#intro-box');
  const boardBox = $('#board-box');
  const playBox = $('#play-box');
  evBox.classList.toggle('hidden', s.phase !== 'evidence');
  chatBox.classList.toggle('hidden', s.phase !== 'discussion');
  susBox.classList.toggle('hidden', s.phase !== 'accusation');
  verBox.classList.toggle('hidden', s.phase !== 'verdict');
  introBox.classList.toggle('hidden', s.phase !== 'intro');
  boardBox.classList.toggle('hidden', s.phase !== 'discussion');
  if (playBox) playBox.classList.toggle('hidden', s.phase !== 'play');
  const gp = document.querySelector('.game-panel');
  if (gp) gp.classList.toggle('play-mode', s.phase === 'play');
  $('#screen-game').classList.toggle('play-open', s.phase === 'play');
  const houseBox = $('#house-box');
  if (houseBox) houseBox.classList.toggle('hidden', s.phase !== 'evidence' && s.phase !== 'discussion');

  if (s.phase === 'intro') renderIntroFrame(introBox);
  if (s.phase === 'play') renderPlayTV(s, c);
  if (s.phase === 'evidence' || s.phase === 'discussion') {
    const hm = $('#house-map');
    if (hm) renderHouseMap(hm, s, c, {});
  }
  if (s.phase === 'evidence') {
    renderEvidenceList($('#evidence-list'), c);
    renderMurmurTicker(c); // the bots still whisper while the log is dark
  }
  if (s.phase === 'discussion') {
    renderStage($('#stage'), s, c);
    renderChatLog($('#chat-log'), c.chat, s.players);
    renderBoardTV($('#board-list'), s, c);
  } else {
    // leave the stage clean for the next case
    const st = $('#stage');
    if (st) st.dataset.key = '';
    stopTyping();
  }
  if (s.phase === 'accusation') {
    const counts = {};
    if (Game.isHost) {
      for (const v of Object.values(Game.localAccusations || {})) {
        counts[v] = (counts[v] || 0) + 1;
      }
    }
    renderSuspectGrid($('#suspect-grid'), s, { interactive: false, voteCounts: counts });
    const voted = Game.isHost
      ? Object.keys(Game.localAccusations || {}).length
      : (Game.remoteVotedIds || []).length;
    $('#accuse-progress').textContent =
      voted + ' OF ' + s.players.length + ' HAVE NAMED SOMEONE';
  }
  if (s.phase === 'verdict') renderVerdictPanel(verBox, s, c);

  // host controls — only the host drives the case
  const btnClue = $('#btn-clue');
  const btnFloor = $('#btn-floor');
  const btnAccuse = $('#btn-accuse-phase');
  const btnVotes = $('#btn-votes');
  const btnNew = $('#btn-new-case');
  const btnClose = $('#btn-close-case');
  const btnBegin = $('#btn-begin-case');
  const btnSkip = $('#btn-skip-intro');
  const hostUI = Game.isHost;
  btnBegin.classList.toggle('hidden', !hostUI || s.phase !== 'intro');
  btnSkip.classList.toggle('hidden', !hostUI || s.phase !== 'intro');
  // the continue button only lights up once the whole cast has been shown
  btnBegin.disabled =
    Game.introTimer !== null || Game.introStep < introTotal() - 1;
  btnClue.classList.toggle('hidden', !hostUI || s.phase !== 'evidence');
  btnFloor.classList.toggle('hidden', !hostUI || s.phase !== 'evidence');
  btnAccuse.classList.toggle('hidden', !hostUI || s.phase !== 'discussion');
  const btnExtend = $('#btn-extend');
  if (btnExtend) btnExtend.classList.toggle('hidden', !hostUI || s.phase !== 'discussion' || !!c.floorExtended);
  btnVotes.classList.toggle('hidden', !hostUI || s.phase !== 'accusation');
  btnNew.classList.toggle('hidden', !hostUI || s.phase !== 'verdict');
  btnClose.classList.toggle('hidden', !hostUI || (s.phase !== 'verdict' && s.phase !== 'play'));
  // The Clue case has no exhibit deck — guard the retired controls.
  const clueCount = (c.clues || []).length;
  const revealed = c.cluesRevealed || 0;
  btnClue.disabled = revealed >= clueCount;
  btnClue.textContent = revealed >= clueCount
    ? 'ALL EXHIBITS PULLED' : 'REVEAL NEXT CLUE';
  btnFloor.disabled = revealed < clueCount;
  const allVoted = s.players.every((p) => (Game.localAccusations || {})[p.id]);
  btnVotes.disabled = !allVoted;
}

/* ---------------- game rendering (phone screen) ---------------- */
function renderPhoneGame() {
  const s = Game.state;
  if (!s || !s.case) return;
  const c = s.case;

  $('#pg-phase').textContent = PHASE_LABEL[s.phase] || '';
  $('#phone-game').classList.toggle('playing', s.phase === 'play');
  renderRoleCard($('#role-card'));
  const myVoted = (Game.remoteVotedIds || []).includes(Net.myId);

  const body = $('#pg-body');
  // the heartbeat re-renders the phone too — skip the rebuild when
  // nothing on screen changed, and never lose what the detective typed
  const key = [
    c.id, s.phase, c.cluesRevealed, (c.chat || []).length,
    myVoted ? 1 : 0, Game.accuseTarget || '',
    Game.rumorSel === null ? 'n' : Game.rumorSel === '' ? 'p' : Game.rumorSel,
    Game.questionSel === null ? 'n' : Game.questionSel === '' ? 'p' : Game.questionSel,
    Game.boardSel === null ? 'n' : Game.boardSel === '' ? 'p' : Game.boardSel,
    (c.pins || []).length,
    c.rumorPlanted ? 1 : 0, Game.myRole ? Game.myRole.role : '-',
    Game.introStep, Game.introTimer !== null ? 't' : 'done', s.players.length, Game.viewRoom || '-',
    c.turn, c.dice, c.stepsLeft, (c.log || []).length, (c.suggestions || []).length,
    JSON.stringify(c.pending || null), Game.myHand.join(','),
    JSON.stringify(Game.seen || {}), JSON.stringify(Game.suggestSel || null),
    JSON.stringify(Game.accuseSel || null), Game.refutePrompt ? Game.refutePrompt.entryId : '',
    JSON.stringify(s.players.map((p) => [p.id, p.pos, p.room, p.eliminated])),
    Object.keys(Game.findings || {}).length,
    Game.plantSel === null ? 'n' : Game.plantSel === '' ? 'p' : Game.plantSel,
    (c.plants || []).length, JSON.stringify(c.searches || {}),
  ].join(':');
  if (body.dataset.key === key) return;
  const oldInp = document.getElementById('pg-chat-input');
  const oldVal = oldInp ? oldInp.value : '';
  const wasFocused = !!(oldInp && document.activeElement === oldInp);
  // The shell's state decides whether the discussion shell can be reused
  // as-is: the rumor picker, the third-degree picker and whether the floor
  // is waiting on THIS detective's answer all live inside the shell. When
  // nothing has changed, we refresh the log in place and never touch the
  // input the detective is typing in — the keyboard and the half-written
  // line simply survive every heartbeat.
  const shellKey = [
    Game.myRole ? Game.myRole.role : '-',
    c.rumorPlanted ? 1 : 0,
    Game.rumorSel === null ? 'n' : Game.rumorSel === '' ? 'p' : Game.rumorSel,
    Game.questionSel === null ? 'n' : Game.questionSel === '' ? 'p' : Game.questionSel,
    Game.boardSel === null ? 'n' : Game.boardSel === '' ? 'p' : Game.boardSel,
    (c.pins || []).length,
    c.asked && c.asked[Net.myId] ? 'spent' : 'fresh',
    c.pendingAnswer && c.pendingAnswer.to === Net.myId ? 'witness' : '-',
    Game.viewRoom || '-',
    Object.keys(Game.findings || {}).length,
    Game.plantSel === null ? 'n' : Game.plantSel === '' ? 'p' : Game.plantSel,
    (c.plants || []).length,
  ].join(':');
  const oldBox = oldInp ? oldInp.closest('.game-box') : null;
  if (s.phase === 'discussion' && oldBox && body.dataset.shellKey === shellKey) {
    const log = oldBox.querySelector('.chat-log');
    if (log) renderChatLog(log, c.chat, s.players);
    body.dataset.key = key;
    return;
  }
  body.dataset.key = key;
  body.textContent = '';

  if (s.phase === 'intro') {
    renderIntroFrame(body);
    $('#pg-status').textContent = 'THE CAST IS TAKING THE STAGE\u2026';
    if (isFirstJoiner(s)) {
      const rc = mkEl('div', 'rc-box');
      rc.appendChild(mkEl('div', 'rc-head', 'YOU CONTROL THE BIG SCREEN.'));
      const skip = mkEl('button', 'pixel-btn', 'SKIP THE INTRO');
      skip.type = 'button'; skip.dataset.act = 'rc-skip-intro';
      rc.appendChild(skip);
      const begin = mkEl('button', 'pixel-btn primary', 'BEGIN THE INVESTIGATION');
      begin.type = 'button'; begin.dataset.act = 'rc-begin';
      begin.disabled = Game.introTimer !== null || Game.introStep < introTotal() - 1;
      rc.appendChild(begin);
      body.appendChild(rc);
    }
    return;
  }

  if (s.phase === 'play') {
    renderCluePhone(body, s, c);
    return;
  }

  if (s.phase === 'evidence') {
    const box = document.createElement('div');
    box.className = 'game-box';
    const label = document.createElement('div');
    label.className = 'field-label';
    label.textContent = 'THE EVIDENCE (' + c.cluesRevealed + ' OF ' + c.clues.length + ' PULLED)';
    box.appendChild(label);
    const list = document.createElement('div');
    list.className = 'evidence-list';
    renderEvidenceList(list, c);
    box.appendChild(list);
    body.appendChild(box);
    renderHouseBox(body, s, c);
    renderBoardBox(body, s, c);
    $('#pg-status').textContent = 'EYES ON THE BIG SCREEN, DETECTIVE.';
  }

  if (s.phase === 'discussion') {
    // is the floor waiting on THIS detective's answer? the phone becomes the stand
    const witness = c.pendingAnswer && c.pendingAnswer.to === Net.myId
      ? s.players.find((p) => p.id === c.pendingAnswer.from)
      : null;
    const box = document.createElement('div');
    box.className = 'game-box';
    const label = document.createElement('div');
    label.className = 'field-label';
    label.textContent = witness ? 'THE FLOOR TURNS ON YOU' : 'THE FLOOR IS OPEN';
    box.appendChild(label);
    if (witness) {
      const hint = document.createElement('div');
      hint.className = 'hint witness-hint';
      hint.textContent = witness.name + ' IS WAITING FOR YOUR ANSWER.';
      box.appendChild(hint);
    }
    const log = document.createElement('div');
    log.className = 'chat-log';
    log.id = 'pg-chat-log';
    renderChatLog(log, c.chat, s.players);
    box.appendChild(log);

    const row = document.createElement('div');
    row.className = 'chat-row';
    const inp = document.createElement('input');
    inp.className = 'pixel-input';
    inp.id = 'pg-chat-input';
    inp.maxLength = 140;
    inp.autocomplete = 'off';
    inp.placeholder = witness ? 'THE FLOOR WAITS FOR YOUR ANSWER\u2026' : 'SAY YOUR PIECE\u2026';
    const send = document.createElement('button');
    send.className = 'pixel-btn chat-send';
    send.id = 'btn-pg-chat-send';
    send.type = 'button';
    send.textContent = witness ? 'ANSWER' : 'SAY IT';
    row.appendChild(inp);
    row.appendChild(send);
    if (oldVal) inp.value = oldVal; // the line you were writing survives the rebuild
    box.appendChild(row);
    body.appendChild(box);
    body.dataset.shellKey = shellKey;
    // re-focus only now that the input is attached — focus() on a detached
    // node is a no-op, so the keyboard would drop after every heartbeat
    if (wasFocused) inp.focus();
    renderHouseBox(body, s, c);

    // the third degree — one question per detective, per case
    const qbox = document.createElement('div');
    qbox.className = 'game-box question-box';
    const spent = c.asked && c.asked[Net.myId];
    const qlabel = document.createElement('div');
    qlabel.className = 'field-label';
    qlabel.textContent = spent
      ? 'THE THIRD DEGREE \u2014 SPENT'
      : 'THE THIRD DEGREE \u2014 ONE QUESTION, ONCE';
    qbox.appendChild(qlabel);
    if (spent) {
      const qs = document.createElement('div');
      qs.className = 'hint';
      const qt = s.players.find((p) => p.id === spent);
      qs.textContent = 'YOU PUT IT TO ' + (qt ? qt.name : '??????') +
        '. THE ANSWER IS ON THE RECORD.';
      qbox.appendChild(qs);
    } else if (Game.questionSel === null) {
      const btn = document.createElement('button');
      btn.className = 'pixel-btn';
      btn.type = 'button';
      btn.dataset.act = 'question-open';
      btn.textContent = 'PUT A QUESTION';
      qbox.appendChild(btn);
    } else if (Game.questionSel === '') {
      const names = document.createElement('div');
      names.className = 'rumor-names';
      for (const p of s.players) {
        if (p.id === Net.myId) continue;
        const n = document.createElement('button');
        n.className = 'foot-btn rumor-name';
        n.type = 'button';
        n.dataset.act = 'question-pick';
        n.dataset.id = p.id;
        n.textContent = p.name;
        names.appendChild(n);
      }
      qbox.appendChild(names);
    } else {
      const target = s.players.find((p) => p.id === Game.questionSel);
      const btn = document.createElement('button');
      btn.className = 'pixel-btn primary';
      btn.type = 'button';
      btn.dataset.act = 'question-ask';
      btn.dataset.id = Game.questionSel;
      btn.textContent = 'QUESTION ' + (target ? target.name : '????');
      qbox.appendChild(btn);
      const cancel = document.createElement('button');
      cancel.className = 'foot-btn wide';
      cancel.type = 'button';
      cancel.dataset.act = 'question-cancel';
      cancel.textContent = 'NEVER MIND';
      qbox.appendChild(cancel);
    }
    body.appendChild(qbox);

    // the murderer's one dirty trick
    if (Game.myRole && Game.myRole.role === 'murderer' && !c.rumorPlanted) {
      const rbox = document.createElement('div');
      rbox.className = 'game-box rumor-box';
      const rlabel = document.createElement('div');
      rlabel.className = 'field-label';
      rlabel.textContent = 'PLANT A RUMOR \u2014 ONCE PER CASE';
      rbox.appendChild(rlabel);
      if (Game.rumorSel === null) {
        const btn = document.createElement('button');
        btn.className = 'pixel-btn';
        btn.type = 'button';
        btn.dataset.act = 'rumor-open';
        btn.textContent = 'PLANT A RUMOR';
        rbox.appendChild(btn);
      } else if (Game.rumorSel === '') {
        const names = document.createElement('div');
        names.className = 'rumor-names';
        for (const p of s.players) {
          if (p.id === Net.myId) continue;
          const n = document.createElement('button');
          n.className = 'foot-btn rumor-name';
          n.type = 'button';
          n.dataset.act = 'rumor-pick';
          n.dataset.id = p.id;
          n.textContent = p.name;
          names.appendChild(n);
        }
        rbox.appendChild(names);
      } else {
        const target = s.players.find((p) => p.id === Game.rumorSel);
        const btn = document.createElement('button');
        btn.className = 'pixel-btn primary';
        btn.type = 'button';
        btn.dataset.act = 'rumor-plant';
        btn.dataset.id = Game.rumorSel;
        btn.textContent = 'PLANT IT ON ' + (target ? target.name : '????');
        rbox.appendChild(btn);
        const cancel = document.createElement('button');
        cancel.className = 'foot-btn wide';
        cancel.type = 'button';
        cancel.dataset.act = 'rumor-cancel';
        cancel.textContent = 'NEVER MIND';
        rbox.appendChild(cancel);
      }
      body.appendChild(rbox);
    }
    renderBoardBox(body, s, c);
    $('#pg-status').textContent = 'TALK. LIE. ONE QUESTION EACH \u2014 SPEND IT WELL.';
  }

  if (s.phase === 'accusation') {
    const box = document.createElement('div');
    box.className = 'game-box';
    const label = document.createElement('div');
    label.className = 'field-label';
    label.textContent = myVoted ? 'YOUR ACCUSATION IS LOCKED' : 'NAME THE MURDERER';
    box.appendChild(label);
    if (!myVoted) {
      const grid = document.createElement('div');
      grid.className = 'suspect-grid';
      grid.id = 'pg-suspect-grid';
      renderSuspectGrid(grid, s, {
        interactive: true,
        selected: Game.accuseTarget,
      });
      box.appendChild(grid);
      const btn = document.createElement('button');
      btn.className = 'pixel-btn primary';
      btn.type = 'button';
      btn.id = 'btn-pg-accuse';
      btn.disabled = !Game.accuseTarget;
      btn.textContent = Game.accuseTarget ? 'LOCK IT IN' : 'PICK A SUSPECT';
      box.appendChild(btn);
    } else {
      const locked = document.createElement('div');
      locked.className = 'hint center';
      locked.textContent = 'YOU SAID YOUR PIECE. NOW WAIT FOR THE ROOM.';
      box.appendChild(locked);
    }
    body.appendChild(box);
    $('#pg-status').textContent = 'THE ROOM IS NAMING NAMES\u2026';
  }

  if (s.phase === 'verdict') {
    const box = document.createElement('div');
    box.className = 'game-box';
    renderVerdictPanel(box, s, c);
    // your own piece of the verdict, face to face with what you did
    const mine = c.votes ? c.votes[Net.myId] : null;
    const you = document.createElement('div');
    you.className = 'hint verdict-you';
    const mistrial = c.result && c.result.mistrial;
    const caught = c.result && c.result.caught;
    const myRole = Game.myRole ? Game.myRole.role : 'innocent';
    if (c.winner) {
      const winnerName = (s.players.find((p) => p.id === c.winner) || {}).name || 'SOMEONE';
      you.textContent = c.winnerByAccusation
        ? (c.winner === Net.myId ? 'YOU SOLVED IT. THE HOUSE IS QUIET AT LAST.'
            : winnerName + ' NAMED IT FIRST.')
        : (c.winner === Net.myId ? 'YOU OUTLASTED EVERYONE ELSE. THE HOUSE IS QUIET AT LAST.'
            : winnerName + ' OUTLASTED THE HOUSE.');
    } else if (mistrial) {
      you.textContent = 'THE ROOM COULD NOT AGREE. A MISTRIAL - THE MURDERER WALKS.';
    } else if (myRole === 'murderer') {
      you.textContent = caught
        ? 'THE ROOM SAW THROUGH YOU. THERE WAS NO ESCAPE.'
        : 'YOU WALKED FREE. THE RAIN WILL REMEMBER.';
    } else if (!mine) {
      you.textContent = 'YOU KEPT YOUR COUNSEL TO THE END.';
    } else if (mine === c.murdererId) {
      you.textContent = 'YOU NAMED THE MURDERER. THEY WILL REMEMBER YOUR NAME.';
    } else {
      const named = s.players.find((p) => p.id === mine);
      you.textContent =
        'YOU NAMED ' + (named ? named.name : '??????') +
        (caught ? ' - BUT THE ROOM FOUND THE TRUTH.' : '. THE WRONG FACE WALKS.');
    }
    box.appendChild(you);
    if (isFirstJoiner(s)) {
      const ctl = mkEl('div', 'seat-controls');
      const nc = mkEl('button', 'pixel-btn primary', 'NEW CASE');
      nc.type = 'button'; nc.dataset.act = 'rc-new-case'; ctl.appendChild(nc);
      const cc = mkEl('button', 'pixel-btn danger', 'CLOSE CASE');
      cc.type = 'button'; cc.dataset.act = 'rc-close'; ctl.appendChild(cc);
      box.appendChild(ctl);
      $('#pg-status').textContent = 'CASE CLOSED. YOU JOINED FIRST \u2014 START THE NEXT CASE FROM HERE.';
    } else {
      $('#pg-status').textContent = 'CASE CLOSED. THE FIRST DETECTIVE WILL SEND YOU BACK.';
    }
    body.appendChild(box);
  }
}

/* your secret role, face-down until the deal arrives */
function renderRoleCard(el) {
  const role = Game.myRole;
  // Rebuild only when the deal itself changes — the heartbeat calls this
  // constantly, and rebuilding would restart the entrance animation.
  const key = role ? [role.role, role.objective, role.trait, role.alibi, role.secret, role.method].join('|') : '-';
  if (el.dataset.roleKey === key) return;
  el.dataset.roleKey = key;
  el.textContent = '';
  if (!role) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const isMurderer = role.role === 'murderer';
  el.classList.toggle('murderer', isMurderer);
  const obj = OBJECTIVES[role.objective] || OBJECTIVES.solve;

  const head = document.createElement('div');
  head.className = 'role-head';
  const title = document.createElement('div');
  title.className = 'role-title';
  // v0.6.0 — nobody is a pure spectator: every seat is a suspect
  title.textContent = isMurderer ? 'YOU ARE THE MURDERER' : 'YOU ARE A SUSPECT';
  head.appendChild(title);
  const tag = document.createElement('div');
  tag.className = 'ptag';
  tag.textContent = obj.tag;
  head.appendChild(tag);
  el.appendChild(head);

  const trait = document.createElement('div');
  trait.className = 'role-trait';
  trait.textContent = 'YOU ARE ' + (role.trait || 'A HOUSEGUEST').toUpperCase();
  el.appendChild(trait);

  if (role.alibi) {
    const alibi = document.createElement('div');
    alibi.className = 'role-line';
    alibi.textContent = 'ALIBI \u2014 ' + role.alibi;
    el.appendChild(alibi);
  }
  if (role.secret) {
    const secret = document.createElement('div');
    secret.className = 'role-line secret';
    secret.textContent = 'SECRET \u2014 ' + role.secret;
    el.appendChild(secret);
  }
  if (role.method) {
    const how = document.createElement('div');
    how.className = 'role-line secret';
    how.textContent = 'THE HOW \u2014 ' + role.method;
    el.appendChild(how);
  }
  // the private objective — every seat has one now
  const mission = document.createElement('div');
  mission.className = 'role-line mission';
  mission.textContent = 'OBJECTIVE \u2014 ' + obj.line;
  el.appendChild(mission);
}

/* ---------------- phone senders ---------------- */
function sendChat(text) {
  const t = String(text || '').replace(/[<>]/g, '').trim().slice(0, 140);
  if (!t || !Game.state) return;
  Sound.sfx('chat');
  Net.publish({ t: 'chat', id: Net.myId, text: t });
}

function sendAccuse(to) {
  const s = Game.state;
  if (!s || s.phase !== 'accusation') return;
  if ((Game.remoteVotedIds || []).includes(Net.myId)) return; // host confirmed
  const target = s.players.find((p) => p.id === to);
  if (!target || target.id === Net.myId) return;
  Game.accuseTarget = to;
  // Not marked voted locally: a dropped QoS 0 message would otherwise lock
  // the phone into a vote the host never saw. The host confirms via votedIds.
  Net.publish({ t: 'accuse', id: Net.myId, to });
  Sound.sfx('lock');
  renderPhoneGame();
}

function sendRumor(to) {
  const s = Game.state;
  if (!s || s.phase !== 'discussion' || (s.case && s.case.rumorPlanted)) return;
  const target = s.players.find((p) => p.id === to);
  if (!target || target.id === Net.myId) return;
  Game.rumorSel = null;
  Net.publish({ t: 'rumor', id: Net.myId, to });
  Sound.sfx('rumor');
  renderPhoneGame();
}

/* the third degree: put one question to one suspect */
function sendQuestion(to) {
  const s = Game.state;
  if (!s || s.phase !== 'discussion' || !s.case) return;
  if (s.case.asked && s.case.asked[Net.myId]) return; // spent
  const target = s.players.find((p) => p.id === to);
  if (!target || target.id === Net.myId) return;
  Game.questionSel = null;
  Net.publish({ t: 'question', id: Net.myId, to });
  Sound.sfx('question');
  renderPhoneGame();
}

/* the board: stake a theory - pin a pulled exhibit to a suspect */
function sendPin(clue, to) {
  const s = Game.state;
  if (!s || !s.case) return;
  if (s.phase !== 'evidence' && s.phase !== 'discussion') return;
  const pins = s.case.pins || [];
  if (pins.filter((p) => p.by === Net.myId).length >= PINS_PER_DETECTIVE) return;
  Game.boardSel = null;
  Net.publish({ t: 'pin', id: Net.myId, clue, to });
  Sound.sfx('pin');
  renderPhoneGame();
}

/* room investigation: search a room once, find stays private until spoken */
function sendSearch(room) {
  const s = Game.state;
  if (!s || !s.case || !houseRoom(room)) return;
  if (s.phase !== 'evidence' && s.phase !== 'discussion') return;
  if (((s.case.searches || {})[Net.myId] || []).includes(room)) return;
  Net.publish({ t: 'search', id: Net.myId, room });
  Sound.click(520);
  renderPhoneGame();
}

function shareFinding(room) {
  const text = Game.findings[room];
  if (!text || !Game.state) return;
  const r = houseRoom(room);
  sendChat('I SEARCHED ' + (r ? r.name.toUpperCase() : room.toUpperCase()) + ' — ' + text);
}

/* the murderer: plant a false find in a room, framing someone else */
function sendPlant(room, to) {
  const s = Game.state;
  if (!s || !s.case || !houseRoom(room)) return;
  if (s.phase !== 'evidence' && s.phase !== 'discussion') return;
  if (!Game.myRole || Game.myRole.role !== 'murderer') return;
  if ((s.case.plants || []).some((p) => p.by === Net.myId)) return;
  const target = s.players.find((p) => p.id === to);
  if (!target || target.id === Net.myId) return;
  Game.plantSel = null;
  Net.publish({ t: 'plant', id: Net.myId, room, to });
  Sound.sfx('rumor');
  renderPhoneGame();
}

function sendUnpin(pinId) {
  const s = Game.state;
  if (!s || !s.case) return;
  if (s.phase !== 'evidence' && s.phase !== 'discussion') return;
  Net.publish({ t: 'unpin', id: Net.myId, pin: pinId });
  Sound.click(240);
  renderPhoneGame();
}

/* the board: stake your theory — pin a pulled exhibit to a suspect */
function renderBoardBox(body, s, c) {
  const pins = c.pins || [];
  const mine = pins.filter((p) => p.by === Net.myId);
  const left = PINS_PER_DETECTIVE - mine.length;
  const box = document.createElement('div');
  box.className = 'game-box board-box';
  const label = document.createElement('div');
  label.className = 'field-label';
  label.textContent = left > 0
    ? 'THE BOARD — STAKE YOUR THEORY (' + left + (left === 1 ? ' PIN' : ' PINS') + ' LEFT)'
    : 'THE BOARD — THE PINS ARE PLACED';
  box.appendChild(label);

  if (Game.boardSel === null) {
    if (c.cluesRevealed === 0) {
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = 'THE EXHIBITS ARE NOT PULLED YET.';
      box.appendChild(hint);
    } else if (left > 0) {
      const btn = document.createElement('button');
      btn.className = 'pixel-btn';
      btn.type = 'button';
      btn.dataset.act = 'board-open';
      btn.textContent = 'PIN A CLUE';
      box.appendChild(btn);
    } else {
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = 'PULL A PIN TO RESTAKE YOUR THEORY.';
      box.appendChild(hint);
    }
    if (mine.length) {
      const list = document.createElement('div');
      list.className = 'board-mine';
      for (const p of mine) {
        const row = document.createElement('div');
        row.className = 'board-mine-row';
        const target = s.players.find((q) => q.id === p.to);
        const txt = document.createElement('span');
        txt.className = 'board-mine-text';
        txt.textContent = 'EXHIBIT ' + (EXHIBITS[p.clue] || p.clue + 1) +
          ' — ' + (target ? target.name : '??????');
        row.appendChild(txt);
        const pull = document.createElement('button');
        pull.className = 'foot-btn';
        pull.type = 'button';
        pull.dataset.act = 'board-pull';
        pull.dataset.pin = p.id;
        pull.textContent = 'PULL';
        row.appendChild(pull);
        list.appendChild(row);
      }
      box.appendChild(list);
    }
  } else if (Game.boardSel === '') {
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'PICK AN EXHIBIT TO PIN.';
    box.appendChild(hint);
    const clues = document.createElement('div');
    clues.className = 'rumor-names';
    for (let i = 0; i < c.cluesRevealed; i++) {
      const b = document.createElement('button');
      b.className = 'foot-btn rumor-name';
      b.type = 'button';
      b.dataset.act = 'board-clue';
      b.dataset.clue = String(i);
      b.textContent = 'EXHIBIT ' + (EXHIBITS[i] || i + 1);
      clues.appendChild(b);
    }
    box.appendChild(clues);
    const cancel = document.createElement('button');
    cancel.className = 'foot-btn wide';
    cancel.type = 'button';
    cancel.dataset.act = 'board-cancel';
    cancel.textContent = 'NEVER MIND';
    box.appendChild(cancel);
  } else {
    const clueIdx = Number(Game.boardSel);
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'EXHIBIT ' + (EXHIBITS[clueIdx] || clueIdx + 1) +
      ' — PIN IT ON WHOM?';
    box.appendChild(hint);
    const names = document.createElement('div');
    names.className = 'rumor-names';
    for (const p of s.players) {
      if (p.id === Net.myId) continue;
      const b = document.createElement('button');
      b.className = 'foot-btn rumor-name';
      b.type = 'button';
      b.dataset.act = 'board-suspect';
      b.dataset.id = p.id;
      b.textContent = p.name;
      names.appendChild(b);
    }
    box.appendChild(names);
    const cancel = document.createElement('button');
    cancel.className = 'foot-btn wide';
    cancel.type = 'button';
    cancel.dataset.act = 'board-cancel';
    cancel.textContent = 'NEVER MIND';
    box.appendChild(cancel);
  }
  body.appendChild(box);
}

/* Host-only lobby cleanup: a phone that vanished never sends `leave`. */
function removePlayer(id) {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'lobby') return;
  s.players = s.players.filter((p) => p.id !== id);
  Sound.click(360);
  broadcastState();
}

/* ---------------- lobby: seat a bot ---------------- */
function addBot() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'lobby') return;
  if (s.players.length >= SUSPECT_MAX) return;
  const persona = pick(BOT_PERSONAS);
  let name = persona.name;
  const taken = new Set(s.players.map((p) => p.name.toLowerCase()));
  if (taken.has(name.toLowerCase())) {
    let i = 2;
    while (taken.has((name + ' ' + i).toLowerCase())) i++;
    name += ' ' + i;
  }
  s.players.push({ id: uid(), name, avatar: randomBuildId(), isBot: true,
    trait: persona.trait, alibi: persona.alibi, secret: persona.secret });
  Sound.click(700);
  broadcastState();
}

function probeCodeQuiet(code) {
  // Subscribe briefly on the shared connection: if anyone is publishing
  // fresh state on this code, it's taken. Retained state from a dead room
  // (older than STALE_MS) doesn't count — that code is free again.
  const topic = ROOM_PREFIX + code;
  return new Promise((resolve) => {
    let heard = false;
    Net.subscribe(topic, (m) => {
      if (m.t !== 'state') return;
      if (m.ts && Date.now() - m.ts > STALE_MS) return;
      heard = true;
    });
    setTimeout(() => {
      Net.unsubscribe(topic);
      Net.topic = null;
      Net.handler = null;
      resolve(!heard);
    }, 1400);
  });
}

async function createRoom() {
  setBusy(true);
  hideJoinError();
  try {
    // Fail fast with a clear message if no broker is reachable at all.
    await Net.connect();
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = makeCode();
      const quiet = await probeCodeQuiet(code);
      if (quiet) {
        hostRoom(code);
        return;
      }
    }
    showJoinError('COULD NOT FIND A QUIET ROOM CODE \u2014 TRY AGAIN.');
    setConn('off', 'OFFLINE');
  } catch {
    showJoinError('CANNOT REACH THE RELAY \u2014 CHECK YOUR CONNECTION.');
    setConn('off', 'OFFLINE');
  } finally {
    setBusy(false);
  }
}

function hostRoom(code) {
  Scene.mode = 'grounds'; Scene.gateT = -1; Scene.gateOpen = 0; Scene.zoomZ = 0;
  Scene.zoom = 1; Scene.fade = 1; Scene.arrivals = []; Scene.walkers = []; Scene.seenIds = new Set();
  Game.isHost = true;
  Game.code = code;
  Game.hostLost = false;
  // The host is the screen, not a player. To play, scan the QR on a phone.
  Game.state = {
    phase: 'lobby',
    host: Net.myId,
    players: [],
  };

  Game.joinOrder = [];
  Net.subscribe(ROOM_PREFIX + code, onHostMessage);
  broadcastState();

  clearInterval(Game.heartbeat);
  let strikes = 0; // consecutive heartbeats with the socket down
  Game.heartbeat = setInterval(() => {
    broadcastState();
    if (!Net.ready) {
      if (++strikes >= 2) setConn('err', 'RELAY UNREACHABLE');
    } else if (strikes) {
      strikes = 0;
      setConn('live', 'LIVE \u2014 YOU ARE THE HOST');
    }
  }, 3500);

  clearInterval(Game.clock);
  Game.clock = setInterval(clockTick, 1000);

  setConn('live', 'LIVE \u2014 YOU ARE THE HOST');
  showScreen('lobby');
  renderLobby();
}

/* ---------------- guest logic ---------------- */
async function joinRoom(codeRaw) {
  const code = cleanCode(codeRaw);
  hideJoinError();
  if (code.length !== 4) {
    showJoinError('CODE MUST BE 4 CHARACTERS.');
    return;
  }

  setBusy(true);
  Game.isHost = false;
  Game.code = code;
  Game.hostLost = false;
  Game.pinnedHost = null;
  Game.lastStateMsgTs = 0;
  Game.remoteVotedIds = null;
  Game.state = null;
  setConn('wait', 'KNOCKING\u2026');

  Game.joining = true;
  Game.lastJoinRetry = Date.now();
  Net.subscribe(ROOM_PREFIX + code, onGuestMessage);
  // private channel for the secret role deal — never published to the room
  Net.subscribe(ROOM_PREFIX + code + '-deal-' + Net.myId, onGuestMessage);
  // private channel for room-search findings — only this phone sees them
  Net.subscribe(ROOM_PREFIX + code + '-find-' + Net.myId, onGuestMessage);
  Net.subscribe(ROOM_PREFIX + code + '-secret-' + Net.myId, onGuestMessage);
  // publish() never rejects: it queues while the socket is still coming up
  await Net.publish({ t: 'join', id: Net.myId, name: getName(), avatar: Game.avatar });

  // Countdown so a wrong code is not a silent 15s hang.
  let left = 15;
  clearInterval(Game.joinCount);
  Game.joinCount = setInterval(() => {
    left -= 1;
    if (left <= 0) { clearInterval(Game.joinCount); return; }
    for (const sel of ['#btn-phone-join', '#btn-join']) {
      const el = $(sel); if (el && el.disabled) el.textContent = 'KNOCKING\u2026 ' + left;
    }
  }, 1000);
  clearTimeout(Game.joinHint);
  Game.joinHint = setTimeout(() => {
    if (Game.joining) showJoinError('STILL KNOCKING\u2026 CHECK THE CODE IS EXACTLY AS SHOWN ON THE BIG SCREEN.');
  }, 5000);
  clearTimeout(Game.joinTimeout);
  Game.joinTimeout = setTimeout(() => {
    // A retained lobby state is not confirmation: only our own seat is.
    if (Game.state && Array.isArray(Game.state.players) &&
        Game.state.players.some((pl) => pl.id === Net.myId)) return;
    Game.joining = false;
    const relayDown = !Net.ready;
    setBusy(false);
    leaveRoom();
    setConn('off', 'OFFLINE');
    showJoinError(
      relayDown
        ? 'CANNOT REACH THE RELAY \u2014 CHECK YOUR CONNECTION.'
        : 'NO ROOM FOUND AT THAT CODE. MAKE SURE THE HOST IS ONLINE.'
    );
  }, 15000);

  clearInterval(Game.watchdog);
  Game.watchdog = setInterval(() => {
    if (Game.state && Date.now() - Game.lastStateTs > 20000) {
      Game.hostLost = true;
      setConn('err', 'HOST LOST');
      if (Game.mode === 'phone') renderSeat();
      else renderLobby();
    }
  }, 2000);
  clearInterval(Game.clock);
  Game.clock = setInterval(clockTick, 1000);
  // NOTE: the join button stays disabled ("KNOCKING…") until the
  // host answers, the code fails, or the 15s timeout fires.
}

function onGuestMessage(m) {
  if (m.t === 'state') {
    // Retained state from a dead room can arrive instantly on subscribe;
    // anything older than STALE_MS is a ghost, not a live host.
    if (m.ts && Date.now() - m.ts > STALE_MS) return;
    // Pin the first host seen and never accept state (or replays) from
    // anyone else / from the past — the broker is public and unauthenticated.
    if (Game.pinnedHost && m.host && m.host !== Game.pinnedHost) return;
    if (m.ts && Game.lastStateMsgTs && m.ts <= Game.lastStateMsgTs) return;
    if (!Game.pinnedHost && m.host) Game.pinnedHost = m.host;
    if (m.ts) Game.lastStateMsgTs = m.ts;
    if (Array.isArray(m.votedIds)) Game.remoteVotedIds = m.votedIds;
    setBusy(false);
    Game.lastStateTs = Date.now();
    Game.state = m;
    if (Game.joining && m.phase === 'lobby') {
      if (Array.isArray(m.players) && m.players.some((pl) => pl.id === Net.myId)) {
        Game.joining = false;
      } else if (Date.now() - Game.lastJoinRetry > 3000) {
        // The join publish was dropped (QoS 0): ask again. The host
        // updates by id, so a retry can never create a duplicate seat.
        Game.lastJoinRetry = Date.now();
        Net.publish({ t: 'join', id: Net.myId, name: getName(), avatar: Game.avatar });
      }
    }
    Game.hostLost = false;
    setConn('live', 'LIVE');
    const inGame = ['intro', 'evidence', 'discussion', 'accusation', 'verdict', 'play'].includes(m.phase);
    if (Game.lastPhase !== m.phase) {
      Game.lastPhase = m.phase;
      Game.accuseTarget = null;
      Game.rumorSel = null;
      Game.questionSel = null;
      Game.boardSel = null;
      Game.viewRoom = null;
      Game.plantSel = null;
      if (!inGame) { Game.myRole = null; Game.findings = {}; Game.myHand = []; Game.seen = {}; }
      Game.refutePrompt = null; Game.suggestSel = null; Game.accuseSel = null;
      Game.voted = false;
      Game.remoteVotedIds = [];
      if (m.phase === 'intro') startIntro();
      else stopIntro();
      setRainForPhase(m.phase);
      if (m.phase === 'accusation' || m.phase === 'verdict') triggerFlash();
    }
    // Deal lost on the way (QoS 0)? Ask the host again, throttled.
    // In the Clue game there is no role deal — the hand is the secret.
    const missingDeal = m.phase === 'play' ? !Game.myHand.length : inGame && !Game.myRole;
    if (missingDeal && Date.now() - Game.lastRedealAt > 5000) {
      Game.lastRedealAt = Date.now();
      Net.publish({ t: 'redeal', id: Net.myId });
    }
    // A refutation prompt is only live while the host is asking ME.
    // If the turn or the pending question moved on (e.g. the 30s
    // timeout auto-refuted for me), drop the stale picker.
    if (m.phase === 'play' && m.case) {
      if (!m.case.pending || (Game.refutePrompt && m.case.pending.entryId !== Game.refutePrompt.entryId)) Game.refutePrompt = null;
      const turnPlayer = m.players && m.players[m.case.turn];
      if (!turnPlayer || turnPlayer.id !== Net.myId) { Game.suggestSel = null; Game.accuseSel = null; }
    }
    if (Game.mode === 'phone') {
      showScreen('phone');
      if (inGame) {
        showPhoneView('game');
        renderPhoneGame();
      } else {
        showPhoneView('seat');
        renderSeat();
      }
    } else if (inGame) {
      if ($('#screen-game').classList.contains('hidden')) showScreen('game');
      renderGame();
    } else if (m.phase === 'briefing') {
      if ($('#screen-briefing').classList.contains('hidden')) showBriefing();
    } else {
      if ($('#screen-lobby').classList.contains('hidden')) showScreen('lobby');
      renderLobby();
    }
  } else if (m.t === 'deal' && m.to === Net.myId &&
             (!Game.pinnedHost || m.from === Game.pinnedHost)) {
    // your secret role, dealt privately — never broadcast to the room
    Sound.sfx('deal');
    Game.myRole = { role: m.role, objective: m.objective || 'solve', trait: m.trait, alibi: m.alibi, secret: m.secret, method: m.method || '' };
    Game.rumorUsed = false;
    Game.voted = false;
    Game.accuseTarget = null;
    Game.rumorSel = null;
    Game.questionSel = null;
    Game.boardSel = null;
    if (Game.mode === 'phone') {
      showScreen('phone');
      showPhoneView('game');
      renderPhoneGame();
    }
  } else if (m.t === 'secret' && m.to === Net.myId &&
             (!Game.pinnedHost || m.from === Game.pinnedHost)) {
    if (m.kind === 'hand') { Game.myHand = m.hand || []; Game.seen = {}; }
    else if (m.kind === 'refuted') { Game.seen[m.card] = true; }
    else if (m.kind === 'refute-request') { Game.refutePrompt = m; }
    if (Game.mode === 'phone') renderPhoneGame();
  } else if (m.t === 'deny' && m.to === Net.myId) {
    Game.joining = false;
    setBusy(false);
    clearTimeout(Game.joinTimeout);
    leaveRoom();
    showJoinError(m.reason || 'THE HOST TURNED YOU AWAY.');
    setConn('off', 'OFFLINE');
  } else if (m.t === 'closed') {
    Game.joining = false;
    setBusy(false);
    clearTimeout(Game.joinTimeout);
    leaveRoom();
    showJoinError('THE HOST CLOSED THE CASE.');
    setConn('off', 'OFFLINE');
  } else if (m.t === 'finding' && m.to === Net.myId &&
             (!Game.pinnedHost || m.from === Game.pinnedHost)) {
    // your private search find — dealt only to this phone, never broadcast
    Game.findings[m.room] = m.text;
    Sound.sfx('deal');
    if (Game.mode === 'phone') renderPhoneGame();
  }
}

/* ---------------- start / leave ---------------- */
function startGame() {
  if (!Game.isHost || !Game.state) return;
  if (Game.state.phase !== 'lobby' || Game.state.players.length === 0) return;
  Sound.click(880);

  // six guests: keep the humans who joined, fill the rest with bots.
  // Each seat is a unique sprite token on the board.
  const suspects = buildSuspects(Game.state.players);
  { // bots take the colours the humans weren't assigned
    const used = new Set(suspects.filter((s2) => !s2.isBot).map((s2) => s2.color));
    let next = 0;
    for (const s2 of suspects) {
      if (typeof s2.color !== 'number') {
        while (used.has(next)) next = (next + 1) % CHAR_COLORS.length;
        s2.color = next; used.add(next);
      }
    }
  }
  const usedAvatars = new Set();
  for (const s of suspects) {
    while (usedAvatars.has(s.avatar)) s.avatar = randomBuildId();
    usedAvatars.add(s.avatar);
  }

  // host-only secrets: the envelope and the hands never ride public state
  const dealt = dealClueCards(suspects);
  Game.localEnvelope = dealt.envelope;
  Game.localHands = dealt.hands;
  Game.localSeen = {};
  Game.localKnownHolds = {};
  for (const s of suspects) { Game.localSeen[s.id] = new Set(); Game.localKnownHolds[s.id] = new Set(); }
  Game.localKnownEnvelope = new Set(); // cards proven to be in the envelope (no refutation)
  Game.localNoHold = {};
  for (const s of suspects) Game.localNoHold[s.id] = new Set(); // cards this player is known NOT to hold
  Game.localMurdererId = null;
  Game.localClues = null;
  Game.localDeals = null;
  Game.localObjectives = null;
  Game.localMethod = null;
  Game.localHotRooms = null;
  Game.localAccusations = null;
  Game.rumorPlanted = false;

  Game.state.players = suspects.map((s, i) => ({
    id: s.id, name: s.name, avatar: s.avatar, isBot: s.isBot,
    cases: s.cases, solves: s.solves,
    pos: { ...BOARD_STARTS[i % BOARD_STARTS.length] },
    room: null, eliminated: false,
  }));
  Game.state.phase = 'intro';
  Game.gatePending = true;
  Game.state.case = {
    id: uid(),
    chat: [],
    log: [],
    suggestions: [],
    turn: 0,
    rolled: false,
    dice: 0,
    stepsLeft: 0,
    enteredRoom: false,
    pending: null,
    visitedRooms: [],
    envelope: null,
    winner: null,
    winnerByAccusation: false,
  };
  clueLog(Game.state.case, 'THE HOUSE IS SET. SIX GUESTS. ONE ENVELOPE.');
  // Fresh board: tokens must not "walk" from last game's squares.
  for (const k of Object.keys(boardLastPos)) delete boardLastPos[k];
  for (const k of Object.keys(boardAnims)) delete boardAnims[k];
  drawBoard._running = false;

  // The lobby stays up while the gate swings and the camera pushes in;
  // only when the zoom lands on the house does the game screen (and
  // with it the intro) appear — nothing pops in mid-animation.
  Scene.mode = 'grounds';
  Scene.gateT = 0;
  Scene.gateOpen = 0;
  Scene.zoom = 1;
  Scene.zoomZ = 0;
  Scene.fade = 1;
  setTimeout(() => {
    if (!Game.state || Game.state.phase !== 'intro') { Game.gatePending = false; return; }
    Game.gatePending = false;
    showScreen('game');
    broadcastState();
    startIntro();
    Sound.thunder();
  }, 5300);
}

/* the host ends the introduction and opens the evidence */
function beginInvestigation() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'intro') return;
  Sound.sfx('floor');
  setRainForPhase('play');
  stopIntro();
  s.phase = 'play';
  broadcastState();
  renderGame();
  dealHands(); // private hands only — the envelope stays host-side
  scheduleBotTurn();
}

/* the host can skip ahead: jump the introduction to its last beat */
function skipIntro() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'intro') return;
  stopIntro();
  Game.introStep = introTotal() - 1;
  renderIntro();
  Sound.click(520);
}

/* send each human detective their secret role over a PRIVATE topic, so the
   murderer's identity never rides the shared room channel where anyone
   could sniff it */
function dealRoles(suspects, murdererId) {
  for (const s of suspects) {
    if (s.isBot || !Game.localDeals) continue;
    Net.publishTo(ROOM_PREFIX + Game.code + '-deal-' + s.id, {
      t: 'deal', to: s.id, ...Game.localDeals[s.id],
    });
  }
}

function returnToLobby() {
  if (!Game.isHost || !Game.state) return;
  Sound.click(500);
  // Drop auto-seated bots: a rematch lobby full of bots denies new
  // humans with HOUSE IS FULL. Humans keep their seats + join order.
  Game.state.players = Game.state.players.filter((pl) => !pl.isBot);
  Game.state.phase = 'lobby';
  Game.state.case = null;
  resetCaseState();
  broadcastState();
  showScreen('lobby');
  renderLobby();
}

/* wipe everything the case dealt, so the next round is clean */
function resetCaseState() {
  Game.myRole = null;
  Game.accuseTarget = null;
  Game.rumorSel = null;
  Game.questionSel = null;
  Game.boardSel = null;
  Game.viewRoom = null;
  Game.findings = {};
  Game.plantSel = null;
  Game.voted = false;
  Game.rumorUsed = false;
  Game.lastPhase = null;
  Game.localMurdererId = null;
  Game.localSusp = null;
  Game.localAccusations = null;
  Game.localObjectives = null;
  Game.localMethod = null;
  Game.localHotRooms = null;
  Game.localHands = null;
  Game.localEnvelope = null;
  Game.localSeen = null;
  Game.localKnownHolds = null;
  Game.localKnownEnvelope = null;
  Game.localNoHold = null;
  Game.myHand = [];
  Game.seen = {};
  Game.refutePrompt = null;
  Game.suggestSel = null;
  Game.accuseSel = null;
  Game.localClues = null;
  Game.localDeals = null;
  Game.remoteVotedIds = null;
  Game.lastRedealAt = 0;
  Game.rumorPlanted = false;
  clearTimeout(Game.botTimer);
  Game.botTimer = null;
  clearTimeout(Game.clueTimer);
  Game.clueTimer = null;
  clearTimeout(Game.refuteTimer);
  Game.refuteTimer = null;
  clearTimeout(Game.witnessTimer);
  Game.witnessTimer = null;
  stopIntro();
  stopTyping();
  Game.introStep = 0;
}

function leaveRoom() {
  if (Game.state && !Game.isHost) {
    Net.publish({ t: 'leave', id: Net.myId });
  } else if (Game.state && Game.isHost) {
    Net.publish({ t: 'closed' });
    // Clear the retained state (empty retained payload = delete per MQTT
    // spec) so this room code doesn't look occupied to the next creator.
    if (Net.ready && Net.topic) Net.send(mqttPubPacket(Net.topic, '', true));
  }
  clearInterval(Game.heartbeat);
  clearInterval(Game.watchdog);
  clearInterval(Game.clock);
  clearTimeout(Game.joinTimeout);
  clearTimeout(Game.joinHint);
  clearInterval(Game.joinCount);
  Game.joining = false;
  Game.gatePending = false;
  Game.heartbeat = Game.watchdog = Game.joinTimeout = Game.clock = null;
  resetCaseState();
  Net.close();
  Game.isHost = false;
  Game.code = null;
  Game.state = null;
  Game.hostLost = false;
  Game.pinnedHost = null;
  Game.lastStateMsgTs = 0;
  if (Game.mode === 'phone') {
    showScreen('phone');
    showPhoneView('join');
    setPhoneJoinStep('name'); // errors live on the name step; never strand on character
  } else {
    showScreen('menu');
  }
  setConn('off', 'OFFLINE');
}

/* ---------------- briefing ---------------- */
const BRIEFING_TEXT =
`GRAYHAVEN, 1962.

The rain hasn't stopped for nine days.

Tonight it washed the city's worst-kept
secret out of the gutters:

VICTOR ASHFORD \u2014 publisher,
philanthropist, blackmailer \u2014
found cold in the study of Ashford Manor.

The safe hangs open. The ledger is gone.
Six people were in the house tonight.
Only one of them is lying.

Your move, detective.`;

let typingTimer = null;

function showBriefing() {
  showScreen('briefing');
  const btn = $('#btn-back');
  btn.textContent = Game.isHost ? 'BACK TO LOBBY' : 'WAITING FOR HOST\u2026';
  btn.disabled = !Game.isHost;

  const el = $('#briefing-text');
  $('#casefile-foot').classList.add('hidden');
  clearInterval(typingTimer);
  let i = 0;
  el.textContent = '';
  typingTimer = setInterval(() => {
    i += 2;
    if (i >= BRIEFING_TEXT.length) {
      finishBriefing();
      return;
    }
    el.textContent = BRIEFING_TEXT.slice(0, i) + '\u2588';
  }, 30);
}

function finishBriefing() {
  clearInterval(typingTimer);
  typingTimer = null;
  $('#briefing-text').textContent = BRIEFING_TEXT;
  $('#casefile-foot').classList.remove('hidden');
}

/* ============================================================
   ASHFORD MANOR — THE BOARD GAME

   A social-deduction murder mystery. Six houseguests are shaken
   down for the night at Ashford Manor; one of them is the
   murderer. The rest have to work out who — and the murderer has
   every reason to point at someone else. Bots fill the empty
   seats so the case is always a full six, and they lie, deflect
   and accuse exactly like the humans do.

   The host tab runs the case: it deals the roles, reveals the
   clues, drives the bots and calls the verdict. What every
   player sees syncs through the same retained state message;
   each detective's secret role travels as a private 'deal'.

   The deduction has a fair, learnable tell: GENUINE clues are
   physical evidence (they describe things), PLANTED clues are
   hearsay (someone "swears", "recalls", "saw"). Innocent bots
   weigh the physical clues more heavily — a sharp detective can
   learn to do the same.

   The third degree gives every detective one question per case.
   The murderer's answers have a habit — they turn the question
   back on the room — and that habit is another fair tell.
   ============================================================ */

const SUSPECT_MAX = 6;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* --- the houseguests the bots can be --- */
const BOT_PERSONAS = [
  { name: 'AGATHA REYES', avatar: 'detective', trait: 'the spirit medium',
    alibi: 'I was alone with the spirits, as I am every night of my life.',
    secret: 'I\u2019ve been taking Victor\u2019s money for years, and his silence.' },
  { name: 'THEO BRANDT', avatar: 'reporter', trait: 'the journalist',
    alibi: 'Chasing a story, as ever. I came and went when I pleased.',
    secret: 'I was squeezing Victor for small change too. It\u2019s only a habit.' },
  { name: 'SILAS GREAVES', avatar: 'sergeant', trait: 'the estate lawyer',
    alibi: 'I was in the study all evening, going through Victor\u2019s papers. Business, nothing more.',
    secret: 'I\u2019ve forged Victor\u2019s signature on more than one deed.' },
  { name: 'EVELYN CROSS', avatar: 'widow', trait: 'the young widow',
    alibi: 'I was in my room reading. I barely knew the man, whatever they\u2019re saying.',
    secret: 'I\u2019ve been meeting someone else every night this week.' },
  { name: 'HENRY BLACKWELL', avatar: 'butler', trait: 'the butler',
    alibi: 'I was serving in the dining room until the last guest left.',
    secret: 'I have keys to every room in this house. Everyone knows. No one asks.' },
  { name: 'DR. ELEANOR VANE', avatar: 'doctor', trait: 'the house doctor',
    alibi: 'I examined the body only after the housekeeper called. That is the truth of it.',
    secret: 'Victor paid me to keep a certain diagnosis quiet for years.' },
];

/* alibi + secret for the human seats — they're houseguests too */
const GUEST_FLAVOR = [
  { alibi: 'I was in the billiard room giving Victor his lesson. He lost as always.',
    secret: 'I\u2019ve been borrowing against Victor\u2019s name behind his back.' },
  { alibi: 'I was in the conservatory, smoking. The rain cut my walk short.',
    secret: 'I know where the ledger really is, and I\u2019ve been thinking about that.' },
  { alibi: 'I was in the pantry seeing to the decanters. One drink for the road.',
    secret: 'I\u2019ve been meeting Victor\u2019s "associate" — and I\u2019d rather you didn\u2019t.' },
];

/* --- v0.6.0: the pivot — nobody is a pure spectator ---
   Every seat is dealt a private objective, so every houseguest is both a
   suspect and a detective. The murderer must slip away; a couple of the
   others are hiding something and must survive the vote; the rest must name
   the murderer. Objectives travel as a private 'deal' (never the public
   state) and are revealed and scored at the verdict. */
const OBJECTIVES = {
  escape:  { title: 'SLIP AWAY', tag: 'HUSH',     line: 'YOU ENDED VICTOR ASHFORD. NEVER BE NAMED.' },
  survive: { title: 'THE SECRET', tag: 'HIDING',  line: 'YOU\u2019RE HIDING SOMETHING. SURVIVE THE VOTE.' },
  solve:   { title: 'THE NAME',   tag: 'DETECTIVE', line: 'NAME THE MURDERER. CATCH HIM AND YOUR NAME IS CLEAR.' },
};

/* How Victor died — dealt only to the murderer, revealed at the verdict.
   The room has to work out who did it *and* how. */
const METHODS = [
  'POISON IN THE BRANDY — POUR IT SLOW, AND LET THE RAIN DO THE TALKING.',
  'THE SAFE COMBINATION — OPENED IT, TOOK THE LEDGER, AND WALKED OUT THE WINDOW.',
  'A CUE FROM THE BILLIARD ROOM — ONE BLOW, AND NO ONE HEARD A THING OVER THE RAIN.',
  'A KNIFE FROM THE PANTRY — COLD STEEL, A QUIET HOUSE, NO WITNESSES.',
];

/* deal the private objectives: the murderer slips away, one or two houseguests
   are hiding something, the rest have to name the killer */
function dealObjectives(suspects, murdererId) {
  const guests = suspects.filter((s) => s.id !== murdererId);
  const hideout = shuffle(guests)
    .slice(0, randInt(1, Math.min(2, guests.length)))
    .map((s) => s.id);
  const hiding = new Set(hideout);
  for (const s of suspects) {
    s.objective = s.id === murdererId ? 'escape' : hiding.has(s.id) ? 'survive' : 'solve';
  }
}

const ROOMS = ['the library', 'the conservatory', 'the card room', 'the billiard room', 'the sunroom', 'the pantry', 'the corridor'];
const HOURS = ['nine', 'ten', 'eleven', 'midnight'];

/* --- the evidence ---
   Every exhibit is tagged with the room of the manor it came from —
   a little of Clue, a lot of atmosphere. */
const GENUINE_CLUES = [
  { room: 'the study', prop: 'window', text: 'The study window was latched from the inside. {name} says they never went near it.' },
  { room: 'the study', prop: 'print', text: 'A wet shoe-print, size ten, ran from the safe to the door — then stopped dead. {name} is the only guest who wears a ten.' },
  { room: 'the library', prop: 'pipe', text: 'The missing ledger page smelled of pipe ash. {name}\u2019s pipe was the only one lit all night.' },
  { room: 'the study', prop: 'safe', text: 'The safe was opened with the combination. Only Victor — and {name} — ever knew it.' },
  { room: 'the pantry', prop: 'brandy', text: 'Two sips of brandy, gone cold on the sideboard. The victim poured for {name}, who stayed very late.' },
  { room: 'the study', prop: 'mud', text: 'Mud on the rug, but none on the step. {name}\u2019s coat was caked with it — whoever tracked it crossed the study, not the hall.' },
  { room: 'the card room', prop: 'cards', text: 'The card table was still set for six — one chair pushed back, one glass untouched. {name}\u2019s seat.' },
  { room: 'the billiard room', prop: 'cue', text: 'A cue lay where it had fallen, chalk still on the tip. {name} had just played — and left in a hurry.' },
  { room: 'the conservatory', prop: 'door', text: 'Wet footprints stopped at the conservatory door. {name} came in from the rain and never went back out.' },
  { room: 'the sunroom', prop: 'curtain', text: 'The sunroom curtain was drawn from inside. {name} had been watching the rain from the dark.' },
];
const PLANTED_CLUES = [
  { room: 'the corridor', prop: 'voices', text: 'A houseguest swears the voices raised in the corridor were {name}\u2019s, and the victim\u2019s.' },
  { room: 'the pantry', prop: 'shelf', text: 'The cook recalls {name} in the pantry that night — "looking for something."' },
  { room: 'the study', prop: 'note', text: 'Someone saw {name} slip Victor a note just before the lights went out.' },
  { room: 'the corridor', prop: 'car', text: 'The gardener says {name} stood out in the rain for an age. An age.' },
  { room: 'the study', prop: 'cufflink', text: 'Someone swears they picked a cufflink up beside the safe - and names {name} as its owner.' },
  { room: 'the corridor', prop: 'car', text: 'The chauffeur swears {name}\u2019s car was due back at midnight. It never came back.' },
  { room: 'the card room', prop: 'dealer', text: 'A dealer swears {name} counted cards all night — and counted wrong.' },
  { room: 'the billiard room', prop: 'cue', text: 'Someone saw {name} racking balls alone at midnight, nobody else around.' },
  { room: 'the conservatory', prop: 'plant', text: 'The gardener swears {name} was in the conservatory at midnight, watering nothing.' },
  { room: 'the sunroom', prop: 'curtain', text: 'A maid recalls {name} in the sunroom, staring at the rain like it owed them money.' },
];

/* --- what the bots say on the floor --- */
const INNOCENT_LINES = [
  'I was in {room} when the clock struck {hour}. I\u2019ve nothing to hide, detective.',
  'I\u2019ve told you my piece. Now who\u2019s going to stop performing and start talking?',
  'Poor Victor. He made a great many enemies, but I\u2019m not among them.',
  'I keep thinking about {other}. {other} had reasons, and {other} had the nerve.',
  'I\u2019d trust the evidence over anyone\u2019s pretty story. Including my own.',
  'I was alone for a while. Grief does strange things to a person — to all of us.',
];
const MURDERER_LINES = [
  'I wouldn\u2019t put too much weight on rumour. Questions are for people with something to hide.',
  'I\u2019ll say what no one else will — {other} was unsteady all night. I\u2019m sorry to be the one to say it.',
  'I was in {room}, and I\u2019ll say it again, and I\u2019ll say it calmly. I\u2019ve nothing to answer for.',
  'Careful, detective. The wrong accusation in this house is a bullet with no gun behind it.',
  'I\u2019m as shocked as any of you. Which is more than {other} can say for themselves.',
  'I didn\u2019t kill Victor. But I\u2019ll tell you who did, if you\u2019re man enough to hear it.',
];
const MURDERER_CLUE_DEFLECT = [
  'That "evidence"? Half the city\u2019s prints are in that house. It proves nothing at all.',
  'You call that a clue? I\u2019ve seen better alibis in a tabloid confession.',
  'Every guest in this house had a reason to be near that safe. Including you.',
  'Spooky. Now tell us what you were doing at {hour}, while we\u2019re on the subject.',
];
const INNOCENT_CLUE_NOTE = [
  'That clue keeps haunting me. It fits too well — and I don\u2019trust a thing that fits.',
  'Something about that exhibit doesn\u2019t sit right with me. Too tidy. Too convenient.',
  'I\u2019ll admit it — that clue has me spooked. Nobody leaves things lying around by accident.',
  'That evidence reeks of a story someone wrote in advance. I\u2019m watching you.',
];
const INNOCENT_DEFEND_SELF = [
  'Me? That clue is twisted. I was elsewhere, and I\u2019ll prove it to your face.',
  'That\u2019s a frame, plain and simple. I wasn\u2019t anywhere near it — ask anyone.',
  'I\u2019ve spent the evening being painted as a villain. This is just the latest brushstroke.',
];
const MURDERER_ACCUSE_NOTE = 'If you ask me, {other} has been lying about where they were. I noticed it at dinner.';

/* --- the third degree: one question per detective, and the answers --- */
const QUESTION_TPL = [
  '{target}. Where were you when it happened? And don\'t say "nowhere interesting."',
  '{target} \u2014 the floor wants to hear it. Who do you think did this, and why?',
  '{target}. What were you doing when the lights went out? Take your time.',
];
const ANSWER_STRAIGHT = [
  'I was where I said I was. The rain saw, and the rain doesn\'t gossip.',
  'My alibi is my alibi. I\'ve nothing to add and nobody to blame.',
  'I\'ve told you my piece. Ask the room whether I lied \u2014 I\'ll wait right here.',
];
const ANSWER_DEFLECT = [
  'Funny you ask that. {other} \u2014 what were YOU doing? I\'ll wait for that answer.',
  'That\'s a question for {other}, not me. I noticed how steady {other} looked. Too steady.',
  'I\'d rather you asked {other}. I\'ve noticed how {other} keeps glancing at the door.',
];
const ANSWER_MURDERER_VAGUE = [
  'I was where I said I was. The storm was loud and I slept fitfully. That\'s all there is.',
  'Ask me again and I\'ll answer again \u2014 same story, same room, same rain. Nothing more.',
];

/* Build the six suspects: keep the humans who joined, fill the rest with bots. */
function buildSuspects(players) {
  const flavorDeck = shuffle(GUEST_FLAVOR); // deal without replacement
  const suspects = players.slice(0, SUSPECT_MAX).map((p) => {
    if (p.isBot) {
      // Pre-seated lobby bots need their persona's alibi/secret too.
      const persona = BOT_PERSONAS.find((b) => b.avatar === p.avatar);
      return persona
        ? { ...p, trait: p.trait || persona.trait, alibi: p.alibi || persona.alibi, secret: p.secret || persona.secret }
        : p;
    }
    const f = flavorDeck.pop() || pick(GUEST_FLAVOR);
    return { ...p, trait: 'a houseguest', alibi: f.alibi, secret: f.secret };
  });
  while (suspects.length < SUSPECT_MAX) {
    const used = suspects.map((s) => s.avatar);
    const free = BOT_PERSONAS.filter((p) => !used.includes(p.avatar));
    const persona = free.length ? pick(free) : pick(BOT_PERSONAS);
    suspects.push({ id: uid(), name: persona.name, avatar: persona.avatar, isBot: true,
      trait: persona.trait, alibi: persona.alibi, secret: persona.secret });
  }
  return suspects.slice(0, SUSPECT_MAX);
}

/* 3 genuine clues (physical) point at the murderer, 3 planted (hearsay) frame innocents. */
function generateClues(suspects, murdererId) {
  const murderer = suspects.find((s) => s.id === murdererId);
  const innocents = suspects.filter((s) => s.id !== murdererId);
  const clues = [];
  for (const tpl of shuffle(GENUINE_CLUES).slice(0, 3)) {
    clues.push({ text: tpl.text.replaceAll('{name}', murderer.name), pointsTo: murdererId, genuine: true, room: tpl.room, prop: tpl.prop || null });
  }
  const targets = shuffle(innocents).slice(0, 3);
  const planted = shuffle(PLANTED_CLUES);
  for (let i = 0; i < 3; i++) {
    clues.push({ text: planted[i].text.replaceAll('{name}', targets[i].name), pointsTo: targets[i].id, genuine: false, room: planted[i].room, prop: planted[i].prop || null });
  }
  return shuffle(clues);
}

/* the last few spoken lines, so the bots don't repeat themselves */
function recentChatTexts(n) {
  const c = Game.state && Game.state.case;
  if (!c || !c.chat) return [];
  return c.chat.slice(-(n || 3)).map((l) => l.text);
}

/* A bot's line on the floor. The murderer deflects; the innocent talks
   straight. Never the same line twice in a row — the rain is repetitive,
   the suspects are not. */
function botLineFor(speaker, suspects, murdererId, lastClue, recent) {
  const isMurderer = speaker.id === murdererId;
  let line = '';
  for (let tries = 0; tries < 6; tries++) {
    const other = pick(suspects.filter((s) => s.id !== speaker.id));
    const fill = (arr) => {
      const str = Array.isArray(arr) ? pick(arr) : arr;
      return str
        .replaceAll('{other}', other.name)
        .replaceAll('{room}', pick(ROOMS))
        .replaceAll('{hour}', pick(HOURS));
    };
    if (lastClue && Math.random() < 0.6) {
      if (lastClue.pointsTo === speaker.id) {
        line = fill(isMurderer ? MURDERER_CLUE_DEFLECT : INNOCENT_DEFEND_SELF);
      } else {
        const base = fill(isMurderer ? MURDERER_LINES : INNOCENT_LINES);
        line = isMurderer ? base : base + ' ' + fill(INNOCENT_CLUE_NOTE);
      }
    } else {
      line = fill(isMurderer ? MURDERER_LINES : INNOCENT_LINES);
    }
    if (!(recent || []).includes(line)) break;
  }
  return line;
}

/* ---------------- the room's private theories ----------------
   The bots are reliable detectives, not oracles. Each innocent weighs the
   evidence with a private suspicion - some don't trust a thing that fits too
   well, some over-read a frame - and every seat is dealt a gut hunch toward
   one suspect before the first exhibit is even pulled. The noise is the whole
   point: the bloc can be wrong, the verdict stays uncertain, and a good human
   murderer can genuinely turn the room. */
const SUSPECT_NOISE = {
  doubtGenuine: 0.44,   // a detective discounts a genuine exhibit that "fits too well"
  halfGenuine: 0.20,    // ...or only half-believes it
  overReadPlanted: 0.44,// ...or over-reads a planted frame as fact
  hunchWeight: 2,       // a private pull toward one suspect, whatever the evidence says
  misread: 0.08,        // outright loses the thread and names at random
  rumorLift: 0.8,       // the murderer's whisper lifts its target this much
  rumorDrag: 0.4,       // ...and drags suspicion off the murderer this much
  // (was 4 / 2: a planted rumor then cut the room's catch rate from ~60% to
  // under 1% in the headless sim; 1.4 / 0.8 still cut it by ~34 points.)
};

/* Deal every seat a gut hunch: a private pull toward one other suspect, seeded
   before the first clue, so no two detectives read the same room. */
function seedSuspicion(suspects) {
  const susp = {};
  for (const s of suspects) {
    const others = suspects.filter((o) => o.id !== s.id);
    if (others.length) susp[s.id] = { [pick(others).id]: SUSPECT_NOISE.hunchWeight };
  }
  return susp;
}

/* Fold one fresh exhibit into every innocent detective's private board. Pure -
   the same routine runs in the game and in the headless balance sim. */
function weighClueInto(susp, suspects, murdererId, clue) {
  for (const s of suspects) {
    if (s.id === murdererId) continue;
    const mine = susp[s.id] || (susp[s.id] = {});
    let w = clue.genuine ? 2 : 1;
    const r = Math.random();
    if (clue.genuine) {
      if (r < SUSPECT_NOISE.doubtGenuine) continue; // they don't buy it at all
      if (r < SUSPECT_NOISE.doubtGenuine + SUSPECT_NOISE.halfGenuine) w = 1;
    } else if (r < SUSPECT_NOISE.overReadPlanted) {
      w = 2; // a frame read as fact
    }
    mine[clue.pointsTo] = (mine[clue.pointsTo] || 0) + w;
  }
}

/* The murderer's whisper lands on the whole room: it lifts the target and drags
   suspicion off the murderer. Strong enough to matter - not a giveaway. */
function rumorShiftInto(susp, suspects, murdererId, targetId) {
  for (const s of suspects) {
    if (s.id === murdererId) continue;
    const mine = susp[s.id] || (susp[s.id] = {});
    mine[targetId] = (mine[targetId] || 0) + SUSPECT_NOISE.rumorLift;
    mine[murdererId] = Math.max(0, (mine[murdererId] || 0) - SUSPECT_NOISE.rumorDrag);
  }
}

/* Who a bot accuses. Bots play their dealt objective: solvers trust the
   board, hiders vote noisily to keep the room's eye elsewhere, and the
   murderer frames whoever the room already leans toward. */
function botAccusation(voter, suspects, murdererId, susp, objectives) {
  const others = suspects.filter((s) => s.id !== voter.id);
  if (!others.length) return voter.id;
  if (voter.id === murdererId) {
    // Frame the front-runner: whoever the rest of the room already suspects
    // most is the cheapest name to push over the line.
    let best = others[0], bestScore = -1;
    for (const o of others) {
      let total = 0;
      for (const s of suspects) if (s.id !== murdererId) total += ((susp && susp[s.id]) || {})[o.id] || 0;
      if (total > bestScore) { best = o; bestScore = total; }
    }
    return best.id;
  }
  const mine = (susp && susp[voter.id]) || {};
  const obj = (objectives && objectives[voter.id]) || 'solve';
  const misread = obj === 'survive' ? SUSPECT_NOISE.misread * 1.5 : SUSPECT_NOISE.misread;
  const jitter = obj === 'solve' ? 0.15 : obj === 'survive' ? 0.7 : 0.4;
  if (Math.random() < misread) return pick(others).id;
  const scored = others.map((s) => ({ id: s.id, score: (mine[s.id] || 0) + Math.random() * jitter }));
  scored.sort((a, b) => b.score - a.score);
  return scored[0].id;
}

function tallyVotes(accusations, murdererId, pins) {
  const counts = {};
  for (const accused of Object.values(accusations)) counts[accused] = (counts[accused] || 0) + 1;
  let accusedId = null, best = -1, tied = false;
  for (const id of Object.keys(counts)) {
    if (counts[id] > best) { accusedId = id; best = counts[id]; tied = false; }
    else if (counts[id] === best) tied = true;
  }
  // a dead heat is broken by the board: the suspect the room has pinned the
  // most theories on is the one the house leans toward. No pins, no consensus:
  // a mistrial, and the murderer walks. No coin flips, no arbitrary winner.
  if (tied) {
    const pinCounts = {};
    for (const pin of pins || []) pinCounts[pin.to] = (pinCounts[pin.to] || 0) + 1;
    const tiedIds = Object.keys(counts).filter((id) => counts[id] === best);
    let top = null, topPins = -1, forTop = 0;
    for (const id of tiedIds) {
      const pc = pinCounts[id] || 0;
      if (pc > topPins) { top = id; topPins = pc; forTop = 1; }
      else if (pc === topPins) forTop++;
    }
    if (top && topPins > 0 && forTop === 1) {
      return { accusedId: top, caught: top === murdererId, counts };
    }
    return { accusedId: null, caught: false, mistrial: true, counts };
  }
  return { accusedId, caught: accusedId === murdererId, counts };
}

/* ---------------- prefs ---------------- */
function savePrefs() {
  try {
    localStorage.setItem('gh-name', Game.name);
    localStorage.setItem('gh-avatar', Game.avatar);
    if (typeof Game.color === 'number') localStorage.setItem('gh-color', String(Game.color));
    localStorage.setItem('gh-sound', Sound.on ? '1' : '0');
    localStorage.setItem('gh-music', Game.musicMode);
  } catch {}
}

function syncSoundButtons(text) {
  const label = text || 'SOUND: ' + (Sound.on ? 'ON' : 'OFF');
  for (const sel of ['#btn-sound', '#btn-sound-game']) {
    const el = $(sel);
    if (el) el.textContent = label;
  }
}

function toggleSound() {
  Sound.setOn(!Sound.on);
  syncSoundButtons();
  savePrefs();
}

function loadPrefs() {
  try {
    Game.name = localStorage.getItem('gh-name') || '';
    Game.avatar = localStorage.getItem('gh-avatar') || buildId(DEFAULT_BUILD);
    const savedColor = Number(localStorage.getItem('gh-color'));
    Game.color = Number.isFinite(savedColor) ? savedColor : Math.floor(Math.random() * CHAR_COLORS.length);
    Game.musicMode = localStorage.getItem('gh-music') === 'code' ? 'code' : 'track';
    const sound = localStorage.getItem('gh-sound') === '1';
    if (sound) {
      // AudioContext needs a user gesture; just hint at the toggles.
      syncSoundButtons('SOUND: TAP TO ENABLE');
    } else {
      syncSoundButtons();
    }
    if (!parseBuild(Game.avatar)) { Game.builder = { ...DEFAULT_BUILD }; Game.avatar = buildId(DEFAULT_BUILD); }
    else Game.builder = parseBuild(Game.avatar);
    updateMusicButtons();
  } catch {}
}

function getName() {
  const inp = Game.mode === 'phone' ? $('#inp-phone-name') : $('#inp-name');
  const n = cleanName(inp.value) || 'Detective';
  Game.name = n;
  inp.value = n;
  savePrefs();
  return n;
}

/* ---------------- misc UI ---------------- */
function setBusy(on) {
  if (!on) { clearInterval(Game.joinCount); clearTimeout(Game.joinHint); }
  const pairs = [
    ['#btn-create', 'OPEN A CASE', 'OPENING\u2026'],
    ['#btn-join', 'KNOCK ON THE DOOR', 'KNOCKING\u2026'],
    ['#btn-phone-join', 'JOIN THE CASE', 'KNOCKING\u2026'],
  ];
  for (const [sel, idle, busy] of pairs) {
    const el = $(sel);
    if (!el) continue;
    el.disabled = on;
    el.textContent = on ? busy : idle;
  }
}

function copyText(text, btn, doneLabel) {
  const finish = () => {
    const old = btn.textContent;
    btn.textContent = doneLabel;
    setTimeout(() => { btn.textContent = old; }, 1200);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(finish).catch(() => { fallbackCopy(text); finish(); });
  } else {
    fallbackCopy(text);
    finish();
  }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch {}
  document.body.removeChild(ta);
}

function makeFavicon() {
  const rows = normalizeRows([
    '................',
    '....kkkkkk......',
    '...kggggk.......',
    '..kgsggggk......',
    '..kggggggk......',
    '...kggggk.......',
    '....kkkkk.......',
    '......kd........',
    '.......kd.......',
    '........kd......',
    '.........kd.....',
    '..........kd....',
    '...........kd...',
    '............k...',
    '................',
    '................',
  ]);
  const cv = document.createElement('canvas');
  cv.width = 16;
  cv.height = 16;
  drawSprite(cv.getContext('2d'), rows, 0, 0, 1);
  const link = document.createElement('link');
  link.rel = 'icon';
  link.type = 'image/png';
  link.href = cv.toDataURL();
  document.head.appendChild(link);
}

let tipIndex = 0;
function cycleTip() {
  const el = $('#tip');
  el.style.opacity = '0';
  setTimeout(() => {
    tipIndex = (tipIndex + 1) % TIPS.length;
    el.textContent = TIPS[tipIndex];
    el.style.opacity = '1';
  }, 600);
}

/* ---------------- wiring: TV screen ---------------- */
function initTV() {
  showScreen('menu');
  renderBuilder();
  $('#inp-name').value = Game.name;

  // deep link: ?join=CODE / ?room=CODE opens the join form pre-filled
  if (Game.urlCode) {
    $('#quick-join').classList.remove('hidden');
    $('#inp-code').value = Game.urlCode;
    $('#inp-code').focus();
  }

  $('#btn-create').addEventListener('click', () => { Sound.click(760); createRoom(); });
  $('#btn-show-join').addEventListener('click', () => {
    Sound.click(600);
    const qj = $('#quick-join');
    qj.classList.toggle('hidden');
    if (!qj.classList.contains('hidden')) $('#inp-code').focus();
  });
  $('#btn-join').addEventListener('click', () => { Sound.click(760); joinRoom($('#inp-code').value); });

  $('#inp-code').addEventListener('input', (e) => {
    e.target.value = cleanCode(e.target.value);
  });
  $('#inp-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoom(e.target.value);
  });
  $('#inp-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoom($('#inp-code').value);
  });

  $('#btn-back').addEventListener('click', returnToLobby);
  $('#casefile').addEventListener('click', (e) => {
    if (e.target.id !== 'btn-back' && typingTimer) finishBriefing();
  });

  // --- chapter one: the case screen (host-driven) ---
  $('#btn-begin-case').addEventListener('click', beginInvestigation);
  $('#btn-skip-intro').addEventListener('click', skipIntro);
  $('#btn-clue').addEventListener('click', revealNextClue);
  $('#btn-floor').addEventListener('click', openFloor);
  $('#btn-accuse-phase').addEventListener('click', callAccusations);
  $('#btn-extend').addEventListener('click', extendFloor);
  $('#btn-votes').addEventListener('click', takeVotes);
  $('#btn-new-case').addEventListener('click', returnToLobby);
  $('#btn-close-case').addEventListener('click', () => { Sound.click(360); leaveRoom(); });

  $('#btn-sound').addEventListener('click', toggleSound);
  $('#btn-sound-game').addEventListener('click', toggleSound);

  // A/B the two scores: procedural (code) vs recorded instrumental (track)
  $('#btn-music').addEventListener('click', () => {
    Sound.click(520);
    toggleMusicMode();
  });
  $('#btn-music-game').addEventListener('click', () => {
    Sound.click(520);
    toggleMusicMode();
  });

  // rotating noir one-liners
  setInterval(cycleTip, 7000);
}

/* ---------------- wiring: phone screen ---------------- */
function initPhone() {
  showScreen('phone');
  showPhoneView('join');
  setPhoneJoinStep('name');
  $('#inp-phone-name').value = Game.name;

  if (Game.urlCode) {
    // came in through the QR: code is pre-filled, field stays tucked away
    $('#inp-phone-code').value = Game.urlCode;
    $('#inp-phone-name').focus();
  } else {
    $('#code-field').classList.remove('hidden');
    $('#inp-phone-code').focus();
  }

  $('#inp-phone-code').addEventListener('input', (e) => {
    e.target.value = cleanCode(e.target.value);
  });
  // code first, then the name — Enter moves on, it does not join yet
  $('#inp-phone-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#inp-phone-name').focus();
  });
  $('#inp-phone-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') advancePhoneJoin();
  });
  $('#btn-phone-next').addEventListener('click', advancePhoneJoin);
  $('#btn-phone-back').addEventListener('click', () => {
    phoneSfx(); Sound.click(360);
    setPhoneJoinStep('name');
  });
  $('#btn-phone-join').addEventListener('click', () => {
    phoneSfx();
    Sound.click(760);
    joinRoom($('#inp-phone-code').value);
  });
  $('#btn-phone-leave').addEventListener('click', () => {
    Sound.click(360);
    leaveRoom();
  });

  // --- chapter one: the case screen (phone) ---
  $('#btn-pg-leave').addEventListener('click', () => {
    Sound.click(360);
    leaveRoom();
  });

  // the phone game body is rebuilt every render, so use delegation
  const pgBody = $('#pg-body');
  pgBody.addEventListener('click', (e) => {
    if (e.target.id === 'pg-board') {
      const s = Game.state;
      if (s && s.case && s.phase === 'play' && !s.case.pending) {
        const cur = s.players[s.case.turn];
        const rect = e.target.getBoundingClientRect();
        // Undo the camera zoom/pan so taps land on the right tile.
        const cam = e.target._camDrawn || { x: 0, y: 0, scale: 1, width: e.target.width, height: e.target.height };
        const cx = (e.clientX - rect.left) * (cam.width / rect.width);
        const cy = (e.clientY - rect.top) * (cam.height / rect.height);
        const wx = (cx - cam.width / 2) / cam.scale + cam.width / 2 + cam.x;
        const wy = (cy - cam.height / 2) / cam.scale + cam.height / 2 + cam.y;
        const x = Math.floor(wx / (cam.width / 11));
        const y = Math.floor(wy / (cam.height / 11));
        if (cur && cur.id === Net.myId && s.case.rolled && s.case.stepsLeft > 0 &&
            boardReachable(cur.pos, s.case.stepsLeft).has(x + ',' + y)) {
          sendMove(x, y);
        } else {
          e.target.classList.remove('shake');
          void e.target.offsetWidth; // restart the shake animation
          e.target.classList.add('shake');
          Sound.click(180);
        }
      }
      return;
    }
    const el = e.target.closest('[data-act], .suspect.tap, .room-tile.tap, #btn-pg-accuse, #btn-pg-chat-send');
    if (!el) return;

    // tap a manor room: look inside it (local only — nobody else sees this)
    if (el.classList.contains('room-tile')) {
      Game.viewRoom = Game.viewRoom === el.dataset.room ? null : el.dataset.room;
      Sound.click(520);
      renderPhoneGame();
      return;
    }

    // tap a suspect in the accusation grid
    if (el.classList.contains('suspect')) {
      Game.accuseTarget = el.dataset.id;
      Sound.click(620);
      renderPhoneGame();
      return;
    }
    if (el.id === 'btn-pg-accuse' && Game.accuseTarget) {
      sendAccuse(Game.accuseTarget);
      return;
    }
    if (el.id === 'btn-pg-chat-send') {
      const inp = $('#pg-chat-input');
      if (inp && inp.value.trim()) { sendChat(inp.value); inp.value = ''; }
      return;
    }

    const act = el.dataset.act;
    if (act === 'rc-skip-intro') { sendRemoteControl('skip-intro'); }
    else if (act === 'rc-begin') { sendRemoteControl('begin'); }
    else if (act === 'rc-new-case') { sendRemoteControl('new-case'); }
    else if (act === 'rc-close') { sendRemoteControl('close'); }
    else if (act === 'rumor-open') { Game.rumorSel = ''; Sound.click(400); renderPhoneGame(); }
    else if (act === 'rumor-pick') { Game.rumorSel = el.dataset.id; Sound.click(500); renderPhoneGame(); }
    else if (act === 'rumor-plant') { sendRumor(el.dataset.id); }
    else if (act === 'rumor-cancel') { Game.rumorSel = null; Sound.click(360); renderPhoneGame(); }
    else if (act === 'question-open') { Game.questionSel = ''; Sound.click(400); renderPhoneGame(); }
    else if (act === 'question-pick') { Game.questionSel = el.dataset.id; Sound.click(500); renderPhoneGame(); }
    else if (act === 'question-ask') { sendQuestion(el.dataset.id); }
    else if (act === 'question-cancel') { Game.questionSel = null; Sound.click(360); renderPhoneGame(); }
    else if (act === 'board-open') { Game.boardSel = ''; Sound.click(400); renderPhoneGame(); }
    else if (act === 'board-clue') { Game.boardSel = el.dataset.clue; Sound.click(500); renderPhoneGame(); }
    else if (act === 'board-suspect') { sendPin(Number(Game.boardSel), el.dataset.id); }
    else if (act === 'board-pull') { sendUnpin(el.dataset.pin); }
    else if (act === 'board-cancel') { Game.boardSel = null; Sound.click(360); renderPhoneGame(); }
    else if (act === 'room-search') { sendSearch(el.dataset.room); }
    else if (act === 'finding-share') { shareFinding(el.dataset.room); }
    else if (act === 'plant-open') { Game.plantSel = ''; Sound.click(400); renderPhoneGame(); }
    else if (act === 'plant-pick') { Game.plantSel = el.dataset.id; Sound.click(500); renderPhoneGame(); }
    else if (act === 'plant-do') { sendPlant(Game.viewRoom, el.dataset.id); }
    else if (act === 'plant-cancel') { Game.plantSel = null; Sound.click(360); renderPhoneGame(); }
    else if (act === 'roll-die') { sendRoll(); }
    else if (act === 'end-turn') { sendEndTurn(); }
    else if (act === 'refute-show') { sendRefute(el.dataset.card); }
    else if (act === 'suggest-open') { Game.suggestSel = { person: null, weapon: null }; Sound.click(400); renderPhoneGame(); }
    else if (act === 'suggest-person') { if (Game.suggestSel) Game.suggestSel.person = el.dataset.id; Sound.click(500); renderPhoneGame(); }
    else if (act === 'suggest-weapon') { if (Game.suggestSel) Game.suggestSel.weapon = el.dataset.id; Sound.click(500); renderPhoneGame(); }
    else if (act === 'suggest-do') { if (Game.suggestSel) sendSuggest(Game.suggestSel.person, Game.suggestSel.weapon); }
    else if (act === 'suggest-cancel') { Game.suggestSel = null; Sound.click(360); renderPhoneGame(); }
    else if (act === 'accuse-open') { Game.accuseSel = { person: null, weapon: null, room: null }; Sound.click(400); renderPhoneGame(); }
    else if (act === 'accuse-person') { if (Game.accuseSel) Game.accuseSel.person = el.dataset.id; Sound.click(500); renderPhoneGame(); }
    else if (act === 'accuse-weapon') { if (Game.accuseSel) Game.accuseSel.weapon = el.dataset.id; Sound.click(500); renderPhoneGame(); }
    else if (act === 'accuse-room') { if (Game.accuseSel) Game.accuseSel.room = el.dataset.id; Sound.click(500); renderPhoneGame(); }
    else if (act === 'accuse-do') { if (Game.accuseSel) sendAccuseClue(Game.accuseSel.person, Game.accuseSel.weapon, Game.accuseSel.room); }
    else if (act === 'accuse-cancel') { Game.accuseSel = null; Sound.click(360); renderPhoneGame(); }
  });
  pgBody.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'pg-chat-input') {
      e.preventDefault();
      const inp = $('#pg-chat-input');
      if (inp && inp.value.trim()) { sendChat(inp.value); inp.value = ''; }
    }
  });
}

/* ---------------- global wiring ---------------- */
function init() {
  loadPrefs();
  makeFavicon();
  resizeScene();
  requestAnimationFrame(drawScene);
  window.addEventListener('resize', resizeScene);

  const params = new URLSearchParams(location.search);
  Game.urlCode = cleanCode(params.get('join') || params.get('room') || '');
  Game.mode = detectMode();

  if (Game.mode === 'phone') initPhone();
  else initTV();

  // keyboard shortcuts (TV only): Space/Enter begins, Escape leaves
  window.addEventListener('keydown', (e) => {
    if (Game.mode !== 'tv') return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const inLobby = !$('#screen-lobby').classList.contains('hidden');
    if (e.key === 'Escape') {
      if (inLobby || !$('#screen-briefing').classList.contains('hidden')) {
        leaveRoom();
      }
    }
  });

  // music pauses while the tab is hidden (throttled timers would stutter),
  // rain keeps falling; resumes when you come back
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopMusic();
    } else if (Sound.on && Game.mode !== 'phone') {
      startMusic();
    }
  });

  // tell the room we're gone (best effort — the socket may not flush in time)
  window.addEventListener('beforeunload', () => {
    if (!Game.state) return;
    if (Game.isHost) {
      Net.publish({ t: 'closed' });
      if (Net.ready && Net.topic) Net.send(mqttPubPacket(Net.topic, '', true));
    } else {
      Net.publish({ t: 'leave', id: Net.myId });
    }
  });
}

document.addEventListener('DOMContentLoaded', init);
