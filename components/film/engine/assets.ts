import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { laptopSites } from '@/content/film';
import { site } from '@/content/site';
import { filmFile, filmFileSize } from '@/lib/film-files';
import { imageUrl } from '@/lib/image';
import type { Downloads } from './downloads';
import type { Quality } from './quality';

/** 16-bit heights packed into the red and green channels of a lossless image. */
async function readHeight(blob: Blob) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
  const data = new Float32Array(bmp.width * bmp.height);
  for (let i = 0; i < data.length; i++) data[i] = ((px[i * 4] * 256 + px[i * 4 + 1]) / 65535) * 80;
  return { data, size: bmp.width };
}

/** A 256×128 photograph of a real room's light, stored as shared-exponent RGB. */
async function readRoomLight(blob: Blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  const f = new Float32Array(b.length);
  for (let i = 0; i < b.length; i += 4) {
    const s = Math.pow(2, b[i + 3] - 128) / 255;
    f[i] = b[i] * s;
    f[i + 1] = b[i + 1] * s;
    f[i + 2] = b[i + 2] * s;
    f[i + 3] = 1;
  }
  const t = new THREE.DataTexture(f, 256, 128, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}

/** A picture, already decoded, so showing it later costs nothing. */
async function readImage(blob: Blob) {
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  URL.revokeObjectURL(img.src);
  return img;
}

/**
 * Starts every download at once, and hands them over in three parts so that the first scenes
 * can be built while the rest is still on its way.
 */
export function loadAssets(q: Quality, files: Downloads) {
  const file = (name: string) => files.get(filmFile(name), filmFileSize(name));
  const texture = async (blob: Promise<Blob>, srgb: boolean, repeat: boolean) => {
    const t = new THREE.Texture(await readImage(await blob));
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = q.sharpness;
    t.needsUpdate = true;
    return t;
  };
  const tex = (name: string, srgb: boolean, repeat: boolean) => texture(file(name), srgb, repeat);

  const space = tex(q.low ? 'earth-data-sm.webp' : 'earth-data.webp', false, false).then((earth) => {
    earth.wrapS = THREE.RepeatWrapping;
    return { earth };
  });

  const land = Promise.all([
    file('land-height.webp').then(readHeight),
    tex('land-light.webp', false, false),
    tex('land-shadow.webp', false, false),
    tex('rock.webp', true, true),
    tex('rock-n.webp', false, true),
    tex('snow.webp', true, true),
    tex('plaster.webp', true, true),
    tex('plaster-n.webp', false, true),
    tex('floor.webp', true, true),
  ]).then(([height, landLight, landShadow, rock, rockN, snow, plaster, plasterN, floor]) => ({ height, landLight, landShadow, rock, rockN, snow, plaster, plasterN, floor }));

  const model = file('room.glb')
    .then((b) => b.arrayBuffer())
    .then((b) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b, ''))
    .then((g) => {
      g.scene.traverse((n) => {
        const m = (n as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!m?.isMeshStandardMaterial) return;
        for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = q.sharpness;
        // Small props read fine without surface relief; skip it where graphics memory is shared
        if (q.sharpness < 4 && !/table|Table|shelf/.test(m.name)) m.normalMap = null;
      });
      return g.scene;
    });
  const inside = Promise.all([
    tex('floor-n.webp', false, true),
    texture(files.get(imageUrl(site.about.photo.src, 828), 40_000), true, false).catch(() => new THREE.Texture()),
    file('room-light.bin').then(readRoomLight),
    model,
    file('room-ao.bin')
      .then((b) => b.arrayBuffer())
      .then((b) => new Uint8Array(b))
      .catch(() => null),
    files.get('/projects/collabs-mark.png', 20_000).then(readImage).catch(() => null),
    Promise.all(laptopSites.map((s) => tex(`screens/${s.slug}.webp`, true, false).catch(() => null))),
  ]).then(([floorN, portrait, light, room, ao, flag, screens]) => ({ floorN, portrait, light, room, ao, flag, screens }));
  const room = Promise.all([land, inside]).then(([a, b]) => ({ ...a, ...b }));

  // Each part is awaited in turn; a failure in a later one must not count as unhandled until then
  land.catch(() => {});
  room.catch(() => {});
  return { space, land, room };
}

type Parts = ReturnType<typeof loadAssets>;
export type LandAssets = Awaited<Parts['land']>;
export type RoomAssets = Awaited<Parts['room']>;
