/**
 * Bakes the valley for the opening film from real elevation data.
 *   node scripts/film/bake-land.mjs <dem.f32> <out dir>
 * dem.f32: 1536×1280 float metres, Terrarium tiles z11 x1432–1437 y800–804 (AWS Terrain Tiles).
 * World: 1 unit = 175 m, looking from Booni (0, 20) along −z towards Tirich Mir.
 * Writes land-height.webp (16-bit height in R/G, lossless), land-light.webp (normal x, normal z, sky
 * visibility) and land-shadow.webp (moon shadow, sunrise shadow, ridge/gully detail).
 */
import fs from 'node:fs';
import sharp from 'sharp';
const [, , src, out] = process.argv;
const W = 1536, H = 1280, E = new Float32Array(fs.readFileSync(src).buffer.slice(0));
const S = 2.83, V = 1.75 / 175, BASE = 2060, P0 = [773, 593], F = [-0.9989, 0.047], RT = [-F[1], F[0]];
export const X0 = -220, Z0 = -270, SIZE_X = 440, SIZE_Z = 400, N = 1024;
const mir = (v, m) => { v = Math.abs(v); return v > m ? 2 * m - v : v; };
const dem = (x, z) => {
  const px = mir(P0[0] + RT[0] * x * S + F[0] * (20 - z) * S, W - 2), py = mir(P0[1] + RT[1] * x * S + F[1] * (20 - z) * S, H - 2);
  const i = Math.floor(px), j = Math.floor(py), u = px - i, v = py - j, k = j * W + i;
  return Math.max(0, ((E[k] * (1 - u) + E[k + 1] * u) * (1 - v) + (E[k + W] * (1 - u) + E[k + W + 1] * u) * v - BASE) * V);
};
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const vx = (z) => 9 * Math.sin(z * 0.028) + 4 * Math.sin(z * 0.061 + 1);
const weight = (x, z) => Math.max(sm(12, 58, Math.abs(x - vx(z))), sm(-50, -120, z));
const h = new Float32Array(N * N), dx = SIZE_X / N, dz = SIZE_Z / N;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = X0 + (i + 0.5) * dx, z = Z0 + (j + 0.5) * dz; h[j * N + i] = dem(x, z) * weight(x, z); }
const at = (i, j) => { i = Math.max(0, Math.min(N - 1.001, i)); j = Math.max(0, Math.min(N - 1.001, j)); const a = i | 0, b = j | 0, u = i - a, v = j - b, k = b * N + a, r = b < N - 1 ? N : 0, c = a < N - 1 ? 1 : 0; return (h[k] * (1 - u) + h[k + c] * u) * (1 - v) + (h[k + r] * (1 - u) + h[k + r + c] * u) * v; };
const light = Buffer.alloc(N * N * 3), shade = Buffer.alloc(N * N * 3), b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const dirs = Array.from({ length: 14 }, (_, k) => [Math.cos((k / 14) * 6.2832), Math.sin((k / 14) * 6.2832)]);
const steps = [1, 2, 3.5, 6, 10, 16, 26, 42, 66];
const shadow = (i, j, y, L, soft) => { const l = Math.hypot(L[0], L[2]), ux = L[0] / l, uz = L[2] / l, t = L[1] / l; let m = 1; for (let d = 1.2; d < 190; d *= 1.085, d += 0.35) { const y2 = y + 0.25 + d * t; if (y2 > 75) break; const hh = at(i + (ux * d) / dx, j + (uz * d) / dz); m = Math.min(m, 0.5 + ((y2 - hh) / d) * soft); if (m <= 0) return 0; } return Math.max(0, Math.min(1, m)); };
const moon = [0.86, 0.45, -0.12], sun = [0.42, 0.17, 0.89];
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const k = j * N + i, y = h[k], gx = (at(i + 1, j) - at(i - 1, j)) / (2 * dx), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * dz), n = 1 / Math.hypot(gx, gz, 1);
  let vis = 0; for (const [cx, cz] of dirs) { let m = 0; for (const s of steps) m = Math.max(m, (at(i + (cx * s) / dx, j + (cz * s) / dz) - y) / s); vis += 1 - m / Math.hypot(m, 1); }
  const lap = (at(i + 2, j) + at(i - 2, j) + at(i, j + 2) + at(i, j - 2)) / 4 - y;
  light[k * 3] = b8(-gx * n * 0.5 + 0.5); light[k * 3 + 1] = b8(-gz * n * 0.5 + 0.5); light[k * 3 + 2] = b8(vis / dirs.length);
  shade[k * 3] = b8(shadow(i, j, y, moon, 9)); shade[k * 3 + 1] = b8(shadow(i, j, y, sun, 12)); shade[k * 3 + 2] = b8(0.5 - lap * 0.9);
}
const img = (b) => sharp(b, { raw: { width: N, height: N, channels: 3 } });
await img(light).webp({ quality: 88, smartSubsample: true }).toFile(`${out}/land-light.webp`);
await img(shade).webp({ quality: 84, smartSubsample: true }).toFile(`${out}/land-shadow.webp`);
const M = 384, hb = Buffer.alloc(M * M * 3);
for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const v = Math.round((dem(X0 + (i / (M - 1)) * SIZE_X, Z0 + (j / (M - 1)) * SIZE_Z) / 80) * 65535); hb[(j * M + i) * 3] = v >> 8; hb[(j * M + i) * 3 + 1] = v & 255; }
await sharp(hb, { raw: { width: M, height: M, channels: 3 } }).webp({ lossless: true }).toFile(`${out}/land-height.webp`);
console.log('max height', h.reduce((a, b) => Math.max(a, b), 0).toFixed(1), ['land-light', 'land-shadow', 'land-height'].map((f) => f + ' ' + Math.round(fs.statSync(`${out}/${f}.webp`).size / 1024) + 'KB').join(', '));
if (process.argv[4]) { await img(light).png().toFile(process.argv[4] + '/light.png'); await img(shade).png().toFile(process.argv[4] + '/shade.png'); }
