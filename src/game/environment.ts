import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { CampusWorld } from './world/world.js';

export type Weather = 'sunny' | 'cloudy' | 'rain' | 'dusk';

export const WEATHER_LABEL: Record<Weather, string> = { sunny: '☀️ 晴天', cloudy: '☁️ 陰天', rain: '🌧️ 下雨', dusk: '🌇 傍晚' };

export interface ColorGradeConfig {
  contrast: number;
  saturation: number;
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
}

export interface CampusEnvironment {
  update: (x: number, z: number, camera: THREE.Camera, dt: number) => void;
  /** 鏡頭到人物的距離；擋在中間的樹葉會變成網點透明 */
  setViewDistance: (d: number) => void;
  setWeather: (w: Weather) => void;
  getWeather: () => Weather;
  getQualityLevel: () => number;
  getColorGrade: () => ColorGradeConfig;
  getSunDirection: () => THREE.Vector3;
  getDuskGlow: () => number;
}

// 天空著色器與日光共用同一個方向，換天氣時一起改
const SUN_DIR = new THREE.Vector3();
const HIGH_SUN = [0.45, 0.8, 0.5] as const;

const LOOK: Record<Weather, {
  dir: readonly [number, number, number]; top: string; hor: string; cloud: readonly [number, number, number]; cover: number; glow: number; sun: number; sunColor: string;
  hemi: number; hemiSky: string; hemiGround: string; env: number; near: number; far: number; wet: number; lit: number; exposure: number; dust: number; sss: number;
  grade: ColorGradeConfig;
}> = {
  // 晴天：主要由真實 CC0 puresky HDRI 提供天光，壓低 hemi 避免雙重補光洗平陰影
  sunny: {
    dir: HIGH_SUN, top: '#1e6fd9', hor: '#bddcf2', cloud: [1.85, 1.85, 1.85], cover: 0, glow: 1, sun: 3.9, sunColor: '#ffefd6',
    hemi: 0.42, hemiSky: '#c7dcf7', hemiGround: '#8a8070', env: 0.62, near: 260, far: 980, wet: 0, lit: 0,
    exposure: 0.9, dust: 0.42, sss: 0.48,
    grade: { contrast: 1.09, saturation: 1.04, shadowTint: [0.95, 0.97, 1.04], highlightTint: [1.03, 1.01, 0.97] },
  },
  cloudy: {
    dir: HIGH_SUN, top: '#8d9cab', hor: '#cfd7dd', cloud: [1.02, 1.02, 1.02], cover: 0.62, glow: 0.05, sun: 1.05, sunColor: '#f1f4f8',
    hemi: 0.95, hemiSky: '#e6ecf2', hemiGround: '#9c9890', env: 0.56, near: 180, far: 820, wet: 0, lit: 0,
    exposure: 0.89, dust: 0, sss: 0,
    grade: { contrast: 1.06, saturation: 0.96, shadowTint: [0.97, 0.99, 1.03], highlightTint: [1.0, 1.0, 1.0] },
  },
  rain: {
    dir: HIGH_SUN, top: '#6b7884', hor: '#aeb8c0', cloud: [0.72, 0.72, 0.72], cover: 0.8, glow: 0, sun: 0.5, sunColor: '#e4ebf2',
    hemi: 0.88, hemiSky: '#d7e0e8', hemiGround: '#858380', env: 0.52, near: 60, far: 520, wet: 1, lit: 0.25,
    exposure: 0.85, dust: 0, sss: 0,
    grade: { contrast: 1.09, saturation: 0.92, shadowTint: [0.93, 0.98, 1.06], highlightTint: [0.98, 1.0, 1.02] },
  },
  dusk: {
    dir: [-0.86, 0.3, 0.32], top: '#3f5f9c', hor: '#f0b88f', cloud: [1.5, 1.02, 0.8], cover: 0.12, glow: 0.8, sun: 2.75, sunColor: '#ffae6b',
    hemi: 0.35, hemiSky: '#a8b5df', hemiGround: '#8c7565', env: 0.44, near: 240, far: 900, wet: 0, lit: 0.95,
    exposure: 0.88, dust: 0.78, sss: 0.54,
    grade: { contrast: 1.12, saturation: 1.08, shadowTint: [0.93, 0.95, 1.08], highlightTint: [1.06, 1.0, 0.93] },
  },
};

function buildSky(): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const uniforms = {
    top: { value: new THREE.Color() },
    hor: { value: new THREE.Color() },
    sun: { value: SUN_DIR },
    cloud: { value: new THREE.Vector3() },
    cover: { value: 0 },
    glow: { value: 1 },
    time: { value: 0 },
  };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1000, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
      uniforms,
      vertexShader:
        'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `precision highp float;
varying vec3 v; uniform vec3 top, hor, sun, cloud; uniform float cover, glow, time;
// 平滑三角波雲層雜訊：完全避免低精度 fract(sin(...)*43758.5) 造成天空矩形閃爍與條紋
float wave(vec2 p){
  return sin(p.x + sin(p.y * 0.87 + 1.3)) * cos(p.y - sin(p.x * 0.79 - 0.7));
}
float fb(vec2 p){
  float s = 0.5, a = 0.25;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 6; i++) {
    s += a * wave(p);
    p = rot * p * 2.03 + vec2(3.1, 1.7);
    a *= 0.56;
  }
  return clamp(s, 0.0, 1.0);
}
void main(){
  vec3 d = normalize(v); float y = max(d.y, 0.); vec3 c = mix(hor, top, pow(y, .5));
  float s = max(dot(d, sun), 0.); c += vec3(1., .95, .85) * (pow(s, 900.) * 6. + pow(s, 14.) * .18) * glow;
  if (d.y > .02) {
    vec2 q = d.xz / (d.y + .34) * 1.35 + vec2(2. + time * .004, 7.);
    float zenithFade = smoothstep(.95, .48, d.y);
    float horizonFade = smoothstep(.02, .25, d.y);
    float f = fb(q);
    float k = smoothstep(.52 - cover * .42, .80 - cover * .25, f) * horizonFade * zenithFade;
    float shade = 1. - .24 * smoothstep(.52, .90, fb(q + sun.xz * .18));
    c = mix(c, cloud * shade, k * .76);
  }
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  mesh.renderOrder = -200;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

const RAIN_BOX = new THREE.Vector3(34, 18, 34);

/** 雨絲：固定數量的線段，在著色器裡繞著鏡頭循環落下，不必每格更新頂點 */
function buildRain(count: number) {
  const seed = new Float32Array(count * 6);
  const tip = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const p = [Math.random(), Math.random(), Math.random()];
    seed.set([...p, ...p], i * 6);
    tip.set([0, 0.5 + Math.random() * 0.5], i * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  geo.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
  const uniforms = {
    time: { value: 0 },
    box: { value: RAIN_BOX },
    cam: { value: new THREE.Vector3() },
    clearing: { value: 0 },
  };
  const mesh = new THREE.LineSegments(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `attribute float tip; uniform float time, clearing; uniform vec3 box, cam; varying float a;
void main(){
  vec3 fall = vec3(1.3, -15., .5), p = position * box + fall * time * (.85 + position.x * .3);
  p = mod(p - cam, box) - box * .5 + cam;
  float r = length(p.xz - cam.xz);
  a = smoothstep(17., 8., r) * smoothstep(.6, 1.8, r) * step(clearing, r) * step(0., p.y) * (1. - tip * .7);
  gl_Position = projectionMatrix * viewMatrix * vec4(p - normalize(fall) * tip * .75, 1.);
}`,
      fragmentShader: 'varying float a; void main(){ if (a < .01) discard; gl_FragColor = vec4(.86, .91, .96, a * .6); }',
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 50;
  mesh.visible = false;
  return { mesh, uniforms };
}

/** 晴天與傍晚漂浮的微塵／花粉粒子：著色器循環位移，幾乎不佔 CPU */
function buildDustMotes(count: number) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = Math.random();
    pos[i * 3 + 1] = Math.random();
    pos[i * 3 + 2] = Math.random();
    seed[i] = Math.random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const uniforms = {
    time: { value: 0 },
    cam: { value: new THREE.Vector3() },
    opacity: { value: 0.55 },
    tint: { value: new THREE.Color('#fff5d6') },
  };
  const mesh = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms,
      vertexShader: `attribute float aSeed; uniform float time; uniform vec3 cam; varying float vAlpha;
void main(){
  vec3 box = vec3(32., 10., 32.);
  vec3 p = position * box;
  p.x += sin(time * .35 + aSeed) * 1.4;
  p.y += sin(time * .25 + aSeed * 1.7) * .8 + time * .12;
  p.z += cos(time * .3 + aSeed * 1.3) * 1.4;
  p = mod(p - cam, box) - box * .5 + cam;
  float r = length(p.xz - cam.xz);
  vAlpha = smoothstep(16., 5., r) * step(0.4, p.y) * (.55 + .45 * sin(time * 1.8 + aSeed * 3.));
  gl_PointSize = clamp(24. / max(1., length(p - cam)), 2., 5.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
      fragmentShader: `uniform float opacity; uniform vec3 tint; varying float vAlpha;
void main(){
  float d = length(gl_PointCoord - .5);
  if (d > .5) discard;
  float a = smoothstep(.5, .08, d) * vAlpha * opacity;
  gl_FragColor = vec4(tint, a);
}`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 40;
  return { mesh, uniforms };
}

/** 輕量假體積光束：放在戶外開闊門廊與樹冠之間，避免穿牆，自動降畫質時關閉 */
function waterShader(puddle: boolean) {
  return {
    name: puddle ? 'PuddleShader' : 'PondShader',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vRef; varying vec3 vW; varying vec2 vP;
void main(){ vRef = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz; vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec4 vRef; varying vec3 vW; varying vec2 vP;
void main(){
  vec2 rip = vec2(sin(vW.x * 5.1 + vW.z * 2.3), cos(vW.z * 4.7 - vW.x * 1.9)) * .0035;
  vec3 ref = texture2D(tDiffuse, vRef.xy / vRef.w + rip).rgb;
  float cosV = abs(normalize(cameraPosition - vW).y), f = .06 + .94 * pow(1. - cosV, 3.2);
  ${puddle
    ? 'float a = atan(vP.y, vP.x), edge = .72 + .13 * sin(a * 3. + 1.) + .08 * sin(a * 5. + 2.7), k = 1. - smoothstep(edge - .14, edge, length(vP)); gl_FragColor = vec4(ref * .9, k * (.18 + .62 * f));'
    : 'gl_FragColor = vec4(ref * vec3(.86, .94, .96), clamp(f * .8, .08, .7));'}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  };
}

/** 天空、日光、陰影與天氣。日光跟著玩家移動，讓近處陰影保持清楚。 */
export function buildEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer, world: CampusWorld): CampusEnvironment {
  const fog = new THREE.Fog('#bcdcf2', 260, 980);
  scene.fog = fog;
  const hemi = new THREE.HemisphereLight();
  scene.add(hemi);

  // 手機與平板維持 1024；電腦版直上 4096 銳利建築陰影（支援 ?quality=mobile / ?quality=pc 切換）
  const qTier = new URLSearchParams(window.location.search).get('quality');
  const touch = qTier === 'mobile' ? true : qTier === 'pc' ? false : window.matchMedia('(pointer: coarse)').matches;
  if (touch) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

  const reach = 85;
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  const qsShadow = Number(new URLSearchParams(window.location.search).get('shadow'));
  const pcShadow = qsShadow === 2048 || qsShadow === 4096 ? qsShadow : 4096;
  sun.shadow.mapSize.setScalar(touch ? 1024 : pcShadow);
  // 陰影維持每三格重畫一次，微調柔和半徑與 bias 讓影子邊緣自然不鋸齒、不脫離牆腳
  renderer.shadowMap.autoUpdate = false;
  sun.shadow.bias = touch ? -0.00035 : -0.00028;
  sun.shadow.normalBias = touch ? 0.045 : 0.032;
  sun.shadow.radius = touch ? 2.6 : 1.9;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 20, far: 520 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);

  const sky = buildSky();
  sky.mesh.userData.noAO = true;
  scene.add(sky.mesh);
  const rain = buildRain(touch ? 700 : 2200);
  rain.mesh.userData.noAO = true;
  scene.add(rain.mesh);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dust = !touch && !calm ? buildDustMotes(110) : null;
  if (dust) {
    dust.mesh.userData.noAO = true;
    scene.add(dust.mesh);
  }
  // 少量飄落樹葉：手機減量（16 片），桌面 42 片，降畫質與減少動態時關閉；不遮擋招牌與路線光點
  const leafCount = calm ? 0 : touch ? 16 : 42;
  const leaves = leafCount > 0 ? (() => {
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 64;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(32, 32, 26, 12, 0.25, 0, Math.PI * 2);
    g.fill();
    const map = new THREE.CanvasTexture(cv);
    const geo = new THREE.PlaneGeometry(0.16, 0.16);
    const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.25, transparent: true, opacity: 0.88, depthWrite: false });
    const mesh = new THREE.InstancedMesh(geo, mat, leafCount);
    mesh.userData.noAO = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 35;
    const palette = [new THREE.Color('#7ca34b'), new THREE.Color('#a8ba56'), new THREE.Color('#c8a258'), new THREE.Color('#5d8c42')];
    const seeds = Array.from({ length: leafCount }, (_, i) => {
      mesh.setColorAt(i, palette[i % palette.length]);
      return {
        x: (Math.random() - 0.5) * 34,
        y: Math.random() * 14,
        z: (Math.random() - 0.5) * 34,
        speed: 0.45 + Math.random() * 0.55,
        sway: Math.random() * Math.PI * 2,
        freq: 0.8 + Math.random() * 0.9,
      };
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
    const dummy = new THREE.Object3D();
    return {
      mesh,
      update: (cam: THREE.Vector3, time: number, windScale: number) => {
        for (let i = 0; i < seeds.length; i++) {
          const s = seeds[i];
          const py = ((s.y - time * s.speed * windScale) % 14 + 14) % 14 + 0.2;
          const px = cam.x + (((s.x + Math.sin(time * s.freq + s.sway) * 1.6 + time * 0.35 * windScale) % 34 + 51) % 34 - 17);
          const pz = cam.z + (((s.z + Math.cos(time * s.freq * 0.8 + s.sway) * 1.4 + time * 0.15 * windScale) % 34 + 51) % 34 - 17);
          dummy.position.set(px, py, pz);
          dummy.rotation.set(time * 1.1 + s.sway, time * 0.8 + s.sway * 1.5, Math.sin(time * 1.6 + s.sway) * 0.9);
          dummy.scale.setScalar(0.85 + (i % 3) * 0.2);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      },
    };
  })() : null;
  // 平面反射（僅桌面且最高畫質）：水池照池子本身的形狀，雨天積水是不規則的軟邊水灘；倒影隨視角變淡，不像鏡子
  const reflectors: Array<{ mesh: Reflector; x: number; z: number; rainOnly: boolean }> = [];
  if (!touch) {
    const addReflector = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, puddle: boolean) => {
      const mesh = new Reflector(geometry, { clipBias: 0.004, textureWidth: 384, textureHeight: 384, multisample: 0, shader: waterShader(puddle) });
      const mat = mesh.material as THREE.ShaderMaterial;
      mat.transparent = true;
      mat.depthWrite = false;
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      mesh.userData.noAO = true;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    };
    for (const [x, z, r] of [[1, 15, 2.6], [-4, 33, 3], [0.5, 62, 2.8]]) {
      reflectors.push({ mesh: addReflector(new THREE.PlaneGeometry(r * 2, r * 2), x, 0.03, z, true), x, z, rainOnly: true });
    }
    const ponds: THREE.Mesh[] = [];
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.renderOrder < 0 && o.material instanceof THREE.MeshStandardMaterial && o.material.roughness < 0.15) ponds.push(o);
    });
    for (const pond of ponds) {
      const box = new THREE.Box3().setFromObject(pond);
      const c = box.getCenter(new THREE.Vector3());
      const geometry = pond.geometry.clone().translate(-c.x, 0, -c.z).rotateX(Math.PI / 2);
      reflectors.push({ mesh: addReflector(geometry, c.x, box.max.y + 0.02, c.z, false), x: c.x, z: c.z, rainOnly: false });
    }
  }

  // 地面材質（在 world.js 裡用負的 renderOrder 先畫），下雨時變深、變亮面
  const wetMats = new Map<THREE.MeshStandardMaterial, { color: THREE.Color; roughness: number }>();
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (o.renderOrder < 0 && m instanceof THREE.MeshStandardMaterial) wetMats.set(m, { color: m.color.clone(), roughness: m.roughness });
  });

  // 傍晚路燈下的光暈：不用真的燈光，一次畫完，手機也跑得動
  const glow = new THREE.InstancedMesh(
    new THREE.CircleGeometry(4.2, 28).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      vertexShader: 'varying vec2 q; void main(){ q = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 q; void main(){ float a = max(0., 1. - length(q)); gl_FragColor = vec4(1., .72, .4, a * a * .55); }',
    }),
    world.lamps.length,
  );
  const spot = new THREE.Matrix4();
  world.lamps.forEach(([x, z], i) => glow.setMatrixAt(i, spot.makeTranslation(x + 0.75, 0.05, z)));
  glow.userData.noAO = true;
  glow.frustumCulled = false;
  scene.add(glow);

  // 樹葉隨風輕輕擺動（依 prefers-reduced-motion 開關）；簡化次表面散射背光透光（與減少動態無關，置於光照計算內，乘上日光與陰影，陰天/雨天關閉）
  const wind = { value: 0 };
  const sssColor = { value: new THREE.Color('#c8e878') };
  const sssStrength = { value: 0.38 };
  const sunDirUniform = { value: SUN_DIR };
  const enableWind = !calm;
  const viewDist = { value: 7.5 };
  scene.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return;
    const m = o.material;
    if (!(m instanceof THREE.MeshStandardMaterial) || !m.alphaTest || m.userData.foliagePatched) return;
    m.userData.foliagePatched = true;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.wind = wind;
      shader.uniforms.viewDist = viewDist;
      shader.uniforms.sunDir = sunDirUniform;
      shader.uniforms.sssColor = sssColor;
      shader.uniforms.sssStrength = sssStrength;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float wind;\nvarying vec3 vSssView;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
#ifdef USE_INSTANCING
  ${enableWind ? `float gust = wind * 1.3 + instanceMatrix[3].x * .21 + instanceMatrix[3].z * .17;
  transformed.xz += vec2(sin(gust) + .4 * sin(gust * 2.7 + position.y * 9.), cos(gust * .8)) * .009 * position.y;` : ''}
#endif`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 sssWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  sssWp = instanceMatrix * sssWp;
#endif
vSssView = normalize(cameraPosition - (modelMatrix * sssWp).xyz);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSssView;\nuniform vec3 sunDir;\nuniform vec3 sssColor;\nuniform float sssStrength;\nuniform float viewDist;')
        .replace('#include <map_fragment>', `#include <map_fragment>
  {
    float vz = vViewPosition.z, off = length(vViewPosition.xy) / max(vz, .01);
    float hide = (1. - smoothstep(viewDist - .6, viewDist + .2, vz)) * (1. - smoothstep(.3, .62, off));
    hide = max(hide, 1. - smoothstep(.8, 2.2, vz));
    if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) < hide * .92) discard;
  }`)
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
if (sssStrength > 0.0) {
  float backLit = pow(clamp(dot(-vSssView, normalize(sunDir)), 0., 1.), 2.8);
  // 依直接光照亮度門檻遮蔽建築陰影內的樹葉，避免陰影裡發亮
  float litLum = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
  float sunMask = smoothstep(0.03, 0.28, litLum);
  reflectedLight.directDiffuse += sssColor * backLit * sunMask * sssStrength;
}`,
        );
    };
    m.needsUpdate = true;
  });

  const forceHQ = new URLSearchParams(window.location.search).get('hq') === '1';
  const SPEED_KEY = 'mingdao-speed-level';
  let level = 0;
  if (!forceHQ) {
    try {
      level = Math.min(2, Math.max(0, (Number(localStorage.getItem(SPEED_KEY)) || 0) - 1));
    } catch {
      // 讀不到就從原畫質開始
    }
  }
  const syncExtraEffects = (px = 0, pz = 0) => {
    const L = LOOK[weather];
    const allowExtra = level === 0;
    if (dust) dust.mesh.visible = allowExtra && L.dust > 0;
    if (leaves) leaves.mesh.visible = allowExtra;
    for (const r of reflectors) {
      const near = Math.hypot(px - r.x, pz - r.z) < 45;
      r.mesh.visible = allowExtra && near && (!r.rainOnly || weather === 'rain');
    }
  };

  // 電腦版（!touch 且未指定 ?hdri=0）載入免費 CC0 Poly Haven puresky 1K HDRI 作為 IBL（手機完全不下載，維持程序環境）
  const useHdri = !touch && new URLSearchParams(window.location.search).get('hdri') !== '0';
  const HDRI_BASE = `${(import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}textures/hdri/`;
  const HDRI_FILE: Record<Weather, string> = {
    sunny: 'sunny_1k.hdr',
    cloudy: 'overcast_1k.hdr',
    rain: 'overcast_1k.hdr',
    dusk: 'dusk_1k.hdr',
  };
  const rgbeLoader = useHdri ? new RGBELoader() : null;
  const hdriPmremCache = new Map<string, THREE.WebGLRenderTarget>();
  const hdriInFlight = new Map<string, Promise<THREE.WebGLRenderTarget | null>>();
  const loadHdriPmrem = (file: string): Promise<THREE.WebGLRenderTarget | null> => {
    if (!rgbeLoader) return Promise.resolve(null);
    const hit = hdriPmremCache.get(file);
    if (hit) return Promise.resolve(hit);
    const pending = hdriInFlight.get(file);
    if (pending) return pending;
    const p = new Promise<THREE.WebGLRenderTarget | null>((resolve) => {
      rgbeLoader.load(
        HDRI_BASE + file,
        (hdrTex) => {
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const rt = pmrem.fromEquirectangular(hdrTex);
          pmrem.dispose();
          hdrTex.dispose();
          hdriPmremCache.set(file, rt);
          hdriInFlight.delete(file);
          resolve(rt);
        },
        undefined,
        () => {
          hdriInFlight.delete(file);
          resolve(null);
        },
      );
    });
    hdriInFlight.set(file, p);
    return p;
  };

  let weather: Weather = 'sunny';
  let envTarget: THREE.WebGLRenderTarget | null = null;
  const applyFallbackEnv = (w: Weather) => {
    const L = LOOK[w];
    // 程序化備援環境貼圖（手機版及 PC HDRI 尚未完成載入時使用）
    const skyScene = new THREE.Scene();
    const at = sky.mesh.position.clone();
    sky.mesh.position.set(0, 0, 0);
    skyScene.add(sky.mesh);
    const groundMat = new THREE.MeshBasicMaterial({ color: w === 'dusk' ? '#7b6c5f' : w === 'rain' ? '#586066' : w === 'cloudy' ? '#8c9094' : '#a8a296' });
    const groundGeo = new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2);
    const envGround = new THREE.Mesh(groundGeo, groundMat);
    envGround.position.y = -4;
    skyScene.add(envGround);
    const treeMat = new THREE.MeshBasicMaterial({ color: w === 'dusk' ? '#2e3c2a' : w === 'rain' ? '#2a392d' : '#3d5e30' });
    const bldgPalette = w === 'dusk'
      ? ['#c4a98f', '#8d8b96', '#b89678']
      : w === 'rain'
        ? ['#6e767d', '#5c646b', '#7b838a']
        : w === 'cloudy'
          ? ['#adb3b8', '#99a1a8', '#c0c4c7']
          : ['#e4e2dc', '#c6c9cc', '#d4cabd'];
    const bldgMats = bldgPalette.map((c) => new THREE.MeshBasicMaterial({ color: c }));
    const envBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const dist = 160 + (i % 3) * 45;
      const bw = 32 + (i % 4) * 14;
      const bh = i % 5 === 0 ? 48 : 16 + (i % 3) * 12;
      const bm = new THREE.Mesh(envBoxGeo, bldgMats[i % bldgMats.length]);
      bm.position.set(Math.cos(a) * dist, bh * 0.5 - 4, Math.sin(a) * dist);
      bm.scale.set(bw, bh, 22);
      bm.rotation.y = -a + Math.PI / 2;
      skyScene.add(bm);
      const tm = new THREE.Mesh(envBoxGeo, treeMat);
      tm.position.set(Math.cos(a + 0.14) * (dist - 30), 4, Math.sin(a + 0.14) * (dist - 30));
      tm.scale.set(28, 12, 14);
      tm.rotation.y = -a;
      skyScene.add(tm);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const next = pmrem.fromScene(skyScene, 0, 1, 3000);
    pmrem.dispose();
    groundGeo.dispose();
    groundMat.dispose();
    envBoxGeo.dispose();
    treeMat.dispose();
    for (const m of bldgMats) m.dispose();
    scene.environment = next.texture;
    scene.environmentIntensity = L.env;
    envTarget?.dispose();
    envTarget = next;
    sky.mesh.position.copy(at);
    scene.add(sky.mesh);
  };
  const setWeather = (w: Weather) => {
    weather = w;
    const L = LOOK[w];
    SUN_DIR.set(...L.dir).normalize();
    for (const m of world.night) m.emissiveIntensity = L.lit;
    glow.visible = w === 'dusk';
    const u = sky.uniforms;
    u.top.value.set(L.top);
    u.hor.value.set(L.hor);
    u.cloud.value.set(...L.cloud);
    u.cover.value = L.cover;
    u.glow.value = L.glow;
    fog.color.set(L.hor);
    fog.near = L.near;
    fog.far = L.far;
    hemi.color.set(L.hemiSky);
    hemi.groundColor.set(L.hemiGround);
    hemi.intensity = L.hemi;
    sun.color.set(L.sunColor);
    sun.intensity = L.sun;
    renderer.toneMappingExposure = L.exposure;
    sssColor.value.set(w === 'dusk' ? '#ffba66' : '#c8e878');
    sssStrength.value = L.sss;
    if (dust) {
      dust.uniforms.opacity.value = L.dust;
      dust.uniforms.tint.value.set(w === 'dusk' ? '#ffd49b' : '#fff8df');
    }
    syncExtraEffects();
    rain.mesh.visible = w === 'rain';
    for (const [m, dry] of wetMats) {
      m.color.copy(dry.color).multiplyScalar(L.wet ? 0.68 : 1);
      m.roughness = L.wet ? 0.32 : dry.roughness;
    }
    if (useHdri) {
      const file = HDRI_FILE[w];
      const cached = hdriPmremCache.get(file);
      if (cached) {
        scene.environment = cached.texture;
        scene.environmentIntensity = L.env;
        envTarget?.dispose();
        envTarget = null;
      } else {
        // 先套用備援避免黑畫面，非同步完成後再平滑切換成真實 HDRI IBL
        applyFallbackEnv(w);
        void loadHdriPmrem(file).then((rt) => {
          if (!rt || weather !== w) return;
          scene.environment = rt.texture;
          scene.environmentIntensity = LOOK[w].env;
          envTarget?.dispose();
          envTarget = null;
        });
      }
    } else {
      // ?hdri=0 或手機版：維持原本程序化環境光與補光強度
      if (w === 'sunny') { hemi.intensity = 1.24; sun.intensity = 3.75; renderer.toneMappingExposure = 0.94; }
      else if (w === 'dusk') { hemi.intensity = 1.15; sun.intensity = 2.7; renderer.toneMappingExposure = 0.92; }
      else if (w === 'cloudy') { hemi.intensity = 2.35; }
      else if (w === 'rain') { hemi.intensity = 2.0; }
      applyFallbackEnv(w);
    }
    renderer.shadowMap.needsUpdate = true;
  };
  setWeather('sunny');

  // 單一高畫質版即時距離剔除（Distance Culling）：遠離玩家 175 m 以外的細小招牌暫時不畫，靠近即恢復（不降低貼圖解析度、不影響碰撞）
  const cullSigns: Array<{ mesh: THREE.Mesh; x: number; z: number }> = [];
  scene.traverse((o) => {
    if (
      o instanceof THREE.Mesh &&
      o.geometry instanceof THREE.PlaneGeometry &&
      o.material instanceof THREE.MeshStandardMaterial &&
      o.material.alphaTest === 0.25 &&
      !o.userData.noAO
    ) {
      cullSigns.push({ mesh: o, x: o.position.x, z: o.position.z });
    }
  });
  let cullFrame = 0;

  let frame = 0;
  let t = 0;

  // 跟不上時逐級降低：0 原樣，1 關飄塵/光束/後製調色並降解析度到 1 倍，2 陰影改成每 20 格重畫，3 解析度 0.75 倍。只降不升，畫質才不會忽高忽低
  // 上次降到第幾級會記在這台裝置，下次直接從前一級開始，慢的手機不必每次先卡幾秒；偶爾卡一次的也會慢慢回到原本畫質
  const applyLevel = () => {
    if (level >= 3) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 0.75));
    else if (level >= 1) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
    syncExtraEffects();
  };
  const remember = () => {
    try {
      localStorage.setItem(SPEED_KEY, String(level));
    } catch {
      // 無痕模式等不能存就算了
    }
  };
  applyLevel();
  if (!forceHQ) remember();
  let slow = 0;
  let last = performance.now();
  const born = last;
  let stalled = false;
  const watchSpeed = () => {
    if (forceHQ) return;
    const now = performance.now();
    const ms = now - last;
    last = now;
    // 剛載入的前 2 秒和切到背景的停頓都不算
    // 單獨一次長停頓不算；連續都超過半秒，才是真的跑不動
    const pause = ms > 500 && !stalled;
    stalled = ms > 500;
    if (now - born < 2000 || pause || level >= 3 || document.hidden) return;
    slow = Math.max(0, slow + (ms > 30 ? ms : -ms * 1.5));
    if (slow < 2500) return;
    slow = 0;
    level++;
    applyLevel();
    remember();
  };

  return {
    setWeather,
    getWeather: () => weather,
    getQualityLevel: () => level,
    getColorGrade: () => LOOK[weather].grade,
    getSunDirection: () => SUN_DIR,
    getDuskGlow: () => (weather === 'dusk' && level === 0 ? 1 : 0),
    setViewDistance: (d) => {
      viewDist.value = d;
    },
    update: (x, z, camera, dt) => {
      t += dt;
      watchSpeed();
      if (frame++ % (level >= 2 ? 20 : 3) === 0) renderer.shadowMap.needsUpdate = true;
      sky.uniforms.time.value = t;
      wind.value = t * (weather === 'rain' ? 1.8 : 1);
      sky.mesh.position.copy(camera.position);
      const grid = 4;
      sun.target.position.set(Math.round(x / grid) * grid, 0, Math.round(z / grid) * grid);
      sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 260);
      if (rain.mesh.visible) {
        const c = camera.position;
        rain.uniforms.time.value = t;
        rain.uniforms.cam.value.copy(c);
        // 在屋簷或走廊下，身邊幾公尺不下雨，但看得到外面的雨
        rain.uniforms.clearing.value = c.y < 0 ? 99 : world.crossesFloor(c.x, c.z, c.y, c.y + 60) ? 7 : 0;
      }
      if (dust && dust.mesh.visible) {
        dust.uniforms.time.value = t;
        dust.uniforms.cam.value.copy(camera.position);
      }
      if (leaves && leaves.mesh.visible) {
        leaves.update(camera.position, t, weather === 'rain' ? 1.8 : 1.0);
      }
      if (reflectors.length) {
        syncExtraEffects(x, z);
      }
      if (cullSigns.length && cullFrame++ % 10 === 0) {
        const r2 = 175 * 175;
        for (const s of cullSigns) {
          const dx = s.x - x;
          const dz = s.z - z;
          s.mesh.visible = dx * dx + dz * dz <= r2;
        }
      }
    },
  };
}
