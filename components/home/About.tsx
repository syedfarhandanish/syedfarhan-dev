'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { site } from '@/content/site';
import Sheet from '@/components/ui/Sheet';

export default function About() {
  const { about } = site;
  const words = about.opening.split(' ');
  const text = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);

  // First light: the words brighten one by one as they climb the screen.
  useEffect(() => {
    const el = text.current!;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.dataset.live = '';
    const spans = Array.from(el.children) as HTMLElement[];
    let raf = 0;
    let lit = -1;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const h = window.innerHeight;
      const p = (h * 0.86 - r.top) / (r.height + h * 0.3);
      const n = Math.round(Math.min(1, Math.max(0, p)) * spans.length);
      if (n === lit) return;
      lit = n;
      spans.forEach((s, i) => s.toggleAttribute('data-lit', i < n));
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
    <section id="about" aria-labelledby="about-title" className="section">
      <div className="shell about">
        <div>
          <h2 id="about-title" className="about-hello">
            Hi, I’m Farhan.
          </h2>
          <p ref={text} className="about-text">
            {words.map((w, i) => (
              <span key={i}>{w} </span>
            ))}
          </p>
          <button type="button" className="btn btn-ghost about-more" onClick={() => setOpen(true)}>
            Read the full story <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <figure className="about-window" data-reveal>
          <Image src={about.photo.src} alt={about.photo.alt} fill sizes="(min-width: 1024px) 340px, 70vw" className="object-cover" />
        </figure>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="My story">
        <div className="sheet-prose">
          {about.paragraphs.map((p) => (
            <p key={p.slice(0, 24)}>{p}</p>
          ))}
        </div>
        <dl className="sheet-facts">
          {about.facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
        <a href={site.resume.href} target="_blank" rel="noopener" className="btn btn-primary">
          Open my CV
        </a>
      </Sheet>
    </section>
  );
}
