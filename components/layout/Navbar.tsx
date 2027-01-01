'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { navSections, site } from '@/content/site';
import { filmStore } from '@/lib/film';
import { lockScroll } from '@/lib/scroll';
import BrandMark from '@/components/ui/BrandMark';
import SkyToggle from './SkyToggle';
import './navbar.css';

/**
 * The menu is a horizon: a small sun (or moon) travels along its edge and
 * stands above the section you are reading.
 */
export default function Navbar() {
  const pathname = usePathname();
  const isHome = pathname === '/';
  // The film is always dark, so the menu borrows the dark palette while it sits on top of it.
  const overFilm = useSyncExternalStore(filmStore.subscribe, filmStore.get, filmStore.getServer);
  const [active, setActive] = useState('');
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const orb = useRef<HTMLSpanElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const current = isHome && !overFilm ? active : '';

  useEffect(() => {
    if (!isHome) return;
    const els = navSections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: '-45% 0px -54% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [isHome]);

  // Stand the orb above the current label.
  useEffect(() => {
    const place = () => {
      const link = list.current?.querySelector<HTMLElement>(`[data-id="${current}"]`);
      if (!orb.current) return;
      if (link) orb.current.style.setProperty('--x', `${link.offsetLeft + link.offsetWidth / 2}px`);
      orb.current.toggleAttribute('data-up', !!link);
    };
    place();
    window.addEventListener('resize', place);
    document.fonts?.ready.then(place);
    return () => window.removeEventListener('resize', place);
  }, [current]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOpen(false), [pathname]);

  // Full-screen menu: freeze the page, close on Escape, keep focus inside.
  useEffect(() => {
    if (!open) return;
    const release = lockScroll();
    const items = () => [button.current!, ...Array.from(sheet.current!.querySelectorAll<HTMLElement>('a,button'))];
    items()[1]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
      if (e.key !== 'Tab') return;
      const all = items();
      const i = all.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? i - 1 : i + 1;
      if (next < 0 || next >= all.length) {
        e.preventDefault();
        all[next < 0 ? all.length - 1 : 0].focus();
      }
    };
    const mq = window.matchMedia('(min-width: 1024px)');
    const onWide = () => mq.matches && setOpen(false);
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onWide);
    return () => {
      release();
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onWide);
    };
  }, [open]);

  const href = (id: string) => (isHome ? `#${id}` : `/#${id}`);

  return (
    <header data-theme={overFilm ? 'dark' : undefined} className="site-header no-print" data-open={open || undefined}>
      <Link href="/" className="nav-brand" aria-label={`${site.name}, home`}>
        <BrandMark className="h-9 w-9" />
      </Link>

      <nav aria-label="Main" className="nav-horizon">
        <span ref={orb} className="nav-orb" aria-hidden />
        <ul ref={list}>
          {navSections.map((s) => (
            <li key={s.id}>
              <Link href={href(s.id)} data-id={s.id} aria-current={current === s.id ? 'true' : undefined}>
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="nav-side">
        <SkyToggle />
        <Link href={href('contact')} className="nav-talk">
          Let’s talk
        </Link>
        <button ref={button} type="button" className="nav-burger" aria-expanded={open} aria-controls="site-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
          <i />
          <i />
        </button>
      </div>

      <div id="site-menu" ref={sheet} className="nav-sheet" role="dialog" aria-modal="true" aria-label="Menu" inert={!open}>
        <ul>
          {navSections.map((s, i) => (
            <li key={s.id} style={{ '--i': i } as React.CSSProperties}>
              <Link href={href(s.id)} onClick={() => setOpen(false)}>
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
        <p>
          <a href={site.resume.href} target="_blank" rel="noopener">
            CV
          </a>
          {site.socials.map((s) => (
            <a key={s.id} href={s.href} target={s.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">
              {s.label}
            </a>
          ))}
        </p>
      </div>
    </header>
  );
}
