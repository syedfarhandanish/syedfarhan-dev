import { filmFile, filmPreload } from './film-files';
import { glideTo, jumpTo } from './scroll';

/**
 * Shared state between the opening film and the rest of the page:
 * whether the film is on screen, and how to travel past it.
 */

let over = false;
const listeners = new Set<() => void>();

export const filmStore = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  get: () => over,
  getServer: () => false,
  set(next: boolean) {
    if (next === over) return;
    over = next;
    listeners.forEach((l) => l());
  },
};

/** Fired after a long jump so the film can follow without replaying everything in between. */
export const JUMP_EVENT = 'sfd:jump';

/**
 * Runs in <head> before paint. Marks <html data-film> when this device should get the film: hardware WebGL 2,
 * no reduced-motion preference, no data saver, not a 2G connection. `?film=on|off` overrides it.
 * On the home page it also starts the film's downloads right away, next to the page's own JavaScript,
 * and takes the film away again if that JavaScript never arrives.
 */
export const filmInitScript = `(function(){try{var d=document.documentElement,q=/[?&]film=(on|off)/.exec(location.search);if(q&&q[1]==='off')return;if(!q){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;var n=navigator.connection;if(n&&(n.saveData||/2g/.test(n.effectiveType)))return;}var c=document.createElement('canvas').getContext('webgl2',q?{}:{failIfMajorPerformanceCaveat:true});if(!c)return;var x=c.getExtension('WEBGL_lose_context');if(x)x.loseContext();d.dataset.film='on';if(location.pathname!=='/')return;${JSON.stringify(filmPreload.map(filmFile))}.forEach(function(u){var l=document.createElement('link');l.rel='preload';l.as='fetch';l.crossOrigin='anonymous';l.fetchPriority='low';l.href=u;document.head.appendChild(l)});setTimeout(function(){if(!('filmAlive' in d.dataset))delete d.dataset.film},25000);}catch(e){}})();`;

/**
 * Scrolls to a section (or the top). Short trips scroll smoothly; long ones dip through
 * the page colour instead of racing through the whole film.
 */
export function travelTo(id: string | null) {
  const el = id ? document.getElementById(id) : null;
  if (id && !el) return;
  const y = el ? el.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) * 0.5 : 0;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const arrive = () => {
    if (id) history.replaceState(null, '', `#${id}`);
    const focus = el ?? document.getElementById('main');
    if (focus) {
      if (!focus.hasAttribute('tabindex')) focus.setAttribute('tabindex', '-1');
      focus.focus({ preventScroll: true });
    }
  };
  if (reduce) {
    jumpTo(y);
    arrive();
    return;
  }
  if (Math.abs(y - window.scrollY) < window.innerHeight * 2.2) {
    glideTo(y);
    arrive();
    return;
  }
  const curtain = document.createElement('div');
  curtain.className = 'film-curtain';
  curtain.setAttribute('aria-hidden', 'true');
  document.body.append(curtain);
  const go = curtain.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-in', fill: 'forwards' });
  const land = () => {
    jumpTo(y);
    window.dispatchEvent(new Event(JUMP_EVENT));
    arrive();
    const out = curtain.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 620, delay: 90, easing: 'ease-out', fill: 'forwards' });
    out.onfinish = out.oncancel = () => curtain.remove();
    setTimeout(() => curtain.remove(), 1500);
  };
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    land();
  };
  go.onfinish = once;
  setTimeout(once, 600);
}
