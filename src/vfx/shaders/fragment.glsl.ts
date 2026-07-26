// Mega fragment shader: composites the live webcam feed with up to two
// independent, hand-driven VFX overlays (one per tracked hand). Each hand
// carries its own effect type, 2D anchor, in-plane rotation, apparent scale
// (distance-to-camera), pinch intensity and 3D "facing" factor (palm vs back
// vs edge-on), all of which warp the mask shape and the effect parameters so
// the overlay visually tracks the hand's full 3D pose.

export const fragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform sampler2D uVideo;
uniform float uTime;
uniform float uAspect;   // video width / height
uniform bool  uMirror;

// Per-hand state, fixed-size arrays (slot 0 / slot 1).
uniform float uEffect[2];    // 0=none 1=red 2=glitch 3=chroma 4=hologram
uniform vec2  uCenter[2];    // normalized UV, y-down (image space)
uniform float uRotation[2];  // radians
uniform float uScale[2];     // overlay radius scale
uniform float uIntensity[2]; // 0..1 pinch tightness
uniform float uFacing[2];    // -1..1 back/edge/palm
uniform float uFade[2];      // 0..1 activation fade

// ---------- utility ----------
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float hash1(float n) {
  return fract(sin(n) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

vec2 aspectCorrect(vec2 v) {
  return vec2(v.x * uAspect, v.y);
}

// Builds an oriented, perspective-squashed mask + local coords for hand i.
// localOut.xy = rotated local coords (aspect-correct, radius-normalized)
void handLocal(vec2 uv, vec2 center, float rotation, float scale, float facing,
               out vec2 local, out float mask) {
  vec2 d = aspectCorrect(uv - center);
  float s = sin(-rotation);
  float c = cos(-rotation);
  vec2 rotated = vec2(d.x * c - d.y * s, d.x * s + d.y * c);

  // Edge-on hands (facing ~ 0) project as a thin sliver along their local
  // x-axis; palm/back facing (|facing| ~ 1) shows full roundness.
  float widthFactor = mix(0.32, 1.0, abs(facing));
  float radius = max(scale, 0.001);
  vec2 norm = vec2(rotated.x / (radius * widthFactor), rotated.y / radius);

  local = norm;
  float dist = length(norm);
  mask = 1.0 - smoothstep(0.55, 1.0, dist);
}

vec3 sampleVideo(vec2 uv) {
  vec2 c = clamp(uv, vec2(0.0), vec2(1.0));
  return texture2D(uVideo, c).rgb;
}

// ---------- effect implementations ----------
// Each returns the *fully composited* color given the base (already possibly
// modified by earlier effects) color, local coords, mask and hand params.

vec3 effectRedVeil(vec3 base, vec2 uv, vec2 local, float mask, float intensity, float t) {
  float pulse = 0.85 + 0.15 * sin(t * 3.2 + local.x * 2.0);
  vec3 red = vec3(0.85, 0.03, 0.08);
  float glow = smoothstep(1.0, 0.0, length(local)) ;
  vec3 tinted = mix(base, red, clamp(mask * intensity * 0.7 * pulse, 0.0, 1.0));
  tinted += red * glow * intensity * 0.18 * mask;
  return tinted;
}

vec3 effectGlitch(vec3 base, vec2 uv, vec2 local, float mask, float intensity, float t) {
  float amt = intensity * mask;
  if (amt < 0.001) return base;

  float blockCount = 26.0;
  float blockY = floor(uv.y * blockCount) / blockCount;
  float seed = floor(t * 12.0);
  float lineNoise = hash(vec2(blockY * 91.0, seed));
  float jitter = (lineNoise - 0.5) * 0.09 * amt * (0.4 + 0.6 * step(0.72, hash(vec2(seed, blockY))));

  vec2 uvR = clamp(uv + vec2(jitter + 0.006 * amt, 0.0), 0.0, 1.0);
  vec2 uvG = clamp(uv + vec2(jitter, 0.0), 0.0, 1.0);
  vec2 uvB = clamp(uv + vec2(jitter - 0.006 * amt, 0.0), 0.0, 1.0);

  vec3 glitched;
  glitched.r = texture2D(uVideo, uvR).r;
  glitched.g = texture2D(uVideo, uvG).g;
  glitched.b = texture2D(uVideo, uvB).b;

  // Occasional full-block flicker to solid noise color.
  float flicker = step(0.965, hash(vec2(seed * 3.1, blockY * 17.0)));
  vec3 flickColor = vec3(hash(vec2(seed, 1.0)), hash(vec2(seed, 2.0)), hash(vec2(seed, 3.0)));
  glitched = mix(glitched, flickColor, flicker * amt * 0.5);

  // Fine scanline darkening for a broken-signal feel.
  float scan = 0.92 + 0.08 * sin(uv.y * 700.0);
  glitched *= scan;

  return mix(base, glitched, clamp(mask, 0.0, 1.0));
}

vec3 effectChroma(vec3 base, vec2 uv, vec2 local, float mask, float intensity, float t) {
  float amt = intensity * mask;
  if (amt < 0.001) return base;

  vec2 dir = length(local) > 0.0001 ? normalize(local) : vec2(1.0, 0.0);
  float wobble = 0.5 + 0.5 * sin(t * 4.0 + length(local) * 6.0);
  float maxOff = 0.028 * amt * (0.6 + 0.4 * wobble);
  vec2 offset = dir * maxOff / vec2(uAspect, 1.0);

  float r = texture2D(uVideo, clamp(uv - offset, 0.0, 1.0)).r;
  float g = texture2D(uVideo, clamp(uv, 0.0, 1.0)).g;
  float b = texture2D(uVideo, clamp(uv + offset, 0.0, 1.0)).b;
  vec3 split = vec3(r, g, b);

  // subtle digital tear lines radiating with distance
  float tear = step(0.985, hash(vec2(floor(local.y * 40.0), floor(t * 10.0))));
  split += tear * amt * 0.4;

  return mix(base, split, clamp(mask, 0.0, 1.0));
}

vec3 effectHologram(vec3 base, vec2 uv, vec2 local, float mask, float intensity, float t) {
  float amt = intensity;
  if (mask < 0.001) return base;

  // Scanlines travel along the hand's own local Y axis so they rotate/tilt
  // naturally with the hand.
  float scan = sin(local.y * 46.0 - t * 5.0) * 0.5 + 0.5;
  scan = pow(scan, 2.0);

  float flicker = 0.9 + 0.1 * noise(vec2(t * 6.0, local.x * 3.0));

  vec3 cyan = vec3(0.1, 0.95, 1.0);
  vec3 magenta = vec3(1.0, 0.15, 0.85);
  vec3 neon = mix(cyan, magenta, 0.5 + 0.5 * sin(local.x * 3.0 + t * 1.5));

  float edge = smoothstep(0.55, 1.0, length(local));
  float rim = (1.0 - edge) * edge * 4.0; // ring near the mask boundary

  vec3 mono = vec3(dot(base, vec3(0.299, 0.587, 0.114)));
  vec3 tinted = mix(mono, neon, 0.65);
  vec3 holo = tinted + neon * scan * 0.35 * flicker + neon * rim * 1.4;

  float a = clamp(mask * amt * (0.55 + 0.45 * flicker), 0.0, 1.0);
  vec3 result = mix(base, holo, a);
  result += neon * rim * amt * mask * 0.5;
  return result;
}

vec3 applyEffect(int effect, vec3 base, vec2 uv, vec2 local, float mask, float intensity, float t) {
  if (effect == 1) return effectRedVeil(base, uv, local, mask, intensity, t);
  if (effect == 2) return effectGlitch(base, uv, local, mask, intensity, t);
  if (effect == 3) return effectChroma(base, uv, local, mask, intensity, t);
  if (effect == 4) return effectHologram(base, uv, local, mask, intensity, t);
  return base;
}

void main() {
  vec2 uv = vUv;
  if (uMirror) uv.x = 1.0 - uv.x;

  vec3 color = sampleVideo(uv);

  for (int i = 0; i < 2; i++) {
    float fade = uFade[i];
    int effect = int(uEffect[i] + 0.5);
    if (fade < 0.005 || effect == 0) continue;

    vec2 center = uCenter[i];
    if (uMirror) center.x = 1.0 - center.x;
    float rotation = uMirror ? -uRotation[i] : uRotation[i];

    vec2 local;
    float mask;
    handLocal(uv, center, rotation, uScale[i], uFacing[i], local, mask);
    mask *= fade;

    vec3 fx = applyEffect(effect, color, uv, local, mask, uIntensity[i], uTime);
    color = fx;
  }

  gl_FragColor = vec4(color, 1.0);
}
`;
