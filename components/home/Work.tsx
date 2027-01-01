'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown } from 'lucide-react';
import { projects, statusLabels } from '@/content/projects';
import type { Project } from '@/content/types';

/** Projects with something to look at go in the gallery; the full list is one click away. */
const gallery = projects.filter((p) => p.media && p.presentation !== 'archive');
const N = gallery.length;
const mod = (n: number) => ((n % N) + N) % N;
/** Shortest signed distance from `pos` to slide i on the loop. */
const gap = (i: number, pos: number) => {
  const d = mod(i - pos);
  return d > N / 2 ? d - N : d;
};
const linkOf = (p: Project) => (p.caseStudy ? { href: `/projects/${p.slug}`, external: false } : p.links[0] ? { href: p.links[0].href, external: true } : null);

export default function Work() {
  const [index, setIndex] = useState(0);
  const [all, setAll] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const state = useRef({ pos: 0, target: 0, raf: 0, drag: null as null | { x: number; at: number; moved: number; t: number; v: number } });

  const paint = useCallback(() => {
    const { pos } = state.current;
    const w = cards.current[0]?.offsetWidth ?? 600;
    cards.current.forEach((c, i) => {
      if (!c) return;
      const d = gap(i, pos);
      const a = Math.abs(d);
      const bend = Math.sign(d) * Math.min(a, 1) * 38 + Math.sign(d) * Math.max(0, a - 1) * 9;
      const x = Math.sign(d) * (Math.min(a, 1) * 0.83 + Math.max(0, a - 1) * 0.5) * w;
      c.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${(-Math.min(a, 3) * 0.3 * w).toFixed(1)}px) rotateY(${(-bend).toFixed(2)}deg)`;
      c.style.opacity = String(Math.max(0, 1 - Math.max(0, a - 1.15) * 0.85));
      c.style.zIndex = String(20 - Math.round(a * 4));
      c.style.setProperty('--shade', String(Math.min(0.62, a * 0.5)));
      c.style.visibility = a > 2.4 ? 'hidden' : '';
    });
  }, []);

  const run = useCallback(() => {
    const s = state.current;
    if (s.raf) return;
    let last = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      s.pos += (s.target - s.pos) * (1 - Math.exp(-dt * 7.5));
      const rest = !s.drag && Math.abs(s.target - s.pos) < 0.0006;
      if (rest) s.pos = s.target;
      paint();
      s.raf = rest ? 0 : requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  }, [paint]);

  const go = useCallback(
    (to: number) => {
      state.current.target = to;
      setIndex(mod(Math.round(to)));
      run();
    },
    [run],
  );

  useEffect(() => {
    paint();
    const s = state.current;
    const ro = new ResizeObserver(paint);
    ro.observe(stage.current!);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
  }, [paint]);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const s = state.current;
    s.drag = { x: e.clientX, at: s.target, moved: 0, t: e.timeStamp, v: 0 };
  };
  const move = (e: React.PointerEvent) => {
    const s = state.current;
    if (!s.drag) return;
    const w = (cards.current[0]?.offsetWidth ?? 600) * 0.83;
    const dx = e.clientX - s.drag.x;
    if (Math.abs(dx) > 6 && !s.drag.moved) stage.current!.setPointerCapture(e.pointerId);
    s.drag.moved = Math.max(s.drag.moved, Math.abs(dx));
    if (s.drag.moved <= 6) return;
    const next = s.drag.at - dx / w;
    s.drag.v = (next - s.target) / Math.max(1, e.timeStamp - s.drag.t);
    s.drag.t = e.timeStamp;
    s.target = next;
    run();
  };
  const up = () => {
    const s = state.current;
    if (!s.drag) return;
    const { moved, v } = s.drag;
    s.drag = null;
    if (moved > 6) go(Math.round(s.target + Math.max(-0.6, Math.min(0.6, v * 140))));
  };

  const p = gallery[index];
  const link = linkOf(p);
  const live = p.links.find((l) => l.kind === 'live');

  return (
    <section id="work" aria-labelledby="work-title" className="section work" style={{ '--tint': p.accent } as React.CSSProperties}>
      <div className="shell">
        <h2 id="work-title" className="title">
          Things I’ve built
        </h2>
      </div>

      <div
        role="group"
        aria-roledescription="carousel"
        aria-label="Projects"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') go(Math.round(state.current.target) + 1);
          else if (e.key === 'ArrowLeft') go(Math.round(state.current.target) - 1);
          else return;
          e.preventDefault();
        }}
      >
        <div ref={stage} className="work-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {gallery.map((g, i) => (
            <div
              key={g.slug}
              ref={(el) => {
                cards.current[i] = el;
              }}
              className="work-card"
              style={{ '--accent-field': g.accent } as React.CSSProperties}
              aria-hidden
              onClick={() => {
                if (state.current.drag?.moved) return;
                const d = gap(i, Math.round(state.current.target));
                if (d !== 0) go(Math.round(state.current.target) + d);
              }}
            >
              {g.media!.fit === 'cover' ? (
                <Image src={g.media!.src} alt="" fill sizes="(min-width: 900px) 660px, 82vw" draggable={false} className="object-cover object-top" />
              ) : (
                <span className="work-logo">
                  <Image src={g.media!.src} alt="" width={220} height={220} draggable={false} />
                </span>
              )}
            </div>
          ))}
        </div>

        <div className="shell work-info">
          <button type="button" className="round-btn" aria-label="Previous project" onClick={() => go(Math.round(state.current.target) - 1)}>
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
          <div aria-live="polite" className="work-caption" key={p.slug}>
            <h3>{p.title}</h3>
            <p>{p.tagline}</p>
            <div className="work-links">
              {link && !link.external && (
                <Link href={link.href} className="btn btn-primary btn-sm">
                  See how I built it
                </Link>
              )}
              {live && (
                <a href={live.href} target="_blank" rel="noopener noreferrer" className={`btn btn-sm ${link?.external ? 'btn-primary' : 'btn-ghost'}`}>
                  Visit <ArrowUpRight className="h-4 w-4" aria-hidden />
                  <span className="sr-only"> {p.title} (opens in new tab)</span>
                </a>
              )}
            </div>
          </div>
          <button type="button" className="round-btn" aria-label="Next project" onClick={() => go(Math.round(state.current.target) + 1)}>
            <ArrowRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>

      <div className="shell work-all">
        <button type="button" aria-expanded={all} aria-controls="all-projects" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : `All ${projects.length} projects`}
          <ChevronDown className="h-4 w-4" aria-hidden />
        </button>
        <div id="all-projects" className="fold" data-open={all || undefined} inert={!all}>
          <ul>
            {projects.map((x) => {
              const l = linkOf(x);
              const body = (
                <>
                  <b>{x.title}</b>
                  <span>{x.tagline}</span>
                  <em data-status={x.status}>{statusLabels[x.status]}</em>
                </>
              );
              return (
                <li key={x.slug}>
                  {!l ? (
                    <div>{body}</div>
                  ) : l.external ? (
                    <a href={l.href} target="_blank" rel="noopener noreferrer">
                      {body}
                    </a>
                  ) : (
                    <Link href={l.href}>{body}</Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
