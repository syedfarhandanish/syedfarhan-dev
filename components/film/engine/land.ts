import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { beat, clamp01, local, mix, smooth } from '../timeline';
import type { LandAssets } from './assets';
import type { Quality } from './quality';

/* ------------------------------------------------------------------
   The valley: real elevation data around Booni, looking along -z at
   Tirich Mir. Close to the village the ground is shaped by hand, then it
   blends into the real slopes. Normals, sky visibility and the shadows at
   moonrise and sunrise are baked (see scripts/film/bake-land.mjs).
   ------------------------------------------------------------------ */

const AREA = { x: -220, z: -270, w: 440, d: 400 };

/** Deterministic random numbers, so the village looks the same on every visit. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const simplex = new SimplexNoise({ random: seeded(20) });

const valleyX = (z: number) => 9 * Math.sin(z * 0.028) + 4 * Math.sin(z * 0.061 + 1);

/** How much of the real terrain applies at a point (0 on the valley floor). Keep in step with the bake script. */
const real = (x: number, z: number) => Math.max(smooth(12, 58, Math.abs(x - valleyX(z))), smooth(-50, -120, z));

let dem: { data: Float32Array; size: number } | null = null;
function demAt(x: number, z: number) {
  if (!dem) return 0;
  const n = dem.size;
  const u = Math.min(n - 1.001, Math.max(0, ((x - AREA.x) / AREA.w) * (n - 1)));
  const v = Math.min(n - 1.001, Math.max(0, ((z - AREA.z) / AREA.d) * (n - 1)));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = u - i;
  const b = v - j;
  const k = j * n + i;
  const h = dem.data;
  return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
}

export function heightAt(x: number, z: number) {
  const d = Math.abs(x - valleyX(z));
  const w = real(x, z);
  let h = demAt(x, z) * w;
  h += smooth(5, 24, d) * (1.6 + simplex.noise(x * 0.05, z * 0.05) * 1.5) * (1 - w * 0.7);
  h += simplex.noise(x * 0.16, z * 0.16) * 0.16 * (1 - w);
  // Riverbed
  h -= (1 - smooth(1.2, 3.6, d)) * 0.9 * (1 - smooth(-50, -100, z));
  return h;
}

/**
 * Tileable layered noise, computed once instead of for every pixel of every frame.
 * R: height, G/B: slope in x/z, A: a second, coarser pattern.
 */
function noiseTexture() {
  const S = 512;
  const rnd = seeded(91);
  const lattice = (cells: number) => Float32Array.from({ length: cells * cells }, rnd);
  const layer = (octaves: number, base: number) => {
    const out = new Float32Array(S * S);
    let amp = 0.5;
    let cells = base;
    for (let o = 0; o < octaves; o++) {
      const g = lattice(cells);
      const step = cells / S;
      for (let y = 0; y < S; y++) {
        const fy = y * step;
        const y0 = Math.floor(fy);
        const ty = fy - y0;
        const v = ty * ty * (3 - 2 * ty);
        const a = (y0 % cells) * cells;
        const b = ((y0 + 1) % cells) * cells;
        for (let x = 0; x < S; x++) {
          const fx = x * step;
          const x0 = Math.floor(fx);
          const tx = fx - x0;
          const u = tx * tx * (3 - 2 * tx);
          const x1 = (x0 + 1) % cells;
          const top = g[a + x0] + (g[a + x1] - g[a + x0]) * u;
          const low = g[b + x0] + (g[b + x1] - g[b + x0]) * u;
          out[y * S + x] += (top + (low - top) * v) * amp;
        }
      }
      amp *= 0.5;
      cells *= 2;
    }
    return out;
  };
  const h = layer(6, 8);
  const c = layer(3, 6);
  const data = new Uint8Array(S * S * 4);
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      data[i * 4] = to(h[i]);
      data[i * 4 + 1] = to((h[i] - h[y * S + ((x + 8) % S)]) * 1.6 + 0.5);
      data[i * 4 + 2] = to((h[i] - h[((y + 8) % S) * S + x]) * 1.6 + 0.5);
      data[i * 4 + 3] = to(c[i]);
    }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const atmosphere = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uDay, uDawn;
  const vec3 FOG_NIGHT = vec3(.022, .046, .112);
  const vec3 FOG_DAWN = vec3(.33, .2, .25);
  const vec3 FOG_DAY = vec3(.5, .6, .76);
  vec3 sky3(vec3 night, vec3 dawn, vec3 day) { return mix(mix(night, dawn, uDawn), day, uDay); }
  float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n2(vec2 x) { vec2 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
    return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
  // One lookup stands in for five octaves of noise
  float f2(vec2 p) { return texture2D(uNoise, p * .125).r; }
`;

const terrainVertex = /* glsl */ `
  varying vec3 vW; varying vec3 vN; varying float vD;
  attribute float aD;
  void main() {
    vD = aD; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const terrainFragment = /* glsl */ `
  ${atmosphere}
  uniform sampler2D uLight, uShade, uRock, uRockN, uSnow;
  uniform float uTime, uContour, uFog;
  uniform vec3 uMoon, uSunDir, uLamp; uniform float uLampOn;
  varying vec3 vW; varying vec3 vN; varying float vD;
  void main() {
    float far = length(cameraPosition - vW);
    vec2 uv = vec2((vW.x - ${AREA.x.toFixed(1)}) / ${AREA.w.toFixed(1)}, 1. - (vW.z - ${AREA.z.toFixed(1)}) / ${AREA.d.toFixed(1)});
    vec3 lit = texture2D(uLight, uv).rgb;
    vec3 shade = texture2D(uShade, uv).rgb;
    float real = max(smoothstep(12., 58., vD), smoothstep(-50., -120., vW.z));
    vec2 t = lit.rg * 2. - 1.;
    vec3 nReal = normalize(vec3(t.x, sqrt(max(.02, 1. - dot(t, t))), t.y));
    vec3 n = normalize(mix(normalize(vN), nReal, real));

    // Photographed rock, at two scales so the tiling never shows
    vec3 nA = texture2D(uNoise, vW.xz * .1375).rgb; vec4 nB = texture2D(uNoise, vW.zx * .031 + .37);
    vec3 rockA = texture2D(uRock, vW.xz * .034 + vec2(0., vW.y * .02)).rgb;
    vec3 rockB = texture2D(uRock, vW.zx * .23 + vec2(vW.y * .11, 0.)).rgb;
    vec2 rn = texture2D(uRockN, vW.zx * .23 + vec2(vW.y * .11, 0.)).rg * 2. - 1.;
    float close = 1. - smoothstep(30., 130., far);
    n = normalize(n + vec3(rn.y, 0., rn.x) * mix(.16, .7, close) + vec3(nA.g - .5, 0., nA.b - .5) * .5 * close);

    float h = vW.y; float slope = 1. - n.y; float b = mix(nA.r, nB.r, .5);
    vec3 rock = rockA * mix(vec3(1.), rockB * 2.1, .55) * vec3(.62, .55, .5);
    rock *= mix(.72, 1.25, smoothstep(.3, .7, shade.b));
    vec3 field = mix(vec3(.1, .1, .055), vec3(.19, .15, .085), nB.a) * (.55 + rockB.g * 1.5);
    vec3 base = mix(field, rock, smoothstep(1.5, 9., h + (b - .5) * 8.));
    float snow = smoothstep(17., 27., h + (b - .5) * 15. + (shade.b - .5) * -16.) * (1. - smoothstep(.34, .62, slope));
    base = mix(base, texture2D(uSnow, vW.xz * .06).rgb * vec3(.94, .98, 1.06), snow);

    float ao = mix(1., pow(lit.b, 1.4) * 1.35, real);
    float moon = max(dot(n, uMoon), 0.) * mix(1., shade.r, real);
    float sun = max(dot(n, uSunDir), 0.) * mix(.35, shade.g, real);
    float glow = smoothstep(7., 24., h);                       // first light only reaches the tops
    vec3 night = base * (vec3(.042, .07, .165) * ao * (.55 + .45 * n.y) + vec3(.42, .56, .95) * moon * 1.5);
    vec3 dawn = base * (vec3(.3, .25, .4) * ao * (.55 + .45 * n.y) + vec3(1., .46, .2) * sun * 6.4 * glow + vec3(.5, .24, .22) * .35 * ao);
    vec3 day = base * (vec3(.3, .38, .56) * ao * (.5 + .5 * n.y) + vec3(1., .78, .54) * max(dot(n, normalize(vec3(-.55, .5, .66))), 0.) * 2.6);
    vec3 col = sky3(night, dawn, day);

    // Spill from the one lit window
    vec3 L = uLamp - vW; float ld = length(L);
    col += base * vec3(1., .55, .22) * uLampOn * 11. / (1. + ld * ld * .8) * max(dot(n, L / ld) * .7 + .3, 0.);

    // River
    float water = 1. - smoothstep(1.1, 2.1, vD + (b - .5) * .8);
    if (water > 0. && h < 2.5) {
      float g1 = pow(n2(vec2(vW.x * 5., vW.z * 1.5 + uTime * 2.2)) * .6 + n2(vec2(vW.x * 11., vW.z * 3.4 + uTime * 3.)) * .4, 4.) * 1.5;
      vec3 w = sky3(vec3(.03, .07, .17) + vec3(.4, .58, 1.) * g1 * .7, vec3(.34, .24, .28) + vec3(1., .66, .46) * g1 * .7, vec3(.26, .42, .5) + g1 * .5);
      col = mix(col, w, water * (1. - smoothstep(-50., -90., -vW.z * -1.)));
    }

    // Contour lines: the map under the mountains
    float k = h / 3.2; float w = fwidth(k);
    float line = 1. - smoothstep(0., 1.3, abs(fract(k - .5) - .5) / max(w, 1e-4));
    float major = 1. - smoothstep(0., 1.9, abs(fract(k / 5. - .5) - .5) / max(w / 5., 1e-4));
    float reach = uContour * 260.; float dist = length(vW.xz - vec2(0., 30.));
    float on = smoothstep(reach, reach - 60., dist) * (1. - smoothstep(.2, .6, w)) * (1. - uDay) * smoothstep(1.5, 5., h);
    float pulse = smoothstep(reach - 60., reach - 8., dist) * smoothstep(reach + 2., reach - 8., dist) * step(uContour, 1.15);
    col += vec3(1., .46, .18) * ((line * .05 + major * .24) * (1. - smoothstep(60., 220., far) * .75) + pulse * (line * .5 + major)) * on;

    // Air: thicker low in the valley, warm towards the light
    float air = 1. - exp(-pow(far * uFog, 1.45) * mix(1.25, .6, smoothstep(0., 46., h)));
    float mist = exp(-max(h, 0.) * .16) * smoothstep(30., 130., far) * .42;
    col = mix(col, sky3(FOG_NIGHT, FOG_DAWN, FOG_DAY), clamp(air + mist * (1. - air), 0., 1.) * mix(mix(1., .72, uDawn), .72, uDay));
    gl_FragColor = vec4(col, 1.);
  }
`;

const skyFragment = /* glsl */ `
  ${atmosphere}
  uniform float uTime; uniform vec3 uMoon, uSunDir; varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float y = clamp(d.y, 0., 1.);
    vec3 night = mix(FOG_NIGHT * 1.15, vec3(.008,.016,.05), pow(y, .42));
    // Milky Way
    vec3 axis = normalize(vec3(.72,.38,.3));
    float band = exp(-pow(dot(d, axis) * 3.6, 2.));
    vec2 q = vec2(atan(d.x, -d.z) * 3., d.y * 4.);
    float dust = f2(q * 1.8 + 3.);
    night += band * (vec3(.1,.13,.25) * dust * 1.5 + vec3(.2,.13,.11) * pow(dust, 3.) * 2.2) * smoothstep(.06,.4,y);
    // Stars
    vec3 a = d * 270.; vec3 id = floor(a); float s = h2(id.xy + id.z * 37.7);
    float tw = .7 + .3 * sin(uTime * 2. + s * 900.);
    float star = smoothstep(.5, .0, length(fract(a) - .5)) * step(.9945 - band * .006, s);
    night += vec3(.85,.92,1.) * star * tw * 1.5 * smoothstep(.02,.2,y);
    float m = max(dot(d, uMoon), 0.);
    float disc = smoothstep(.99935, .99952, m);
    float seas = f2(d.xy * 46. + 7.) * .5 + f2(d.yx * 90.) * .25;
    night += vec3(.62,.74,1.) * (pow(m, 260.) * .3 + pow(m, 24.) * .13);
    night = mix(night, vec3(1.5,1.56,1.7) * (.55 + seas), disc);
    // Sunrise: fire at the horizon, still blue overhead
    vec3 dawn = mix(vec3(.92,.42,.2), vec3(.44,.25,.35), smoothstep(0., .22, y));
    dawn = mix(dawn, vec3(.085,.11,.29), smoothstep(.12, .58, y));
    float wisps = smoothstep(.46,.8,f2(vec2(q.x * .5 + 2., q.y * 3.2)));
    dawn = mix(dawn, vec3(1.,.42,.26), wisps * .5 * (1. - smoothstep(.3,.8,y)));
    dawn += night * .25 * smoothstep(.3, .8, y);
    vec3 day = mix(vec3(.74,.66,.62), vec3(.11,.27,.62), pow(y, .5));
    day += vec3(1.,.72,.4) * pow(max(dot(d, uSunDir), 0.), 8.) * .35;
    float cl = smoothstep(.5,.85,f2(vec2(q.x * .8 + 9., q.y * 2.4)));
    day = mix(day, vec3(.95,.88,.84), cl * .45);
    // Alpha marks the sky, so the window in the room can put a sun or a moon behind the ridge
    gl_FragColor = vec4(sky3(night, dawn, day), 0.);
  }
`;

/** A Lombardy poplar painted leaf by leaf, for crossed cards. */
function poplarTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1024;
  const g = c.getContext('2d')!;
  const rnd = seeded(33);
  g.fillStyle = '#4a3c2e';
  g.fillRect(124, 820, 7, 204);
  // Upright branches first, then leaves in small clusters along them
  const half = (t: number) => 86 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.05 + t * 0.95)), 0.55) * (1 - t * 0.5);
  const wild = Array.from({ length: 60 }, () => 0.72 + rnd() * 0.42);
  for (let i = 0; i < 15000; i++) {
    const t = Math.pow(rnd(), 0.8);
    const w = half(t) * (wild[Math.floor(t * 29)] * (1 - ((t * 29) % 1)) + wild[Math.floor(t * 29) + 1] * ((t * 29) % 1));
    const x = 128 + (rnd() + rnd() - 1) * w * 1.12;
    const y = 950 - t * 930;
    const edge = Math.abs(x - 128) / Math.max(w, 1);
    const l = 17 + edge * 13 + rnd() * 17;
    g.fillStyle = `hsl(${70 + rnd() * 26} ${16 + rnd() * 14}% ${l}%)`;
    g.beginPath();
    g.ellipse(x, y, 1 + rnd() * 1.9, 2.4 + rnd() * 4.4, (rnd() - 0.5) * 0.9, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function poplarCards() {
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  // Front and back are separate faces with the same normals, so neither side goes black
  for (let k = 0; k < 6; k++) {
    const a = ((k % 3) / 3) * Math.PI;
    const x = Math.cos(a) * 0.5;
    const z = Math.sin(a) * 0.5;
    const b = k * 4;
    pos.push(-x, -0.5, -z, x, -0.5, z, x, 0.5, z, -x, 0.5, -z);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    // Normals lean outwards and up, so the cards shade like a rounded crown
    nor.push(-x, 0.8, -z, x, 0.8, z, x, 0.9, z, -x, 0.9, -z);
    if (k < 3) idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Maps a texture by position instead of UVs, so stretched boxes don't stretch their plaster. */
export function worldMapped<T extends THREE.MeshStandardMaterial>(m: T, scale: number): T {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vec3 wp = (modelMatrix * vec4(position, 1.)).xyz * ${scale.toFixed(3)}; vec3 wn = abs(mat3(modelMatrix) * normal);
      vec2 wuv = wn.y > wn.x && wn.y > wn.z ? wp.xz : (wn.x > wn.z ? wp.zy : wp.xy);
      #ifdef USE_MAP
        vMapUv = wuv;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv = wuv;
      #endif`,
    );
  };
  m.customProgramCacheKey = () => `world${scale}`;
  return m;
}

function softBlob() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const rnd = seeded(5);
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 66;
    const x = 128 + Math.cos(a) * r * 1.15;
    const y = 128 + Math.sin(a) * r * 0.6;
    const s = 26 + rnd() * 40;
    const grd = g.createRadialGradient(x, y, 0, x, y, s);
    grd.addColorStop(0, 'rgba(255,255,255,.13)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(c);
}

export function createLand(q: Quality, assets: LandAssets) {
  dem = assets.height;
  const scene = new THREE.Scene();
  const day = { value: 0 };
  const dawn = { value: 0 };
  const time = { value: 0 };
  const FOG = 0.0042;
  scene.fog = new THREE.FogExp2(new THREE.Color(0.022, 0.046, 0.112), FOG);
  const moonDir = new THREE.Vector3(0.86, 0.45, -0.12).normalize();
  const moonSeen = new THREE.Vector3(0.4, 0.36, -0.84).normalize(); // drawn where the camera can see it
  const sunDir = new THREE.Vector3(0.42, 0.17, 0.89).normalize();

  /* Terrain: denser around the valley floor, where the camera gets close */
  const seg = q.terrain;
  const geo = new THREE.PlaneGeometry(1, 1, seg, seg);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const aD = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i) * 2;
    const sz = pos.getY(i) * 2;
    const z = 20 + Math.sign(-sz) * Math.pow(Math.abs(sz), 1.3) * (sz > 0 ? 285 : 108);
    const x = valleyX(z) * (1 - Math.abs(sx)) + Math.sign(sx) * (0.22 * Math.abs(sx) + 0.78 * Math.pow(Math.abs(sx), 1.7)) * 215;
    pos.setXYZ(i, x, heightAt(x, z), z);
    aD[i] = Math.abs(x - valleyX(z));
  }
  // Nearest rows first: the camera always looks down -z, so hidden slopes behind are skipped early
  const order = geo.index!.array as Uint16Array | Uint32Array;
  const rowLength = seg * 6;
  const flipped = new (order.constructor as Uint32ArrayConstructor)(order.length);
  for (let r = 0; r < seg; r++) flipped.set((order as Uint32Array).subarray(r * rowLength, (r + 1) * rowLength), (seg - 1 - r) * rowLength);
  geo.setIndex(new THREE.BufferAttribute(flipped, 1));
  geo.setAttribute('aD', new THREE.BufferAttribute(aD, 1));
  geo.computeVertexNormals();
  const noise = { value: noiseTexture() };
  const tU = {
    uNoise: noise,
    uLight: { value: assets.landLight },
    uShade: { value: assets.landShadow },
    uRock: { value: assets.rock },
    uRockN: { value: assets.rockN },
    uSnow: { value: assets.snow },
    uDay: day,
    uDawn: dawn,
    uTime: time,
    uContour: { value: 0 },
    uFog: { value: FOG },
    uMoon: { value: moonDir },
    uSunDir: { value: sunDir },
    uLamp: { value: new THREE.Vector3() },
    uLampOn: { value: 1 },
  };
  const terrain = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({ uniforms: tU, vertexShader: terrainVertex, fragmentShader: terrainFragment }),
  );
  terrain.frustumCulled = false;
  scene.add(terrain);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(520, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: { uNoise: noise, uDay: day, uDawn: dawn, uTime: time, uMoon: { value: moonSeen }, uSunDir: { value: sunDir } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: skyFragment,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  terrain.renderOrder = -1;
  sky.renderOrder = 1; // after the terrain, so covered sky costs nothing
  scene.add(sky);

  const moon = new THREE.DirectionalLight('#8fb4ff', 1.5);
  moon.position.copy(moonDir).multiplyScalar(50);
  const hemi = new THREE.HemisphereLight('#3f5f9f', '#0a0d18', 1.25);
  scene.add(moon, hemi);

  /* ---- Village ---- */
  const rnd = seeded(77);
  const homeZ = 8;
  const homeX = valleyX(homeZ) + 9.5;
  const homeY = heightAt(homeX, homeZ) + 0.1;
  const winPos = new THREE.Vector3(homeX + 0.7, homeY + 1.72, homeZ);

  const houses: { x: number; y: number; z: number; w: number; h: number; d: number; r: number }[] = [];
  for (let i = 0; i < 400 && houses.length < 46; i++) {
    const z = mix(40, -58, rnd());
    const side = rnd() > 0.42 ? 1 : -1;
    const x = valleyX(z) + side * (5.5 + Math.pow(rnd(), 1.4) * 19);
    const w = 2.4 + rnd() * 2.2;
    const d = 2.2 + rnd() * 1.8;
    if (z > homeZ - 6 && Math.abs(x - homeX) < 8.5) continue;
    if (houses.some((o) => Math.hypot(o.x - x, o.z - z) < 5.2)) continue;
    houses.push({ x, y: heightAt(x, z), z, w, h: 1.7 + rnd() * 0.9, d, r: (rnd() - 0.5) * 0.7 });
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  const stone = new THREE.MeshLambertMaterial({ color: '#c9b39a', map: assets.plaster });
  const roofMat = new THREE.MeshLambertMaterial({ color: '#3d3a3c' });
  const bodies = new THREE.InstancedMesh(box, stone, houses.length);
  const roofs = new THREE.InstancedMesh(box, roofMat, houses.length);
  const panes: THREE.Matrix4[] = [];
  const m = new THREE.Matrix4();
  const qt = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const shade = new THREE.Color();
  houses.forEach((o, i) => {
    qt.setFromAxisAngle(up, o.r);
    bodies.setMatrixAt(i, m.compose(new THREE.Vector3(o.x, o.y + o.h / 2 - 0.5, o.z), qt, new THREE.Vector3(o.w, o.h + 1, o.d)));
    roofs.setMatrixAt(i, m.compose(new THREE.Vector3(o.x, o.y + o.h + 0.1, o.z), qt, new THREE.Vector3(o.w + 0.5, 0.22, o.d + 0.5)));
    bodies.setColorAt(i, shade.setHSL(0.075, 0.2, 0.4 + rnd() * 0.2));
    const wins = 1 + Math.floor(rnd() * 2.4);
    for (let k = 0; k < wins; k++) {
      const off = new THREE.Vector3((k - (wins - 1) / 2) * 1.05, o.h * 0.55, o.d / 2 + 0.03).applyQuaternion(qt);
      panes.push(new THREE.Matrix4().compose(off.add(new THREE.Vector3(o.x, o.y, o.z)), qt, new THREE.Vector3(0.52, 0.62, 1)));
    }
  });
  scene.add(bodies, roofs);

  const paneGeo = new THREE.PlaneGeometry(1, 1);
  const paneSeed = new Float32Array(panes.length).map(() => rnd());
  paneGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(paneSeed, 1));
  const sleep = { value: 0 };
  const paneMat = new THREE.ShaderMaterial({
    uniforms: { uSleep: sleep, uDay: day },
    vertexShader: `attribute float aSeed; varying float vS; varying vec2 vUv; void main(){ vS = aSeed; vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `
      uniform float uSleep, uDay; varying float vS; varying vec2 vUv;
      void main() {
        float on = step(uSleep, vS * .94) * step(.12, vS);
        vec2 g = abs(vUv - .5); float bar = step(.03, g.x) * step(.03, g.y) * step(g.x, .45) * step(g.y, .45);
        vec3 lit = mix(vec3(1.,.5,.17), vec3(1.,.7,.36), fract(vS * 9.)) * 2.1;
        gl_FragColor = vec4(mix(vec3(.02,.03,.06), lit, on * bar * (1. - uDay)), 1.);
      }`,
  });
  const windows = new THREE.InstancedMesh(paneGeo, paneMat, panes.length);
  panes.forEach((p, i) => windows.setMatrixAt(i, p));
  scene.add(windows);

  /* Far lights on the slopes: other villages */
  const far = q.low ? 110 : 240;
  const fp = new Float32Array(far * 3);
  const fs = new Float32Array(far);
  for (let i = 0; i < far; i++) {
    const z = mix(0, -112, Math.pow(rnd(), 0.8));
    const x = valleyX(z) + (rnd() - 0.5) * 2 * mix(16, 42, rnd());
    fp.set([x, heightAt(x, z) + 0.7, z], i * 3);
    fs[i] = rnd();
  }
  const farGeo = new THREE.BufferGeometry();
  farGeo.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  farGeo.setAttribute('aSeed', new THREE.BufferAttribute(fs, 1));
  const farMat = new THREE.ShaderMaterial({
    uniforms: { uSleep: sleep, uPixel: { value: 1 }, uTime: time, uDay: day },
    vertexShader: `attribute float aSeed; uniform float uSleep, uPixel, uTime, uDay; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(.34 * uPixel / -mv.z, 1.5, 12.); vA = step(uSleep * .9, aSeed) * (.55 + .45 * sin(uTime * 1.4 + aSeed * 80.)) * (1. - uDay); }`,
    fragmentShader: `varying float vA; void main(){ float a = smoothstep(.5, 0., length(gl_PointCoord - .5)); gl_FragColor = vec4(vec3(1.,.62,.28) * 1.7, a * vA); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(farGeo, farMat));

  /* Poplars along the river */
  const trees: THREE.Matrix4[] = [];
  for (let i = 0; i < 900 && trees.length < (q.low ? 110 : 230); i++) {
    const z = mix(62, -66, rnd());
    const side = rnd() > 0.5 ? 1 : -1;
    const x = valleyX(z) + side * (3.4 + Math.pow(rnd(), 2) * 22);
    if (z > homeZ - 2 && x > homeX - 7.5 && x < homeX + 6.5) continue;
    if (houses.some((o) => Math.hypot(o.x - x, o.z - z) < 2.9)) continue;
    const h = 4.2 + rnd() * 4.4;
    trees.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, heightAt(x, z) + h / 2 - 0.2, z),
        qt.setFromAxisAngle(up, rnd() * 6),
        new THREE.Vector3(1.5 + rnd() * 0.7, h, 1.5 + rnd() * 0.7),
      ),
    );
  }
  const poplar = poplarCards();
  const treeMesh = new THREE.InstancedMesh(
    poplar,
    new THREE.MeshLambertMaterial({ map: poplarTexture(), alphaTest: 0.42, color: '#b9c9a8' }),
    trees.length,
  );
  trees.forEach((t, i) => treeMesh.setMatrixAt(i, t));
  scene.add(treeMesh);

  /* ---- Home: the one window that stays lit ---- */
  const home = new THREE.Group();
  home.position.set(homeX, homeY, homeZ);
  scene.add(home);
  const wall = worldMapped(new THREE.MeshStandardMaterial({ color: '#c0a78c', map: assets.plaster, normalMap: assets.plasterN, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 1 }), 0.42);
  const timber = worldMapped(new THREE.MeshStandardMaterial({ color: '#8d6a4d', map: assets.floor, roughness: 0.85 }), 0.7);
  const put = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D = home) => {
    const b = new THREE.Mesh(box, mat);
    b.scale.set(w, h, d);
    b.position.set(x, y, z);
    parent.add(b);
    return b;
  };
  const W = 1.7;
  const H = 1.3;
  const cx = 0.7;
  const cy = 1.72;
  const left = -3.4;
  const right = 3.2;
  const top = 3.1;
  put(wall, cx - W / 2 - left, top + 3, 0.3, (left + cx - W / 2) / 2, top / 2 - 1.5, -0.15);
  put(wall, right - cx - W / 2, top + 3, 0.3, (right + cx + W / 2) / 2, top / 2 - 1.5, -0.15);
  put(wall, W, top - cy - H / 2, 0.3, cx, (top + cy + H / 2) / 2, -0.15);
  put(wall, W, cy - H / 2 + 3, 0.3, cx, (cy - H / 2) / 2 - 1.5, -0.15);
  put(wall, 0.3, top + 3, 4.6, left + 0.15, top / 2 - 1.5, -2.5);
  put(wall, 0.3, top + 3, 4.6, right - 0.15, top / 2 - 1.5, -2.5);
  put(roofMat, right - left + 0.9, 0.3, 5.8, (left + right) / 2, top + 0.15, -2.2);
  for (let i = 0; i < 9; i++) put(timber, 0.16, 0.16, 0.7, left + 0.4 + i * 0.73, top - 0.1, 0.2);
  put(timber, 1, 2.05, 0.1, -2.1, 1.02, 0.04);
  put(timber, 2.3, 0.1, 0.9, cx, cy - H / 2 - 0.05, 0.1).scale.z = 0.34;
  put(timber, W + 0.3, 0.13, 0.2, cx, cy + H / 2 + 0.06, 0.04);
  // Inside: a warm box with silhouettes of a desk, a lamp and somebody's shelves
  const glowMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec3 vP; void main(){ float d = length((vP - vec3(-.12,.02,-.2)) * vec3(1.,1.15,.8)); vec3 c = mix(vec3(1.,.66,.3) * 1.25, vec3(.34,.12,.04), smoothstep(.0,.7,d)); gl_FragColor = vec4(c, 1.); }`,
  });
  put(glowMat, 4.4, 2.7, 2.6, cx - 0.1, 1.6, -1.6);
  const ink = new THREE.MeshBasicMaterial({ color: '#2a1206', fog: false });
  put(ink, 1.9, 0.06, 0.6, cx, 1.28, -1.5);
  put(ink, 0.42, 0.28, 0.03, cx + 0.12, 1.47, -1.6).rotation.x = -0.25;
  put(ink, 0.03, 0.42, 0.03, cx - 0.52, 1.5, -1.5).rotation.z = -0.2;
  const shadeMesh = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.17, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.5, 0.6), fog: false }));
  shadeMesh.position.set(cx - 0.42, 1.74, -1.5);
  home.add(shadeMesh);
  for (let i = 0; i < 3; i++) put(ink, 0.9, 0.035, 0.2, cx + 1.1, 1.55 + i * 0.34, -2.7);
  for (let i = 0; i < 16; i++) put(ink, 0.05, 0.16 + rnd() * 0.1, 0.15, cx + 0.75 + (i % 8) * 0.09, 1.66 + Math.floor(i / 8) * 0.34, -2.7);

  const shutters = [-1, 1].map((s) => {
    const hinge = new THREE.Group();
    hinge.position.set(cx + (s * W) / 2, cy, 0.08);
    home.add(hinge);
    for (let i = 0; i < 2; i++) put(timber, W / 4 - 0.02, H, 0.05, -s * (W / 8 + (i * W) / 4), 0, 0, hinge);
    put(timber, W / 2 - 0.06, 0.09, 0.08, (-s * W) / 4, H * 0.3, 0.02, hinge);
    put(timber, W / 2 - 0.06, 0.09, 0.08, (-s * W) / 4, -H * 0.3, 0.02, hinge);
    return { hinge, s };
  });

  const lamp = new THREE.PointLight('#ffb070', 9, 16, 1.5);
  lamp.position.set(winPos.x, winPos.y + 0.1, winPos.z + 1.3);
  scene.add(lamp);
  tU.uLamp.value.copy(lamp.position);

  const blob = softBlob();
  const flare = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: blob, color: new THREE.Color(1.5, 0.72, 0.25), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }),
  );
  flare.position.copy(winPos).add(new THREE.Vector3(0, 0, 0.5));
  scene.add(flare);

  /* Clouds the camera falls through */
  const clouds: THREE.Sprite[] = [];
  for (let i = 0; i < (q.low ? 12 : 22); i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: blob, color: '#7f9cd6', transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
    s.position.set((rnd() - 0.5) * 130, mix(44, 84, rnd()), mix(96, -40, rnd()));
    s.scale.set(46 + rnd() * 40, 20 + rnd() * 16, 1);
    s.userData.x = s.position.x;
    clouds.push(s);
    scene.add(s);
  }

  /* ---- Flight path ---- */
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const path = new THREE.CatmullRomCurve3(
    [
      at(26, 96, 116),
      at(12, 68, 94),
      at(-4, 42, 76),
      at(valleyX(58) - 1, 20, 60),
      at(mix(valleyX(36), homeX, 0.55), homeY + 7, 38),
      at(homeX + 0.2, homeY + 3, 22),
      at(winPos.x, winPos.y + 0.15, homeZ + 6),
      at(winPos.x, winPos.y, homeZ + 0.5),
    ],
    false,
    'centripetal',
  );
  const gaze = new THREE.CatmullRomCurve3(
    [
      at(-6, 34, -60),
      at(-4, 33, -110),
      at(-3, 31, -130),
      at(-3, 20, -100),
      at(homeX - 5, homeY + 6, -30),
      at(homeX - 0.6, homeY + 2.9, homeZ - 4),
      at(winPos.x, winPos.y, homeZ - 2),
      at(winPos.x - 0.1, winPos.y - 0.05, homeZ - 4),
    ],
    false,
    'centripetal',
  );
  const r0 = beat('range').start;
  const v0 = beat('valley').start;
  const w0 = beat('window').start;
  const wl = beat('window').len;
  const marks: [number, number][] = [
    [r0, 0],
    [v0, 3 / 7],
    [w0, 5 / 7],
    [w0 + wl * 0.8, 6 / 7],
    [w0 + wl, 1],
  ];
  // Monotone cubic through the marks, so the flight never stops or jerks between beats.
  const slopes = marks.map((_, i) => {
    const s = (a: number) => (marks[a + 1][1] - marks[a][1]) / (marks[a + 1][0] - marks[a][0]);
    if (i === 0) return s(0) * 0.9;
    if (i === marks.length - 1) return s(i - 1) * 1.5;
    return (2 * s(i - 1) * s(i)) / (s(i - 1) + s(i));
  });
  function pathAt(u: number) {
    let i = 0;
    while (i < marks.length - 2 && u > marks[i + 1][0]) i++;
    const [x0, y0] = marks[i];
    const [x1, y1] = marks[i + 1];
    const h = x1 - x0;
    const t = clamp01((u - x0) / h);
    const t2 = t * t;
    const t3 = t2 * t;
    return clamp01(
      (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * slopes[i] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * slopes[i + 1],
    );
  }

  const look = new THREE.Vector3();
  return {
    scene,
    noise: noise.value,
    setPixel(px: number) {
      farMat.uniforms.uPixel.value = px;
    },
    update(camera: THREE.PerspectiveCamera, u: number, t: number, mouse: THREE.Vector2, light: number) {
      time.value = t;
      dawn.value = light;
      moon.color.setRGB(mix(0.28, 1, light), mix(0.45, 0.5, light), mix(1, 0.3, light));
      moon.intensity = mix(1.5, 1.1, light);
      moon.position.copy(moonDir).lerp(sunDir, light).multiplyScalar(50);
      hemi.color.setRGB(mix(0.05, 0.42, light), mix(0.11, 0.3, light), mix(0.35, 0.42, light));
      hemi.intensity = mix(1.5, 2.1, light);
      (scene.fog as THREE.FogExp2).color.setRGB(mix(0.022, 0.33, light), mix(0.046, 0.2, light), mix(0.112, 0.25, light));
      clouds.forEach((c) => c.material.color.setRGB(mix(0.21, 0.72, light), mix(0.33, 0.38, light), mix(0.67, 0.36, light)));
      const range = local('range', u);
      const win = local('window', u);
      const k = pathAt(u);
      path.getPoint(k, camera.position);
      gaze.getPoint(k, look);
      const sway = 1 - smooth(0.6, 1, k);
      camera.position.x += mouse.x * 1.4 * sway;
      camera.position.y += mouse.y * 0.8 * sway;
      if (k < 0.8) camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 1.8);
      camera.up.set(-mouse.x * 0.02 * sway, 1, 0);
      camera.lookAt(look);

      tU.uContour.value = smooth(0.12, 0.95, range) * 1.2;
      sleep.value = smooth(0.1, 0.62, win);
      const open = smooth(0.28, 0.74, win);
      shutters.forEach(({ hinge, s }) => (hinge.rotation.y = s * open * 2.15));
      lamp.intensity = mix(1.6, 6.5, open) * (1 + 0.03 * Math.sin(t * 9) * Math.sin(t * 5.3));
      tU.uLampOn.value = mix(0.35, 1, open);
      const dist = camera.position.distanceTo(flare.position);
      flare.scale.setScalar(mix(2.6, 3.8, open) + dist * 0.075);
      flare.material.opacity = mix(0.55, 0.9, open) * smooth(3.5, 16, dist);
      clouds.forEach((c, i) => (c.position.x = c.userData.x + Math.sin(t * 0.05 + i) * 4));
    },
    /** Takes a picture of the valley for the window in the room. */
    snapshot(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, isDay: boolean) {
      const cam = new THREE.PerspectiveCamera(50, target.width / target.height, 0.5, 600);
      cam.position.set(valleyX(34) + 1, 17, 40);
      cam.lookAt(-9, 30, -100);
      const keep = { dawn: dawn.value, day: day.value, contour: tU.uContour.value, sleep: sleep.value };
      dawn.value = 0;
      day.value = isDay ? 1 : 0;
      tU.uContour.value = 0;
      sleep.value = 0.3;
      clouds.forEach((c) => (c.visible = false));
      flare.visible = false;
      const fog = (scene.fog as THREE.FogExp2).color;
      const light = { moon: moon.color.clone(), mi: moon.intensity, hi: hemi.intensity, hc: hemi.color.clone() };
      if (isDay) {
        fog.setRGB(0.5, 0.6, 0.76);
        moon.color.set('#ffd2a0');
        moon.position.set(-27, 25, 33);
        moon.intensity = 2.4;
        hemi.intensity = 1.5;
        hemi.color.set('#a9c4ee');
      }
      renderer.setRenderTarget(target);
      renderer.render(scene, cam);
      renderer.setRenderTarget(null);
      fog.setRGB(0.022, 0.046, 0.112);
      moon.color.copy(light.moon);
      moon.position.copy(moonDir).multiplyScalar(50);
      moon.intensity = light.mi;
      hemi.intensity = light.hi;
      hemi.color.copy(light.hc);
      clouds.forEach((c) => (c.visible = true));
      flare.visible = true;
      day.value = keep.day;
      dawn.value = keep.dawn;
      tU.uContour.value = keep.contour;
      sleep.value = keep.sleep;
    },
  };
}

export type Land = ReturnType<typeof createLand>;
