// Lodestar — a real-time graphics journey for Compass Loft.
//
// One renderer and one camera fly through a single world: a nebula that
// becomes the Compass Loft star, a procedural Gulf at golden hour, a dive
// beneath it to a whale crossing the light, the real night sky turning around
// the North Star, Florida and the Gulf Coast drawn in light, and the star
// again over Pensacola. Everything is computed on the visitor's GPU.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import {
  skyVertex, skyFragment, oceanVertex, oceanFragment, particleVertex, particleFragment,
  linkVertex, linkFragment, lensShader, shaftShader, WAVE_TABLE,
} from './shaders';
import { createDepths } from './underwater';
import { at, track } from './timeline';
import { GEO_BOX, COAST, COAST_NEAR, BORDERS, BORDERS_NEAR, LAND, CITIES, REACH, STATES, kmFromHome } from './geo';
import { stars as starCatalogue, STAR_COUNT, POLARIS } from './sky';

export type LodestarTier = 'ultra' | 'high' | 'mobile';
export type LodestarStats = { particles: number; width: number; height: number; fps: number; scale: number; tier: LodestarTier; level: number };
export type CityMark = { name: string; x: number; y: number; show: number };
export type LodestarEngine = {
  setProgress: (p: number) => void;
  setPointer: (x: number, y: number, force: number) => void;
  setPaused: (paused: boolean) => void;
  resize: () => void;
  stats: () => LodestarStats;
  cities: () => CityMark[];
  renderOnce: (p: number) => void;
  dispose: () => void;
};

// ---------------------------------------------------------------- geography
const LON0 = -87.35, LAT0 = 30.47, KZ = 46, KX = KZ * Math.cos(LAT0 * Math.PI / 180);
const lonToX = (lon: number) => (lon - LON0) * KX;
const latToZ = (lat: number) => -(lat - LAT0) * KZ;

// The Compass Loft star, from the brand artwork's polygon.
const STAR_POLYGON = [616, 305, 639, 305, 639, 505, 738, 405, 760, 428, 661, 521, 860, 521, 860, 548, 660, 548, 760, 640, 738, 660, 639, 562, 639, 759, 615, 759, 615, 564, 520, 660, 498, 638, 598, 548, 395, 548, 395, 520, 598, 520, 497, 428, 518, 407, 615, 505];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function starPoints(count: number, random: () => number, parts: Float32Array) {
  const pts: [number, number][] = [];
  for (let i = 0; i < STAR_POLYGON.length; i += 2) pts.push([(STAR_POLYGON[i] - 627.5) / 232.5, -(STAR_POLYGON[i + 1] - 532) / 232.5]);
  const edges = pts.map((p, i) => [p, pts[(i + 1) % pts.length]] as const);
  const lengths = edges.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  const perimeter = lengths.reduce((a, b) => a + b, 0);
  const inside = (x: number, y: number) => {
    let hit = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const out = new Float32Array(count * 3);
  for (let n = 0; n < count; n++) {
    let x = 0, y = 0;
    const r = random();
    parts[n] = r < 0.7 ? 0 : r < 0.76 ? 1 : 2;
    if (r < 0.7) {
      let d = random() * perimeter, e = 0;
      while (d > lengths[e]) d -= lengths[e++];
      const [a, b] = edges[e], t = d / lengths[e];
      x = a[0] + (b[0] - a[0]) * t + (random() - 0.5) * 0.006;
      y = a[1] + (b[1] - a[1]) * t + (random() - 0.5) * 0.006;
    } else if (r < 0.76) {
      const ang = random() * Math.PI * 2, rad = Math.pow(random(), 2.2) * 0.13;
      x = Math.cos(ang) * rad; y = Math.sin(ang) * rad;
    } else {
      do { x = (random() * 2 - 1); y = (random() * 2 - 1); } while (!inside(x, y));
    }
    out[n * 3] = x; out[n * 3 + 1] = y; out[n * 3 + 2] = (random() - 0.5) * 0.012;
  }
  return out;
}

// The land, rasterized. Red is any land; green is the map's subject: Florida,
// and home's side of the Alabama line, fading out beyond Mobile Bay.
function landCanvas() {
  const [w, s, e, n] = GEO_BOX;
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = Math.round((1024 * ((n - s) * KZ)) / ((e - w) * KX));
  const ctx = canvas.getContext('2d')!;
  const toX = (lon: number) => ((lon - w) / (e - w)) * canvas.width, toY = (lat: number) => ((n - lat) / (n - s)) * canvas.height;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const all = new Path2D(), florida = new Path2D(), others = new Path2D();
  for (const { fl, ring } of LAND) {
    for (const path of [all, fl ? florida : others]) {
      for (let i = 0; i < ring.length; i += 2) {
        if (i === 0) path.moveTo(toX(ring[i]), toY(ring[i + 1])); else path.lineTo(toX(ring[i]), toY(ring[i + 1]));
      }
      path.closePath();
    }
  }
  ctx.fillStyle = '#f00';
  ctx.fill(all, 'evenodd');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0f0';
  ctx.fill(florida, 'evenodd');
  const perKm = canvas.width / ((e - w) * 111 * Math.cos((30 * Math.PI) / 180));
  const home = ctx.createRadialGradient(toX(-87.55), toY(30.55), 55 * perKm, toX(-87.55), toY(30.55), 150 * perKm);
  home.addColorStop(0, 'rgba(0,255,0,1)'); home.addColorStop(1, 'rgba(0,255,0,0)');
  ctx.save();
  ctx.clip(others, 'evenodd');
  ctx.fillStyle = home;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  return canvas;
}

// How bright the map is at a distance from Pensacola: home at full strength,
// fading across the Panhandle and down the peninsula toward Tampa and Miami.
const reachOf = (km: number) => 0.22 + 0.78 * Math.exp(-Math.max(km - 60, 0) / 330);
// Where the particle budget goes: richest close to home, where the camera flies
// low, yet a continuous line everywhere, since the whole state is seen from altitude.
const densityOf = (km: number) => 0.24 + 0.76 * Math.exp(-km / 170);
// The neighbouring states sit in the periphery: lit like home along the
// Alabama shore, then quieter, and fading out before the edges of the data.
const nearOf = (km: number) => 0.3 + 0.7 * Math.exp(-Math.max(km - 95, 0) / 55);
function edgeOf(lon: number, lat: number) {
  const [w, s, e, n] = GEO_BOX;
  const d = Math.min(lon - w, e - lon, lat - s, n - lat);
  const t = Math.max(0, Math.min(1, d / 1.1));
  return t * t * (3 - 2 * t);
}

// A polyline's segments, each weighted for sampling and carrying the distance
// along its line (in world units) at which it starts.
type Segment = [x0: number, y0: number, x1: number, y1: number, weight: number, fl: number, along: number, length: number];
function segmentsOf(lines: number[][], fl: number, weigh: (len: number, lon: number, lat: number) => number, list: Segment[]) {
  const c = Math.cos(LAT0 * Math.PI / 180);
  for (const line of lines) {
    let along = 0;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const len = Math.hypot((line[i + 2] - line[i]) * c, line[i + 3] - line[i + 1]);
      list.push([line[i], line[i + 1], line[i + 2], line[i + 3], weigh(len, (line[i] + line[i + 2]) / 2, (line[i + 1] + line[i + 3]) / 2), fl, along, len * KZ]);
      along += len * KZ;
    }
  }
  return list;
}
// Picks a point on the segments in proportion to their weight. Writes lon,
// lat, the Florida flag, the segment's direction, and the distance along the line.
function picker(list: Segment[], random: () => number) {
  const cumulative = new Float64Array(list.length);
  let total = 0;
  list.forEach((seg, i) => { total += seg[4]; cumulative[i] = total; });
  return (out: number[]) => {
    const d = random() * total;
    let lo = 0, hi = list.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cumulative[mid] < d) lo = mid + 1; else hi = mid; }
    const [x0, y0, x1, y1, , fl, along, length] = list[lo], t = random();
    out[0] = x0 + (x1 - x0) * t; out[1] = y0 + (y1 - y0) * t; out[2] = fl; out[3] = x1 - x0; out[4] = y1 - y0; out[5] = along + length * t;
    return out;
  };
}

function mapPoints(count: number, random: () => number, landMask: HTMLCanvasElement) {
  const pos = new Float32Array(count * 3), kind = new Float32Array(count), reach = new Float32Array(count * 2);
  const [w, s, e, n] = GEO_BOX;
  const mask = landMask.getContext('2d')!.getImageData(0, 0, landMask.width, landMask.height).data;
  const maskAt = (lon: number, lat: number, channel: number) => {
    const x = Math.floor(((lon - w) / (e - w)) * landMask.width), y = Math.floor(((n - lat) / (n - s)) * landMask.height);
    return x >= 0 && y >= 0 && x < landMask.width && y < landMask.height && mask[(y * landMask.width + x) * 4 + channel] > 127;
  };
  // One pool for every coast, so home runs unbroken across the Alabama line.
  const coastSegments = segmentsOf(COAST, 1, (len, lon, lat) => len * densityOf(kmFromHome(lon, lat)), []);
  segmentsOf(COAST_NEAR, 0, (len, lon, lat) => len * densityOf(kmFromHome(lon, lat)) * nearOf(kmFromHome(lon, lat)) * edgeOf(lon, lat), coastSegments);
  const onCoast = picker(coastSegments, random);
  const floridaCoast = picker(segmentsOf(COAST, 1, (len, lon, lat) => len * densityOf(kmFromHome(lon, lat)), []), random);
  // State lines, drawn as a map draws them: dashed.
  const borderSegments = segmentsOf(BORDERS, 1, len => len, []);
  segmentsOf(BORDERS_NEAR, 0, (len, lon, lat) => len * 0.75 * edgeOf(lon, lat), borderSegments);
  const onBorder = picker(borderSegments, random);
  // Every light, home cities first; farther cities carry less weight.
  const lights = [
    ...CITIES.map(([, lon, lat], i) => ({ lon, lat, weight: [0.34, 0.14, 0.14, 0.12, 0.1, 0.16][i] * 2.2, home: true })),
    ...REACH.map(([, lon, lat, weight]) => ({ lon, lat, weight: weight * 0.22 * reachOf(kmFromHome(lon, lat)), home: false })),
  ];
  const lightTotal = lights.reduce((sum, l) => sum + l.weight, 0);
  const hit = [0, 0, 0, 0, 0, 0];
  const cosLat = Math.cos(LAT0 * Math.PI / 180);
  for (let i = 0; i < count; i++) {
    let lon = 0, lat = 0, k = 0, y = 0.6, fl = 1;
    const r = random();
    if (r < 0.42) {
      onCoast(hit); [lon, lat, fl] = hit;
      lon += (random() - 0.5) * 0.004; lat += (random() - 0.5) * 0.004;
      k = 0; y = 0.7 + random() * 0.15;
    } else if (r < 0.66) {
      // Florida's land in full, its neighbours' only sparsely.
      for (;;) {
        lon = w + random() * (e - w); lat = s + random() * (n - s);
        if (!maskAt(lon, lat, 0)) continue;
        fl = maskAt(lon, lat, 1) ? 1 : 0;
        const km = kmFromHome(lon, lat);
        if (random() < densityOf(km) * (fl ? 1 : 0.3 * nearOf(km) * edgeOf(lon, lat))) break;
      }
      k = 1; y = 0.55;
    } else if (r < 0.83) {
      let c = 0, pick = random() * lightTotal;
      while (c < lights.length - 1 && pick > lights[c].weight) pick -= lights[c++].weight;
      const light = lights[c], ang = random() * Math.PI * 2, rad = Math.pow(random(), 1.8) * 0.06 * (c === 0 ? 1.4 : light.home ? 1 : 1.3);
      lon = light.lon + Math.cos(ang) * rad / cosLat; lat = light.lat + Math.sin(ang) * rad;
      k = 2; y = 0.8 + random() * 0.4;
    } else if (r < 0.92) {
      // Dashes about 9 km long with 6 km gaps (one unit is about 2.4 km).
      do { onBorder(hit); [lon, lat, fl] = hit; } while ((hit[5] / 6.2) % 1 > 0.6);
      k = 4; y = 0.62;
    } else {
      // A whisper of the shoreline's reflection, just offshore.
      floridaCoast(hit);
      const len = Math.hypot(hit[3] * cosLat, hit[4]) || 1, off = 0.02 + random() * 0.14;
      let nx = -hit[4] / len, ny = (hit[3] * cosLat) / len;
      if (maskAt(hit[0] + (nx * off) / cosLat, hit[1] + ny * off, 0)) { nx = -nx; ny = -ny; }
      lon = hit[0] + (nx * off) / cosLat; lat = hit[1] + ny * off;
      k = 3; y = 0.5;
    }
    const km = kmFromHome(lon, lat);
    pos[i * 3] = lonToX(lon); pos[i * 3 + 1] = y; pos[i * 3 + 2] = latToZ(lat);
    kind[i] = k;
    reach[i * 2] = reachOf(km) * (fl ? 1 : nearOf(km) * edgeOf(lon, lat));
    reach[i * 2 + 1] = Math.min(1, km / 900);
  }
  return { pos, kind, reach };
}

// ---------------------------------------------------------------------- sky
// The night sky over Pensacola, from the real catalogue. Facing north, the sky
// turns about the celestial pole, which stands as high as the latitude.
const SKY_LAT = (30.42 * Math.PI) / 180;
// Sidereal time when the long exposure opens (9.5 h: the Big Dipper climbing
// on the right of the North Star, Cassiopeia low on the left), and how far
// the sky turns while it runs (5.5 hours of the night).
const SKY_LST0 = (9.5 / 24) * Math.PI * 2, SKY_SPAN = (5.5 / 24) * Math.PI * 2, SKY_RADIUS = 1500;
/** Direction of a star at hour angle h and declination d: x east, y up, z south. */
function skyDirection(h: number, d: number, out: THREE.Vector3) {
  const cd = Math.cos(d), sd = Math.sin(d), ch = Math.cos(h), sl = Math.sin(SKY_LAT), cl = Math.cos(SKY_LAT);
  return out.set(-cd * Math.sin(h), cd * ch * cl + sd * sl, cd * ch * sl - sd * cl);
}

// Every particle's place in the sky. Each star is one bright particle (its
// head) plus a trail of particles spread along the arc it sweeps as the sky
// turns; brighter stars get longer-lived, denser trails. The heads come first in
// the buffer, so a slower device that draws fewer particles keeps every star.
// The rest are a haze along the Milky Way.
function skyPoints(count: number, random: () => number) {
  const catalogue = starCatalogue();
  const sky = new Float32Array(count * 4), tone = new Float32Array(count * 4);
  const brightness = (mag: number) => Math.pow(10, -0.25 * (mag - 2));
  // Trails go where they will be seen: to bright stars, and to the stars
  // high in the north that the view around the pole takes in.
  const weights = Array.from({ length: STAR_COUNT }, (_, i) =>
    (1 + 9 * Math.pow(10, -0.2 * catalogue[i * 4 + 2])) * (0.15 + 0.85 * THREE.MathUtils.smoothstep(catalogue[i * 4 + 1], 0.35, 1.05)));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const trailBudget = Math.max(0, Math.floor(count * 0.82) - STAR_COUNT);
  const counts = weights.map(w => Math.max(1, Math.floor((trailBudget * w) / totalWeight)));
  for (let i = 0; i < STAR_COUNT && i < count; i++) {
    sky.set([catalogue[i * 4], catalogue[i * 4 + 1], 1, 1], i * 4);
    tone.set([brightness(catalogue[i * 4 + 2]), catalogue[i * 4 + 3], counts[i], 0], i * 4);
  }
  // Trail particles, shuffled through the rest of the buffer.
  const slots: number[] = [];
  for (let i = STAR_COUNT; i < count; i++) slots.push(i);
  for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
  let next = 0;
  for (let i = 0; i < STAR_COUNT && next < slots.length; i++) {
    for (let k = 0; k < counts[i] && next < slots.length; k++) {
      const n = slots[next++];
      sky.set([catalogue[i * 4], catalogue[i * 4 + 1], (k + random() * 0.9) / counts[i], 0], n * 4);
      tone.set([brightness(catalogue[i * 4 + 2]), catalogue[i * 4 + 3], counts[i], 0], n * 4);
    }
  }
  // The Milky Way: points scattered about the galactic plane (converted from
  // galactic to J2000 equatorial coordinates), thickest through Cygnus and Cassiopeia.
  const g = [[-0.0548755604, 0.4941094279, -0.8676661490], [-0.8734370902, -0.4448296300, -0.1980763734], [-0.4838350155, 0.7469822445, 0.4559837762]];
  while (next < slots.length) {
    const l = random() * Math.PI * 2;
    const spread = 0.05 + 0.05 * random() * random();
    const b = (random() + random() + random() - 1.5) * spread * 1.4;
    const along = 0.55 + 0.45 * Math.cos(l - 1.4) * Math.cos(l - 1.4);
    if (random() > along) continue;
    const x = Math.cos(b) * Math.cos(l), y = Math.cos(b) * Math.sin(l), z = Math.sin(b);
    const ex = g[0][0] * x + g[0][1] * y + g[0][2] * z, ey = g[1][0] * x + g[1][1] * y + g[1][2] * z, ez = g[2][0] * x + g[2][1] * y + g[2][2] * z;
    const ra = Math.atan2(ey, ex), dec = Math.asin(Math.max(-1, Math.min(1, ez)));
    if (dec < -0.1) continue;
    const n = slots[next++];
    sky.set([ra < 0 ? ra + Math.PI * 2 : ra, dec, random(), 2], n * 4);
    tone.set([0.05 + 0.07 * random() * along, 0.3 + random() * 0.8, 1, 0], n * 4);
  }
  return { sky, tone };
}

// When the starlight comes down to the coast, each particle should fall onto
// the part of the map beneath where it shone, not cross the sky to reach it.
// So the map's points are dealt out to the particles in order of bearing: a
// point's bearing from where the camera watches the fall, matched to the
// bearing of the particle's place in the sky when the long exposure closes.
// Within each narrow run of bearings the lowest stars take the nearest lights
// and the highest the farthest, so as the sky empties from the horizon up the
// coast fills from the shore out, and no stream of light crosses another.
// Each particle keeps its height in the sky (aSkyTone.w) to time its fall.
const FALL_EYE = new THREE.Vector3(-18, 17, 71);
function pairSkyToMap(map: { pos: Float32Array; kind: Float32Array; reach: Float32Array }, night: { sky: Float32Array; tone: Float32Array }, count: number) {
  const BINS = 4096, GROUP = 96, dir = new THREE.Vector3();
  const skyBin = new Uint16Array(count), mapBin = new Uint16Array(count);
  const height = new Float32Array(count), near = new Float32Array(count);
  const toBin = (bearing: number) => Math.min(BINS - 1, Math.max(0, Math.floor(((bearing / Math.PI) * 0.5 + 0.5) * BINS)));
  for (let i = 0; i < count; i++) {
    skyDirection(SKY_LST0 + SKY_SPAN * night.sky[i * 4 + 2] - night.sky[i * 4], night.sky[i * 4 + 1], dir);
    skyBin[i] = toBin(Math.atan2(dir.x, -dir.z));
    height[i] = Math.asin(Math.max(-1, Math.min(1, dir.y)));
    night.tone[i * 4 + 3] = Math.min(1, Math.max(0, (height[i] + 0.05) / 0.95));
    const dx = map.pos[i * 3] - FALL_EYE.x, dz = map.pos[i * 3 + 2] - FALL_EYE.z;
    mapBin[i] = toBin(Math.atan2(dx, -dz));
    near[i] = Math.hypot(dx, dz);
  }
  // Bucketed by bearing, so it stays linear in the number of particles.
  const order = (bins: Uint16Array) => {
    const starts = new Uint32Array(BINS + 1);
    for (let i = 0; i < count; i++) starts[bins[i] + 1]++;
    for (let b = 0; b < BINS; b++) starts[b + 1] += starts[b];
    const out = new Uint32Array(count);
    for (let i = 0; i < count; i++) out[starts[bins[i]]++] = i;
    return out;
  };
  const bySky = order(skyBin), byMap = order(mapBin);
  const pos = new Float32Array(count * 3), kind = new Float32Array(count), reach = new Float32Array(count * 2);
  // Within a group, sort by height (or nearness) with the slot's place in the
  // group packed below it, so a plain numeric sort (no comparator) does it.
  const keysA = new Float64Array(GROUP), keysB = new Float64Array(GROUP);
  for (let g = 0; g < count; g += GROUP) {
    const n = Math.min(GROUP, count - g);
    const a = keysA.subarray(0, n), b = keysB.subarray(0, n);
    for (let r = 0; r < n; r++) {
      a[r] = Math.round((height[bySky[g + r]] + 2) * 1e6) * 128 + r;
      b[r] = Math.round(near[byMap[g + r]] * 1e3) * 128 + r;
    }
    a.sort(); b.sort();
    for (let r = 0; r < n; r++) {
      const i = bySky[g + (a[r] % 128)], j = byMap[g + (b[r] % 128)];
      pos[i * 3] = map.pos[j * 3]; pos[i * 3 + 1] = map.pos[j * 3 + 1]; pos[i * 3 + 2] = map.pos[j * 3 + 2];
      kind[i] = map.kind[j]; reach[i * 2] = map.reach[j * 2]; reach[i * 2 + 1] = map.reach[j * 2 + 1];
    }
  }
  map.pos.set(pos); map.kind.set(kind); map.reach.set(reach);
}

// A disc of rings that grow geometrically: dense under the camera, sparse far off.
function radialGrid(rings: number, segments: number, maxR: number) {
  const r0 = 0.32, k = Math.log(maxR / r0 + 1) / rings;
  const positions = new Float32Array((1 + rings * segments) * 3);
  for (let j = 1; j <= rings; j++) {
    const r = r0 * (Math.exp(k * j) - 1);
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2, i = 1 + (j - 1) * segments + s;
      positions[i * 3] = Math.cos(a) * r; positions[i * 3 + 2] = Math.sin(a) * r;
    }
  }
  const index: number[] = [];
  for (let s = 0; s < segments; s++) index.push(0, 1 + ((s + 1) % segments), 1 + s);
  for (let j = 1; j < rings; j++) for (let s = 0; s < segments; s++) {
    const a = 1 + (j - 1) * segments + s, b = 1 + (j - 1) * segments + ((s + 1) % segments);
    const c = a + segments, d = b + segments;
    index.push(a, b, c, b, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

// Height of the swell at a point, as the ocean's vertex shader moves it.
function waveHeight(x: number, z: number, time: number, scale: number) {
  let y = 0;
  for (const [dx, dz, length, amp] of WAVE_TABLE) {
    const k = (2 * Math.PI) / length, c = Math.sqrt(9.8 / k);
    y += amp * scale * Math.sin(k * (dx * x + dz * z - c * time));
  }
  return y;
}

// ------------------------------------------------------------------ camera
type Shot = [p: number, pos: [number, number, number], look: [number, number, number], fov: number];
const SHOTS: Shot[] = [
  [at(0, 0), [0, 121.6, 54], [0, 120, 0], 46],
  [at(0, 0.75), [0, 121.2, 47], [0, 120, 0], 46],
  [at(1, 0.4), [6, 123, 36], [0, 120, 0], 48],
  [at(1, 0.95), [14, 104, 44], [-6, 86, -6], 54],
  [at(2, 0.32), [40, 5.6, 80], [-30, 4.2, 50], 52],
  [at(2, 0.85), [14, 3.7, 70], [-66, 2.4, 48], 50],
  // Beneath: through the surface, down past the bait ball, under the whale, and up again.
  [at(3, 0.14), [3, -4.5, 66], [-60, -11, 50], 54],
  [at(3, 0.38), [-6, -10, 64], [-60, -6, 46], 56],
  [at(3, 0.64), [-15, -15.5, 61], [-46, 3, 46], 58],
  [at(3, 0.88), [-25, -7, 60], [-82, 1, 44], 54],
  // True North: surfaced at sundown facing the last of the light, the camera
  // turns to the north and lifts to the pole star as night falls, then holds
  // (easing a little closer) while the long exposure runs.
  [at(4, 0.08), [-28, 3, 61], [-100, 6.5, 47], 52],
  [at(4, 0.3), [-22, 3.6, 63], [-58, 26, -30], 54],
  [at(4, 0.44), [-18, 4, 65], [-18, 35, -30], 54],
  [at(4, 0.95), [-16, 4.4, 61], [-16, 35.4, -34], 54],
  // The starlight falls: the camera rises off the water with the pole still in
  // view and the coast below, so every light can be followed down; once the sky
  // has emptied it lowers its gaze and climbs over home.
  [at(5, 0.12), [-17, 11, 67], [-8, 21, -34], 54],
  [at(5, 0.3), [-18, 17, 71], [-4, 27.6, -30], 54],
  [at(5, 0.42), [-19, 22, 74], [-4, 14, -28], 52],
  // Constellation: home lights first, then a crane up and back with north kept
  // up, until the whole state and its neighbours lie below like a map.
  [at(5, 0.503), [-40, 52, 82], [-12, 0, 10], 50],
  [at(5, 0.588), [-44, 64, 80], [-4, 0, 12], 50],
  [at(5, 0.887), [125, 430, 300], [125, 0, 118], 50],
  [at(5, 0.986), [127, 446, 306], [126, 0, 119], 50],
  [at(6, 0.3), [2, 92, 74], [3, 19, -2], 46],
  [at(6, 0.6), [1, 70, 60], [3, 18, -2], 46],
  [at(6, 1), [1, 76, 68], [3, 20, -2], 46],
];

// Monotone cubic interpolation (Fritsch–Carlson): smooth through every shot
// and never overshooting one, so the camera cannot swing into the sea by accident.
type Curve = { xs: number[]; ys: number[]; ms: number[] };
function curve(xs: number[], ys: number[]): Curve {
  const n = xs.length, d: number[] = [], ms = Array.from({ length: n }, () => 0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    ms[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  return { xs, ys, ms };
}
function sample({ xs, ys, ms }: Curve, x: number) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let i = 0;
  while (x > xs[i + 1]) i++;
  const h = xs[i + 1] - xs[i], s = (x - xs[i]) / h, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * h * ms[i] + (3 * s2 - 2 * s3) * ys[i + 1] + (s3 - s2) * h * ms[i + 1];
}
const shotKeys = SHOTS.map(s => s[0]);
const CAMERA_CURVES = [0, 1, 2].map(k => curve(shotKeys, SHOTS.map(s => s[1][k])));
const LOOK_CURVES = [0, 1, 2].map(k => curve(shotKeys, SHOTS.map(s => s[2][k])));
const FOV_CURVE = curve(shotKeys, SHOTS.map(s => s[3]));
function shotAt(p: number, pos: THREE.Vector3, look: THREE.Vector3) {
  pos.set(sample(CAMERA_CURVES[0], p), sample(CAMERA_CURVES[1], p), sample(CAMERA_CURVES[2], p));
  look.set(sample(LOOK_CURVES[0], p), sample(LOOK_CURVES[1], p), sample(LOOK_CURVES[2], p));
  return sample(FOV_CURVE, p);
}

// The whale's line through the water: a lazy S that it banks into, rising and
// settling a little, past the school it parts.
function whalePath(s: number, out: THREE.Vector3) {
  return out.set(
    -4.3 - 44 * s,
    -8 + 0.6 * Math.sin(Math.PI * s) - 0.3 * s + 0.25 * Math.sin(Math.PI * 3 * s),
    58.4 - 1.2 * s + 1.3 * Math.sin(Math.PI * 2.2 * s),
  );
}
const BAIT_BALL = new THREE.Vector3(-31, -9, 54.5);
// When the sea's light gathers into the whale, and when it leaves it.
const WHALE_FORM: [number, number][] = [[at(3, 0.28), 0], [at(3, 0.6), 1]];
const WHALE_LEAVE: [number, number][] = [[at(3, 0.8), 0], [at(3, 0.97), 1]];

// ------------------------------------------------------------------ palette
const hex = (h: string) => new THREE.Color(h);
type Look = { zenith: THREE.Color; horizon: THREE.Color; away: THREE.Color; belt: THREE.Color; nadir: THREE.Color; sun: THREE.Color; deep: THREE.Color; shallow: THREE.Color; scatter: THREE.Color };
const look = (zenith: string, horizon: string, away: string, belt: string, nadir: string, sun: string, deep: string, shallow: string, scatter: string): Look =>
  ({ zenith: hex(zenith), horizon: hex(horizon), away: hex(away), belt: hex(belt), nadir: hex(nadir), sun: hex(sun), deep: hex(deep), shallow: hex(shallow), scatter: hex(scatter) });
const LOOKS: Look[] = [
  look('#020309', '#0b0d27', '#0b0d27', '#000000', '#010104', '#ffd8a8', '#01040a', '#04121e', '#020a10'),
  look('#13224f', '#ff9055', '#5e5483', '#6c3f66', '#07101c', '#ffb36b', '#031423', '#0c4a58', '#1d8f7c'),
  look('#0a1030', '#d96b8a', '#36345f', '#4f3562', '#05070f', '#ff8f7a', '#030b18', '#0b2f45', '#17607a'),
  look('#02040b', '#0d1838', '#0a1430', '#000000', '#010205', '#ffd29a', '#01030a', '#031424', '#041a24'),
  look('#03040f', '#1d1b4a', '#151438', '#000000', '#010206', '#ffcf8a', '#01030a', '#041526', '#051c28'),
];
// Which look, as a continuous index, at each point of the journey.
const LOOK_STOPS: [number, number][] = [[at(1, 0.7), 0], [at(2, 0.3), 1], [at(3, 0.85), 1], [at(4, 0.14), 2], [at(4, 0.34), 3], [at(6, 0.2), 3], [at(6, 0.9), 4]];
// The light field's formations: 0 nebula, 1 the star, 2 glitter on the sea,
// 3 the night sky, 4 the map, 5 the star over Pensacola.
const FALL = [at(5, 0.06), at(5, 0.46)] as const;
const PHASE_STOPS: [number, number][] = [[at(0, 0.55), 0], [at(1, 0.22), 1], [at(1, 0.55), 1], [at(2, 0.32), 2], [at(4, 0.06), 2], [at(4, 0.36), 3], [FALL[0], 3], [FALL[1], 4], [at(6, 0.04), 4], [at(6, 0.62), 5]];

// ------------------------------------------------------------------- engine
export async function createLodestar(canvas: HTMLCanvasElement, options: { reducedMotion: boolean; tier?: LodestarTier; fixedScale?: boolean }): Promise<LodestarEngine> {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const tier: LodestarTier = options.tier ?? (coarse ? 'mobile' : innerWidth * devicePixelRatio > 2600 ? 'ultra' : 'high');
  const config = {
    ultra: { particles: 262144, rings: 210, segments: 220, dpr: 2 },
    high: { particles: 196608, rings: 180, segments: 192, dpr: 2 },
    mobile: { particles: 81920, rings: 132, segments: 140, dpr: 2 },
  }[tier];

  // Quality ladder. Each step down trades the least visible fidelity first
  // (shaft samples, caustic refresh, bloom buffers, fish, particles) and only
  // then resolution, so a capable phone stays sharp and an older one stays smooth.
  const LEVELS = [
    { scale: 1, shafts: 1, caustics: 1, bloom: 0.7, particles: 1, fish: 1 },
    { scale: 1, shafts: 0.7, caustics: 2, bloom: 0.55, particles: 1, fish: 0.8 },
    { scale: 1, shafts: 0.55, caustics: 2, bloom: 0.45, particles: 0.8, fish: 0.6 },
    { scale: 0.87, shafts: 0.5, caustics: 3, bloom: 0.4, particles: 0.66, fish: 0.5 },
    { scale: 0.76, shafts: 0.4, caustics: 3, bloom: 0.36, particles: 0.55, fish: 0.4 },
    { scale: 0.66, shafts: 0.34, caustics: 4, bloom: 0.32, particles: 0.45, fish: 0.33 },
  ];

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) { renderer.dispose(); throw new Error('WebGL2 unavailable'); }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 4000);
  const motion = options.reducedMotion ? 0 : 1;
  const random = rng(20261207);

  // Shared uniforms: one sky drives the dome and the sea.
  const sky = {
    uSunDir: { value: new THREE.Vector3(-0.9, 0.065, -0.36).normalize() },
    uSunColor: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uHorizonAway: { value: new THREE.Color() },
    uBelt: { value: new THREE.Color() },
    uNadir: { value: new THREE.Color() },
    uSunPower: { value: 0 },
    uHaze: { value: 0.3 },
    // Open space (no horizon) before the descent to the Gulf; the stars and
    // nebula of the dome. Shared so the sea can rise out of the same sky.
    uSpace: { value: 1 }, uStars: { value: 1 }, uNebula: { value: 1 },
  };
  const waves = { uWaveTime: { value: 0 }, uWaveScale: { value: 1 } };
  const time = { value: 0 };

  // Beneath the surface: caustics, sand, the whale, the school.
  // Start-up work is split into steps with a breath between them, so the page
  // stays responsive (scrolling, tapping) while the light field is built.
  const breathe = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  // A quarter of the light field dives and becomes the whale.
  const depths = createDepths({ tier, motion, time, random, whaleCount: config.particles / 4, floorGrid: radialGrid(tier === 'mobile' ? 84 : 110, tier === 'mobile' ? 96 : 128, 420) });
  await breathe();
  const water = depths.water;
  const defines = { SHAFT_STEPS: tier === 'mobile' ? 10 : 16 };
  scene.add(depths.group);
  // Beneath the surface the school is drawn before the sand and the surface it
  // covers, so the GPU can skip shading what lies behind it.
  depths.school.renderOrder = -2;

  // Sky dome. Drawn after the opaque world so covered pixels never shade it.
  const skyMaterial = new THREE.ShaderMaterial({
    vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth,
    uniforms: { ...sky, ...water, uTime: time, uClouds: { value: 0 }, uCityGlow: { value: 0 } }, defines, toneMapped: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 160, 80), skyMaterial);
  dome.renderOrder = 1; dome.frustumCulled = false;
  scene.add(dome);

  // The Gulf, with the real coastline cut into it. Two-sided: it is seen from below too.
  const landMask = landCanvas();
  const landTexture = new THREE.CanvasTexture(landMask);
  landTexture.wrapS = landTexture.wrapT = THREE.ClampToEdgeWrapping;
  landTexture.minFilter = THREE.LinearFilter; landTexture.magFilter = THREE.LinearFilter; landTexture.generateMipmaps = false;
  const [bw, bs, be, bn] = GEO_BOX;
  const oceanMaterial = new THREE.ShaderMaterial({
    vertexShader: oceanVertex, fragmentShader: oceanFragment, side: THREE.DoubleSide, defines, toneMapped: false,
    uniforms: {
      ...sky, ...waves, ...water, uTime: time,
      uGridCenter: { value: new THREE.Vector2() },
      uLand: { value: landTexture },
      uLandRect: { value: new THREE.Vector4(lonToX(bw), latToZ(bn), lonToX(be), latToZ(bs)) },
      uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() }, uScatter: { value: new THREE.Color() },
      uFog: { value: 0.0022 }, uLandGlow: { value: 0 }, uLandShow: { value: 0 }, uVisible: { value: 1 },
    },
  });
  const ocean = new THREE.Mesh(radialGrid(config.rings, config.segments, 2600), oceanMaterial);
  ocean.frustumCulled = false;
  scene.add(ocean);

  // The light field.
  const count = config.particles;
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  const starParts = new Float32Array(count);
  const stars = starPoints(count, random, starParts);
  await breathe();
  const map = mapPoints(count, random, landMask);
  await breathe();
  const night = skyPoints(count, random);
  pairSkyToMap(map, night, count);
  await breathe();
  const field = new THREE.BufferGeometry();
  // Every point's place comes from its formations; position only sets the count.
  field.setAttribute('position', new THREE.BufferAttribute(new Uint8Array(count), 1));
  field.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  field.setAttribute('aStar', new THREE.BufferAttribute(stars, 3));
  field.setAttribute('aMap', new THREE.BufferAttribute(map.pos, 3));
  field.setAttribute('aKind', new THREE.BufferAttribute(map.kind, 1));
  field.setAttribute('aReach', new THREE.BufferAttribute(map.reach, 2));
  field.setAttribute('aStarPart', new THREE.BufferAttribute(starParts, 1));
  field.setAttribute('aSky', new THREE.BufferAttribute(night.sky, 4));
  field.setAttribute('aSkyTone', new THREE.BufferAttribute(night.tone, 4));
  // Once the field is on the GPU its arrays are never read again (a lost
  // context ends the journey on the still image), so their memory, 8 to 26 MB
  // by tier, is handed back to the browser.
  // (Its bounds are given, since they could no longer be measured from them.)
  field.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const release = function (this: THREE.BufferAttribute) { (this as unknown as { array: null }).array = null; };
  for (const attribute of Object.values(field.attributes)) (attribute as THREE.BufferAttribute).onUpload(release);
  const particleUniforms = {
    ...waves, uTime: time, uSunDir: sky.uSunDir,
    uPhase: { value: 0 }, uStagger: { value: 0.65 }, uMotion: { value: motion },
    uPixelRatio: { value: 1 }, uSize: { value: tier === 'mobile' ? 1.15 : 1 },
    uNebulaCenter: { value: new THREE.Vector3(0, 120, 0) },
    uStarCenter: { value: new THREE.Vector3(0, 120, 0) }, uStarScale: { value: 11 },
    uFinalCenter: { value: new THREE.Vector3(lonToX(-87.2169), 34, latToZ(30.4213) - 4) }, uFinalScale: { value: 15 },
    uGlintAnchor: { value: new THREE.Vector3() }, uMapScale: { value: 1 }, uAltitude: { value: 0 },
    uPointer: { value: new THREE.Vector2(9, 9) }, uPointerForce: { value: 0 }, uAspect: { value: 1 },
    // Additive light scales with how many points share a shape.
    uGain: { value: Math.min(1.5, Math.max(0.3, 81920 / count)) },
    // The night sky: centred on the eye (the stars are at infinity), turning
    // about the pole as the long exposure runs.
    uSkyCenter: { value: new THREE.Vector3() }, uSkyRadius: { value: SKY_RADIUS },
    uLst0: { value: SKY_LST0 }, uSpan: { value: 0 },
    uLat: { value: new THREE.Vector2(Math.sin(SKY_LAT), Math.cos(SKY_LAT)) },
    uSkyPx: { value: 500 }, uSkyShow: { value: 0 }, uViewHeight: { value: 852 },
  };
  const particleMaterial = new THREE.ShaderMaterial({
    vertexShader: particleVertex, fragmentShader: particleFragment, uniforms: particleUniforms, toneMapped: false,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(field, particleMaterial);
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.add(points);

  // Cities: beacons, rings and the light passing between them. Home first;
  // Tampa and Miami are reached by long, fainter arcs.
  const cityWorld = [
    ...CITIES.map(([name, lon, lat]) => ({ name, far: false, v: new THREE.Vector3(lonToX(lon), 0.9, latToZ(lat)) })),
    ...REACH.filter(r => r[4]).map(([name, lon, lat]) => ({ name, far: true, v: new THREE.Vector3(lonToX(lon), 0.9, latToZ(lat)) })),
  ];
  const byName = Object.fromEntries(cityWorld.map(c => [c.name, c.v]));
  const stateWorld = STATES.map(([name, lon, lat]) => ({ name, v: new THREE.Vector3(lonToX(lon), 0.6, latToZ(lat)) }));
  const catalogue = starCatalogue(), polarisRa = catalogue[POLARIS * 4], polarisDec = catalogue[POLARIS * 4 + 1];
  const pairs: [string, string][] = [['Pensacola', 'Pace'], ['Pace', 'Milton'], ['Pensacola', 'Cantonment'], ['Pensacola', 'Gulf Shores'], ['Gulf Shores', 'Mobile'], ['Mobile', 'Pensacola'], ['Milton', 'Cantonment'], ['Pensacola', 'Tampa'], ['Tampa', 'Miami']];
  const links: number[][] = [[], [], [], []];
  const dimOf = (v: THREE.Vector3) => reachOf(kmFromHome(LON0 + v.x / KX, LAT0 - v.z / KZ));
  const push = (from: THREE.Vector3, to: THREE.Vector3, params: number[], dim: number) => { links[0].push(from.x, from.y, from.z); links[1].push(to.x, to.y, to.z); links[2].push(...params); links[3].push(dim); };
  for (const [a, b] of pairs) {
    const from = byName[a], to = byName[b], span = from.distanceTo(to), lift = Math.min(2.5 + span * 0.35, 6 + span * 0.12);
    const n = span > 60 ? 260 : 150;
    for (let i = 0; i < n; i++) push(from, to, [i / n, 0, lift, (0.05 + random() * 0.03) * Math.min(1, 40 / span)], Math.min(dimOf(from), dimOf(to)) * (span > 60 ? 1.6 : 1));
  }
  for (const { v, far } of cityWorld) {
    for (let i = 0; i < 44; i++) push(v, v, [i / 44, 1, far ? 10 : 16, 0], dimOf(v) * (far ? 1.8 : 1));
    for (let i = 0; i < 56; i++) push(v, v, [random(), 2, random(), 0.32], dimOf(v) * (far ? 1.8 : 1));
  }
  const linkGeometry = new THREE.BufferGeometry();
  linkGeometry.setAttribute('position', new THREE.Float32BufferAttribute(links[0], 3));
  linkGeometry.setAttribute('aFrom', new THREE.Float32BufferAttribute(links[0], 3));
  linkGeometry.setAttribute('aTo', new THREE.Float32BufferAttribute(links[1], 3));
  linkGeometry.setAttribute('aParams', new THREE.Float32BufferAttribute(links[2], 4));
  linkGeometry.setAttribute('aDim', new THREE.Float32BufferAttribute(links[3], 1));
  const linkMaterial = new THREE.ShaderMaterial({
    vertexShader: linkVertex, fragmentShader: linkFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime: time, uShow: { value: 0 }, uReach: { value: 0 }, uPixelRatio: { value: 1 }, uMotion: { value: motion } },
  });
  const linkPoints = new THREE.Points(linkGeometry, linkMaterial);
  linkPoints.frustumCulled = false; linkPoints.renderOrder = 6;
  scene.add(linkPoints);

  // Post: bloom and a lens, then ACES tone mapping in the output pass.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // Beneath the surface, the shafts of light get a pass of their own at half
  // the width and height (a quarter of the pixels). They are smooth, and they
  // were the costliest part of the dive, worked out for every pixel of every
  // surface. The scene's depth tells each ray how far it runs.
  composer.readBuffer.depthTexture = new THREE.DepthTexture(1, 1);
  const black = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  black.needsUpdate = true;
  const shaftTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });
  // A quarter of the pixels buys more samples per ray: smoother shafts for less.
  const shaftSteps = Math.round(depths.shaftSteps * 1.6);
  const shaftMaterial = new THREE.ShaderMaterial({
    vertexShader: shaftShader.vertexShader, fragmentShader: shaftShader.fragmentShader, defines: { SHAFT_STEPS: shaftSteps },
    uniforms: { ...water, tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() } },
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const shaftScene = new THREE.Scene();
  const shaftQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shaftMaterial);
  shaftQuad.frustumCulled = false;
  shaftScene.add(shaftQuad);
  class ShaftPass extends Pass {
    constructor() { super(); this.needsSwap = false; this.enabled = false; }
    setSize(w: number, h: number) { shaftTarget.setSize(Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))); }
    render(r: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
      const u = shaftMaterial.uniforms;
      u.tDepth.value = read.depthTexture;
      u.uInvProj.value.copy(camera.projectionMatrixInverse);
      u.uCamWorld.value.copy(camera.matrixWorld);
      u.uCamPos.value.copy(camera.position);
      r.setRenderTarget(shaftTarget);
      r.render(shaftScene, camera);
    }
    dispose() { shaftTarget.dispose(); shaftMaterial.dispose(); shaftQuad.geometry.dispose(); black.dispose(); }
  }
  const shafts = new ShaftPass();
  composer.addPass(shafts);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8, 0.62, 0.72);
  // Hundreds of lights stacked in a few pixels (a city seen from altitude)
  // would carry so much energy into the coarsest blur levels that their texels
  // show as squares: the glow is fed no more than a bright highlight's worth.
  // (The shafts, drawn by their own pass, glow as they did when they were part of the scene.)
  const highPass = bloom.highPassUniforms as Record<string, THREE.IUniform>;
  highPass.tShafts = { value: black };
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader
    .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\nuniform sampler2D tShafts;')
    .replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = min( texture2D( tDiffuse, vUv ) + vec4( texture2D( tShafts, vUv ).rgb, 0.0 ), vec4( 5.0 ) );');
  // Its blurs are Gaussians cut off at one standard deviation, close to box
  // filters, so a bright point grows a square halo. Narrower, complete
  // Gaussians over the same taps keep every glow round; the coarser levels
  // still give the bloom its reach.
  for (const material of bloom.separableBlurMaterials) {
    const radius = Number(material.defines.KERNEL_RADIUS), sigma = radius / 2.2;
    material.uniforms.gaussianCoefficients.value = Array.from({ length: radius }, (_, i) => Math.exp(-0.5 * (i / sigma) ** 2));
  }
  // The coarsest blur levels are a few dozen texels across; stretched over the
  // screen with plain bilinear filtering, a lone light's glow shows their grid
  // as a soft square. A cubic B-spline (four bilinear taps) keeps it round.
  bloom.compositeMaterial.fragmentShader = bloom.compositeMaterial.fragmentShader
    .replace('void main() {', /* glsl */ `
      vec4 bloomCubic(float v){ vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v; vec4 s = n * n * n; float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x; return vec4(x, y, z, 6.0 - x - y - z) * (1.0 / 6.0); }
      vec4 smoothSample(sampler2D tex, vec2 uv){
        vec2 size = vec2(textureSize(tex, 0));
        vec2 p = uv * size - 0.5;
        vec2 f = fract(p);
        p -= f;
        vec4 xc = bloomCubic(f.x), yc = bloomCubic(f.y);
        vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
        vec4 o = (p.xxyy + vec2(-0.5, 1.5).xyxy + vec4(xc.yw, yc.yw) / s) / size.xxyy;
        float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
        return mix(mix(texture2D(tex, o.yw), texture2D(tex, o.xw), sx), mix(texture2D(tex, o.yz), texture2D(tex, o.xz), sx), sy);
      }
      void main() {`)
    .replace('texture2D(blurTexture3, vUv)', 'smoothSample(blurTexture3, vUv)')
    .replace('texture2D(blurTexture4, vUv)', 'smoothSample(blurTexture4, vUv)')
    .replace('texture2D(blurTexture5, vUv)', 'smoothSample(blurTexture5, vUv)');
  composer.addPass(bloom);
  // One full-screen pass finishes the frame: the lens reads the scene and the
  // glow directly (the bloom no longer blends itself into a full-screen copy),
  // then tone maps straight to the screen. Nothing swaps, so the composer's
  // second full-size buffer is never drawn into and is kept at 1 x 1.
  bloom.blendMaterial.visible = false;
  const lens = new ShaderPass(lensShader);
  lens.uniforms.tBloom.value = bloom.renderTargetsHorizontal[0].texture;
  lens.uniforms.tShafts.value = black;
  lens.needsSwap = false;
  composer.addPass(lens);

  // ------------------------------------------------------------- runtime
  let target = 0, progress = 0, paused = false, dead = false, raf = 0, last = performance.now();
  let fps = 60, frameEMA = 16.7, level = 0, settleUntil = performance.now() + 1600, upWindows = 0, frameCount = 0, idleSince = performance.now(), skip = false, windowStart = 0;
  const windowFrames: number[] = [], failures = LEVELS.map(() => 0);
  let width = 1, height = 1, dpr = 1, drawn = count;
  // The dive: once the path asks to cross the surface, the camera commits and
  // plunges through in a fixed beat, so it can never come to rest in the waterline.
  let dive = 0, diveTarget = 0, wasUnder = false, bubbleAge = 99, clarity = 0;
  const pointer = new THREE.Vector2(9, 9), pointerTarget = new THREE.Vector2(9, 9);
  let pointerForce = 0, pointerForceTarget = 0;
  const pos = new THREE.Vector3(), lookAt = new THREE.Vector3(), parallax = new THREE.Vector3(), forward = new THREE.Vector3();
  const lookA = new THREE.Color(), lookB = new THREE.Color();
  const whalePos = new THREE.Vector3(), whaleAhead = new THREE.Vector3(), whaleBehind = new THREE.Vector3(), whaleDir = new THREE.Vector3(), basis = new THREE.Matrix4();
  const bend = new THREE.Vector3(), turnA = new THREE.Vector3();
  const side = new THREE.Vector3(), up = new THREE.Vector3();
  // The whale keeps its own way through the water: the scroll sets where it is
  // headed, and it gets there under its own power, with momentum.
  let whaleS = -0.2, whaleV = 0, whaleEffort = 0;
  const frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4(), whaleBounds = new THREE.Sphere(new THREE.Vector3(), 9);
  const sunTravel = new THREE.Vector3(), diveSun = new THREE.Vector3();

  const applyResolution = () => {
    const q = LEVELS[level];
    dpr = Math.min(devicePixelRatio || 1, config.dpr) * q.scale;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
    composer.writeBuffer.setSize(1, 1);
    // The bloom is a wide blur: it gets its own, smaller buffers (the pass
    // halves what it is given again).
    bloom.setSize(Math.max(64, Math.round(width * dpr * q.bloom)), Math.max(64, Math.round(height * dpr * q.bloom)));
    particleUniforms.uPixelRatio.value = dpr;
    linkMaterial.uniforms.uPixelRatio.value = dpr;

    depths.snowUniforms.uPixelRatio.value = dpr;
    depths.whaleUniforms.uPixelRatio.value = dpr;
    lens.uniforms.uResolution.value = [width * dpr, height * dpr];
  };
  const applyLevel = () => {
    const q = LEVELS[level];
    drawn = Math.max(1024, Math.floor(count * q.particles));
    field.setDrawRange(0, drawn);
    particleUniforms.uGain.value = Math.min(1.5, Math.max(0.3, 81920 / drawn));
    // Each of the whale's points covers its share of the skin, so more points
    // only make it finer.
    const whaleDrawn = Math.max(2048, Math.floor(depths.whaleCount * q.particles));
    depths.whale.geometry.setDrawRange(0, whaleDrawn);
    depths.whaleUniforms.uDot.value = 1.55 * Math.sqrt(depths.whale.geometry.userData.area / whaleDrawn);
    depths.school.geometry.instanceCount = Math.max(60, Math.floor(depths.fishCount * q.fish));
    water.uShaftSteps.value = Math.max(4, Math.round(shaftSteps * q.shafts));
    applyResolution();
  };
  const resize = () => {
    width = Math.max(1, canvas.clientWidth); height = Math.max(1, canvas.clientHeight);
    settleUntil = performance.now() + 600;
    camera.aspect = width / height;
    // Landscape screens: frame every subject right of centre, leaving the
    // left for the copy, as an editorial layout would.
    if (camera.aspect > 1.15) camera.setViewOffset(width, height, -width * 0.13, 0, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    particleUniforms.uAspect.value = camera.aspect;
    applyLevel();
  };

  const lerpLook = (key: keyof Look, out: THREE.Color, index: number) => {
    const i = Math.min(LOOKS.length - 2, Math.floor(index)), t = index - i;
    lookA.copy(LOOKS[i][key]); lookB.copy(LOOKS[i + 1][key]);
    return out.copy(lookA).lerp(lookB, t);
  };

  const update = (dt: number, p: number, snap = false) => {
    time.value += dt * (motion ? 1 : 0.15);
    waves.uWaveTime.value += dt * (motion ? 1 : 0.2);
    const waveScale = track([[at(2, 0.1), 0.9], [at(2, 0.5), 1.1], [at(4, 0.1), 1.1], [at(4, 0.5), 0.85], [at(5, 0.716), 0.6]], p);
    waves.uWaveScale.value = waveScale;

    // Camera.
    let fov = shotAt(p, pos, lookAt);
    // A portrait screen is narrower than the state is wide: there the aerial
    // view stands a little higher and further east.
    const aerial = track([[at(5, 0.588), 0], [at(5, 0.887), 1], [at(5, 0.986), 1], [at(6, 0.3), 0]], p) * (1 - THREE.MathUtils.smoothstep(camera.aspect, 0.7, 1.15));
    if (aerial > 0) { pos.x += 8 * aerial; pos.y += 43 * aerial; pos.z += 22 * aerial; lookAt.x += 8 * aerial; lookAt.z += 4 * aerial; }
    // Facing north at night, a portrait screen has sky to spare above and the
    // copy below: there the view lifts, so the pole star sits above the copy.
    const facingNorth = track([[at(4, 0.3), 0], [at(4, 0.44), 1], [at(4, 0.95), 1], [at(5, 0.22), 0]], p);
    lookAt.y += 13 * facingNorth * (1 - THREE.MathUtils.smoothstep(camera.aspect, 0.7, 1.15));
    // A landscape screen keeps the copy on the left: there the view turns a
    // little west, so the pole and its circles sit further right.
    lookAt.x -= 13 * facingNorth * THREE.MathUtils.smoothstep(camera.aspect, 1.0, 1.4);
    pointer.lerp(pointerTarget, 1 - Math.exp(-dt * 4));
    pointerForce += (pointerForceTarget - pointerForce) * (1 - Math.exp(-dt * 6));
    const px = pointer.x > 5 ? 0 : pointer.x, py = pointer.y > 5 ? 0 : pointer.y;
    parallax.set(px * 1.6, py * 1.1, 0).applyQuaternion(camera.quaternion).multiplyScalar(motion);
    camera.position.copy(pos).add(parallax);
    // Keep the lens out of the waterline: hold it clear above or below the
    // local surface, and cross only by committing to the plunge.
    const surface = waveHeight(camera.position.x, camera.position.z, waves.uWaveTime.value, waveScale);
    const rel = camera.position.y - surface;
    if (snap) diveTarget = rel < 0 ? 1 : 0;
    else if (diveTarget === 0 && rel < -0.3) diveTarget = 1;
    else if (diveTarget === 1 && rel > 0.3) diveTarget = 0;
    dive = snap || !motion ? diveTarget : dive + Math.max(-dt / 0.75, Math.min(dt / 0.75, diveTarget - dive));
    const e = dive * dive * (3 - 2 * dive);
    const above = Math.max(camera.position.y, surface + 1.25), below = Math.min(camera.position.y, surface - 1.6);
    camera.position.y = above + (below - above) * e;
    camera.lookAt(lookAt);
    const minH = 2 * Math.atan(Math.tan((44 * Math.PI) / 360) / Math.max(camera.aspect, 0.01)) * (180 / Math.PI);
    fov = Math.min(84, Math.max(fov, camera.aspect < 1 ? minH : fov));
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const under = camera.position.y < waveHeight(camera.position.x, camera.position.z, waves.uWaveTime.value, waveScale) - 0.02;
    camera.getWorldDirection(forward);
    if (under && !wasUnder && !snap && motion) {
      bubbleAge = 0;
      depths.bubbleUniforms.uOrigin.value.copy(camera.position);
      depths.bubbleUniforms.uForward.value.copy(forward);
    }
    const justDived = under && !wasUnder;
    wasUnder = under;
    bubbleAge += dt;

    // Light and colour.
    const li = track(LOOK_STOPS, p);
    lerpLook('zenith', sky.uZenith.value, li);
    lerpLook('horizon', sky.uHorizon.value, li);
    lerpLook('away', sky.uHorizonAway.value, li);
    lerpLook('belt', sky.uBelt.value, li);
    lerpLook('nadir', sky.uNadir.value, li);
    lerpLook('sun', sky.uSunColor.value, li);
    lerpLook('deep', oceanMaterial.uniforms.uDeep.value, li);
    lerpLook('shallow', oceanMaterial.uniforms.uShallow.value, li);
    lerpLook('scatter', oceanMaterial.uniforms.uScatter.value, li);
    const sunUp = track([[at(1, 0.6), -0.2], [at(2, 0.3), 0.065], [at(3, 0.9), 0.05], [at(4, 0.12), -0.01], [at(4, 0.34), -0.18]], p);
    sky.uSunDir.value.set(-0.9, sunUp, -0.36).normalize();
    sky.uSunPower.value = track([[at(1, 0.65), 0], [at(2, 0.3), 1.15], [at(3, 0.9), 1.05], [at(4, 0.1), 0.55], [at(4, 0.3), 0]], p);
    sky.uHaze.value = track([[at(1, 0.6), 0.25], [at(2, 0.3), 0.6], [at(4, 0.1), 0.55], [at(4, 0.4), 0.25]], p);
    // The painted stars of the dome stand aside while the real sky turns.
    sky.uStars.value = track([[at(1, 0.6), 1], [at(2, 0.25), 0.04], [at(4, 0.1), 0.02], [at(4, 0.95), 0], [at(5, 0.46), 0], [at(5, 0.75), 1]], p);
    skyMaterial.uniforms.uClouds.value = track([[at(1, 0.6), 0], [at(2, 0.2), 1], [at(4, 0.06), 1], [at(4, 0.3), 0]], p);
    skyMaterial.uniforms.uCityGlow.value = track([[at(4, 0.35), 0], [at(4, 0.7), 1], [at(5, 0.539), 0.4], [at(5, 0.716), 0]], p);
    sky.uNebula.value = track([[at(1, 0.4), 1], [at(1, 0.95), 0], [at(5, 0.716), 0], [at(6, 0.6), 0.55]], p);
    oceanMaterial.uniforms.uFog.value = track([[at(1, 0.9), 0.0012], [at(2, 0.3), 0.0017], [at(4, 0.1), 0.0019], [at(4, 0.45), 0.0011], [at(5, 0.645), 0.0009]], p);
    oceanMaterial.uniforms.uLandGlow.value = track([[at(4, 0.6), 0.2], [at(5, 0.46), 1]], p);
    // Out at sea the coast is over the horizon; the land rises with the map.
    oceanMaterial.uniforms.uLandShow.value = track([[at(4, 0.55), 0], [at(5, 0.46), 1]], p);
    // Out among the stars there is no horizon; descending, the sky gathers
    // round and the sea rises out of the dark.
    sky.uSpace.value = track([[at(1, 0.5), 1], [at(1, 0.95), 0]], p);
    oceanMaterial.uniforms.uVisible.value = track([[at(1, 0.5), 0], [at(1, 0.95), 1]], p);
    ocean.visible = p > at(1, 0.5);
    oceanMaterial.uniforms.uGridCenter.value.set(Math.round(camera.position.x * 2) / 2, Math.round(camera.position.z * 2) / 2);

    // Under the surface: the sun refracted toward the critical angle, the
    // colour of the water at golden hour, and everything that lives in it.
    water.uUnder.value = under ? 1 : 0;
    shafts.enabled = under;
    lens.uniforms.tShafts.value = highPass.tShafts.value = under ? shaftTarget.texture : black;
    lens.uniforms.uShaftTexel.value = under ? [1 / shaftTarget.width, 1 / shaftTarget.height] : [0, 0];
    // Underwater the light is set by a sun lifted to mid-sky (in the real sun's
    // bearing): a golden-hour sun barely enters the water, and the dive should glow.
    const sd = sky.uSunDir.value, horiz = Math.max(Math.hypot(sd.x, sd.z), 1e-4);
    const lift = (42 * Math.PI) / 180;
    diveSun.set((sd.x / horiz) * Math.cos(lift), Math.sin(lift), (sd.z / horiz) * Math.cos(lift));
    const sinT = Math.cos(lift) / 1.333, cosT = Math.sqrt(1 - sinT * sinT);
    water.uLightUnder.value.set((sd.x / horiz) * sinT, cosT, (sd.z / horiz) * sinT);
    const power = sky.uSunPower.value;
    water.uWaterLight.value.copy(sky.uSunColor.value).lerp(lookA.setRGB(0.75, 0.95, 0.9), 0.35).multiplyScalar(1.5 * power);
    water.uWaterUp.value.setRGB(0.03, 0.15, 0.17).multiplyScalar(0.35 + 0.65 * power);
    water.uWaterDown.value.setRGB(0.0015, 0.01, 0.024).multiplyScalar(0.4 + 0.6 * power);
    water.uShafts.value = 1;
    depths.group.visible = under;
    points.visible = !under;
    linkPoints.visible = !under;
    if (under) {
      depths.floorUniforms.uGridCenter.value.set(Math.round(camera.position.x * 2) / 2, Math.round(camera.position.z * 2) / 2);
      depths.snowUniforms.uAnchor.value.copy(camera.position).addScaledVector(forward, 9);
      // The whale crosses with the scroll, but on its own terms. Scrolling sets
      // where it is headed; it surges after that point with harder, quicker
      // strokes, and glides to a stop when the page does. It never backs up:
      // scrolled back, it holds its place, and it is only moved while unseen.
      const goal = Math.max(-0.2, Math.min(1.2, ((snap ? p : target) - at(3, 0.36)) / (at(3, 0.95) - at(3, 0.36))));
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const seenAt = (t: number) => t > -0.15 && t < 1.15 && frustum.intersectsSphere(whaleBounds.set(whalePath(t, whaleBounds.center), 9));
      let thrust = 0;
      if (snap || !motion || justDived || (Math.abs(goal - whaleS) > 0.02 && !seenAt(whaleS) && !seenAt(goal))) { whaleS = goal; whaleV = 0; }
      else {
        const want = Math.min(0.75, Math.max(0, (goal - whaleS) * 2.2));
        // Flukes push it up to speed; to slow down it simply stops beating and glides.
        const accel = want > whaleV ? Math.min(0.45, (want - whaleV) * 2.2) : Math.max(-0.35, (want - whaleV) * 1.1);
        whaleV = Math.max(0, whaleV + accel * dt);
        whaleS += whaleV * dt;
        thrust = Math.max(0, accel) / 0.45;
      }
      const effort = Math.min(1, thrust * 0.7 + whaleV / 0.45);
      whaleEffort += (effort - whaleEffort) * (1 - Math.exp(-dt * 2.4));
      const s = whaleS + 0.012 * Math.sin(time.value * 0.21);
      whalePath(s - 0.012, whaleBehind); whalePath(s, whalePos); whalePath(s + 0.012, whaleAhead);
      whaleDir.subVectors(whaleAhead, whaleBehind).normalize();
      side.crossVectors(whaleDir, up.set(0, 1, 0)).normalize();
      // Curvature toward its side: the body bends through the turn and banks into it.
      const a1 = whalePos.distanceTo(whaleBehind), a2 = whaleAhead.distanceTo(whalePos);
      bend.subVectors(whaleAhead, whalePos).divideScalar(a2).sub(turnA.subVectors(whalePos, whaleBehind).divideScalar(a1)).divideScalar((a1 + a2) / 2);
      const turn = bend.dot(side);
      // It banks into a turn the harder the faster it takes it.
      up.crossVectors(side, whaleDir).applyAxisAngle(whaleDir, Math.max(-0.45, Math.min(0.45, turn * 10 * (1 + 0.6 * whaleEffort))) + 0.05 * Math.sin(time.value * 0.3));
      side.crossVectors(whaleDir, up);
      basis.makeBasis(whaleDir, up, side);
      depths.whale.position.copy(whalePos);
      depths.whale.quaternion.setFromRotationMatrix(basis);
      // The light gathers into the whale as it swims into view, and rises
      // back to the surface ahead of the ascent.
      const form = track(WHALE_FORM, p), leave = track(WHALE_LEAVE, p);
      depths.whaleUniforms.uProj.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      depths.whaleUniforms.uForm.value = form;
      depths.whaleUniforms.uLeave.value = leave;
      depths.whale.visible = form > 0.001 && leave < 0.999;
      // At rest it cruises as large whales do: a few strong strokes, then a
      // long glide with the flukes nearly still. Chasing the scroll, it beats
      // on through the glide, deeper and quicker the harder it works.
      const cycle = (time.value % 14) / 14;
      const rest = THREE.MathUtils.smoothstep(cycle, 0, 0.08) * (1 - THREE.MathUtils.smoothstep(cycle, 0.55, 0.7));
      const stroke = motion ? Math.max(rest, whaleEffort) : 0.4;
      depths.whaleUniforms.uSwim.value += dt * (motion ? ((2 * Math.PI) / 3.1) * (0.35 + 0.65 * stroke) * (1 + 0.55 * whaleEffort) : 0.3);
      depths.whaleUniforms.uBeat.value = 0.36 * (0.28 + 0.72 * stroke) * (1 + 0.18 * whaleEffort);
      depths.whaleUniforms.uTurn.value = turn;
      // Flippers steer: the inside one lifts through a turn, and both trim gently.
      const trim = 0.08 * Math.sin(time.value * 0.7);
      depths.whaleUniforms.uFlip.value.set(trim + turn * 5 + 0.05 * (1 - stroke), -trim * 0.8 - turn * 5 + 0.05 * (1 - stroke));
      depths.fishUniforms.uWhaleA.value.copy(whalePos).addScaledVector(whaleDir, -depths.whaleLength * 0.5);
      depths.fishUniforms.uWhaleB.value.copy(whalePos).addScaledVector(whaleDir, depths.whaleLength * 0.5);
      depths.fishUniforms.uBall.value.copy(BAIT_BALL);
      depths.bubbles.visible = bubbleAge < 4;
      depths.bubbleUniforms.uAge.value = bubbleAge;
      depths.bubbleUniforms.uPointScale.value = (height * dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 2;
    }

    // The light field and the cities.
    // Through the fall the phase runs evenly: each particle eases on its own.
    particleUniforms.uPhase.value = p > FALL[0] && p < FALL[1] ? 3 + (p - FALL[0]) / (FALL[1] - FALL[0]) : track(PHASE_STOPS, p);
    // The night sky: centred on the eye; the long exposure opens once the
    // stars are out and runs to the end of the act.
    particleUniforms.uSkyCenter.value.copy(camera.position);
    particleUniforms.uSpan.value = track([[at(4, 0.4), 0], [at(4, 0.93), SKY_SPAN]], p);
    particleUniforms.uSkyShow.value = track([[at(4, 0.1), 0.3], [at(4, 0.36), 1]], p);
    particleUniforms.uSkyPx.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    particleUniforms.uViewHeight.value = height;
    particleUniforms.uMapScale.value = Math.min(4, Math.max(1, camera.position.y / 70));
    particleUniforms.uAltitude.value = camera.position.y;
    forward.y = 0; forward.normalize();
    particleUniforms.uGlintAnchor.value.copy(camera.position).addScaledVector(forward, 92);
    particleUniforms.uPointer.value.copy(pointer);
    particleUniforms.uPointerForce.value = pointerForce * motion;
    linkMaterial.uniforms.uShow.value = track([[at(5, 0.468), 0], [at(5, 0.645), 1], [at(6, 0.3), 1], [at(6, 0.75), 0.35]], p);
    // The light between the cities is only drawn once it shows.
    linkPoints.visible = !under && linkMaterial.uniforms.uShow.value > 0.001;
    linkMaterial.uniforms.uReach.value = track([[at(5, 0.446), 0.05], [at(5, 0.858), 1]], p);

    // Grade.
    bloom.strength = track([[at(0, 0.5), 0.95], [at(1, 0.5), 0.85], [at(2, 0.35), 0.42], [at(2, 0.9), 0.45], [at(3, 0.3), 0.4], [at(3, 0.85), 0.42], [at(4, 0.3), 0.62], [at(4, 0.9), 0.7], [at(5, 0.716), 0.75], [at(6, 0.7), 0.72]], p);
    bloom.radius = track([[at(0, 0.5), 0.7], [at(1, 0.5), 0.42], [at(2, 0.4), 0.45], [at(3, 0.4), 0.4], [at(4, 0.3), 0.4], [at(5, 0.716), 0.4]], p);
    bloom.threshold = track([[at(1, 0.5), 0.72], [at(2, 0.4), 0.86], [at(3, 0.3), 0.84], [at(3, 0.85), 0.8], [at(4, 0.2), 0.72], [at(4, 0.4), 0.56], [at(4, 0.95), 0.58], [at(5, 0.4), 0.72], [at(5, 0.716), 0.78]], p);
    lens.uniforms.uTime.value = time.value;
    lens.uniforms.uExposure.value = track([[at(1, 0.6), 1.05], [at(2, 0.35), 0.95], [at(3, 0.3), 1.05], [at(4, 0.4), 1.1], [at(5, 0.716), 1.08]], p);
    // Beneath the surface the picture is all mid-tones, where grain and colour
    // fringes would read as murk: both ease off there.
    clarity += ((under ? 1 : 0) - clarity) * (snap ? 1 : 1 - Math.exp(-dt * 4));
    lens.uniforms.uAberration.value = (motion ? 0.016 : 0.006) * (1 - 0.5 * clarity);
    lens.uniforms.uGrain.value = 0.045 * (1 - 0.6 * clarity);

    if (under && (snap || frameCount % LEVELS[level].caustics === 0)) depths.renderCaustics(renderer, sunTravel.copy(diveSun).negate());
  };

  // The governor aims for 60 frames a second whatever the display: below about
  // 47 it steps down the ladder; with frames comfortably inside 60 it climbs
  // back, waiting longer each time a level has failed so it never flickers.
  const governor = (frameMs: number, now: number) => {
    if (options.fixedScale || now < settleUntil) return;
    if (!windowFrames.length) windowStart = now;
    windowFrames.push(frameMs);
    // A window is 36 frames, or under a second's worth on a slow device.
    if (windowFrames.length < 36 && (windowFrames.length < 8 || now - windowStart < 900)) return;
    const median = windowFrames.sort((a, b) => a - b)[windowFrames.length >> 1];
    windowFrames.length = 0;
    if (median > 21.3 && level < LEVELS.length - 1) {
      failures[level] += 1;
      level = Math.min(LEVELS.length - 1, level + (median > 34 ? 2 : 1)); upWindows = 0;
      settleUntil = now + 500; applyLevel();
    } else if (median < 17.6 && level > 0) {
      upWindows += 1;
      if (upWindows >= 2 * 2 ** Math.min(failures[level - 1], 5)) {
        level -= 1; upWindows = 0; settleUntil = now + 500; applyLevel();
      }
    } else upWindows = 0;
  };

  const frame = (now: number) => {
    raf = 0;
    if (dead || paused) return;
    const ms = Math.min(100, now - last);
    if (Math.abs(target - progress) > 1e-4 || Math.abs(pointerForceTarget - pointerForce) > 0.01) idleSince = now;
    // At rest the scene's own motion is slow and 30 frames a second carries it,
    // so every other frame is skipped: less heat and battery, and a cooler phone
    // keeps full quality for the next scroll. (Sooner on a slower device.)
    const resting = now - idleSince > (level >= 3 ? 4000 : 6000);
    if (resting) {
      skip = !skip;
      if (skip) { raf = requestAnimationFrame(frame); return; }
    }
    last = now;
    const dt = Math.min(0.05, ms / 1000);
    progress += (target - progress) * (1 - Math.exp(-dt * (motion ? 5 : 12)));
    frameCount += 1;
    update(dt, progress);
    composer.render(dt);
    // The frame rate shown is the one the device keeps up while moving.
    if (!resting) {
      frameEMA += (ms - frameEMA) * 0.08;
      fps = 1000 / frameEMA;
      governor(ms, now);
    }
    raf = requestAnimationFrame(frame);
  };

  resize();
  update(0, 0);
  // Compile every program up front, for the render target it will draw into,
  // so neither the first frame nor the dive stalls on a shader compile.
  const hidden: THREE.Object3D[] = [];
  scene.traverse(object => { if (!object.visible) { hidden.push(object); object.visible = true; } });
  renderer.setRenderTarget(composer.readBuffer);
  await renderer.compileAsync(scene, camera).catch(() => renderer.compile(scene, camera));
  renderer.setRenderTarget(depths.target);
  await renderer.compileAsync(depths.causticScene, depths.causticCamera).catch(() => renderer.compile(depths.causticScene, depths.causticCamera));
  renderer.setRenderTarget(depths.beamTarget);
  await renderer.compileAsync(depths.blurScene, depths.causticCamera).catch(() => renderer.compile(depths.blurScene, depths.causticCamera));
  renderer.setRenderTarget(shaftTarget);
  await renderer.compileAsync(shaftScene, camera).catch(() => renderer.compile(shaftScene, camera));
  renderer.setRenderTarget(null);
  hidden.forEach(object => { object.visible = false; });
  update(0, 0);
  raf = requestAnimationFrame(frame);

  const projected = new THREE.Vector3();
  return {
    setProgress: (p) => { target = Math.max(0, Math.min(1, p)); },
    setPointer: (x, y, force) => { pointerTarget.set(x, y); pointerForceTarget = force; idleSince = performance.now(); },
    setPaused: (value) => {
      paused = value;
      if (!paused && !raf && !dead) { last = performance.now(); settleUntil = last + 800; raf = requestAnimationFrame(frame); }
    },
    resize,
    stats: () => {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      return { particles: drawn, width: size.x, height: size.y, fps, scale: LEVELS[level].scale, tier, level };
    },
    cities: () => {
      // Home names while the camera is low; Tampa and Miami once the light has
      // reached them and the whole state is in view, with the states' names
      // set like a map's. All leave before the star forms.
      const home = track([[at(5, 0.475), 0], [at(5, 0.532), 1], [at(5, 0.603), 1], [at(5, 0.652), 0]], progress);
      const far = track([[at(5, 0.773), 0], [at(5, 0.887), 1], [at(5, 0.979), 1], [at(6, 0.1), 0]], progress);
      const named = track([[at(5, 0.73), 0], [at(5, 0.858), 1], [at(5, 0.979), 1], [at(6, 0.1), 0]], progress);
      const marks = cityWorld.map(({ name, v, far: isFar }) => {
        projected.copy(v).project(camera);
        const visible = projected.z < 1 && Math.abs(projected.x) < 1.1 && Math.abs(projected.y) < 1.1;
        return { name, x: (projected.x * 0.5 + 0.5) * width, y: (-projected.y * 0.5 + 0.5) * height, show: visible ? (isFar ? far : home) : 0 };
      });
      for (const { name, v } of stateWorld) {
        projected.copy(v).project(camera);
        // A state's name fades before the frame's edge would cut it.
        const inside = projected.z < 1 ? (1 - THREE.MathUtils.smoothstep(Math.abs(projected.x), 0.68, 0.86)) * (1 - THREE.MathUtils.smoothstep(Math.abs(projected.y), 0.8, 0.94)) : 0;
        marks.push({ name, x: (projected.x * 0.5 + 0.5) * width, y: (-projected.y * 0.5 + 0.5) * height, show: named * inside });
      }
      // The pole star is named once the sky is out, and left alone as it turns.
      const pole = track([[at(4, 0.38), 0], [at(4, 0.47), 1], [at(4, 0.68), 1], [at(4, 0.78), 0]], progress);
      skyDirection(SKY_LST0 + particleUniforms.uSpan.value - polarisRa, polarisDec, projected).multiplyScalar(SKY_RADIUS).add(camera.position).project(camera);
      const seen = projected.z < 1 && Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1;
      marks.push({ name: 'North Star', x: (projected.x * 0.5 + 0.5) * width, y: (-projected.y * 0.5 + 0.5) * height, show: seen ? pole : 0 });
      return marks;
    },
    renderOnce: (p) => { target = progress = p; update(1 / 60, p, true); composer.render(1 / 60); },
    dispose: () => {
      dead = true; cancelAnimationFrame(raf);
      scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(material) ? material : material ? [material] : []).forEach(m => m.dispose());
      });
      landTexture.dispose(); depths.dispose(); shafts.dispose(); composer.dispose(); renderer.dispose();
    },
  };
}
