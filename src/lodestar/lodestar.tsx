'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../icons/icon';
import { ACTS, JOURNEY_SCREENS, actAt, copyWindow } from './timeline';
import type { LodestarEngine } from './engine';
import './lodestar.css';

type Mode = 'loading' | 'live' | 'still';

// The engine (with three.js) starts downloading as soon as this module runs in
// the browser, not after the page has hydrated. (Never on the server.)
const engineModule = typeof window === 'undefined' ? null : import('./engine');
// (A failed download is handled where the engine is created; this only keeps
// it from being reported as unhandled in the meantime.)
void engineModule?.catch(() => undefined);

const COPY: { kicker: string; title: ReactNode; body: ReactNode }[] = [
  {
    kicker: 'Lodestar · A real-time journey',
    title: <>Every great website starts with <em>a single point of light.</em></>,
    body: 'Scroll slowly. Everything you see is drawn live by your device: no video, no pre-rendered frames.',
  },
  {
    kicker: '01 · Bearing',
    title: <>We give it <em>a direction.</em></>,
    body: 'Every point of light finds its place in the Compass Loft star, positioned by your graphics processor as you scroll.',
  },
  {
    kicker: '02 · The Gulf',
    title: <>Rooted in <em>the Gulf Coast.</em></>,
    body: 'A procedural sea at golden hour: layered wave physics, reflections of the sky and sun glitter, computed in real time.',
  },
  {
    kicker: '03 · Beneath',
    title: <>We go <em>beneath the surface.</em></>,
    body: 'Sunlight bends through moving waves into caustics and shafts of light, and a Rice’s whale, the Gulf’s only resident baleen whale, glides overhead. All of it simulated as you scroll.',
  },
  {
    kicker: '04 · True North',
    title: <>Everything turns around <em>one fixed point.</em></>,
    body: 'The real night sky over Pensacola, star by star. The North Star stands 30° above the horizon, as it does there, and hours of starlight wheel around it as you scroll.',
  },
  {
    kicker: '05 · Constellation',
    title: <>Connected to <em>the people you serve.</em></>,
    body: 'The real Gulf Coast and Florida, drawn in light: rooted in Pensacola, Pace, Milton, Cantonment, Gulf Shores and Mobile, and reaching east across the Panhandle and south to Tampa and Miami.',
  },
  {
    kicker: '06 · Arrival',
    title: <>Let’s find <em>your north star.</em></>,
    body: 'If this is what we build to show what the web can do, imagine what we can build for your business.',
  },
];

const format = new Intl.NumberFormat('en-US');

export function Lodestar() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const [act, setAct] = useState(0);

  useEffect(() => {
    const host = root.current!, surface = canvas.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const panels = [...host.querySelectorAll<HTMLElement>('[data-act-copy]')];
    const meter = host.querySelector<HTMLElement>('.ls-meter i')!;
    let engine: LodestarEngine | null = null, dead = false, raf = 0, lastAct = -1, hudClock = 0;

    const progress = () => {
      const range = document.documentElement.scrollHeight - innerHeight;
      return range > 0 ? Math.max(0, Math.min(1, scrollY / range)) : 0;
    };
    // Styles are written only when they change, so a still page does no style
    // work and a scrolling one touches only what moved.
    const written = new WeakMap<HTMLElement, { opacity?: string; transform?: string }>();
    const put = (el: HTMLElement, key: 'opacity' | 'transform', value: string) => {
      let last = written.get(el);
      if (!last) written.set(el, last = {});
      if (last[key] === value) return;
      last[key] = value;
      el.style[key] = value;
    };
    // Copy follows the same timeline as the world: rise in, hold, lift away.
    const paintCopy = (p: number) => {
      const { index, local } = actAt(p);
      if (index !== lastAct) { lastAct = index; setAct(index); host.dataset.act = ACTS[index].id; }
      panels.forEach((panel, i) => {
        let o = 0, shift = 0;
        if (i === index) {
          const span = copyWindow(i);
          const enter = i === 0 ? 1 : Math.min(1, Math.max(0, (local - span.enter) / span.rise));
          const leave = i === ACTS.length - 1 ? 0 : Math.min(1, Math.max(0, (local - span.leave) / span.fall));
          o = enter * (1 - leave);
          shift = (1 - enter) * 26 - leave * 26;
        }
        const ease = o * o * (3 - 2 * o);
        put(panel, 'opacity', ease.toFixed(3));
        put(panel, 'transform', `translate3d(0,${(reduced.matches ? 0 : shift).toFixed(1)}px,0)`);
        if (panel.hasAttribute('inert') !== ease < 0.5) panel.toggleAttribute('inert', ease < 0.5);
      });
      put(meter, 'transform', `scaleX(${p.toFixed(4)})`);
    };

    // Where each name sits relative to its light (left edge, width), measured
    // once and again whenever the layout or the fonts change.
    const extents = new Map<HTMLElement, [number, number]>();
    const extentOf = (el: HTMLElement) => {
      let extent = extents.get(el);
      const name = el.firstElementChild as HTMLElement | null;
      if (!extent && name) {
        const anchor = el.getBoundingClientRect(), box = name.getBoundingClientRect();
        extent = [box.left - anchor.left, box.width];
        extents.set(el, extent);
      }
      return extent;
    };
    void document.fonts?.ready.then(() => extents.clear());

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const p = progress();
      paintCopy(p);
      if (!engine) return;
      engine.setProgress(p);
      const layer = labels.current;
      if (layer) {
        engine.cities().forEach((city, i) => {
          const el = layer.children[i] as HTMLElement | undefined;
          if (!el) return;
          put(el, 'opacity', city.show.toFixed(3));
          if (city.show <= 0.01) return;
          // Keep every name wholly on screen: near an edge it slides inward.
          const extent = extentOf(el);
          let x = city.x;
          if (extent) {
            const left = x + extent[0], right = left + extent[1], edge = 8;
            if (left < edge) x += edge - left;
            else if (right > innerWidth - edge) x -= right - (innerWidth - edge);
          }
          put(el, 'transform', `translate3d(${x.toFixed(1)}px,${city.y.toFixed(1)}px,0)`);
        });
      }
      if (now - hudClock > 500 && hud.current) {
        hudClock = now;
        const s = engine.stats();
        hud.current.children[0].textContent = `${format.format(s.particles)} particles`;
        hud.current.children[1].textContent = `${s.width} × ${s.height} px`;
        hud.current.children[2].textContent = `${Math.round(Math.min(120, s.fps))} fps`;
      }
    };
    raf = requestAnimationFrame(tick);

    const pointer = (event: PointerEvent) => {
      if (!engine) return;
      const x = (event.clientX / innerWidth) * 2 - 1, y = 1 - (event.clientY / innerHeight) * 2;
      engine.setPointer(x, y, event.type === 'pointerleave' ? 0 : event.pointerType === 'mouse' ? 0.7 : 1);
    };
    const release = () => engine?.setPointer(9, 9, 0);
    const visibility = () => engine?.setPaused(document.hidden);
    const resize = () => { extents.clear(); engine?.resize(); };
    addEventListener('pointermove', pointer, { passive: true });
    addEventListener('pointerdown', pointer, { passive: true });
    addEventListener('pointerup', release, { passive: true });
    addEventListener('pointercancel', release, { passive: true });
    document.documentElement.addEventListener('pointerleave', release);
    document.addEventListener('visibilitychange', visibility);
    const observer = new ResizeObserver(resize);
    observer.observe(surface);

    const tier = new URLSearchParams(location.search).get('tier');
    (engineModule ?? import('./engine'))
      .then(({ createLodestar }) => createLodestar(surface, {
        reducedMotion: reduced.matches,
        tier: tier === 'mobile' || tier === 'high' || tier === 'ultra' ? tier : undefined,
        fixedScale: new URLSearchParams(location.search).has('fixed'),
      }))
      .then(created => {
        if (dead) { created.dispose(); return; }
        engine = created;
        engine.setProgress(progress());
        (window as unknown as { __lodestar?: LodestarEngine }).__lodestar = engine;
        surface.addEventListener('webglcontextlost', () => { engine?.dispose(); engine = null; setMode('still'); }, { once: true });
        setMode('live');
      })
      .catch(() => { if (!dead) setMode('still'); });

    return () => {
      dead = true; cancelAnimationFrame(raf); observer.disconnect();
      removeEventListener('pointermove', pointer); removeEventListener('pointerdown', pointer);
      removeEventListener('pointerup', release); removeEventListener('pointercancel', release);
      document.documentElement.removeEventListener('pointerleave', release);
      document.removeEventListener('visibilitychange', visibility);
      engine?.dispose(); engine = null;
    };
  }, []);

  const jump = (index: number) => {
    const range = document.documentElement.scrollHeight - innerHeight;
    const before = ACTS.slice(0, index).reduce((sum, a) => sum + a.length, 0);
    const p = (before + ACTS[index].length * copyWindow(index).focus) / JOURNEY_SCREENS;
    scrollTo({ top: index === 0 ? 0 : p * range, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  return (
    <div className="lodestar" ref={root} data-mode={mode} data-act="signal">
      <canvas className="ls-canvas" ref={canvas} aria-hidden="true" />
      <div className="ls-still" aria-hidden="true" />
      <header className="ls-header">
        <a className="ls-brand" href="https://compassloft.com/" aria-label="Compass Loft home"><Icon name="compass" /><span>Compass Loft</span></a>
        <a className="ls-cta" href="https://compassloft.com/start">Start a project <Icon name="arrow-up-right" /></a>
      </header>
      <div className="ls-meter" aria-hidden="true"><i /></div>
      <nav className="ls-rail" aria-label="Journey chapters">
        {ACTS.map((a, i) => (
          <button key={a.id} type="button" aria-current={act === i ? 'step' : undefined} onClick={() => jump(i)}>
            <span>{a.label}</span>
          </button>
        ))}
      </nav>
      <div className="ls-labels" ref={labels} aria-hidden="true">
        {['Pensacola', 'Pace', 'Milton', 'Cantonment', 'Gulf Shores', 'Mobile', 'Tampa', 'Miami'].map(name => <span key={name} data-city={name}><b>{name}</b></span>)}
        {['Florida', 'Alabama', 'Georgia', 'Mississippi'].map(name => <span key={name} data-state={name}><b>{name}</b></span>)}
        <span data-star="North Star"><b>North Star</b></span>
      </div>
      <main className="ls-track" style={{ height: `${JOURNEY_SCREENS * 100 + 100}svh` }}>
        <h1 className="ls-sr">Lodestar: a real-time 3D journey by Compass Loft, from a single point of light, beneath the Gulf and under the North Star, to the Gulf Coast.</h1>
        {COPY.map((copy, i) => (
          <section key={ACTS[i].id} className="ls-act" data-act-id={ACTS[i].id} style={{ height: `${ACTS[i].length * 100 + (i === ACTS.length - 1 ? 100 : 0)}svh` }}>
            <div className="ls-copy" data-act-copy={i}>
              <p className="ls-kicker">{copy.kicker}</p>
              <h2>{copy.title}</h2>
              <p className="ls-body">{copy.body}</p>
              {i === 0 && <span className="ls-cue" aria-hidden="true"><Icon name="arrow-down" /> Scroll</span>}
              {i === ACTS.length - 1 && (
                <div className="ls-actions">
                  <a className="ls-primary" href="https://compassloft.com/start">Start a project <Icon name="arrow-up-right" /></a>
                  <a href="https://compassloft.com/work">See the work <Icon name="arrow-right" /></a>
                  <button type="button" onClick={() => jump(0)}>Travel again <Icon name="rotate-left" /></button>
                </div>
              )}
              {i === ACTS.length - 1 && (
                <p className="ls-credit">Stars: the Hipparcos catalogue (ESA), via XHIP and d3-celestial (© 2015 Olaf Frohn, BSD-3-Clause). Coast and state lines: U.S. Census Bureau.</p>
              )}
            </div>
          </section>
        ))}
      </main>
      <div className="ls-hud" ref={hud} aria-hidden="true"><span>Preparing</span><span>WebGL 2</span><span>— fps</span></div>
      <div className="ls-loader" aria-hidden={mode !== 'loading'}>
        <Icon name="compass" />
        <p>Preparing the light</p>
        <i />
      </div>
      {mode === 'still' && <output className="ls-still-note">This browser can’t run the real-time journey, so you’re seeing the still version.</output>}
    </div>
  );
}
