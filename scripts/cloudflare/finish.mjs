// After the static build: makes the picture sizes and writes the response headers that next.config.ts sets elsewhere.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const out = 'out';
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name).split(path.sep).join('/'));
const widths = JSON.parse(readFileSync('lib/image.ts', 'utf8').match(/imageWidths = (\[[^\]]+\])/)[1]);

/* ---- Pictures ---- */
const jobs = ['images', 'projects'].flatMap((d) => files(`public/${d}`)).filter((f) => /\.(png|jpe?g|webp)$/.test(f)).flatMap((f) => widths.map((w) => [f, w]));
let next = 0;
await Promise.all(
  Array.from({ length: Math.max(2, Math.floor(cpus().length / 2)) }, async () => {
    while (next < jobs.length) {
      const [f, w] = jobs[next++];
      const to = `${out}/img/${f.slice('public/'.length).replace(/\.\w+$/, '')}-${w}.webp`;
      mkdirSync(path.dirname(to), { recursive: true });
      await sharp(f).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toFile(to);
    }
  }),
);

/* ---- Headers ---- */
// Share images are written without a file extension, so Cloudflare has to be told what they are
const shareImages = files(out).filter((f) => /\/(opengraph|twitter)-image[^/.]*$/.test(f)).map((f) => f.slice(out.length));
const forever = '  Cache-Control: public, max-age=31536000, immutable';
writeFileSync(
  `${out}/_headers`,
  [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  X-Frame-Options: DENY',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    '/_next/static/*',
    forever,
    // Always requested with a fingerprint (?v=…), see lib/film-files.ts
    '/film/*',
    forever,
    '/img/*',
    '  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000',
    '/icons/*',
    '  Cache-Control: public, max-age=604800',
    '/sw.js',
    '  Content-Type: application/javascript; charset=utf-8',
    '  Cache-Control: no-cache, no-store, must-revalidate',
    "  Content-Security-Policy: default-src 'self'; script-src 'self'",
    ...shareImages.flatMap((p) => [p, '  Content-Type: image/png']),
    '',
  ].join('\n'),
);

/* ---- A last look ---- */
const all = files(out);
const big = all.filter((f) => statSync(f).size > 25 * 1024 * 1024);
if (big.length) throw new Error(`Too large for Cloudflare (25 MB each): ${big.join(', ')}`);
for (const f of ['index.html', '404.html', 'offline.html', 'sw.js', 'robots.txt', 'sitemap.xml']) if (!existsSync(`${out}/${f}`)) throw new Error(`${f} is missing from the build`);
console.log(`Ready for Cloudflare: ${all.length} files, ${(all.reduce((a, f) => a + statSync(f).size, 0) / 1e6).toFixed(1)} MB, share images: ${shareImages.length}`);
