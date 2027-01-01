import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { laptopSites } from '@/content/film';
import { clamp01, ease, mix } from '../timeline';

/* A modern aluminium laptop. Sizes are in metres, a little larger than life so it reads from across the room. */
const W = 0.72;
const D = 0.49;
const LID = 0.474;
const SCREEN = { w: 0.676, h: 0.4225, y: 0.246 };
const BAR = 0.072; // share of the screen taken by the browser's address bar
const SECONDS = 13; // time spent on each site

/** Flat rounded slab lying in the xz plane, with softened edges. */
function slab(w: number, d: number, h: number, r: number, bevel: number) {
  const s = new THREE.Shape();
  const x = w / 2 - bevel;
  const y = d / 2 - bevel;
  const q = Math.min(r, x, y);
  s.moveTo(-x + q, -y);
  s.lineTo(x - q, -y);
  s.absarc(x - q, -y + q, q, -Math.PI / 2, 0, false);
  s.lineTo(x, y - q);
  s.absarc(x - q, y - q, q, 0, Math.PI / 2, false);
  s.lineTo(-x + q, y);
  s.absarc(-x + q, y - q, q, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + q);
  s.absarc(-x + q, -y + q, q, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 14 });
  return g.rotateX(-Math.PI / 2).translate(0, bevel, 0);
}

/* ---- Keyboard ---- */
type Key = [label: string, width: number];
const rows: Key[][] = [
  [['esc', 1.35], ...Array.from({ length: 12 }, (_, i): Key => [`F${i + 1}`, 1]), ['', 1.15]],
  [...'`1234567890-='].map((c): Key => [c, 1]).concat([['delete', 1.5]]),
  [['tab', 1.5] as Key].concat([...'QWERTYUIOP[]\\'].map((c): Key => [c, 1])),
  [['caps lock', 1.75] as Key].concat([..."ASDFGHJKL;'"].map((c): Key => [c, 1]), [['return', 1.75]]),
  [['shift', 2.25] as Key].concat([...'ZXCVBNM,./'].map((c): Key => [c, 1]), [['shift', 2.25]]),
  [['fn', 1], ['ctrl', 1], ['alt', 1], ['cmd', 1.25], ['', 5.25], ['cmd', 1.25], ['alt', 1], ['◀', 0.92], ['▲▼', 0.92], ['▶', 0.91]],
];
const KEYS = { w: 0.6, d: 0.212, units: 14.5 };

function keyboard(font: string) {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = Math.round((2048 * KEYS.d) / KEYS.w);
  const g = c.getContext('2d')!;
  g.fillStyle = '#16171a';
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const unit = KEYS.w / KEYS.units;
  const px = 2048 / KEYS.w;
  const depths = [0.62, 1, 1, 1, 1, 1.06];
  const total = depths.reduce((a, b) => a + b);
  const gap = 0.0042;
  const parts: THREE.BufferGeometry[] = [];
  let z = -KEYS.d / 2;
  rows.forEach((row, r) => {
    const rowD = (depths[r] / total) * KEYS.d;
    let x = -KEYS.w / 2;
    for (const [label, u] of row) {
      const w = u * unit;
      const k = new RoundedBoxGeometry(w - gap, 0.0062, rowD - gap, 2, 0.0021);
      k.translate(x + w / 2, 0, z + rowD / 2);
      parts.push(k);
      if (label) {
        const long = label.length > 2 || /F\d|fn/.test(label);
        g.fillStyle = '#eef1f6';
        g.font = `500 ${long ? 25 : 46}px ${font}`;
        g.fillText(label, (x + w / 2 + KEYS.w / 2) * px, (z + rowD / 2 + KEYS.d / 2) * px + 2);
      }
      x += w;
    }
    z += rowD;
  });
  const geo = mergeGeometries(parts);
  // Project the printed legends straight down onto the keys
  const p = geo.attributes.position;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / KEYS.w + 0.5, 0.5 - p.getZ(i) / KEYS.d);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { geo, map };
}

/** The browser's top bar for one site. */
function browserBar(title: string, address: string, font: string) {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = Math.round(1600 * (SCREEN.h / SCREEN.w) * BAR);
  const h = c.height;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9ebef';
  g.fillRect(0, 0, 1600, h);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(34 + i * 30, h / 2, 9, 0, 7);
    g.fill();
  });
  g.strokeStyle = '#7b8290';
  g.lineWidth = 3;
  g.lineCap = g.lineJoin = 'round';
  [
    [160, -1],
    [206, 1],
  ].forEach(([x, s]) => {
    g.beginPath();
    g.moveTo(x - s * 5, h / 2 - 9);
    g.lineTo(x + s * 5, h / 2);
    g.lineTo(x - s * 5, h / 2 + 9);
    g.stroke();
  });
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(430, h / 2 - 22, 740, 44, 14);
  g.fill();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `500 26px ${font}`;
  g.fillStyle = '#2b3038';
  g.fillText(address, 812, h / 2 + 1);
  // padlock
  const x = 812 - g.measureText(address).width / 2 - 24;
  g.fillStyle = '#5d6573';
  g.fillRect(x - 7, h / 2 - 2, 14, 11);
  g.strokeStyle = '#5d6573';
  g.beginPath();
  g.arc(x, h / 2 - 2, 5, Math.PI, 0);
  g.stroke();
  g.textAlign = 'right';
  g.font = `600 24px ${font}`;
  g.fillText(title, 1570, h / 2 + 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** @param screens the captured pages, in the order of laptopSites */
export function createLaptop(font: string, metal: THREE.MeshStandardMaterial, screens: (THREE.Texture | null)[]) {
  const group = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const dark = new THREE.MeshStandardMaterial({ color: '#0a0b0d', roughness: 0.6, envMapIntensity: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: '#030304', roughness: 0.16, envMapIntensity: 0.3 });

  /* Base */
  // No cast shadows on the deck: at this distance the shadow map's pixels would show as dots
  add(slab(W, D, 0.02, 0.036, 0.0035), metal, 0, 0.004, 0).receiveShadow = false;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.CylinderGeometry(0.012, 0.012, 0.005, 20), dark, sx * (W / 2 - 0.05), 0.0025, sz * (D / 2 - 0.05));
  const top = 0.024;
  add(slab(KEYS.w + 0.014, KEYS.d + 0.014, 0.0012, 0.01, 0), dark, 0, top - 0.0008, -0.078, group, false);
  const kb = keyboard(font);
  const keyMat = new THREE.MeshStandardMaterial({ map: kb.map, color: '#c4c8d2', roughness: 0.7, envMapIntensity: 0.35, emissiveMap: kb.map, emissive: '#ffffff', emissiveIntensity: 0.25 });
  add(kb.geo, keyMat, 0, top + 0.0028, -0.078);
  const pad = metal.clone();
  pad.roughness = 0.7;
  add(slab(0.272, 0.166, 0.0012, 0.012, 0), dark, 0, top - 0.0006, 0.134, group, false);
  add(slab(0.269, 0.163, 0.0016, 0.011, 0.0004), pad, 0, top - 0.0006, 0.134, group, false).receiveShadow = false;
  // The notch for opening the lid, and ports on the side
  add(new RoundedBoxGeometry(0.1, 0.004, 0.006, 2, 0.0019), dark, 0, top - 0.001, D / 2 - 0.002, group, false);
  [-0.15, -0.11, -0.06].forEach((z, i) => add(new RoundedBoxGeometry(0.003, 0.005, i === 2 ? 0.03 : 0.019, 2, 0.0014), dark, W / 2 - 0.0008, 0.0145, z, group, false));

  /* Lid */
  const lid = new THREE.Group();
  lid.position.set(0, top + 0.001, -D / 2 + 0.014);
  lid.rotation.x = -0.27;
  group.add(lid);
  add(new THREE.CylinderGeometry(0.0095, 0.0095, W * 0.74, 20).rotateZ(Math.PI / 2), dark, 0, top - 0.002, -D / 2 + 0.014);
  add(slab(W, LID, 0.0105, 0.036, 0.003).rotateX(Math.PI / 2), metal, 0, LID / 2 + 0.006, -0.0105, lid);
  add(slab(W - 0.011, LID - 0.011, 0.0016, 0.031, 0.0004).rotateX(Math.PI / 2), glass, 0, LID / 2 + 0.006, 0, lid, false);
  add(new THREE.CircleGeometry(0.0026, 16), new THREE.MeshStandardMaterial({ color: '#1d2634', roughness: 0.1 }), 0, LID - 0.0025, 0.0018, lid, false);

  /* Screen: each site loads, then scrolls by itself. Everything happens in the shader, so nothing is redrawn. */
  const empty = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  empty.needsUpdate = true;
  const sites = laptopSites.map((s, i) => {
    const page = screens[i];
    if (page) page.anisotropy = 16;
    return { bar: browserBar(s.title, s.address, font), page, back: new THREE.Color(s.background) };
  });
  const u = {
    uBar: { value: sites[0].bar as THREE.Texture },
    uPage: { value: empty as THREE.Texture },
    uBack: { value: sites[0].back },
    uLoad: { value: 0 },
    uShow: { value: 0 },
    uScroll: { value: 0 },
    uView: { value: 0.25 },
    uLevel: { value: 0.8 },
    uGlare: { value: 0.01 },
  };
  const vertexShader = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
  const site = /* glsl */ `
      uniform sampler2D uBar, uPage; uniform vec3 uBack; uniform float uLoad, uShow, uScroll, uView, uLevel, uGlare; varying vec2 vUv;
      vec3 browser(float sharp) {
        float y = 1. - vUv.y;
        if (y < ${BAR.toFixed(3)}) {
          vec3 c = texture2D(uBar, vec2(vUv.x, 1. - y / ${BAR.toFixed(3)}), sharp).rgb;
          float line = step(.94, y / ${BAR.toFixed(3)}) * step(vUv.x, uLoad) * (1. - uShow);
          return mix(c, vec3(.05, .25, .95), line);
        }
        float v = (y - ${BAR.toFixed(3)}) / ${(1 - BAR).toFixed(3)};
        float rise = (1. - uShow) * .035;
        vec2 q = vec2(vUv.x, 1. - (uScroll + (v - rise) * uView));
        return mix(uBack, texture2D(uPage, q, sharp).rgb, uShow * step(rise, v));
      }
      float sheen() { return smoothstep(.0, .5, vUv.x * .8 + vUv.y - .95) * uGlare; }`;
  const screenMat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader,
    fragmentShader: /* glsl */ `
      ${site}
      // Undo the film's tone curve (ACES, exposure 1.12) so the site keeps the colours it has in a browser
      vec3 straight(vec3 c) {
        c = mat3(0.643038, 0.059269, 0.005962, 0.311187, 0.931436, 0.063929, 0.045775, 0.009295, 0.930118) * c;
        vec3 a = .983729 * c - 1., b = .4329510 * c - .0245786, k = .238081 * c + .000090537;
        c = (-b - sqrt(max(b * b - 4. * a * k, 0.))) / (2. * a);
        c = mat3(1.764741, -0.147028, -0.036337, -0.675778, 1.160252, -0.162436, -0.088963, -0.013224, 1.198773) * c;
        return max(c, 0.) * .6 / 1.12;
      }
      void main() { gl_FragColor = vec4(straight(min(browser(-.5), 1.) * uLevel) + sheen(), 1.); }`,
  });
  const screenMesh = add(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), screenMat, 0, SCREEN.y, 0.0021, lid, false);

  // The same screen again, drawn last and straight onto the canvas at the display's own resolution.
  // The room can then stay at a lighter resolution while the site's small text is as sharp as on a real page.
  const sharp = { uAlpha: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) }, uVignette: { value: 0.5 } };
  const overlay = new THREE.Scene();
  const overlayMesh = new THREE.Mesh(
    screenMesh.geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...u, ...sharp },
      vertexShader,
      fragmentShader: /* glsl */ `
        ${site}
        uniform float uAlpha, uVignette; uniform vec2 uSize;
        void main() {
          vec2 e = min(vUv, 1. - vUv) / fwidth(vUv);
          vec3 c = browser(-.35) * uLevel + sheen();
          float asp = uSize.x / uSize.y;
          float r = length((gl_FragCoord.xy / uSize - .5) * vec2(min(asp, 1.6), 1.));
          c = mix(1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, c * 12.92, step(c, vec3(.0031308)));
          gl_FragColor = vec4(c * (1. - uVignette * smoothstep(.35, 1.05, r)), uAlpha * clamp(min(e.x, e.y), 0., 1.));
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  overlayMesh.matrixAutoUpdate = false;
  overlayMesh.frustumCulled = false;
  overlay.add(overlayMesh);

  /* Light from the screen on the keys and the desk */
  const spill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 0.8),
    new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color('#9fb4ff') }, uA: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 uC; uniform float uA; varying vec2 vUv; void main(){ vec2 p = (vUv - vec2(.5, .8)) * vec2(1.7, 1.25); gl_FragColor = vec4(uC, uA * pow(max(0., 1. - length(p)), 2.)); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, top + 0.009, 0.12);
  group.add(spill);

  let started = -1;
  let seen = false;
  return {
    group,
    /** Every page and address bar, including those not on the screen yet. */
    textures: sites.flatMap((s) => (s.page ? [s.bar, s.page] : [s.bar])),
    /** Draws the sharp copy of the screen over the finished frame. `alpha` fades it in as the camera arrives. */
    drawSharp(renderer: THREE.WebGLRenderer, camera: THREE.Camera, alpha: number, vignette: number) {
      if (alpha <= 0.001) return;
      sharp.uAlpha.value = alpha;
      sharp.uVignette.value = vignette;
      renderer.getDrawingBufferSize(sharp.uSize.value);
      overlayMesh.matrix.copy(screenMesh.matrixWorld);
      overlayMesh.matrixWorldNeedsUpdate = true;
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(null);
      renderer.render(overlay, camera);
      renderer.autoClear = clear;
    },
    /** @param near whether the camera is at the desk; arriving there starts the first site afresh */
    update(t: number, near: boolean, day: number) {
      if (started < 0 || (near && !seen)) started = t;
      seen = near;
      const at = Math.max(0, t - started);
      const s = sites[Math.floor(at / SECONDS) % sites.length];
      const k = at % SECONDS;
      u.uBar.value = s.bar;
      u.uBack.value = s.back;
      u.uPage.value = s.page ?? empty;
      u.uLoad.value = s.page ? 1 - Math.pow(1 - clamp01(k / 0.5), 2) : 0.35;
      u.uShow.value = s.page ? ease((k - 0.35) / 0.5) * (1 - ease((k - SECONDS + 0.45) / 0.45)) : 0;
      if (s.page) {
        const img = s.page.image as HTMLImageElement;
        const view = Math.min(1, (img.width * ((SCREEN.h * (1 - BAR)) / SCREEN.w)) / img.height);
        // Read, scroll, read: the way somebody actually looks at a page
        const travel = (ease((k - 4) / 1.5) + ease((k - 7) / 1.5) + ease((k - 9.8) / 1.5)) / 3;
        u.uView.value = view;
        u.uScroll.value = travel * (1 - view);
      }
      u.uLevel.value = mix(0.76, 0.8, day);
      u.uGlare.value = mix(0.008, 0.045, day);
      (spill.material as THREE.ShaderMaterial).uniforms.uA.value = mix(0.1, 0, day) * (0.35 + 0.65 * u.uShow.value);
      keyMat.emissiveIntensity = mix(0.3, 0.02, day);
    },
  };
}
