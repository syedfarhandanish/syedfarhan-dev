import { beatLengths, type BeatId } from '@/content/film';

export interface Beat {
  id: BeatId;
  start: number;
  len: number;
}

/** Beats with absolute positions, measured in screen-heights of scroll. */
export const beats: Beat[] = [];
let cursor = 0;
for (const [id, len] of beatLengths) {
  beats.push({ id, start: cursor, len });
  cursor += len;
}

/** Total length of the film in screen-heights. */
export const filmLength = cursor;

const byId = Object.fromEntries(beats.map((b) => [b.id, b])) as Record<BeatId, Beat>;

export const beat = (id: BeatId) => byId[id];

/** Progress through one beat, clamped to 0–1. */
export function local(id: BeatId, u: number) {
  const b = byId[id];
  return Math.min(1, Math.max(0, (u - b.start) / b.len));
}

export function beatAt(u: number): Beat {
  for (let i = beats.length - 1; i >= 0; i--) if (u >= beats[i].start) return beats[i];
  return beats[0];
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const ease = (t: number) => {
  const x = clamp01(t);
  return x * x * x * (x * (6 * x - 15) + 10);
};
