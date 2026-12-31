'use strict';

/* ============================================================
   GRAYHAVEN — a pixel noir murder mystery
   big-screen build v0.2

   - Two screens: a TV (host) screen with room code + QR,
     and a phone screen where detectives scan and join
   - Animated monochrome city scene (canvas, low-res + upscale)
   - Six pixel detective portraits
   - Procedural 8-bit noir music + rain (all WebAudio, no files)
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

// Normalise rows to exactly 16 chars so a stray typo can't break the art.
function normalizeRows(rows) {
  return rows.map((r) => (r + '................').slice(0, 16));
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
  cv.width = 16 * scale;
  cv.height = 16 * scale;
  drawSprite(cv.getContext('2d'), rows, 0, 0, scale);
  return cv;
}

const AVATARS = [
  {
    id: 'detective',
    name: 'MARLOWE',
    rows: normalizeRows([
      '................',
      '.....kkkkkk.....',
      '....kddddddk....',
      '....kddddddk....',
      '.kkkkkkkkkkkkkk.',
      '....kppppppk....',
      '....kpkppkpk....',
      '....kppppppk....',
      '....kpgmmgpk....',
      '..kkddddddddkk..',
      '.kdddkppppkdddk.',
      '.kddkppppppkddk.',
      '.kdkppppppppkdk.',
      '.kdkppppppppkdk.',
      '.kdkppppppppkdk.',
      '.kkkkkkkkkkkkkk.',
    ]),
  },
  {
    id: 'reporter',
    name: 'VIVIAN',
    rows: normalizeRows([
      '................',
      '....kkkkkkkk....',
      '...kddddddddk...',
      '...kdppppppdk...',
      '...kdkppppkdk...',
      '...kdppppppdk...',
      '...kdpgmmgpdk...',
      '...kdppppppdk...',
      '....kppppppk....',
      '..kksssssssskk..',
      '.kddksssssskddk.',
      '.kddkppppppkddk.',
      '.kdkppppppppkdk.',
      '.kdkppppppppkdk.',
      '.kdkppppppppkdk.',
      '.kkkkkkkkkkkkkk.',
    ]),
  },
  {
    id: 'sergeant',
    name: 'HOLLOWAY',
    rows: normalizeRows([
      '................',
      '....kkkkkkkk....',
      '...kkkkkkkkkk...',
      '...kkkkwwkkkk...',
      '..kkkkkkkkkkkk..',
      '...kppppppppk...',
      '...kpkppppkpk...',
      '...kppppppppk...',
      '...kpddddddpk...',
      '....kppppppk....',
      '..kkddddddddkk..',
      '.kdddkppppkdddk.',
      '.kddkkppppkkddk.',
      '.kdkkppppppkkdk.',
      '.kdkppppppppkdk.',
      '.kkkkkkkkkkkkkk.',
    ]),
  },
  {
    id: 'widow',
    name: 'CORDELIA',
    rows: normalizeRows([
      '......kkkk......',
      '....kkkkkkkk....',
      '...kddddddddk...',
      '...kdppppppdk...',
      '...kdkppppkdk...',
      '...kdppppppdk...',
      '...kdpgmmgpdk...',
      '....kppppppk....',
      '.....kppppk.....',
      '..wkwkwkwkwkwk..',
      '..kkddddddddkk..',
      '.kdddkppppkdddk.',
      '.kddkppppppkddk.',
      '.kdkppppppppkdk.',
      '.kdkppppppppkdk.',
      '.kkkkkkkkkkkkkk.',
    ]),
  },
  {
    id: 'kid',
    name: 'SPOTTS',
    rows: normalizeRows([
      '................',
      '.....kkkkkk.....',
      '....kkkkkkkk....',
      '...kkkkkkkkkk...',
      '...kppppppppk...',
      '...kpkppppkpk...',
      '...kppppppppk...',
      '...kppgmmgppk...',
      '....kppppppk....',
      '..kksssssssskk..',
      '.kmmkppppppkmmk.',
      '.ksmkppppppkmsk.',
      '.kdkppppppppkdk.',
      '.kdkppppppppkdk.',
      '.kdkppppppppkdk.',
      '.kkkkkkkkkkkkkk.',
    ]),
  },
  {
    id: 'cat',
    name: 'WHISKERS',
    rows: normalizeRows([
      '................',
      '....dddddddd....',
      '....dddddddd....',
      '....dkkkkkkd....',
      '.kkkkkkkkkkkkkk.',
      '..kwkkkkkkkkwk..',
      '..kkkkkkkkkkkk..',
      '...kkkkkkkkkk...',
      '...kkkkkkkkkk...',
      '..kkkkkkkkkkkk..',
      '..kkkkkkkkkkkk..',
      '.kkkkkkkkkkkkkk.',
      '.kkkkkkkkkkkkkk.',
      '.kkkkkkkkkkkkkk.',
      '.kkkkkkkkkkkkkk.',
      '.kkkkkkkkkkkkkk.',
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
let drops = [], fogs = [];
let lampX = 0, figX = 0, groundY = 0;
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

function drawFigure(ctx) {
  const fx = figX, gy = groundY;
  const ink = '#050507', rim = '#23232b';

  // umbrella
  ctx.fillStyle = ink;
  ctx.fillRect(fx - 5, gy - 17, 12, 2);
  ctx.fillRect(fx - 4, gy - 18, 10, 1);
  ctx.fillRect(fx - 3, gy - 19, 8, 1);
  ctx.fillStyle = rim; // rim light
  ctx.fillRect(fx + 6, gy - 17, 1, 2);
  // pole
  ctx.fillStyle = ink;
  ctx.fillRect(fx + 1, gy - 15, 1, 8);
  // head + coat + legs
  ctx.fillRect(fx - 2, gy - 9, 3, 3);
  ctx.fillRect(fx - 2, gy - 6, 6, 4);
  ctx.fillStyle = rim;
  ctx.fillRect(fx + 3, gy - 6, 1, 4);
  ctx.fillStyle = ink;
  ctx.fillRect(fx - 1, gy - 2, 1, 2);
  ctx.fillRect(fx + 1, gy - 2, 1, 2);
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

  // horizon glow behind the city
  ctx.fillStyle = '#15151a';
  ctx.fillRect(0, groundY - 26, SW, 26);

  for (const b of farBuildings) drawBuilding(ctx, b, groundY, t);
  for (const b of nearBuildings) drawBuilding(ctx, b, groundY, t);

  // wet street
  ctx.fillStyle = '#07070a';
  ctx.fillRect(0, groundY, SW, SH - groundY);

  drawLamp(ctx, t);
  drawFigure(ctx);

  // rain
  ctx.fillStyle = '#c8c8d2';
  for (const d of drops) {
    d.y += d.v * dt;
    d.x += d.v * dt * 0.16;
    if (d.y > groundY + 4 || d.x > SW + 8) Object.assign(d, makeDrop(false));
    ctx.globalAlpha = d.a;
    ctx.fillRect(Math.floor(d.x), Math.floor(d.y), 1, d.len);
  }
  ctx.globalAlpha = 1;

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

  click(freq = 660) {
    if (!this.on || !this.ensure()) return;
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

  setOn(v) {
    this.on = v;
    if (v) {
      if (!this.startRain()) this.on = false;
      else Music.start();
    } else {
      this.stopRain();
      Music.stop();
    }
    return this.on;
  },
};

/* ---------------- music: a procedural 8-bit noir loop ----------------
   No audio files — every note is scheduled with WebAudio.
   A minor, 66 BPM, one 32-step (4-bar) loop: Am | F | C | E7.
   Channels: triangle bass, quiet square arpeggio, square melody with a
   muffled dotted-eighth echo (the "rain on the window"), and soft noise
   ticks for a brushed-drum feel. The G# in the E7 bar leans toward the
   tonic so the loop resolves when it starts over.                        */
const Music = {
  playing: false,
  timer: null,
  nextTime: 0,
  step: 0,
  bpm: 66,
  bus: null,
  echoIn: null,
  echoNodes: [],
  melMap: null,

  // bass: [root, fifth]; arp: chord tones, one octave-ish up
  chords: [
    { bass: 110.00, fifth: 82.41, arp: [220.00, 261.63, 329.63, 440.00] }, // Am
    { bass: 87.31, fifth: 130.81, arp: [174.61, 220.00, 261.63, 349.23] }, // F
    { bass: 130.81, fifth: 98.00, arp: [196.00, 261.63, 329.63, 392.00] }, // C
    { bass: 82.41, fifth: 123.47, arp: [164.81, 207.65, 246.94, 293.66] }, // E7
  ],
  arpPat: [0, 1, 2, 3, 2, 1, 0, 1],
  // [step, freq, durInSteps] — 32 steps per loop (8 eighth-notes per bar)
  melody: [
    [0, 220.00, 6],  // A3
    [6, 329.63, 2],  // E4
    [8, 261.63, 4],  // C4
    [14, 220.00, 2], // A3
    [16, 329.63, 6], // E4
    [22, 392.00, 2], // G4
    [24, 246.94, 4], // B3
    [30, 207.65, 2], // G#3 — leans home
  ],

  stepDur() {
    return 60 / this.bpm / 2; // eighth-note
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

  playStep(step, t) {
    const sd = this.stepDur();
    const bar = Math.floor(step / 8);
    const e = step % 8;
    const ch = this.chords[bar];

    // bass on beats 1 and 3
    if (e === 0) this.tone(ch.bass, t, 'triangle', 0.12, sd * 1.9, 500, false);
    if (e === 4) this.tone(ch.fifth, t, 'triangle', 0.09, sd * 1.7, 500, false);

    // quiet arpeggio pulse
    this.tone(ch.arp[this.arpPat[e]], t, 'square', 0.016, sd * 0.55, 1300, false);

    // melody (gets the echo)
    const m = this.melMap.get(step);
    if (m) this.tone(m[0], t, 'square', 0.06, m[1] * sd * 0.92, 2400, true);

    // soft brushed ticks
    if (e === 2) this.tick(t, 0.01);
    if (e === 6) this.tick(t, 0.014);
  },

  pump() {
    if (!this.playing) return;
    const sd = this.stepDur();
    const horizon = Sound.ctx.currentTime + 0.25;
    while (this.nextTime < horizon) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % 32;
      this.nextTime += sd;
    }
  },

  start() {
    if (this.playing) return true;
    if (!this.ensureBus()) return false;
    try {
      if (Sound.ctx.state === 'suspended') Sound.ctx.resume();
      this.melMap = new Map(this.melody.map(([s, f, d]) => [s, [f, d]]));
      this.playing = true;
      this.step = 0;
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
        // SUBACK / PINGRESP need no action
      }
      buf = buf.slice(i);
    },
  };
}

const Net = {
  ws: null,
  myId: uid(),
  topic: null, // topic we're subscribed to
  handler: null, // (msg) => void for incoming messages
  ready: false,
  queue: [],
  pingTimer: null,
  reconnectTimer: null,
  connectPromise: null,
  closedByUser: false,

  send(bytes) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(new Uint8Array(bytes));
      return true;
    }
    return false;
  },

  publish(obj) {
    obj.from = this.myId;
    const retain = obj.t === 'state';
    const payload = JSON.stringify(obj);
    if (this.ready && this.topic) {
      this.send(mqttPubPacket(this.topic, payload, retain));
      return Promise.resolve();
    }
    // not connected yet: queue it (latest state wins, rest capped)
    if (retain) this.queue = this.queue.filter((q) => !q.retain);
    this.queue.push({ topic: this.topic, payload, retain });
    if (this.queue.length > 40) this.queue.splice(0, this.queue.length - 40);
    this.connect().catch(() => {});
    return Promise.resolve();
  },

  subscribe(topic, onMsg) {
    this.topic = topic;
    this.handler = onMsg;
    if (this.ready) this.send(mqttSubPacket(topic));
    else this.connect().catch(() => {});
  },

  unsubscribe(topic) {
    if (this.ready) this.send(mqttUnsubPacket(topic));
  },

  connect() {
    if (this.ready) return Promise.resolve();
    if (this.connectPromise) return this.connectPromise;
    this.closedByUser = false;

    const run = async () => {
      let lastErr = null;
      for (const url of MQTT_BROKERS) {
        for (const proto of ['mqtt', 'mqttv3.1', null]) {
          if (this.closedByUser) throw new Error('closed');
          try {
            await this.openOnce(url, proto);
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
      (e) => { this.connectPromise = null; throw e; }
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
        if (this.topic) this.send(mqttSubPacket(this.topic));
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
      }, 5000);

      const parser = makeMqttParser((ev) => {
        if (ev.type === 'connack') {
          if (ev.code !== 0) finish(false, new Error('broker refused: ' + ev.code));
          else finish(true);
        } else if (ev.type === 'publish' && this.handler) {
          let m;
          try { m = JSON.parse(ev.payload); } catch { return; }
          if (m && m.from !== this.myId) this.handler(m);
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
    this.pingTimer = setInterval(() => this.send([0xc0, 0x00]), 30000);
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
    this.ready = false;
    this.queue = [];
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
  state: null, // { phase, host, players:[{id,name,avatar}] }
  lastStateTs: 0,
  heartbeat: null,
  watchdog: null,
  joinTimeout: null,
  name: '',
  avatar: 'detective',
  hostLost: false,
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
}

function showPhoneView(which) {
  $('#phone-join').classList.toggle('hidden', which !== 'join');
  $('#phone-seat').classList.toggle('hidden', which !== 'seat');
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
  $('#player-count').textContent = `${s.players.length} / 8`;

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
    empty.textContent = 'THE CHAIRS ARE EMPTY. SCAN THE QR TO SEAT YOUR CREW.';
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
    grid.appendChild(card);
  }

  const btnStart = $('#btn-start');
  const btnLeave = $('#btn-leave');
  btnStart.classList.toggle('hidden', !Game.isHost);
  btnLeave.textContent = Game.isHost ? 'CLOSE CASE' : 'LEAVE CASE';

  let status;
  if (Game.hostLost) {
    status = 'HOST LOST \u2014 THEIR TAB MAY HAVE CLOSED.';
    btnStart.disabled = true;
  } else if (!Game.isHost) {
    status = 'SEATED. THE HOST RUNS THE CASE FROM THE BIG SCREEN.';
    btnStart.disabled = true;
  } else if (s.players.length === 0) {
    status = 'WAITING FOR DETECTIVES\u2026 SCAN THE QR OR SHARE THE CODE.';
    btnStart.disabled = true;
  } else {
    const n = s.players.length;
    status = `${n} DETECTIVE${n > 1 ? 'S' : ''} AT THE TABLE. BEGIN WHEN YOU ARE.`;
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
function broadcastState() {
  Net.publish({ t: 'state', ts: Date.now(), ...Game.state });
  renderLobby();
}

function onHostMessage(m) {
  const s = Game.state;
  if (!s) return;

  if (m.t === 'join') {
    const existing = s.players.find((p) => p.id === m.id);
    if (existing) {
      existing.name = cleanName(m.name) || existing.name;
      existing.avatar = m.avatar || existing.avatar;
    } else {
      if (s.players.length >= 8) {
        Net.publish({ t: 'deny', to: m.id, reason: 'THE ROOM IS FULL, DETECTIVE.' });
        return;
      }
      let name = cleanName(m.name) || 'Detective';
      const taken = new Set(s.players.map((p) => p.name.toLowerCase()));
      if (taken.has(name.toLowerCase())) {
        let i = 2;
        while (taken.has((name + ' ' + i).toLowerCase())) i++;
        name += ' ' + i;
      }
      s.players.push({ id: m.id, name, avatar: m.avatar || 'detective' });
    }
    broadcastState();
  } else if (m.t === 'leave') {
    s.players = s.players.filter((p) => p.id !== m.id);
    broadcastState();
  }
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
  Game.state = null;
  setConn('wait', 'KNOCKING\u2026');

  Net.subscribe(ROOM_PREFIX + code, onGuestMessage);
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
  }, 10000);

  clearInterval(Game.watchdog);
  Game.watchdog = setInterval(() => {
    if (Game.state && Date.now() - Game.lastStateTs > 20000) {
      Game.hostLost = true;
      setConn('err', 'HOST LOST');
      if (Game.mode === 'phone') renderSeat();
      else renderLobby();
    }
  }, 2000);
  // NOTE: the join button stays disabled ("KNOCKING…") until the
  // host answers, the code fails, or the 10s timeout fires.
}

function onGuestMessage(m) {
  if (m.t === 'state') {
    // Retained state from a dead room can arrive instantly on subscribe;
    // anything older than STALE_MS is a ghost, not a live host.
    if (m.ts && Date.now() - m.ts > STALE_MS) return;
    setBusy(false);
    Game.lastStateTs = Date.now();
    Game.state = m;
    Game.hostLost = false;
    setConn('live', 'LIVE');
    if (Game.mode === 'phone') {
      showScreen('phone');
      showPhoneView('seat');
      renderSeat();
    } else if (m.phase === 'briefing') {
      if ($('#screen-briefing').classList.contains('hidden')) showBriefing();
    } else {
      if ($('#screen-lobby').classList.contains('hidden')) showScreen('lobby');
      renderLobby();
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
  Game.state.phase = 'briefing';
  broadcastState();
  showBriefing();
}

function returnToLobby() {
  if (!Game.isHost || !Game.state) return;
  Sound.click(500);
  Game.state.phase = 'lobby';
  broadcastState();
  showScreen('lobby');
  renderLobby();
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
  clearTimeout(Game.joinTimeout);
  Game.heartbeat = Game.watchdog = Game.joinTimeout = null;
  Net.close();
  Game.isHost = false;
  Game.code = null;
  Game.state = null;
  Game.hostLost = false;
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

/* ---------------- prefs ---------------- */
function savePrefs() {
  try {
    localStorage.setItem('gh-name', Game.name);
    localStorage.setItem('gh-avatar', Game.avatar);
    localStorage.setItem('gh-sound', Sound.on ? '1' : '0');
  } catch {}
}

function loadPrefs() {
  try {
    Game.name = localStorage.getItem('gh-name') || '';
    Game.avatar = localStorage.getItem('gh-avatar') || 'detective';
    const sound = localStorage.getItem('gh-sound') === '1';
    if (sound) {
      // AudioContext needs a user gesture; just hint at the toggle.
      $('#btn-sound').textContent = 'SOUND: TAP TO ENABLE';
    }
    if (!AVATARS.some((a) => a.id === Game.avatar)) Game.avatar = 'detective';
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

  $('#btn-copy-code').addEventListener('click', (e) =>
    copyText(Game.code || '', e.currentTarget, 'COPIED'));
  $('#btn-copy-link').addEventListener('click', (e) =>
    copyText(joinLink(), e.currentTarget, 'COPIED'));

  $('#btn-sound').addEventListener('click', () => {
    const nowOn = Sound.setOn(!Sound.on);
    $('#btn-sound').textContent = 'SOUND: ' + (nowOn ? 'ON' : 'OFF');
    savePrefs();
  });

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
      if (Music.playing) Music.stop();
    } else if (Sound.on) {
      Music.start();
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
