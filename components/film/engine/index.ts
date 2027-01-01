import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { beat, clamp01, ease, local, mix, smooth } from '../timeline';
import { loadAssets } from './assets';
import type { Downloads } from './downloads';
import { createLand } from './land';
import { detectQuality } from './quality';
import { createRoom, type RoomFonts, type Target } from './room';
import { createSpace } from './space';

export interface FrameState {
  /** Film position in screen-heights. */
  u: number;
  /** Opening animation, 0–1. */
  intro: number;
  tall: boolean;
  /** Screen position (px) of a named object in the room, or null when it isn't in view. */
  locate: (id: string) => { x: number; y: number } | null;
}

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  stage: HTMLElement;
  fonts: RoomFonts;
  day: boolean;
  files: Downloads;
  /** Start with the opening already finished (reload or deep link). */
  skipIntro: boolean;
  getTarget: () => number;
  onFrame: (s: FrameState) => void;
  onSelect: (t: Target) => void;
  onLost: () => void;
}

const fxShader = {
  uniforms: {
    tDiffuse: { value: null },
    uFade: { value: 0 },
    uColour: { value: new THREE.Color() },
    uCore: { value: new THREE.Color() },
    uSplit: { value: 0 },
    uVignette: { value: 0.5 },
    uAspect: { value: 1.6 },
    uTexel: { value: new THREE.Vector2(1, 1) },
    uSmooth: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uFade, uSplit, uVignette, uAspect, uSmooth; uniform vec2 uTexel; uniform vec3 uColour, uCore; varying vec2 vUv;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float luma(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
    // Compact FXAA
    vec3 aa(vec2 p){
      vec3 m = texture2D(tDiffuse, p).rgb;
      float a = luma(texture2D(tDiffuse, p + vec2(-.5, -.5) * uTexel).rgb), b = luma(texture2D(tDiffuse, p + vec2(.5, -.5) * uTexel).rgb);
      float c = luma(texture2D(tDiffuse, p + vec2(-.5, .5) * uTexel).rgb), d = luma(texture2D(tDiffuse, p + vec2(.5, .5) * uTexel).rgb), l = luma(m);
      float lo = min(l, min(min(a, b), min(c, d))), hi = max(l, max(max(a, b), max(c, d)));
      if (hi - lo < max(.03, hi * .11)) return m;
      vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
      float k = 1. / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * .03, .008));
      dir = clamp(dir * k, -6., 6.) * uTexel;
      vec3 r1 = .5 * (texture2D(tDiffuse, p - dir / 6.).rgb + texture2D(tDiffuse, p + dir / 6.).rgb);
      vec3 r2 = r1 * .5 + .25 * (texture2D(tDiffuse, p - dir * .5).rgb + texture2D(tDiffuse, p + dir * .5).rgb);
      float l2 = luma(r2);
      return l2 < lo || l2 > hi ? r1 : r2;
    }
    void main() {
      vec2 c = vUv - .5; float r = length(c * vec2(min(uAspect, 1.6), 1.));
      vec2 o = c * uSplit * dot(c, c);
      vec3 col = uSmooth > .5 ? aa(vUv) : texture2D(tDiffuse, vUv).rgb;
      if (uSplit > .0015) col.rb = vec2(texture2D(tDiffuse, vUv - o).r, texture2D(tDiffuse, vUv + o).b);
      col *= 1. - uVignette * smoothstep(.35, 1.05, r);
      float f = clamp(uFade * 1.7 - r * .7, 0., 1.); f = max(f, smoothstep(.85, 1., uFade)); f = f * f * (3. - 2. * f);
      col = mix(col, mix(uCore, uColour, smoothstep(0., .8, r + .25 * smoothstep(.7, 1., uFade))), f);
      col += (h(gl_FragCoord.xy) - .5) / 255.;
      gl_FragColor = vec4(col, 1.);
    }`,
};

const idle = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

/** @param onBuild how much of the building (not the downloading) is done, 0–1 */
export async function createEngine(o: EngineOptions, onBuild: (p: number) => void, cancelled: () => boolean) {
  const renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  const q = detectQuality(renderer.getContext());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';

  const disposables: { dispose: () => void }[] = [renderer];
  const abort = () => {
    disposables.forEach((d) => d.dispose());
    return null;
  };

  /* ---- Getting a scene ready without freezing the loading screen ---- */
  const gl = renderer.getContext() as WebGL2RenderingContext;
  /** Resolves once the graphics card has really finished what it was given. */
  const settle = async () => {
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!mark) return;
    while (!cancelled() && gl.clientWaitSync(mark, 0, 0) === gl.TIMEOUT_EXPIRED) await idle(6);
    gl.deleteSync(mark);
  };
  /** Uploads every picture and compiles every shader of a scene, in the background where the browser can. */
  const prepare = async (scene: THREE.Scene, more: THREE.Texture[] = []) => {
    const textures = new Set<THREE.Texture>(more);
    const collect = (v: unknown) => {
      if (v instanceof THREE.Texture && !v.isRenderTargetTexture) textures.add(v);
    };
    scene.traverse((n) => {
      const m = (n as THREE.Mesh).material;
      for (const k of Array.isArray(m) ? m : m ? [m] : []) {
        Object.values(k).forEach(collect);
        Object.values((k as THREE.ShaderMaterial).uniforms ?? {}).forEach((x) => collect(x.value));
      }
    });
    let pixels = 0;
    for (const t of textures) {
      renderer.initTexture(t);
      const img = t.image as { width?: number; height?: number } | null;
      pixels += (img?.width ?? 0) * (img?.height ?? 0);
      if (pixels > 3e6) {
        pixels = 0;
        await idle();
        if (cancelled()) return;
      }
    }
    // Scenes are drawn into a texture first, which needs slightly different shaders than drawing to the page
    renderer.setRenderTarget(night);
    const compiled = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await compiled;
  };

  /* ---- Scenes ---- */
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 900);
  const shot = () => new THREE.WebGLRenderTarget(q.low ? 800 : 1400, q.low ? 497 : 870, { type: THREE.HalfFloatType, samples: q.low ? 0 : 4 });
  const night = shot();
  const dawn = shot();
  disposables.push(night, dawn);
  const assets = loadAssets(q, o.files);
  const fonts = Promise.all([
    document.fonts.load(`800 120px ${o.fonts.display}`),
    document.fonts.load(`italic 60px ${o.fonts.serif}`),
    document.fonts.load(`500 20px ${o.fonts.mono}`),
  ]);
  onBuild(0.02);
  const [{ earth }] = await Promise.all([assets.space, fonts]);
  if (cancelled()) return abort();
  const space = createSpace(earth, q, o.fonts.display);
  onBuild(0.12);
  await prepare(space.scene);

  onBuild(0.18);
  const ground = await assets.land;
  if (cancelled()) return abort();
  await idle();
  const land = createLand(q, ground);
  onBuild(0.36);
  await prepare(land.scene);
  if (cancelled()) return abort();
  land.setPixel(900);
  land.snapshot(renderer, night, false);
  land.snapshot(renderer, dawn, true);
  await settle();

  onBuild(0.46);
  const furniture = await assets.room;
  if (cancelled()) return abort();
  await idle();
  const room = createRoom(renderer, q, o.fonts, { night: night.texture, day: dawn.texture }, furniture);
  onBuild(0.62);
  await prepare(room.scene, room.later);
  if (cancelled()) return abort();
  onBuild(0.76);

  /* ---- Output ---- */
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples }));
  const renderPass = new RenderPass(space.scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.62, 0.9);
  const fx = new ShaderPass(fxShader);
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(fx);
  disposables.push(room.environment, land.noise, composer, earth, ground.landLight, ground.landShadow, furniture.light);

  let width = 1;
  let height = 1;
  // Each scene settles on its own resolution; switching happens behind the flashes between them.
  const fullRatio = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio);
  const ratios = [fullRatio, fullRatio, fullRatio];
  // The canvas itself stays at the display's resolution; only the passes before the last one get lighter.
  const canvasRatio = Math.min(window.devicePixelRatio || 1, 2);
  let raises = 6;
  let current = 0;
  let pixelRatio = ratios[0];
  const applySize = () => {
    renderer.setPixelRatio(canvasRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    camera.aspect = width / height;
    fx.uniforms.uAspect.value = camera.aspect;
    fx.uniforms.uTexel.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
    fx.uniforms.uSmooth.value = q.samples ? 0 : 1;
    space.layout(camera.aspect);
  };
  const resize = () => {
    width = Math.max(1, o.stage.clientWidth);
    height = Math.max(1, o.stage.clientHeight);
    applySize();
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(o.stage);

  /* ---- State ---- */
  let day = o.day ? 1 : 0;
  let dayTarget = day;
  let u = o.getTarget();
  let intro = o.skipIntro ? 1 : 0;
  let time = 0;
  let speed = 0;
  let shift = 0;
  const mouse = new THREE.Vector2();
  const mouseTarget = new THREE.Vector2();
  let pointer = 0;
  let pointerTarget = 0;
  const raw = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
  const cloud = [raw(0.17, 0.26, 0.47), raw(0.3, 0.42, 0.66)];
  const warm = [raw(0.93, 0.5, 0.17), raw(1, 0.86, 0.55)];
  let glide: { at: number; pos: THREE.Vector3; rot: THREE.Quaternion; shift: number } | null = null;

  const roomStart = beat('room').start;
  const rangeStart = beat('range').start;

  const setFade = (amount: number, edge: THREE.Color, core: THREE.Color) => {
    fx.uniforms.uFade.value = amount;
    fx.uniforms.uColour.value.copy(edge);
    fx.uniforms.uCore.value.copy(core);
  };

  let shadowFrames = 4;
  let slow = 0;
  let frames = 0;
  function compose(dt: number) {
    const scene = u < rangeStart ? 0 : u < roomStart ? 1 : 2;
    if (scene !== current) {
      current = scene;
      frames = 0;
      slow = 0;
      if (ratios[scene] !== pixelRatio) {
        pixelRatio = ratios[scene];
        applySize();
      }
    }
    const tall = camera.aspect < 0.95;
    const narrow = clamp01((1.3 - camera.aspect) / 0.84);
    camera.clearViewOffset();
    const turn = day * day * (3 - 2 * day);
    fx.uniforms.uSplit.value = Math.min(0.02, speed * 0.005);

    if (u < rangeStart) {
      camera.fov = 40;
      camera.near = 0.02;
      camera.updateProjectionMatrix();
      space.setPixel((height * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(20))));
      space.update(camera, u, time, intro, mouse, pointer, turn);
      renderPass.scene = space.scene;
      bloom.strength = 0.62 + 0.25 * (1 - smooth(0.3, 0.9, intro));
      bloom.threshold = 0.92;
      fx.uniforms.uVignette.value = 0.45;
      setFade(smooth(0.66, 0.98, local('descent', u)), cloud[0], cloud[1]);
    } else if (u < roomStart) {
      camera.fov = mix(42, 56, narrow);
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      land.setPixel((height * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
      land.update(camera, u, time, mouse, turn);
      renderPass.scene = land.scene;
      bloom.strength = 0.5;
      bloom.threshold = 0.9;
      fx.uniforms.uVignette.value = 0.5;
      const win = smooth(0.84, 1, local('window', u));
      if (win > 0) setFade(win, warm[0], warm[1]);
      else setFade(1 - smooth(0, 0.22, local('range', u)), cloud[0], cloud[1]);
    } else {
      camera.fov = mix(mix(44, 40, smooth(0, 0.5, local('about', u))), 60, narrow);
      camera.near = 0.05;
      let s = room.update(camera, u, time, day, mouse, tall);
      if (glide) {
        const e = ease((time - glide.at) / 1.35);
        camera.position.lerpVectors(glide.pos, camera.position, e);
        camera.quaternion.slerpQuaternions(glide.rot, camera.quaternion, e);
        s = mix(glide.shift, s, e);
        if (e >= 1) glide = null;
      }
      shift = s;
      // Slide the subject aside (or up, on tall screens) so the caption has its own space.
      if (tall) camera.setViewOffset(width, height, 0, height * 0.19 * s, width, height);
      else camera.setViewOffset(width, height, -width * 0.185 * s, 0, width, height);
      camera.updateProjectionMatrix();
      const work = local('work', u);
      if (shadowFrames > 0 || (work > 0.1 && work < 0.9)) {
        renderer.shadowMap.needsUpdate = true;
        shadowFrames--;
      }
      renderPass.scene = room.scene;
      bloom.strength = mix(0.36, 0.16, day);
      bloom.threshold = 1;
      fx.uniforms.uVignette.value = mix(0.55, 0.3, day);
      setFade(1 - smooth(0, 0.3, local('room', u)), warm[0], warm[1]);
    }
    camera.updateMatrixWorld();
    composer.render(dt);
    if (current === 2) {
      const w = local('work', u);
      // Only while nothing stands between the camera and the laptop
      room.drawSharpScreen(renderer, camera, smooth(0.14, 0.26, w) * (1 - smooth(0, 0.08, local('lab', u))), fx.uniforms.uVignette.value);
    }
  }

  const p = new THREE.Vector3();
  const locate = (id: string) => {
    const a = room.anchors[id];
    if (!a || u < roomStart) return null;
    p.copy(a).project(camera);
    if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) return null;
    return { x: (p.x * 0.5 + 0.5) * width, y: (-p.y * 0.5 + 0.5) * height };
  };

  /* ---- Rehearsal: draw every part of the film once, so nothing stutters the first time it appears ---- */
  const keepIntro = intro;
  const shots: [Parameters<typeof beat>[0], number, number?][] = [
    ['hero', 0, 0.3],
    ['hero', 0],
    ['path', 0.6],
    ['descent', 0.5],
    ['range', 0.7],
    ['valley', 0.5],
    ['window', 0.6],
    ['room', 0.6],
    ['about', 0.7],
    ['work', 0.46],
    ['work', 0.95],
    ['lab', 0.7],
    ['skills', 0.7],
    ['journey', 0.7],
    ['contact', 0.7],
  ];
  const whole = new Set<THREE.Scene>();
  for (const [i, [id, at, introAt]] of shots.entries()) {
    u = beat(id).start + beat(id).len * at;
    intro = introAt ?? 1;
    shadowFrames = 1;
    const scene = u < rangeStart ? space.scene : u < roomStart ? land.scene : room.scene;
    // The first time, send everything to the graphics card, including what is out of view
    const hidden: THREE.Object3D[] = [];
    if (!whole.has(scene)) {
      whole.add(scene);
      scene.traverse((n) => {
        if (n.frustumCulled) hidden.push(n);
        n.frustumCulled = false;
      });
    }
    compose(0);
    hidden.forEach((n) => (n.frustumCulled = true));
    await settle();
    await idle();
    if (cancelled()) {
      ro.disconnect();
      return abort();
    }
    onBuild(mix(0.76, 1, (i + 1) / shots.length));
  }
  // Leave the first frame waiting behind the loading screen
  u = o.getTarget();
  intro = keepIntro;
  shadowFrames = 4;
  compose(0);
  await settle();

  /* ---- Loop ---- */
  let raf = 0;
  let last = 0;
  let running = false;

  let turnFrames = 0;
  function step(dt: number, real = dt) {
    time += dt;
    const target = o.getTarget();
    // Dragging the scrollbar far: cut there instead of racing through every scene in between.
    if (Math.abs(target - u) > 3.2) u = target;
    const before = u;
    u += (target - u) * (1 - Math.exp(-dt * 5.2));
    if (Math.abs(target - u) < 0.0004) u = target;
    speed = mix(speed, Math.abs(u - before) / Math.max(dt, 0.001), 0.15);
    if (intro < 1) intro = Math.min(1, intro + (dt / 4.9) * (target > 0.12 ? 4 : 1));
    mouse.lerp(mouseTarget, 1 - Math.exp(-dt * 4.5));
    pointer += (pointerTarget - pointer) * (1 - Math.exp(-dt * 6));
    if (day !== dayTarget) {
      // A steady turn, in step with the sky behind the page
      day = dayTarget > day ? Math.min(dayTarget, day + real / 2.4) : Math.max(dayTarget, day - real / 2.4);
      // Shadows swing with the light, but every third frame is plenty
      if (++turnFrames % 3 === 0 || day === dayTarget) shadowFrames = 1;
    }
    compose(dt);
    o.onFrame({ u, intro, tall: camera.aspect < 0.95, locate });
  }

  function tick(now: number) {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    const ms = last ? now - last : 16;
    last = now;
    step(Math.min(ms, 60) / 1000, Math.min(ms, 250) / 1000);
    // Drop resolution if the device can't keep up (ignore long pauses)
    if (ms < 250) {
      slow = mix(slow || ms, ms, 0.05);
      if (++frames > 60 && slow > 23 && pixelRatio > 0.8) {
        pixelRatio = ratios[current] = Math.max(0.8, pixelRatio * 0.86);
        applySize();
        frames = 0;
        slow = 0;
      } else if (frames > 300 && slow < 17.6 && raises > 0 && pixelRatio < fullRatio) {
        // The slowdown has passed (another app was busy, say): try a sharper picture again.
        raises--;
        pixelRatio = ratios[current] = Math.min(fullRatio, pixelRatio * 1.16);
        applySize();
        frames = 0;
        slow = 0;
      }
    }
  }

  /* ---- Pointer ---- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pick = (e: { clientX: number; clientY: number }): Target | null => {
    if (u < roomStart + 0.5 || u > beat('exit').start + 0.1) return null;
    const r = o.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(room.clickable, true)[0];
    let n: THREE.Object3D | null = hit?.object ?? null;
    while (n && !n.userData.target) n = n.parent;
    return (n?.userData.target as Target) ?? null;
  };
  let lastPick = 0;
  const onMove = (e: PointerEvent) => {
    const r = o.canvas.getBoundingClientRect();
    if (e.pointerType === 'mouse') mouseTarget.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointerTarget = e.pointerType === 'mouse' ? 1 : 0;
    if (e.pointerType === 'mouse' && e.timeStamp - lastPick > 60 && e.target === o.canvas) {
      lastPick = e.timeStamp;
      o.canvas.style.cursor = pick(e) ? 'pointer' : '';
    }
  };
  const onLeave = () => {
    pointerTarget = 0;
  };
  const onClick = (e: MouseEvent) => {
    const t = pick(e);
    if (t) o.onSelect(t);
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    o.onLost();
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onLeave);
  o.canvas.addEventListener('click', onClick);
  o.canvas.addEventListener('webglcontextlost', onLost);

  const engine = {
    play() {
      if (running) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(tick);
    },
    pause() {
      running = false;
      cancelAnimationFrame(raf);
    },
    setDay(v: boolean) {
      dayTarget = v ? 1 : 0;
    },
    pull() {
      room.pull(time);
    },
    /** Jump to the scroll position without travelling through the scenes in between. */
    snap() {
      u = o.getTarget();
      glide = null;
    },
    /** Like snap, but inside the room the camera flies straight there. */
    flyTo() {
      const next = o.getTarget();
      if (u > roomStart + 0.3 && next > roomStart) glide = { at: time, pos: camera.position.clone(), rot: camera.quaternion.clone(), shift };
      u = next;
    },
    /** For tests: advance by hand and draw one frame. */
    debug(at: number, introAt = 1, t = 8, isDay?: boolean) {
      const g = o.getTarget;
      o.getTarget = () => at;
      u = at;
      intro = introAt;
      time = t;
      if (isDay !== undefined) day = dayTarget = isDay ? 1 : 0;
      shadowFrames = 2;
      step(0);
      o.getTarget = g;
    },
    info: () => ({ ...renderer.info.render, pixelRatio, ms: slow, low: q.low }),
    /** Development only: see bake-shading.ts. */
    async bakeShading() {
      if (process.env.NODE_ENV === 'production') return null;
      const { bakeShading } = await import('./bake-shading');
      const data = await bakeShading(room.shading.still);
      room.shading.apply(data);
      shadowFrames = 2;
      return data;
    },
    /** For profiling in development. */
    parts: { renderer, composer, bloom, rooms: room.scene, lands: land.scene },
    dispose() {
      engine.pause();
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      o.canvas.removeEventListener('click', onClick);
      o.canvas.removeEventListener('webglcontextlost', onLost);
      for (const s of [space.scene, land.scene, room.scene])
        s.traverse((n) => {
          const m = n as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
          mats.forEach((k) => {
            const map = (k as THREE.MeshStandardMaterial).map;
            map?.dispose();
            k.dispose();
          });
        });
      disposables.forEach((d) => d.dispose());
    },
  };
  return engine;
}

export type Engine = NonNullable<Awaited<ReturnType<typeof createEngine>>>;
