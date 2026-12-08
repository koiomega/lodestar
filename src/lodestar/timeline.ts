// The journey's seven acts. Lengths are in screen heights of scrolling; the
// overlay and the engine both read progress through these boundaries.

export const ACTS = [
  { id: 'signal', length: 1.25, label: 'Signal' },
  { id: 'bearing', length: 1.55, label: 'Bearing' },
  { id: 'gulf', length: 1.6, label: 'The Gulf' },
  { id: 'depths', length: 2.1, label: 'Beneath' },
  { id: 'north', length: 1.6, label: 'True North' },
  { id: 'constellation', length: 3.1, label: 'Constellation' },
  { id: 'arrival', length: 1.35, label: 'Arrival' },
] as const;

export type ActId = (typeof ACTS)[number]['id'];
const total = ACTS.reduce((sum, act) => sum + act.length, 0);
const starts: number[] = [];
ACTS.reduce((at, act) => { starts.push(at / total); return at + act.length; }, 0);

/** Total scrolling length, in screen heights (the last screen is the finale). */
export const JOURNEY_SCREENS = total;

/**
 * When each chapter's words rise in and lift away, as local progress through
 * its act, and where the chapter rail lands. Constellation opens with the
 * starlight falling to the coast, so its words wait until the light is down.
 */
export function copyWindow(index: number) {
  return ACTS[index]?.id === 'constellation'
    ? { enter: 0.46, rise: 0.12, leave: 0.8, fall: 0.12, focus: 0.62 }
    : { enter: 0.06, rise: 0.16, leave: 0.74, fall: 0.16, focus: 0.3 };
}

/** Progress (0..1) at a point inside an act: act index plus local 0..1. */
export function at(act: number, t: number) {
  const i = Math.max(0, Math.min(ACTS.length - 1, act));
  return starts[i] + (ACTS[i].length / total) * t;
}

/** Which act a progress value falls in, and how far through it. */
export function actAt(p: number) {
  let i = ACTS.length - 1;
  while (i > 0 && p < starts[i]) i--;
  return { index: i, local: Math.max(0, Math.min(1, (p - starts[i]) / (ACTS[i].length / total))) };
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Piecewise interpolation over [progress, value] stops, eased between stops. */
export function track(stops: [number, number][], p: number) {
  if (p <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [p1, v1] = stops[i];
    if (p <= p1) {
      const [p0, v0] = stops[i - 1];
      return v0 + (v1 - v0) * smooth(p0, p1, p);
    }
  }
  return stops[stops.length - 1][1];
}
