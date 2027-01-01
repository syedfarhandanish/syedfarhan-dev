'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { skillGroups } from '@/content/skills';
import { projects } from '@/content/projects';

/** The short list: every skill here was used in at least one project below it. */
const skills = skillGroups
  .flatMap((g) => g.items)
  .filter((s) => s.usedIn.length > 0 && !s.minor)
  .map((s) => ({ ...s, short: s.short ?? s.name }));
const used = projects.filter((p) => skills.some((s) => s.usedIn.includes(p.slug)));
type Sel = { kind: 'skill' | 'project'; id: string };

export default function Skills() {
  const [pinned, setPinned] = useState<Sel>({ kind: 'skill', id: 'TypeScript' });
  const [hover, setHover] = useState<Sel | null>(null);
  const [threads, setThreads] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const sel = hover ?? pinned;

  const pairs = skills.flatMap((s) => s.usedIn.map((slug) => [s.name, slug] as const)).filter(([s, p]) => (sel.kind === 'skill' ? s === sel.id : p === sel.id));
  const litSkills = new Set(pairs.map((p) => p[0]));
  const litProjects = new Set(pairs.map((p) => p[1]));
  const key = `${sel.kind}:${sel.id}`;
  const [listEnd, setListEnd] = useState(0);

  const draw = useCallback(() => {
    const root = box.current;
    if (!root) return;
    const o = root.getBoundingClientRect();
    setListEnd(root.querySelector('.threads-skills')!.getBoundingClientRect().bottom - o.top);
    const at = (k: string) => root.querySelector(`[data-k="${CSS.escape(k)}"]`)?.getBoundingClientRect();
    setThreads(
      pairs.flatMap(([s, p]) => {
        const a = at(`s-${s}`);
        const b = at(`p-${p}`);
        if (!a || !b) return [];
        const x1 = a.left - o.left + a.width / 2;
        const y1 = a.bottom - o.top - 2;
        const x2 = b.left - o.left + b.width / 2;
        const y2 = b.top - o.top;
        const k = Math.max(40, (y2 - y1) * 0.55);
        return [`M${x1.toFixed(1)} ${y1.toFixed(1)}C${x1.toFixed(1)} ${(y1 + k).toFixed(1)} ${x2.toFixed(1)} ${(y2 - k).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`];
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useLayoutEffect(draw, [draw]);
  useEffect(() => {
    const ro = new ResizeObserver(draw);
    ro.observe(box.current!);
    document.fonts?.ready.then(draw);
    return () => ro.disconnect();
  }, [draw]);

  const bind = (s: Sel) => ({
    'aria-pressed': pinned.kind === s.kind && pinned.id === s.id,
    onClick: () => setPinned(s),
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === 'mouse' && setHover(s),
    onPointerLeave: () => setHover(null),
  });
  const summary =
    pinned.kind === 'skill'
      ? `${pinned.id} was used in ${projects.filter((p) => litProjects.has(p.slug)).map((p) => p.title).join(', ')}`
      : `${projects.find((p) => p.slug === pinned.id)?.title} uses ${[...litSkills].join(', ')}`;

  return (
    <section id="skills" aria-labelledby="skills-title" className="section">
      <div className="shell">
        <h2 id="skills-title" className="title">
          What I work with
        </h2>
        <p className="lead">Pick a skill to see where I’ve used it, or a project to see what’s inside.</p>
        <div ref={box} className="threads">
          <svg aria-hidden key={key} style={{ '--end': `${listEnd}px` } as React.CSSProperties}>
            {threads.map((d, i) => (
              <path key={d} d={d} pathLength={1} style={{ '--i': i } as React.CSSProperties} />
            ))}
          </svg>
          <ul className="threads-skills">
            {skills.map((s) => (
              <li key={s.name}>
                <button type="button" data-k={`s-${s.name}`} data-lit={litSkills.has(s.name) || undefined} {...bind({ kind: 'skill', id: s.name })}>
                  {s.short}
                </button>
              </li>
            ))}
          </ul>
          <ul className="threads-projects">
            {used.map((p) => (
              <li key={p.slug}>
                <button type="button" data-k={`p-${p.slug}`} data-lit={litProjects.has(p.slug) || undefined} {...bind({ kind: 'project', id: p.slug })}>
                  {p.title}
                </button>
              </li>
            ))}
          </ul>
          <p className="sr-only" role="status">
            {summary}
          </p>
        </div>
      </div>
    </section>
  );
}
