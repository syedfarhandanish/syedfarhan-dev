import type { Ref } from 'react';
import { starField } from '@/components/sky/stars';
import './opening.css';

/** The places the film will visit, in order. */
const lines = ['Scattering the stars', 'Raising the Hindu Kush', 'Lighting a room in Tooq'];

const reel = Array.from({ length: 101 }, (_, i) => i).join('\n');

/**
 * The loading screen: a solar eclipse. The moon crosses the sun as the downloads arrive, the sky darkens,
 * the stars come out, and at 100 the eclipse is total. Its last flash becomes the spark the film starts from.
 *
 * Only transforms and opacity move, which browsers animate apart from the page's own work,
 * so it stays smooth while the 3D scenes are being built.
 */
export default function Opening({ ref, onSkip }: { ref: Ref<HTMLDivElement>; onSkip: () => void }) {
  return (
    <div ref={ref} className="opening" data-step="0" data-nosnippet>
      <div data-progress role="progressbar" aria-label="Loading the opening film" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
        <div className="opening-dusk" />
        <div className="opening-stars" style={{ backgroundImage: starField }} />
        <div className="opening-sun">
          <i className="opening-corona" />
          <i className="opening-glow" />
          <i className="opening-disc" />
          <i className="opening-moon" />
          <i className="opening-flash" />
        </div>
        <div className="opening-foot">
          <p className="opening-lines">
            {lines.map((l, i) => (
              <span key={l} data-line={i}>
                {l}
              </span>
            ))}
          </p>
          <div className="opening-count" aria-hidden>
            <div>{reel}</div>
          </div>
        </div>
      </div>
      <button type="button" className="opening-skip" onClick={onSkip}>
        Slow connection? Open the simple version
      </button>
    </div>
  );
}

/** Drives the screen without re-rendering React. */
export function openingControls(el: HTMLElement) {
  const bar = el.querySelector<HTMLElement>('[data-progress]')!;
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  let shown = 0;
  let last = 0;
  let timer = 0;
  const write = (p: number) => {
    last = performance.now();
    shown = p;
    el.style.setProperty('--p', p.toFixed(3));
    el.style.setProperty('--n', String(Math.round(p * 100)));
    el.dataset.step = String(Math.min(2, Math.floor(p * 3)));
    bar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  };
  return {
    /** Never goes backwards, and never reaches 100 by itself: only `finish` does that. */
    set(p: number) {
      const next = Math.min(0.99, p);
      if (next <= shown) return;
      clearTimeout(timer);
      // Downloads report hundreds of times a second; the eye needs about eight
      timer = window.setTimeout(() => write(next), Math.max(0, 120 - (performance.now() - last)));
    },
    /** Everything is ready: totality, the flash, and away. Resolves when the film may start moving. */
    async finish() {
      clearTimeout(timer);
      write(1);
      el.setAttribute('data-full', '');
      await wait(1050);
      el.setAttribute('data-done', '');
      await wait(380);
    },
    /** Leaves at once, without the ending. */
    hide() {
      clearTimeout(timer);
      el.setAttribute('data-done', '');
    },
  };
}

/** Keeps the page still while the screen is up, without hiding the scrollbar (which would shift the layout). */
export function holdScroll() {
  const keys = new Set([' ', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End']);
  const stop = (e: Event) => {
    if (e instanceof KeyboardEvent && (!keys.has(e.key) || (e.target as Element).closest?.('button, a, input, textarea'))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const events = ['wheel', 'touchmove', 'keydown'] as const;
  events.forEach((n) => window.addEventListener(n, stop, { capture: true, passive: false }));
  return () => events.forEach((n) => window.removeEventListener(n, stop, { capture: true }));
}
