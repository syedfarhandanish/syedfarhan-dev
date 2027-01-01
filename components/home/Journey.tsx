'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { certifications, experience, languages } from '@/content/experience';

const steps = [...experience].sort((a, b) => b.start.localeCompare(a.start));

/** A trail back to where it started. The orb follows your scroll; each stop opens when you ask. */
export default function Journey() {
  const [open, setOpen] = useState<string | null>(null);
  const trail = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = trail.current!;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const mid = window.innerHeight * 0.56;
      const y = Math.min(r.height - 30, Math.max(30, mid - r.top));
      el.style.setProperty('--y', `${y.toFixed(1)}px`);
      Array.from(el.children).forEach((c) => {
        const b = (c as HTMLElement).offsetTop + 30;
        c.toggleAttribute('data-passed', b <= y + 4);
      });
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    const ro = new ResizeObserver(on);
    ro.observe(el);
    window.addEventListener('scroll', on, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('scroll', on);
    };
  }, []);

  return (
    <section id="journey" aria-labelledby="journey-title" className="section">
      <div className="shell journey">
        <div className="journey-head">
          <h2 id="journey-title" className="title">
            The way here
          </h2>
          <p className="lead">From teaching computers in Mastuj to building software people use.</p>
          <dl>
            <div>
              <dt>Certificates</dt>
              <dd>{certifications.join(', ')}</dd>
            </div>
            <div>
              <dt>Languages</dt>
              <dd>{languages}</dd>
            </div>
          </dl>
        </div>
        <ol ref={trail} className="trail">
          {steps.map((e) => {
            const on = open === e.id;
            return (
              <li key={e.id}>
                <button type="button" aria-expanded={on} aria-controls={`step-${e.id}`} onClick={() => setOpen(on ? null : e.id)}>
                  <time>{e.start.slice(0, 4)}</time>
                  <span>
                    <b>{e.role}</b>
                    <small>{e.organization}</small>
                  </span>
                  <Plus className="h-5 w-5" aria-hidden />
                </button>
                <div id={`step-${e.id}`} className="fold" data-open={on || undefined} inert={!on}>
                  <div className="trail-detail">
                    <p>
                      <span className="trail-period">{e.period}</span> {e.summary}
                    </p>
                    {e.points.length > 0 && (
                      <ul>
                        {e.points.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    )}
                    {e.link &&
                      (e.link.href.startsWith('/') ? (
                        <Link href={e.link.href} className="text-link">
                          {e.link.label}
                        </Link>
                      ) : (
                        <a href={e.link.href} target="_blank" rel="noopener noreferrer" className="text-link">
                          {e.link.label}
                        </a>
                      ))}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
