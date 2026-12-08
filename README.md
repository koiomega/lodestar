# Lodestar

A real-time WebGL journey through the Gulf of Mexico, built by [Compass Loft](https://compassloft.com).
One field of light becomes a nebula, a star, sunlight on the sea, the real night sky and a map of
Florida, drawn live on your device as you scroll. There's no video and nothing is pre-rendered.

**See it live: [compassloft.com/lodestar](https://compassloft.com/lodestar)** (scroll slowly)

![The opening nebula](docs/media/nebula.jpg)

| | |
|---|---|
| ![Golden hour on the Gulf](docs/media/golden-hour.jpg) | ![A Rice's whale beneath the surface](docs/media/beneath.jpg) |
| ![Star trails around the North Star](docs/media/true-north.jpg) | ![The starlight falling to the coast](docs/media/starfall.jpg) |

![Florida and the Gulf Coast drawn in light](docs/media/florida.jpg)

## The journey

1. **Signal.** A spiralling nebula of light.
2. **Bearing.** The light finds its place in the Compass Loft star.
3. **The Gulf.** A procedural sea at golden hour, and the light becomes sun glitter on the water.
4. **Beneath.** A dive under the waves: caustics, shafts of light, a bait ball, and the light
   gathering into a Rice's whale (the Gulf's only resident baleen whale) that glides overhead.
5. **True North.** The real night sky over Pensacola. Scroll, and five and a half hours of star
   trails wheel around the North Star.
6. **Constellation.** The stars fall out of the sky onto the coast and become a map of Florida and
   the Gulf Coast, brightest around Pensacola and reaching east across the Panhandle and south to
   Tampa and Miami.
7. **Arrival.** The light gathers back into the star over Pensacola.

## How it works

- **One light field.** Up to 262,144 particles (81,920 on phones) in a single buffer, drawn in one
  call. Every particle carries what it needs for each formation, and the vertex shader moves it from
  one to the next on its own staggered schedule, so shapes dissolve and re-form instead of
  cross-fading.
- **The real sky.** 2,593 stars down to about magnitude 6 from the Hipparcos catalogue, at their true
  positions and colours, turned for Pensacola's latitude so the North Star sits 30° up. The scroll
  runs the clock. Each trail point is drawn as a short stroke along its arc to the next, so the trails
  read as continuous lines.
- **The starfall.** Stars are paired with map lights by their bearing from the camera; within each
  bearing the lowest stars take the nearest lights. The sky empties from the horizon up, the coast
  fills from the shore out, and no stream of light crosses another. Seen from the eye, each particle
  turns across the view at an even pace while its distance closes, trailing a short streak like a
  falling star.
- **The sea.** Eight layered Gerstner waves plus finer ripples, sky reflection, sun glitter and foam,
  per pixel. The camera follows monotone cubic curves through hand-placed shots, so it never
  overshoots.
- **Beneath.** The caustics are physical rather than painted: a fine mesh of the sea surface is
  refracted onto a plane below it, and each triangle's change in area sets how bright its light lands
  (the method Evan Wallace used for WebGL Water), into a 512 × 512 buffer that the sand, the fish,
  the whale and the light shafts all read. The shafts are ray-marched through the water in their own
  half-resolution pass, which reads the scene's depth. Add Snell's window and a schooling bait ball.
- **The whale.** Drawn in points of light, a quarter as many as the light field, sampled over a
  modelled Rice's whale: countershading, throat pleats, the gape and eye, and the three ridges ahead
  of the blowhole that set the species apart from most rorquals. Each point is lit by the water
  (caustics across the back, a rim along the silhouette, the odd glint) and covers a little of the
  water behind it, so the body keeps its weight, and points are sized on the skin, so the whale looks
  the same on every screen. As it swims into view, light drifts down the sunbeams and gathers into
  it head first; before the ascent it rises back to the surface, flukes first. It cruises the way
  large whales do, a few strong strokes then a long glide: the scroll sets where it's headed, it gets
  there with real momentum, and it glides to a stop when you do.
- **The map.** Florida and its neighbours from U.S. Census Bureau boundaries, generalized and smoothed,
  with dashed state lines. Lights are weighted by distance from Pensacola.
- **The finish.** A tuned bloom (complete Gaussian kernels, and B-spline upsampling so the coarsest
  levels stay round), then a single full-screen pass for lens dispersion, vignette, film grain, ACES
  tone mapping and the screen's colour space.
- **It adapts.** A frame-time governor steps down shaft samples, caustic refresh, bloom resolution,
  fish and particles before it ever lowers resolution, and climbs back when there's room. At rest it
  draws at 30 fps. It honours `prefers-reduced-motion`, and without WebGL 2 the page falls back to a
  still version.

## Running it

```sh
npm install
npm run dev
```

Open the address it prints and scroll. `npm run build` writes a static site to `dist/` that can be
hosted from any path.

Handy while developing:

- `?tier=mobile`, `?tier=high` or `?tier=ultra` forces a particle budget.
- `?fixed` turns off the adaptive quality (useful for screenshots).
- `window.__lodestar` is the running engine: `renderOnce(progress)` draws any point of the journey
  (0 to 1) and `stats()` reports particles, resolution, frame rate and quality level.

## Where things are

| File | What it does |
|---|---|
| `src/lodestar/engine.ts` | The scene: light field, camera path, timeline, post-processing and the quality governor |
| `src/lodestar/shaders.ts` | Most of the GLSL: particles, sea, sky, light shafts, lens |
| `src/lodestar/underwater.ts` | Caustics, sea floor, the whale, the bait ball, marine snow and bubbles |
| `src/lodestar/sky.ts` | The star catalogue, packed |
| `src/lodestar/geo.ts` | Coastlines and state lines |
| `src/lodestar/timeline.ts` | The acts and how long each one runs |
| `src/lodestar/lodestar.tsx` | The page: copy, map labels, chapter rail, frame-rate readout |
| `src/icons/` | The Compass Loft icon set the page uses |

Built with [three.js](https://threejs.org) r180, React 19, Vite and TypeScript. three.js is pinned to
0.180.0 on purpose: the bloom tweaks reach into its internals.

## Credits and licences

- Code: MIT, see [LICENSE](LICENSE).
- Star data: the Hipparcos catalogue (ESA), as compiled in XHIP (Anderson & Francis, 2012) and converted
  by [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn, BSD-3-Clause. See
  [third-party/d3-celestial-LICENSE.txt](third-party/d3-celestial-LICENSE.txt).
- Coastlines and state lines: U.S. Census Bureau cartographic boundaries via
  [us-atlas](https://github.com/topojson/us-atlas), public domain.
- Fonts, loaded from Google Fonts: Geist, Geist Mono and Instrument Serif (SIL Open Font License).
- The Compass Loft name and compass star logo aren't covered by the MIT licence.

Made on the Gulf Coast by [Compass Loft](https://compassloft.com).
