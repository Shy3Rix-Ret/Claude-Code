#version 300 es
// Edit post stack: punch zoom, shake, roll, glitch slices, VHS, chromatic aberration,
// radial zoom blur, mip bloom, filmic grade, text layer with RGB split, grain.
precision highp float;
out vec4 fragColor;
uniform sampler2D uScene;
uniform sampler2D uText;
uniform vec2  uRes;
uniform float uTime, uFrame;
uniform float uZoom, uRoll;
uniform vec2  uShake;
uniform float uCA, uGlitch, uFlash, uInvert, uVHS, uGrain, uRB, uExposure, uSat, uContrast;
uniform float uBlack, uMirror, uTextCA, uBloom, uStatic, uTrack, uVignette;
uniform vec3  uTint;
uniform vec3  uFlashCol;
uniform float uTextGlitch;
uniform float uTextInv;

float hash(float n){ return fract(sin(n) * 43758.5453123); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 aces(vec3 x){ const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0); }

vec3 sceneAt(vec2 uv){ return texture(uScene, uv).rgb; }

vec3 sampleCA(vec2 suv, vec2 dir, float ca){
  float r = sceneAt(suv + dir * ca).r;
  float g = sceneAt(suv).g;
  float b = sceneAt(suv - dir * ca).b;
  return vec3(r, g, b);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  float fr = floor(uFrame);

  // --- glitch slices (horizontal displacement bands)
  vec2 guv = uv;
  float bandN = 18.0 + 30.0 * hash(fr * 1.3);
  float band = floor(uv.y * bandN);
  float gb = hash(band * 7.13 + fr * 3.77);
  float gshift = 0.0;
  if (gb < uGlitch * 0.55) gshift = (hash(band * 3.1 + fr) - 0.5) * 0.22 * uGlitch;
  guv.x += gshift;
  // VHS wobble + line jitter
  guv.x += uVHS * (0.0012 * sin(uv.y * 220.0 + uTime * 23.0) + 0.0016 * (hash(floor(uv.y * 480.0) + fr * 31.0) - 0.5));
  // tracking band
  float tb = fract(uTime * 0.23 + 0.3);
  float tbd = exp(-pow((uv.y - tb) * 28.0, 2.0)) * uTrack;
  guv.x += tbd * 0.02 * (hash(floor(uv.y * 300.0) + fr) - 0.5);

  vec2 p = guv - 0.5; p.x *= asp;
  float cr = cos(uRoll), sr = sin(uRoll);
  p = mat2(cr, sr, -sr, cr) * p;
  p /= uZoom;
  p += uShake;
  if (uMirror > 0.5) { p.x = abs(p.x); }
  if (uMirror > 1.5) { p.y = abs(p.y + 0.0) ; }
  float r2 = dot(p, p);
  p *= 1.0 + 0.045 * r2;                             // camcorder barrel
  vec2 suv = vec2(p.x / asp, p.y) + 0.5;

  vec2 dir = (suv - 0.5);
  float ca = uCA * (0.35 + 1.6 * length(dir));
  vec3 col;
  if (uRB > 0.001){
    col = vec3(0.0); float wsum = 0.0;
    for (int i = 0; i < 14; i++){
      float k = float(i) / 13.0;
      float w = 1.0 - k * 0.6;
      vec2 su = 0.5 + dir * (1.0 - uRB * k * 0.22);
      col += sampleCA(su, dir, ca) * w; wsum += w;
    }
    col /= wsum;
  } else {
    col = sampleCA(suv, dir, ca);
  }
  // mip bloom
  vec3 bl = textureLod(uScene, suv, 2.5).rgb * 0.25 + textureLod(uScene, suv, 4.0).rgb * 0.35
          + textureLod(uScene, suv, 5.5).rgb * 0.3 + textureLod(uScene, suv, 7.0).rgb * 0.25;
  col += max(bl - 0.45, 0.0) * uBloom + bl * 0.06 * uBloom;
  // out-of-frame fill (from shake / roll)
  if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) col *= 0.0;

  col *= uExposure;
  col = aces(col);
  // grade: lifted blacks, warm highlights, green-ish shadows (camcorder)
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, uSat);
  col = (col - 0.5) * uContrast + 0.5;
  col = col * uTint;
  col += vec3(0.018, 0.02, 0.012) * (1.0 - l);
  col = clamp(col, 0.0, 1.0);

  // VHS chroma bleed
  if (uVHS > 0.0){
    vec3 yiq = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312) * col;
    yiq.yz *= 1.0 - 0.12 * uVHS;
    col = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703) * yiq;
  }

  col = mix(col, 1.0 - col, uInvert);
  col = mix(col, uFlashCol, clamp(uFlash, 0.0, 1.0));
  // --- text layer (premultiplied), with its own RGB split and slice glitch
  vec2 tuv = uv;
  tuv = (tuv - 0.5) / mix(1.0, uZoom, 0.35) + 0.5 + uShake * vec2(1.0 / asp, 1.0) * 0.5;
  float tg = 0.0;
  if (uTextGlitch > 0.0){
    float tband = floor(uv.y * 60.0);
    if (hash(tband * 1.7 + fr * 5.1) < uTextGlitch * 0.5) tg = (hash(tband + fr * 2.3) - 0.5) * 0.12 * uTextGlitch;
  }
  tuv.x += tg;
  float tca = uTextCA;
  vec4 tR = texture(uText, tuv + vec2(tca, 0.0));
  vec4 tG = texture(uText, tuv);
  vec4 tB = texture(uText, tuv - vec2(tca, 0.0));
  vec3 trgb = vec3(tR.r, tG.g, tB.b);
  float ta = max(max(tR.a, tG.a), tB.a);
  col = col * (1.0 - ta) + trgb * (1.0 - uTextInv);

  // static / noise
  float n = hash2(uv * uRes + fr * 17.31);
  col = mix(col, vec3(n), uStatic);
  col += (n - 0.5) * uGrain;
  // scanlines
  col *= 1.0 - 0.06 * uVHS * (0.5 + 0.5 * sin(gl_FragCoord.y * 3.14159 * 0.5));
  col += tbd * 0.25 * (n - 0.3);
  // vignette
  vec2 vq = uv - 0.5;
  col *= 1.0 - uVignette * smoothstep(0.25, 0.85, length(vq * vec2(asp * 1.2, 1.0)));
  col *= 1.0 - uBlack;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
