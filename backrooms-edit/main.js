// LEVEL 0 — Backrooms TikTok edit. Everything is driven by the beat grid of the sound
// (162 BPM, first downbeat 0.035 s) plus the detected kick / hat envelopes.
import { Engine } from './engine.js';

export const FPS = 30, W = 1080, H = 1920;
const B0 = 0.035, BP = 0.3702;
const bt = n => B0 + n * BP;
const audio = await fetch('audio.json').then(r => r.json());
export const DUR = 17.78;
export const NFRAMES = Math.floor(DUR * FPS);

// ------------------------------------------------------------------ math helpers
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const eoc = t => 1 - Math.pow(1 - clamp(t), 3);
const eic = t => Math.pow(clamp(t), 3);
const eioc = t => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const eoe = t => t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t));
const hn = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hn(i), hn(i + 1), u) * 2 - 1; };
const PI = Math.PI;

// world hash, identical to scene.frag
function pcg(v) { v >>>= 0; const s = (Math.imul(v, 747796405) + 2891336453) >>> 0; const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return ((w >>> 22) ^ w) >>> 0; }
function hsh(cx, cy, salt) { const ux = (cx + 32768) >>> 0, uy = (cy + 32768) >>> 0; return pcg((Math.imul(ux, 73856093) ^ pcg((Math.imul(uy, 19349663) ^ salt) >>> 0)) >>> 0) / 4294967295; }
const imod = (a, b) => ((a % b) + b) % b;
function edgeType(h, lane) { if (lane) return h < 0.62 ? 1 : (h < 0.86 ? 2 : 0); return h < 0.40 ? 0 : (h < 0.66 ? 1 : (h < 0.82 ? 2 : (h < 0.91 ? 3 : 4))); }
function edgeX(cx, cy) { if (imod(cy, 6) === 0) return 0; const m = imod(cx, 7); return edgeType(hsh(cx, cy, 11), m === 0 || m === 1); }
const lightDead = (cx, cy) => hsh(cx, cy, 77) < 0.07;
const lightFlicky = (cx, cy) => hsh(cx, cy, 91) < 0.13;

// envelopes
function envList(list, t, dec) { let v = 0; for (const [et, es] of list) { if (et <= t + 1e-4) v = Math.max(v, es * Math.exp(-(t - et) * dec)); } return v; }
const kickEnv = (t, dec = 12) => envList(audio.kicks, t, dec);
const hatEnv = (t, dec = 18) => envList(audio.snares, t, dec);
const beatPos = t => (t - B0) / BP;
const beatEnv = (t, dec = 12, div = 1) => { const b = beatPos(t) * div; if (b < 0) return 0; const last = bt(Math.floor(b) / div); return Math.exp(-(t - last) * dec); };

// ------------------------------------------------------------------ camera
function camv(pos, yaw, pitch, roll, fov) {
  const f = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
  let r = [-f[2], 0, f[0]]; const rl = Math.hypot(...r) || 1; r = r.map(x => x / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const c = Math.cos(roll), s = Math.sin(roll);
  const up = [u[0] * c - r[0] * s, u[1] * c - r[1] * s, u[2] * c - r[2] * s];
  return { p: pos, f, u: up, t: Math.tan(fov * PI / 360) };
}
const hand = (T, amp, seed = 0, fq = 1.3) => ({ y: vn(T * fq + seed) * amp, p: vn(T * fq * 1.1 + seed + 40) * amp * 0.7, r: vn(T * fq * 0.8 + seed + 80) * amp * 0.6 });
const rowZ = b => 6 * b + 0.5, colX = a => 7 * a + 0.5;
const EYE = 0.6;

// noclip run: find a start x in row 33 that crosses many full walls
function noclipStart(row, from, span) {
  let best = from, bestN = -1;
  for (let x0 = from; x0 < from + 80; x0++) {
    let n = 0; for (let k = 1; k <= span; k++) if (edgeX(x0 + k, row) === 1) n++;
    if (n > bestN) { bestN = n; best = x0; }
  }
  return best + 0.2;
}
function litCellOnRow(row, from) { for (let x = from; x < from + 50; x++) if (!lightDead(x, row) && !lightFlicky(x, row)) return x; return from; }
function crossings(row, xa, xb) { const out = []; for (let x = Math.ceil(xa); x <= xb; x++) if (edgeX(x, row) === 1) out.push(x); return out; }

// ------------------------------------------------------------------ styles
const STY = {
  intro: { scene: { uLight: 1, uAmb: 0.5, uLCol: [1, 0.95, 0.8], uFog: 0.055, uFlick: 0 },
    post: { uVHS: 1, uGrain: 0.075, uSat: 0.8, uContrast: 1.02, uCA: 0.0022, uVignette: 0.55, uBloom: 0.55, uTrack: 0.3, uExposure: 1.0, uTint: [1.0, 0.98, 0.9] } },
  drop: { scene: { uLight: 1.1, uAmb: 0.5, uLCol: [1, 0.94, 0.78], uFog: 0.05, uFlick: 0 },
    post: { uVHS: 0.45, uGrain: 0.06, uSat: 1.0, uContrast: 1.12, uCA: 0.003, uVignette: 0.6, uBloom: 0.85, uTrack: 0.08, uExposure: 1.05, uTint: [1.02, 1.0, 0.92] } },
  red: { scene: { uLight: 1.15, uAmb: 0.32, uLCol: [1.0, 0.13, 0.07], uFog: 0.06, uFlick: 0 },
    post: { uVHS: 0.5, uGrain: 0.065, uSat: 1.05, uContrast: 1.15, uCA: 0.0035, uVignette: 0.65, uBloom: 0.95, uTrack: 0.1, uExposure: 1.1, uTint: [1.0, 0.96, 0.96] } },
};

// ------------------------------------------------------------------ shots
// fn(T, u, t) -> { pos, yaw, pitch, roll, fov, scene?, post?, ent? }
const shots = [];
const shot = (a, b, style, fn, opt = {}) => shots.push({ a, b, ta: bt(a), tb: bt(b), style, fn, ...opt });
const flashes = [];   // {t, amt, dec, col}
const glitches = [];  // {t, amt, dur}
const flash = (n, amt = 0.6, dec = 18, col = [1, 1, 1]) => flashes.push({ t: bt(n), amt, dec, col });
const glitch = (t, amt = 1, dur = 0.08) => glitches.push({ t, amt, dur });

// ===== INTRO (beats 0-12): found-footage camcorder
shot(0, 2, 'intro', (T) => { const h = hand(T, 0.012, 1);
  return { pos: [1.0 + 0.85 * T, EYE + 0.012 * Math.sin(T * 2 * PI * 1.8), rowZ(0) + 0.03 * Math.sin(T * 1.7)], yaw: h.y, pitch: -0.02 + h.p, roll: h.r, fov: 74 }; });
shot(2, 4, 'intro', (T) => { const h = hand(T, 0.01, 7);
  return { pos: [40 + 1.25 * T, 0.17 + 0.006 * Math.sin(T * 9), rowZ(2) + 0.08], yaw: h.y, pitch: 0.13 + h.p, roll: 0.05 + h.r, fov: 84 }; });
const lookX = litCellOnRow(18, 60);
shot(4, 6, 'intro', (T, u) => {
  return { pos: [lookX + 0.5 - 0.06 + 0.05 * u, 0.55, rowZ(3) - 0.05], yaw: 0.2 + 0.7 * eioc(u), pitch: 1.02 + 0.22 * u, roll: 0.1 * u, fov: 80 }; },
  { scene: (t) => ({ uFlick: kickEnv(t, 10) * 0.9 }) });
shot(6, 8, 'intro', (T, u) => { const h = hand(T, 0.01, 13);
  return { pos: [colX(4) - 0.7 + 0.55 * eoc(u), EYE, rowZ(4) + 0.02], yaw: -0.1 + 1.25 * eioc(u), pitch: -0.01 + h.p, roll: h.r - 0.06 * Math.sin(u * PI), fov: 76 }; }, { shutter: 0.45 });
shot(8, 10, 'intro', (T) => { const h = hand(T, 0.012, 21);
  return { pos: [colX(6) + 0.02, EYE + 0.01 * Math.sin(T * 2 * PI * 1.9), 50 + 1.0 * T], yaw: PI / 2 + h.y, pitch: -0.03 + h.p, roll: 0.16 + h.r, fov: 72 }; });
shot(10, 12, 'intro', (T, u) => { const h = hand(T, 0.01, 31);
  const x = 70 + 1.0 * T + 1.6 * T * T;
  return { pos: [x, EYE + 0.014 * Math.sin(T * 2 * PI * 2.3), rowZ(5)], yaw: h.y, pitch: -0.02 + h.p, roll: h.r, fov: 70 + 16 * u * u }; },
  { scene: (t) => ({ uFlick: sstep(bt(11), bt(12), t) * 0.7 }) });

// ===== BREAK (beats 12-16): lights die, it is there
const BX = 80.2, BZ = rowZ(5);
const farX = Math.floor(BX + 6.0) + 0.5;
const entBreak = [farX + 0.6, 0, BZ];
shot(12, 14, 'intro', (T, u, t) => { const h = hand(T, 0.006, 41, 0.9);
  return { pos: [BX + 0.22 * T, EYE + 0.05, BZ + 0.02], yaw: h.y, pitch: 0.02 + h.p, roll: h.r, fov: 58 }; },
  { scene: (t) => { const k = t - bt(12);
      const burst = k < 0.32 ? (hn(Math.floor(k * 30) * 3.1) > 0.45 ? 1.1 : 0.05) : 0.0;
      const farOn = (t > bt(13.75) && t < bt(14)) ? 0.0 : (0.7 + 0.3 * hn(Math.floor(t * 24)));
      return { uLight: burst, uAmb: 0.4, uFar: [farX, 1.07, BZ, farOn], uFog: 0.03,
        uEnt: [...entBreak.slice(0, 3), t >= bt(14) ? 1 : 0], uEntYaw: PI / 2, uEntGlow: 0 }; },
    post: (t) => ({ uVHS: 1.3, uGrain: 0.1, uTrack: 0.6, uExposure: 1.25 }) });
shot(14, 15, 'intro', (T, u) => { const h = hand(T, 0.005, 51, 0.9);
  return { pos: [BX + 0.22 * (T + 2 * BP) , EYE + 0.05, BZ + 0.02], yaw: h.y, pitch: 0.02 + h.p, roll: h.r, fov: 58 - 8 * u }; },
  { scene: (t) => ({ uLight: 0, uAmb: 0, uFar: [farX, 1.07, BZ, 0.75 + 0.25 * hn(Math.floor(t * 24))], uFog: 0.03,
      uEnt: [...entBreak, 1], uEntYaw: PI / 2, uEntGlow: 7 * sstep(bt(14), bt(14.6), t) }),
    post: (t) => ({ uVHS: 1.3, uGrain: 0.1, uTrack: 0.5, uExposure: 1.25 }) });
// dolly zoom / vertigo into the grin + strobe
shot(15, 16, 'intro', (T, u) => {
  const d = lerp(6.2, 1.25, eic(u * 0.98) * 0.7 + u * 0.3);
  const fov = 2 * Math.atan(1.55 / d) * 180 / PI;
  const sh = 0.03 * u * u;
  return { pos: [entBreak[0] - d, 0.88 + vn(T * 30) * sh, BZ + vn(T * 33 + 9) * sh], yaw: vn(T * 25 + 3) * sh * 0.5, pitch: 0.02, roll: vn(T * 20) * sh * 2, fov: Math.min(fov, 110) }; },
  { shutter: 0.9, samples: 8, scene: (t) => { const k = beatPos(t);
      const strobe = k > 15.5 ? (Math.floor((k - 15.5) * 8) % 2 === 0 ? 1.0 : 0.0) : 0.0;
      return { uLight: strobe, uAmb: 0.4, uFar: [farX, 1.07, BZ, 0.9], uFog: 0.03, uFlick: 0,
        uEnt: [...entBreak, 1], uEntYaw: PI / 2, uEntGlow: 7 }; },
    post: (t) => { const u = clamp((t - bt(15)) / BP);
      return { uVHS: 1.3, uGrain: 0.1, uTrack: 0.4, uExposure: 1.2, uCA: 0.003 + 0.02 * u * u, uGlitch: u > 0.8 ? 0.6 : 0, uRB: 0.6 * u * u }; } });

// ===== DROP A (beats 16-32)
const RUN = (T, speed, seed, y = EYE) => ({ x: speed * T, y: y + 0.022 * Math.abs(Math.sin(T * PI * 2.7)) - 0.01, roll: 0.03 * Math.sin(T * PI * 2.7 + seed), yaw: 0.025 * Math.sin(T * PI * 1.35 + seed) });
shot(16, 18, 'drop', (T, u) => { const r = RUN(T, 4.3, 0);
  return { pos: [100 + r.x, r.y, rowZ(7)], yaw: r.yaw, pitch: -0.03, roll: r.roll, fov: 88 }; },
  { shutter: 0.6, samples: 8, post: (t) => ({ uRB: 0.45 * Math.exp(-(t - bt(16)) * 6) }) });
flash(16, 1.0, 7);
// whip pan at a crossing
const W1 = [colX(16), rowZ(7)];
shot(18, 19, 'drop', (T, u) => { const s = eioc(T / 0.2);
  const yaw = s * PI / 2;
  const pos = [W1[0] - 0.4 * (1 - s), EYE + 0.02 * Math.abs(Math.sin(T * PI * 2.7)), W1[1] + 4.0 * Math.max(0, T - 0.12)];
  return { pos, yaw, pitch: -0.02, roll: -0.2 * Math.sin(s * PI), fov: 86 }; }, { shutter: 1.0, samples: 10 });
shot(19, 20, 'drop', (T, u) => { const r = RUN(T, 4.3, 2);
  return { pos: [W1[0], r.y, W1[1] + 1.6 + r.x], yaw: PI / 2 + r.yaw, pitch: -0.03, roll: lerp(-0.16, 0.16, u), fov: 86 }; }, { shutter: 0.75 });
// look back: it is following
shot(20, 21, 'drop', (T, u) => { const r = RUN(T, 3.0, 4);
  const z = 20 + r.x;
  return { pos: [colX(9), r.y, z], yaw: -PI / 2 + r.yaw * 0.5, pitch: 0.0, roll: r.roll, fov: 70 - 10 * eoc(u), ent: { pos: [colX(9), 0, z - 3.3 + 0.5 * u], yaw: 0, glow: 3 } }; },
  { shutter: 0.6, post: (t) => ({ uCA: 0.006 }) });
shot(21, 22, 'drop', (T, u) => { const r = RUN(T, 5.2, 6, 0.28);
  return { pos: [60 + r.x, r.y, rowZ(9)], yaw: r.yaw, pitch: 0.12, roll: 0.12 * Math.sin(u * PI * 2), fov: 98 }; }, { shutter: 0.8 });
// NOCLIP through walls
const NROW = 33, NX0 = noclipStart(NROW, 20, 4);
const nclipX = crossings(NROW, NX0, NX0 + 9);
shot(22, 24, 'drop', (T, u) => {
  const x = NX0 + 6.0 * T;
  return { pos: [x, EYE + 0.01 * Math.sin(T * 9), NROW + 0.5], yaw: 0.25 * Math.sin(T * 2.2), pitch: -0.02, roll: 0.06 * Math.sin(T * 5), fov: 88 }; },
  { shutter: 0.7, scene: () => ({ uNear: 0.85 }), post: (t) => { const x = NX0 + 6.0 * (t - bt(22)); let g = 0;
      for (const cx of nclipX) g = Math.max(g, Math.exp(-Math.abs(x - cx) * 9));
      return { uGlitch: g * 1.2, uCA: 0.003 + g * 0.02, uRB: g * 0.5 }; } });
// strobe reveal
const SX = colX(12), SZ = 10;
shot(24, 25, 'drop', (T, u, t) => { const k = beatPos(t);
  const d = k < 24.5 ? 3.1 : 1.7;
  return { pos: [SX + vn(T * 20) * 0.01, EYE + 0.1, SZ], yaw: PI / 2 + vn(T * 17 + 3) * 0.02, pitch: 0.03, roll: vn(T * 13) * 0.02, fov: 66, ent: { pos: [SX, 0, SZ + d], yaw: PI, glow: 4 } }; },
  { scene: (t) => { const k = beatPos(t) - 24; const on = (k < 0.22) || (k >= 0.5 && k < 0.72);
      return { uLight: on ? 1.3 : 0.0, uAmb: on ? 0.5 : 0 }; }, post: (t) => ({ uExposure: 1.15 }) });
const W2 = [colX(13), rowZ(3)];
shot(25, 26, 'drop', (T, u) => { const s = eioc(T / 0.2);
  return { pos: [W2[0] - 0.4 * (1 - s), EYE, W2[1] - 4.0 * Math.max(0, T - 0.12)], yaw: -s * PI / 2, pitch: -0.02, roll: 0.22 * Math.sin(s * PI), fov: 86 }; }, { shutter: 1.0, samples: 10 });
shot(26, 27, 'drop', (T, u) => ({ pos: [120 + 5.0 * T, 0.97, rowZ(10)], yaw: 0, pitch: -0.5 + 0.08 * u, roll: 0.05, fov: 82 }), { shutter: 0.8 });
shot(27, 28, 'drop', (T, u) => { const r = RUN(T, 4.6, 8);
  return { pos: [150 + r.x, r.y, rowZ(11)], yaw: r.yaw, pitch: -0.02, roll: eioc(u) * PI * 2, fov: 92 }; }, { shutter: 0.9, samples: 10 });
// speed ramp under the lights
const rampD = (() => { const N = 400, out = [0]; let d = 0; for (let i = 1; i <= N; i++) { const u = i / N;
  const v = u < 0.12 ? 1 : (u < 0.3 ? lerp(1, 0.08, sstep(0.12, 0.3, u)) : (u < 0.78 ? 0.08 : lerp(0.08, 1.4, sstep(0.78, 1.0, u)))); d += v / N; out.push(d); } return out; })();
const ramp = u => rampD[Math.round(clamp(u) * 400)];
shot(28, 30, 'drop', (T, u) => { const d = ramp(u) * 9;
  return { pos: [colX(15), EYE + 0.02 * Math.sin(d * 6), 30 + d], yaw: PI / 2 + 0.05 * Math.sin(u * 3), pitch: 0.28 + 0.15 * Math.sin(u * PI), roll: -0.1 + 0.2 * u, fov: 84 }; },
  { shutter: 1.0, samples: 10, post: (t) => { const u = (t - bt(28)) / (2 * BP); const fast = u < 0.25 || u > 0.8 ? 1 : 0; return { uRB: fast * 0.5 }; } });
// approach strobe -> grin
const AX = 150, AZ = rowZ(12);
shot(30, 31.75, 'drop', (T, u, t) => { const k = beatPos(t) - 30;
  const ds = [5.2, 3.6, 2.3, 1.25]; const d = ds[Math.min(3, Math.floor(k * 2))];
  return { pos: [AX, EYE + 0.18, AZ], yaw: vn(T * 9) * 0.01, pitch: 0.02, roll: vn(T * 7) * 0.01, fov: 62, ent: { pos: [AX + d, 0, AZ], yaw: PI / 2, glow: 5 } }; },
  { scene: (t) => { const k = (beatPos(t) - 30) * 2; const on = (k - Math.floor(k)) < 0.36;
      return { uLight: on ? 1.25 : 0.0, uAmb: on ? 0.5 : 0 }; }, post: (t) => ({ uExposure: 1.15 }) });
shot(31.75, 32, 'drop', (T, u) => ({ pos: [AX + 1.25 - 0.36 - 0.05 * u, 0.915, AZ + vn(T * 40) * 0.006], yaw: vn(T * 30) * 0.02, pitch: 0, roll: vn(T * 25) * 0.04, fov: 52, ent: { pos: [AX + 1.25, 0, AZ], yaw: PI / 2, glow: 1.5 } }),
  { scene: () => ({ uLight: 0.08, uAmb: 0.2 }), post: () => ({ uGlitch: 0.5, uCA: 0.012 }) });
for (let n = 30; n < 32; n += 0.5) flash(n, 0.25, 25);

// ===== DROP B — RED (beats 32-40)
shot(32, 34, 'red', (T, u) => { const r = RUN(T, 5.0, 10);
  return { pos: [40 + r.x, r.y, rowZ(13)], yaw: r.yaw, pitch: -0.03, roll: r.roll * 1.4, fov: 90 }; },
  { shutter: 0.8, samples: 8, scene: (t) => { const k = beatPos(t) * 2; return { uLight: (k - Math.floor(k)) < 0.5 ? 1.35 : 0.4 }; } });
flash(32, 0.9, 9, [1, 0.25, 0.15]);
shot(34, 35, 'red', (T, u) => { const r = RUN(T, 4.0, 12); const z = 30 + r.x;
  return { pos: [colX(20), r.y, z], yaw: -PI / 2 + r.yaw * 0.4, pitch: 0, roll: r.roll, fov: 74, ent: { pos: [colX(20), 0, z - lerp(3.4, 1.9, eic(u))], yaw: 0, glow: 4 } }; }, { shutter: 0.6 });
const W3 = [colX(21), rowZ(14)];
shot(35, 36, 'red', (T, u) => { const s = eioc(T / 0.2);
  return { pos: [W3[0] - 0.4 * (1 - s), EYE, W3[1] + 4.2 * Math.max(0, T - 0.12)], yaw: s * PI / 2, pitch: -0.02, roll: -0.25 * Math.sin(s * PI), fov: 88 }; }, { shutter: 1.0, samples: 10 });
// micro cuts on half beats
shot(36, 36.5, 'red', (T) => { const r = RUN(T, 5.5, 14, 0.25); return { pos: [10 + r.x, r.y, rowZ(15)], yaw: r.yaw, pitch: 0.15, roll: 0.15, fov: 100 }; }, { shutter: 0.8 });
shot(36.5, 37, 'red', (T) => { const r = RUN(T, 5.0, 15); return { pos: [colX(3), r.y, 60 + r.x], yaw: PI / 2, pitch: 0.95, roll: 0.3 + T, fov: 90 }; }, { shutter: 0.8 });
shot(37, 37.5, 'red', (T, u) => { const r = RUN(T, 4.0, 16); const z = 80 + r.x;
  return { pos: [colX(5), r.y, z], yaw: -PI / 2, pitch: 0, roll: r.roll, fov: 70, ent: { pos: [colX(5), 0, z - 1.5], yaw: 0, glow: 4 } }; }, { shutter: 0.5 });
shot(37.5, 38, 'red', (T, u) => ({ pos: [colX(25) + 0.0, EYE, rowZ(4)], yaw: lerp(-1.2, 1.4, eioc(u)), pitch: 0, roll: 0.1, fov: 84 }), { shutter: 1.0, samples: 10 });
// 3D orbit around it, lights alternating red / yellow
const OC = [colX(28), rowZ(6)];
shot(38, 40, 'red', (T, u) => {
  const ph = lerp(-1.45, 1.45, 0.5 + 0.5 * Math.sin((u - 0.5) * PI)) ;
  const R = 0.48;
  const pos = [OC[0] + R * Math.cos(ph), 0.9 + 0.03 * Math.sin(u * PI), OC[1] + R * Math.sin(ph)];
  const dx = OC[0] - pos[0], dz = OC[1] - pos[2];
  return { pos, yaw: Math.atan2(dz, dx), pitch: 0.01, roll: 0.12 * Math.sin(u * PI * 2), fov: 78, ent: { pos: [OC[0], 0, OC[1]], yaw: -PI / 2, glow: 1.8 } }; },
  { shutter: 0.7, samples: 8,
    scene: (t) => { const n = Math.floor(beatPos(t) * 2); return n % 2 === 0 ? {} : { uLCol: [1, 0.94, 0.78], uAmb: 0.5 }; },
    post: (t) => ({ uCA: 0.006 }) });
flash(38, 0.7, 12, [1, 0.3, 0.2]);

// ===== FINAL (beats 40-48)
shot(40, 44, 'drop', (T, u) => { const d = 6 * T + 4.2 * T * T + 0.9 * T * T * T;
  return { pos: [200 + d, EYE + 0.015 * Math.sin(T * 14), rowZ(16)], yaw: 0.02 * Math.sin(T * 2), pitch: -0.02, roll: 0.06 * Math.sin(T * 1.7) + (beatPos(bt(40) + T) > 42 && beatPos(bt(40) + T) < 43 ? 0.0 : 0), fov: 88 + 18 * u }; },
  { shutter: 0.8, samples: 10,
    post: (t) => { const k = beatPos(t); return { uRB: 0.25 + 0.5 * clamp((k - 40) / 4), uMirror: (k >= 42 && k < 43) ? 1 : 0 }; },
    scene: (t) => ({ uFlick: kickEnv(t, 14) * 0.25 }) });
flash(40, 0.85, 9);
flash(43, 0.5, 14);
// slow turn — it was behind you the whole time
const TX = colX(30), TZ = 40;
shot(44, 46, 'drop', (T, u) => { const h = hand(T, 0.006, 61);
  return { pos: [TX, EYE + 0.06, TZ + 0.25 * T], yaw: PI / 2 + PI * eioc(clamp(u * 1.15)) + h.y, pitch: 0.04 + h.p, roll: h.r, fov: 70 - 12 * eic(u),
    ent: { pos: [TX, 0, TZ - 1.15], yaw: 0, glow: 3 } }; },
  { shutter: 0.7, samples: 8, scene: (t) => ({ uFlick: kickEnv(t, 9) * 0.8 }), post: (t) => ({ uSat: 0.85 }) });
shot(46, 47, 'drop', (T, u) => ({ pos: [TX + vn(T * 40) * 0.008, 0.915 + vn(T * 37) * 0.006, TZ - 1.15 + 0.4 - 0.1 * eoc(u)], yaw: -PI / 2 + vn(T * 30) * 0.03, pitch: 0, roll: vn(T * 22) * 0.05, fov: 54,
    ent: { pos: [TX, 0, TZ - 1.15], yaw: 0, glow: 1.5 } }),
  { scene: (t) => ({ uLight: 0.1 + 0.9 * (Math.floor(beatPos(t) * 4) % 2), uAmb: 0.2 }),
    post: (t) => { const k = beatPos(t); return { uCA: 0.012, uGlitch: (k > 46.5 && k < 46.6) ? 1 : 0.15, uInvert: (k > 46.5 && k < 46.56) ? 1 : 0 }; } });
shot(47, 49, 'end', (T) => ({ pos: [0.5, EYE, 0.5], yaw: 0, pitch: 0, roll: 0, fov: 70 }));

for (let n = 18; n < 32; n++) if (![24, 30, 31].includes(n)) flash(n, 0.28, 22);
for (let n = 34; n < 40; n++) flash(n, 0.3, 22, [1, 0.6, 0.5]);
for (const n of [36.5, 37, 37.5]) flash(n, 0.35, 22, [1, 0.6, 0.5]);
for (let n = 1; n < 12; n++) if (n % 2 === 0) flash(n, 0.18, 26);
for (let n = 44; n < 47; n++) flash(n, 0.2, 20);
glitch(bt(12) - 0.02, 1.0, 0.12);
glitch(bt(16) - 0.05, 1.0, 0.1);
glitch(bt(18), 0.6, 0.06); glitch(bt(32), 0.9, 0.1); glitch(bt(40), 0.9, 0.1); glitch(bt(47), 1.0, 0.12);

function shotAt(t) { for (const s of shots) if (t >= s.ta && t < s.tb) return s; return t < shots[0].ta ? shots[0] : shots[shots.length - 1]; }

// ------------------------------------------------------------------ text layer
const tc = document.createElement('canvas'); tc.width = W; tc.height = H;
const ctx = tc.getContext('2d');
const words = (n0, list) => list.map((w, i) => ({ w, n: n0 + i * 0.5 }));
const INTRO_LINES = [
  { a: 0, b: 2, words: words(0, ["if", "you're", "not", "careful"]) },
  { a: 2, b: 4, words: words(2, ["and", "you", "noclip"]) },
  { a: 4, b: 6, words: words(4, ["out", "of", "reality"]) },
  { a: 6, b: 8, words: words(6, ["in", "the", "wrong", "areas"]) },
  { a: 8, b: 10, words: words(8, ["you'll", "end", "up"]) },
  { a: 10, b: 12, words: [{ w: "in", n: 10 }, { w: "the", n: 10.5 }, { w: "...", n: 11 }] },
];
const BIG = [
  { a: 19, b: 19.5, t: "DON'T" }, { a: 19.5, b: 20, t: "LOOK" }, { a: 20, b: 20.85, t: "BACK", col: '#ff2a1a', y: 0.27, size: 260 },
  { a: 28, b: 29, t: "600,000,000", size: 190 }, { a: 29, b: 30, t: "SQ. MILES", size: 230 },
  { a: 36, b: 36.5, t: "IT'S" }, { a: 36.5, b: 37, t: "RIGHT" }, { a: 37, b: 37.5, t: "BEHIND" }, { a: 37.5, b: 38, t: "YOU" },
];
function fitFont(text, family, maxW, maxSize) { let s = maxSize; ctx.font = `${s}px ${family}`; const w = ctx.measureText(text).width; if (w > maxW) s = Math.floor(s * maxW / w); return s; }

function glowText(text, x, y, font, color, blur, glowCol, alpha = 1, spacing = 0) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (spacing) ctx.letterSpacing = spacing + 'px';
  ctx.shadowColor = glowCol; ctx.shadowBlur = blur; ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = blur * 0.35; ctx.fillText(text, x, y);
  ctx.restore();
}

function drawOSD(t, k, sty) {
  if (sty === 'end') return;
  const flick = (k >= 12 && k < 16) ? (hn(Math.floor(t * 15)) > 0.25 ? 1 : 0) : 1;
  if ((k >= 16 && k < 17.5) || !flick) return;
  const jx = (k >= 16 && hatEnv(t) > 0.85) ? (hn(Math.floor(t * 60)) - 0.5) * 24 : 0;
  ctx.save();
  ctx.font = '62px VT323'; ctx.textBaseline = 'top'; ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6; ctx.fillStyle = '#f4f1e6';
  const L = 72 + jx, TOP = 150;
  if (Math.floor(t * 1.6) % 2 === 0) { ctx.fillStyle = '#ff2b2b'; ctx.beginPath(); ctx.arc(L + 18, TOP + 30, 15, 0, PI * 2); ctx.fill(); }
  ctx.fillStyle = '#f4f1e6'; ctx.textAlign = 'left'; ctx.fillText('REC', L + 46, TOP);
  if (t < 1.1) ctx.fillText('PLAY ▶', L, TOP + 70);
  ctx.textAlign = 'right'; ctx.fillText('SP', W - 72 + jx, TOP);
  // battery
  ctx.strokeStyle = '#f4f1e6'; ctx.lineWidth = 4; ctx.strokeRect(W - 250 + jx, TOP + 12, 70, 34); ctx.fillRect(W - 180 + jx, TOP + 21, 7, 16);
  const bars = t < 12 ? 3 : 1; for (let i = 0; i < bars; i++) ctx.fillRect(W - 244 + jx + i * 22, TOP + 18, 17, 22);
  ctx.textAlign = 'left';
  const secs = 3 * 3600 + 33 * 60 + 7 + Math.floor(t);
  const hh = Math.floor(secs / 3600), mm = Math.floor(secs / 60) % 60, ss = secs % 60;
  ctx.fillText(`${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}:${ss.toString().padStart(2, '0')} AM`, L, H - 440);
  ctx.fillText('DEC. 13 1996', L, H - 380);
  ctx.restore();
}

function drawText(t) {
  ctx.clearRect(0, 0, W, H);
  const k = beatPos(t);
  const sh = shotAt(t);
  drawOSD(t, k, sh.style);
  const punch = beatEnv(t, 14);
  // intro serif lines, word by word on 8ths
  for (const L of INTRO_LINES) {
    if (k < L.a || k >= L.b) continue;
    const full = L.words.map(w => w.w).join(' ');
    ctx.font = 'italic 96px "Instrument Serif"';
    const totalW = ctx.measureText(full).width;
    let x = W / 2 - totalW / 2;
    for (const w of L.words) {
      const ww = ctx.measureText(w.w + ' ').width;
      if (k >= w.n) {
        const age = (t - bt(w.n));
        const a = clamp(age / 0.06);
        const yo = (1 - eoc(age / 0.15)) * 18;
        ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = 'italic 96px "Instrument Serif"';
        ctx.globalAlpha = a; ctx.shadowColor = 'rgba(255,236,170,0.85)'; ctx.shadowBlur = 26; ctx.fillStyle = '#fffaf0';
        ctx.fillText(w.w, x, H * 0.5 + yo);
        ctx.shadowBlur = 6; ctx.fillText(w.w, x, H * 0.5 + yo);
        ctx.restore();
      }
      x += ww;
    }
  }
  // break whisper
  if (k >= 13 && k < 15.2) {
    const msg = 'it heard you.';
    const n = Math.min(msg.length, Math.floor((k - 13) / 0.75 * msg.length));
    const vis = msg.slice(0, Math.max(0, n));
    const jit = hn(Math.floor(t * 30)) > 0.85 ? 8 : 0;
    glowText(vis, W / 2 + jit, H * 0.62, '76px VT323', '#ff3b30', 18, 'rgba(255,40,30,0.9)', 0.95);
  }
  // TITLE
  if (k >= 16 && k < 18) {
    const age = t - bt(16);
    const sc = 1 + 0.35 * Math.exp(-age * 9) + 0.06 * kickEnv(t, 16);
    const sz = fitFont('BACKROOMS', 'Anton', W * 0.88, 230);
    ctx.save(); ctx.translate(W / 2, H * 0.47); ctx.scale(sc, sc);
    const flick = hn(Math.floor(t * 30) * 1.7) > 0.12 ? 1 : 0.25;
    glowText('THE', 0, -sz * 0.78, `${Math.round(sz * 0.42)}px Anton`, '#ffffff', 30, 'rgba(255,240,190,0.9)', flick, 18);
    glowText('BACKROOMS', 0, 0, `${sz}px Anton`, '#ffffff', 40, 'rgba(255,230,160,0.95)', 1, 4);
    if (k >= 16.5) glowText('— level 0 —', 0, sz * 0.72, 'italic 78px "Instrument Serif"', '#fff6dc', 20, 'rgba(255,230,160,0.9)', clamp((k - 16.5) * 4));
    ctx.restore();
  }
  // big words
  for (const B of BIG) {
    if (k < B.a || k >= B.b) continue;
    const age = t - bt(B.a);
    const sz = fitFont(B.t, 'Anton', W * 0.86, B.size || 300);
    const sc = 1 + 0.28 * Math.exp(-age * 16);
    ctx.save(); ctx.translate(W / 2, H * (B.y || 0.5)); ctx.scale(sc, sc); ctx.rotate((hn(B.a * 7) - 0.5) * 0.06);
    glowText(B.t, 0, 0, `${sz}px Anton`, B.col || '#ffffff', 36, B.col ? 'rgba(255,40,20,0.9)' : 'rgba(255,235,180,0.9)', 1, 2);
    ctx.restore();
  }
  if (k >= 29.5 && k < 30) glowText('of empty rooms', W / 2, H * 0.5 + 170, 'italic 92px "Instrument Serif"', '#fff8e6', 20, 'rgba(255,230,160,0.9)', clamp((k - 29.5) * 8));
  // RUN
  if (k >= 32 && k < 34) {
    const on = Math.floor((k - 32) * 2) % 2 === 0;
    const sz = 520;
    const sc = 1 + 0.12 * beatEnv(t, 16, 2);
    ctx.save(); ctx.translate(W / 2, H * 0.5); ctx.scale(sc, sc);
    glowText('RUN', 0, 0, `${sz}px Anton`, on ? '#ffffff' : '#ff2a1a', 50, on ? 'rgba(255,60,40,0.95)' : 'rgba(255,20,10,0.9)', 1, 10);
    ctx.restore();
  }
  // no exit
  if (k >= 41 && k < 43.9) {
    const a = clamp((k - 41) * 3) * (k > 43.6 ? clamp((43.9 - k) * 3.3) : 1);
    glowText('there is no exit.', W / 2, H * 0.5, 'italic 112px "Instrument Serif"', '#fffaf0', 30, 'rgba(255,236,170,0.9)', a);
  }
  // end card
  if (k >= 47) {
    const age = t - bt(47);
    const sz = 250;
    glowText('LEVEL 0', W / 2, H * 0.47, `${sz}px Anton`, '#ffffff', 34, 'rgba(255,235,170,0.85)', clamp(age / 0.05), 8);
    glowText('you are not alone.', W / 2, H * 0.47 + 190, 'italic 84px "Instrument Serif"', '#f8eccc', 18, 'rgba(255,230,160,0.7)', clamp((age - 0.12) / 0.1));
    ctx.save(); ctx.font = '62px VT323'; ctx.fillStyle = '#f4f1e6'; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.fillText('■ STOP', 72, 150); ctx.restore();
  }
  return { textCA: 0 };
}

// ------------------------------------------------------------------ frame state
function evalShot(s, t) {
  const T = t - s.ta, u = (t - s.ta) / (s.tb - s.ta);
  return s.fn(T, u, t);
}
function frameState(f) {
  const t = f / FPS;
  const s = shotAt(t);
  const k = beatPos(t);
  const sty = STY[s.style] || STY.drop;
  const shut = (s.shutter ?? 0.5) / FPS;
  const t0 = Math.max(s.ta, t - shut / 2), t1 = Math.min(s.tb - 1e-4, t + shut / 2);
  const c0s = evalShot(s, t0), c1s = evalShot(s, t1), cm = evalShot(s, t);
  const c0 = camv(c0s.pos, c0s.yaw, c0s.pitch, c0s.roll, c0s.fov), c1 = camv(c1s.pos, c1s.yaw, c1s.pitch, c1s.roll, c1s.fov);

  const scene = Object.assign({ uFar: [0, 0, 0, 0], uEnt: [0, 0, 0, 0], uEntYaw: 0, uEntGlow: 0, uNear: 0 }, sty.scene);
  if (cm.ent) { scene.uEnt = [...cm.ent.pos, 1]; scene.uEntYaw = cm.ent.yaw; scene.uEntGlow = cm.ent.glow; }
  if (s.scene) Object.assign(scene, s.scene(t));
  Object.assign(scene, { uP0: c0.p, uP1: c1.p, uF0: c0.f, uF1: c1.f, uU0: c0.u, uU1: c1.u, uT0: c0.t, uT1: c1.t, uTime: t, uFrame: f, uSeed: 0,
    uSamples: s.samples ?? 6 });

  const post = Object.assign({ uTime: t, uFrame: f, uZoom: 1, uRoll: 0, uShake: [0, 0], uCA: 0.002, uGlitch: 0, uFlash: 0, uInvert: 0, uVHS: 0.3, uGrain: 0.05,
    uRB: 0, uExposure: 1.0, uSat: 1, uContrast: 1.05, uBlack: 0, uMirror: 0, uTextCA: 0, uBloom: 0.7, uStatic: 0, uTrack: 0, uVignette: 0.5,
    uTint: [1, 1, 1], uFlashCol: [1, 1, 1], uTextGlitch: 0, uTextInv: 0 }, sty.post);
  if (s.post) Object.assign(post, s.post(t));

  // ---- audio reactive layer
  const drop = k >= 16;
  const kick = kickEnv(t, 13), hat = hatEnv(t, 20), bE = beatEnv(t, 11);
  const punchAmt = s.style === 'intro' ? 0.022 : (k >= 47 ? 0 : 0.075);
  post.uZoom *= 1 + punchAmt * Math.max(kick, bE * 0.8);
  const shk = (s.style === 'intro' ? 0.0025 : 0.014) * Math.max(kick, bE * 0.7) + (k >= 15 && k < 16 ? 0.01 * (k - 15) : 0);
  post.uShake = [vn(t * 37) * shk, vn(t * 41 + 7) * shk];
  post.uRoll += drop ? (Math.floor(k) % 2 ? 1 : -1) * 0.025 * bE : 0;
  post.uCA += (drop ? 0.006 : 0.002) * hat + (drop ? 0.008 : 0.0) * kick;
  post.uTextCA = (drop ? 0.006 : 0.0025) * Math.max(hat, kick) + 0.0015;
  if (drop) post.uExposure *= 1 + 0.12 * bE;
  if (drop && k < 47) post.uRB = Math.max(post.uRB, 0.1 * kick);
  // flashes
  let fl = 0, fcol = [1, 1, 1];
  for (const F of flashes) { if (t >= F.t - 1e-4) { const v = F.amt * Math.exp(-(t - F.t) * F.dec); if (v > fl) { fl = v; fcol = F.col; } } }
  if (k >= 15.92 && k < 16) { fl = Math.max(fl, sstep(15.92, 16.0, k)); }
  post.uFlash = Math.max(post.uFlash, fl); post.uFlashCol = fcol;
  post.uTextInv = post.uFlash > 0.55 ? 1 : 0;
  for (const G of glitches) if (t >= G.t && t < G.t + G.dur) post.uGlitch = Math.max(post.uGlitch, G.amt);
  post.uTextGlitch = Math.max(post.uGlitch * 0.8, drop && hat > 0.9 ? 0.4 : 0);
  // VHS boot
  if (t < 0.2) { post.uStatic = Math.max(0, 1 - t / 0.2) * 0.9; post.uTrack = 1; }
  // end card
  if (k >= 47) {
    scene.uLight = 0; scene.uAmb = 0; scene.uFar = [0, 0, 0, 0]; scene.uEnt = [0, 0, 0, 0]; scene.uSamples = 1;
    const age = t - bt(47);
    post.uStatic = age < 0.07 ? 0.7 : 0;
    post.uGrain = 0.09;
    post.uBlack = sstep(DUR - 0.2, DUR - 0.03, t);
  }
  return { t, scene, post };
}

// ------------------------------------------------------------------ engine glue
let eng;
export async function init(sceneW = 1080, sceneH = 1920) {
  const [sceneSrc, postSrc] = await Promise.all([fetch('scene.frag').then(r => r.text()), fetch('post.frag').then(r => r.text())]);
  await document.fonts.load('96px Anton'); await document.fonts.load('62px VT323'); await document.fonts.load('italic 96px "Instrument Serif"');
  await document.fonts.ready;
  eng = new Engine(document.getElementById('c'), sceneW, sceneH, sceneSrc, postSrc);
}
export function renderFrame(f, quality = 0.95) {
  const st = frameState(f);
  drawText(st.t);
  eng.render(st.scene, st.post, tc);
  return document.getElementById('c').toDataURL('image/jpeg', quality);
}
export function info() { return { NFRAMES, FPS, DUR, shots: shots.map(s => [s.a, s.b, s.style]) }; }
