/**
 * The site on Cloudflare. Pages, pictures and the film are static files and never reach this code;
 * only /api/* does (see run_worker_first in wrangler.jsonc). The handlers are the same ones Next.js uses.
 */
import { POST as contact } from '@/app/api/contact/route.api';
import { GET as projects } from '@/app/api/projects/route.api';

interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  CONTACT_LIMIT: { limit: (o: { key: string }) => Promise<{ success: boolean }> };
}

const allowed = (allow: string) => Response.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: allow } });

function secure(res: Response) {
  const out = new Response(res.body, res);
  out.headers.set('X-Content-Type-Options', 'nosniff');
  out.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return out;
}

const worker = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);

    if (pathname === '/api/projects') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return secure(allowed('GET'));
      return secure(await projects(req));
    }

    if (pathname === '/api/contact') {
      if (req.method !== 'POST') return secure(allowed('POST'));
      // Only Cloudflare's own header can be trusted for the visitor's address
      const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
      const { success } = await env.CONTACT_LIMIT.limit({ key: ip });
      if (!success) {
        return secure(Response.json({ ok: false, error: 'Too many messages in a short time. Please try again later or email me directly.' }, { status: 429 }));
      }
      const headers = new Headers(req.headers);
      headers.set('x-forwarded-for', ip);
      return secure(await contact(new Request(req, { headers })));
    }

    if (pathname.startsWith('/api/')) return secure(Response.json({ error: 'Not found' }, { status: 404 }));
    return env.ASSETS.fetch(req);
  },
};

export default worker;
