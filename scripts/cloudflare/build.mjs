// Builds the site as plain files for Cloudflare: node scripts/cloudflare/build.mjs
import { spawnSync } from 'node:child_process';

const run = (args, env = {}) => {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status) process.exit(r.status ?? 1);
};
run(['node_modules/next/dist/bin/next', 'build'], { SITE_HOST: 'cloudflare' });
run(['scripts/cloudflare/finish.mjs']);
