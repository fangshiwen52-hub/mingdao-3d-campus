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

function buildWaypoint(id: string, x: number, z: number, scene: THREE.Scene): WaypointVisual {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const lightMat = new THREE.MeshBasicMaterial({
    color: '#ff6b6b',
    transparent: true,
    opacity: 0.85,
  });

  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), lightMat);
  crystal.scale.set(0.75, 1.65, 0.75);
  crystal.position.y = 2.75;
  group.add(crystal);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.25, 0.08, 8, 28),
    lightMat,
  );
  ring.rotation.x = Math.PI / 2;
  ring.scale.z = 0.5;
  ring.position.y = 0.07;
  group.add(ring);

  scene.add(group);
  return { id, x, z, ring, crystal, lightMat };
}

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
  const used = new Map<string, number>();

  rooms.forEach(({ r, spot }, n) => {
    const { x, y, z } = spot!;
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

    const key = `${x.toFixed(1)},${y},${z.toFixed(1)}`;
    const slot = used.get(key) ?? 0;
    used.set(key, slot + 1);
    const top = y + 2.75 - slot * 0.32;
    const near = [x + wall.nx * (wall.d - 0.02), z + wall.nz * (wall.d - 0.02)];
    const far = [near[0] - wall.nx * 1.15, near[1] - wall.nz * 1.15];
    // 貼在牆上的一面，站在走廊正對教室或從中庭往上看都讀得到
    const flat = (t: number) => [near[0] - wall.nx * 0.24 + wall.nz * t, near[1] - wall.nz * 0.24 - wall.nx * t];
    // 垂直牌正反兩面各一個四邊形，字才不會左右相反
    for (const [a, b] of [[near, far], [far, near], [flat(1.25), flat(0.09)]].slice(0, found ? 3 : 2)) {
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
      wp.crystal.position.y = 2.75 + Math.sin(elapsed * 2.5 + wp.x) * 0.15;
      wp.crystal.rotation.y = elapsed * (unlocked ? 1.5 : 0.7);
      wp.ring.rotation.z = elapsed * 0.8;
      wp.lightMat.color.set(unlocked ? '#42e8ff' : '#ff6b6b');
      wp.lightMat.opacity = unlocked ? 0.92 : 0.65;
    }
  };

  return { world, nav, waypoints, updateWaypoints };
}
