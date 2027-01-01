import type Lenis from 'lenis';

/** The page's smooth scroller, when there is one (desktop, no reduced motion). */
let lenis: Lenis | null = null;

export function setLenis(l: Lenis | null) {
  lenis = l;
}

/** Jump without animation; keeps the smooth scroller's own position in step. */
export function jumpTo(y: number) {
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo({ top: y, behavior: 'instant' });
}

export function glideTo(y: number) {
  if (lenis) lenis.scrollTo(y, { duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4) });
  else window.scrollTo({ top: y, behavior: 'smooth' });
}

/** Freeze the page behind a dialog or menu. Returns the function that releases it. */
export function lockScroll() {
  const prev = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  lenis?.stop();
  return () => {
    document.body.style.overflow = prev;
    lenis?.start();
  };
}
