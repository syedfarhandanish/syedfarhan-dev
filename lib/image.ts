/**
 * Where a picture is served from at a given width.
 * On Cloudflare the site is plain files, so the sizes are made at build time (scripts/cloudflare/finish.mjs);
 * elsewhere Next.js makes them on request.
 */
export const imageWidths = [96, 192, 256, 384, 640, 828, 1080, 1600];

export function imageUrl(src: string, width: number) {
  if (process.env.SITE_HOST !== 'cloudflare') return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
  if (!/\.(png|jpe?g|webp)$/.test(src)) return src;
  return `/img${src.replace(/\.\w+$/, '')}-${width}.webp`;
}

/** next/image calls this on Cloudflare builds (see next.config.ts). */
export default function imageLoader({ src, width }: { src: string; width: number }) {
  return imageUrl(src, width);
}
