'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import { ArrowDown, ArrowRight, FileText } from 'lucide-react';
import { useTheme } from '@/components/layout/ThemeProvider';
import { deskProjects, flightCaptions, milestones, stations, type StationId } from '@/content/film';
import { getProject } from '@/content/projects';
import { site } from '@/content/site';
import { filmStore, JUMP_EVENT, travelTo } from '@/lib/film';
import { filmFile, filmFileSize, filmPreload } from '@/lib/film-files';
import { jumpTo } from '@/lib/scroll';
import type { Engine, FrameState } from './engine';
import { createDownloads } from './engine/downloads';
import type { Target } from './engine/room';
import Opening, { holdScroll, openingControls } from './Opening';
import { beat, clamp01, filmLength, local, smooth } from './timeline';

/** Words fade in one after another; the spaces stay real so the text can be copied and read aloud. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((w, i) => (
        <span key={i}>
          {i > 0 && ' '}
          <span className="film-word" style={{ '--i': i } as React.CSSProperties}>
            {w}
          </span>
        </span>
      ))}
    </>
  );
}

const desk = deskProjects.map((slug) => {
  const p = getProject(slug)!;
  const external = !p.caseStudy;
  return { slug, title: p.title, href: external ? p.links[0].href : `/projects/${slug}`, external };
});

const chartPoints = milestones.map((m) => `${m.x * 10},${m.y * 4}`).join(' ');

export default function Film() {
  const { theme, toggle } = useTheme();
  const router = useRouter();
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const opening = useRef<HTMLDivElement>(null);
  const giveUp = useRef(() => {});
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    engine.current?.setDay(theme === 'light');
  }, [theme]);

  const toStation = useCallback((id: StationId) => {
    const el = section.current;
    if (!el || !stage.current) return;
    const b = beat(id);
    const top = el.getBoundingClientRect().top + window.scrollY;
    const range = el.offsetHeight - stage.current.clientHeight;
    jumpTo(top + ((b.start + b.len * (id === 'work' ? 0.46 : 0.72)) / filmLength) * range);
    engine.current?.flyTo();
  }, []);

  const pullCord = useCallback(() => {
    engine.current?.pull();
    window.setTimeout(toggle, 180);
  }, [toggle]);

  const select = useCallback(
    (t: Target) => {
      if (t.kind === 'cord') return pullCord();
      if (t.kind === 'project') {
        const p = desk.find((d) => d.slug === t.id)!;
        if (p.external) window.open(p.href, '_blank', 'noopener');
        else router.push(p.href);
        return;
      }
      // First click walks over to the object; a second one opens it.
      const open = section.current?.querySelector(`[data-station="${t.id}"]`)?.hasAttribute('data-on');
      if (open) travelTo(t.id);
      else toStation(t.id);
    },
    [pullCord, router, toStation],
  );
  const selectRef = useRef(select);
  useEffect(() => {
    selectRef.current = select;
  }, [select]);

  useEffect(() => {
    const root = document.documentElement;
    const el = section.current!;
    const st = stage.current!;
    // Kept here because React empties the refs just before the last frame can still run
    const picture = canvas.current!;
    if (root.dataset.film !== 'on') return;

    let dead = false;
    let eng: Engine | null = null;
    let visible = true;
    const $ = <T extends Element>(s: string) => Array.from(el.querySelectorAll<T & HTMLElement>(s));
    const one = (s: string) => el.querySelector<HTMLElement>(s)!;

    const target = () => {
      const range = el.offsetHeight - st.clientHeight;
      return range > 0 ? clamp01(-el.getBoundingClientRect().top / range) * filmLength : 0;
    };

    /* ---- Elements driven every frame ---- */
    const captions = $('[data-caption]').map((n, i) => ({ n, c: flightCaptions[i] }));
    const stops = $('[data-station]').map((n, i) => ({ n, id: stations[i].id }));
    const spots = $('[data-spot]').map((n) => ({ n, id: n.dataset.spot!, when: n.dataset.when!, half: 0 }));
    const tabs = $('[data-tab]');
    const hero = one('[data-hero]');
    const hint = one('[data-hint]');
    const chart = one('[data-chart]');
    const line = el.querySelector<SVGPolylineElement>('[data-line]')!;
    const stars = $('[data-star]');
    const alt = one('[data-alt]');
    const altValue = one('[data-alt-value]');
    const dock = one('[data-dock]');
    const scrim = one('[data-scrim]');
    const skip = one('[data-skip]');

    const on = (n: HTMLElement, v: boolean) => {
      if (v === n.hasAttribute('data-on')) return;
      n.toggleAttribute('data-on', v);
      n.inert = !v;
    };

    const paint = ({ u, intro, locate }: FrameState) => {
      if (intro > 0.8) root.classList.add('film-ready');
      on(hero, intro > 0.84 && u < 0.34);
      on(hint, intro > 0.95 && u < 0.5);
      for (const { n, c } of captions) {
        const b = beat(c.beat);
        const t = (u - b.start) / b.len;
        on(n, t > c.from && t < c.to);
      }

      const path = local('path', u);
      on(chart, path > 0.24 && path < 0.9);
      const drawn = smooth(0.26, 0.74, path);
      line.style.strokeDashoffset = String(1 - drawn);
      stars.forEach((s, i) => s.toggleAttribute('data-lit', drawn > milestones[i].x / 100 - 0.03 - (i ? 0 : 1)));

      const fall = local('descent', u);
      on(alt, fall > 0.06 && fall < 0.86);
      if (fall > 0) altValue.textContent = String(Math.round(3 + 405 * Math.pow(1 - smooth(0, 0.92, fall), 1.6)));

      const inRoom = local('room', u);
      const leaving = local('exit', u);
      on(dock, inRoom > 0.4 && leaving < 0.12);
      // Nothing dark may linger once the film has faded into the page
      scrim.style.opacity = String(1 - smooth(0.5, 0.85, leaving));
      picture.style.opacity = String(1 - smooth(0.58, 0.95, leaving));
      root.classList.toggle('film-playing', leaving < 0.5 && filmStore.get());
      skip.style.opacity = String(1 - smooth(0.3, 0.6, leaving));
      skip.style.visibility = leaving > 0.6 ? 'hidden' : '';
      let active: string | null = null;
      for (const { n, id } of stops) {
        const b = beat(id);
        const t = (u - b.start) / b.len;
        const v = t > 0.3 && t < 1.06 && !(id !== 'contact' && t >= 1.0);
        on(n, v);
        if (v) active = id;
      }
      tabs.forEach((t) => t.toggleAttribute('data-active', t.dataset.tab === active));
      const overview = inRoom > 0.66 && local('about', u) < 0.14;
      const atWork = local('work', u) > 0.8 && local('lab', u) < 0.08;
      for (const s of spots) {
        const at = (s.when === 'room' ? overview : atWork) ? locate(s.id) : null;
        on(s.n, !!at);
        if (!at) continue;
        // Keep the whole label on screen, even when its object sits near the edge.
        s.half ||= (s.n.firstElementChild as HTMLElement).offsetWidth / 2 + 10;
        const x = Math.min(st.clientWidth - s.half, Math.max(s.half, at.x));
        s.n.style.transform = `translate3d(${x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0)`;
      }
    };

    /* ---- Is the film on screen? ---- */
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !document.hidden) eng?.play();
      else eng?.pause();
    });
    io.observe(el);
    const onScroll = () => {
      // The last stretch has already faded to the page colour, so the page takes over from there.
      const over = el.getBoundingClientRect().bottom > window.innerHeight * 1.2;
      filmStore.set(over);
      if (!over) root.classList.remove('film-playing');
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    const onHide = () => (document.hidden || !visible ? eng?.pause() : eng?.play());
    document.addEventListener('visibilitychange', onHide);
    const onJump = () => eng?.snap();
    window.addEventListener(JUMP_EVENT, onJump);

    /* ---- Start ---- */
    root.dataset.filmAlive = '';
    const skipIntro = target() > 0.6 || (!!location.hash && location.hash !== '#top');
    // Somebody who lands further down the page can read on; the film gets ready behind them.
    const watching = () => el.getBoundingClientRect().bottom > window.innerHeight * 0.5 && !(location.hash && location.hash !== '#top');
    const screen = openingControls(opening.current!);
    let release = watching() ? holdScroll() : () => {};
    if (!watching()) root.classList.add('film-ready');

    const css = getComputedStyle(root);
    const family = (v: string) => css.getPropertyValue(v).trim() || 'sans-serif';

    // 100 means: every byte has arrived, every scene is built and drawn once, and the pictures further down are in.
    const quit = new AbortController();
    let built = 0;
    let pictures = 0;
    const report = () => {
      if (!dead) screen.set(0.04 + 0.52 * files.progress() + 0.4 * built + 0.04 * pictures);
    };
    const files = createDownloads(quit.signal, report);
    // These don't need the film's code, which is still on its way itself
    for (const name of filmPreload) files.get(filmFile(name), filmFileSize(name));
    report();
    const loadPictures = async () => {
      const list = Array.from(document.querySelectorAll<HTMLImageElement>('main img')).filter((i) => i.offsetParent);
      let n = 0;
      await Promise.all(
        list.map((i) => {
          i.loading = 'eager';
          return i
            .decode()
            .catch(() => {})
            .then(() => {
              pictures = ++n / list.length;
              report();
            });
        }),
      );
    };

    const stop = () => {
      dead = true;
      quit.abort();
      release();
      eng?.pause();
    };
    giveUp.current = () => {
      // No usable GPU after all, or the visitor would rather not wait: show the still version of the page instead.
      stop();
      delete root.dataset.film;
      root.classList.add('film-ready');
      root.classList.remove('film-playing');
      filmStore.set(false);
    };
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    (async () => {
      const { createEngine } = await import('./engine');
      if (dead) return;
      let rest: Promise<void> | null = null;
      const made = await createEngine(
        {
          canvas: picture,
          stage: st,
          fonts: { display: family('--font-bricolage'), mono: family('--font-jetbrains'), serif: family('--font-instrument') },
          day: root.dataset.theme === 'light',
          files,
          skipIntro,
          getTarget: target,
          onFrame: paint,
          onSelect: (t) => selectRef.current(t),
          onLost: () => giveUp.current(),
        },
        (p) => {
          built = p;
          // The film's own files have all arrived by now, so the page's pictures don't compete with them
          if (p > 0.6) rest ??= loadPictures();
          report();
        },
        () => dead,
      );
      if (!made) return;
      if (dead) return made.dispose();
      eng = engine.current = made;
      eng.setDay(root.dataset.theme === 'light');
      if (process.env.NODE_ENV !== 'production') (window as unknown as { __film: Engine }).__film = eng;
      // One slow picture further down the page must not keep the door shut
      await Promise.race([rest ?? loadPictures(), wait(4000)]);
      if (dead) return;
      if (watching()) await screen.finish();
      else screen.hide();
      if (dead) return;
      release();
      release = () => {};
      if (skipIntro) root.classList.add('film-ready');
      if (visible && !document.hidden) eng.play();
    })().catch((err) => {
      if (dead) return;
      console.error('[film] could not start, showing the still version', err);
      giveUp.current();
    });

    return () => {
      stop();
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener(JUMP_EVENT, onJump);
      root.classList.remove('film-ready', 'film-playing');
      filmStore.set(false);
      eng?.dispose();
      engine.current = null;
    };
  }, []);

  return (
    <section ref={section} id="film" className="film" data-theme="dark" aria-label="Introduction" style={{ '--film-length': filmLength } as React.CSSProperties}>
      <div ref={stage} className="film-stage">
        <canvas ref={canvas} className="film-canvas" aria-hidden />
        <div data-scrim className="film-scrim" aria-hidden />

        <Opening ref={opening} onSkip={() => giveUp.current()} />

        <h1 className="sr-only">{site.name}, web and software developer from {site.location}</h1>

        <div data-hero inert className="film-hero">
          <p className="film-hero-role">
            Software developer and student
            <br />
            {site.location}
          </p>
          <p className="film-hero-place">{site.coordinates}</p>
        </div>

        <p data-hint inert className="film-hint" aria-hidden>
          <span>Scroll to travel home</span>
          <i />
        </p>

        {/* Milestones as a constellation */}
        <div data-chart inert className="film-chart">
          <svg viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden>
            <polyline data-line points={chartPoints} pathLength={1} vectorEffect="non-scaling-stroke" />
          </svg>
          <ol>
            {milestones.map((m, i) => (
              <li key={m.title} data-star style={{ '--x': m.x, '--y': m.y, '--n': i } as React.CSSProperties}>
                <span className="film-star" aria-hidden />
                <div>
                  <b>{m.title}</b>
                  <time>{m.year}</time>
                  <p>{m.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div data-alt inert className="film-alt" aria-hidden>
          <span>{site.coordinates}</span>
          <strong>
            <b data-alt-value>408</b> km
          </strong>
          <span>above Chitral</span>
        </div>

        {flightCaptions.map((c) => (
          <div key={c.title} data-caption inert className={`film-caption film-caption-${c.beat}`}>
            <h2>
              <Words text={c.title} />
            </h2>
            {c.body && <p>{c.body}</p>}
          </div>
        ))}

        {stations.map((s) => (
          <div key={s.id} data-station={s.id} inert className="film-station">
            <h2>
              <Words text={s.title} />
            </h2>
            <p>{s.body}</p>
            <div className="film-actions">
              <a href={`#${s.id}`} className="btn btn-accent">
                {s.cta} <ArrowRight className="h-4 w-4" aria-hidden />
              </a>
              {s.id === 'about' && (
                <a href={site.resume.href} target="_blank" rel="noopener" className="btn btn-ghost">
                  <FileText className="h-4 w-4" aria-hidden /> CV
                </a>
              )}
            </div>
          </div>
        ))}

        {/* Labels that follow objects in the room */}
        {stations.map((s) => (
          <button key={s.id} type="button" data-spot={s.id} data-when="room" inert className="film-spot" onClick={() => toStation(s.id)}>
            <span>
              <i aria-hidden />
              {s.label}
            </span>
          </button>
        ))}
        <button type="button" data-spot="cord" data-when="room" inert className="film-spot film-spot-cord" onClick={pullCord}>
          <span>
            <i aria-hidden />
            {theme === 'light' ? 'Pull for night' : 'Pull for daylight'}
          </span>
        </button>
        {desk.map((d) => (
          <a
            key={d.slug}
            href={d.href}
            data-spot={d.slug}
            data-when="work"
            inert
            className="film-spot"
            {...(d.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            onClick={(e) => {
              if (d.external || e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              router.push(d.href);
            }}
          >
            <span>
              <i aria-hidden />
              {d.title}
            </span>
          </a>
        ))}

        <nav data-dock inert className="film-dock" aria-label="Objects in the room">
          {stations.map((s) => (
            <button key={s.id} type="button" data-tab={s.id} onClick={() => toStation(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>

        <a href="#about" data-skip className="film-skip">
          Skip the journey <ArrowDown className="h-4 w-4" aria-hidden />
        </a>
      </div>
    </section>
  );
}
