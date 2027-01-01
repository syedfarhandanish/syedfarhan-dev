import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';
import { imageWidths } from './lib/image';

/** Sizes and a fingerprint of the film's files: see lib/film-files.ts. */
function filmFiles() {
  const dir = path.join(process.cwd(), 'public', 'film');
  const hash = createHash('sha256');
  const sizes: Record<string, number> = {};
  const names = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join('/'))
    .sort();
  for (const name of names) {
    const data = readFileSync(path.join(dir, name));
    hash.update(name).update(data);
    sizes[name] = data.length;
  }
  return { FILM_VERSION: hash.digest('hex').slice(0, 10), FILM_SIZES: JSON.stringify(sizes) };
}

async function headers() {
  return [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    },
    // The film's files carry a fingerprint in their address, so a returning visitor never downloads them twice.
    ...(process.env.NODE_ENV === 'production'
      ? [
          {
            source: '/film/:path*',
            has: [{ type: 'query' as const, key: 'v' }],
            headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
          },
        ]
      : []),
    {
      // The service worker must never be served stale, or updates get stuck.
      source: '/sw.js',
      headers: [
        { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
      ],
    },
  ];
}

/**
 * `npm run build:cloudflare` turns the site into plain files. The API routes end in `.api.ts`, so that build
 * leaves them out and worker/index.ts serves them; response headers then come from scripts/cloudflare/finish.mjs.
 */
const cloudflare = process.env.SITE_HOST === 'cloudflare';

const nextConfig: NextConfig = {
  env: { ...filmFiles(), SITE_HOST: cloudflare ? 'cloudflare' : '' },
  ...(cloudflare
    ? {
        output: 'export',
        pageExtensions: ['tsx', 'ts'],
        images: {
          loader: 'custom',
          loaderFile: './lib/image.ts',
          imageSizes: imageWidths.filter((w) => w < 640),
          deviceSizes: imageWidths.filter((w) => w >= 640),
        },
      }
    : { pageExtensions: ['tsx', 'ts', 'api.ts'], images: { formats: ['image/avif', 'image/webp'] }, headers }),
};

export default nextConfig;
