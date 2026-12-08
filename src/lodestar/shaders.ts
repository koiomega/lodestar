// Lodestar GLSL. Written in GLSL ES 1.0 style; three.js upgrades it for WebGL2.

export const NOISE = /* glsl */ `
vec4 ls_permute(vec4 x){ return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 ls_taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
// Simplex noise, Ashima Arts / Stefan Gustavson (MIT).
float snoise(vec3 v){
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + 2.0 * C.xxx;
  vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = ls_permute(ls_permute(ls_permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = ls_taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float hash13(vec3 p3){ p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 hash33(vec3 p3){ p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
vec3 flow3(vec3 p){ return vec3(snoise(p), snoise(p + vec3(31.4, -12.7, 7.1)), snoise(p + vec3(-71.2, 44.9, 19.3))); }
`;

// Analytic sky shared by the dome and the ocean's reflections.
// The horizon swings from gold toward the sun to dusk mauve away from it, the
// blue of the upper sky is added rather than blended (so the transition passes
// through rose and lavender, never mud), and a Belt of Venus rides opposite.
export const SKY = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uHorizonAway;
uniform vec3 uBelt;
uniform vec3 uNadir;
uniform float uSunPower;
uniform float uHaze;
vec3 skyRadiance(vec3 d){
  float h = d.y;
  float hp = max(h, 0.0);
  vec2 flat_ = d.xz;
  vec2 sunFlat = uSunDir.xz;
  float az = dot(flat_, sunFlat) * inversesqrt(max(dot(flat_, flat_) * dot(sunFlat, sunFlat), 1e-8));
  float toward = smoothstep(-0.7, 1.0, az);
  vec3 horizon = mix(uHorizonAway, uHorizon, toward * toward);
  float band = exp(-hp * mix(5.0, 3.2, toward * toward));
  vec3 col = horizon * band + uZenith * (1.0 + 0.7 * (1.0 - hp)) * (1.0 - 0.55 * band);
  col += uBelt * (1.0 - toward) * exp(-pow((hp - 0.11) / 0.075, 2.0));
  col = mix(col, uNadir, smoothstep(0.0, -0.32, h));
  float mu = max(dot(d, uSunDir), 0.0);
  col += uSunColor * uSunPower * (0.06 * pow(mu, 3.0) + 0.3 * pow(mu, 24.0) + 0.55 * pow(mu, 1600.0));
  col += horizon * uHaze * exp(-abs(h) * 16.0);
  return col;
}
// The disc itself: crisp, limb-darkened, squashed a little by refraction when low.
vec3 sunDisk(vec3 d){
  vec3 s = uSunDir;
  vec3 r = normalize(cross(s, vec3(0.0, 1.0, 0.0)));
  vec3 u = cross(r, s);
  if (dot(d, s) < 0.99) return vec3(0.0);
  vec2 q = vec2(dot(d, r), dot(d, u) / mix(0.84, 1.0, smoothstep(0.02, 0.2, s.y)));
  float rad = length(q) / 0.0128;
  float disk = 1.0 - smoothstep(0.9, 1.0, rad);
  float limb = 1.0 - 0.5 * (1.0 - sqrt(max(1.0 - rad * rad, 0.0)));
  vec3 tint = mix(uSunColor * vec3(1.0, 0.66, 0.38), uSunColor, smoothstep(0.03, 0.3, s.y));
  return tint * uSunPower * 11.0 * disk * limb;
}
`;

// The dome's light in any direction: the sky, or, out among the stars before
// the descent to the Gulf, open space with no horizon at all (uSpace), with
// stars and the nebula's glow. Needs NOISE and SKY, and uTime declared first.
const DOME_GLOW = /* glsl */ `
uniform float uSpace;
uniform float uStars;
uniform float uNebula;
// Deep space: the same in every direction, faintly mottled.
vec3 spaceRadiance(vec3 d){
  float n = snoise(d * 1.6) * 0.5 + 0.5;
  return mix(vec3(0.0035, 0.004, 0.012), vec3(0.011, 0.012, 0.034), n * n);
}
vec3 nebulaGlow(vec3 d){
  if (uNebula <= 0.001) return vec3(0.0);
  float n = snoise(d * 2.2 + vec3(0.0, 0.0, uTime * 0.01)) * 0.5 + snoise(d * 5.1 - uTime * 0.012) * 0.25;
  float band = exp(-pow((d.y - 0.18 + 0.25 * d.x) * 2.2, 2.0));
  return mix(vec3(0.16, 0.05, 0.42), vec3(0.02, 0.22, 0.42), smoothstep(-0.4, 0.6, n)) * max(n + 0.35, 0.0) * band * uNebula * 0.55;
}
`;
const DOME = /* glsl */ `
${DOME_GLOW}
vec3 starField(vec3 d){
  vec3 p = d * 260.0;
  vec3 cell = floor(p);
  float h = hash13(cell);
  if (h < 0.9962) return vec3(0.0);
  vec3 jitter = hash33(cell) - 0.5;
  float dist = length(fract(p) - 0.5 - jitter * 0.55);
  float twinkle = 0.55 + 0.45 * sin(uTime * (1.5 + h * 3.0) + h * 91.0);
  float core = smoothstep(0.16, 0.0, dist);
  vec3 tint = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.86, 0.7), fract(h * 37.0));
  return tint * core * twinkle * (0.6 + 2.4 * fract(h * 113.0));
}
// Stars show only above the horizon, except out in space, where they are everywhere.
vec3 domeStars(vec3 d){
  if (uStars <= 0.001) return vec3(0.0);
  return starField(d) * uStars * mix(smoothstep(-0.02, 0.12, d.y), 1.0, uSpace);
}
// The sky, or open space before the descent (each worked out only when it shows).
vec3 skyOrSpace(vec3 d){
  if (uSpace <= 0.001) return skyRadiance(d);
  if (uSpace >= 0.999) return spaceRadiance(d);
  return mix(skyRadiance(d), spaceRadiance(d), uSpace);
}
vec3 domeRadiance(vec3 d){
  return skyOrSpace(d) + domeStars(d) + nebulaGlow(d);
}
`;

// The swell: direction (unit), wavelength, amplitude. Exported because the
// engine samples the same surface to keep the camera clear of the water.
const WIND = 0.35;
export const WAVE_TABLE: [number, number, number, number][] = ([
  [0, 58, 0.55], [0.49, 37, 0.38], [-0.58, 23, 0.24], [0.91, 14.5, 0.15],
  [-0.24, 9.2, 0.095], [1.24, 6.1, 0.062], [-1.01, 4, 0.04], [0.16, 2.6, 0.026],
] as const).map(([angle, length, amp]) => [Math.cos(WIND + angle), Math.sin(WIND + angle), length, amp]);

// Wind ripples drawn per pixel on top of the swell: direction offset, wavelength, slope.
const RIPPLE_TABLE = [
  [0.1, 2.6, 0.085], [-0.55, 2.05, 0.08], [0.75, 1.7, 0.075], [-0.2, 1.38, 0.08],
  [0.42, 1.1, 0.075], [-0.95, 0.92, 0.07], [1.15, 0.78, 0.065], [-0.35, 0.64, 0.07],
  [0.6, 0.53, 0.065], [-0.7, 0.44, 0.06], [0.25, 0.37, 0.06], [-1.25, 0.31, 0.055],
].map(([angle, length, slope]) => [Math.cos(WIND + angle), Math.sin(WIND + angle), length, slope]);

const f = (n: number) => n.toFixed(5);
const table = (name: string, rows: number[][]) =>
  `vec4 ${name}(int i){\n${rows.map((r, i) => `  ${i < rows.length - 1 ? `if (i == ${i}) ` : ''}return vec4(${r.map(f).join(', ')});`).join('\n')}\n}`;

// Gerstner waves shared by the ocean surface and the glitter particles that ride it.
export const WAVES = /* glsl */ `
uniform float uWaveTime;
uniform float uWaveScale;
const int LS_WAVES = ${WAVE_TABLE.length};
${table('lsWave', WAVE_TABLE)}
// Displacement (xyz) of the surface point that started at base.xz.
vec3 gerstner(vec2 base, float fade){
  vec3 p = vec3(0.0);
  for (int i = 0; i < LS_WAVES; i++){
    vec4 w = lsWave(i);
    float k = 6.28318 / w.z;
    float c = sqrt(9.8 / k);
    float a = w.w * uWaveScale * (i > 2 ? fade : 1.0);
    float f = k * (dot(w.xy, base) - c * uWaveTime);
    float q = 0.62 / (k * max(w.w * uWaveScale, 1e-4) * float(LS_WAVES));
    p.x += q * a * w.x * cos(f);
    p.z += q * a * w.y * cos(f);
    p.y += a * sin(f);
  }
  return p;
}
vec3 gerstnerNormal(vec2 base, float fade){
  vec3 n = vec3(0.0, 1.0, 0.0);
  for (int i = 0; i < LS_WAVES; i++){
    vec4 w = lsWave(i);
    float k = 6.28318 / w.z;
    float c = sqrt(9.8 / k);
    float a = w.w * uWaveScale * (i > 2 ? fade : 1.0);
    float f = k * (dot(w.xy, base) - c * uWaveTime);
    float q = 0.62 / (k * max(w.w * uWaveScale, 1e-4) * float(LS_WAVES));
    float wa = k * a;
    n.x -= w.x * wa * cos(f);
    n.z -= w.y * wa * cos(f);
    n.y -= q * wa * sin(f);
  }
  return normalize(n);
}
`;

const RIPPLE_VARIANCE = RIPPLE_TABLE.reduce((sum, r) => sum + 0.5 * r[3] * r[3], 0);
const RIPPLES = /* glsl */ `
const int LS_RIPPLES = ${RIPPLE_TABLE.length};
${table('lsRipple', RIPPLE_TABLE)}
// Analytic slope of the wind ripples. A band fades before it would alias and
// hands its slope variance to the glitter's roughness instead (lost). Where
// every band would be gone (far water), the loop is skipped entirely.
vec2 rippleSlope(vec2 p, float t, float footprint, float gain, out float lost){
  vec2 s = vec2(0.0);
  lost = 0.0;
  if (footprint > 1.2){ lost = ${RIPPLE_VARIANCE.toFixed(6)} * gain * gain; return s; }
  for (int i = 0; i < LS_RIPPLES; i++){
    vec4 r = lsRipple(i);
    float k = 6.28318 / r.z;
    float ph = k * dot(r.xy, p) - sqrt(9.8 * k) * t + float(i) * 2.39;
    float keep = 1.0 - smoothstep(0.16, 0.45, footprint / r.z);
    float a = r.w * gain;
    s += r.xy * (a * keep * cos(ph));
    lost += a * a * (1.0 - keep) * 0.5;
  }
  return s;
}
`;

// The sea from inside. Shared by everything seen below the surface.
export const WATER_UNIFORMS = /* glsl */ `
uniform float uUnder;
uniform vec3 uLightUnder;   // toward the sun as it appears underwater (refracted)
uniform vec3 uWaterExt;     // extinction per unit, rgb
uniform vec3 uWaterUp;      // radiance of the water column looking up
uniform vec3 uWaterDown;    // ... and looking down
uniform vec3 uWaterLight;   // sunlight just below the surface
uniform float uShafts;
uniform float uShaftSteps;     // samples per ray, lowered on slower devices
uniform sampler2D uCaustics;
uniform sampler2D uBeams;      // the caustics, blurred: the cross-section of the shafts
uniform sampler2D uBeamNoise;  // slow tiling noise that gathers shafts into groups
uniform float uCausticTile;
uniform float uWaterTime;
float hgPhase(float mu, float g){ float g2 = g * g; return 0.0795775 * (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * mu, 1.5); }
// What an endless column of water looks like in a direction: bright toward the
// surface, black toward the deep, with a forward-scattered glow around the sun.
vec3 waterRadiance(vec3 d){
  float up = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(uWaterDown, uWaterUp, up * up * (3.0 - 2.0 * up));
  col += uWaterLight * uWaterUp * 1.1 * hgPhase(dot(d, uLightUnder), 0.7) * smoothstep(-0.2, 0.6, d.y);
  return col;
}
`;

export const WATER = /* glsl */ `
${WATER_UNIFORMS}
#ifndef SHAFT_STEPS
#define SHAFT_STEPS 10
#endif
// Sunlight arriving at a point underwater, relative to a flat sea: the
// caustic pattern seen along the refracted beam that reaches it.
float causticAt(vec3 p){
  vec2 s = p.xz + uLightUnder.xz * (-p.y / uLightUnder.y);
  // Where many folds of the surface focus on one texel the sum can spike; cap it.
  return min(texture2D(uCaustics, s / uCausticTile).r, 5.0);
}
// Shafts of light: march the view ray, reading how much of the caustic beam
// pattern each sample stands in, then attenuate both legs of the light's path.
// (Drawn by their own pass at half resolution; see shaftShader.)
vec3 godRaysFrom(vec3 ro, vec3 rd, float dist){
  if (uShafts <= 0.001) return vec3(0.0);
  float L = min(dist, 30.0);
  // Where along each step to sample: interleaved gradient noise, moved on by
  // the golden ratio every frame, scatters the error evenly so the eye
  // averages it away instead of seeing grain.
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + floor(uWaterTime * 60.0) * 0.618034);
  vec3 sum = vec3(0.0);
  float n = clamp(uShaftSteps, 1.0, float(SHAFT_STEPS));
  for (int i = 0; i < SHAFT_STEPS; i++){
    if (float(i) >= n) break;
    float f = (float(i) + j) / n;
    float s = L * pow(f, 1.5);
    float ds = 1.5 * L * sqrt(f) / n;
    vec3 p = ro + rd * s;
    float down = max(-p.y, 0.0) / uLightUnder.y;
    vec2 e = p.xz + uLightUnder.xz * down;
    // The shafts are the caustics seen end-on: the same light, softened by depth.
    // A far sample stands for a long stretch of the ray, so there the pattern
    // leans toward its average (about 1): fewer random hits and misses, less grain.
    float cell = mix(0.95, texture2D(uBeams, e / (uCausticTile * 1.15)).r, 1.0 - 0.6 * smoothstep(4.0, 12.0, ds * 64.0 / (uCausticTile * 1.15)));
    float group = texture2D(uBeamNoise, e * 0.0085 - vec2(uWaterTime * 0.0021, uWaterTime * 0.0017)).g;
    // Nearly linear in the caustic light: its average never changes (the
    // surface only redistributes sunlight), so the shafts shimmer locally while
    // the water as a whole holds steady instead of pulsing with the swell.
    float beam = pow(cell, 1.7) * (0.1 + 0.9 * smoothstep(0.36, 0.66, group)) * step(p.y, -0.02);
    sum += exp(-uWaterExt * (s + down)) * (beam * ds);
  }
  // Gently forward-scattering, so shafts read from the side as well as toward
  // the light, and softly limited so looking up a shaft glows without washing out.
  float phase = 0.035 + hgPhase(dot(rd, uLightUnder), 0.35);
  vec3 rays = sum * uWaterLight * phase * uShafts * 0.17;
  return rays / (1.0 + rays * 0.55);
}
// The water between the eye and a surface (the shafts of light in it are
// added by their own pass).
vec3 waterFog(vec3 col, vec3 rd, float dist){
  vec3 T = exp(-uWaterExt * dist);
  return col * T + waterRadiance(rd) * (1.0 - T);
}
`;

// The shafts of light, as a pass of their own at half the width and height:
// each pixel's ray runs from the eye to the first surface in the depth buffer
// (or 30 units, the shafts' reach, where it meets only open water). Drawn
// straight into clip space.
export const shaftShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    ${WATER}
    uniform sampler2D tDepth;
    uniform mat4 uInvProj;
    uniform mat4 uCamWorld;
    uniform vec3 uCamPos;
    varying vec2 vUv;
    void main(){
      float z = texture2D(tDepth, vUv).r;
      vec4 view = uInvProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
      view.xyz /= view.w;
      vec3 rd = normalize((uCamWorld * vec4(view.xyz, 1.0)).xyz - uCamPos);
      gl_FragColor = vec4(godRaysFrom(uCamPos, rd, z >= 1.0 ? 1e4 : length(view.xyz)), 1.0);
    }
  `,
};

export const skyVertex = /* glsl */ `
${NOISE}
uniform float uTime;
${DOME_GLOW}
varying vec3 vDir;
// Open space and the nebula's glow are smooth across the sky, so the dome
// works them out at its vertices (a few thousand) rather than at every pixel.
varying vec3 vSpace;
varying vec3 vNebula;
void main(){
  vec4 world = modelMatrix * vec4(position, 1.0);
  vDir = world.xyz - cameraPosition;
  vec3 d = normalize(vDir);
  vSpace = uSpace > 0.001 ? spaceRadiance(d) : vec3(0.0);
  vNebula = nebulaGlow(d);
  gl_Position = projectionMatrix * viewMatrix * world;
  gl_Position.z = gl_Position.w; // always at the far plane
}
`;

export const skyFragment = /* glsl */ `
${NOISE}
${SKY}
${WATER}
uniform float uTime;
${DOME}
uniform float uClouds;
uniform float uCityGlow;   // the coast's lights glowing on the northern horizon at night
varying vec3 vDir;
varying vec3 vSpace;
varying vec3 vNebula;
// A high deck of cloud, lit from below by the low sun: gold and rose toward
// it, cooler away from it, its thin edges catching the most light. The view
// ray meets a plane overhead, so the deck thins and flattens toward the horizon.
vec3 clouds(vec3 d, vec3 col, out float density){
  density = 0.0;
  if (uClouds < 0.001 || d.y < 0.008) return col;
  vec2 uv = d.xz / (d.y + 0.04) * 0.13 + vec2(uTime * 0.0032, uTime * 0.0011);
  float n = texture2D(uBeamNoise, uv).r * 0.5 + texture2D(uBeamNoise, uv * 2.37 + vec2(0.37, 0.11)).g * 0.32 + texture2D(uBeamNoise, uv * 5.9 + vec2(0.71, 0.53)).r * 0.18;
  density = smoothstep(0.5, 0.74, n) * smoothstep(0.008, 0.1, d.y) * (1.0 - smoothstep(0.42, 0.9, d.y)) * uClouds;
  if (density < 0.002) return col;
  float mu = max(dot(d, uSunDir), 0.0);
  vec2 flat_ = normalize(d.xz), sunFlat = normalize(uSunDir.xz);
  float toward = smoothstep(-0.6, 1.0, dot(flat_, sunFlat));
  float edge = 1.0 - smoothstep(0.5, 0.72, n);
  vec3 lit = uSunColor * uSunPower * (0.22 + 0.5 * toward * toward + 2.2 * pow(mu, 10.0)) + mix(uHorizonAway, uHorizon, toward) * 0.5;
  vec3 shade = mix(uZenith * 1.3, uHorizonAway * 0.55, 0.5);
  vec3 cloud = mix(shade, lit, 0.3 + 0.7 * edge);
  return mix(col, cloud, density * 0.9);
}
void main(){
  vec3 d = normalize(vDir);
  if (uUnder > 0.5){
    gl_FragColor = vec4(min(waterRadiance(d), vec3(32.0)), 1.0);
    return;
  }
  float cover;
  vec3 col = clouds(d, uSpace <= 0.001 ? skyRadiance(d) : uSpace >= 0.999 ? vSpace : mix(skyRadiance(d), vSpace, uSpace), cover);
  col += sunDisk(d) * (1.0 - 0.92 * cover) * (1.0 - uSpace);
  if (uCityGlow > 0.001){
    float toward = smoothstep(0.55, 1.0, -d.z * inversesqrt(max(dot(d.xz, d.xz), 1e-6)));
    col += vec3(1.0, 0.62, 0.32) * 0.035 * uCityGlow * toward * exp(-max(d.y, 0.0) * 22.0) * smoothstep(-0.02, 0.01, d.y);
  }
  col += domeStars(d) * (1.0 - cover) + vNebula;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const oceanVertex = /* glsl */ `
${NOISE}
${WAVES}
uniform vec2 uGridCenter;
varying float vGust;
uniform sampler2D uLand;
uniform vec4 uLandRect;
uniform float uLandShow;
varying vec3 vWorld;
varying vec2 vBase;
varying float vLand;
varying float vFlorida;
varying float vEdge;
varying float vFade;
// Red: any land. Green: the map's subject (Florida and home).
vec2 landAt(vec2 xz){
  vec2 uv = (xz - uLandRect.xy) / (uLandRect.zw - uLandRect.xy);
  // The map data ends at its box: its land fades out toward the edges there.
  vEdge = smoothstep(0.0, 0.07, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  return texture2D(uLand, vec2(uv.x, 1.0 - uv.y)).rg;
}
void main(){
  vec2 base = position.xz + uGridCenter;
  float dist = length(position.xz);
  float fade = 1.0 - smoothstep(140.0, 700.0, dist);
  vec2 lands = landAt(base);
  float land = lands.x * vEdge * uLandShow;
  vFlorida = lands.y;
  vec3 disp = gerstner(base, fade) * (1.0 - land);
  vec3 world = vec3(base.x, 0.0, base.y) + disp;
  world.y += land * 0.35;
  vWorld = world;
  vBase = base;
  vLand = land;
  vFade = fade;
  // Cat's paws: gusts roughen the water in slow drifting patches.
  vGust = smoothstep(-0.5, 0.7, snoise(vec3(base * 0.012 + vec2(uWaveTime * 0.03, uWaveTime * 0.011), uWaveTime * 0.02)));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

export const oceanFragment = /* glsl */ `
${NOISE}
${SKY}
${WAVES}
${RIPPLES}
${WATER}
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uScatter;
uniform float uFog;
uniform float uTime;
${DOME}
uniform float uLandGlow;
uniform float uVisible;
varying vec3 vWorld;
varying vec2 vBase;
varying float vLand;
varying float vFlorida;
varying float vEdge;
varying float vFade;
varying float vGust;
// The surface seen from below: Snell's window of refracted sky inside the
// critical angle, total internal reflection of the deep outside it.
vec3 underside(vec3 N, vec3 V, float dist){
  vec3 I = -V;
  vec3 Nw = -N;
  float cosi = clamp(dot(V, Nw), 0.0, 1.0);
  const float eta = 1.333;
  float sin2t = eta * eta * (1.0 - cosi * cosi);
  vec3 mirror = reflect(I, Nw);
  vec3 col = waterRadiance(mirror) + uWaterLight * uWaterUp * 2.2 * (0.04 + hgPhase(dot(mirror, uLightUnder), 0.55));
  if (sin2t < 1.0){
    float cost = sqrt(1.0 - sin2t);
    float rs = (eta * cosi - cost) / (eta * cosi + cost);
    float rp = (eta * cost - cosi) / (eta * cost + cosi);
    float F = 0.5 * (rs * rs + rp * rp);
    vec3 T = refract(I, Nw, eta);
    // Radiance gathers n² times as the whole sky squeezes into the window.
    vec3 sky = (skyRadiance(T) + sunDisk(T) * 0.12) * 1.78;
    col = mix(sky, col, F);
  }
  return waterFog(col, I, dist);
}
void main(){
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec3 N = gerstnerNormal(vBase, vFade);
  float footprint = max(length(dFdx(vBase)), length(dFdy(vBase)));
  float gust = vGust;
  float lost;
  vec2 slope = rippleSlope(vBase, uWaveTime, footprint, mix(0.5, 1.2, gust), lost) * (1.0 - vLand);
  N = normalize(N + vec3(-slope.x, 0.0, -slope.y));
  if (uUnder > 0.5){
    gl_FragColor = vec4(min(underside(N, V, dist), vec3(32.0)) * uVisible, 1.0);
    return;
  }
  float ndv = max(dot(N, V), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = skyRadiance(R);
  // Sun glitter: a microfacet lobe whose roughness is the slope of the ripples
  // too small to draw, so the path toward the sun stays continuous.
  vec3 H = normalize(V + uSunDir);
  float ndh = max(dot(N, H), 1e-3);
  float m2 = 0.0009 + lost * 2.0 + 0.0016 * smoothstep(200.0, 1200.0, dist);
  float tan2 = (1.0 - ndh * ndh) / (ndh * ndh);
  float beckmann = exp(-tan2 / m2) / (3.14159 * m2 * ndh * ndh * ndh * ndh);
  float spec = beckmann * 0.05 / max(ndv, 0.08);
  // The body of the sea: dark, faintly teal where it faces the light.
  vec3 body = mix(uDeep, uShallow, clamp(0.15 + vWorld.y * 0.22 + (1.0 - ndv) * 0.15, 0.0, 1.0));
  body *= 0.28 + 0.4 * max(dot(N, normalize(uSunDir + vec3(0.0, 0.7, 0.0))), 0.0);
  // Thin crests between us and a low sun glow with light passing through them.
  float through = pow(max(dot(-V, uSunDir), 0.0), 4.0) * smoothstep(-0.25, 1.1, vWorld.y) * (1.0 - fresnel) * vFade;
  body += uScatter * uSunPower * through * (0.6 + 1.4 * max(dot(N, -uSunDir) + 0.25, 0.0));
  vec3 water = mix(body, refl, fresnel) + uSunColor * uSunPower * spec * (1.0 - vLand);
  // Whitecaps only where gusts meet the steepest crests.
  float crest = smoothstep(0.6, 1.35, vWorld.y) * vFade * gust;
  if (crest > 0.001){
    float streak = snoise(vec3(vBase * vec2(0.42, 0.9), uWaveTime * 0.22)) * 0.6 + snoise(vec3(vBase * 1.9, uWaveTime * 0.5)) * 0.4;
    float foam = crest * smoothstep(0.1, 0.7, streak * 0.5 + 0.5);
    water = mix(water, skyRadiance(vec3(0.0, 1.0, 0.0)) * 0.9 + refl * 0.3 + uSunColor * uSunPower * 0.12, foam * 0.3);
  }
  vec3 col = water;
  // Land: a dark relief that reads as the shore seen at night.
  if (vLand > 0.001){
    float relief = snoise(vec3(vBase * 0.06, 1.7)) * 0.5 + snoise(vec3(vBase * 0.21, 4.2)) * 0.2;
    // Florida set apart from its neighbours, as a map sets apart its subject:
    // a shade warmer, with relief; the neighbours flat and quiet.
    float subject = vFlorida;
    vec3 land = vec3(0.008, 0.011, 0.014) * (1.0 + relief * 0.35 * subject) + uHorizon * 0.035 + vec3(1.0, 0.62, 0.28) * uLandGlow * (0.012 + 0.012 * relief * subject) * (0.4 + 0.8 * subject);
    col = mix(water, land, vLand);
  }
  // Atmospheric perspective toward the horizon colour of the same sky.
  vec3 fogDir = normalize(vec3(-V.x, max(-V.y, 0.0) * 0.15, -V.z));
  float fog = 1.0 - exp(-dist * uFog);
  col = mix(col, skyRadiance(fogDir), clamp(fog, 0.0, 1.0));
  // Descending from space, the sea emerges out of the starfield rather than
  // cutting a horizon across it.
  if (uVisible < 0.999) col = mix(domeRadiance(-V), col, uVisible);
  gl_FragColor = vec4(col, 1.0);
}
`;

// Every point of light in the journey. Each particle owns a target in five
// formations; uPhase walks the sequence and each particle departs on its own
// beat (aSeed.w), so transitions stream rather than morph in lockstep.
export const particleVertex = /* glsl */ `
${NOISE}
${WAVES}
uniform float uTime;
uniform float uPhase;
uniform float uStagger;
uniform float uMotion;
uniform float uPixelRatio;
uniform float uSize;
uniform vec3 uNebulaCenter;
uniform vec3 uStarCenter;
uniform float uStarScale;
uniform vec3 uFinalCenter;
uniform float uFinalScale;
uniform vec3 uGlintAnchor;
uniform vec3 uSunDir;
uniform vec2 uPointer;
uniform float uPointerForce;
uniform float uAspect;
uniform float uGain;
uniform float uMapScale;   // map lights grow as the camera climbs, so a whole state stays legible
uniform float uAltitude;   // the camera's height above the sea
uniform vec3 uSkyCenter;   // the eye: the stars are at infinity
uniform float uSkyRadius;
uniform float uLst0;       // sidereal angle when the long exposure opens
uniform float uSpan;       // how far the sky has turned since (radians)
uniform vec2 uLat;         // sine and cosine of the latitude
uniform float uSkyPx;      // CSS pixels per radian at the centre of the view
uniform float uSkyShow;    // starlight comes out as the sky darkens
uniform float uViewHeight; // the view's height in CSS pixels
attribute vec4 aSeed;
attribute vec3 aStar;
attribute vec3 aMap;
attribute float aKind;
attribute float aStarPart; // 0 outline, 1 core, 2 fill
attribute vec2 aReach;     // map light: x brightness by distance from home, y distance (0 home, 1 Miami)
attribute vec4 aSky;       // right ascension, declination, place along its trail, role (0 trail, 1 star, 2 Milky Way)
attribute vec4 aSkyTone;   // brightness, B-V colour index, particles in its trail, when it falls (its height as the exposure closes)
varying vec3 vColor;
varying float vAlpha;
varying vec3 vSeg;         // a trail point's sprite: screen direction of its arc, half-length (sprite units)
varying float vRadius;     // ... and its half-width (0.5 for a round point)
// Set by sky(): where the arc runs, and how far it is to the next point along it.
vec3 gTangent;
float gSpacing;
float gDot;

mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

// 0: a spiral nebula.
vec3 nebula(out vec3 col, out float size){
  float r = 1.6 + pow(aSeed.x, 0.72) * 28.0;
  float arm = floor(aSeed.y * 3.0) / 3.0 * 6.28318;
  float spread = (aSeed.z - 0.5) * (0.35 + 1.6 * aSeed.x * aSeed.x);
  float ang = arm + log(r) * 2.35 + spread - uTime * uMotion * (0.035 + 0.25 / r);
  float thick = (fract(aSeed.w * 7.31) - 0.5) * (0.6 + 3.2 * exp(-r * 0.18));
  vec3 p = vec3(cos(ang) * r, thick, sin(ang) * r);
  p += flow3(p * 0.09 + uTime * 0.03 * uMotion) * (0.6 + r * 0.07);
  p = rotX(1.05) * p;
  vec3 hot = vec3(1.0, 0.86, 0.72);
  vec3 violet = vec3(0.42, 0.33, 1.0);
  vec3 magenta = vec3(1.0, 0.32, 0.82);
  vec3 cyan = vec3(0.32, 0.86, 1.0);
  col = mix(hot, mix(violet, magenta, aSeed.z), smoothstep(1.5, 9.0, r));
  col = mix(col, cyan, smoothstep(14.0, 28.0, r) * aSeed.y);
  col *= 0.55 + 1.25 * exp(-r * 0.09);
  size = 0.9 + 1.6 * aSeed.z * aSeed.z;
  return uNebulaCenter + p;
}
// 1: the Compass Loft star.
vec3 star(out vec3 col, out float size){
  vec3 local = aStar;
  float breathe = 1.0 + 0.012 * sin(uTime * 1.3 * uMotion);
  vec3 p = rotZ(uTime * 0.02 * uMotion) * (local * uStarScale * breathe);
  p += flow3(local * 3.0 + uTime * 0.15) * 0.007 * uStarScale * uMotion;
  float arm = length(local.xy);
  col = mix(vec3(1.0, 0.97, 0.9), vec3(1.0, 0.72, 0.36), smoothstep(0.05, 1.0, arm));
  col *= (aStarPart > 1.5 ? 0.05 : 0.2) * (1.0 + 2.5 * step(0.985, aSeed.z)) * uGain;
  size = 1.0 + 1.0 * aSeed.z;
  return uStarCenter + p;
}
// 2: glitter riding the ocean, tiled around the camera's path.
vec3 glint(out vec3 col, out float size){
  vec2 span = vec2(230.0, 170.0);
  vec2 cell = vec2(aSeed.x, aSeed.y) * span;
  vec2 rel = mod(cell - uGlintAnchor.xz + span * 0.5, span) - span * 0.5;
  vec2 base = uGlintAnchor.xz + rel;
  float dist = length(rel);
  float fade = 1.0 - smoothstep(140.0, 700.0, dist);
  vec3 p = vec3(base.x, 0.0, base.y) + gerstner(base, fade);
  p.y += 0.12 + 0.5 * aSeed.z * aSeed.z;
  vec3 n = gerstnerNormal(base, fade);
  vec3 v = normalize(cameraPosition - p);
  vec3 r = reflect(-v, n);
  float sparkle = pow(max(dot(r, uSunDir), 0.0), 140.0 + 260.0 * aSeed.w);
  float flicker = 0.5 + 0.5 * sin(uTime * (7.0 + 9.0 * aSeed.z) + aSeed.w * 80.0);
  col = vec3(1.0, 0.82, 0.55) * (sparkle * flicker * 9.0 + 0.035);
  size = 0.7 + 1.4 * aSeed.w;
  return p;
}
// 3: the night sky over Pensacola. Each star is a bright head and a trail of
// points spread along the arc it has swept since the long exposure opened, so
// as the sky turns the stars draw circles about the pole.
vec3 starTint(float bv){
  float t = clamp((bv + 0.4) / 2.4, 0.0, 1.0);
  vec3 hot = vec3(0.62, 0.76, 1.0), sun = vec3(1.0, 0.95, 0.86), cool = vec3(1.0, 0.62, 0.34);
  return t < 0.4 ? mix(hot, sun, t / 0.4) : mix(sun, cool, (t - 0.4) / 0.6);
}
vec3 sky(out vec3 col, out float size){
  float h = uLst0 + uSpan * aSky.z - aSky.x;
  float cd = cos(aSky.y), sd = sin(aSky.y), ch = cos(h), sh = sin(h);
  vec3 dir = vec3(-cd * sh, cd * ch * uLat.y + sd * uLat.x, cd * ch * uLat.x - sd * uLat.y);
  gTangent = vec3(-cd * ch, -cd * sh * uLat.y, -cd * sh * uLat.x);
  gSpacing = 0.0;
  float b = aSkyTone.x, px;
  if (aSky.w > 1.5){
    // The Milky Way: a faint haze of points that smears into arcs with the rest.
    col = mix(vec3(0.6, 0.66, 0.95), vec3(1.0, 0.88, 0.72), aSkyTone.y) * b;
    px = 1.1 + 0.9 * aSeed.x;
  } else if (aSky.w > 0.5){
    // The star itself, at the head of its trail, gently twinkling.
    float tw = 1.0 + 0.14 * sin(uTime * (2.5 + 4.0 * aSeed.y) + aSeed.x * 40.0) * uMotion;
    col = starTint(aSkyTone.y) * pow(b, 0.75) * 2.0 * tw;
    px = 1.5 + 2.6 * clamp(b * 0.45, 0.0, 1.0);
  } else {
    // A trail point, drawn as a short stroke along the arc to the next one,
    // so the trail reads as a line of light. It shows only once the arc has
    // room for it, so a short trail never piles into a blot.
    gSpacing = uSpan * cd * uSkyPx / max(aSkyTone.z, 1.0);
    px = 1.3 + 1.3 * clamp(b * 0.45, 0.0, 1.0);
    col = starTint(aSkyTone.y) * pow(b, 0.85) * 1.05 * clamp(gSpacing / (px * 0.8), 0.0, 1.0);
  }
  gDot = px;
  col *= uSkyShow;
  size = px * uSkyRadius / (36.0 * uSize);
  return uSkyCenter + dir * uSkyRadius;
}
// 4: the Gulf Coast in light: coastline, land, cities, state lines.
vec3 coast(out vec3 col, out float size){
  vec3 p = aMap;
  float pulse = 0.5 + 0.5 * sin(uTime * 1.6 * uMotion - aMap.x * 0.08 + aSeed.z * 6.0);
  if (aKind < 0.5){ col = vec3(0.4, 0.88, 1.0) * (0.22 + 0.16 * pulse); size = 1.0 + 0.5 * aSeed.z; }
  else if (aKind < 1.5){ col = vec3(1.0, 0.68, 0.34) * (0.025 + 0.26 * pow(aSeed.z, 4.0)); size = 0.7 + 0.6 * aSeed.z; }
  else if (aKind < 2.5){ col = vec3(1.0, 0.8, 0.48) * (0.3 + 0.35 * pulse); size = 1.0 + 1.1 * aSeed.z; }
  else if (aKind < 3.5){ col = vec3(0.3, 0.65, 1.0) * 0.08; size = 0.9; }
  else { col = vec3(0.8, 0.85, 1.0) * (0.15 + 0.03 * pulse); size = 0.8 + 0.3 * aSeed.z; }
  // From altitude, home's many lights would pile into one blinding glow; there
  // they settle toward the brightness of the places around them.
  float high = smoothstep(90.0, 380.0, uAltitude);
  if (aKind > 1.5 && aKind < 2.5) col *= mix(1.0, 0.16, high * smoothstep(0.45, 0.95, aReach.x));
  else if (aKind < 0.5) col *= mix(1.0, 0.5, high * smoothstep(0.6, 1.0, aReach.x));
  col *= uGain * aReach.x;
  size *= 2.1 * (0.75 + 0.25 * aReach.x) * uMapScale; // seen from altitude
  return p;
}
// 5: the star again, standing over Pensacola, above the lit coastline.
vec3 finale(out vec3 col, out float size){
  // The home coastline stays lit beneath the star.
  if (aKind < 0.5 && aSeed.y < 0.7){ vec3 c = coast(col, size); col *= 1.45; return c; }
  vec3 local = aStar;
  vec3 p = rotZ(-uTime * 0.03 * uMotion) * (local * uFinalScale);
  p = rotX(-0.83) * p; // face the camera as it rises above the coast
  p += flow3(local * 2.0 + uTime * 0.12) * 0.006 * uFinalScale * uMotion;
  float arm = length(local.xy);
  col = mix(vec3(1.0, 0.98, 0.93), vec3(1.0, 0.66, 0.3), smoothstep(0.05, 1.0, arm)) * (aStarPart > 1.5 ? 0.04 : 0.22) * (1.0 + 2.5 * step(0.985, aSeed.z)) * uGain;
  size = (1.0 + 1.0 * aSeed.z) * 1.7; // seen from altitude
  return uFinalCenter + p;
}
// The starlight coming down: seen from the eye, a particle sweeps smoothly
// across the view from its place in the sky to its light on the coast (its
// direction turns at an even pace) while its distance closes in proportion.
vec3 fallPath(vec3 a, vec3 b, float t){
  vec3 ca = a - cameraPosition, cb = b - cameraPosition;
  float la = max(length(ca), 1.0), lb = max(length(cb), 1.0);
  vec3 da = ca / la, db = cb / lb;
  float w = acos(clamp(dot(da, db), -0.999, 1.0));
  vec3 d = w < 0.001 ? normalize(mix(da, db, t)) : (sin((1.0 - t) * w) * da + sin(t * w) * db) / sin(w);
  return cameraPosition + d * (la * pow(lb / la, t));
}
vec3 formation(int i, out vec3 col, out float size){
  if (i == 0) return nebula(col, size);
  if (i == 1) return star(col, size);
  if (i == 2) return glint(col, size);
  if (i == 3) return sky(col, size);
  if (i == 4) return coast(col, size);
  return finale(col, size);
}

void main(){
  gTangent = vec3(0.0); gSpacing = 0.0; gDot = 1.0;
  float phase = clamp(uPhase, 0.0, 5.0);
  int k = int(min(floor(phase), 4.0));
  float f = phase - float(k);
  // Into the sky, the brightest stars come out first, as they do at dusk.
  // Onto the map, the light comes down home first and spreads outward.
  float order = aSeed.w;
  float stagger = uStagger;
  if (k == 2){ order = aSky.w > 0.5 && aSky.w < 1.5 ? 0.5 * (1.0 - clamp(aSkyTone.x * 0.35, 0.0, 1.0)) : 0.3 + 0.7 * aSeed.w; stagger = 1.2; }
  // Out of the sky, the light leaves from the horizon up.
  else if (k == 3){ order = aSkyTone.w * 0.9 + aSeed.w * 0.1; stagger = 2.6; }
  float fi = smoothstep(0.0, 1.0, clamp(f * (1.0 + stagger) - order * stagger, 0.0, 1.0));
  vec3 colA, colB; float sizeA, sizeB;
  vec3 a = formation(k, colA, sizeA);
  vec3 b = fi > 0.0 ? formation(k + 1, colB, sizeB) : a;
  if (fi <= 0.0) { colB = colA; sizeB = sizeA; }
  vec3 p = mix(a, b, fi);
  float travel = sin(3.14159 * fi);
  bool falling = k == 3 && fi > 0.0 && fi < 1.0;
  if (falling) p = fallPath(a, b, fi);
  else p += flow3(p * 0.035 + aSeed.xyz * 4.0 + uTime * 0.05) * travel * (2.0 + min(0.12 * length(b - a), 34.0)) * mix(0.25, 1.0, uMotion);
  vColor = mix(colA, colB, fi) * (1.0 + travel * 0.35);
  float size = mix(sizeA, sizeB, fi);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // Touch stirs the light: push points away from the finger in screen space.
  if (uPointerForce > 0.0){
    vec2 ndc = gl_Position.xy / gl_Position.w;
    vec2 d = ndc - uPointer;
    d.x *= uAspect;
    float infl = uPointerForce * exp(-dot(d, d) * 22.0);
    ndc += normalize(d + 1e-5) * infl * 0.11 * vec2(1.0 / uAspect, 1.0);
    gl_Position.xy = ndc * gl_Position.w;
  }
  float depth = max(-mv.z, 0.5);
  gl_PointSize = clamp(size * uSize * uPixelRatio * (36.0 / depth), 0.0, 26.0 * uPixelRatio);
  vAlpha = clamp(gl_PointSize, 0.0, 1.0); // sub-pixel points dim instead of flickering
  vSeg = vec3(0.0);
  vRadius = 0.5;
  // Falling, each point draws a short streak along its path, like a falling
  // star; leaving its trail, the trail's stroke hands over to the streak.
  if (falling){
    // Its size on screen eases from a star's to a light's (by depth as each is
    // drawn, kept sane for a star behind the eye), never swelling on the way.
    float la = length(a - cameraPosition), lb = length(b - cameraPosition);
    float za = max(-(modelViewMatrix * vec4(a, 1.0)).z, 0.7 * la), zb = max(-(modelViewMatrix * vec4(b, 1.0)).z, 0.7 * lb);
    gl_PointSize = clamp(mix(sizeA / za, sizeB / zb, fi) * 36.0 * uSize * uPixelRatio, 0.0, 26.0 * uPixelRatio);
    vAlpha = clamp(gl_PointSize, 0.0, 1.0);
    vec4 ahead = projectionMatrix * (modelViewMatrix * vec4(fallPath(a, b, min(fi + 0.03, 1.0)), 1.0));
    vec2 run = (ahead.xy / ahead.w - gl_Position.xy / gl_Position.w) * vec2(uAspect, 1.0) * 0.5 * uViewHeight;
    float len = length(run);
    float dotPx = gl_PointSize / uPixelRatio;
    float trail = gSpacing > 0.0 ? min(gSpacing, 9.0) * (1.0 - smoothstep(0.0, 0.25, fi)) : 0.0;
    float streak = min(len * 1.2, 16.0);
    vec2 along = len > 1e-4 ? run / len : vec2(1.0, 0.0);
    if (trail > streak && gSpacing > 0.0){
      vec4 tip = projectionMatrix * (modelViewMatrix * vec4(a + gTangent * (uSkyRadius * 0.01), 1.0));
      vec4 base = projectionMatrix * (modelViewMatrix * vec4(a, 1.0));
      vec2 arc = (tip.xy / tip.w - base.xy / base.w) * vec2(uAspect, 1.0);
      if (length(arc) > 1e-6) along = normalize(arc);
      streak = trail;
    }
    if (streak > 0.5){
      float sprite = streak + dotPx;
      gl_PointSize = sprite * uPixelRatio;
      vSeg = vec3(along, 0.5 * streak / sprite);
      vRadius = 0.5 * dotPx / sprite;
      // A streak spreads the same light along its length rather than adding to it.
      vColor *= mix(1.0, dotPx / sprite, 0.55);
    }
  }
  // A point that gives no light (a map light beyond the reach of the map, say)
  // is moved off screen, so it is never rasterised at all.
  if (max(max(vColor.r, vColor.g), vColor.b) * min(vAlpha, 1.0) < 1e-4){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  // In the night sky, stretch each trail point along its arc toward the next.
  float inSky = k == 3 ? 1.0 - fi : k == 2 ? fi : 0.0;
  if (inSky > 0.999 && gSpacing > 0.0){
    vec4 ahead = projectionMatrix * (modelViewMatrix * vec4(p + gTangent * (uSkyRadius * 0.01), 1.0));
    vec2 run = (ahead.xy / ahead.w - gl_Position.xy / gl_Position.w) * vec2(uAspect, 1.0);
    float len = length(run);
    if (len > 1e-6){
      float stroke = min(gSpacing, 9.0), dotPx = gDot;
      float sprite = stroke + dotPx;
      gl_PointSize = sprite * uPixelRatio;
      vSeg = vec3(run / len, 0.5 * stroke / sprite);
      vRadius = 0.5 * dotPx / sprite;
    }
  }
}
`;

export const particleFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying vec3 vSeg;
varying float vRadius;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  c.y = -c.y;
  // A round point, or a stroke: the distance to a short segment through the centre.
  vec2 q = c - vSeg.xy * clamp(dot(c, vSeg.xy), -vSeg.z, vSeg.z);
  float d = dot(q, q) / (vRadius * vRadius);
  // Outside the glow (where exp(-3.2 d) falls below 0.04): stop before the exp.
  if (d >= 1.0059) discard;
  float a = exp(-d * 3.2) - 0.04;
  if (a <= 0.0) discard;
  gl_FragColor = vec4(vColor * a * min(vAlpha, 1.0), 1.0);
}
`;

// City beacons and the light that travels between them.
export const linkVertex = /* glsl */ `
uniform float uTime;
uniform float uShow;
uniform float uReach;   // how far from home the light has spread (0..1 of the way to Miami)
uniform float uPixelRatio;
uniform float uMotion;
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec4 aParams; // x: seed, y: kind (0 arc, 1 beam, 2 ring), z: lift, w: speed
attribute float aDim;   // fainter with distance from home
varying vec3 vColor;
varying float vAlpha;
void main(){
  float kind = aParams.y;
  // A link lights only once the spreading light has reached both its ends.
  float far = max(length(aFrom.xz - vec2(5.3, 1.9)), length(aTo.xz - vec2(5.3, 1.9))) / 360.0;
  float reached = smoothstep(far - 0.06, far + 0.02, uReach);
  vec3 p;
  float alpha;
  if (kind < 0.5){
    float u = fract(aParams.x + uTime * aParams.w * uMotion);
    vec3 mid = (aFrom + aTo) * 0.5 + vec3(0.0, aParams.z, 0.0);
    p = mix(mix(aFrom, mid, u), mix(mid, aTo, u), u);
    alpha = sin(3.14159 * u);
    vColor = mix(vec3(0.5, 0.92, 1.0), vec3(1.0, 0.8, 0.5), u);
  } else if (kind < 1.5){
    float u = aParams.x;
    p = aFrom + vec3(0.0, u * aParams.z, 0.0);
    alpha = pow(1.0 - u, 2.2) * (0.7 + 0.3 * sin(uTime * 3.0 - u * 12.0));
    vColor = vec3(1.0, 0.78, 0.45);
  } else {
    float u = fract(aParams.w * uTime * uMotion + aParams.z);
    float ang = aParams.x * 6.28318;
    p = aFrom + vec3(cos(ang), 0.02, sin(ang)) * (0.3 + u * 3.2);
    alpha = (1.0 - u) * 0.8;
    vColor = vec3(1.0, 0.74, 0.4);
  }
  alpha *= uShow * reached * aDim;
  vAlpha = alpha;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uPixelRatio * (kind < 0.5 ? 2.2 : 1.8) * (60.0 / max(-mv.z, 1.0)) * (0.6 + uShow * 0.4), 0.0, 24.0 * uPixelRatio);
}
`;

export const linkFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float a = exp(-dot(c, c) * 14.0) - 0.03;
  if (a <= 0.0 || vAlpha <= 0.001) discard;
  gl_FragColor = vec4(vColor * a * vAlpha * 2.2, 1.0);
}
`;

// Final grade: lens dispersion, vignette and film grain before tone mapping.
export const lensShader = {
  uniforms: {
    tDiffuse: { value: null },
    tBloom: { value: null },
    tShafts: { value: null },
    uShaftTexel: { value: [0, 0] },
    uResolution: { value: [1, 1] },
    uTime: { value: 0 },
    uAberration: { value: 0.012 },
    uVignette: { value: 1 },
    uGrain: { value: 0.035 },
    uExposure: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBloom;
    uniform sampler2D tShafts;
    uniform vec2 uShaftTexel;  // one texel of the shafts' buffer; zero when there are none
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uAberration;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uExposure;
    varying vec2 vUv;
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * uAberration;
      // The scene and its glow, read once here rather than first summed into a
      // full-screen buffer of their own. The glow is weighted by its alpha, as
      // the bloom's own additive blend (source alpha, one) weighted it.
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      vec4 glowR = texture2D(tBloom, vUv + off), glowG = texture2D(tBloom, vUv), glowB = texture2D(tBloom, vUv - off);
      col += vec3(glowR.r * glowR.a, glowG.g * glowG.a, glowB.b * glowB.a);
      // Beneath the surface, the shafts of light in the water, drawn at half
      // resolution and read back through a small tent filter (four filtered
      // taps), which also smooths away the sampling pattern of their rays.
      if (uShaftTexel.x > 0.0){
        vec2 h = 0.5 * uShaftTexel;
        col += 0.25 * (texture2D(tShafts, vUv - h).rgb + texture2D(tShafts, vUv + h).rgb
          + texture2D(tShafts, vUv + vec2(h.x, -h.y)).rgb + texture2D(tShafts, vUv + vec2(-h.x, h.y)).rgb);
      }
      col *= uExposure;
      float vig = 1.0 - smoothstep(0.18, 0.85, r2 * 1.9) * 0.55 * uVignette;
      col *= vig;
      float n = hash(vUv * uResolution + fract(uTime * 7.13) * 431.0) - 0.5;
      col += n * uGrain * (0.015 + 0.35 * sqrt(max(col.g, 0.0)));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
      // The last pass: tone mapping and the screen's colour space, here rather
      // than in another full-screen pass.
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};
