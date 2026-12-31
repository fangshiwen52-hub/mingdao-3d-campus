import * as THREE from 'three';
import layout from '../data/mingdao-campus.json';
import { getAllDestinations } from '../data/campus';
import { ROOMS, getRoomSpot } from '../data/rooms';
import { CampusNav } from './pathfinding';
import { inside } from './world/kit.js';
import { buildWorld, type CampusWorld } from './world/world.js';

export interface WaypointVisual {
  id: string;
  x: number;
  z: number;
  ring: THREE.Mesh;
  crystal: THREE.Mesh;
  lightMat: THREE.MeshBasicMaterial;
}

export interface CampusBuildResult {
  world: CampusWorld;
  nav: CampusNav;
  waypoints: WaypointVisual[];
  updateWaypoints: (elapsed: number, unlockedIds: Set<string>) => void;
}

const SUN_DIR = new THREE.Vector3(0.45, 0.8, 0.5).normalize();

function buildSky(scene: THREE.Scene): THREE.Mesh {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color('#2f7fd6') },
        hor: { value: new THREE.Color('#bcdcf2') },
        sun: { value: SUN_DIR },
      },
      vertexShader:
        'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 v; uniform vec3 top, hor, sun;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+1.), f.x), f.y); }
float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a*n(p); p = p*2.1 + 3.; a *= .5; } return s; }
void main(){
  vec3 d = normalize(v); float y = max(d.y, 0.); vec3 c = mix(hor, top, pow(y, .5));
  float s = max(dot(d, sun), 0.); c += vec3(1., .95, .85) * (pow(s, 900.) * 6. + pow(s, 12.) * .1);
  if (d.y > .02) { float k = smoothstep(.52, .8, fb(d.xz / (d.y + .12) * 1.6 + vec2(2., 7.))) * smoothstep(.06, .3, d.y); c = mix(c, vec3(1.8), k * .85); }
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  sky.renderOrder = -200;
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

/** 天空、日光與陰影。日光跟著玩家移動，讓近處陰影保持清楚。 */
export function buildEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.fog = new THREE.Fog('#bcdcf2', 260, 980);
  scene.add(new THREE.HemisphereLight('#f2f6ff', '#b0a898', 1.9));

  // 手機與平板：解析度與陰影貼圖小一點，畫面才順
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

  const reach = 85;
  const sun = new THREE.DirectionalLight('#fff4e0', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(touch ? 1024 : 2048);
  // 陰影不必每格重畫：每三格一次，角色的影子最多慢 0.05 秒
  renderer.shadowMap.autoUpdate = false;
  let frame = 0;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 20, far: 520 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);

  const sky = buildSky(scene);
  const skyScene = new THREE.Scene();
  skyScene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(skyScene, 0, 1, 3000).texture;
  scene.environmentIntensity = 0.3;
  pmrem.dispose();
  scene.add(sky);

  return (x: number, z: number, camera: THREE.Camera) => {
    if (frame++ % 3 === 0) renderer.shadowMap.needsUpdate = true;
    sky.position.copy(camera.position);
    const grid = 4;
    sun.target.position.set(Math.round(x / grid) * grid, 0, Math.round(z / grid) * grid);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 260);
  };
}

function buildWaypoint(id: string, x: number, z: number, scene: THREE.Scene): WaypointVisual {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.45, 0.28, 6),
    new THREE.MeshStandardMaterial({ color: '#cfd9e3', roughness: 0.45, metalness: 0.35 }),
  );
  base.position.y = 0.14;
  base.receiveShadow = true;
  group.add(base);

  const lightMat = new THREE.MeshBasicMaterial({
    color: '#ff6b6b',
    transparent: true,
    opacity: 0.85,
  });

  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), lightMat);
  crystal.scale.set(0.75, 1.65, 0.75);
  crystal.position.y = 2.1;
  group.add(crystal);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.25, 0.08, 8, 28),
    lightMat,
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.32;
  group.add(ring);

  scene.add(group);
  return { id, x, z, ring, crystal, lightMat };
}

const WAYPOINT_IDS = ['main-gate', 'mingdao-building', 'hongdao-building', 'mingyuan-building', 'blue-run'];

/**
 * 走廊上的班級牌：垂直掛在教室外牆上，沿走廊走就看得到前方是哪一間。
 * 全部畫在同一張貼圖、合成一個網格，只多一次繪製。位置與牌面樣式都是示意。
 */
function buildRoomSigns(world: CampusWorld): THREE.Mesh {
  const W = 256;
  const H = 64;
  const COLS = 8;
  const rooms = ROOMS.map((r) => ({ r, spot: getRoomSpot(r.id) })).filter((q) => q.spot);
  const rows = Math.ceil(rooms.length / COLS);
  const canvas = document.createElement('canvas');
  canvas.width = W * COLS;
  canvas.height = H * rows;
  const g = canvas.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const used = new Map<string, number>();

  rooms.forEach(({ r, spot }, n) => {
    const { x, y, z } = spot!;
    // 八個方向裡最近的整面牆就是教室外牆；欄杆只有 1.1 m 高，不會被算進來
    let wall: { nx: number; nz: number; d: number } | null = null;
    for (let k = 0; k < 16; k++) {
      const nx = Math.cos((k * Math.PI) / 8);
      const nz = Math.sin((k * Math.PI) / 8);
      for (let d = 0.2; d < (wall?.d ?? 2.6); d += 0.1) {
        if (world.colliders.some((c) => c.y0 < y + 2 && c.y1 > y + 2.4 && c.x1 - c.x0 + c.z1 - c.z0 > 4 && inside(x + nx * d, z + nz * d, c.poly))) {
          wall = { nx, nz, d };
          break;
        }
      }
    }
    if (!wall) return;

    const u0 = (n % COLS) * W;
    const v0 = Math.floor(n / COLS) * H;
    g.fillStyle = '#17406d';
    g.fillRect(u0, v0, W, H);
    g.fillStyle = '#f7f8f4';
    g.fillRect(u0 + 4, v0 + 4, W - 8, H - 8);
    g.fillStyle = '#17406d';
    const text = r.name.replace(/[（【].*$/, '');
    let size = 40;
    do g.font = `700 ${size}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif`;
    while (g.measureText(text).width > W - 20 && --size > 12);
    g.fillText(text, u0 + W / 2, v0 + H / 2 + 2);

    const key = `${x.toFixed(1)},${y},${z.toFixed(1)}`;
    const slot = used.get(key) ?? 0;
    used.set(key, slot + 1);
    const top = y + 2.75 - slot * 0.32;
    const near = [x + wall.nx * (wall.d - 0.02), z + wall.nz * (wall.d - 0.02)];
    const far = [near[0] - wall.nx * 1.15, near[1] - wall.nz * 1.15];
    // 貼在牆上的一面，站在走廊正對教室或從中庭往上看都讀得到
    const flat = (t: number) => [near[0] - wall!.nx * 0.24 + wall!.nz * t, near[1] - wall!.nz * 0.24 - wall!.nx * t];
    // 垂直牌正反兩面各一個四邊形，字才不會左右相反
    for (const [a, b] of [[near, far], [far, near], [flat(1.25), flat(0.09)]]) {
      const k = pos.length / 3;
      pos.push(a[0], top - 0.29, a[1], b[0], top - 0.29, b[1], b[0], top, b[1], a[0], top, a[1]);
      const [l, t] = [u0 / canvas.width, 1 - v0 / canvas.height];
      const [rr, bb] = [(u0 + W) / canvas.width, 1 - (v0 + H) / canvas.height];
      uv.push(l, bb, rr, bb, rr, t, l, t);
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, color: 0xdddddd }));
}

export function buildCampus(scene: THREE.Scene): CampusBuildResult {
  const world = buildWorld(layout, scene);
  const nav = new CampusNav(world);
  scene.add(buildRoomSigns(world));

  const waypoints: WaypointVisual[] = [];
  for (const dest of getAllDestinations()) {
    if (!WAYPOINT_IDS.includes(dest.id)) continue;
    const p = nav.goalPoint(dest.targetNodeId);
    if (p) waypoints.push(buildWaypoint(dest.id, p.x, p.z, scene));
  }

  const updateWaypoints = (elapsed: number, unlockedIds: Set<string>) => {
    for (const wp of waypoints) {
      const unlocked = unlockedIds.has(wp.id);
      wp.crystal.position.y = 2.1 + Math.sin(elapsed * 2.5 + wp.x) * 0.22;
      wp.crystal.rotation.y = elapsed * (unlocked ? 1.5 : 0.7);
      wp.ring.rotation.z = elapsed * 0.8;
      wp.lightMat.color.set(unlocked ? '#42e8ff' : '#ff6b6b');
      wp.lightMat.opacity = unlocked ? 0.92 : 0.65;
    }
  };

  return { world, nav, waypoints, updateWaypoints };
}
