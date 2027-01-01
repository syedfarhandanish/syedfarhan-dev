/**
 * Everything the film downloads, with real sizes. next.config.ts reads public/film when the site is built
 * and fills these in, so the loading screen counts true bytes and a changed file always gets a new address.
 */
const sizes = JSON.parse(process.env.FILM_SIZES || '{}') as Record<string, number>;

export const filmFile = (name: string) => `/film/${name}?v=${process.env.FILM_VERSION}`;
export const filmFileSize = (name: string) => sizes[name] ?? 50_000;

/** Fetched from <head>, before any JavaScript of the page has arrived. The earth map depends on the device, so it isn't here. */
export const filmPreload = Object.keys(sizes).filter((n) => !n.startsWith('earth-'));
