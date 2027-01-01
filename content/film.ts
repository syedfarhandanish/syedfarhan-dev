import { projects } from './projects';

/**
 * Script for the opening film on the home page ("The way home").
 * Copy lives here; timing lives in `beats` (lengths are in screen-heights of scroll).
 */

export type BeatId =
  | 'hero'
  | 'path'
  | 'descent'
  | 'range'
  | 'valley'
  | 'window'
  | 'room'
  | 'about'
  | 'work'
  | 'lab'
  | 'skills'
  | 'journey'
  | 'contact'
  | 'exit';

export const beatLengths: [BeatId, number][] = [
  ['hero', 1.1],
  ['path', 1.9],
  ['descent', 1.2],
  ['range', 1.7],
  ['valley', 1.5],
  ['window', 1.5],
  ['room', 1.9],
  ['about', 1.2],
  ['work', 2.5],
  ['lab', 1.2],
  ['skills', 1.2],
  ['journey', 1.2],
  ['contact', 1.3],
  ['exit', 1],
];

const live = projects.filter((p) => p.status === 'live').length;

/** The name made of particles. Two lines are used on tall, narrow screens. */
export const filmName = { wide: ['SYED FARHAN.'], tall: ['SYED', 'FARHAN.'] };

/** Stars in the constellation, oldest first. x/y are percentages of the chart. */
export const milestones = [
  { year: '2021', title: 'Teach', detail: 'Computer basics for younger students in Mastuj', x: 4, y: 74 },
  { year: '2024', title: 'Train', detail: 'A year of freelancing and client work at ACEM', x: 27, y: 46 },
  { year: '2025', title: 'Found', detail: 'Started Collabs, a network run by students', x: 50, y: 60 },
  { year: '2025', title: 'Lead', detail: 'Deputy President of the student council', x: 72, y: 32 },
  { year: '2026', title: 'Ship', detail: `${live} live products and counting`, x: 94, y: 8 },
];

export interface Caption {
  beat: BeatId;
  /** When the caption is on screen, as a fraction of its beat. */
  from: number;
  to: number;
  title: string;
  body?: string;
}

/** Captions for the flight, before the room. */
export const flightCaptions: Caption[] = [
  { beat: 'path', from: 0.16, to: 0.9, title: 'From teaching computers to building with them' },
  { beat: 'range', from: 0.24, to: 0.9, title: 'Where I grew up, distance decides a lot' },
  {
    beat: 'valley',
    from: 0.16,
    to: 0.9,
    title: 'Software is how I push back',
    body: 'Bus seats on mountain roads. Fair school elections. Solar power for villages off the grid.',
  },
  { beat: 'window', from: 0.06, to: 0.42, title: 'By day, I study' },
  { beat: 'window', from: 0.46, to: 0.84, title: 'By night, I build' },
  { beat: 'room', from: 0.2, to: 0.62, title: 'Come in.', body: 'Everything here opens something. Pull the cord for daylight.' },
];

export type StationId = 'about' | 'work' | 'lab' | 'skills' | 'journey' | 'contact';

export interface Station {
  id: StationId;
  label: string;
  title: string;
  body: string;
  cta: string;
}

/** Stops inside the room. Each one leads to the matching section further down the page. */
export const stations: Station[] = [
  {
    id: 'about',
    label: 'Portrait',
    title: 'I’m Farhan',
    body: 'A Grade 12 student and developer from Tooq, a village in Mastuj. I learn fastest by shipping something real.',
    cta: 'Read my story',
  },
  {
    id: 'work',
    label: 'Laptop',
    title: 'Things I’ve shipped',
    body: `${projects.length} projects, ${live} of them live. Pick up anything on the desk to see how it was made.`,
    cta: 'See all projects',
  },
  {
    id: 'lab',
    label: 'Workbench',
    title: 'Don’t take my word for it',
    body: 'Size a solar system, cast a ballot, call a real API. Five small experiments that actually run.',
    cta: 'Try the lab',
  },
  {
    id: 'skills',
    label: 'Bookshelf',
    title: 'Tools I’ve used for real',
    body: 'Every skill on this shelf is linked to the projects where I used it.',
    cta: 'Browse the shelf',
  },
  {
    id: 'journey',
    label: 'Map',
    title: 'Every step so far',
    body: 'From a computer lab in Mastuj to the student council in Booni.',
    cta: 'Follow the route',
  },
  {
    id: 'contact',
    label: 'Letter',
    title: 'Write me a letter',
    body: 'Tell me about a problem worth solving. I read every message and reply within a few days.',
    cta: 'Start writing',
  },
];

/**
 * Sites shown on the laptop, as real captures in public/film/screens (see scripts/film/capture-sites.mjs).
 * `background` is what shows while the page loads.
 */
export const laptopSites = [
  { slug: 'collabs', title: 'Collabs', address: 'collabs.eu.org', background: '#150f3c' },
  { slug: 'easiness', title: 'Easiness', address: 'easiness.vercel.app', background: '#141b19' },
];

/** Objects on the desk that stand for a project. */
export const deskProjects = ['collabs', 'hindukush-express', 'collabs-e-vote', 'qrlab', 'easiness'] as const;
export type DeskProject = (typeof deskProjects)[number];
