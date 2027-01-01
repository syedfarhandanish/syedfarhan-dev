import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BeatId, DeskProject, StationId } from '@/content/film';
import { clamp01, ease, local, mix, smooth } from '../timeline';
import type { RoomAssets } from './assets';
import { worldMapped } from './land';
import { createFlag } from './flag';
import { createLaptop } from './laptop';
import * as paint from './paint';
import type { Quality } from './quality';

export interface RoomFonts {
  display: string;
  mono: string;
  serif: string;
}

export type Target = { kind: 'station'; id: StationId } | { kind: 'project'; id: DeskProject } | { kind: 'cord' };

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where the camera stands for each beat. `shift` moves the subject aside to leave room for the caption. */
interface Pose {
  beat: BeatId;
  pos: THREE.Vector3;
  look: THREE.Vector3;
  shift: number;
  /** Where the camera drifts to in the second half of the beat. */
  then?: { pos: THREE.Vector3; look: THREE.Vector3 };
}
const poses: Pose[] = [
  { beat: 'room', pos: v3(0.2, 1.74, 3.75), look: v3(0.14, 1.3, -2), shift: 0 },
  { beat: 'about', pos: v3(-1.45, 1.82, -0.75), look: v3(-1.62, 1.86, -3), shift: 1 },
  // First the laptop up close, then back to take in everything on the desk
  { beat: 'work', pos: v3(0.06, 1.3, -1.2), look: v3(0.01, 0.985, -2.44), shift: 1, then: { pos: v3(0.62, 1.52, 0.05), look: v3(0.62, 0.99, -2.3) } },
  { beat: 'lab', pos: v3(1.75, 1.5, -0.15), look: v3(3.3, 1.06, -1.2), shift: 0.85 },
  { beat: 'skills', pos: v3(-2.5, 1.62, -0.35), look: v3(-3.15, 1.52, -2.8), shift: 1 },
  { beat: 'journey', pos: v3(1.95, 1.72, -0.75), look: v3(2.12, 1.68, -3), shift: 1 },
  { beat: 'contact', pos: v3(-0.78, 1.62, -1.35), look: v3(-0.94, 0.8, -2.24), shift: 0.95 },
];

/**
 * The room is built from hundreds of small meshes. Nearly all of them never move, so bake them into
 * one mesh per material; objects you can click keep an invisible box for picking.
 */
function bake(scene: THREE.Scene, clickable: THREE.Object3D[], live: THREE.Object3D[]) {
  scene.updateMatrixWorld(true);
  const hits = clickable.map((o) => {
    if (live.includes(o)) return o;
    const b = new THREE.Box3().setFromObject(o);
    const size = b.getSize(new THREE.Vector3());
    const hit = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z));
    b.getCenter(hit.position);
    hit.visible = false;
    hit.userData.target = o.userData.target;
    scene.add(hit);
    return hit;
  });
  const moves = (o: THREE.Object3D) => {
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (live.includes(n)) return true;
    return false;
  };
  const buckets = new Map<string, { material: THREE.Material; cast: boolean; receive: boolean; parts: THREE.BufferGeometry[] }>();
  const done: THREE.Mesh[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || !m.visible) return;
    if (m.userData.scan || !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial || m.material.transparent || moves(m)) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(m.matrixWorld);
    const key = `${m.material.uuid}${m.castShadow}${m.receiveShadow}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { material: m.material, cast: m.castShadow, receive: m.receiveShadow, parts: [] }));
    b.parts.push(g);
    done.push(m);
  });
  buckets.forEach((b) => {
    const mesh = new THREE.Mesh(mergeVertices(mergeGeometries(b.parts), 1e-4), b.material);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    scene.add(mesh);
    b.parts.forEach((p) => p.dispose());
  });
  done.forEach((m) => {
    m.removeFromParent();
    m.geometry.dispose();
  });
  return hits;
}

/**
 * Soft shading in corners and under furniture, baked once per vertex (see engine.bakeShading) and stored in
 * public/film/room-ao.bin. If the room has changed since the bake, the sizes differ and it is ignored.
 */
function shadeVertices(scene: THREE.Scene, live: THREE.Object3D[], data: Uint8Array | null) {
  const isLive = (o: THREE.Object3D) => {
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (live.includes(n)) return true;
    return false;
  };
  const still: THREE.Mesh[] = [];
  const rest: THREE.Mesh[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    (isLive(m) || (m as THREE.InstancedMesh).isInstancedMesh ? rest : still).push(m);
  });
  const total = still.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
  const apply = (ao: Uint8Array) => {
    let k = 0;
    for (const m of still) {
      const n = m.geometry.attributes.position.count;
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const v = ao[k++] / 255;
        // Light that reaches a corner has bounced off wood, so shadows lean warm
        c[i * 3] = Math.pow(v, 1.15);
        c[i * 3 + 1] = Math.pow(v, 1.32);
        c[i * 3 + 2] = Math.pow(v, 1.42);
      }
      m.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3));
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.vertexColors = true;
      mat.needsUpdate = true;
    }
    for (const m of rest) {
      if (!(m.material as THREE.MeshStandardMaterial).vertexColors) continue;
      m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 3).fill(1), 3));
    }
  };
  if (data && data.length === total) apply(data);
  else if (data) console.warn(`[film] room-ao.bin is out of date (${data.length} values, ${total} needed)`);
  return { still, total, apply };
}

const bookNames = ['TypeScript', 'React', 'Next.js', 'Supabase', 'PostgreSQL', 'Prisma', 'Python', 'Flask', 'JavaScript', 'SQL', 'Tailwind CSS', 'Zustand', 'Git', 'Vercel', 'Figma', 'NextAuth', 'Sanity', 'PWA', 'Recharts', 'jsPDF', 'Gemini API', 'HTML & CSS', 'DNS', 'Framer Motion'];

export function createRoom(renderer: THREE.WebGLRenderer, q: Quality, fonts: RoomFonts, views: { night: THREE.Texture; day: THREE.Texture }, assets: RoomAssets) {
  const { portrait } = assets;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#050710');
  // Reflections and soft fill come from a photograph of a real room's light
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env3d = pmrem.fromEquirectangular(assets.light);
  pmrem.dispose();
  scene.environment = env3d.texture;
  const day = { value: 0 };
  const clickable: THREE.Object3D[] = [];

  /* ---- Materials ---- */
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
  const paper = new THREE.Color('#efe3c8');
  const wood = (color: string, roughness: number, scale: number) =>
    worldMapped(std({ map: assets.floor, normalMap: assets.floorN, color, roughness, normalScale: new THREE.Vector2(0.7, 0.7) }), scale);
  const M = {
    wall: worldMapped(std({ map: assets.plaster, normalMap: assets.plasterN, color: '#8fb0bd', roughness: 0.94, normalScale: new THREE.Vector2(1.5, 1.5) }), 0.36),
    floor: worldMapped(std({ map: assets.floor, normalMap: assets.floorN, color: '#e0b88e', roughness: 0.55 }), 0.3),
    desk: wood('#d6a679', 0.5, 0.9),
    dark: wood('#8f6647', 0.62, 0.75),
    cream: std({ color: paper, roughness: 0.75 }),
    metal: std({ color: '#b9c0cc', roughness: 0.28, metalness: 0.9 }),
    brass: std({ color: '#d8a445', roughness: 0.25, metalness: 0.95 }),
    black: std({ color: '#15171d', roughness: 0.4 }),
    orange: std({ color: '#d65a1f', roughness: 0.38 }),
    teal: std({ color: '#12736b', roughness: 0.42 }),
    indigo: std({ color: '#3d37a8', roughness: 0.42 }),
    leaf: std({ color: '#3d7a46', roughness: 0.6, side: THREE.DoubleSide }),
    clay: std({ color: '#b4603a', roughness: 0.85 }),
    wool: std({ color: '#a08a68', roughness: 1, map: assets.plaster }),
  };

  /* ---- Helpers ---- */
  type Mat = THREE.Material | THREE.Material[];
  const add = (geo: THREE.BufferGeometry, mat: Mat, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, r = 0.012) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
  const cyl = (a: number, b: number, h: number, s = 28) => new THREE.CylinderGeometry(a, b, h, s);
  const group = (x: number, y: number, z: number, ry = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    scene.add(g);
    return g;
  };
  const opens = (o: THREE.Object3D, target: Target) => {
    o.userData.target = target;
    clickable.push(o);
    return o;
  };

  /** Places one of the scanned models. Its geometry is moved into world space so it can carry baked shading. */
  const scans: THREE.Mesh[] = [];
  const scan = (name: string, pos: [number, number, number], ry = 0, scale: number | [number, number, number] = 1, o: { target?: Target; edge?: number; rx?: number } = {}) => {
    const g = new THREE.Group();
    const src = assets.room.getObjectByName(name);
    if (!src) return g;
    g.add(src.clone());
    g.position.set(...pos);
    g.rotation.set(o.rx ?? 0, ry, 0, 'YXZ');
    if (typeof scale === 'number') g.scale.setScalar(scale);
    else g.scale.set(...scale);
    scene.add(g);
    g.updateMatrixWorld(true);
    g.traverse((n) => {
      const m = n as THREE.Mesh;
      if (!m.isMesh) return;
      let geo = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) {
        const a = m.geometry.getAttribute(k) as THREE.BufferAttribute;
        const f = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
        geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
      }
      geo.setIndex(m.geometry.index);
      geo.applyMatrix4(m.matrixWorld);
      geo.normalizeNormals();
      if (o.edge) geo = mergeVertices(new TessellateModifier(o.edge, 5).modify(geo.toNonIndexed()), 1e-4);
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.envMapIntensity = 1;
      const w = new THREE.Mesh(geo, mat);
      w.castShadow = !mat.transparent;
      w.receiveShadow = true;
      w.userData.scan = true;
      scans.push(w);
      scene.add(w);
    });
    if (o.target) {
      const b = new THREE.Box3().setFromObject(g);
      const size = b.getSize(new THREE.Vector3());
      const hit = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z));
      b.getCenter(hit.position);
      hit.visible = false;
      hit.userData.target = o.target;
      scene.add(hit);
      extraHits.push(hit);
    }
    scene.remove(g);
    return g;
  };
  const extraHits: THREE.Object3D[] = [];
  const part = (material: string) => scans.find((m) => (m.material as THREE.Material).name === material);
  const centreOf = (m: THREE.Mesh | undefined, fallback: THREE.Vector3) => (m ? new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()) : fallback);

  /* ---- Shell ---- */
  const win = { x: 0.25, y: 1.9, w: 1.95, h: 1.4 };
  const X = 4;
  const TOP = 3.3;
  const back = -3;
  const wl = win.x - win.w / 2;
  const wr = win.x + win.w / 2;
  // Fine enough to hold soft shading in the corners
  const cut = (v: number) => Math.max(1, Math.round(v / 0.09));
  const plain = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d, cut(w), cut(h), cut(d));
  add(plain(wl + X, TOP, 0.24), M.wall, (wl - X) / 2, TOP / 2, back - 0.12);
  add(plain(X - wr, TOP, 0.24), M.wall, (wr + X) / 2, TOP / 2, back - 0.12);
  add(plain(win.w, win.y - win.h / 2, 0.24), M.wall, win.x, (win.y - win.h / 2) / 2, back - 0.12);
  add(plain(win.w, TOP - win.y - win.h / 2, 0.24), M.wall, win.x, (TOP + win.y + win.h / 2) / 2, back - 0.12);
  add(plain(0.2, TOP, 7.4), M.wall, -X - 0.1, TOP / 2, 0.6);
  add(plain(0.2, TOP, 7.4), M.wall, X + 0.1, TOP / 2, 0.6);
  const floor = add(new THREE.PlaneGeometry(2 * X, 7.4, 120, 110), M.floor, 0, 0, 0.6, scene, false);
  floor.rotation.x = -Math.PI / 2;
  const ceiling = add(plain(2 * X, 0.1, 7.4), M.dark, 0, TOP + 0.05, 0.6);
  ceiling.castShadow = true;
  for (let i = 0; i < 6; i++) add(box(0.18, 0.2, 7), M.dark, -3.2 + i * 1.28, TOP - 0.1, 0.6);
  add(box(2 * X, 0.13, 0.05), M.dark, 0, 0.065, back + 0.03);

  // Window: frame, sill, and the valley outside with a sun or a moon behind the ridge
  const view = new THREE.ShaderMaterial({
    uniforms: { uNight: { value: views.night }, uBright: { value: views.day }, uDay: day, uRise: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNight, uBright; uniform float uDay; varying vec2 vUv;
      void main() {
        vec4 n = texture2D(uNight, vUv), b = texture2D(uBright, vUv);
        float sky = 1. - clamp(n.a, 0., 1.);
        float turn = 4. * uDay * (1. - uDay);                       // the minutes in between
        vec3 c = mix(n.rgb * 1.5, b.rgb * mix(vec3(1.), vec3(1.25, .74, .52), turn * .8) * mix(.55, 1., uDay), smoothstep(.25, .8, uDay));
        c += vec3(1., .36, .14) * turn * (.22 + .9 * sky * exp(-pow(max(vUv.y - .42, 0.) * 4., 2.)));
        vec2 s = vec2(.57, mix(.34, .67, smoothstep(.35, 1., uDay)));
        float ds = length((vUv - s) * vec2(1.6, 1.));
        c += (vec3(9., 6.4, 3.4) * smoothstep(.034, .028, ds) * sky + vec3(1., .58, .26) * exp(-ds * 7.) * (.35 + sky)) * smoothstep(.35, .5, uDay);
        vec2 m = vec2(.41, mix(.34, .665, smoothstep(.35, 1., 1. - uDay)));
        float dm = length((vUv - m) * vec2(1.6, 1.));
        c += (vec3(2.1, 2.2, 2.4) * smoothstep(.024, .021, dm) * sky + vec3(.3, .42, .8) * exp(-dm * 9.) * (.2 + sky)) * smoothstep(.35, .5, 1. - uDay);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 4.1), view);
  outside.position.set(win.x, win.y + 0.15, back - 2.6);
  scene.add(outside);
  const frame = group(win.x, win.y, back);
  for (const s of [-1, 1]) {
    add(box(0.09, win.h + 0.18, 0.3), M.dark, s * (win.w / 2 + 0.01), 0, -0.1, frame);
    add(box(win.w + 0.2, 0.09, 0.3), M.dark, 0, s * (win.h / 2 + 0.01), -0.1, frame);
  }
  add(box(0.045, win.h, 0.05), M.dark, 0, 0, -0.12, frame);
  add(box(win.w, 0.04, 0.05), M.dark, 0, 0.24, -0.12, frame);
  add(box(win.w + 0.34, 0.05, 0.34), M.desk, 0, -win.h / 2 - 0.05, 0.02, frame);

  /* ---- Desk ---- */
  const desk = { x: 0.15, z: -2.36, w: 3.4, d: 0.92, y: 0.76 };
  scan('WoodenTable_01', [desk.x, 0, desk.z], 0, [desk.w / 1.8, desk.y / 0.55, 1.34], { edge: 0.07 });
  // The camera comes very close to this table, closer than its photograph allows: add fine grain along the boards
  const deskMat = part('WoodenTable_01')?.material as THREE.MeshStandardMaterial | undefined;
  if (deskMat) {
    deskMat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrain;').replace('#include <project_vertex>', '#include <project_vertex>\nvGrain = (modelMatrix * vec4(transformed, 1.)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vGrain;
          float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          float gn(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float bend = gn(vGrain.xz * vec2(1.6, 9.)) * 2.2;
          vec2 g1 = vec2(vGrain.x * 4., (vGrain.z + vGrain.y) * 105. + bend), g2 = vec2(vGrain.x * 15., (vGrain.z + vGrain.y) * 330. + bend * 2.);
          float near = 1. - smoothstep(1.2, 3.4, length(vViewPosition));
          float grain = gn(g1) * .6 + gn(g2) * .4;
          float pores = smoothstep(.74, .9, gn(vec2(vGrain.x * 34., (vGrain.z + vGrain.y) * 520.)));
          diffuseColor.rgb *= mix(1., (.74 + .52 * grain) * (1. - .35 * pores), near);`,
        );
    };
    deskMat.customProgramCacheKey = () => 'desk-grain';
  }

  /* Laptop */
  const laptop = createLaptop(fonts.display, std({ color: '#7b818c', roughness: 0.82, metalness: 0.42, envMapIntensity: 1.5 }), assets.screens);
  laptop.group.position.set(0, desk.y, -2.33);
  laptop.group.rotation.y = 0.05;
  scene.add(laptop.group);
  opens(laptop.group, { kind: 'station', id: 'work' });

  /* Collabs flag on a brass stand */
  const flag = opens(group(0.6, desk.y, -2.64, 0.1), { kind: 'project', id: 'collabs' }) as THREE.Group;
  add(cyl(0.05, 0.056, 0.016, 40), M.dark, 0, 0.008, 0, flag);
  add(cyl(0.017, 0.022, 0.014, 28), M.brass, 0, 0.022, 0, flag);
  add(cyl(0.0042, 0.0042, 0.56, 14), M.brass, 0, 0.3, 0, flag);
  add(new THREE.SphereGeometry(0.0105, 20, 16), M.brass, 0, 0.586, 0, flag);
  const cloth = createFlag(assets.flag);
  cloth.mesh.position.set(0.004, 0.46, 0);
  flag.add(cloth.mesh);

  /* Hindukush Express: a little mountain coaster */
  const bus = opens(group(1.0, desk.y, -2.1, 0.32), { kind: 'project', id: 'hindukush-express' }) as THREE.Group;
  add(box(0.34, 0.1, 0.13, 0.02), M.orange, 0, 0.085, 0, bus);
  add(box(0.325, 0.075, 0.122, 0.018), M.cream, 0, 0.155, 0, bus);
  add(box(0.29, 0.042, 0.128, 0.004), M.black, -0.004, 0.155, 0, bus);
  add(box(0.328, 0.042, 0.1, 0.004), M.black, 0, 0.155, 0, bus);
  for (let i = 0; i < 5; i++) add(box(0.008, 0.05, 0.131, 0.002), M.cream, -0.12 + i * 0.058, 0.155, 0, bus);
  add(box(0.345, 0.014, 0.134, 0.004), M.cream, 0, 0.085, 0, bus);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = add(cyl(0.029, 0.029, 0.022), M.black, sx * 0.1, 0.03, sz * 0.058, bus);
    w.rotation.x = Math.PI / 2;
    const hub = add(cyl(0.013, 0.013, 0.024), M.metal, sx * 0.1, 0.03, sz * 0.058, bus);
    hub.rotation.x = Math.PI / 2;
  }
  [
    [-0.08, 0.07, 0.034, M.indigo],
    [0.0, 0.06, 0.045, M.clay],
    [0.075, 0.065, 0.03, M.teal],
  ].forEach(([x, w, h, m]) => add(box(w as number, h as number, 0.075, 0.008), m as THREE.Material, x as number, 0.194 + (h as number) / 2, 0, bus));
  for (const sz of [-1, 1]) add(box(0.27, 0.006, 0.006, 0.002), M.brass, 0, 0.206, sz * 0.05, bus);
  const headlamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.3, 1.3) });
  for (const sz of [-1, 1]) add(new THREE.SphereGeometry(0.009, 10, 8), headlamp, 0.169, 0.075, sz * 0.045, bus, false);

  /* QRLab cube */
  const qr = opens(group(0.62, desk.y, -2.08, 0.5), { kind: 'project', id: 'qrlab' }) as THREE.Group;
  add(box(0.115, 0.115, 0.115, 0.01), std({ map: paint.codePattern(), roughness: 0.5 }), 0, 0.058, 0, qr);

  /* e-Vote ballot box */
  const ballot = opens(group(0.9, desk.y, -2.46, -0.1), { kind: 'project', id: 'collabs-e-vote' }) as THREE.Group;
  add(box(0.21, 0.21, 0.17, 0.012), M.indigo, 0, 0.105, 0, ballot);
  add(box(0.225, 0.024, 0.185, 0.008), M.cream, 0, 0.215, 0, ballot);
  add(box(0.12, 0.003, 0.014, 0.001), M.black, 0, 0.2285, 0, ballot, false);
  const vote = add(box(0.1, 0.1, 0.003, 0.001), M.cream, 0, 0.262, 0, ballot);
  const tick = new THREE.Group();
  ballot.add(tick);
  tick.position.set(0, 0.11, 0.087);
  const t1 = add(box(0.035, 0.013, 0.004, 0.002), M.cream, -0.026, -0.008, 0, tick, false);
  t1.rotation.z = -0.8;
  const t2 = add(box(0.082, 0.013, 0.004, 0.002), M.cream, 0.014, 0.008, 0, tick, false);
  t2.rotation.z = 0.86;

  /* Easiness till */
  const till = opens(group(1.42, desk.y, -2.38, -0.34), { kind: 'project', id: 'easiness' }) as THREE.Group;
  add(box(0.27, 0.07, 0.22, 0.014), M.teal, 0, 0.035, 0, till);
  const slab = add(box(0.25, 0.03, 0.14, 0.01), M.teal, 0, 0.086, 0.035, till);
  slab.rotation.x = 0.28;
  for (let i = 0; i < 12; i++) {
    const k = add(box(0.026, 0.012, 0.02, 0.004), i % 4 === 3 ? M.orange : M.cream, -0.075 + (i % 4) * 0.035, 0.113 - Math.floor(i / 4) * 0.0078, 0.008 + Math.floor(i / 4) * 0.028, till, false);
    k.rotation.x = 0.28;
  }
  add(box(0.02, 0.1, 0.02, 0.006), M.metal, 0.02, 0.12, -0.07, till);
  const face = add(box(0.17, 0.075, 0.018, 0.008), M.black, 0.02, 0.19, -0.065, till);
  face.rotation.x = -0.18;
  const led = add(new THREE.PlaneGeometry(0.15, 0.055), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.35, 0.95) }), 0.02, 0.19, -0.0545, till, false);
  led.rotation.x = -0.18;
  const receipt = add(box(0.055, 0.12, 0.002, 0.001), M.cream, 0.092, 0.145, 0.0, till);
  receipt.rotation.x = -0.3;

  /* Letter, envelope and pen */
  const letter = opens(group(-0.94, desk.y, -2.2, 0.12), { kind: 'station', id: 'contact' }) as THREE.Group;
  const page = paint.letterCanvas(fonts.serif);
  const sheet = add(new THREE.PlaneGeometry(0.33, 0.44), std({ map: page.texture, color: '#9c9488', roughness: 1, envMapIntensity: 0 }), 0, 0.006, 0, letter, false);
  sheet.rotation.x = -Math.PI / 2;
  const under = add(box(0.34, 0.004, 0.45, 0.001), M.cream, 0.012, 0.002, 0.006, letter);
  under.rotation.y = -0.06;
  const env = new THREE.Group();
  env.position.set(-0.33, 0.004, 0.05);
  env.rotation.y = 0.42;
  letter.add(env);
  add(box(0.25, 0.006, 0.16, 0.002), M.wool, 0, 0, 0, env);
  const stripes = [M.orange, M.cream, M.indigo];
  for (let i = 0; i < 12; i++) add(box(0.016, 0.0015, 0.014, 0.0005), stripes[i % 3], -0.112 + i * 0.0205, 0.0036, 0.071, env, false);
  add(box(0.034, 0.0015, 0.04, 0.0005), M.teal, 0.095, 0.0036, -0.048, env, false);
  const pen = new THREE.Group();
  pen.position.set(0.1, 0.02, 0.12);
  pen.rotation.set(0, -0.7, 0);
  letter.add(pen);
  add(cyl(0.008, 0.008, 0.15), M.black, 0, 0, 0, pen).rotation.z = Math.PI / 2;
  add(cyl(0.0084, 0.0084, 0.02), M.brass, -0.012, 0, 0, pen).rotation.z = Math.PI / 2;
  add(new THREE.ConeGeometry(0.0072, 0.032, 14), M.brass, -0.09, 0, 0, pen).rotation.z = Math.PI / 2;

  /* Desk lamp: turned so its head looks down at the letter */
  const lampModel = assets.room.getObjectByName('desk_lamp_arm_01');
  const lampHead = new THREE.Vector3(0, 0.6, 0.25);
  lampModel?.updateMatrixWorld(true);
  lampModel?.traverse((n) => {
    const m = n as THREE.Mesh;
    if (m.isMesh && (m.material as THREE.Material).name === 'desk_lamp_arm_01_light') new THREE.Box3().setFromObject(m).getCenter(lampHead);
  });
  const lampFoot = { x: -1.36, z: -2.66 };
  scan('desk_lamp_arm_01', [lampFoot.x, desk.y + 0.02, lampFoot.z], Math.atan2(-0.94 - lampFoot.x, -2.24 - lampFoot.z) - Math.atan2(lampHead.x, lampHead.z), 0.84);
  const lampAt = centreOf(part('desk_lamp_arm_01_light'), v3(-1.1, 1.3, -2.45)).add(v3(0, -0.02, 0));
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.3, 1.6) });
  const lampGlass = part('desk_lamp_arm_01_light');
  if (lampGlass) lampGlass.material = bulbMat;

  /* ---- Portrait ---- */
  const picture = opens(group(-1.62, 1.92, back + 0.035), { kind: 'station', id: 'about' }) as THREE.Group;
  add(box(0.655, 0.925, 0.012, 0.002), M.cream, 0, 0, 0, picture, false);
  scan('hanging_picture_frame_01', [-1.62, 1.92, back + 0.01], 0, [1.14, 1.14, 1.6]);
  // Crop the square photo to 4:5
  portrait.repeat.set(0.8, 1);
  portrait.offset.set(0.1, 0);
  add(new THREE.PlaneGeometry(0.56, 0.7), std({ map: portrait, roughness: 0.55 }), 0, 0.012, 0.0075, picture, false);

  /* Pakol on a hook */
  const pakol = group(-0.99, 2.06, back + 0.09);
  add(cyl(0.012, 0.012, 0.09), M.brass, 0, 0.03, 0, pakol).rotation.x = Math.PI / 2;
  const hat = new THREE.Group();
  hat.position.set(0, -0.04, 0.05);
  hat.rotation.x = 0.62;
  pakol.add(hat);
  add(new THREE.SphereGeometry(0.128, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), M.wool, 0, 0.012, 0, hat).scale.y = 0.34;
  for (let i = 0; i < 3; i++) add(new THREE.TorusGeometry(0.128 - i * 0.004, 0.019, 14, 48), M.wool, 0, -0.006 - i * 0.024, 0, hat).rotation.x = Math.PI / 2;

  /* ---- Bookshelf ---- */
  const shelf = opens(group(-3.16, 0, back + 0.2), { kind: 'station', id: 'skills' }) as THREE.Group;
  const sw = 1.46;
  scan('wooden_bookshelf_worn', [-3.16, 0, back + 0.25], 0, [1.12, 1.28, 0.8], { edge: 0.11 });
  const rows = [0.141, 0.5, 0.858, 1.229, 1.64];
  const rooms = [0.3, 0.3, 0.31, 0.35, 0.41];
  const spine = paint.spines(bookNames, fonts.display);
  const spineMat = std({ map: spine.texture, roughness: 0.62 });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const covers = spine.palette.map((c) => std({ color: c, roughness: 0.7 }));
  let labelled = 0;
  const book = (x: number, y: number, w: number, h: number, d: number, label: number | null, tilt = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0.02);
    g.rotation.z = tilt;
    shelf.add(g);
    add(box(w, h, d, 0.006), covers[label === null ? Math.floor(rnd() * covers.length) : (label * 7 + 3) % covers.length], 0, h / 2, 0, g);
    if (label !== null) {
      const p = new THREE.PlaneGeometry(w * 0.94, h * 0.985);
      const uv = p.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (label + uv.getX(i)) / spine.count);
      add(p, spineMat, 0, h / 2, d / 2 + 0.0012, g, false);
    }
  };
  rows.forEach((y, r) => {
    const labels = r === 3 || r === 4;
    let x = -sw / 2 + 0.05;
    const end = sw / 2 - (labels ? 0.06 : 0.28);
    while (x < end - 0.05) {
      const withLabel = labels && labelled < bookNames.length;
      const w = withLabel ? 0.066 + rnd() * 0.024 : 0.035 + rnd() * 0.04;
      const h = rooms[r] * (0.74 + rnd() * 0.24);
      if (x + w > end) break;
      book(x + w / 2, y, w - 0.003, h, 0.23 + rnd() * 0.05, withLabel ? labelled++ : null);
      x += w;
    }
    if (!labels) for (let i = 0; i < 3; i++) add(box(0.2 - i * 0.012, 0.045, 0.25, 0.005), covers[(r * 3 + i * 2) % covers.length], sw / 2 - 0.15, y + 0.024 + i * 0.046, 0.02, shelf).rotation.y = (rnd() - 0.5) * 0.3;
  });

  /* ---- Map, trophy and medals ---- */
  const wallMap = opens(group(2.12, 2.02, back + 0.03), { kind: 'station', id: 'journey' }) as THREE.Group;
  add(box(1.24, 0.88, 0.045, 0.01), M.dark, 0, 0, 0, wallMap);
  add(new THREE.PlaneGeometry(1.15, 0.8), std({ map: paint.routeMap(fonts.mono, fonts.serif), roughness: 0.85 }), 0, 0, 0.0245, wallMap, false);
  add(box(1.2, 0.035, 0.22), M.desk, 0, -0.68, 0.1, wallMap);
  for (const s of [-1, 1]) add(box(0.03, 0.12, 0.16), M.brass, s * 0.5, -0.75, 0.08, wallMap);
  const cup = new THREE.Group();
  cup.position.set(-0.3, -0.66, 0.11);
  wallMap.add(cup);
  add(box(0.1, 0.045, 0.1, 0.006), M.black, 0, 0.022, 0, cup);
  const profile = [
    [0.0, 0.045],
    [0.036, 0.046],
    [0.012, 0.07],
    [0.011, 0.095],
    [0.03, 0.11],
    [0.054, 0.15],
    [0.063, 0.205],
    [0.058, 0.206],
    [0.046, 0.15],
    [0.0, 0.118],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  add(new THREE.LatheGeometry(profile, 36), std({ color: '#e0aa42', roughness: 0.2, metalness: 1, side: THREE.DoubleSide }), 0, 0, 0, cup);
  for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.028, 0.005, 10, 24, Math.PI), M.brass, s * 0.058, 0.165, 0, cup).rotation.z = (-s * Math.PI) / 2;
  const medal = add(cyl(0.05, 0.05, 0.01, 36), M.brass, 0.12, -0.585, 0.1, wallMap);
  medal.rotation.x = Math.PI / 2 - 0.2;
  add(box(0.03, 0.075, 0.004), M.indigo, 0.12, -0.505, 0.084, wallMap).rotation.x = -0.2;
  add(box(0.18, 0.13, 0.014), M.dark, 0.4, -0.598, 0.08, wallMap).rotation.x = -0.16;
  add(new THREE.PlaneGeometry(0.155, 0.105), M.cream, 0.4, -0.5965, 0.0885, wallMap, false).rotation.x = -0.16;

  /* ---- Workbench ---- */
  const bench = opens(group(3.42, 0, -1.3), { kind: 'station', id: 'lab' }) as THREE.Group;
  scan('wooden_table_02', [3.42, 0, -1.3], Math.PI / 2, [1.5, 1.03, 1.2], { edge: 0.07, target: { kind: 'station', id: 'lab' } });
  const panel = new THREE.Group();
  panel.position.set(0.05, 0.83, -0.44);
  panel.rotation.y = -1.05;
  bench.add(panel);
  const pv = add(box(0.5, 0.34, 0.018, 0.004), M.metal, 0, 0.19, 0, panel);
  pv.rotation.x = -0.62;
  const cells = add(new THREE.PlaneGeometry(0.48, 0.32), std({ map: paint.solarCells(), roughness: 0.12, metalness: 0.3 }), 0, 0.1958, 0.0082, panel, false);
  cells.rotation.x = -0.62;
  add(box(0.02, 0.25, 0.02), M.metal, 0.14, 0.11, -0.09, panel).rotation.x = 0.35;
  add(box(0.02, 0.25, 0.02), M.metal, -0.14, 0.11, -0.09, panel).rotation.x = 0.35;
  const scope = new THREE.Group();
  scope.position.set(0.16, 0.83, 0.1);
  scope.rotation.y = -1.12;
  bench.add(scope);
  add(box(0.38, 0.27, 0.2, 0.02), std({ color: '#8f8a7c', roughness: 0.62, map: assets.plaster }), 0, 0.14, 0, scope);
  add(box(0.3, 0.2, 0.012, 0.01), M.black, -0.03, 0.16, 0.098, scope);
  add(new THREE.PlaneGeometry(0.27, 0.17), new THREE.MeshBasicMaterial({ map: paint.loadCurve(fonts.mono), toneMapped: false }), -0.035, 0.16, 0.1055, scope, false);
  for (let i = 0; i < 3; i++) add(cyl(0.014, 0.014, 0.02), i ? M.black : M.orange, 0.152, 0.205 - i * 0.05, 0.105, scope).rotation.x = Math.PI / 2;
  const stand = new THREE.Group();
  stand.position.set(-0.12, 0.826, 0.48);
  bench.add(stand);
  add(box(0.16, 0.03, 0.16), M.dark, 0, 0.015, 0, stand);
  add(cyl(0.024, 0.028, 0.05), M.black, 0, 0.055, 0, stand);
  scan('lightbulb_01', [3.3, 0.826 + 0.105, -0.82], 0.5, 1.5);
  const bulbGlass = part('lightbulb_01_glass');
  if (bulbGlass) bulbGlass.material = new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ff9a3c', emissiveIntensity: 1.5, transparent: true, opacity: 0.42, roughness: 0.08, depthWrite: false });
  const filamentMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.2, 1.1) });
  add(new THREE.TorusGeometry(0.014, 0.0022, 8, 24, 4.6), filamentMat, 0, 0.185, 0, stand, false);
  const wire = (pts: THREE.Vector3[], m: THREE.Material) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0055, 8), m, 0, 0, 0, bench);
  wire([v3(0.05, 0.85, -0.36), v3(-0.22, 0.833, -0.2), v3(-0.2, 0.833, 0.16), v3(-0.14, 0.841, 0.41)], M.orange);
  wire([v3(0.1, 0.85, -0.34), v3(-0.13, 0.833, -0.14), v3(-0.3, 0.833, 0.22), v3(-0.18, 0.841, 0.42)], M.black);
  scan('pliers', [3.12, 0.84, -1.72], 0.9, 1.15, { rx: -Math.PI / 2 });
  // Tools on the wall
  const tools = group(3.97, 1.72, -1.3, -Math.PI / 2);
  add(box(1.3, 0.74, 0.03), M.desk, 0, 0, 0, tools);
  const tool = (x: number, len: number, m: THREE.Material) => {
    add(cyl(0.016, 0.02, 0.14), m, x, 0.02, 0.045, tools);
    add(cyl(0.006, 0.006, len), M.metal, x, -0.05 - len / 2, 0.045, tools);
  };
  tool(-0.48, 0.16, M.orange);
  tool(-0.36, 0.12, M.teal);
  tool(-0.24, 0.19, M.indigo);
  scan('cross_pein_hammer', [3.92, 1.7, -1.34], -Math.PI / 2, 1.25);

  /* ---- Floor: rug, chess, tea, cushions ---- */
  const carpet = add(new THREE.PlaneGeometry(4.1, 2.6, 60, 40), std({ map: paint.rug(), roughness: 1, color: '#c9bdb0', envMapIntensity: 0.5 }), 0, 0.008, 0.15, scene, false);
  carpet.rotation.x = -Math.PI / 2;
  const table = group(-0.95, 0, -0.1, 0.3);
  const tableTop = 0.383;
  scan('small_wooden_table_01', [-0.95, 0, -0.1], 0.3, [1.14, 0.72, 1.4], { edge: 0.07 });
  const onTable = (x: number, z: number): [number, number, number] => [-0.95 + x * Math.cos(0.3) + z * Math.sin(0.3), tableTop, -0.1 - x * Math.sin(0.3) + z * Math.cos(0.3)];
  scan('chess_set', onTable(-0.21, 0), 0.42, 0.86);
  scan('tea_set_01', onTable(0.26, 0.04), 0.1, 0.95);
  const tea = new THREE.Group();
  tea.position.set(0.35, tableTop + 0.01, 0.06);
  table.add(tea);
  scan('throw_pillows_01', [-2.0, 0.005, 0.02], 1.25, 0.95);
  scan('brass_pot_01', [-3.42, 2.122, back + 0.26], 0.6, 0.98);
  scan('wooden_stool_01', [0.98, 0, -1.5], 0.4, 1.06);

  /* Plants */
  scan('potted_plant_01', [-2.08, 0, -2.5], 2.1, 0.98);
  scan('potted_plant_04', [win.x + 0.74, win.y - win.h / 2 - 0.025, back + 0.04], 0.4, 0.95);

  /* Pendant and pull cord */
  const pendant = group(1.05, 0, -1.3);
  scan('hanging_industrial_lamp', [1.05, TOP, -1.3], 0.4, 0.66);
  const pendantGlass = part('hanging_industrial_lamp_glass');
  const pendantMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.7, 1.3) });
  if (pendantGlass) pendantGlass.material = pendantMat;
  const cord = opens(new THREE.Group(), { kind: 'cord' });
  cord.position.set(0.13, TOP - 0.8, 0.02);
  pendant.add(cord);
  add(cyl(0.0035, 0.0035, 0.4, 8), M.brass, 0, -0.2, 0, cord, false);
  add(new THREE.SphereGeometry(0.021, 18, 14), M.orange, 0, -0.41, 0, cord, false);
  add(cyl(0.05, 0.05, 0.5, 8), new THREE.MeshBasicMaterial({ visible: false }), 0, -0.24, 0, cord, false);

  /* ---- Light ---- */
  const hemi = new THREE.HemisphereLight('#33478f', '#1c0f0a', 0.5);
  const sun = new THREE.DirectionalLight('#8aabff', 2);
  sun.position.set(2.1, 5.1, -7.6);
  sun.target.position.set(-0.15, 0.2, -0.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(q.shadow, q.shadow);
  Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 5.5, bottom: -6.5, near: 0.5, far: 19 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 5;
  const spot = new THREE.SpotLight('#ffc78e', 16, 5, 1.02, 0.75, 1.5);
  spot.position.copy(lampAt);
  spot.target.position.set(lampAt.x + 0.3, 0.7, lampAt.z + 0.28);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0008;
  spot.shadow.normalBias = 0.03;
  spot.shadow.radius = 6;
  const overhead = new THREE.PointLight('#ffd09a', 2, 7, 1.5);
  overhead.position.copy(centreOf(pendantGlass, v3(1.05, 2.5, -1.3))).add(v3(0, -0.08, 0));
  // Follows the visitor and softly lights whatever they are looking at.
  // One moving light instead of one per object keeps this affordable on integrated graphics.
  const focus = new THREE.PointLight('#ffdcb8', 0, 5, 1.4);
  scene.add(hemi, sun, sun.target, spot, spot.target, overhead, focus);

  // Visible light: lamp cone and window shaft
  const shaft = (len: number, r0: number, r1: number, colour: THREE.Color, strength: number) =>
    new THREE.Mesh(
      new THREE.CylinderGeometry(r0, r1, len, 40, 1, true).translate(0, -len / 2, 0),
      new THREE.ShaderMaterial({
        uniforms: { uC: { value: colour }, uA: { value: strength }, uL: { value: len } },
        vertexShader: `varying float vY; varying vec3 vN, vV; uniform float uL; void main(){ vY = -position.y / uL; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying float vY; varying vec3 vN, vV; uniform vec3 uC; uniform float uA; void main(){ float e = pow(clamp(abs(dot(vN, vV)), 0.001, 1.), 1.8); gl_FragColor = vec4(uC, e * uA * pow(clamp(1. - vY, 0.001, 1.), 1.6)); }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
  const cone = shaft(0.62, 0.09, 0.5, new THREE.Color('#ffae5e'), 0.28);
  cone.position.copy(lampAt);
  cone.quaternion.setFromUnitVectors(v3(0, -1, 0), spot.target.position.clone().sub(lampAt).normalize());
  scene.add(cone);

  /* Dust and steam */
  const dot = paint.softDot();
  const dustN = q.low ? 90 : 220;
  const dp = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) dp.set([(rnd() - 0.5) * 5, 0.3 + rnd() * 2.6, -2.7 + rnd() * 4.4], i * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dustMat = new THREE.PointsMaterial({ map: dot, size: 0.014, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffd9a8' });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);
  const steam = Array.from({ length: 5 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, transparent: true, depthWrite: false, opacity: 0 }));
    tea.add(s);
    return s;
  });

  /* ---- Camera ---- */
  const look = new THREE.Vector3();
  const anchors: Record<string, THREE.Vector3> = {
    about: v3(-1.62, 2.44, back + 0.1),
    work: v3(0.0, 1.27, -2.5),
    lab: v3(3.02, 1.32, -1.72),
    skills: v3(-3.16, 1.98, back + 0.5),
    journey: v3(2.12, 2.54, back + 0.1),
    contact: v3(-0.94, 0.95, -2.12),
    cord: v3(1.18, TOP - 1.24, -1.28),
    'hindukush-express': v3(1.1, 0.6, -1.9),
    qrlab: v3(0.56, 0.7, -1.9),
    'collabs-e-vote': v3(1.08, 1.07, -2.46),
    easiness: v3(1.45, 1.04, -2.38),
    collabs: v3(0.76, 1.38, -2.64),
  };
  const hits = [...bake(scene, clickable, [bus, vote, cord, cloth.mesh]), ...extraHits];
  const shading = shadeVertices(scene, [bus, vote, cord, cloth.mesh], assets.ao);
  // Merged meshes all sit at the origin; give each its own centre so the renderer can draw nearest first,
  // and leave the walls, floor and view for last so nothing hidden behind furniture is shaded.
  for (const m of shading.still) {
    m.geometry.computeBoundingBox();
    const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3());
    if (m.matrixWorld.elements[12] || m.matrixWorld.elements[13] || m.matrixWorld.elements[14]) continue;
    m.geometry.translate(-c.x, -c.y, -c.z);
    m.geometry.computeBoundingSphere();
    m.position.copy(c);
    if (m.material === M.wall) m.renderOrder = 6;
    if (m.material === M.floor) m.renderOrder = 5;
  }
  outside.renderOrder = 7;
  let pulled = -10;

  return {
    scene,
    environment: env3d,
    shading,
    anchors,
    drawSharpScreen: laptop.drawSharp,
    /** Pictures that only appear later on. */
    later: laptop.textures,
    clickable: hits,
    pull(t: number) {
      pulled = t;
    },
    /** @returns how far to move the subject aside for the caption (0–1) */
    update(camera: THREE.PerspectiveCamera, u: number, t: number, dayValue: number, mouse: THREE.Vector2, tall: boolean): number {
      day.value = dayValue;
      const d = dayValue;

      /* Camera: travel for the first part of each beat, then settle */
      let i = 0;
      while (i < poses.length - 1 && local(poses[i + 1].beat, u) > 0) i++;
      const to = poses[i];
      const from = poses[Math.max(0, i - 1)];
      const p = local(to.beat, u);
      let shift = to.shift;
      if (i === 0) {
        const e = ease(p / 0.62);
        camera.position.set(mix(0.25, to.pos.x, e), mix(1.6, to.pos.y, e), mix(1.2, to.pos.z, e));
        look.set(mix(0.25, to.look.x, e), mix(1.45, to.look.y, e), -2);
      } else {
        const e = ease(p / (to.then ? 0.3 : 0.5));
        const start = from.then ?? from;
        camera.position.lerpVectors(start.pos, to.pos, e);
        look.lerpVectors(start.look, to.look, e);
        if (to.then) {
          const w = ease((p - 0.56) / 0.26);
          camera.position.lerp(to.then.pos, w);
          look.lerp(to.then.look, w);
        }
        // Step back a little mid-move so the camera never grazes the furniture
        const arc = Math.sin(Math.PI * e);
        camera.position.z += arc * 0.75;
        camera.position.y += arc * 0.12;
        shift = mix(from.shift, to.shift, e);
      }
      // Slow push-in while holding
      const settle = smooth(0.5, 1, p);
      camera.position.lerp(look, settle * 0.045);
      if (tall) {
        // Portrait screens: step back so the whole object fits across
        const rest = (b: BeatId) => (b === 'room' ? 0.2 : b === 'work' ? 0.5 : 0.26);
        const k =
          i === 0
            ? 0.2 * ease(p / 0.62)
            : to.then
              ? mix(mix(rest(from.beat), 0.3, ease(p / 0.3)), rest('work'), ease((p - 0.56) / 0.26))
              : mix(rest(from.beat), rest(to.beat), ease(p / 0.5));
        camera.position.addScaledVector(look.clone().sub(camera.position), -k);
      }

      const out = local('exit', u);
      if (out > 0) {
        const e = ease(out / 0.9);
        const last = poses[poses.length - 1];
        const start = last.pos.clone().lerp(last.look, 0.045);
        const mid = v3(win.x, win.y - 0.05, -0.7);
        const end = v3(win.x, win.y, back - 0.35);
        camera.position
          .copy(start)
          .multiplyScalar((1 - e) * (1 - e))
          .addScaledVector(mid, 2 * (1 - e) * e)
          .addScaledVector(end, e * e);
        look.copy(last.look).lerp(v3(win.x, win.y + 0.08, back - 2.4), smooth(0, 0.5, e));
        shift = last.shift * (1 - smooth(0, 0.5, e));
      }
      const sway = i === 0 ? 0.16 : 0.05;
      camera.position.x += mouse.x * sway;
      camera.position.y += mouse.y * sway * 0.5;
      camera.up.set(0, 1, 0);
      camera.lookAt(look);

      /* Light: night ↔ day */
      // First half: the moon fades. Second half: the sun comes over the ridge, low and red, then climbs.
      const moonUp = 1 - smooth(0, 0.42, d);
      const sunUp = smooth(0.4, 1, d);
      const red = smooth(0.4, 0.55, d) * (1 - smooth(0.6, 1, d));
      hemi.intensity = mix(0.62, 0.95, d);
      scene.environmentIntensity = mix(0.13, 0.62, d);
      scene.environmentRotation.y = 1.9;
      hemi.color.setRGB(mix(0.07, 0.62, d) + red * 0.25, mix(0.11, 0.72, d), mix(0.34, 0.95, d) - red * 0.25);
      hemi.groundColor.setRGB(mix(0.03, 0.42, d), mix(0.016, 0.27, d), mix(0.014, 0.16, d));
      if (d < 0.41) {
        sun.color.setRGB(0.34, 0.5, 1);
        sun.intensity = 3 * moonUp;
        sun.position.set(-1.5, 5.3, -7.6);
      } else {
        sun.color.setRGB(1, mix(0.34, 0.8, sunUp), mix(0.1, 0.56, sunUp));
        sun.intensity = 3.6 * smooth(0.4, 0.62, d);
        sun.position.set(mix(1.1, 2.3, sunUp), mix(2.9, 5.2, sunUp), -7.6);
      }
      const flicker = 1 + 0.02 * Math.sin(t * 11) * Math.sin(t * 3.7);
      spot.intensity = mix(3.4, 0.3, d) * flicker;
      overhead.intensity = mix(7.5, 0, smooth(0.2, 0.8, d));
      pendantMat.color.setRGB(mix(4, 0.75, d), mix(2.7, 0.72, d), mix(1.3, 0.62, d));
      // In the overview it is the room's fill light; at a stop it moves in close.
      const near = i === 0 ? 0 : i === 1 ? ease(p / 0.5) : 1;
      focus.position.copy(camera.position).lerp(look, mix(0.34, 0.42, near));
      focus.position.y += mix(0.8, 0.55, near);
      focus.intensity = mix(mix(7, 2, d), mix(1.35, 0.5, d), near) * (1 - 0.7 * smooth(0, 0.5, out)) * (to.beat === 'contact' ? mix(1, 0.5, ease(p / 0.5)) : to.beat === 'work' ? mix(1, 0.24, ease(p / 0.3) * (1 - ease((p - 0.56) / 0.26))) : 1);
      (cone.material as THREE.ShaderMaterial).uniforms.uA.value = mix(0.1, 0, d);
      bulbMat.color.setRGB(mix(5, 1.4, d), mix(3.3, 1.1, d), mix(1.6, 0.8, d));
      dustMat.opacity = mix(0.35, 0.7, d);

      /* Small movements */
      dust.position.set(Math.sin(t * 0.1) * 0.15, Math.sin(t * 0.13) * 0.1, Math.cos(t * 0.08) * 0.12);
      steam.forEach((s, k) => {
        const a = (t * 0.22 + k / steam.length) % 1;
        s.position.set(Math.sin(a * 5 + k) * 0.018, 0.06 + a * 0.26, 0);
        s.scale.setScalar(0.03 + a * 0.09);
        s.material.opacity = Math.sin(a * Math.PI) * 0.12;
      });
          const since = t - pulled;
      cord.position.y = TOP - 0.8 - (since < 0.5 ? Math.sin(clamp01(since / 0.5) * Math.PI) * 0.13 : 0);
      cord.rotation.z = Math.sin(t * 1.3) * 0.02 + (since < 3 ? Math.sin(since * 9) * 0.2 * Math.exp(-since * 1.6) : 0);
      const work = local('work', u);
      laptop.update(t, work > 0.08 && work < 1, d);
      cloth.update(t);
      vote.position.y = 0.262 - 0.055 * smooth(0.8, 0.95, work);
      bus.position.x = 1 + (1 - smooth(0.5, 0.85, work)) * 0.1;
      page.draw(smooth(0.34, 0.8, local('contact', u)));
      return shift;
    },
  };
}

export type Room = ReturnType<typeof createRoom>;
