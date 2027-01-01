'use client';

import { useEffect, useRef } from 'react';
import { skyline } from '@/content/skyline';
import { starField } from './stars';
import './sky.css';

export function Ridges({ className = '' }: { className?: string }) {
  return (
    <div className={`ridges ${className}`}>
      {(['far', 'mid', 'near'] as const).map((k) => (
        <svg key={k} viewBox="0 0 1600 320" preserveAspectRatio="none" className={`ridge ridge-${k}`}>
          <path d={skyline[k]} />
        </svg>
      ))}
    </div>
  );
}

/**
 * The sky behind every page. The sun and the moon sit on opposite ends of one big wheel whose hub is
 * below the horizon: changing the theme turns the wheel half a circle, so one sets while the other rises.
 * Scrolling turns it a little further, so whichever is up climbs as you read (always in the margin, clear of the text).
 */
export default function Sky() {
  const climb = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const film = document.documentElement.dataset.film === 'on' ? document.getElementById('film') : null;
      const from = film ? film.offsetTop + film.offsetHeight - window.innerHeight : 0;
      const range = Math.max(1, document.documentElement.scrollHeight - window.innerHeight - from);
      const p = Math.min(1, Math.max(0, (window.scrollY - from) / range));
      if (climb.current) climb.current.style.transform = `rotate(${(15 - p * 9).toFixed(2)}deg)`;
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);

  return (
    <div className="sky" aria-hidden>
      <div className="sky-night">
        <div className="sky-stars" style={{ backgroundImage: starField }} />
      </div>
      <div className="sky-day" />
      <div className="sky-glow" />
      <div ref={climb} className="sky-climb">
        <div className="sky-wheel">
          <div className="sky-sun" />
          <div className="sky-moon" />
        </div>
      </div>
      <Ridges className="sky-ridges" />
    </div>
  );
}
