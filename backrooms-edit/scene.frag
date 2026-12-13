#version 300 es
// Backrooms Level 0 — analytic grid raycaster (DDA over room cells, ray/box walls,
// flat carpet + drop ceiling with fluorescent panels) + SDF entity.
precision highp float;
precision highp int;
out vec4 fragColor;

uniform vec2  uRes;
uniform vec3  uP0, uP1;      // camera position at shutter open / close
uniform vec3  uF0, uF1;      // forward
uniform vec3  uU0, uU1;      // up
uniform float uT0, uT1;      // tan(vfov/2)
uniform float uTime;
uniform int   uSamples;
uniform float uLight;        // global light level
uniform float uFlick;        // global flicker amount 0..1
uniform vec3  uLCol;         // light colour
uniform float uAmb;          // ambient bounce
uniform vec4  uFar;          // xyz pos, w intensity (one lonely light in the dark)
uniform vec4  uEnt;          // xyz feet pos, w = visibility
uniform float uEntYaw;
uniform float uEntGlow;      // eye/grin emission
uniform float uFog;
uniform float uSeed;
uniform float uFrame;
uniform float uNear;        // noclip near plane for walls

const float H   = 1.08;      // ceiling height (cell = 2.6 m)
const float HT  = 0.032;     // half wall thickness
const float DOORH = 0.80;
const float MAXD = 30.0;

int imod(int a, int b){ int m = a % b; return m < 0 ? m + b : m; }

uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float hsh(ivec2 c, uint salt){
  uvec2 u = uvec2(c + ivec2(32768));
  return float(pcg(u.x * 73856093u ^ pcg(u.y * 19349663u ^ salt))) * (1.0 / 4294967295.0);
}
float h1(float n){ return fract(sin(n) * 43758.5453123); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  float a = h2(i), b = h2(i+vec2(1,0)), c = h2(i+vec2(0,1)), d = h2(i+vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }

// ---------------------------------------------------------------- world layout
// row lanes: cell rows z%6==0 are long corridors along x
// column lanes: cell columns x%7==0 are long corridors along z
int edgeType(float h, bool laneSide){
  if (laneSide) return h < 0.62 ? 1 : (h < 0.86 ? 2 : 0);
  return h < 0.40 ? 0 : (h < 0.66 ? 1 : (h < 0.82 ? 2 : (h < 0.91 ? 3 : 4)));
}
int edgeX(ivec2 c){                // plane x = c.x, z in [c.y, c.y+1]
  if (imod(c.y, 6) == 0) return 0;
  int m = imod(c.x, 7);
  return edgeType(hsh(c, 11u), m == 0 || m == 1);
}
int edgeZ(ivec2 c){                // plane z = c.y, x in [c.x, c.x+1]
  if (imod(c.x, 7) == 0) return 0;
  int m = imod(c.y, 6);
  return edgeType(hsh(c, 23u), m == 0 || m == 1);
}
bool pillarAt(ivec2 c){
  int mx = imod(c.x, 7), mz = imod(c.y, 6);
  if (mx == 0 || mx == 1 || mz == 0 || mz == 1) return false;
  return hsh(c, 55u) < 0.16;
}

void boxT(vec3 mn, vec3 mx, vec3 ro, vec3 inv, inout float tb, inout vec3 nb, inout int mb, int mat){
  vec3 t0 = (mn - ro) * inv, t1 = (mx - ro) * inv;
  vec3 tn3 = min(t0, t1), tf3 = max(t0, t1);
  float tn = max(max(tn3.x, tn3.y), tn3.z);
  float tf = min(min(tf3.x, tf3.y), tf3.z);
  if (tn < tf && tn > max(uNear, 1e-4) && tn < tb){
    tb = tn; mb = mat;
    if (tn == tn3.x) nb = vec3(-sign(inv.x), 0, 0);
    else if (tn == tn3.y) nb = vec3(0, -sign(inv.y), 0);
    else nb = vec3(0, 0, -sign(inv.z));
  }
}
void seg(int ax, float e, float s0, float a, float b, float y0, float y1, vec3 ro, vec3 inv, inout float tb, inout vec3 nb, inout int mb){
  vec3 mn, mx;
  if (ax == 0){ mn = vec3(e-HT, y0, s0+a); mx = vec3(e+HT, y1, s0+b); }
  else        { mn = vec3(s0+a, y0, e-HT); mx = vec3(s0+b, y1, e+HT); }
  boxT(mn, mx, ro, inv, tb, nb, mb, 2);
}
void edgeHit(int ax, ivec2 c, vec3 ro, vec3 inv, inout float tb, inout vec3 nb, inout int mb){
  int ty = ax == 0 ? edgeX(c) : edgeZ(c);
  if (ty == 0) return;
  float e  = ax == 0 ? float(c.x) : float(c.y);
  float s0 = ax == 0 ? float(c.y) : float(c.x);
  if (ty == 1) seg(ax, e, s0, -HT, 1.0+HT, 0.0, H, ro, inv, tb, nb, mb);
  else if (ty == 2){
    seg(ax, e, s0, -HT, 0.30, 0.0, H, ro, inv, tb, nb, mb);
    seg(ax, e, s0, 0.70, 1.0+HT, 0.0, H, ro, inv, tb, nb, mb);
    seg(ax, e, s0, 0.30, 0.70, DOORH, H, ro, inv, tb, nb, mb);
  }
  else if (ty == 3) seg(ax, e, s0, -HT, 0.5, 0.0, H, ro, inv, tb, nb, mb);
  else              seg(ax, e, s0, 0.5, 1.0+HT, 0.0, H, ro, inv, tb, nb, mb);
}
void pillarHit(ivec2 c, vec3 ro, vec3 inv, inout float tb, inout vec3 nb, inout int mb){
  if (!pillarAt(c)) return;
  vec3 ctr = vec3(float(c.x), 0.0, float(c.y));
  boxT(ctr + vec3(-0.07, 0.0, -0.07), ctr + vec3(0.07, H, 0.07), ro, inv, tb, nb, mb, 2);
}

// 2D distance to wall footprints of a cell (for contact AO on floor/ceiling)
float sdSeg2(vec2 q, vec2 mn, vec2 mx){ vec2 c = 0.5*(mn+mx), h = 0.5*(mx-mn); vec2 d = abs(q-c) - h; return length(max(d,0.0)) + min(max(d.x,d.y),0.0); }
float edgeDist(int ax, ivec2 c, vec2 q){
  int ty = ax == 0 ? edgeX(c) : edgeZ(c);
  if (ty == 0) return 9.0;
  float e  = ax == 0 ? float(c.x) : float(c.y);
  float s0 = ax == 0 ? float(c.y) : float(c.x);
  vec2 ab1 = vec2(-HT, 1.0+HT), ab2 = vec2(9.0);
  if (ty == 2){ ab1 = vec2(-HT, 0.30); ab2 = vec2(0.70, 1.0+HT); }
  else if (ty == 3) ab1 = vec2(-HT, 0.5);
  else if (ty == 4) ab1 = vec2(0.5, 1.0+HT);
  float d = 9.0;
  for (int k = 0; k < 2; k++){
    vec2 ab = k == 0 ? ab1 : ab2;
    if (ab.x > 8.0) break;
    vec2 mn = ax == 0 ? vec2(e-HT, s0+ab.x) : vec2(s0+ab.x, e-HT);
    vec2 mx = ax == 0 ? vec2(e+HT, s0+ab.y) : vec2(s0+ab.y, e+HT);
    d = min(d, sdSeg2(q, mn, mx));
  }
  return d;
}
float wallDist(vec2 q){
  ivec2 c = ivec2(floor(q));
  float d = 9.0;
  d = min(d, edgeDist(0, c, q));
  d = min(d, edgeDist(0, c + ivec2(1,0), q));
  d = min(d, edgeDist(1, c, q));
  d = min(d, edgeDist(1, c + ivec2(0,1), q));
  for (int k = 0; k < 4; k++){
    ivec2 cc = c + ivec2(k & 1, k >> 1);
    if (pillarAt(cc)) d = min(d, sdSeg2(q, vec2(cc) - 0.07, vec2(cc) + 0.07));
  }
  return d;
}

// ---------------------------------------------------------------- lights
float lightOn(ivec2 c){
  float h = hsh(c, 77u);
  if (h < 0.07) return 0.0;                         // dead tube
  float I = 1.0;
  float hf = hsh(c, 91u);
  if (hf < 0.13){                                   // flickering tube
    float ft = floor(uTime * (9.0 + hf * 90.0));
    I = mix(0.15, 1.0, step(0.35, h1(ft * 1.37 + hf * 91.7)));
  }
  float gf = floor(uTime * 30.0);
  float g = mix(1.0, step(0.5, h1(gf + hf * 17.0)) * 0.85 + 0.15 * h1(gf * 3.1), uFlick);
  return I * g * (0.85 + 0.15 * h);
}

vec3 lightAt(vec3 p, vec3 n){
  vec3 acc = vec3(0.0);
  ivec2 c = ivec2(floor(p.xz));
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++){
    ivec2 cc = c + ivec2(i, j);
    float on = lightOn(cc);
    if (on <= 0.0) continue;
    vec3 lp = vec3(vec2(cc) + 0.5, H).xzy;
    lp = vec3(float(cc.x) + 0.5, H - 0.01, float(cc.y) + 0.5);
    vec3 L = lp - p; float d2 = dot(L, L); L *= inversesqrt(d2);
    float lam = max(dot(n, L), 0.0) * 0.8 + 0.2 * max(dot(n, L) * 0.5 + 0.5, 0.0);
    float face = max(L.y, 0.0);                     // panel emits downward
    acc += on * lam * (0.3 + 0.7 * face) / (1.0 + 7.0 * d2);
  }
  acc *= uLight;
  vec3 col = acc * uLCol * 1.6;
  if (uFar.w > 0.0){
    vec3 L = uFar.xyz - p; float d2 = dot(L, L); L *= inversesqrt(d2);
    col += uFar.w * vec3(1.0, 0.93, 0.7) * (0.25 + 0.75 * max(dot(n, L), 0.0)) * (0.3 + 0.7 * max(L.y, 0.0)) * 2.2 / (1.0 + 3.0 * d2 * d2);
  }
  col += uAmb * uLight * uLCol * 0.33;
  return col;
}

// ---------------------------------------------------------------- materials
vec3 carpet(vec2 q, float fw){
  float k = clamp(1.0 - fw * 60.0, 0.0, 1.0);
  float fib = mix(0.5, vnoise(q * 160.0), k);
  float mid = vnoise(q * 18.0);
  float st  = fbm(q * 1.6 + 3.0);
  vec3 c = vec3(0.46, 0.37, 0.18) * (0.82 + 0.36 * fib) * (0.9 + 0.2 * mid);
  c *= mix(1.0, 0.62, smoothstep(0.52, 0.72, st));           // damp patches
  c = mix(c, c * vec3(0.9, 0.85, 0.7), smoothstep(0.4, 0.6, fbm(q * 0.4)));
  return c;
}
vec3 wallpaper(vec2 q, float fw){
  float k = clamp(1.0 - fw * 30.0, 0.0, 1.0);
  vec3 base = vec3(0.80, 0.69, 0.36);
  float s = 0.5 + 0.5 * cos(q.x * 6.2831 * 13.0);
  float stripe = mix(1.0, mix(0.93, 1.0, smoothstep(0.2, 0.8, s)), k);
  vec2 g = vec2(q.x * 26.0, q.y * 13.0);
  float dia = min(abs(fract(g.x + g.y) - 0.5), abs(fract(g.x - g.y) - 0.5));
  float motif = mix(1.0, mix(0.93, 1.0, smoothstep(0.0, 0.06, dia)), k * step(0.5, fract(q.x * 6.5)));
  vec3 c = base * stripe * motif;
  float stain = fbm(vec2(q.x * 1.7, q.y * 3.5) + 11.0) + (0.32 - q.y) * 0.9;
  c *= mix(vec3(1.0), vec3(0.78, 0.68, 0.48), smoothstep(0.55, 0.85, stain));
  float drip = vnoise(vec2(q.x * 9.0, 0.0)) * smoothstep(0.75, 0.2, q.y);
  c *= 1.0 - 0.12 * smoothstep(0.6, 0.9, drip);
  c *= 0.94 + 0.06 * vnoise(q * 40.0) * k;
  c *= mix(vec3(0.86, 0.84, 0.8), vec3(1.0), smoothstep(0.0, 0.9, q.y));
  c *= 0.9 + 0.2 * fbm(q * vec2(0.35, 0.8) + 4.0);
  if (q.y < 0.045) c = vec3(0.42, 0.33, 0.17) * (0.9 + 0.1 * vnoise(q * 50.0));
  return c;
}
vec3 ceilTile(vec2 q, float fw){
  vec2 g = q * 4.0;                                  // 0.25-unit tiles
  vec2 f = abs(fract(g) - 0.5);
  float line = smoothstep(0.485, 0.497, max(f.x, f.y));
  float k = clamp(1.0 - fw * 40.0, 0.0, 1.0);
  vec3 c = vec3(0.86, 0.80, 0.58) * (0.9 + 0.1 * mix(0.5, vnoise(q * 90.0), k));
  float th = hsh(ivec2(floor(g)), 5u);
  if (th < 0.07) c *= mix(vec3(1.0), vec3(0.72, 0.6, 0.38), smoothstep(0.2, 0.7, vnoise(q * 9.0)));
  if (th > 0.985) c *= 0.55;                         // missing / dark tile
  c = mix(c, vec3(0.42, 0.37, 0.25), line * mix(0.4, 1.0, k));
  return c;
}

// ---------------------------------------------------------------- entity
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float sdCap(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0); return length(pa - ba*h) - r; }
float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5*(b-a)/k, 0.0, 1.0); return mix(b, a, h) - k*h*(1.0-h); }
float sdEll(vec3 p, vec3 r){ float k0 = length(p/r), k1 = length(p/(r*r)); return k0*(k0-1.0)/k1; }
vec3 entLocal(vec3 p){
  vec3 q = p - uEnt.xyz;
  q.xz = rot2(uEntYaw) * q.xz;
  return q;                                          // +z = facing direction
}
float sdEnt(vec3 q){
  float sway = sin(uTime * 1.3) * 0.006;
  q.x -= sway * q.y;
  vec3 hq = q - vec3(0.0, 0.905, 0.035);
  float d = sdEll(hq, vec3(0.062, 0.078, 0.066));
  d = smin(d, sdCap(q, vec3(0, 0.80, 0.02), vec3(0, 0.86, 0.03), 0.02), 0.03);
  d = smin(d, sdCap(q, vec3(0, 0.50, 0.0), vec3(0, 0.76, 0.015), 0.058), 0.05);
  d = smin(d, sdCap(q, vec3(-0.085, 0.75, 0.01), vec3(0.085, 0.75, 0.01), 0.028), 0.04);
  for (int s = 0; s < 2; s++){
    float sx = s == 0 ? -1.0 : 1.0;
    d = smin(d, sdCap(q, vec3(0.092*sx, 0.745, 0.01), vec3(0.118*sx, 0.47, 0.03), 0.02), 0.02);
    d = smin(d, sdCap(q, vec3(0.118*sx, 0.47, 0.03), vec3(0.108*sx, 0.17, 0.06), 0.016), 0.015);
    d = smin(d, sdCap(q, vec3(0.108*sx, 0.17, 0.06), vec3(0.10*sx, 0.10, 0.085), 0.007), 0.01);
    d = smin(d, sdCap(q, vec3(0.036*sx, 0.50, 0.0), vec3(0.046*sx, 0.26, 0.012), 0.027), 0.03);
    d = smin(d, sdCap(q, vec3(0.046*sx, 0.26, 0.012), vec3(0.05*sx, 0.012, 0.0), 0.02), 0.02);
  }
  return d;
}
// emission mask on head front: two eyes + a far-too-wide grin
float faceGlow(vec3 q){
  vec3 hq = q - vec3(0.0, 0.905, 0.035);
  if (hq.z < 0.0) return 0.0;
  vec2 f = hq.xy;
  float e = 0.0;
  for (int s = 0; s < 2; s++){
    float sx = s == 0 ? -1.0 : 1.0;
    vec2 d = f - vec2(0.024 * sx, 0.020);
    float a = -0.38 * sx;
    d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d;
    float r = length(d * vec2(1.0, 2.6));
    e += smoothstep(0.0105, 0.0065, r) * (0.75 + 0.25 * smoothstep(0.006, 0.0, r));
  }
  float my = -0.024 + 2.9 * f.x * f.x;
  float halfW = 0.058;
  float th = mix(0.0085, 0.0015, smoothstep(0.0, halfW, abs(f.x)));
  float ty = (f.y - my) / th;
  float band = smoothstep(1.15, 0.85, abs(ty)) * smoothstep(halfW, halfW - 0.006, abs(f.x));
  float saw = abs(fract(f.x * 115.0) - 0.5) * 2.0;
  float zig = (saw - 0.5) * 1.3;
  float gap = smoothstep(0.16, 0.34, abs(ty - zig));
  float teeth = band * gap * (0.8 + 0.2 * saw);
  e += teeth;
  return e;
}

// ---------------------------------------------------------------- trace one ray
vec3 trace(vec3 ro, vec3 rd, float fwPerT){
  vec3 inv = 1.0 / (rd + vec3(1e-7) * sign(rd + 1e-12));
  float tPlane = rd.y < 0.0 ? -ro.y / rd.y : (H - ro.y) / max(rd.y, 1e-6);
  float tMax = min(tPlane, MAXD);
  float tb = tMax; vec3 nb = vec3(0.0); int mb = rd.y < 0.0 ? 0 : 1;

  vec2 ro2 = ro.xz, rd2 = rd.xz;
  ivec2 cell = ivec2(floor(ro2));
  vec2 dT = abs(1.0 / (rd2 + 1e-9));
  ivec2 st = ivec2(sign(rd2));
  vec2 sT = (sign(rd2) * (vec2(cell) - ro2) + sign(rd2) * 0.5 + 0.5) * dT;
  for (int i = 0; i < 44; i++){
    edgeHit(0, cell, ro, inv, tb, nb, mb);
    edgeHit(0, cell + ivec2(1, 0), ro, inv, tb, nb, mb);
    edgeHit(1, cell, ro, inv, tb, nb, mb);
    edgeHit(1, cell + ivec2(0, 1), ro, inv, tb, nb, mb);
    pillarHit(cell, ro, inv, tb, nb, mb);
    pillarHit(cell + ivec2(1, 0), ro, inv, tb, nb, mb);
    pillarHit(cell + ivec2(0, 1), ro, inv, tb, nb, mb);
    pillarHit(cell + ivec2(1, 1), ro, inv, tb, nb, mb);
    float tExit = min(sT.x, sT.y);
    if (tb <= tExit || tExit > tMax) break;
    if (sT.x < sT.y){ sT.x += dT.x; cell.x += st.x; } else { sT.y += dT.y; cell.y += st.y; }
  }

  // entity
  vec3 entCol = vec3(0.0); bool entHit = false; float glowAdd = 0.0;
  if (uEnt.w > 0.0){
    vec3 bmn = uEnt.xyz + vec3(-0.25, 0.0, -0.25), bmx = uEnt.xyz + vec3(0.25, 1.02, 0.25);
    vec3 t0 = (bmn - ro) * inv, t1 = (bmx - ro) * inv;
    vec3 a = min(t0, t1), b = max(t0, t1);
    float tn = max(max(a.x, a.y), max(a.z, 0.0)), tf = min(min(b.x, b.y), b.z);
    if (tn < tf && tn < tb){
      float t = tn;
      for (int i = 0; i < 64; i++){
        vec3 q = entLocal(ro + rd * t);
        float d = sdEnt(q);
        if (d < 0.0008 * (1.0 + t)){ entHit = true; break; }
        t += d * 0.9;
        if (t > min(tf, tb)) break;
      }
      if (entHit){
        tb = t; mb = 4;
        vec3 q = entLocal(ro + rd * t);
        vec2 e = vec2(0.002, 0.0);
        vec3 nq = normalize(vec3(sdEnt(q+e.xyy)-sdEnt(q-e.xyy), sdEnt(q+e.yxy)-sdEnt(q-e.yxy), sdEnt(q+e.yyx)-sdEnt(q-e.yyx)));
        float fg = faceGlow(q);
        vec3 pw = ro + rd * t;
        vec3 rdl = rd; rdl.xz = rot2(uEntYaw) * rdl.xz;
        vec3 lit = lightAt(pw + vec3(0.0, 0.05, 0.0), vec3(0.0, 1.0, 0.0));
        float rim = pow(1.0 - abs(dot(nq, -rdl)), 3.0);
        float dif = 0.35 + 0.65 * max(nq.y, 0.0);
        entCol = vec3(0.006, 0.0055, 0.005) + lit * (0.03 * dif + 0.12 * rim);
        entCol += fg * uEntGlow * vec3(1.0, 0.97, 0.88);
      }
    }
    // halo around eyes (visible in the dark from far away)
    vec3 fwdE = vec3(sin(-uEntYaw), 0.0, cos(-uEntYaw));
    for (int s = 0; s < 2; s++){
      vec3 eyeL = vec3(s == 0 ? -0.023 : 0.023, 0.923, 0.10);
      vec2 xz = rot2(-uEntYaw) * eyeL.xz;
      vec3 ep = uEnt.xyz + vec3(xz.x, eyeL.y, xz.y);
      float tc = max(dot(ep - ro, rd), 0.0);
      if (tc < tb + 0.05){
        float d = length(ro + rd * tc - ep);
        float facing = max(dot(normalize(ro - ep), fwdE), 0.0);
        float sg = 0.00012 * (1.0 + tc * 0.35);
        glowAdd += (exp(-d * d / sg) * 0.9 + 0.025 * exp(-d * 40.0)) * facing * smoothstep(0.8, 3.0, tc);
      }
    }
  }

  vec3 p = ro + rd * tb;
  vec3 col;
  float fw = fwPerT * tb;                            // pixel footprint
  if (tb >= MAXD - 1e-3 && mb != 4){
    col = vec3(0.0);
  } else if (mb == 4){
    col = entCol;
  } else if (mb == 0){                               // floor
    vec3 n = vec3(0, 1, 0);
    float wd = wallDist(p.xz);
    float ao = mix(0.42, 1.0, smoothstep(0.0, 0.22, wd)) * mix(0.75, 1.0, smoothstep(0.0, 0.06, wd));
    col = carpet(p.xz, fw / max(abs(rd.y), 0.05)) * lightAt(p, n) * ao;
  } else if (mb == 1){                               // ceiling
    vec2 lc = p.xz - (floor(p.xz) + 0.5);
    ivec2 c = ivec2(floor(p.xz));
    if (abs(lc.x) < 0.19 && abs(lc.y) < 0.095){
      float on = lightOn(c) * uLight;
      vec2 g = abs(fract(lc * vec2(10.0, 20.0)) - 0.5);
      float grid = mix(0.86, 1.0, smoothstep(0.42, 0.3, max(g.x, g.y)));
      float edge = smoothstep(0.19, 0.17, abs(lc.x)) * smoothstep(0.095, 0.075, abs(lc.y));
      vec3 offC = vec3(0.30, 0.29, 0.25) * (uLight * 0.9 + 0.02);
      col = mix(offC, uLCol * 7.5 * grid, on * edge);
      col = mix(vec3(0.55, 0.52, 0.42) * (uLight * 0.9 + 0.02), col, edge);
      if (uFar.w > 0.0 && length(vec2(float(c.x)+0.5, float(c.y)+0.5) - uFar.xz) < 0.1) col = vec3(1.0, 0.94, 0.75) * 7.5 * uFar.w * grid;
    } else {
      vec3 n = vec3(0, -1, 0);
      float wd = wallDist(p.xz);
      float ao = mix(0.5, 1.0, smoothstep(0.0, 0.2, wd));
      vec3 L = lightAt(p, n) + uLight * uLCol * 0.25;
      float nearL = exp(-dot(lc * vec2(2.5, 4.0), lc * vec2(2.5, 4.0)) * 6.0) * lightOn(c) * uLight;
      col = ceilTile(p.xz, fw / max(abs(rd.y), 0.05)) * (L * 0.8 + nearL * uLCol * 0.7) * ao;
    }
  } else {                                           // wall
    vec2 q = abs(nb.x) > 0.5 ? vec2(p.z, p.y) : vec2(p.x, p.y);
    float ao = mix(0.55, 1.0, smoothstep(0.0, 0.12, p.y)) * mix(0.7, 1.0, smoothstep(0.0, 0.09, H - p.y));
    col = wallpaper(q, fw / max(abs(dot(rd, nb)), 0.08)) * lightAt(p + nb * 0.01, nb) * ao;
  }

  // haze
  vec3 fogC = (uLCol * vec3(0.55, 0.47, 0.25) * uLight * 0.95) + uFar.w * vec3(0.02, 0.018, 0.01);
  float fogA = 1.0 - exp(-tb * uFog);
  col = mix(col, fogC, fogA);
  col += glowAdd * uEntGlow * vec3(1.0, 0.95, 0.8) * uEnt.w;
  return col;
}

void main(){
  vec2 px = gl_FragCoord.xy;
  vec3 acc = vec3(0.0);
  float aspect = uRes.x / uRes.y;
  float hp = h2(px * 0.731 + uFrame * 0.117);
  for (int s = 0; s < 16; s++){
    if (s >= uSamples) break;
    float fs = float(s);
    vec2 j = fract(vec2(0.7548777, 0.5698403) * (fs + 1.0) + vec2(hp, h2(px.yx + fs)));
    float tau = (fs + hp) / float(uSamples);
    vec2 uv = ((px + j - 0.5 * uRes) / uRes.y) * 2.0;
    vec3 ro = mix(uP0, uP1, tau);
    vec3 fwd = normalize(mix(uF0, uF1, tau));
    vec3 up0 = normalize(mix(uU0, uU1, tau));
    vec3 rt = normalize(cross(fwd, up0));
    vec3 up = cross(rt, fwd);
    float th = mix(uT0, uT1, tau);
    vec3 rd = normalize(fwd + (uv.x * rt + uv.y * up) * th);
    float fwPerT = 2.0 * th / uRes.y;
    acc += trace(ro, rd, fwPerT);
  }
  fragColor = vec4(acc / float(uSamples), 1.0);
}
