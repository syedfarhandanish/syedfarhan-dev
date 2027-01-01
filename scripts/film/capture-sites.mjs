/**
 * Captures project sites for the laptop in the opening film.
 *   npm i --no-save puppeteer-core
 *   node scripts/film/capture-sites.mjs "<path to chrome or edge>" [slug ...]
 * Writes public/film/screens/<slug>.webp (1400 px wide, up to four screens tall). Sites that don't answer
 * with 200 are skipped. Then list the slug in `laptopSites` in content/film.ts.
 */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const sites = {
  collabs: 'https://collabs.eu.org',
  easiness: 'https://easiness.vercel.app/',
  'hindukush-express': 'https://hindukushexpress.vercel.app/',
  'collabs-e-vote': 'https://evote.collabs.eu.org/',
  qrlab: 'https://www.qrlab.eu.org/',
  'collabs-mail': 'https://www.collabsmail.eu.org',
  'collabs-drop': 'https://collabsdrop.vercel.app/',
  'cosmopolitan-hostel': 'https://cosmopolitanhostel.vercel.app/',
};
const [, , exe, ...only] = process.argv;
const W = 1200;
const H = 690; // keeps the seams on whole pixels
const K = 1400 / W;
const out = 'public/film/screens';
fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--hide-scrollbars'] });

await Promise.all(
  Object.entries(sites)
    .filter(([slug]) => !only.length || only.includes(slug))
    .map(async ([slug, url]) => {
      // One window each: pages in background tabs don't run their reveal animations
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: W, height: H, deviceScaleFactor: K });
      const res = await page.goto(url, { waitUntil: 'load', timeout: 40000 }).catch(() => null);
      if (res?.status() !== 200) return console.log(slug, 'skipped:', res?.status() ?? 'no answer');
      await page.bringToFront();
      await wait(4000);
      const total = await page.evaluate(() => document.documentElement.scrollHeight);
      const n = Math.max(1, Math.min(4, Math.floor(total / H)));
      const parts = [];
      for (let i = 0; i < n; i++) {
        await page.evaluate((y, hide) => {
          if (hide) for (const e of document.querySelectorAll('body *')) if (['fixed', 'sticky'].includes(getComputedStyle(e).position)) e.style.visibility = 'hidden';
          window.scrollTo({ top: y, behavior: 'instant' });
        }, i * H, i > 0);
        await wait(i ? 1900 : 300);
        parts.push({ input: Buffer.from(await page.screenshot()), left: 0, top: Math.round(i * H * K) });
      }
      const file = `${out}/${slug}.webp`;
      const stitched = await sharp({ create: { width: 1400, height: Math.round(n * H * K), channels: 3, background: '#fff' } }).composite(parts).png().toBuffer();
      await sharp(stitched).webp({ quality: 80, smartSubsample: true }).toFile(file);
      console.log(slug, `${n} screens`, Math.round(fs.statSync(file).size / 1024) + 'KB');
    }),
);
await browser.close();
