import * as THREE from 'three';
import { filmName } from '@/content/film';
import { ease, local, mix, smooth } from '../timeline';
import type { Quality } from './quality';

const EARTH_RADIUS = 10;
const EARTH_CENTRE = new THREE.Vector3(0, -11.1, -7);
/** Tooq, Mastuj — where the camera is heading. */
const HOME = { lat: 36.28, lon: 72.52 };

function latLon(lat: number, lon: number) {
  const phi = THREE.MathUtils.degToRad(lat);
  const lam = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(phi) * Math.sin(lam), Math.sin(phi), Math.cos(phi) * Math.cos(lam));
}

const earthVertex = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vLocal = normalize(position);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const earthFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uReveal, uWarm;
  uniform vec3 uSun;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  float hash(vec3 p) { p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }

  void main() {
    vec3 n = normalize(vLocal);
    vec2 uv = vec2(atan(n.x, n.z) / 6.2831853 + .5, asin(clamp(n.y, -1., 1.)) / 3.1415926 + .5);
    vec3 data = texture2D(uMap, uv).rgb;
    float land = smoothstep(.35, .65, data.r);
    float coast = smoothstep(.0, .5, data.b) * (1.0 - land);

    vec3 view = normalize(cameraPosition - vWorld);
    float facing = max(dot(vNormalW, view), 0.0);
    float sun = smoothstep(-.35, .9, dot(vNormalW, uSun));

    float relief = fbm(n * 26.0);
    float ridges = 1.0 - abs(fbm(n * 60.0) * 2.0 - 1.0);
    vec3 ocean = mix(vec3(.004, .012, .035), vec3(.01, .045, .11), coast * .9 + .25 * sun);
    vec3 ground = mix(vec3(.012, .03, .065), vec3(.05, .085, .15), relief * relief * 1.6);
    ground += vec3(.03, .05, .09) * pow(ridges, 3.0) * relief * .5;
    vec3 col = mix(ocean, ground, land) * (.5 + .75 * sun);

    // City lights: real positions, with a little flicker so they feel alive.
    float flick = .85 + .15 * sin(uTime * 1.7 + hash(floor(n * 220.0)) * 40.0);
    float grain = .55 + .9 * noise(n * 420.0);
    float city = data.g * flick * grain * uReveal;
    col += vec3(1.0, .58, .24) * city * 1.15 + vec3(1.0, .86, .62) * pow(city, 3.0) * 2.1;

    // High cloud
    float cloud = smoothstep(.52, .82, fbm(n * 6.0 + vec3(uTime * .006, 0., 0.)));
    col = mix(col, vec3(.09, .15, .28) * (.3 + sun), cloud * .3);

    // Atmosphere on the limb
    float rim = pow(1.0 - facing, 3.2);
    vec3 air = mix(vec3(.1, .38, 1.), vec3(.55, .48, .8), uWarm * sun);
    col += air * rim * (.45 + 1.2 * sun);
    // Sunrise spilling over the edge nearest the sun
    float near = pow(max(dot(vNormalW, normalize(vec3(.55, .62, -.1))), 0.), 5.);
    col += vec3(1., .5, .22) * uWarm * (near * .28 * (land * .7 + .5) + near * rim * 1.7);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const haloFragment = /* glsl */ `
  uniform vec3 uSun;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec3 view = normalize(cameraPosition - vWorld);
    float d = max(dot(-vNormalW, view), 0.0);
    float a = pow(smoothstep(0.0, .46, d), 2.6);
    float sun = smoothstep(-.5, .9, dot(vNormalW, uSun));
    gl_FragColor = vec4(mix(vec3(.05, .22, .8), vec3(.3, .66, 1.0), sun) * (.35 + 1.25 * sun), a * .85);
  }
`;

const nameVertex = /* glsl */ `
  attribute vec3 aGalaxy;
  attribute vec3 aText;
  attribute vec3 aDir;
  attribute float aSeed;
  uniform float uTime, uForm, uBurst, uBoom, uPixel, uScale, uSize;
  uniform vec2 uMouse;
  uniform float uMouseOn;
  uniform float uSolid;
  varying float vSeed, vAlpha, vHeat, vGal, vForm;

  void main() {
    vSeed = aSeed;
    // Galaxy: a spinning disc that explodes out of one point.
    float ang = uTime * .22 / (.35 + length(aGalaxy.xz) * .22);
    float c = cos(ang), s = sin(ang);
    vec3 g = vec3(aGalaxy.x * c - aGalaxy.z * s, aGalaxy.y, aGalaxy.x * s + aGalaxy.z * c);
    float boom = 1.0 - pow(1.0 - clamp(uBoom * 1.25 - aSeed * .25, 0., 1.), 4.0);
    g *= boom;
    // Tilt the disc towards the viewer.
    float tx = .95; g = vec3(g.x, g.y * cos(tx) + g.z * sin(tx), -g.y * sin(tx) + g.z * cos(tx));
    g.xy = mat2(.94, .34, -.34, .94) * g.xy;

    vec3 t = aText * uScale;
    vec2 d = t.xy - uMouse;
    float r = length(d) + .0001;
    float push = exp(-r * r * 2.6) * uMouseOn;
    vHeat = push;
    vGal = length(aGalaxy.xz);
    t.xy += d / r * push * .62;
    t.z += push * (aSeed - .3) * 1.5;
    t += .012 * vec3(sin(uTime * 1.3 + aSeed * 50.), cos(uTime * 1.1 + aSeed * 70.), 0.);

    float f = clamp(uForm * 1.45 - aSeed * .45, 0., 1.);
    f = f * f * (3. - 2. * f);
    vec3 swirl = vec3(sin(f * 3.14 + aSeed * 6.), cos(f * 3.14 + aSeed * 9.), 0.) * (1. - f) * f * 2.4;
    vec3 p = mix(g, t, f) + swirl;

    // Burst: letters break and stream past the camera.
    float b = clamp(uBurst * 1.35 - aSeed * .35, 0., 1.);
    float bb = b * b;
    p += vec3(aDir.xy * bb * 7.5 + t.xy * bb * 1.3, aDir.z * bb * 13.0);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = uSize * mix(1.0, .72, f) * (.55 + aSeed * .9) * (1. + b * 1.8 + push);
    gl_PointSize = clamp(size * uPixel / max(-mv.z, .2), 1.0, 80.0);
    vForm = f;
    vAlpha = smoothstep(.0, .12, uBoom) * (1. - smoothstep(.5, 1., b)) * mix(.85, .9, f) * mix(1., .5, smoothstep(0., .5, b));
    // Once the solid letters are in, only the disturbed particles stay bright.
    vAlpha *= mix(1., clamp(push * 2.2, .05, 1.), uSolid);
  }
`;

const nameFragment = /* glsl */ `
  varying float vSeed, vAlpha, vHeat, vGal, vForm;
  void main() {
    vec2 q = gl_PointCoord - .5;
    float a = smoothstep(.5, .08, length(q));
    vec3 warm = mix(vec3(1., .93, .8), vec3(1., .56, .28), step(.8, vSeed));
    vec3 col = mix(warm, vec3(.5, .82, 1.), step(.93, vSeed));
    // Galaxy colours: warm heart, blue rim
    vec3 gal = mix(vec3(1., .66, .36), mix(vec3(.72, .8, 1.), vec3(.3, .55, 1.), fract(vSeed * 7.)), smoothstep(.6, 4.6, vGal));
    col = mix(mix(gal * 1.35, col, .12), col, vForm);
    col = mix(col, vec3(1., .5, .2), clamp(vHeat * 1.4, 0., 1.));
    gl_FragColor = vec4(col, a * vAlpha);
  }
`;

interface TextData {
  positions: Float32Array;
  texture: THREE.CanvasTexture;
  width: number;
  height: number;
}

/** Draws the name to a canvas, then samples the letters so particles and solid text line up exactly. */
function sampleText(lines: string[], count: number, family: string): TextData {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  const size = 300;
  const font = `800 ${size}px ${family}`;
  ctx.font = font;
  ctx.letterSpacing = '-12px';
  const w = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + 60;
  const lh = size * 0.84;
  const h = Math.ceil(lh * lines.length + size * 0.28);
  cv.width = w;
  cv.height = h;
  ctx.font = font;
  ctx.letterSpacing = '-12px';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  lines.forEach((l, i) => ctx.fillText(l, w / 2, size * 0.82 + i * lh));

  const data = ctx.getImageData(0, 0, w, h).data;
  const hits: number[] = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (data[(y * w + x) * 4 + 3] > 140) hits.push(x, y);
  const positions = new Float32Array(count * 3);
  const n = hits.length / 2;
  for (let i = 0; i < count; i++) {
    const k = Math.floor(Math.random() * n) * 2;
    positions[i * 3] = (hits[k] + Math.random() * 2 - w / 2) / size;
    positions[i * 3 + 1] = -(hits[k + 1] + Math.random() * 2 - h / 2) / size;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 0.05;
  }
  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { positions, texture, width: w / size, height: h / size };
}

export function createSpace(earthMap: THREE.Texture, q: Quality, fontFamily: string) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#03050c');
  const sun = new THREE.Vector3(0.62, 0.5, -0.62).normalize();

  /* Stars */
  const starCount = q.low ? 900 : 2200;
  const sp = new Float32Array(starCount * 3);
  const ss = new Float32Array(starCount);
  const v = new THREE.Vector3();
  for (let i = 0; i < starCount; i++) {
    v.randomDirection().multiplyScalar(70 + Math.random() * 40);
    v.toArray(sp, i * 3);
    ss[i] = Math.random();
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  starGeo.setAttribute('aSeed', new THREE.BufferAttribute(ss, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime, uPixel; varying float vA; varying float vS;
      void main() {
        vS = aSeed; vA = .35 + .65 * pow(aSeed, 3.) * (.75 + .25 * sin(uTime * (1. + aSeed * 2.) + aSeed * 90.));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_PointSize = (1.1 + pow(aSeed, 8.) * 2.6) * uPixel / 1000.;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying float vS;
      void main() { float a = smoothstep(.5, .1, length(gl_PointCoord - .5)); gl_FragColor = vec4(mix(vec3(.75,.85,1.), vec3(1.,.85,.7), step(.7, fract(vS * 13.))), a * vA); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  /* Earth, turned so that Chitral faces the camera's flight path */
  const earthUniforms = { uMap: { value: earthMap }, uTime: { value: 0 }, uReveal: { value: 1 }, uSun: { value: sun }, uWarm: { value: 0 } };
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS, 128, 96),
    new THREE.ShaderMaterial({ uniforms: earthUniforms, vertexShader: earthVertex, fragmentShader: earthFragment }),
  );
  earth.position.copy(EARTH_CENTRE);
  const homeLocal = latLon(HOME.lat, HOME.lon);
  const northLocal = new THREE.Vector3(0, 1, 0).addScaledVector(homeLocal, -homeLocal.y).normalize();
  const homeDir = new THREE.Vector3(0.1, 0.83, 0.56).normalize();
  const northDir = new THREE.Vector3(-0.12, 0.5, -1);
  northDir.addScaledVector(homeDir, -homeDir.dot(northDir)).normalize();
  const basis = (up: THREE.Vector3, north: THREE.Vector3) =>
    new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(north, up).normalize(), up, north);
  earth.quaternion.setFromRotationMatrix(basis(homeDir, northDir).multiply(basis(homeLocal, northLocal).invert()));
  scene.add(earth);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS * 1.06, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { uSun: { value: sun } },
      vertexShader: earthVertex,
      fragmentShader: haloFragment,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.position.copy(EARTH_CENTRE);
  scene.add(halo);

  /* Light theme: the sun clears the edge of the world. Dark theme: the moon does. */
  const body = (size: number, fragment: string) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.ShaderMaterial({
        uniforms: { uUp: { value: 0 } },
        vertexShader: `varying vec2 vP; void main(){ vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    scene.add(m);
    return m;
  };
  const sunDisc = body(
    26,
    `uniform float uUp; varying vec2 vP; void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
      float rays = .5 + .5 * sin(a * 9. + 1.) * sin(a * 14.);
      vec3 c = vec3(14., 11., 7.5) * smoothstep(.046, .036, r) + vec3(1., .6, .28) * (exp(-r * 11.) * 1.5 + exp(-r * 4.) * .17) + vec3(1., .5, .2) * rays * exp(-r * 5.5) * .25;
      gl_FragColor = vec4(c * uUp * smoothstep(1., .6, r), 1.); }`,
  );
  const moonDisc = body(
    9,
    `uniform float uUp; varying vec2 vP;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ float r = length(vP); vec2 q = vP * 5.; float R = .17;
        float seas = smoothstep(.42, .7, n(q * 2.6 + 3.) * .6 + n(q * 6. + 9.) * .3 + n(q * 15.) * .12);
        float spots = pow(n(q * 22.), 5.) * .5;
        float shade = sqrt(max(0., 1. - pow(r / R, 2.)));
        vec3 c = vec3(1.12, 1.14, 1.2) * (1. - seas * .42 + spots) * (.35 + .75 * shade) * smoothstep(R, R - .006, r);
        c += vec3(.36, .5, 1.) * (exp(-max(r - R, 0.) * 11.) * .2 + exp(-r * 3.) * .06) * step(R - .01, r);
        gl_FragColor = vec4(c * uUp * smoothstep(1., .6, r), 1.); }`,
  );

  /* Beacon over home */
  const homePoint = EARTH_CENTRE.clone().addScaledVector(homeDir, EARTH_RADIUS * 1.002);
  const beacon = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOn: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uOn; varying vec2 vUv;
        void main() {
          float r = length(vUv) * 2.;
          float core = exp(-r * r * 260.) * 3.2 + exp(-r * r * 34.) * .5;
          float k = fract(uTime * .45);
          float ring = smoothstep(.035, .0, abs(r - k)) * (1. - k) * .9;
          float a = (core + ring) * uOn;
          gl_FragColor = vec4(vec3(1., .56, .26) * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  beacon.position.copy(homePoint);
  beacon.lookAt(homePoint.clone().add(homeDir));
  scene.add(beacon);

  /* Name */
  const count = q.low ? 12000 : 34000;
  const geo = new THREE.BufferGeometry();
  const galaxy = new Float32Array(count * 3);
  const dirs = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const arm = (i % 3) * ((Math.PI * 2) / 3);
    const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;
    const core = Math.random() < 0.24;
    const rad = core ? Math.abs(gauss()) * 1.7 : 0.5 + Math.pow(Math.random(), 0.8) * 7;
    const a = core ? Math.random() * 6.283 : arm + rad * 0.66 + gauss() * (Math.random() < 0.2 ? 2.6 : 0.95);
    galaxy[i * 3] = Math.cos(a) * rad;
    galaxy[i * 3 + 1] = gauss() * 1.1 * Math.exp(-rad * 0.3);
    galaxy[i * 3 + 2] = Math.sin(a) * rad;
    v.randomDirection();
    dirs[i * 3] = v.x;
    dirs[i * 3 + 1] = v.y;
    dirs[i * 3 + 2] = 0.25 + Math.random() * 0.9;
    seeds[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(galaxy, 3));
  geo.setAttribute('aGalaxy', new THREE.BufferAttribute(galaxy, 3));
  geo.setAttribute('aDir', new THREE.BufferAttribute(dirs, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const textAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  geo.setAttribute('aText', textAttr);

  const nameMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uForm: { value: 0 },
      uBurst: { value: 0 },
      uBoom: { value: 0 },
      uPixel: { value: 1 },
      uScale: { value: 1 },
      uSize: { value: q.low ? 0.034 : 0.022 },
      uMouse: { value: new THREE.Vector2(99, 99) },
      uMouseOn: { value: 0 },
      uSolid: { value: 0 },
    },
    vertexShader: nameVertex,
    fragmentShader: nameFragment,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const name = new THREE.Points(geo, nameMat);
  name.frustumCulled = false;
  name.renderOrder = 5;
  const nameGroup = new THREE.Group();
  nameGroup.add(name);
  scene.add(nameGroup);

  const solidMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: null }, uOpacity: { value: 0 }, uMouse: nameMat.uniforms.uMouse, uMouseOn: nameMat.uniforms.uMouseOn },
    vertexShader: `varying vec2 vUv, vP; void main(){ vUv = uv; vP = (modelMatrix * vec4(position, 1.)).xy - modelMatrix[3].xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uOpacity, uMouseOn; uniform vec2 uMouse; varying vec2 vUv, vP;
      void main() {
        float r = length(vP - uMouse);
        float a = texture2D(uMap, vUv).a * uOpacity * (1. - uMouseOn * smoothstep(1.05, .35, r));
        gl_FragColor = vec4(mix(vec3(.88, .81, .7), vec3(.66, .57, .47), smoothstep(.62, .2, vUv.y)), a);
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const solid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), solidMat);
  solid.renderOrder = 4;
  nameGroup.add(solid);

  let text: TextData | null = null;
  let tall: boolean | null = null;

  function layout(aspect: number) {
    const nextTall = aspect < 0.95;
    if (nextTall !== tall) {
      tall = nextTall;
      text?.texture.dispose();
      text = sampleText(nextTall ? filmName.tall : filmName.wide, count, fontFamily);
      textAttr.copyArray(text.positions);
      textAttr.needsUpdate = true;
      solidMat.uniforms.uMap.value = text.texture;
    }
    // Visible width at the plane of the name (camera at z = 10, fov 40).
    const visible = 2 * Math.tan(THREE.MathUtils.degToRad(20)) * 10 * aspect;
    const scale = Math.min((visible * (nextTall ? 0.86 : 0.84)) / text!.width, 2.6);
    nameMat.uniforms.uScale.value = scale;
    solid.scale.set(text!.width * scale, text!.height * scale, 1);
    nameGroup.position.y = nextTall ? 1.05 : 0.72;
  }

  const camFrom = new THREE.Vector3(0, 0, 10);
  const camPath = new THREE.Vector3(0, 1.35, 10.4);
  const camEnd = EARTH_CENTRE.clone().addScaledVector(homeDir, EARTH_RADIUS * 1.045);
  const camMid = EARTH_CENTRE.clone().addScaledVector(homeDir, EARTH_RADIUS * 1.85).add(new THREE.Vector3(0, 0, 2));
  const look = new THREE.Vector3();
  const lookHero = new THREE.Vector3(0, 0, 0);
  const lookPath = new THREE.Vector3(0, 2.5, 0);

  return {
    scene,
    layout,
    setPixel(px: number) {
      nameMat.uniforms.uPixel.value = px;
      starMat.uniforms.uPixel.value = px;
    },
    /**
     * @param u film position, @param t seconds, @param intro 0–1 opening animation
     * @param mouse pointer in normalised device coordinates
     */
    update(camera: THREE.PerspectiveCamera, u: number, t: number, intro: number, mouse: THREE.Vector2, pointerOn: number, light = 0) {
      const hero = local('hero', u);
      const path = local('path', u);
      const fall = local('descent', u);

      const un = nameMat.uniforms;
      un.uTime.value = t;
      un.uBoom.value = smooth(0, 0.42, intro);
      un.uForm.value = smooth(0.4, 0.92, intro);
      const burst = smooth(0.18, 1, hero) * 0.72 + smooth(0, 0.28, path) * 0.28;
      un.uBurst.value = burst;
      name.visible = burst < 0.999;
      un.uSolid.value = solidMat.uniforms.uOpacity.value = smooth(0.86, 1, intro) * (1 - smooth(0.06, 0.3, hero));
      solid.scale.z = 1;
      solid.position.z = smooth(0.06, 0.4, hero) * 0.9;

      const halfH = Math.tan(THREE.MathUtils.degToRad(20)) * 10;
      un.uMouse.value.set(mouse.x * halfH * camera.aspect, mouse.y * halfH - nameGroup.position.y);
      un.uMouseOn.value = pointerOn * smooth(0.9, 1, intro) * (1 - smooth(0.05, 0.4, hero));
      // Let the particles show through where the pointer breaks the solid letters.
      const earthIn = smooth(0.55, 1, intro);
      earth.visible = halo.visible = earthIn > 0.001;
      const rise = (1 - earthIn) * -3.2;
      earth.position.y = halo.position.y = EARTH_CENTRE.y + rise;
      earthUniforms.uTime.value = t;
      earthUniforms.uReveal.value = smooth(0.7, 1, intro);
      starMat.uniforms.uTime.value = t;
      stars.rotation.y = t * 0.004;
      // The two trade places behind the limb
      const up = smooth(0.62, 1, intro);
      const sunUp = smooth(0.35, 1, light) * up;
      const moonUp = smooth(0.35, 1, 1 - light) * up;
      const sink = smooth(0, 0.6, path) * 1.2;
      sunDisc.position.set(mix(6.6, 5.3, sunUp), mix(-5.4, -0.75, sunUp) - sink, -13);
      (sunDisc.material as THREE.ShaderMaterial).uniforms.uUp.value = smooth(0, 0.5, sunUp) * (1 - smooth(0.1, 0.5, fall));
      const narrow = Math.min(1, camera.aspect / 1.6);
      moonDisc.position.set(mix(8.4, 7.2, moonUp) * narrow, mix(-5, 5.1, moonUp) - sink * 0.4, -13);
      (moonDisc.material as THREE.ShaderMaterial).uniforms.uUp.value = smooth(0, 0.5, moonUp) * (1 - smooth(0.1, 0.5, fall));
      earthUniforms.uWarm.value = light;
      const bu = (beacon.material as THREE.ShaderMaterial).uniforms;
      bu.uTime.value = t;
      bu.uOn.value = smooth(0.9, 1, intro) * (0.55 + 0.45 * smooth(0.3, 1, path)) * (1 - smooth(0.6, 0.9, fall));
      beacon.scale.setScalar(mix(1, 0.5, smooth(0, 0.7, fall)));

      // Camera: hold → rise for the constellation → dive towards Chitral
      const a = smooth(0.2, 1, hero * 0.6 + path * 0.4);
      camera.position.lerpVectors(camFrom, camPath, a);
      look.lerpVectors(lookHero, lookPath, a);
      if (fall > 0) {
        const d = ease(fall);
        const p = camera.position.clone();
        camera.position
          .copy(p)
          .multiplyScalar((1 - d) * (1 - d))
          .addScaledVector(camMid, 2 * (1 - d) * d)
          .addScaledVector(camEnd, d * d);
        look.lerp(homePoint, smooth(0, 0.55, fall));
      }
      camera.position.x += mouse.x * 0.16 * (1 - fall);
      camera.position.y += mouse.y * 0.1 * (1 - fall);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
    },
  };
}

export type Space = ReturnType<typeof createSpace>;
