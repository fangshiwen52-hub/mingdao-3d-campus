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
  ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  pulse: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  crystal: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  core: THREE.Mesh;
  sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  /** 解鎖或傳送抵達時設成 1，之後逐格退到 0 */
  burst: number;
}

export interface CampusBuildResult {
  world: CampusWorld;
  nav: CampusNav;
  waypoints: WaypointVisual[];
  updateWaypoints: (elapsed: number, dt: number, unlockedIds: Set<string>, camera: THREE.Vector3) => void;
}

/** 錨點地上的圓形徽章：外圈刻度、四向箭頭與中心四角星，全部用畫布畫，不含任何校徽 */
function emblemTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const g = cv.getContext('2d')!;
  g.translate(256, 256);
  const glow = g.createRadialGradient(0, 0, 40, 0, 0, 250);
  glow.addColorStop(0, 'rgba(255,255,255,.42)');
  glow.addColorStop(0.72, 'rgba(255,255,255,.1)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(-256, -256, 512, 512);
  g.strokeStyle = g.fillStyle = '#ffffff';
  for (const [rad, w] of [[226, 9], [204, 3], [126, 4]]) {
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, rad, 0, Math.PI * 2);
    g.stroke();
  }
  for (let k = 0; k < 48; k++) {
    g.save();
    g.rotate((k / 48) * Math.PI * 2);
    g.fillRect(-2, -200, 4, k % 4 ? 12 : 26);
    g.restore();
  }
  for (let k = 0; k < 4; k++) {
    g.save();
    g.rotate((k / 4) * Math.PI * 2);
    g.beginPath();
    g.moveTo(0, -166);
    g.lineTo(20, -136);
    g.lineTo(0, -144);
    g.lineTo(-20, -136);
    g.fill();
    g.restore();
  }
  g.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const rad = k % 2 ? 30 : 102;
    g.lineTo(Math.sin(a) * rad, -Math.cos(a) * rad);
  }
  g.fill();
  const map = new THREE.CanvasTexture(cv);
  map.anisotropy = 4;
  return map;
}

/** 由下往上淡出的光柱貼圖 */
function beamTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 4;
  cv.height = 128;
  const g = cv.getContext('2d')!;
  const grad = g.createLinearGradient(0, 128, 0, 0);
  grad.addColorStop(0, 'rgba(255,255,255,.85)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(cv);
}

const SPARKS = 10;

/** 傳送錨點：縮小變淡的地上徽章、懸浮晶體、柔光柱與上升微塵，不遮擋人物。沒有碰撞，不會擋路 */
function buildWaypoint(id: string, x: number, z: number, scene: THREE.Scene, emblem: THREE.Texture, beamMap: THREE.Texture): WaypointVisual {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const glow = (map: THREE.Texture | null, opacity: number) =>
    new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.85).rotateX(-Math.PI / 2), glow(emblem, 0.52));
  ring.position.y = 0.05;
  const pulse = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2), glow(null, 0));
  pulse.position.y = 0.06;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 2.0, 24, 1, true).translate(0, 1.0, 0), glow(beamMap, 0.22));

  // 晶體：縮小並半透明柔光
  const shellMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.58, emissiveIntensity: 0.35 });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0).scale(0.68, 1.45, 0.68), shellMat);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0).scale(0.68, 1.45, 0.68), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  crystal.add(core);

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  sparkGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 2);
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.045, transparent: true, opacity: 0.52, depthWrite: false }));

  group.add(ring, pulse, beam, crystal, sparks);
  scene.add(group);
  return { id, x, z, ring, pulse, beam, crystal, core, sparks, burst: 0 };
}

const LOCKED = new THREE.Color('#ffb84d');
const UNLOCKED = new THREE.Color('#37d7ff');

const WAYPOINT_IDS = ['main-gate', 'mingdao-building', 'hongdao-building', 'mingyuan-building', 'blue-run'];

/** 教室走廊上某一點旁邊的外牆方向與距離 */
export function nearestWall(world: CampusWorld, x: number, y: number, z: number): { nx: number; nz: number; d: number } | null {
  // 十六個方向裡最近的整面牆就是教室外牆；欄杆只有 1.1 m 高，不會被算進來
  // 先挑出 2.6 m 內的牆再逐步比對，四百多間教室才不會拖慢載入
  const R = 2.6;
  const near = world.colliders.filter(
    (c) => c.x0 < x + R && c.x1 > x - R && c.z0 < z + R && c.z1 > z - R && c.y0 < y + 2 && c.y1 > y + 2.4 && c.x1 - c.x0 + c.z1 - c.z0 > 4,
  );
  if (!near.length) return null;
  let wall: { nx: number; nz: number; d: number } | null = null;
  for (let k = 0; k < 16; k++) {
    const nx = Math.cos((k * Math.PI) / 8);
    const nz = Math.sin((k * Math.PI) / 8);
    for (let d = 0.2; d < (wall?.d ?? R); d += 0.1) {
      if (near.some((c) => inside(x + nx * d, z + nz * d, c.poly))) {
        wall = { nx, nz, d };
        break;
      }
    }
  }
  return wall;
}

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
  const used: Array<{ name: string; x: number; y: number; z: number; slot: number }> = [];

  rooms.forEach(({ r, spot }, n) => {
    const { x, y, z } = spot!;
    // 轉角兩側走廊各標了一次的同一間，只掛一塊牌子
    if (used.some((o) => o.name === r.name && o.y === y && Math.hypot(o.x - x, o.z - z) < 5)) return;
    // 附近沒有牆的大空間（地下室球場等），改從天花板垂掛在目的地正上方
    const found = nearestWall(world, x, y, z);
    const wall = found ?? { nx: 1, nz: 0, d: 0.595 };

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

    // 1.9 m 內已有別間的牌子就往下排一格，兩塊牌子才不會疊在一起
    const taken = used.filter((o) => o.y === y && Math.hypot(o.x - x, o.z - z) < 1.9).map((o) => o.slot);
    let slot = 0;
    while (taken.includes(slot)) slot++;
    used.push({ name: r.name, x, y, z, slot });
    const top = y + 2.75 - slot * 0.27;
    const near = [x + wall.nx * (wall.d - 0.02), z + wall.nz * (wall.d - 0.02)];
    const far = [near[0] - wall.nx * 0.96, near[1] - wall.nz * 0.96];
    // 貼在牆上的一面，和垂直牌隔開一段才不會看成兩塊交叉；站在走廊正對教室或從中庭往上看都讀得到
    const flat = (t: number) => [near[0] - wall.nx * 0.14 + wall.nz * t, near[1] - wall.nz * 0.14 - wall.nx * t];
    // 垂直牌正反兩面各一個四邊形，字才不會左右相反
    for (const [a, b] of [[near, far], [far, near], [flat(1.34), flat(0.38)]].slice(0, found ? 3 : 2)) {
      const k = pos.length / 3;
      pos.push(a[0], top - 0.24, a[1], b[0], top - 0.24, b[1], b[0], top, b[1], a[0], top, a[1]);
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
  geometry.computeVertexNormals(); // 沒有法線時，環境光遮蔽會把門牌算成全黑
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, color: 0xdddddd }));
}

/** 窗內陳設的種類：0 教室、1 廁所、2 辦公室與處室、3 實驗室、4 儲藏、5 其他（展館、會議、商店）、6 電腦教室；陳設為示意 */
function roomType(name: string): number {
  if (name.includes('廁')) return 1;
  if (/實驗室|BioLab/.test(name)) return 3;
  if (/電腦教室|資訊科技教室|資訊選手|選手室|資訊維修/.test(name)) return 6;
  if (/書庫|庫房|倉庫|器材|儲藏|掃具|準備室/.test(name)) return 4;
  if (/教室/.test(name)) return 0;
  if (/辦公室|處$|處】|董事長室|校長室|會計|稽核|中心$|中心@|警衛|收發|教師休息|基金會|校友會$/.test(name)) return 2;
  if (/處|會|休息室|中心|館|廳|堂|哺乳|閱覽|露臺|空間|討論|共學|諮|晤談|台$|門$|7-11|社$|喬比斯|日新|飽飽|珍饌|Finga/.test(name)) return 5;
  return 0;
}

/** 走廊上某一段牆後面是什麼空間，決定窗內畫課桌椅、霧面玻璃還是百葉簾；依最近的一間判斷 */
const SPOTS = ROOMS.flatMap((r) => {
  const s = getRoomSpot(r.id);
  const kind = roomType(r.name);
  return s ? [{ ...s, kind }] : [];
});
function roomKind(x: number, z: number, y: number): number {
  let best = 13; // 實驗室等大空間的門牌可能離窗較遠
  let kind = 0;
  for (const s of SPOTS) {
    if (Math.abs(s.y - y) > 1) continue;
    const d = Math.hypot(s.x - x, s.z - z) + (s.kind === 1 ? -1 : 0);
    if (d < best) [best, kind] = [d, s.kind];
  }
  return kind;
}

export function buildCampus(scene: THREE.Scene): CampusBuildResult {
  const world = buildWorld(layout, scene, roomKind);
  const nav = new CampusNav(world);
  scene.add(buildRoomSigns(world));

  const waypoints: WaypointVisual[] = [];
  const emblem = emblemTexture();
  const beamMap = beamTexture();
  for (const dest of getAllDestinations()) {
    if (!WAYPOINT_IDS.includes(dest.id)) continue;
    const p = nav.goalPoint(dest.targetNodeId);
    if (p) waypoints.push(buildWaypoint(dest.id, p.x, p.z, scene, emblem, beamMap));
  }

  const updateWaypoints: CampusBuildResult['updateWaypoints'] = (elapsed, dt, unlockedIds, camera) => {
    world.updateInteriors?.(camera);
    for (const wp of waypoints) {
      const away = Math.hypot(wp.x - camera.x, wp.z - camera.z);
      const near = away < 140;
      for (const o of [wp.ring, wp.pulse, wp.beam, wp.crystal, wp.sparks]) o.visible = near;
      if (!near) continue;
      const on = unlockedIds.has(wp.id);
      wp.burst = Math.max(0, wp.burst - dt / 1.1);
      const pop = wp.burst;
      const color = on ? UNLOCKED : LOCKED;
      const t = elapsed + wp.x;
      // 鏡頭靠近時光圈、光柱和晶體柔順淡出，絕不蓋住人物
      const clear = THREE.MathUtils.smoothstep(away, 3.2, 7.8);
      wp.ring.material.color.copy(color);
      wp.ring.material.opacity = (on ? 0.52 : 0.34) * THREE.MathUtils.clamp(clear + 0.25, 0, 1);
      wp.ring.rotation.y = on ? elapsed * 0.22 : 0;
      // 已解鎖的每隔一段時間往外送一圈淡光，解鎖當下稍大
      const cycle = pop > 0 ? 1 - pop : (t * 0.45) % 1;
      wp.pulse.material.color.copy(color);
      wp.pulse.scale.setScalar(pop > 0 ? 0.5 + cycle * 2.1 : 0.9 + cycle * 0.45);
      wp.pulse.material.opacity = on ? (1 - cycle) * (pop > 0 ? 0.55 : 0.22) * clear : 0;
      wp.beam.material.color.copy(color);
      wp.beam.material.opacity = ((on ? 0.18 + Math.sin(t * 1.8) * 0.04 : 0.06) + pop * 0.25) * clear;
      wp.beam.scale.y = 1 + pop * 0.6;
      wp.crystal.position.y = 2.05 + Math.sin(t * 1.6) * 0.08 + pop * 0.32;
      wp.crystal.rotation.y = elapsed * (on ? 0.85 : 0.22) + pop * 5;
      wp.crystal.material.color.copy(color);
      wp.crystal.material.emissive.copy(color);
      wp.crystal.material.emissiveIntensity = on ? 0.36 : 0.12;
      wp.crystal.material.opacity = 0.56 * clear;
      wp.crystal.visible = clear > 0.05;
      wp.core.visible = on && clear > 0.65;
      wp.sparks.visible = on && clear > 0.2;
      wp.sparks.material.color.copy(color);
      const pos = wp.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < SPARKS; k++) {
        const h = (elapsed * (0.14 + (k % 4) * 0.03) * (1 + pop * 2.5) + k * 0.37) % 1;
        const a = k * 2.4 + elapsed * 0.32;
        const rad = 0.58 + Math.sin(k * 5.1) * 0.16 + pop * 0.45;
        pos.setXYZ(k, Math.cos(a) * rad, 0.1 + h * 2.0, Math.sin(a) * rad);
      }
      pos.needsUpdate = true;
      wp.sparks.material.opacity = 0.52 * clear;
    }
  };

  return { world, nav, waypoints, updateWaypoints };
}
