// Beneath the surface: caustics, a sand floor, a Rice's whale, a school of
// bait fish, drifting particulate and the bubbles of the dive.
//
// The caustics are physical rather than painted: a fine mesh of the sea
// surface is refracted onto a plane below it, and each triangle's change in
// area becomes the brightness of the light it lands as (the method Evan
// Wallace used for WebGL Water). The floor, the whale, the fish and the
// shafts of light all read the same pattern.

import * as THREE from 'three';
import { NOISE, WATER, WATER_UNIFORMS } from './shaders';

// -------------------------------------------------------------- caustics
// A surface that tiles over the caustic tile: integer wave vectors only.
const CAUSTIC_WAVES = [
  [3, 1, 0.14], [-2, 3, 0.13], [4, -1, 0.12], [1, 5, 0.105], [-5, -2, 0.092],
  [6, 2, 0.075], [-3, 6, 0.064], [7, -3, 0.053], [2, -8, 0.043], [-8, 5, 0.034],
];
const causticSurface = /* glsl */ `
uniform float uTime;
uniform float uTile;
vec2 surfaceSlope(vec2 p){
  vec2 g = vec2(0.0);
${CAUSTIC_WAVES.map(([mx, my, a], i) => `  {
    vec2 k = vec2(${mx.toFixed(1)}, ${my.toFixed(1)}) * (6.2831853 / uTile);
    float w = sqrt(9.8 * length(k)) * 0.55;
    g += k * (${a.toFixed(4)} * cos(dot(k, p) - w * uTime + ${(i * 2.17).toFixed(2)}));
  }`).join('\n')}
  return g;
}
`;

const causticVertex = /* glsl */ `
${causticSurface}
uniform vec3 uLight;   // the sunlight's direction of travel, in air
uniform float uDepth;
attribute vec2 aGrid;
attribute vec2 aTile;
varying vec2 vOld;
varying float vLit;
float transmit(float c){ return 1.0 - (0.02 + 0.98 * pow(1.0 - c, 5.0)); }
void main(){
  vec2 p = aGrid * uTile;
  vec2 g = surfaceSlope(p);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  float c = -dot(n, uLight);
  vec3 r = refract(uLight, n, 0.75);
  vec3 r0 = refract(uLight, vec3(0.0, 1.0, 0.0), 0.75);
  // Facets turned away from a low sun are in their own shadow.
  vLit = c > 0.0 ? transmit(c) / max(transmit(-uLight.y), 1e-3) : 0.0;
  vec2 q = p + r.xz * (uDepth / max(-r.y, 0.05)) - r0.xz * (uDepth / max(-r0.y, 0.05));
  vOld = p;
  gl_Position = vec4((q / uTile + aTile) * 2.0 - 1.0, 0.0, 1.0);
}
`;

const causticFragment = /* glsl */ `
uniform float uTexel;
varying vec2 vOld;
varying float vLit;
void main(){
  vec2 dx = dFdx(vOld), dy = dFdy(vOld);
  float gathered = abs(dx.x * dy.y - dx.y * dy.x) / (uTexel * uTexel);
  gl_FragColor = vec4(min(gathered * vLit, 16.0), 0.0, 0.0, 1.0);
}
`;

// ------------------------------------------------------------------ floor
const floorVertex = /* glsl */ `
${NOISE}
uniform vec2 uGridCenter;
uniform float uFloor;
varying vec3 vWorld;
varying vec3 vNormal;
float dune(vec2 p){ return 1.6 * snoise(vec3(p * 0.016, 3.1)) + 0.6 * snoise(vec3(p * 0.047, 7.7)) + 0.22 * snoise(vec3(p * 0.12, 1.3)); }
void main(){
  vec2 base = position.xz + uGridCenter;
  float h = dune(base);
  float e = 0.7;
  vNormal = normalize(vec3(h - dune(base + vec2(e, 0.0)), e, h - dune(base + vec2(0.0, e))));
  vec3 world = vec3(base.x, -uFloor + h, base.y);
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const floorFragment = /* glsl */ `
${NOISE}
${WATER}
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 q = vWorld.xz;
  float footprint = max(length(dFdx(q)), length(dFdy(q)));
  // Sand ripples: crests across the swell, bent by a slow warp; the lee side steeper.
  vec2 dir = vec2(0.94, 0.34);
  float warp = snoise(vec3(q * 0.07, 2.0)) * 1.7 + snoise(vec3(q * 0.23, 5.0)) * 0.35;
  float ph = dot(q, dir) * 6.6 + warp * 2.4;
  float keep = 1.0 - smoothstep(0.12, 0.32, footprint / 0.95);
  float ripple = (cos(ph) + 0.38 * cos(2.0 * ph + 0.6)) * 0.3 * keep;
  float grain = (snoise(vec3(q * 3.1, 0.0)) * 0.5) * (1.0 - smoothstep(0.03, 0.1, footprint));
  vec3 N = normalize(vNormal + vec3(-dir.x * ripple + grain * 0.08, 0.0, -dir.y * ripple - grain * 0.06));
  float patchy = snoise(vec3(q * 0.035, 9.0)) * 0.5 + 0.5;
  vec3 sand = mix(vec3(0.5, 0.46, 0.37), vec3(0.74, 0.68, 0.54), patchy);
  sand *= 0.9 + 0.16 * sin(ph) * keep;
  float weed = smoothstep(0.6, 0.85, snoise(vec3(q * 0.045, 4.0)) * 0.5 + 0.5 + snoise(vec3(q * 0.4, 1.0)) * 0.12);
  sand = mix(sand, vec3(0.12, 0.15, 0.09), weed * 0.7);
  // Light from above: the refracted sun, rippling with caustics, and the glow of the water.
  float depth = max(-vWorld.y, 0.0);
  vec3 sunAtt = exp(-uWaterExt * depth / uLightUnder.y);
  float caust = mix(1.0, causticAt(vWorld), 0.8 * (1.0 - smoothstep(0.08, 0.6, footprint)));
  vec3 direct = uWaterLight * sunAtt * max(dot(N, uLightUnder), 0.0) * (0.25 + 0.75 * caust);
  vec3 ambient = mix(uWaterDown, uWaterUp, 0.8) * exp(-uWaterExt * depth * 0.5) * (0.6 + 0.4 * N.y) * 2.2;
  vec3 col = sand * (direct + ambient);
  gl_FragColor = vec4(min(waterFog(col, -V, dist), vec3(32.0)), 1.0);
}
`;

// ------------------------------------------------------------------ whale
// A Rice's whale: a sleek grey rorqual, about 12.5 m, with a hooked dorsal fin,
// slender pointed flippers, broad flukes, pale throat pleats and countershading.
// The body is modelled as a mesh, then drawn as points of light sampled over it.
const WHALE_LENGTH = 12.5;
// Stations from the tail (0) to the snout (1): half width, top height, bottom height, centre height.
const STATIONS: [number, number, number, number, number][] = [
  [0.0, 0.06, 0.07, 0.07, 0.02],
  [0.05, 0.1, 0.23, 0.21, 0.01],
  [0.12, 0.16, 0.35, 0.32, 0.0],
  [0.22, 0.29, 0.47, 0.44, 0.0],
  [0.34, 0.5, 0.61, 0.6, 0.0],
  [0.46, 0.7, 0.73, 0.78, -0.02],
  [0.58, 0.81, 0.77, 0.88, -0.04],
  [0.68, 0.83, 0.73, 0.9, -0.05],
  [0.77, 0.75, 0.61, 0.82, -0.06],
  [0.85, 0.6, 0.45, 0.66, -0.07],
  [0.91, 0.44, 0.31, 0.47, -0.08],
  [0.96, 0.25, 0.17, 0.27, -0.09],
  [1.0, 0.03, 0.03, 0.04, -0.1],
];

function station(u: number) {
  let i = 0;
  while (i < STATIONS.length - 2 && u > STATIONS[i + 1][0]) i++;
  const a = STATIONS[Math.max(0, i - 1)], b = STATIONS[i], c = STATIONS[i + 1], d = STATIONS[Math.min(STATIONS.length - 1, i + 2)];
  const t = (u - b[0]) / (c[0] - b[0]);
  const out = [0, 0, 0, 0];
  for (let k = 1; k <= 4; k++) {
    const p0 = a[k], p1 = b[k], p2 = c[k], p3 = d[k], t2 = t * t, t3 = t2 * t;
    out[k - 1] = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }
  return out as [number, number, number, number];
}

type Parts = { pos: number[]; nor: number[]; spine: number[]; skin: number[]; part: number[]; index: number[] };
function append(target: Parts, geometry: THREE.BufferGeometry, spine: number[], skin: number[], part: number) {
  const offset = target.pos.length / 3;
  target.pos.push(...(geometry.getAttribute('position').array as Float32Array));
  target.nor.push(...(geometry.getAttribute('normal').array as Float32Array));
  target.spine.push(...spine);
  target.skin.push(...skin);
  const count = geometry.getAttribute('position').count;
  for (let i = 0; i < count; i++) target.part.push(part);
  const index = geometry.getIndex()!.array;
  for (let i = 0; i < index.length; i++) target.index.push(index[i] + offset);
}

// A closed tube through a list of rings (each ring a list of points), with
// end points that cap it. Returns an indexed geometry with smooth normals.
function tube(rings: THREE.Vector3[][], tail: THREE.Vector3, head: THREE.Vector3) {
  const segments = rings[0].length;
  const positions: number[] = [];
  rings.forEach(ring => ring.forEach(p => positions.push(p.x, p.y, p.z)));
  const tailIndex = positions.length / 3; positions.push(tail.x, tail.y, tail.z);
  const headIndex = tailIndex + 1; positions.push(head.x, head.y, head.z);
  const index: number[] = [];
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segments; j++) {
    const a = i * segments + j, b = i * segments + ((j + 1) % segments), c = a + segments, d = b + segments;
    index.push(a, b, c, b, d, c);
  }
  const last = (rings.length - 1) * segments;
  for (let j = 0; j < segments; j++) {
    index.push(tailIndex, (j + 1) % segments, j);
    index.push(headIndex, last + j, last + ((j + 1) % segments));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// A fin: an elliptical section swept along a spine of centres.
function fin(centres: THREE.Vector3[], chordDir: THREE.Vector3[], thickDir: THREE.Vector3[], chord: number[], thick: number[], segments: number) {
  // Rings must turn counter-clockwise about the fin's spine for outward normals.
  const spine = centres[centres.length - 1].clone().sub(centres[0]);
  const flip = new THREE.Vector3().crossVectors(chordDir[0], thickDir[0]).dot(spine) < 0;
  const rings = centres.map((c, i) => {
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < segments; j++) {
      const v = (j / segments) * Math.PI * 2 * (flip ? -1 : 1);
      // Thickest a third back from the leading edge, as on a real fin.
      const along = Math.cos(v), across = Math.sin(v) * (1 + 0.25 * Math.cos(v));
      ring.push(c.clone().addScaledVector(chordDir[i], along * chord[i] * 0.5).addScaledVector(thickDir[i], across * thick[i] * 0.5));
    }
    return ring;
  });
  const tip = centres[centres.length - 1].clone();
  const root = centres[0].clone();
  return { geometry: tube(rings, root, tip), rings: rings.length, segments };
}

// Where the flippers meet the body (+z side), for steering in the shader.
const flipperRoot = new THREE.Vector3();

export function whaleGeometry() {
  const L = WHALE_LENGTH, parts: Parts = { pos: [], nor: [], spine: [], skin: [], part: [], index: [] };
  // Body.
  const ringsN = 120, segments = 56, rings: THREE.Vector3[][] = [], us: number[] = [];
  for (let i = 0; i < ringsN; i++) {
    const t = (i + 0.5) / ringsN, u = 0.5 - 0.5 * Math.cos(Math.PI * t);
    const [hw, ht, hb, cy] = station(u);
    us.push(u);
    const ring: THREE.Vector3[] = [];
    const box = 2 / (2 + 0.7 * Math.min(1, Math.max(0, (u - 0.76) / 0.18)));
    for (let j = 0; j < segments; j++) {
      const phi = (j / segments) * Math.PI * 2, c = Math.cos(phi), s = Math.sin(phi);
      const top = c >= 0;
      const fy = Math.sign(c) * Math.pow(Math.abs(c), top ? box : 1);
      const fz = Math.sign(s) * Math.pow(Math.abs(s), top ? box : 1);
      // The tail stock carries a keel along its back.
      const keel = top && u < 0.33 ? 1 - 0.3 * c * c * (1 - u / 0.33) : 1;
      ring.push(new THREE.Vector3((u - 0.5) * L, cy + (top ? ht : hb) * fy, hw * fz * keel));
    }
    rings.push(ring);
  }
  const body = tube(rings, new THREE.Vector3(-L / 2 - 0.02, 0.02, 0), new THREE.Vector3(L / 2 + 0.03, -0.1, 0));
  const bodySpine: number[] = [], bodySkin: number[] = [];
  us.forEach(u => { for (let j = 0; j < segments; j++) { const phi = (j / segments) * Math.PI * 2; bodySpine.push(u); bodySkin.push(u, Math.cos(phi), Math.sin(phi)); } });
  bodySpine.push(0, 1); bodySkin.push(0, 0, 0, 1, 0, 0);
  append(parts, body, bodySpine, bodySkin, 0);

  const xAt = (u: number) => (u - 0.5) * L;
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

  // Dorsal fin, hooked, two thirds of the way back.
  {
    const steps = 12, centres: THREE.Vector3[] = [], chord: number[] = [], thick: number[] = [];
    const [, ht, , cy] = station(0.31), base = cy + ht - 0.1, front = xAt(0.345), back = xAt(0.27), height = 0.55;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const lead = front + (back - 0.22 - front) * Math.pow(t, 0.75);
      const trail = back + (back - 0.22 - back) * t + 0.16 * Math.sin(Math.PI * t) * (1 - t);
      centres.push(new THREE.Vector3((lead + trail) / 2, base + height * t, 0));
      chord.push(Math.max(lead - trail, 0.02) * (1 - 0.15 * t));
      thick.push(0.15 * (1 - t) + 0.02);
    }
    const f = fin(centres, centres.map(() => X), centres.map(() => Z), chord, thick, 14);
    const n = f.geometry.getAttribute('position').count;
    append(parts, f.geometry, Array.from({ length: n }, () => 0.31), Array.from({ length: n }, () => [0.31, 1, 0]).flat(), 2);
  }

  // Flippers: short, slender and pointed, low on the flanks.
  for (const side of [1, -1]) {
    const [hw, , hb, cy] = station(0.72);
    const phi = 2.12, root = new THREE.Vector3(xAt(0.72), cy + hb * Math.cos(phi) * 0.92, side * hw * Math.sin(phi) * 0.92);
    if (side > 0) flipperRoot.copy(root);
    const axis = new THREE.Vector3(-0.58, -0.42, 0.7 * side).normalize();
    const chordDir = X.clone().addScaledVector(axis, -axis.x).normalize();
    const thickDir = new THREE.Vector3().crossVectors(chordDir, axis).normalize().multiplyScalar(side);
    if (thickDir.y < 0) thickDir.negate();
    const steps = 12, centres: THREE.Vector3[] = [], chord: number[] = [], thick: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      centres.push(root.clone().addScaledVector(axis, 1.5 * t).addScaledVector(X, -0.22 * t * t));
      chord.push(0.44 * Math.pow(1 - t, 0.55) * (1 - 0.15 * t) + 0.015);
      thick.push(0.1 * (1 - t) + 0.012);
    }
    const f = fin(centres, centres.map(() => chordDir), centres.map(() => thickDir), chord, thick, 12);
    const pos = f.geometry.getAttribute('position'), n = pos.count, skin: number[] = [];
    const nor = f.geometry.getAttribute('normal');
    for (let i = 0; i < n; i++) skin.push(0.72, nor.getY(i) > 0 ? 1 : -1, 0);
    append(parts, f.geometry, Array.from({ length: n }, () => 0.72), skin, 1);
  }

  // Flukes: broad, swept, notched at the centre.
  for (const side of [1, -1]) {
    const tailX = xAt(0), steps = 14, centres: THREE.Vector3[] = [], chord: number[] = [], thick: number[] = [];
    const lead = [0.3, 0.22, 0.02, -0.25, -0.56], trail = [-0.34, -0.5, -0.53, -0.55, -0.58], at = [0, 0.15, 0.4, 0.7, 1];
    const interp = (arr: number[], t: number) => { let i = 0; while (i < at.length - 2 && t > at[i + 1]) i++; const k = (t - at[i]) / (at[i + 1] - at[i]); const e = k * k * (3 - 2 * k); return arr[i] + (arr[i + 1] - arr[i]) * e; };
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, le = interp(lead, t), te = interp(trail, t);
      centres.push(new THREE.Vector3(tailX + (le + te) / 2, 0.02, side * (0.02 + 1.62 * t)));
      chord.push(Math.max(le - te, 0.02));
      thick.push(0.16 * Math.pow(1 - t, 1.3) + 0.012);
    }
    const f = fin(centres, centres.map(() => X), centres.map(() => Y), chord, thick, 12);
    const nor = f.geometry.getAttribute('normal'), n = nor.count, skin: number[] = [];
    for (let i = 0; i < n; i++) skin.push(0, nor.getY(i) > 0 ? 1 : -1, 0);
    append(parts, f.geometry, Array.from({ length: n }, () => 0), skin, 3);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(parts.pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(parts.nor, 3));
  geometry.setAttribute('aSpine', new THREE.Float32BufferAttribute(parts.spine, 1));
  geometry.setAttribute('aSkin', new THREE.Float32BufferAttribute(parts.skin, 3));
  geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(parts.part, 1));
  geometry.setIndex(parts.index);
  return geometry;
}

// The whale in points of the light field, sampled over its skin. Each point
// keeps its place on the body (and the body's normal there), a tone for the
// skin (slate back, pale belly, pleats, gape, eye, the ridges of the head)
// and three seeds. More points land on the fins than their area would give,
// since they carry the silhouette.
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
// How pale the skin is at a point: 0 black, 1 white.
function skinTone(part: number, u: number, c: number, s: number) {
  // Dorsal fin slate; flippers and flukes slate above and paler beneath.
  if (part > 1.5 && part < 2.5) return 0.15;
  if (part > 0.5) return c < 0 ? (part > 2.5 ? 0.5 : 0.58) : 0.17;
  const phi = Math.abs(Math.atan2(s, c)); // 0 along the back, pi along the belly
  // Countershading: a soft, wavering line that climbs onto the head.
  const wave = 0.5 * Math.sin(u * 57 + phi * 2.3) + 0.5 * Math.sin(u * 23 - phi * 5.1 + 1.3);
  const line = -0.22 + 0.09 * wave + 0.18 * smooth(0.7, 0.92, u);
  const pale = smooth(line + 0.09, line - 0.09, c);
  let tone = 0.15 + 0.5 * pale;
  tone *= 0.9 + 0.1 * Math.sin(u * 211 + phi * 13) * Math.sin(u * 97 - phi * 7);
  // Throat pleats from chin to navel.
  const pleats = smooth(0.47, 0.56, u) * (1 - smooth(0.93, 0.985, u)) * smooth(2.0, 2.35, phi);
  const g = phi * 11, groove = 1 - smooth(0, 0.24, Math.abs(g - Math.floor(g) - 0.5) * 2);
  tone *= 1 - 0.6 * groove * pleats;
  // The gape, sweeping back and down from the tip of the rostrum.
  const gape = 1.98 + (1.6 - 1.98) * smooth(0.775, 1, u);
  tone *= 1 - 0.9 * (1 - smooth(0.012, 0.035, Math.abs(phi - gape))) * smooth(0.765, 0.785, u);
  // The eye, just above the corner of the mouth.
  tone *= 1 - 0.95 * (1 - smooth(0.045, 0.075, Math.hypot((u - 0.79) * WHALE_LENGTH, (phi - 1.74) * 0.8)));
  // The blowhole, and ahead of it the three ridges that run to the tip of the
  // rostrum (the mark of Bryde's and Rice's whales; other rorquals have one).
  tone *= 1 - 0.85 * (1 - smooth(0.03, 0.07, Math.hypot((u - 0.787) * WHALE_LENGTH, phi * 1.6)));
  return tone;
}
function ridgeOf(part: number, u: number, c: number, s: number) {
  if (part > 0.5) return 0;
  const phi = Math.abs(Math.atan2(s, c));
  const head = smooth(0.8, 0.83, u) * (1 - smooth(0.975, 0.995, u));
  return head * Math.max(1 - smooth(0.012, 0.045, phi), 1 - smooth(0.012, 0.045, Math.abs(phi - 0.36)));
}

export function whalePoints(count: number, random: () => number) {
  const geometry = whaleGeometry();
  const P = geometry.getAttribute('position').array as Float32Array;
  const NR = geometry.getAttribute('normal').array as Float32Array;
  const SP = geometry.getAttribute('aSpine').array as Float32Array;
  const SK = geometry.getAttribute('aSkin').array as Float32Array;
  const PT = geometry.getAttribute('aPart').array as Float32Array;
  const index = geometry.getIndex()!.array;
  const tris = index.length / 3, cdf = new Float64Array(tris);
  let total = 0, skin = 0;
  for (let t = 0; t < tris; t++) {
    const a = index[3 * t] * 3, b = index[3 * t + 1] * 3, c = index[3 * t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    skin += area;
    total += area * (PT[index[3 * t]] > 0.5 ? 1.7 : 1);
    cdf[t] = total;
  }
  const body = new Float32Array(count * 4), normal = new Float32Array(count * 4), tone = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = random() * total;
    let lo = 0, hi = tris - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid; }
    const ia = index[3 * lo], ib = index[3 * lo + 1], ic = index[3 * lo + 2];
    const r1 = Math.sqrt(random()), r2 = random();
    const wa = 1 - r1, wb = r1 * (1 - r2), wc = r1 * r2;
    const mix = (arr: Float32Array, stride: number, k: number) => arr[ia * stride + k] * wa + arr[ib * stride + k] * wb + arr[ic * stride + k] * wc;
    let nx = mix(NR, 3, 0), ny = mix(NR, 3, 1), nz = mix(NR, 3, 2);
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const part = PT[ia], u = mix(SP, 1, 0), c = mix(SK, 3, 1), s = mix(SK, 3, 2);
    // The ridges stand a little proud of the head, so they show in profile too.
    const lift = 0.03 * ridgeOf(part, u, c, s);
    body[i * 4] = mix(P, 3, 0) + nx * lift;
    body[i * 4 + 1] = mix(P, 3, 1) + ny * lift;
    body[i * 4 + 2] = mix(P, 3, 2) + nz * lift;
    body[i * 4 + 3] = u;
    normal[i * 4] = nx; normal[i * 4 + 1] = ny; normal[i * 4 + 2] = nz; normal[i * 4 + 3] = part;
    tone[i * 4] = Math.min(1, skinTone(part, u, c, s) + 0.25 * ridgeOf(part, u, c, s));
    tone[i * 4 + 1] = random(); tone[i * 4 + 2] = random(); tone[i * 4 + 3] = random();
  }
  geometry.dispose();
  const points = new THREE.BufferGeometry();
  points.setAttribute('position', new THREE.BufferAttribute(new Uint8Array(count), 1));
  points.setAttribute('aBody', new THREE.BufferAttribute(body, 4));
  points.setAttribute('aNormal', new THREE.BufferAttribute(normal, 4));
  points.setAttribute('aTone', new THREE.BufferAttribute(tone, 4));
  points.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  // Its skin's area, so a point can be sized to the share of it each one covers.
  points.userData.area = skin;
  return points;
}

// Light from the sea becomes the whale and returns to it. Each point drifts
// down the sunbeam from just under the surface to its place on the skin
// (head first, each on its own beat), rides the body as it swims, and later
// rises back up the beam (flukes first). In flight a point is a mote of the
// light field; settled, it takes on the skin there, lit as the water lights
// it, and covers a little of the water behind it, so the whale keeps its
// weight against the bright surface while every point still reads as light.
const whaleVertex = /* glsl */ `
${NOISE}
${WATER_UNIFORMS}
// As in WATER (which also holds the fragment-only shafts).
float causticAt(vec3 p){
  vec2 s = p.xz + uLightUnder.xz * (-p.y / uLightUnder.y);
  return min(texture2D(uCaustics, s / uCausticTile).r, 5.0);
}
vec3 waterFog(vec3 col, vec3 rd, float dist){
  vec3 T = exp(-uWaterExt * dist);
  return col * T + waterRadiance(rd) * (1.0 - T);
}
uniform float uTime;
uniform float uSwim;
uniform float uBeat;
uniform float uLength;
uniform float uTurn;         // curvature of its path toward its side
uniform vec2 uFlip;          // lift of the right and left flippers
uniform vec3 uFlipperRoot;
uniform float uForm;         // the light gathering into the whale, 0 to 1
uniform float uLeave;        // ... and leaving it again
uniform float uDot;          // a point's width on the skin, in world units: finer when more points are drawn
uniform float uProj;         // CSS pixels per unit at unit distance (the view's height over 2 tan(fov/2))
uniform float uPixelRatio;
uniform float uMotion;
uniform float uGlow;         // how much light the points give
uniform float uCover;        // how much of the water behind them they cover
attribute vec4 aBody;        // its place on the whale at rest (x from tail to head), and how far along (0 tail, 1 snout)
attribute vec4 aNormal;      // the normal there, and the part: 0 body, 1 flipper, 2 dorsal fin, 3 flukes
attribute vec4 aTone;        // how pale the skin is there, and three seeds
varying vec4 vColor;         // premultiplied: the light it adds, and how much of the water behind it covers

// The body at rest, bent by the swim: the same stroke, steering flippers and
// flexing flukes that moved the whale when it was a mesh.
vec3 swim(vec3 pos, vec3 nor, float u, float part, out vec3 n){
  if (part > 0.5 && part < 1.5){
    float sideSign = sign(pos.z);
    vec3 pivot = vec3(uFlipperRoot.x, uFlipperRoot.y, sideSign * uFlipperRoot.z);
    float a = -sideSign * (sideSign > 0.0 ? uFlip.x : uFlip.y);
    float c = cos(a), s = sin(a);
    vec3 q = pos - pivot;
    pos = pivot + vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c);
    nor = vec3(nor.x, nor.y * c - nor.z * s, nor.y * s + nor.z * c);
  }
  // The flukes are flexible: their tips trail each stroke.
  if (part > 2.5){
    float span = clamp(abs(pos.z) / 1.64, 0.0, 1.0);
    pos.y -= uBeat * 0.55 * span * span * cos(uSwim);
  }
  // The stroke: a wave running from head to flukes, growing toward the tail.
  const float k = 3.4;
  float env = (1.0 - u) * (1.0 - u);
  float ph = uSwim + u * k;
  float dy = uBeat * (env * sin(ph) - 0.06 * sin(uSwim + 1.2));
  float slope = uBeat * (-2.0 * (1.0 - u) * sin(ph) + env * cos(ph) * k) / uLength;
  float ang = atan(slope);
  float xs = (u - 0.5) * uLength;
  vec3 o = pos - vec3(xs, 0.0, 0.0);
  float ca = cos(ang), sa = sin(ang);
  vec3 p = vec3(xs, dy, 0.0) + vec3(o.x * ca - o.y * sa, o.x * sa + o.y * ca, o.z);
  n = vec3(nor.x * ca - nor.y * sa, nor.x * sa + nor.y * ca, nor.z);
  // Through a turn the whole body follows the curve.
  float sway = uTurn * xs;
  p.z += 0.5 * uTurn * xs * xs;
  n = normalize(vec3(n.x - n.z * sway, n.y, n.z + n.x * sway));
  return p;
}

void main(){
  float u = aBody.w;
  const float st = 1.6;
  float arrive = smoothstep(0.0, 1.0, clamp(uForm * (1.0 + st) - clamp((1.0 - u) * 0.78 + aTone.y * 0.22, 0.0, 1.0) * st, 0.0, 1.0));
  float depart = smoothstep(0.0, 1.0, clamp(uLeave * (1.0 + st) - clamp(u * 0.7 + aTone.z * 0.3, 0.0, 1.0) * st, 0.0, 1.0));
  float here = arrive * (1.0 - depart);
  if (here <= 0.001){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float part = aNormal.w;
  vec3 n;
  vec3 local = swim(aBody.xyz, aNormal.xyz, u, part, n);
  vec3 T = (modelMatrix * vec4(local, 1.0)).xyz;
  vec3 N = normalize(mat3(modelMatrix) * n);

  // In flight: from just under the surface, up the beam the sunlight comes down.
  vec3 L = uLightUnder;
  vec3 e1 = normalize(cross(L, vec3(0.0, 0.0, 1.0)));
  vec3 e2 = cross(L, e1);
  vec3 S = T + L * max((-0.45 - T.y) / L.y, 0.0) + (e1 * (aTone.y - 0.5) + e2 * (aTone.z - 0.5)) * 9.0;
  float travel = sin(3.14159 * here);
  vec3 P = mix(S, T, here);
  if (travel > 0.001) P += flow3(P * 0.09 + aTone.yzw * 6.0 + uTime * 0.06 * uMotion) * travel * 1.5;
  float settle = smoothstep(0.6, 1.0, here);
  // Settled, each point breathes a little on the skin.
  P += N * 0.01 * sin(uTime * (1.1 + aTone.w) + aTone.y * 50.0) * uMotion * settle;

  vec3 toCam = cameraPosition - P;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float ndv = dot(N, V);
  // Fins are thin: seen from either side. The far side of the body is hidden.
  bool fin = part > 0.5;
  vec3 Nf = fin && ndv < 0.0 ? -N : N;
  float facing = fin ? 1.0 : smoothstep(-0.12, 0.28, ndv);

  // The skin there, lit by the water: the sun's caustics from above, the
  // glow of the water around it, a sheen, and a rim against the light.
  float depthW = max(-T.y, 0.0);
  vec3 sunAtt = exp(-uWaterExt * depthW / L.y);
  float caust = mix(1.0, causticAt(T), 0.9);
  float ndl = max(dot(Nf, L), 0.0);
  vec3 col = aTone.x * (uWaterLight * sunAtt * ndl * caust + mix(uWaterDown, uWaterUp, Nf.y * 0.5 + 0.5) * 1.5);
  float nv = abs(ndv);
  vec3 R = reflect(-V, Nf);
  col += waterRadiance(R) * (0.02 + 0.98 * pow(1.0 - nv, 5.0)) * 0.8;
  col += uWaterLight * sunAtt * pow(max(dot(R, L), 0.0), 30.0) * 0.35 * caust;
  col += uWaterUp * pow(1.0 - nv, 4.0) * max(dot(-V, L), 0.0) * 1.5;
  vec3 skin = waterFog(col, -V, dist);
  float cover = settle * facing * uCover;

  // The light each point gives. Settled: a little everywhere, more where the
  // sun and its caustics fall across the back, most along the silhouette, and
  // the odd glint like the sun glitter it came from. In flight: a mote of the
  // light field.
  vec3 warm = vec3(1.0, 0.86, 0.64), cool = vec3(0.62, 0.95, 1.0);
  float sun = ndl * caust * dot(sunAtt, vec3(0.25, 0.45, 0.3));
  float rim = pow(1.0 - nv, 2.5);
  float spark = pow(aTone.w, 12.0) * (0.55 + 0.45 * sin(uTime * (5.0 + 6.0 * aTone.y) * mix(0.3, 1.0, uMotion) + aTone.z * 60.0));
  // (Paler skin gives more, so the pleats, the gape and the eye show.)
  vec3 lightAt = warm * (sun * 0.55 + spark * caust * 0.9) + cool * (0.1 + 0.45 * rim) * (0.3 + 1.25 * aTone.x);
  vec3 glow = lightAt * settle * facing + warm * travel * (0.45 + 1.6 * pow(aTone.w, 6.0));
  // Just under the surface the light is still part of the sea's glitter.
  glow *= smoothstep(-0.2, -1.6, P.y) * uGlow;
  vColor = vec4(skin * cover + glow * exp(-uWaterExt * dist), cover);

  vec4 mv = viewMatrix * vec4(P, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = max(-mv.z, 0.5);
  // In flight the motes are finer, like the glitter they were.
  // Sized on the skin, not the screen, so the whale is as covered on every
  // screen and field of view; more points only make it finer.
  gl_PointSize = clamp((0.8 + 0.5 * aTone.y) * mix(0.55, 1.0, settle) * uDot * uProj * uPixelRatio / depth, 0.0, 16.0 * uPixelRatio);
  // A point smaller than a pixel dims instead of flickering.
  vColor *= clamp(gl_PointSize, 0.0, 1.0);
}
`;

const whaleFragment = /* glsl */ `
varying vec4 vColor;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c) * 4.0;
  if (d >= 1.0) discard;
  float a = exp(-d * 3.2) - 0.04;
  if (a <= 0.0) discard;
  gl_FragColor = vColor * a;
}
`;

// ------------------------------------------------------------------- fish
function fishGeometry() {
  // A slim spindle with a forked tail. Body normals are those of the ellipsoid
  // it approximates, so a dozen triangles still shade like a rounded fish.
  const A = 0.115, B = 0.028, C = 0.014;
  const n = new THREE.Vector3(0.13, 0, 0), t = new THREE.Vector3(-0.1, 0, 0);
  const up = new THREE.Vector3(0.01, 0.03, 0), dn = new THREE.Vector3(0.01, -0.026, 0);
  const l = new THREE.Vector3(0.01, 0.002, 0.014), r = new THREE.Vector3(0.01, 0.002, -0.014);
  const ul = new THREE.Vector3(0.0, 0.02, 0.01), ur = new THREE.Vector3(0.0, 0.02, -0.01);
  const dl = new THREE.Vector3(0.0, -0.018, 0.01), dr = new THREE.Vector3(0.0, -0.018, -0.01);
  const ring = [up, ul, l, dl, dn, dr, r, ur];
  const pos: number[] = [], nor: number[] = [], tailFlag: number[] = [];
  const normalOf = (v: THREE.Vector3) => new THREE.Vector3(v.x / (A * A), v.y / (B * B), v.z / (C * C)).normalize();
  const put = (v: THREE.Vector3, normal: THREE.Vector3, tail: number) => { pos.push(v.x, v.y, v.z); nor.push(normal.x, normal.y, normal.z); tailFlag.push(tail); };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    put(n, new THREE.Vector3(1, 0, 0), 0); put(b, normalOf(b), 0); put(a, normalOf(a), 0);
    put(t, new THREE.Vector3(-1, 0, 0), 0); put(a, normalOf(a), 0); put(b, normalOf(b), 0);
  }
  const tailTop = new THREE.Vector3(-0.155, 0.04, 0), tailBot = new THREE.Vector3(-0.155, -0.038, 0), notch = new THREE.Vector3(-0.135, 0, 0);
  const side = new THREE.Vector3(0, 0, 1);
  for (const [a, b, c] of [[t, tailTop, notch], [t, notch, tailBot]]) { put(a, side, 0); put(b, side, 1); put(c, side, 1); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute('aTail', new THREE.Float32BufferAttribute(tailFlag, 1));
  return geometry;
}

const fishVertex = /* glsl */ `
uniform float uTime;
uniform vec3 uBall;
uniform float uBallRadius;
uniform vec3 uWhaleA;
uniform vec3 uWhaleB;
uniform float uWhaleR;
attribute vec4 aFish;
attribute float aTail;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vBack;
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void main(){
  // Bait ball: every fish circles the same way on its own tipped ring.
  float r = uBallRadius * (0.3 + 0.7 * sqrt(aFish.x));
  float h = aFish.y * 2.0 - 1.0;
  float ring = r * sqrt(max(1.0 - h * h, 0.05));
  float speed = 1.4 + 0.8 * aFish.z;
  float ang = aFish.w * 6.28318 + uTime * speed / ring;
  vec3 local = vec3(cos(ang) * ring, h * r * 0.78, sin(ang) * ring);
  vec3 vel = vec3(-sin(ang), 0.0, cos(ang));
  mat3 tilt = rotX((fract(aFish.x * 13.7) - 0.5) * 0.8) * rotZ((fract(aFish.y * 7.3) - 0.5) * 0.8);
  local = tilt * local;
  vel = tilt * vel;
  local.y += sin(uTime * (0.6 + aFish.z) + aFish.w * 20.0) * 0.12;
  vec3 p = uBall + local;
  // Make way for the whale.
  vec3 ab = uWhaleB - uWhaleA;
  float t = clamp(dot(p - uWhaleA, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  vec3 d = p - (uWhaleA + ab * t);
  float dl = max(length(d), 1e-3);
  float push = (1.0 - smoothstep(uWhaleR * 0.8, uWhaleR * 3.4, dl)) * uWhaleR * 2.4;
  p += d / dl * push;
  vec3 fwd = normalize(vel + d / dl * min(push, 1.0) * 0.8);
  vec3 side = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, fwd);
  vec3 lp = position;
  float beat = sin(uTime * 17.0 + aFish.w * 40.0);
  lp.z += aTail * beat * 0.035 + beat * 0.012 * max(-lp.x, 0.0) * 6.0;
  vec3 world = p + fwd * lp.x + up * lp.y + side * lp.z;
  vNormal = normalize(fwd * normal.x + up * normal.y + side * normal.z);
  vBack = clamp(position.y * 36.0 + 0.5, 0.0, 1.0);
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const fishFragment = /* glsl */ `
${WATER}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vBack;
void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec3 R = reflect(-V, N);
  float depth = max(-vWorld.y, 0.0);
  vec3 sunAtt = exp(-uWaterExt * depth / uLightUnder.y);
  // Silver flanks are mirrors: they flash as each fish turns into the light.
  float flash = pow(max(dot(R, uLightUnder), 0.0), 10.0);
  vec3 silver = waterRadiance(R) * 1.7 + uWaterLight * sunAtt * flash * 2.4;
  vec3 back = vec3(0.03, 0.08, 0.09) * (mix(uWaterDown, uWaterUp, 0.8) * 3.0 + uWaterLight * sunAtt * 0.3);
  vec3 col = mix(silver, back, smoothstep(0.45, 0.85, vBack));
  gl_FragColor = vec4(min(waterFog(col, -V, dist), vec3(32.0)), 1.0);
}
`;

// ------------------------------------------------------- particulate, bubbles
const snowVertex = /* glsl */ `
${WATER_UNIFORMS}
uniform float uTime;
uniform vec3 uAnchor;
uniform float uPixelRatio;
uniform float uMotion;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec3 span = vec3(34.0, 22.0, 34.0);
  vec3 drift = vec3(0.16, -0.06, 0.07) * uTime * uMotion;
  vec3 cell = aSeed.xyz * span + drift + sin(uTime * 0.4 * uMotion + aSeed.w * 30.0 + vec3(0.0, 1.7, 3.1)) * 0.12;
  vec3 rel = mod(cell - uAnchor + span * 0.5, span) - span * 0.5;
  vec3 p = uAnchor + rel;
  vec3 e = abs(rel) / (span * 0.5);
  float edge = 1.0 - smoothstep(0.75, 1.0, max(e.x, max(e.y, e.z)));
  edge *= smoothstep(-0.2, -1.2, p.y);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = max(-mv.z, 0.1);
  gl_PointSize = clamp(uPixelRatio * (0.35 + 0.9 * aSeed.w) * 20.0 / depth, 0.0, 10.0 * uPixelRatio);
  vec3 rd = normalize(p - cameraPosition);
  float lit = 0.4 + 8.0 * hgPhase(dot(rd, uLightUnder), 0.75);
  vColor = (uWaterUp * 1.4 + uWaterLight * 0.06 * lit) * exp(-uWaterExt * depth) * (0.5 + aSeed.w);
  vAlpha = edge * smoothstep(0.5, 2.5, depth) * clamp(gl_PointSize, 0.0, 1.0);
}
`;

const snowFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float a = exp(-dot(c, c) * 14.0) - 0.04;
  if (a <= 0.0 || vAlpha <= 0.001) discard;
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}
`;

const bubbleVertex = /* glsl */ `
${WATER_UNIFORMS}
uniform float uAge;
uniform vec3 uOrigin;
uniform vec3 uForward;
uniform float uPointScale;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;
void main(){
  // The air carried down by the plunge: a cloud around the lens that breaks up
  // and streams back toward the light within a couple of seconds.
  float age = uAge - aSeed.w * 0.25;
  vec3 spread = normalize(aSeed.xyz - 0.5 + vec3(0.0, -0.35, 0.0)) * (0.6 + 2.4 * aSeed.y);
  vec3 p = uOrigin + vec3(0.0, -1.3, 0.0) + uForward * (1.0 + 1.6 * aSeed.x) + spread;
  float size = 0.008 + 0.05 * pow(aSeed.z, 2.4);
  float t = max(age, 0.0);
  p.y += -1.1 * t * exp(-t * 3.0) + (0.5 + size * 22.0) * t;
  p.xz += sin(t * (5.0 + aSeed.x * 5.0) + aSeed.y * 20.0) * (0.03 + size * 1.5) * vec2(1.0, 0.7);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = max(-mv.z, 0.05);
  gl_PointSize = clamp(size * uPointScale / depth, 0.0, 44.0);
  vAlpha = step(0.0, age) * (1.0 - smoothstep(1.2, 2.8, age)) * smoothstep(-0.02, -0.15, p.y) * smoothstep(0.3, 0.9, depth);
  vColor = uWaterUp * 3.0 + uWaterLight * 0.14;
}
`;

const bubbleFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0 || vAlpha <= 0.001) discard;
  // A bubble is a thin bright rim, where light reflects totally, and a highlight.
  float rim = smoothstep(0.7, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));
  float hi = smoothstep(0.28, 0.0, length(c - vec2(-0.34, 0.38)));
  float a = rim * 0.7 + hi * 0.9;
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}
`;

// A smooth, tiling pattern for the shafts of light: two independent layers
// (red and green) of cosines with whole-number frequencies, so it wraps seamlessly.
function beamTexture(random: () => number) {
  const N = 128, data = new Uint8Array(N * N * 4);
  const layer = () => {
    const waves: [number, number, number, number][] = [];
    while (waves.length < 22) {
      const fx = Math.round((random() * 2 - 1) * 5), fy = Math.round((random() * 2 - 1) * 5);
      if (fx || fy) waves.push([fx, fy, random() * Math.PI * 2, 1 / Math.hypot(fx, fy)]);
    }
    const out = new Float32Array(N * N);
    let lo = Infinity, hi = -Infinity;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0;
      for (const [fx, fy, ph, a] of waves) v += a * Math.cos((2 * Math.PI * (fx * x + fy * y)) / N + ph);
      out[y * N + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    return out.map(v => (v - lo) / (hi - lo));
  };
  const r = layer(), g = layer();
  for (let i = 0; i < N * N; i++) { data[i * 4] = r[i] * 255; data[i * 4 + 1] = g[i] * 255; data[i * 4 + 3] = 255; }
  const texture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// ---------------------------------------------------------------- system
export type Depths = ReturnType<typeof createDepths>;

export function createDepths(options: { tier: 'ultra' | 'high' | 'mobile'; motion: number; time: { value: number }; random: () => number; floorGrid: THREE.BufferGeometry; whaleCount: number }) {
  const mobile = options.tier === 'mobile';
  const res = 512, grid = mobile ? 128 : 168, tile = 26;
  const target = new THREE.WebGLRenderTarget(res, res, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });

  const beams = beamTexture(options.random);
  // The caustics again, box-blurred into a small texture: the shafts' cross-section.
  const beamTarget = new THREE.WebGLRenderTarget(64, 64, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });
  const blurMaterial = new THREE.ShaderMaterial({
    uniforms: { tSource: { value: target.texture } }, toneMapped: false, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSource;
      varying vec2 vUv;
      void main(){
        float sum = 0.0;
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
          sum += min(texture2D(tSource, vUv + vec2(float(x), float(y)) * (1.0 / 220.0)).r, 6.0);
        }
        gl_FragColor = vec4(sum / 25.0, 0.0, 0.0, 1.0);
      }
    `,
  });
  const blurQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMaterial);
  blurQuad.frustumCulled = false;
  const blurScene = new THREE.Scene();
  blurScene.add(blurQuad);
  const water = {
    uUnder: { value: 0 },
    uLightUnder: { value: new THREE.Vector3(0, 1, 0) },
    uWaterExt: { value: new THREE.Vector3(0.24, 0.052, 0.04) },
    uWaterUp: { value: new THREE.Color() },
    uWaterDown: { value: new THREE.Color() },
    uWaterLight: { value: new THREE.Color() },
    uShafts: { value: 1 },
    uShaftSteps: { value: mobile ? 10 : 16 },
    uCaustics: { value: target.texture },
    uBeams: { value: beamTarget.texture },
    uBeamNoise: { value: beams },
    uCausticTile: { value: tile },
    uWaterTime: options.time,
  };
  const defines = { SHAFT_STEPS: mobile ? 10 : 16 };

  // Caustic generator: its own tiny scene, drawn straight into clip space.
  const plane = new THREE.InstancedBufferGeometry();
  const gridPos: number[] = [], gridIndex: number[] = [];
  for (let j = 0; j <= grid; j++) for (let i = 0; i <= grid; i++) gridPos.push(i / grid, j / grid);
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
    const a = j * (grid + 1) + i, b = a + 1, c = a + grid + 1, d = c + 1;
    gridIndex.push(a, b, c, b, d, c);
  }
  plane.setAttribute('aGrid', new THREE.Float32BufferAttribute(gridPos, 2));
  plane.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(gridPos.length / 2 * 3), 3));
  plane.setIndex(gridIndex);
  const tiles: number[] = [];
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) tiles.push(x, y);
  plane.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(tiles), 2));
  plane.instanceCount = 9;
  const causticMaterial = new THREE.ShaderMaterial({
    vertexShader: causticVertex, fragmentShader: causticFragment,
    uniforms: { uTime: { value: 0 }, uTile: { value: tile }, uLight: { value: new THREE.Vector3(0, -1, 0) }, uDepth: { value: 10 }, uTexel: { value: tile / res } },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const causticMesh = new THREE.Mesh(plane, causticMaterial);
  causticMesh.frustumCulled = false;
  const causticScene = new THREE.Scene();
  causticScene.add(causticMesh);
  const causticCamera = new THREE.Camera();

  const group = new THREE.Group();

  // Sand.
  const floorMaterial = new THREE.ShaderMaterial({
    vertexShader: floorVertex, fragmentShader: floorFragment, defines, toneMapped: false,
    uniforms: { ...water, uGridCenter: { value: new THREE.Vector2() }, uFloor: { value: 21 } },
  });
  const floor = new THREE.Mesh(options.floorGrid, floorMaterial);
  floor.frustumCulled = false;
  group.add(floor);

  // The whale, in points of light. Premultiplied blending: each point adds
  // its light and covers a little of what lies behind it.
  const whaleMaterial = new THREE.ShaderMaterial({
    vertexShader: whaleVertex, fragmentShader: whaleFragment, defines, toneMapped: false,
    uniforms: {
      ...water, uTime: options.time, uSwim: { value: 0 }, uBeat: { value: 0.34 }, uLength: { value: WHALE_LENGTH },
      uTurn: { value: 0 }, uFlip: { value: new THREE.Vector2() }, uFlipperRoot: { value: flipperRoot },
      uForm: { value: 0 }, uLeave: { value: 0 }, uDot: { value: 0.08 }, uProj: { value: 480 }, uPixelRatio: { value: 1 }, uMotion: { value: options.motion },
      uGlow: { value: 1 }, uCover: { value: 0.85 },
    },
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const whale = new THREE.Points(whalePoints(options.whaleCount, options.random), whaleMaterial);
  whale.frustumCulled = false;
  whale.renderOrder = 6;
  group.add(whale);

  // The bait ball.
  const fishCount = mobile ? 800 : 1600;
  const fishBase = fishGeometry();
  const fish = new THREE.InstancedBufferGeometry();
  fish.setAttribute('position', fishBase.getAttribute('position'));
  fish.setAttribute('normal', fishBase.getAttribute('normal'));
  fish.setAttribute('aTail', fishBase.getAttribute('aTail'));
  const fishSeeds = new Float32Array(fishCount * 4);
  for (let i = 0; i < fishSeeds.length; i++) fishSeeds[i] = options.random();
  fish.setAttribute('aFish', new THREE.InstancedBufferAttribute(fishSeeds, 4));
  fish.instanceCount = fishCount;
  const fishMaterial = new THREE.ShaderMaterial({
    vertexShader: fishVertex, fragmentShader: fishFragment, defines, toneMapped: false, side: THREE.DoubleSide,
    uniforms: {
      ...water, uTime: options.time, uBall: { value: new THREE.Vector3(-40, -9, 52) }, uBallRadius: { value: 2.5 },
      uWhaleA: { value: new THREE.Vector3(0, -100, 0) }, uWhaleB: { value: new THREE.Vector3(0, -100, 1) }, uWhaleR: { value: 1.1 },
    },
  });
  const school = new THREE.Mesh(fish, fishMaterial);
  school.frustumCulled = false;
  group.add(school);

  // Particulate drifting in the water.
  const snowCount = mobile ? 1600 : 3200;
  const snowSeeds = new Float32Array(snowCount * 4);
  for (let i = 0; i < snowSeeds.length; i++) snowSeeds[i] = options.random();
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(snowCount * 3), 3));
  snowGeometry.setAttribute('aSeed', new THREE.BufferAttribute(snowSeeds, 4));
  const snowMaterial = new THREE.ShaderMaterial({
    vertexShader: snowVertex, fragmentShader: snowFragment, toneMapped: false,
    uniforms: { ...water, uTime: options.time, uAnchor: { value: new THREE.Vector3() }, uPixelRatio: { value: 1 }, uMotion: { value: options.motion } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const snow = new THREE.Points(snowGeometry, snowMaterial);
  snow.frustumCulled = false;
  snow.renderOrder = 7;
  group.add(snow);

  // The bubbles of the plunge.
  const bubbleCount = mobile ? 110 : 180;
  const bubbleSeeds = new Float32Array(bubbleCount * 4);
  for (let i = 0; i < bubbleSeeds.length; i++) bubbleSeeds[i] = options.random();
  const bubbleGeometry = new THREE.BufferGeometry();
  bubbleGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bubbleCount * 3), 3));
  bubbleGeometry.setAttribute('aSeed', new THREE.BufferAttribute(bubbleSeeds, 4));
  const bubbleMaterial = new THREE.ShaderMaterial({
    vertexShader: bubbleVertex, fragmentShader: bubbleFragment, toneMapped: false,
    uniforms: { ...water, uAge: { value: 99 }, uOrigin: { value: new THREE.Vector3() }, uForward: { value: new THREE.Vector3(0, 0, -1) }, uPointScale: { value: 800 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const bubbles = new THREE.Points(bubbleGeometry, bubbleMaterial);
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 8;
  group.add(bubbles);

  const renderCaustics = (renderer: THREE.WebGLRenderer, light: THREE.Vector3) => {
    causticMaterial.uniforms.uTime.value = options.time.value;
    causticMaterial.uniforms.uLight.value.copy(light);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.clear(true, false, false);
    renderer.render(causticScene, causticCamera);
    renderer.setRenderTarget(beamTarget);
    renderer.render(blurScene, causticCamera);
    renderer.setRenderTarget(previous);
  };

  return {
    group, water, floor, whale, school, snow, bubbles, causticScene, causticCamera, target, blurScene, beamTarget,
    floorUniforms: floorMaterial.uniforms, whaleUniforms: whaleMaterial.uniforms, fishUniforms: fishMaterial.uniforms,
    snowUniforms: snowMaterial.uniforms, bubbleUniforms: bubbleMaterial.uniforms,
    whaleLength: WHALE_LENGTH, whaleCount: options.whaleCount, fishCount, shaftSteps: defines.SHAFT_STEPS,
    renderCaustics,
    dispose: () => {
      target.dispose(); beamTarget.dispose(); beams.dispose(); plane.dispose(); causticMaterial.dispose(); blurMaterial.dispose(); blurQuad.geometry.dispose(); fishBase.dispose();
    },
  };
}
