'use client';

import dynamic from 'next/dynamic';
import { useId, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { calculateVillageLoad, scheduleFrom, type Appliance } from '@/lib/loadmap-engine';
import Sheet from '@/components/ui/Sheet';

const Loading = () => <p className="py-16 text-center text-ink-3">Setting it up…</p>;
const LoadLab = dynamic(() => import('@/components/lab/LoadLab'), { loading: Loading });
const ApiLab = dynamic(() => import('@/components/lab/ApiLab'), { loading: Loading });
const BallotLab = dynamic(() => import('@/components/lab/BallotLab'), { loading: Loading });
const Terminal = dynamic(() => import('@/components/lab/Terminal'), { loading: Loading });

const tools = {
  energy: { title: 'Solar sizing, in full', Panel: LoadLab },
  ballot: { title: 'Try to cheat an election', Panel: BallotLab },
  api: { title: 'Call a real API', Panel: ApiLab },
  shell: { title: 'Browse by command line', Panel: Terminal },
} as const;
type Tool = keyof typeof tools;

const cards: { id: Tool; title: string; line: string }[] = [
  { id: 'ballot', title: 'Try to cheat an election', line: 'The rules behind Collabs e-Vote. Vote twice and see what stops you.' },
  { id: 'api', title: 'Call a real API', line: 'Send live requests to this site and read what comes back.' },
  { id: 'shell', title: 'Browse by command line', line: 'This portfolio as a small terminal, with tab completion.' },
];

const appliances: (Appliance & { short: string })[] = [
  { id: 'led', short: 'Lights', name: 'LED bulbs', wattage: 9, quantity: 4, schedule: scheduleFrom([[5, 7], [18, 23]]) },
  { id: 'phone', short: 'Phones', name: 'Phone chargers', wattage: 5, quantity: 3, schedule: scheduleFrom([[20, 23]]) },
  { id: 'tv', short: 'TV', name: 'Television', wattage: 60, quantity: 1, schedule: scheduleFrom([[19, 22]]) },
  { id: 'fan', short: 'Fan', name: 'Ceiling fan', wattage: 50, quantity: 1, schedule: scheduleFrom([[13, 17]]) },
  { id: 'pump', short: 'Water pump', name: 'Water pump', wattage: 370, quantity: 1, schedule: scheduleFrom([[7, 8]]) },
];

const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

export default function Lab() {
  const [tool, setTool] = useState<Tool | null>(null);
  const Panel = tool ? tools[tool].Panel : null;
  return (
    <section id="lab" aria-labelledby="lab-title" className="section">
      <div className="shell">
        <h2 id="lab-title" className="title">
          Try it yourself
        </h2>
        <div className="lab">
          <Village onMore={() => setTool('energy')} />
          <ul className="lab-cards">
            {cards.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setTool(c.id)}>
                  <b>{c.title}</b>
                  <span>{c.line}</span>
                  <ArrowUpRight className="h-5 w-5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Sheet open={!!tool} onClose={() => setTool(null)} title={tool ? tools[tool].title : ''} wide>
        {Panel && <Panel />}
      </Sheet>
    </section>
  );
}

/** LoadMap's calculation engine as a toy: a village's day drawn as a ridge, with the sun passing over it. */
function Village({ onMore }: { onMore: () => void }) {
  const [homes, setHomes] = useState(25);
  const [on, setOn] = useState<string[]>(['led', 'phone', 'tv', 'fan']);
  const id = useId();

  const r = useMemo(() => {
    const list = appliances.filter((a) => on.includes(a.id));
    return calculateVillageLoad(
      Array.from({ length: homes }, (_, i) => ({ id: String(i), appliances: list })),
      5,
      80,
    );
  }, [homes, on]);

  const top = Math.max(r.peakDemandKw, 0.001);
  const pts = Array.from({ length: 25 }, (_, h) => {
    const v = ((r.hourlyKw[(h + 23) % 24] + r.hourlyKw[h % 24] * 2 + r.hourlyKw[(h + 1) % 24]) / 4 / top) * 150;
    return [h * 25, 236 - v] as const;
  });
  const line = pts.reduce((d, [x, y], i) => {
    if (!i) return `M${x} ${y}`;
    const [px, py] = pts[i - 1];
    return `${d}C${px + 12.5} ${py} ${x - 12.5} ${y} ${x} ${y}`;
  }, '');

  return (
    <div className="village">
      <div className="village-copy">
        <h3>Light up a village</h3>
        <p>How much sun does it take to power homes off the grid? Pick what people use.</p>
      </div>
      <svg viewBox="0 0 600 250" preserveAspectRatio="none" role="img" aria-label={`Electricity use over a day, highest at ${r.peakHour}:00`}>
        <defs>
          <linearGradient id={`${id}-f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity=".55" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity=".04" />
          </linearGradient>
        </defs>
        <path className="village-arc" d="M150 236C220 20 380 20 450 236" vectorEffect="non-scaling-stroke" />
        <path className="village-area" d={`${line}L600 250L0 250Z`} fill={`url(#${id}-f)`} />
        <path className="village-line" d={line} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="village-hours" aria-hidden>
        <span>midnight</span>
        <span>sunrise</span>
        <span>noon</span>
        <span>sunset</span>
        <span>midnight</span>
      </div>
      <div className="village-controls">
        <div role="group" aria-label="Appliances in each home" className="village-chips">
          {appliances.map((a) => {
            const active = on.includes(a.id);
            return (
              <button key={a.id} type="button" aria-pressed={active} onClick={() => setOn((s) => (active ? s.filter((x) => x !== a.id) : [...s, a.id]))}>
                {a.short}
              </button>
            );
          })}
        </div>
        <label htmlFor={id}>
          <span>
            {homes} {homes === 1 ? 'home' : 'homes'}
          </span>
          <input id={id} type="range" min={1} max={120} value={homes} onChange={(e) => setHomes(Number(e.target.value))} style={{ '--v': `${((homes - 1) / 119) * 100}%` } as React.CSSProperties} />
        </label>
      </div>
      <dl aria-live="polite">
        <div>
          <dd>{fmt(Math.ceil((r.pvKw * 1000) / 450))}</dd>
          <dt>solar panels (450 W)</dt>
        </div>
        <div>
          <dd>{fmt(r.batteryKwh, r.batteryKwh < 10 ? 1 : 0)} kWh</dd>
          <dt>of batteries</dt>
        </div>
        <div>
          <dd>{fmt(r.dailyEnergyKwh, r.dailyEnergyKwh < 10 ? 1 : 0)} kWh</dd>
          <dt>used each day</dt>
        </div>
      </dl>
      <button type="button" className="text-link" onClick={onMore}>
        Open the full tool
      </button>
    </div>
  );
}
