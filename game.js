'use strict';

/* ============================================================
   GRAYHAVEN — a pixel noir murder mystery
   big-screen build v0.7.0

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
    .slice(0, 16);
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
};

// Normalise rows to a common width so a stray typo can't break the art.
function normalizeRows(rows) {
  const w = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => (r + '.'.repeat(w)).slice(0, w));
}

function drawSprite(ctx, rows, x, y, scale = 1) {
  for (let ry = 0; ry < rows.length; ry++) {
    const row = rows[ry];
    for (let rx = 0; rx < row.length; rx++) {
      const c = row[rx];
      if (c === '.') continue;
      ctx.fillStyle = PAL[c] || '#f0f';
      ctx.fillRect(x + rx * scale, y + ry * scale, scale, scale);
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

const AVATARS = [
  {
    id: 'detective',
    name: 'MARLOWE',
    tagline: "He\u2019s solved better cases in worse weather.",
    rows: normalizeRows([
      '................................',
      '...........kkkkkkkkkk...........',
      '...........kddddddddk...........',
      '...........kdkkkkkkdk...........',
      '...........kddddddddk...........',
      '...........kddddddddk...........',
      '...........kggggggggk...........',
      '......kkkkkkkkkkkkkkkkkkkk......',
      '........kkkkkkkkkkkkkkkk........',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kkkkkkkkkkkkkk.........',
      '.........kpppppppppsssk..m......',
      '.........kpppppppppsssk.m.......',
      '.........kpppppppppsssk.........',
      '.........kpppkkkkkkswwwww.......',
      '..........kppppppppssk..........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '..........ggkddddddkgg..........',
      '..........ggdddggdddgg..........',
      '.........kggdddggddddgk.........',
      '........kddddddggddddddk........',
      '.......kdddddddggdddddddk.......',
      '......kddddddddggddddddddk......',
      '.....kdddddddddggdddddddddk.....',
      '....kddddddddddggddddddddddk....',
      '...kdddddddddddggdddddddddddk...',
      '..kkkkkkkkkkkkkggkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'reporter',
    name: 'VIVIAN',
    tagline: "She\u2019d trade a secret for a byline. Anyone\u2019s.",
    rows: normalizeRows([
      '................................',
      '................................',
      '................................',
      '........dddddddddddddddd........',
      '........dddddddddddddddd........',
      '........dddddddddddddddd........',
      '........dddddddddddddddd........',
      '........dddddddddddddddd........',
      '........dddddddddddddddd........',
      '........ddpppppppppsssdd........',
      '........ddpppppppppsssdd........',
      '........ddppwwpppppkssdd........',
      '........ddppkppppppkssdd........',
      '........ddpppppppppsssdd........',
      '........dkpppppppppssskd........',
      '........dkppppggggpssskd........',
      '..........kppppppppssk..........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '...........kggggggggk...........',
      '..........kggggggggggk..........',
      '.........kggggggggggggk.........',
      '........wwgggggggggggggk........',
      '.......kwwggggggggggggggk.......',
      '......kggggggggggggggggggk......',
      '.....kggggggggggggggggggggk.....',
      '....kggggggggggggggggggggggk....',
      '...kggggggggggggggggggggggggk...',
      '..kkkkkkkkkkkkkgkkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'sergeant',
    name: 'HOLLOWAY',
    tagline: "Twenty years on the force. He\u2019s seen this house before.",
    rows: normalizeRows([
      '................................',
      '................................',
      '................................',
      '..........dddddddddddd..........',
      '..........dddddddddddd..........',
      '..........ddddwwwwdddd..........',
      '..........dddddddddddd..........',
      '.........dddddddddddddd.........',
      '.......kkkkkkkkkkkkkkkkkk.......',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kpkkkppppkkksk.........',
      '.........kppkppppppkssk.........',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kpppkkkkkksssk.........',
      '..........kppppppppssk..........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '...........kkddkdddkk...........',
      '..........kddddkdddddk..........',
      '.........ggggddkdddgggg.........',
      '........wwdddddwwddddddk........',
      '.......kwwdddddkddddddddk.......',
      '......kddddddddkdddddddddk......',
      '.....kdddddddddkddddddddddk.....',
      '....kddddddddddkdddddddddddk....',
      '...kdddddddddddkddddddddddddk...',
      '..kkkkkkkkkkkkkkkkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'widow',
    name: 'CORDELIA',
    tagline: "Mourning in black. Everyone knows why — or doesn\u2019t.",
    rows: normalizeRows([
      '................................',
      '................................',
      '...........kkkkkkkkkk...........',
      '...........kkkkkkkkkk...........',
      '...........kkkkkkkkkk...........',
      '...........kkkkkkkkkk...........',
      '...........kkkkkkkkkk...........',
      '......kkkkkkkkkkkkkkkkkkkk......',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kkpkpkpkpksksk.........',
      '.........kppwwpppppkssk.........',
      '.........kkpkpkpkpkkksk.........',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kppppggggpsssk.........',
      '..........kppppppppssk..........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '............wkwpwpw.............',
      '...........kkwwwwwwkk...........',
      '..........kkkkkgkkkkkk..........',
      '.........kkkkkkgkkkkkkk.........',
      '........kkkkkkkgkkkkkkkk........',
      '.......kkkkkkkkgkkkkkkkkk.......',
      '......kkkkkkkkkgkkkkkkkkkk......',
      '.....kkkkkkkkkkgkkkkkkkkkkk.....',
      '....kkkkkkkkkkkgkkkkkkkkkkkk....',
      '...kkkkkkkkkkkkgkkkkkkkkkkkkk...',
      '..kkkkkkkkkkkkkgkkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'kid',
    name: 'SPOTTS',
    tagline: "Too young to be here. Too knowing to be innocent.",
    rows: normalizeRows([
      '................................',
      '................................',
      '................................',
      '..........gggggggggggg..........',
      '..........ggddddddddgg..........',
      '..........gggggggggggg..........',
      '..........gggggggggggg..........',
      '..........gggggggggggg..........',
      '.......dddddddddddddddddd.......',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kppwwpppppkssk.........',
      '.........kppkppppppkssk.........',
      '.........kpppppppppsssk.........',
      '.........kpppgppppgsssk.........',
      '.........kppppggggpsssk.........',
      '..........kppppppppssk..........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '...........kggggggggk...........',
      '..........kggggggggggk..........',
      '.........kggggggggggggk.........',
      '........kggggggggggggggk........',
      '.......kggggggggggggggggk.......',
      '......kggggggggggggggggggk......',
      '.....kggggggggggggggggggggk.....',
      '....kggggggggggggggggggggggk....',
      '...kggggggggggggggggggggggggk...',
      '..kkkkkkkkkkkkkgkkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'butler',
    name: 'BUTLER',
    tagline: "He kept this house\u2019s secrets. Now there\u2019s one more.",
    rows: normalizeRows([
      '................................',
      '................................',
      '................................',
      '................................',
      '.............gggggg.............',
      '...........gmmmmmmggg...........',
      '..........gggggggggggg..........',
      '.........gggggggggggggg.........',
      '.........gpppppppppsssg.........',
      '.........gpppppppppsssg.........',
      '.........gpppppppppsssg.........',
      '.........kppwwpppppkssk.........',
      '.........kppkppppppkssk.........',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kppppggggpsssk.........',
      '..........kppppppppssk..........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kkwwkk.............',
      '...........kkkkwwkkkk...........',
      '..........kkkkkkkkkkkk..........',
      '.........kkkkkkwwkkkkkk.........',
      '........kkkkkkkkkkkkkkkk........',
      '.......kkkkkkkkkkkkkkkkkk.......',
      '......kkkkkkkkkkkkkkkkkkkk......',
      '.....kkkkkkkkkkkkkkkkkkkkkk.....',
      '....kkkkkkkkkkkkkkkkkkkkkkkk....',
      '...kkkkkkkkkkkkkkkkkkkkkkkkkk...',
      '..kkkkkkkkkkkkkkkkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'doctor',
    name: 'DOCTOR',
    tagline: "He signed the death certificate. He\u2019ll sign anything.",
    rows: normalizeRows([
      '................................',
      '................................',
      '................................',
      '................................',
      '.............gggggg.............',
      '...........gmmmmmmggg...........',
      '..........gggggggggggg..........',
      '.........gggggggggggggg.........',
      '.........gpppppppppsssg.........',
      '.........gpppppppppsssg.........',
      '.........gkkkkkkkkkkkkg.........',
      '.........kpwwwpkkpwwwsk.........',
      '.........kpkkkppppkkksk.........',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kppppggggpsssk.........',
      '..........kppppppppssk..........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '...........kssssssssk...........',
      '..........kppppspppppk..........',
      '.........kpppppsppppppk.........',
      '........kppppppspppppppk........',
      '.......kpppppppsppppppppk.......',
      '......kppppppppspppppppppk......',
      '.....kpppppppppsppppppppppk.....',
      '....kppppppppppspppppppppppk....',
      '...kpppppppppppsppppppppppppk...',
      '..kkkkkkkkkkkkkskkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'vera',
    name: 'VERA',
    tagline: "Born in this house. In debt to it.",
    rows: normalizeRows([
      '..............dddd..............',
      '.............dddddd.............',
      '..............dddd..............',
      '...........dddddddddd...........',
      '..........dddddddddddd..........',
      '.........dddddddddddddd.........',
      '.........dddddddddddddd.........',
      '.........dddddddddddddd.........',
      '.........kddddddddddddk.........',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '.........kppwwpppppkssk.........',
      '.........kppkppppppkssk.........',
      '.........kpppppppppsssk.........',
      '.........kpppppppppsssk.........',
      '........wkppppggggpssskw........',
      '..........kppppppppssk..........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '...........kkwwwwwwkk...........',
      '..........kggggggggggk..........',
      '.........kggggggggggggk.........',
      '........kggggggggggggggk........',
      '.......kggggggggggggggggk.......',
      '......kggggggggggggggggggk......',
      '.....kggggggggggggggggggggk.....',
      '....kggggggggggggggggggggggk....',
      '...kggggggggggggggggggggggggk...',
      '..kkkkkkkkkkkkkgkkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'stranger',
    name: 'STRANGER',
    tagline: "No one invited them. No one remembers them arriving.",
    rows: normalizeRows([
      '................................',
      '................................',
      '........kkkkkkkkkkkkkkkk........',
      '........k.dddddddddddd.k........',
      '........kddddddddddddddk........',
      '........kddddddddddddddk........',
      '........kddddddddddddddk........',
      '........kddddddddddddddk........',
      '........kkkkkkkkkkkkkkkk........',
      '........ddpppppppppsssdd........',
      '........ddpppppppppsssdd........',
      '........dkkkkkkkkkkkkkkd........',
      '........ddpppppppppsssdd........',
      '........ddpppppppppsssdd........',
      '........ddpppppppppsssdd........',
      '........ddppppggggpsssdd........',
      '........d.kppppppppssk.d........',
      '...........kkppppppkk...........',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '.............kppppk.............',
      '...........kggggggggk...........',
      '..........kddddgdddddk..........',
      '.........kdddddgddddddk.........',
      '........kddddddgdddddddk........',
      '.......kdddddddgddddddddk.......',
      '......kddddddddgdddddddddk......',
      '.....kdddddddddgddddddddddk.....',
      '....kddddddddddgdddddddddddk....',
      '...kdddddddddddgddddddddddddk...',
      '..kkkkkkkkkkkkkgkkkkkkkkkkkkkk..',
    ]),
  },
  {
    id: 'cat',
    name: 'WHISKERS',
    tagline: "The only witness who wasn\u2019t paid to talk.",
    rows: normalizeRows([
      '................................',
      '................................',
      '..........dd........dd..........',
      '.........dkkd......dkkd.........',
      '.........ddddd....ddddd.........',
      '.........dddddddddddddd.........',
      '........dddddddddddddddd........',
      '.......dddddddddddddddddd.......',
      '.......dddddddddddddddddd.......',
      '.......dddwkddddddddkwddd.......',
      '.......dddwkddddddddkwddd.......',
      '.......dddddddddddddddddd.......',
      '..sssssdddddddppppdddddddsssss..',
      '.......ddddddppkkppdddddd.......',
      '..sssssdddddddppppdddddddsssss..',
      '........dddddddkkddddddd........',
      '.........dddddddddddddd.........',
      '................................',
      '..............dddd..............',
      '...............dd...............',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
    ]),
  },
];

const avatarById = (id) =>
  AVATARS.find((a) => a.id === id) || AVATARS[0];

/* ---------------- the city scene ---------------- */
const sceneCv = $('#scene');
const sceneCtx = sceneCv.getContext('2d');
const flashEl = $('#flash');
const PX = 4; // css pixels per game pixel

let SW = 0, SH = 0; // scene size in game pixels
let farBuildings = [], nearBuildings = [];
let drops = [], fogs = [], splashes = [];
let lampX = 0, figX = 0, groundY = 0;
let figDir = 1; // the umbrella figure paces the street, lamp to lamp
let carX = -60, carSpeed = 0, carNext = rand(6, 14); // next passing car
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
    v: rand(70, 130),
    len: randInt(3, 6),
    a: rand(0.13, 0.3),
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
  figX = lampX - 16;
  groundY = SH - Math.max(14, Math.floor(SH * 0.09));

  const count = Math.floor((SW * SH) / 850);
  drops = Array.from({ length: count }, () => makeDrop(true));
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

function drawLamp(ctx, t) {
  const cx = lampX + 1;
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
  ctx.fillRect(lampX, topY, 2, groundY - topY);
  ctx.fillStyle = '#1a1a20';
  ctx.fillRect(lampX - 3, topY - 2, 8, 3);
  // bulb
  ctx.fillStyle = `rgba(235,235,244,${0.8 * flick})`;
  ctx.fillRect(lampX - 1, topY + 1, 4, 2);

  // pool of light on the wet ground
  ctx.fillStyle = `rgba(205,205,216,${0.1 * flick})`;
  ctx.fillRect(cx - 14, groundY, 28, 2);
  ctx.fillStyle = `rgba(205,205,216,${0.05 * flick})`;
  ctx.fillRect(cx - 18, groundY + 2, 36, 1);
}

function drawMoon(ctx) {
  const cx = Math.floor(SW * 0.16), cy = Math.max(12, Math.floor(SH * 0.18)), r = 11;
  // halo, then a blocky disc with a crater or two — cheap and very noir
  ctx.fillStyle = 'rgba(205,205,216,0.05)';
  ctx.fillRect(cx - r - 5, cy - r - 5, (r + 5) * 2, (r + 5) * 2);
  ctx.fillStyle = 'rgba(205,205,216,0.09)';
  ctx.fillRect(cx - r - 2, cy - r - 2, (r + 2) * 2, (r + 2) * 2);
  ctx.fillStyle = '#c9c9d1';
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(cx - w, cy + dy, w * 2 + 1, 1);
  }
  ctx.fillStyle = '#a8a8b0';
  ctx.fillRect(cx - 4, cy - 3, 3, 2);
  ctx.fillRect(cx + 3, cy + 4, 2, 2);
  ctx.fillRect(cx + 1, cy - 6, 2, 1);
}

function drawFigure(ctx, t) {
  const fx = figX, gy = groundY;
  const ink = '#050507', rim = '#23232b';
  const stride = Math.sin(t * 6) > 0; // legs alternate with the pace
  const bob = stride ? 0 : 1;

  // umbrella
  ctx.fillStyle = ink;
  ctx.fillRect(fx - 5, gy - 17 - bob, 12, 2);
  ctx.fillRect(fx - 4, gy - 18 - bob, 10, 1);
  ctx.fillRect(fx - 3, gy - 19 - bob, 8, 1);
  ctx.fillStyle = rim; // rim light
  ctx.fillRect(fx + 6, gy - 17 - bob, 1, 2);
  // pole
  ctx.fillStyle = ink;
  ctx.fillRect(fx + 1, gy - 15 - bob, 1, 8);
  // head + coat + legs (one leg lifts per stride)
  ctx.fillRect(fx - 2, gy - 9 - bob, 3, 3);
  ctx.fillRect(fx - 2, gy - 6 - bob, 6, 4);
  ctx.fillStyle = rim;
  ctx.fillRect(fx + 3, gy - 6 - bob, 1, 4);
  ctx.fillStyle = ink;
  ctx.fillRect(fx - 1, gy - 2, 1, stride ? 2 : 1);
  ctx.fillRect(fx + 1, gy - 2, 1, stride ? 1 : 2);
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

function drawScene(now) {
  const dt = clamp((now - lastT) / 1000, 0, 0.1);
  lastT = now;
  const t = now / 1000;
  const ctx = sceneCtx;

  // sky bands
  const bands = ['#060608', '#08080a', '#0a0a0d', '#0d0d10', '#101014'];
  const bh = Math.ceil(SH / bands.length);
  bands.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(0, i * bh, SW, bh);
  });

  drawMoon(ctx);

  // horizon glow behind the city
  ctx.fillStyle = '#15151a';
  ctx.fillRect(0, groundY - 26, SW, 26);

  for (const b of farBuildings) drawBuilding(ctx, b, groundY, t);
  for (const b of nearBuildings) drawBuilding(ctx, b, groundY, t);

  // wet street
  ctx.fillStyle = '#07070a';
  ctx.fillRect(0, groundY, SW, SH - groundY);

  // the umbrella figure paces the street between the lamp and the dark
  figX += figDir * 2.4 * dt;
  if (figX < SW * 0.25) { figX = SW * 0.25; figDir = 1; }
  if (figX > SW * 0.85) { figX = SW * 0.85; figDir = -1; }
  drawLamp(ctx, t);
  drawFigure(ctx, t);

  // occasional car, headlights sweeping the wet street
  if (carSpeed > 0) {
    carX += carSpeed * dt;
    if (carX > SW + 30) { carSpeed = 0; carX = -60; carNext = rand(18, 40); }
  } else if ((carNext -= dt) <= 0) {
    carX = -30; carSpeed = rand(30, 55);
  }
  drawCar(ctx);

  // rain, with little rings where drops land
  ctx.fillStyle = '#c8c8d2';
  for (const d of drops) {
    d.y += d.v * dt;
    d.x += d.v * dt * 0.16;
    if (d.y > groundY + 4 || d.x > SW + 8) {
      if (d.y > groundY + 4 && splashes.length < 40 && Math.random() < 0.3) {
        splashes.push({ x: d.x, r: 1, a: 0.3 });
      }
      Object.assign(d, makeDrop(false));
    }
    ctx.globalAlpha = d.a;
    ctx.fillRect(Math.floor(d.x), Math.floor(d.y), 1, d.len);
  }
  ctx.globalAlpha = 1;
  if (splashes.length) {
    for (const s of splashes) {
      s.r += 16 * dt;
      s.a *= Math.exp(-dt * 4);
      ctx.globalAlpha = Math.max(0, s.a);
      ctx.fillStyle = '#c8c8d2';
      ctx.fillRect(Math.floor(s.x - s.r), groundY + 2, Math.max(1, Math.round(s.r * 2)), 1);
    }
    splashes = splashes.filter((s) => s.a > 0.03);
    ctx.globalAlpha = 1;
  }

  // drifting fog
  for (const f of fogs) {
    f.off += f.v * dt;
    const wdt = Math.floor(SW * 0.55);
    const x = (f.off % (SW + wdt)) - wdt;
    ctx.fillStyle = `rgba(150,150,162,${f.a})`;
    ctx.fillRect(Math.floor(x), f.y, wdt, f.h);
  }

  // lightning
  nextFlash -= dt;
  if (nextFlash <= 0) {
    triggerFlash();
    nextFlash = rand(9, 22);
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
    this.on = v;
    if (v) {
      if (!this.startRain()) this.on = false;
      else { startMusic(); Narration.setEnabled(true); }
    } else {
      this.stopRain();
      stopMusic();
      Narration.setEnabled(false);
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
   A real generated noir instrumental (music/noir.mp3), played through
   WebAudio. The engine crossfades the tail into the head so the loop is
   seamless — the track never empties out and never clicks. If the file
   cannot be loaded, it falls back to the code score so the house is never
   silent. The owner can A/B this against the procedural score.            */
const TRACK_SRC = 'music/noir.mp3?v=70';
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

/* ---------------- voice: the house speaks ----------------
   Three tiers, best first:
   1. LIVE PHONON — the local Ollama server's TTS model (Captain Silas
      Blackwater), fetched on demand. Only possible when the host page is
      served over http://localhost (https pages can't call http://localhost
      — mixed content — and the GitHub Pages origin isn't CORS-allowed).
   2. RECORDED PHONON — the same voice, pre-rendered to voice/*.wav and
      shipped with the site, so the house sounds good everywhere, including
      GitHub Pages, with no server at all.
   3. WEB SPEECH — the browser's own engine, last resort.
   Tied to the sound toggle and spoken only on the big screen. The verdict
   gets its own line a beat after the title lands. */
const VOICE_LINES = {
  intro: 'Ashford Manor. The rain has not stopped for three days. And Victor Ashford is not going to stop it either.',
  evidence: 'The exhibits are on the table. The dead do not lie. But their houses do.',
  discussion: 'Six voices in a locked house. Every word is a performance.',
  accusation: 'The naming. Choose carefully. The wrong face walks free.',
  verdict: 'The room holds its breath. The rain finally speaks.',
};
const MISTRIAL_LINE = 'Mistrial. The room could not agree. The murderer walks.';
const VOICE_FILES = {
  [VOICE_LINES.intro]: 'intro.wav',
  [VOICE_LINES.evidence]: 'evidence.wav',
  [VOICE_LINES.discussion]: 'discussion.wav',
  [VOICE_LINES.accusation]: 'accusation.wav',
  [VOICE_LINES.verdict]: 'verdict.wav',
  [MISTRIAL_LINE]: 'mistrial.wav',
};
const PHONON_VOICE = 'Captain Silas Blackwater';

const Narration = {
  enabled: false,
  voice: null,
  voicesLoaded: false,
  source: null, // currently playing pre-rendered / live Phonon buffer
  _gen: 0, // bumped on every speak/stop: stale async fetches must not play
  _liveCache: new Map(), // text -> AudioBuffer (live Phonon)
  _fileCache: new Map(), // filename -> AudioBuffer (pre-rendered)
  _phononRetryAt: 0, // after a failed live attempt, wait before trying again

  supported() {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  },

  isLocal() {
    return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  },

  loadVoices() {
    if (!this.supported()) return;
    try {
      const vs = window.speechSynthesis.getVoices();
      if (vs && vs.length) {
        this.voicesLoaded = true;
        const eng = vs.filter((v) => /^en/i.test(v.lang || ''));
        const pool = eng.length ? eng : vs;
        // Prefer the high-quality network voices first, then deep males.
        this.voice =
          pool.find((v) => /google us english|google uk english male/i.test(v.name)) ||
          pool.find((v) => /microsoft (guy|davis|christopher|ryan)/i.test(v.name)) ||
          pool.find((v) => /daniel|samantha|alex|fred/i.test(v.name)) ||
          pool[0] || null;
      }
    } catch {}
  },

  setEnabled(v) {
    this.enabled = !!v;
    if (this.enabled) {
      this.loadVoices();
      if (!this.voicesLoaded) {
        try { window.speechSynthesis.onvoiceschanged = () => this.loadVoices(); } catch {}
      }
    } else {
      this.stop();
    }
  },

  stop() {
    this._gen++;
    if (this.source) {
      try { this.source.stop(); } catch {}
      this.source = null;
    }
    if (this.supported()) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  },

  _playBuffer(buf, gen) {
    if (gen !== this._gen || !buf || !Sound.ctx) return false;
    try {
      Sound.resume();
      const src = Sound.ctx.createBufferSource();
      src.buffer = buf;
      const g = Sound.ctx.createGain();
      g.gain.value = 0.9;
      src.connect(g).connect(Sound.master);
      this.source = src;
      src.onended = () => { if (this.source === src) this.source = null; };
      src.start();
      return true;
    } catch { return false; }
  },

  // Ollama streams WAV with RIFF/data sizes set to 0xFFFFFFFF; patch them
  // to the real sizes or some decoders refuse the file.
  _decodeWav(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer.slice(0));
    const view = new DataView(bytes.buffer);
    if (bytes[0] === 0x52 && bytes[8] === 0x57) { // 'RIFF' + 'WAVE'
      view.setUint32(4, bytes.length - 8, true);
      if (bytes.length >= 44) view.setUint32(40, bytes.length - 44, true);
    }
    return Sound.ctx.decodeAudioData(bytes.buffer);
  },

  async _speakRecorded(text, gen) {
    const file = VOICE_FILES[text];
    if (!file || !Sound.ctx) return false;
    try {
      let buf = this._fileCache.get(file);
      if (!buf) {
        const r = await fetch('voice/' + file + '?v=70');
        if (!r.ok) throw new Error('http ' + r.status);
        buf = await this._decodeWav(await r.arrayBuffer());
        this._fileCache.set(file, buf);
      }
      return this._playBuffer(buf, gen);
    } catch { return false; }
  },

  async _speakPhonon(text, gen) {
    if (!Sound.ctx || Date.now() < this._phononRetryAt) return false;
    try {
      let buf = this._liveCache.get(text);
      if (!buf) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        const r = await fetch('http://localhost:11434/v1/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'phonon', input: text, voice: PHONON_VOICE, response_format: 'wav' }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!r.ok) throw new Error('http ' + r.status);
        buf = await this._decodeWav(await r.arrayBuffer());
        this._liveCache.set(text, buf);
      }
      return this._playBuffer(buf, gen);
    } catch {
      this._phononRetryAt = Date.now() + 30000; // don't hammer a dead Ollama
      return false;
    }
  },

  _speakSystem(text) {
    if (!this.supported()) return;
    try {
      this.loadVoices();
      window.speechSynthesis.cancel(); // never let lines pile up
      const u = new SpeechSynthesisUtterance(text);
      if (this.voice) u.voice = this.voice;
      u.rate = 0.92;
      u.pitch = 0.85; // deeper — the house is not amused
      u.volume = 0.9;
      window.speechSynthesis.speak(u);
    } catch {}
  },

  speak(text) {
    if (!this.enabled || !text) return;
    this.stop(); // never let lines pile up
    const gen = this._gen;
    const backend = Game.voiceBackend || 'auto';
    const wantLive = backend === 'phonon' || (backend === 'auto' && this.isLocal());
    const wantRecorded = backend !== 'system';
    const chain = async () => {
      if (wantLive && await this._speakPhonon(text, gen)) return;
      if (wantRecorded && await this._speakRecorded(text, gen)) return;
      this._speakSystem(text);
    };
    chain().catch(() => {});
  },
};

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
  myId: uid(),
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
  name: '',
  avatar: 'detective',
  musicMode: 'track', // 'code' = procedural score, 'track' = recorded instrumental
  voiceBackend: 'auto', // 'auto' (live Phonon locally, recorded elsewhere), 'phonon', 'recorded', 'system'
  hostLost: false,

  // --- case (chapter one) ---
  myRole: null, // private 'deal' for this client: { role, trait, alibi, secret }
  accuseTarget: null, // phone: suspect picked in the accusation grid
  rumorSel: null, // phone: rumor target being picked ('' = picker open)
  questionSel: null, // phone: third-degree target being picked ('' = picker open)
  boardSel: null, // phone: the board — exhibit being pinned ('' = clue picker open)
  viewRoom: null, // phone: manor room the detective is looking inside
  voted: false, // phone: this client has locked in its accusation
  rumorUsed: false, // this client (the murderer) has planted its rumor
  lastPhase: null, // phone: last seen phase (for resetting pick state)
  lastSpokenPhase: null, // the house's voice: last phase it spoke on (TV only)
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

/* ---------------- avatar pickers (menu + phone) ---------------- */
function buildAvatarRow(sel, scale) {
  const row = $(sel);
  if (!row) return;
  row.textContent = '';
  AVATARS.forEach((a) => {
    const div = document.createElement('div');
    div.className = 'avatar' + (a.id === Game.avatar ? ' selected' : '');
    div.dataset.id = a.id;
    div.appendChild(makeAvatarCanvas(a.rows, scale));
    const label = document.createElement('span');
    label.textContent = a.name;
    div.appendChild(label);
    div.addEventListener('click', () => {
      Sound.click(520);
      selectAvatar(a.id);
    });
    row.appendChild(div);
  });
}

function selectAvatar(id) {
  Game.avatar = id;
  for (const sel of ['#avatar-row', '#phone-avatar-row']) {
    const row = $(sel);
    if (!row) continue;
    $$('.avatar', row).forEach((el) =>
      el.classList.toggle('selected', el.dataset.id === id)
    );
  }
  savePrefs();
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
  // paper-white tile so phone cameras see it against the dark UI
  ctx.fillStyle = '#e6e6ea';
  ctx.fillRect(0, 0, cv.width, cv.height);
  if (typeof qrcode !== 'function') {
    $('#qr-label').textContent = 'QR UNAVAILABLE \u2014 USE THE CODE';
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
    $('#qr-label').textContent = 'SCAN TO JOIN';
    qrRenderedFor = url;
  } catch {
    $('#qr-label').textContent = 'QR FAILED \u2014 USE THE CODE';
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

  const grid = $('#players');
  grid.textContent = '';
  if (s.players.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'hint';
    empty.textContent = 'THE CHAIRS ARE EMPTY. SCAN THE QR, OR SEAT THE BOTS.';
    grid.appendChild(empty);
  }
  for (const p of s.players) {
    const card = document.createElement('div');
    card.className = 'player';
    card.appendChild(makeAvatarCanvas(avatarById(p.avatar).rows, 2));

    const nm = document.createElement('div');
    nm.className = 'pname';
    nm.textContent = p.name;
    card.appendChild(nm);

    if (p.isBot) {
      const tag = document.createElement('div');
      tag.className = 'ptag';
      tag.textContent = 'BOT';
      card.appendChild(tag);
    }
    if (p.id === s.host) {
      const tag = document.createElement('div');
      tag.className = 'ptag host';
      tag.textContent = 'HOST';
      card.appendChild(tag);
    }
    if (p.id === Net.myId) {
      const tag = document.createElement('div');
      tag.className = 'ptag';
      tag.textContent = 'YOU';
      card.appendChild(tag);
    }
    if (p.cases) {
      const tag = document.createElement('div');
      tag.className = 'ptag';
      tag.textContent = (p.solves || 0) + '/' + p.cases + ' SOLVES';
      card.appendChild(tag);
    }
    if (Game.isHost) {
      const rm = document.createElement('button');
      rm.className = 'foot-btn';
      rm.type = 'button';
      rm.textContent = 'REMOVE';
      rm.title = 'Remove ' + p.name + ' from the lobby';
      rm.addEventListener('click', () => removePlayer(p.id));
      card.appendChild(rm);
    }
    grid.appendChild(card);
  }

  const btnStart = $('#btn-start');
  const btnLeave = $('#btn-leave');
  const btnAddBot = $('#btn-add-bot');
  btnStart.classList.toggle('hidden', !Game.isHost);
  btnAddBot.classList.toggle('hidden', !Game.isHost || s.players.length >= SUSPECT_MAX);
  btnLeave.textContent = Game.isHost ? 'CLOSE CASE' : 'LEAVE CASE';

  let status;
  if (Game.hostLost) {
    status = 'HOST LOST \u2014 THEIR TAB MAY HAVE CLOSED.';
    btnStart.disabled = true;
  } else if (!Game.isHost) {
    status = 'SEATED. THE HOST RUNS THE CASE FROM THE BIG SCREEN.';
    btnStart.disabled = true;
  } else if (s.players.length === 0) {
    status = 'WAITING FOR DETECTIVES\u2026 SCAN THE QR OR SEAT THE BOTS.';
    btnStart.disabled = true;
  } else {
    const n = s.players.length;
    status = `${n} AT THE TABLE. BEGIN WHEN YOU ARE.`;
    btnStart.disabled = false;
  }
  $('#lobby-status').textContent = status;
}

/* ---------------- seat rendering (phone screen) ---------------- */
function renderSeat() {
  const s = Game.state;
  if (!s) return;
  $('#seat-code').textContent = Game.code || '----';

  const me = s.players.find((p) => p.id === Net.myId);
  const av = $('#seat-avatar');
  av.textContent = '';
  av.appendChild(makeAvatarCanvas(avatarById(me ? me.avatar : Game.avatar).rows, 4));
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
      s.phase === 'accusation' || s.phase === 'verdict') {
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
    if (s.phase !== 'lobby' && Game.localDeals && Game.localDeals[m.id]) {
      const p = s.players.find((q) => q.id === m.id);
      if (p && !p.isBot) {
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
      existing.name = cleanName(m.name) || existing.name;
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
      s.players.push({ id: m.id, name, avatar: m.avatar || 'detective', isBot: false });
    }
    broadcastState();
  } else if (m.t === 'leave') {
    s.players = s.players.filter((p) => p.id !== m.id);
    broadcastState();
  } else if (m.t === 'chat') {
    if (s.phase === 'evidence' || s.phase === 'discussion') {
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
  const lvl = { intro: 0.9, evidence: 1, discussion: 1.1, accusation: 1.2, verdict: 1.35, lobby: 0.8 }[phase];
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
  verdict: 'THE VERDICT',
};

/* the voice of the house — a line of narration under each phase */
const PHASE_NARRATION = {
  intro: 'The rain keeps falling. So do the alibis.',
  evidence: 'The exhibits are on the table. The dead don\u2019t lie \u2014 but their houses do.',
  discussion: 'Six voices in a locked house. Every word is a performance.',
  accusation: 'The naming. Choose carefully \u2014 the wrong face walks free.',
  verdict: 'The room holds its breath. The rain finally speaks.',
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
const INTRO_OPENING =
  'ASHFORD MANOR. 2:47 AM. The rain has not stopped for three days — ' +
  'and Victor Ashford is not going to stop it either.';
const INTRO_CLOSING =
  'SIX HOUSEGUESTS. ONE OF THEM ENDED VICTOR ASHFORD\u2019S LIFE IN THE STUDY. ' +
  'THE RAIN SAW EVERYTHING.';

function introTotal() {
  const s = Game.state;
  return 1 + (s && s.players ? s.players.length : 0) + 1; // opening + cast + closing
}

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
  }, 1800);
}

function stopIntro() {
  clearInterval(Game.introTimer);
  Game.introTimer = null;
}

/* re-render whichever screen is live (called as the intro advances) */
function renderIntro() {
  if (!Game.state || Game.state.phase !== 'intro') return;
  if (Game.mode === 'phone') renderPhoneGame();
  else renderGame();
}

/* the current introduction beat, for TV + phone */
function renderIntroFrame(el) {
  const s = Game.state;
  const step = Game.introStep;
  // rebuild only when the beat changes — heartbeat re-renders
  // must not restart the card animation
  const key = (s.case && s.case.id ? s.case.id : 'x') + ':' + step;
  if (el.dataset.introKey === key) return;
  el.dataset.introKey = key;
  el.textContent = '';
  const wrap = document.createElement('div');
  wrap.className = 'intro-frame';

  if (step === 0) {
    const t = document.createElement('div');
    t.className = 'intro-title';
    t.textContent = 'CHAPTER ONE \u2014 THE RAIN WITNESSES';
    const n = document.createElement('div');
    n.className = 'intro-text';
    n.textContent = INTRO_OPENING;
    wrap.appendChild(t);
    wrap.appendChild(n);
  } else if (step <= s.players.length) {
    const p = s.players[step - 1];
    const card = document.createElement('div');
    card.className = 'intro-card';
    card.appendChild(makeAvatarCanvas(avatarById(p.avatar).rows, 3));
    const who = document.createElement('div');
    who.className = 'intro-who';
    const nm = document.createElement('div');
    nm.className = 'intro-name';
    nm.textContent = p.name;
    const tag = document.createElement('div');
    tag.className = 'intro-tagline';
    tag.textContent = avatarById(p.avatar).tagline || '';
    who.appendChild(nm);
    who.appendChild(tag);
    card.appendChild(who);
    wrap.appendChild(card);
  } else {
    const n = document.createElement('div');
    n.className = 'intro-text';
    n.textContent = INTRO_CLOSING;
    wrap.appendChild(n);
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
  { id: 'corridor', name: 'THE CORRIDOR', line: 'A runner, two doors, and the rain at both ends.' },
  { id: 'card-room', name: 'THE CARD ROOM', line: 'Six chairs, one table, and a great deal of debt.' },
  { id: 'billiard-room', name: 'THE BILLIARD ROOM', line: 'Chalk, cloth, and a cue that never lies.' },
  { id: 'conservatory', name: 'THE CONSERVATORY', line: 'Glass all around. The rain is the only witness.' },
  { id: 'sunroom', name: 'THE SUNROOM', line: 'A round window and a curtain drawn from inside.' },
];
const roomIdFromName = (name) =>
  String(name || '').toLowerCase().replace(/^the\s+/, '').replace(/\s+/g, '-');
const houseRoom = (id) => HOUSE_ROOMS.find((r) => r.id === id) || null;

const PROP_MARKS = {
  window: [24, 9], safe: [38, 22], print: [24, 30], mud: [24, 30], pipe: [14, 26],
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
    face.appendChild(makeAvatarCanvas(avatarById(p.avatar).rows, 2));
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
      av.appendChild(makeAvatarCanvas(avatarById(sp.avatar).rows, 3));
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
      av.appendChild(makeAvatarCanvas(avatarById(sp.avatar).rows, 1));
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

    card.appendChild(makeAvatarCanvas(avatarById(p.avatar).rows, 2));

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
  if (murderer) av.appendChild(makeAvatarCanvas(avatarById(murderer.avatar).rows, 2));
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
    av.appendChild(makeAvatarCanvas(avatarById(p.avatar).rows, 1));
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

/* ---------------- game rendering (TV screen) ---------------- */
function renderGame() {
  const s = Game.state;
  if (!s || !s.case) return;
  const c = s.case;

  $('#game-phase').textContent = PHASE_LABEL[s.phase] || '';
  $('#story-narration').textContent = PHASE_NARRATION[s.phase] || '';

  // v0.6.0 — the house speaks: one line per phase, on the big screen only,
  // and the verdict gets its own line a beat after the title lands
  if (Game.mode === 'tv' && Sound.on && s.phase !== Game.lastSpokenPhase) {
    Game.lastSpokenPhase = s.phase;
    Narration.speak(VOICE_LINES[s.phase] || '');
    if (s.phase === 'verdict' && c.result) {
      const murderer = s.players.find((p) => p.id === c.murdererId);
      const name = murderer ? murderer.name : 'unknown';
      const outcome = c.result.mistrial
        ? MISTRIAL_LINE
        : c.result.caught
          ? 'The murderer was ' + name + '. Case closed.'
          : 'The murderer was ' + name + '. And walks free.';
      setTimeout(() => Narration.speak(outcome), 1400);
    }
  }

  const evBox = $('#evidence-box');
  const chatBox = $('#chat-box');
  const susBox = $('#suspect-box');
  const verBox = $('#verdict-box');
  const introBox = $('#intro-box');
  const boardBox = $('#board-box');
  evBox.classList.toggle('hidden', s.phase !== 'evidence');
  chatBox.classList.toggle('hidden', s.phase !== 'discussion');
  susBox.classList.toggle('hidden', s.phase !== 'accusation');
  verBox.classList.toggle('hidden', s.phase !== 'verdict');
  introBox.classList.toggle('hidden', s.phase !== 'intro');
  boardBox.classList.toggle('hidden', s.phase !== 'discussion');
  const houseBox = $('#house-box');
  if (houseBox) houseBox.classList.toggle('hidden', s.phase !== 'evidence' && s.phase !== 'discussion');

  if (s.phase === 'intro') renderIntroFrame(introBox);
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
  btnClose.classList.toggle('hidden', !hostUI || s.phase !== 'verdict');
  btnClue.disabled = c.cluesRevealed >= c.clues.length;
  btnClue.textContent = c.cluesRevealed >= c.clues.length
    ? 'ALL EXHIBITS PULLED' : 'REVEAL NEXT CLUE';
  btnFloor.disabled = c.cluesRevealed < c.clues.length;
  const allVoted = s.players.every((p) => (Game.localAccusations || {})[p.id]);
  btnVotes.disabled = !allVoted;
}

/* ---------------- game rendering (phone screen) ---------------- */
function renderPhoneGame() {
  const s = Game.state;
  if (!s || !s.case) return;
  const c = s.case;

  $('#pg-phase').textContent = PHASE_LABEL[s.phase] || '';
  $('#pg-narration').textContent = PHASE_NARRATION[s.phase] || '';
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
    Game.introStep, s.players.length, Game.viewRoom || '-',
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
    if (mistrial) {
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
    body.appendChild(box);
    $('#pg-status').textContent = 'CASE CLOSED. THE HOST WILL SEND YOU BACK.';
  }
}

/* your secret role, face-down until the deal arrives */
function renderRoleCard(el) {
  const role = Game.myRole;
  // Rebuild only when the deal itself changes — the heartbeat calls this
  // constantly, and rebuilding would restart the entrance animation.
  const key = role ? [role.role, role.objective, role.trait, role.alibi, role.secret].join('|') : '-';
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
  const used = s.players.map((p) => p.avatar);
  const free = BOT_PERSONAS.filter((p) => !used.includes(p.avatar));
  const persona = free.length ? pick(free) : pick(BOT_PERSONAS);
  let name = persona.name;
  const taken = new Set(s.players.map((p) => p.name.toLowerCase()));
  if (taken.has(name.toLowerCase())) {
    let i = 2;
    while (taken.has((name + ' ' + i).toLowerCase())) i++;
    name += ' ' + i;
  }
  s.players.push({ id: uid(), name, avatar: persona.avatar, isBot: true,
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
  Game.isHost = true;
  Game.code = code;
  Game.hostLost = false;
  // The host is the screen, not a player. To play, scan the QR on a phone.
  Game.state = {
    phase: 'lobby',
    host: Net.myId,
    players: [],
  };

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

  Net.subscribe(ROOM_PREFIX + code, onGuestMessage);
  // private channel for the secret role deal — never published to the room
  Net.subscribe(ROOM_PREFIX + code + '-deal-' + Net.myId, onGuestMessage);
  // publish() never rejects: it queues while the socket is still coming up
  await Net.publish({ t: 'join', id: Net.myId, name: getName(), avatar: Game.avatar });

  clearTimeout(Game.joinTimeout);
  Game.joinTimeout = setTimeout(() => {
    if (Game.state) return;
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
    Game.hostLost = false;
    setConn('live', 'LIVE');
    const inGame = ['intro', 'evidence', 'discussion', 'accusation', 'verdict'].includes(m.phase);
    if (Game.lastPhase !== m.phase) {
      Game.lastPhase = m.phase;
      Game.accuseTarget = null;
      Game.rumorSel = null;
      Game.questionSel = null;
      Game.boardSel = null;
      Game.viewRoom = null;
      Game.voted = false;
      Game.remoteVotedIds = [];
      if (!inGame) Game.myRole = null; // back in the lobby: roles are dealt again next case
      if (m.phase === 'intro') startIntro();
      else stopIntro();
      setRainForPhase(m.phase);
      if (m.phase === 'accusation' || m.phase === 'verdict') triggerFlash();
    }
    // Deal lost on the way (QoS 0)? Ask the host again, throttled.
    if (inGame && !Game.myRole && Date.now() - Game.lastRedealAt > 5000) {
      Game.lastRedealAt = Date.now();
      Net.publish({ t: 'redeal', id: Net.myId });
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
    Game.myRole = { role: m.role, objective: m.objective || 'solve', trait: m.trait, alibi: m.alibi, secret: m.secret };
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
  } else if (m.t === 'deny' && m.to === Net.myId) {
    setBusy(false);
    clearTimeout(Game.joinTimeout);
    leaveRoom();
    showJoinError(m.reason || 'THE HOST TURNED YOU AWAY.');
    setConn('off', 'OFFLINE');
  } else if (m.t === 'closed') {
    setBusy(false);
    clearTimeout(Game.joinTimeout);
    leaveRoom();
    showJoinError('THE HOST CLOSED THE CASE.');
    setConn('off', 'OFFLINE');
  }
}

/* ---------------- start / leave ---------------- */
function startGame() {
  if (!Game.isHost || !Game.state) return;
  if (Game.state.phase !== 'lobby' || Game.state.players.length === 0) return;
  Sound.click(880);

  // six houseguests: keep the humans who joined, fill the rest with bots
  const suspects = buildSuspects(Game.state.players);
  const murdererId = pick(suspects).id;

  // v0.6.0 — everyone is a suspect: deal each seat a private objective
  dealObjectives(suspects, murdererId);

  // host-only secrets (never travel in the public state until the verdict)
  Game.localMurdererId = murdererId;
  Game.localSusp = seedSuspicion(suspects); // every seat is dealt a private hunch
  Game.localAccusations = {};
  Game.localObjectives = {}; // host-only: the private objective deck
  for (const suspect of suspects) Game.localObjectives[suspect.id] = suspect.objective;
  Game.rumorPlanted = false;
  Game.localAlibi = {}; // host-only: each suspect's stated alibi, for answers
  for (const suspect of suspects) Game.localAlibi[suspect.id] = suspect.alibi || '';

  Game.state.players = suspects.map((s) => ({
    id: s.id, name: s.name, avatar: s.avatar, isBot: s.isBot,
    cases: s.cases, solves: s.solves, // cross-case records survive the deal
  }));
  Game.state.phase = 'intro';
  Game.localClues = generateClues(suspects, murdererId);
  Game.localDeals = {};
  for (const suspect of suspects) {
    if (suspect.isBot) continue;
    Game.localDeals[suspect.id] = {
      role: suspect.id === murdererId ? 'murderer' : 'innocent',
      objective: suspect.objective || 'solve',
      trait: suspect.trait || 'a houseguest',
      alibi: suspect.alibi || '',
      secret: suspect.secret || '',
    };
  }
  Game.state.case = {
    id: uid(), // case-unique token: the rebuild guards hang off this
    clues: Game.localClues,
    cluesRevealed: 0,
    chat: [],
    rumorPlanted: false,
    asked: {}, // the third degree: who has spent their question, and on whom
    pins: [], // the board: { id, by, clue, to } — theories staked in the open
    pendingAnswer: null, // a human suspect is facing the floor's question
    revealed: false,
    murdererId: null, // set only at the verdict
    votes: null,
    result: null,
  };

  dealRoles(suspects, murdererId);
  broadcastState();
  showScreen('game');
  startIntro();
  Sound.thunder();
}

/* the host ends the introduction and opens the evidence */
function beginInvestigation() {
  const s = Game.state;
  if (!Game.isHost || !s || s.phase !== 'intro') return;
  Sound.sfx('floor');
  setRainForPhase('evidence');
  stopIntro();
  s.phase = 'evidence';
  broadcastState();
  renderGame();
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
  Game.voted = false;
  Game.rumorUsed = false;
  Game.lastPhase = null;
  Game.lastSpokenPhase = null;
  Game.localMurdererId = null;
  Game.localSusp = null;
  Game.localAccusations = null;
  Game.localObjectives = null;
  Game.localClues = null;
  Game.localDeals = null;
  Game.remoteVotedIds = null;
  Game.lastRedealAt = 0;
  Game.rumorPlanted = false;
  clearTimeout(Game.botTimer);
  Game.botTimer = null;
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
   CHAPTER ONE — THE RAIN WITNESSES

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
  { name: 'SILAS GREAVES', avatar: 'sergeant', trait: 'the estate lawyer',
    alibi: 'I was in the study all evening, going through Victor\u2019s papers. Business, nothing more.',
    secret: 'I\u2019ve forged Victor\u2019s signature on more than one deed.' },
  { name: 'EVELYN CROSS', avatar: 'widow', trait: 'the young widow',
    alibi: 'I was in my room reading. I barely knew the man, whatever they\u2019re saying.',
    secret: 'I\u2019ve been meeting someone else every night this week.' },
  { name: 'THEO BRANDT', avatar: 'reporter', trait: 'the journalist',
    alibi: 'Chasing a story, as ever. I came and went when I pleased.',
    secret: 'I was squeezing Victor for small change too. It\u2019s only a habit.' },
  { name: 'AGATHA REYES', avatar: 'detective', trait: 'the spirit medium',
    alibi: 'I was alone with the spirits, as I am every night of my life.',
    secret: 'I\u2019ve been taking Victor\u2019s money for years, and his silence.' },
  { name: 'STANISLAV KROK', avatar: 'kid', trait: 'the nephew with debts',
    alibi: 'I was away from the house. Cool air, clear head, that\u2019s all.',
    secret: 'I owed Victor more than he knew — and far more than I had.' },
  { name: 'MIRANDA VALE', avatar: 'cat', trait: 'the actress in hiding',
    alibi: 'I never left my room. The rain was entertainment enough.',
    secret: 'I\u2019ve lived on Victor\u2019s generosity — and his discretion — for a year.' },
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
    localStorage.setItem('gh-sound', Sound.on ? '1' : '0');
    localStorage.setItem('gh-music', Game.musicMode);
    localStorage.setItem('gh-voice', Game.voiceBackend);
  } catch {}
}

const VOICE_BACKENDS = ['auto', 'phonon', 'recorded', 'system'];
function updateVoiceButtons() {
  const label = 'VOICE: ' + (Game.voiceBackend || 'auto').toUpperCase();
  for (const sel of ['#btn-voice', '#btn-voice-game']) {
    const el = $(sel);
    if (el) el.textContent = label;
  }
}
function cycleVoice() {
  const i = VOICE_BACKENDS.indexOf(Game.voiceBackend);
  Game.voiceBackend = VOICE_BACKENDS[(i + 1) % VOICE_BACKENDS.length];
  updateVoiceButtons();
  savePrefs();
  if (Sound.on) Narration.speak(VOICE_LINES.intro); // hear the new voice at once
}

function syncSoundButtons(text) {
  const label = text || 'SOUND: ' + (Sound.on ? 'ON' : 'OFF');
  for (const sel of ['#btn-sound', '#btn-sound-game', '#btn-sound-phone']) {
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
    Game.avatar = localStorage.getItem('gh-avatar') || 'detective';
    Game.musicMode = localStorage.getItem('gh-music') === 'code' ? 'code' : 'track';
    const vb = localStorage.getItem('gh-voice');
    Game.voiceBackend = VOICE_BACKENDS.includes(vb) ? vb : 'auto';
    const sound = localStorage.getItem('gh-sound') === '1';
    if (sound) {
      // AudioContext needs a user gesture; just hint at the toggles.
      syncSoundButtons('SOUND: TAP TO ENABLE');
    } else {
      syncSoundButtons();
    }
    if (!AVATARS.some((a) => a.id === Game.avatar)) Game.avatar = 'detective';
    updateMusicButtons();
    updateVoiceButtons();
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
  buildAvatarRow('#avatar-row', 3);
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

  $('#btn-start').addEventListener('click', startGame);
  $('#btn-leave').addEventListener('click', () => { Sound.click(360); leaveRoom(); });
  $('#btn-back').addEventListener('click', returnToLobby);
  $('#casefile').addEventListener('click', (e) => {
    if (e.target.id !== 'btn-back' && typingTimer) finishBriefing();
  });

  // --- chapter one: the case screen (host-driven) ---
  $('#btn-add-bot').addEventListener('click', addBot);
  $('#btn-begin-case').addEventListener('click', beginInvestigation);
  $('#btn-skip-intro').addEventListener('click', skipIntro);
  $('#btn-clue').addEventListener('click', revealNextClue);
  $('#btn-floor').addEventListener('click', openFloor);
  $('#btn-accuse-phase').addEventListener('click', callAccusations);
  $('#btn-extend').addEventListener('click', extendFloor);
  $('#btn-votes').addEventListener('click', takeVotes);
  $('#btn-new-case').addEventListener('click', returnToLobby);
  $('#btn-close-case').addEventListener('click', () => { Sound.click(360); leaveRoom(); });

  $('#btn-copy-code').addEventListener('click', (e) =>
    copyText(Game.code || '', e.currentTarget, 'COPIED'));
  $('#btn-copy-link').addEventListener('click', (e) =>
    copyText(joinLink(), e.currentTarget, 'COPIED'));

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
  $('#btn-voice').addEventListener('click', () => { Sound.click(520); cycleVoice(); });
  $('#btn-voice-game').addEventListener('click', () => { Sound.click(520); cycleVoice(); });

  // rotating noir one-liners
  setInterval(cycleTip, 7000);
}

/* ---------------- wiring: phone screen ---------------- */
function initPhone() {
  showScreen('phone');
  showPhoneView('join');
  buildAvatarRow('#phone-avatar-row', 4);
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
  $('#inp-phone-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoom(e.target.value);
  });
  $('#inp-phone-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoom($('#inp-phone-code').value);
  });
  $('#btn-phone-join').addEventListener('click', () => {
    Sound.click(760);
    joinRoom($('#inp-phone-code').value);
  });
  $('#btn-phone-leave').addEventListener('click', () => {
    Sound.click(360);
    leaveRoom();
  });

  $('#btn-sound-phone').addEventListener('click', toggleSound);

  // --- chapter one: the case screen (phone) ---
  $('#btn-pg-leave').addEventListener('click', () => {
    Sound.click(360);
    leaveRoom();
  });

  // the phone game body is rebuilt every render, so use delegation
  const pgBody = $('#pg-body');
  pgBody.addEventListener('click', (e) => {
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
    if (act === 'rumor-open') { Game.rumorSel = ''; Sound.click(400); renderPhoneGame(); }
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
    if (e.key === ' ' || e.key === 'Enter') {
      if (inLobby && Game.isHost && !$('#btn-start').disabled &&
          !$('#btn-start').classList.contains('hidden')) {
        e.preventDefault();
        startGame();
      }
    } else if (e.key === 'Escape') {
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
    } else if (Sound.on) {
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
