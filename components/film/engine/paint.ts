import * as THREE from 'three';
import { fbm } from '@/lib/noise';

/* Procedural textures for the room, drawn once on 2D canvases. */

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
}

function toTexture(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

export function wood(base: [number, number, number], planks = 1, repeat?: [number, number]) {
  const W = 512;
  const H = 256;
  const { c, g } = canvas(W, H);
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const plank = Math.floor((y / H) * planks);
    const edge = planks > 1 ? Math.min(1, (((y / H) * planks) % 1) * 18) : 1;
    for (let x = 0; x < W; x++) {
      const n = fbm(x * 0.006 + plank * 9, y * 0.09, plank * 3.7, 4);
      const ring = 0.5 + 0.5 * Math.sin((n * 9 + y * 0.02) * 6.28);
      const fine = fbm(x * 0.02, y * 0.7, 4.2 + plank, 2);
      const k = (0.74 + 0.2 * ring * n + 0.24 * fine + (plank % 3) * 0.035) * (0.45 + 0.55 * edge);
      const i = (y * W + x) * 4;
      img.data[i] = base[0] * k;
      img.data[i + 1] = base[1] * k;
      img.data[i + 2] = base[2] * k;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return toTexture(c, repeat);
}

export function plaster(rgb: [number, number, number]) {
  const S = 384;
  const { c, g } = canvas(S, S);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const k = 0.86 + 0.2 * fbm(x * 0.014, y * 0.014, 1.5, 4) + 0.06 * fbm(x * 0.16, y * 0.16, 7, 2);
      const i = (y * S + x) * 4;
      img.data[i] = rgb[0] * k;
      img.data[i + 1] = rgb[1] * k;
      img.data[i + 2] = rgb[2] * k;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return toTexture(c);
}

/** A woven rug: borders, diamonds and small stepped motifs. */
export function rug() {
  const { c, g } = canvas(1024, 660);
  const colours = ['#8e1f22', '#1c2b55', '#e0b36a', '#f1e3c6', '#0f5c57'];
  g.fillStyle = colours[0];
  g.fillRect(0, 0, 1024, 660);
  [
    [0, 26, 1],
    [26, 12, 2],
    [44, 48, 1],
    [98, 8, 3],
  ].forEach(([o, w, k]) => {
    g.strokeStyle = colours[k];
    g.lineWidth = w;
    g.strokeRect(o + w / 2, o + w / 2, 1024 - 2 * o - w, 660 - 2 * o - w);
  });
  const diamond = (x: number, y: number, r: number, col: string) => {
    g.fillStyle = col;
    for (let i = -r; i <= r; i += 6) {
      const w = r - Math.abs(i);
      g.fillRect(x - w, y + i, w * 2, 6);
    }
  };
  for (let x = 70; x < 1000; x += 42) {
    diamond(x, 69, 13, colours[2]);
    diamond(x, 591, 13, colours[2]);
  }
  for (let y = 112; y < 560; y += 42) {
    diamond(69, y, 13, colours[2]);
    diamond(955, y, 13, colours[2]);
  }
  for (let i = 0; i < 3; i++) {
    const x = 272 + i * 240;
    diamond(x, 330, 150, colours[1]);
    diamond(x, 330, 120, colours[2]);
    diamond(x, 330, 104, colours[0]);
    diamond(x, 330, 72, colours[4]);
    diamond(x, 330, 44, colours[3]);
    diamond(x, 330, 22, colours[0]);
  }
  for (let i = 0; i < 4; i++) {
    diamond(152 + i * 240, 190, 40, colours[4]);
    diamond(152 + i * 240, 190, 20, colours[2]);
    diamond(152 + i * 240, 470, 40, colours[4]);
    diamond(152 + i * 240, 470, 20, colours[2]);
  }
  g.globalAlpha = 0.16;
  for (let y = 0; y < 660; y += 3) {
    g.fillStyle = y % 6 ? '#000' : '#fff';
    g.fillRect(0, y, 1024, 1);
  }
  return toTexture(c);
}

/** Chitral, as a contour map with the places from the journey timeline. */
export function routeMap(mono: string, serif: string) {
  const W = 1024;
  const H = 712;
  const { c, g } = canvas(W, H);
  const img = g.createImageData(W, H);
  const f = (x: number, y: number) => fbm(x * 0.0052 + 2, y * 0.0052, 3.3, 5) * 17;
  let prevRow = new Float32Array(W + 1);
  for (let y = 0; y < H; y++) {
    const row = new Float32Array(W + 1);
    for (let x = 0; x <= W; x++) row[x] = f(x, y);
    for (let x = 0; x < W; x++) {
      const v = row[x];
      const grad = Math.abs(row[x + 1] - v) + (y ? Math.abs(prevRow[x] - v) : 0.04);
      const e = Math.abs(((v + 0.5) % 1) - 0.5) / Math.max(grad, 0.004);
      const line = Math.max(0, 1 - e / 1.3) * (Math.round(v) % 4 === 0 ? 0.62 : 0.26);
      const tone = Math.min(1, Math.max(0, (v - 5) / 8));
      const i = (y * W + x) * 4;
      img.data[i] = (236 - tone * 22) * (1 - line) + 120 * line;
      img.data[i + 1] = (224 - tone * 30) * (1 - line) + 62 * line;
      img.data[i + 2] = (196 - tone * 34) * (1 - line) + 34 * line;
      img.data[i + 3] = 255;
    }
    prevRow = row;
  }
  g.putImageData(img, 0, 0);
  const px = (lon: number, lat: number): [number, number] => [((lon - 71.58) / 1.14) * W, ((36.5 - lat) / 0.84) * H];
  const places: [string, number, number, number, number][] = [
    ['Seenlasht', 71.8, 35.88, 38, 22],
    ['Booni', 72.25, 36.27, -14, -34],
    ['Mastuj', 72.52, 36.28, -104, 78],
  ];
  const pts = places.map((p) => px(p[1], p[2]));
  g.strokeStyle = '#b3330b';
  g.lineWidth = 7;
  g.setLineDash([18, 13]);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(...pts[2]);
  g.bezierCurveTo(pts[2][0] - 70, pts[2][1] - 60, pts[1][0] + 80, pts[1][1] + 60, ...pts[1]);
  g.bezierCurveTo(pts[1][0] - 90, pts[1][1] + 40, pts[0][0] + 220, pts[0][1] - 130, ...pts[0]);
  g.stroke();
  g.setLineDash([]);
  places.forEach(([label, , , dx, dy], i) => {
    const [x, y] = pts[i];
    g.fillStyle = '#b3330b';
    g.beginPath();
    g.arc(x, y, 15, 0, 7);
    g.fill();
    g.fillStyle = '#f6ecd6';
    g.beginPath();
    g.arc(x, y, 6, 0, 7);
    g.fill();
    g.fillStyle = '#2b1a10';
    g.font = `italic 56px ${serif}`;
    g.fillText(label, x + dx, y + dy);
  });
  g.fillStyle = '#5a4433';
  g.font = `500 22px ${mono}`;
  g.fillText('UPPER CHITRAL', 40, 60);
  g.fillText('36.2°N  72.3°E', 40, 92);
  g.strokeStyle = '#5a4433';
  g.lineWidth = 3;
  g.strokeRect(18, 18, W - 36, H - 36);
  return toTexture(c);
}

export function spines(names: string[], family: string) {
  const cell = { w: 64, h: 320 };
  const { c, g } = canvas(cell.w * names.length, cell.h);
  const palette = ['#a63d1b', '#1f3a68', '#d9a441', '#1d5d57', '#e9dcc0', '#5b2340', '#2c2f3a', '#8a9a5b', '#c96f3b', '#345b8c'];
  names.forEach((n, i) => {
    const bg = palette[(i * 7 + 3) % palette.length];
    const pale = bg === '#e9dcc0' || bg === '#d9a441';
    const x = i * cell.w;
    g.fillStyle = bg;
    g.fillRect(x, 0, cell.w, cell.h);
    const sh = g.createLinearGradient(x, 0, x + cell.w, 0);
    sh.addColorStop(0, 'rgba(0,0,0,.4)');
    sh.addColorStop(0.25, 'rgba(255,255,255,.1)');
    sh.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = sh;
    g.fillRect(x, 0, cell.w, cell.h);
    g.fillStyle = pale ? '#2b1a10' : '#f4e7cc';
    g.fillRect(x, 20, cell.w, 3);
    g.fillRect(x, cell.h - 24, cell.w, 3);
    g.save();
    g.translate(x + cell.w / 2, cell.h / 2);
    g.rotate(Math.PI / 2);
    let size = 36;
    do g.font = `700 ${size--}px ${family}`;
    while (g.measureText(n).width > cell.h - 66 && size > 12);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(n, 0, 2);
    g.restore();
  });
  return { texture: toTexture(c), palette, count: names.length };
}

export function solarCells() {
  const { c, g } = canvas(256, 170);
  g.fillStyle = '#cfd6e2';
  g.fillRect(0, 0, 256, 170);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 6; x++) {
      const gr = g.createLinearGradient(x * 42, y * 42, x * 42 + 42, y * 42 + 42);
      gr.addColorStop(0, '#16327a');
      gr.addColorStop(1, '#0a173f');
      g.fillStyle = gr;
      g.fillRect(x * 42 + 4, y * 41 + 4, 38, 37);
      g.fillStyle = 'rgba(200,215,255,.35)';
      g.fillRect(x * 42 + 16, y * 41 + 4, 1, 37);
      g.fillRect(x * 42 + 29, y * 41 + 4, 1, 37);
    }
  return toTexture(c);
}

/** A 24-hour load curve on a little screen, like the one LoadMap draws. */
export function loadCurve(mono: string) {
  const { c, g } = canvas(320, 200);
  g.fillStyle = '#0b1016';
  g.fillRect(0, 0, 320, 200);
  g.strokeStyle = 'rgba(160,190,230,.16)';
  for (let i = 1; i < 8; i++) {
    g.beginPath();
    g.moveTo(i * 40, 30);
    g.lineTo(i * 40, 180);
    g.stroke();
  }
  const y = (h: number) => 172 - (18 + 46 * Math.exp(-((h - 7) ** 2) / 5) + 112 * Math.exp(-((h - 19.5) ** 2) / 9));
  g.beginPath();
  g.moveTo(0, 180);
  for (let h = 0; h <= 24; h += 0.25) g.lineTo((h / 24) * 320, y(h));
  g.lineTo(320, 180);
  const gr = g.createLinearGradient(0, 40, 0, 180);
  gr.addColorStop(0, 'rgba(255,138,76,.65)');
  gr.addColorStop(1, 'rgba(255,138,76,0)');
  g.fillStyle = gr;
  g.fill();
  g.beginPath();
  for (let h = 0; h <= 24; h += 0.25) g.lineTo((h / 24) * 320, y(h));
  g.strokeStyle = '#ffa566';
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = '#cfe0f5';
  g.font = `500 15px ${mono}`;
  g.fillText('village load, 24 h', 12, 22);
  return toTexture(c);
}

/** Decorative code pattern for the QRLab cube. */
export function codePattern() {
  const N = 21;
  const { c, g } = canvas(N * 10 + 40, N * 10 + 40);
  g.fillStyle = '#f5f1e6';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#0c4f63';
  const finder = (x: number, y: number) => (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if (!finder(x, y) && ((x * 7 + y * 13 + x * y * 3) % 5 < 2 || (x * 3 + y) % 7 === 0)) g.fillRect(20 + x * 10, 20 + y * 10, 10, 10);
  [
    [0, 0],
    [14, 0],
    [0, 14],
  ].forEach(([x, y]) => {
    g.fillRect(20 + x * 10, 20 + y * 10, 70, 70);
    g.clearRect(30 + x * 10, 30 + y * 10, 50, 50);
    g.fillStyle = '#f5f1e6';
    g.fillRect(30 + x * 10, 30 + y * 10, 50, 50);
    g.fillStyle = '#0c4f63';
    g.fillRect(40 + x * 10, 40 + y * 10, 30, 30);
  });
  return toTexture(c);
}

export function chessBoard() {
  const { c, g } = canvas(288, 288);
  g.fillStyle = '#3a2315';
  g.fillRect(0, 0, 288, 288);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? '#5d3720' : '#e5cfa4';
      g.fillRect(16 + x * 32, 16 + y * 32, 32, 32);
    }
  return toTexture(c);
}

/** The letter on the desk, which writes itself as you arrive. */
export function letterCanvas(serif: string) {
  const { c, g } = canvas(600, 800);
  const texture = toTexture(c);
  const lines = ['Dear Farhan,', '', 'there is a problem', 'where I live that', 'nobody has fixed yet.', '', 'Could we build', 'something for it?'];
  const total = lines.join('').length;
  let last = -1;
  const draw = (p: number) => {
    const n = Math.round(p * total);
    if (n === last) return;
    last = n;
    g.fillStyle = '#f4ead3';
    g.fillRect(0, 0, 600, 800);
    g.strokeStyle = 'rgba(80,60,40,.16)';
    g.lineWidth = 2;
    for (let y = 168; y < 760; y += 72) {
      g.beginPath();
      g.moveTo(50, y);
      g.lineTo(550, y);
      g.stroke();
    }
    g.fillStyle = '#1d2c5c';
    g.font = `italic 60px ${serif}`;
    let left = n;
    lines.forEach((l, i) => {
      if (left <= 0) return;
      g.fillText(l.slice(0, left), 56, 154 + i * 72);
      left -= l.length;
    });
    texture.needsUpdate = true;
  };
  draw(0);
  return { texture, draw };
}

export function softDot() {
  const { c, g } = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return toTexture(c);
}
