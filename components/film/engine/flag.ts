import * as THREE from 'three';

const W = 0.33;
const H = 0.21;
const NX = 26;
const NY = 14;

/** A small cotton flag with the Collabs mark, moving in the air of the room. Hangs from x = 0. */
export function createFlag(logo: HTMLImageElement | null) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.round((1024 * H) / W);
  const g = c.getContext('2d')!;
  {
    g.fillStyle = '#f4f2ee';
    g.fillRect(0, 0, c.width, c.height);
    // weave
    g.globalAlpha = 0.05;
    g.fillStyle = '#2a2550';
    for (let y = 0; y < c.height; y += 4) g.fillRect(0, y, c.width, 1);
    for (let x = 0; x < c.width; x += 4) g.fillRect(x, 0, 1, c.height);
    g.globalAlpha = 1;
    // hem in the logo's own colours
    const hem = g.createLinearGradient(0, 0, c.width, 0);
    hem.addColorStop(0, '#0a5cff');
    hem.addColorStop(1, '#9333ff');
    g.fillStyle = hem;
    g.fillRect(0, 0, c.width, 16);
    g.fillRect(0, c.height - 16, c.width, 16);
    if (logo) {
      const h = c.height * 0.7;
      const w = (h * logo.width) / logo.height;
      g.drawImage(logo, (c.width - w) / 2, (c.height - h) / 2, w, h);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const geo = new THREE.PlaneGeometry(W, H, NX, NY).translate(W / 2, 0, 0);
  const rest = (geo.attributes.position.array as Float32Array).slice();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.6 }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    update(t: number) {
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = rest[i * 3];
        const y = rest[i * 3 + 1];
        const k = Math.max(0, x / W);
        // Ripples travel away from the pole and grow towards the free edge, which also sags a little
        const wave = Math.sin(k * 7.2 - t * 2.3 + y * 5) * 0.6 + Math.sin(k * 12.5 - t * 3.4 - y * 9) * 0.22;
        p.setXYZ(i, x * (0.955 - 0.02 * Math.sin(t * 0.9)), y - k * k * 0.022 + Math.sin(k * 5 - t * 1.9) * 0.003 * k, wave * 0.026 * Math.pow(k, 0.8));
      }
      p.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}
