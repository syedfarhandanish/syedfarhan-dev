'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { projects } from '@/content/projects';
import { services } from '@/content/services';
import { site } from '@/content/site';
import LocalTime from '@/components/ui/LocalTime';
import { travelTo } from '@/lib/film';

/** The end of the page is the horizon: reaching it raises the mountains. */
export default function Footer() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const io = new IntersectionObserver(([e]) => root.toggleAttribute('data-horizon', e.isIntersecting), { threshold: 0.18 });
    io.observe(ref.current!);
    return () => {
      io.disconnect();
      root.removeAttribute('data-horizon');
    };
  }, []);

  return (
    <footer ref={ref} className="site-footer no-print">
      <div className="footer-sky">
        <p className="footer-place">
          <LocalTime /> in Upper Chitral
        </p>
        <button type="button" className="text-link" onClick={() => travelTo(null)}>
          Back to the top
        </button>
        <nav aria-label="More pages" className="footer-pages">
          <Link href="/about">About me</Link>
          <Link href={services.path}>Web developer in Chitral</Link>
          {projects
            .filter((p) => p.caseStudy)
            .map((p) => (
              <Link key={p.slug} href={`/projects/${p.slug}`}>
                {p.title}
              </Link>
            ))}
        </nav>
      </div>
      <p className="footer-note">
        <span>
          © {new Date().getFullYear()} {site.name}
        </span>
        <span>
          Credits: city lights by{' '}
          <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">
            GeoNames
          </a>{' '}
          (CC BY 4.0), elevation from{' '}
          <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">
            Terrain Tiles
          </a>
          , scanned models by{' '}
          <a href="https://polyhaven.com/" target="_blank" rel="noopener noreferrer">
            Poly Haven
          </a>
        </span>
      </p>
    </footer>
  );
}
