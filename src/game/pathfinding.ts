import { CAMPUS_META, NAV_NODES, type NavNode } from '../data/campus';
import { inside, nearest } from './world/kit.js';
import type { CampusWorld } from './world/world.js';

const nodeMap = new Map<string, NavNode>(NAV_NODES.map((n) => [n.id, n]));

export function getNavNode(id: string): NavNode | undefined {
  return nodeMap.get(id);
}

export interface RouteResult {
  points: Array<{ x: number; z: number }>;
  nodeIds: string[];
  distance: number;
}

export const EMPTY_ROUTE: RouteResult = { points: [], nodeIds: [], distance: 0 };

const CELL = 0.6;
const CLEARANCE = 0.6;
const B = CAMPUS_META.bounds;
const NX = Math.ceil((B.maxX - B.minX) / CELL);
const NZ = Math.ceil((B.maxZ - B.minZ) / CELL);

/**
 * 由碰撞資料產生地面層網格。每個目的地只做一次 Dijkstra，
 * 之後玩家移動時沿著結果往回走即可，不必每次重新搜尋。
 */
export class CampusNav {
  private blocked = new Uint8Array(NX * NZ);
  private fields = new Map<string, { next: Int32Array; goal: number }>();

  constructor(world: CampusWorld) {
    // 樓梯與看台的踏面不屬於地面層，路線要繞開，否則會走上二樓平台
    for (let u = 0; u < NX * NZ; u++) {
      const [x, z] = this.centre(u);
      if (world.ground(x, z, 1) > 0.6) this.blocked[u] = 1;
    }
    for (const c of world.colliders) {
      if (c.y0 >= 1.7 || c.y1 <= 0.55) continue;
      const [i0, j0] = this.cell(c.x0 - CLEARANCE, c.z0 - CLEARANCE);
      const [i1, j1] = this.cell(c.x1 + CLEARANCE, c.z1 + CLEARANCE);
      for (let j = Math.max(0, j0); j <= Math.min(NZ - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) {
          const [x, z] = this.centre(j * NX + i);
          if (this.blocked[j * NX + i]) continue;
          if (inside(x, z, c.poly) || this.nearEdge(x, z, c.poly)) this.blocked[j * NX + i] = 1;
        }
      }
    }
  }

  private nearEdge(x: number, z: number, poly: number[][]): boolean {
    return poly.some((a, k) => {
      const q = nearest(x, z, a, poly[(k + 1) % poly.length]);
      return Math.hypot(q[0] - x, q[1] - z) < CLEARANCE;
    });
  }

  private cell(x: number, z: number): [number, number] {
    return [Math.floor((x - B.minX) / CELL), Math.floor((z - B.minZ) / CELL)];
  }

  private centre(u: number): [number, number] {
    return [B.minX + ((u % NX) + 0.5) * CELL, B.minZ + (Math.floor(u / NX) + 0.5) * CELL];
  }

  /** 找離 (x, z) 最近、且符合條件的可走格 */
  private freeCell(x: number, z: number, ok: (u: number) => boolean = () => true): number {
    const [i, j] = this.cell(x, z);
    for (let r = 0; r < 14; r++) {
      for (let a = -r; a <= r; a++) {
        for (let b = -r; b <= r; b++) {
          if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
          const x1 = i + a;
          const z1 = j + b;
          if (x1 < 0 || z1 < 0 || x1 >= NX || z1 >= NZ) continue;
          const u = z1 * NX + x1;
          if (!this.blocked[u] && ok(u)) return u;
        }
      }
    }
    return -1;
  }

  /** 目的地實際可站立的位置 */
  public goalPoint(nodeId: string): { x: number; z: number } | null {
    const n = nodeMap.get(nodeId);
    const u = n ? this.freeCell(n.x, n.z) : -1;
    if (u < 0) return null;
    const [x, z] = this.centre(u);
    return { x, z };
  }

  private field(nodeId: string) {
    const hit = this.fields.get(nodeId);
    if (hit) return hit;
    const n = nodeMap.get(nodeId);
    const goal = n ? this.freeCell(n.x, n.z) : -1;
    if (goal < 0) return null;

    const dist = new Float32Array(NX * NZ).fill(Infinity);
    const next = new Int32Array(NX * NZ).fill(-1);
    const heap: Array<[number, number]> = [[0, goal]];
    dist[goal] = 0;
    next[goal] = goal;
    while (heap.length) {
      const [d, u] = heapPop(heap);
      if (d > dist[u]) continue;
      const i = u % NX;
      const j = Math.floor(u / NX);
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          if (!a && !b) continue;
          const x = i + a;
          const z = j + b;
          if (x < 0 || z < 0 || x >= NX || z >= NZ) continue;
          const v = z * NX + x;
          if (this.blocked[v]) continue;
          if (a && b && (this.blocked[j * NX + x] || this.blocked[z * NX + i])) continue;
          const nd = Math.fround(d + Math.hypot(a, b));
          if (nd < dist[v]) {
            dist[v] = nd;
            next[v] = u;
            heapPush(heap, [nd, v]);
          }
        }
      }
    }
    const f = { next, goal };
    this.fields.set(nodeId, f);
    return f;
  }

  private clear(a: [number, number], b: [number, number]): boolean {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
    for (let k = 0; k <= n; k++) {
      const [i, j] = this.cell(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
      if (this.blocked[j * NX + i]) return false;
    }
    return true;
  }

  public findRoute(startX: number, startZ: number, goalNodeId: string): RouteResult {
    const f = this.field(goalNodeId);
    if (!f) return EMPTY_ROUTE;
    let u = this.freeCell(startX, startZ, (c) => f.next[c] >= 0);
    if (u < 0) return EMPTY_ROUTE;

    const cells: Array<[number, number]> = [this.centre(u)];
    while (u !== f.goal) {
      u = f.next[u];
      cells.push(this.centre(u));
    }
    const points = [{ x: startX, z: startZ }];
    let i = 0;
    while (i < cells.length - 1) {
      let j = Math.min(cells.length - 1, i + 80);
      while (j > i + 1 && !this.clear(cells[i], cells[j])) j--;
      points.push({ x: cells[j][0], z: cells[j][1] });
      i = j;
    }
    let distance = 0;
    for (let k = 1; k < points.length; k++) {
      distance += Math.hypot(points[k].x - points[k - 1].x, points[k].z - points[k - 1].z);
    }
    return { points, nodeIds: [goalNodeId], distance };
  }
}

function heapPush(h: Array<[number, number]>, e: [number, number]) {
  let i = h.push(e) - 1;
  while (i) {
    const p = (i - 1) >> 1;
    if (h[p][0] <= h[i][0]) break;
    [h[p], h[i]] = [h[i], h[p]];
    i = p;
  }
}

function heapPop(h: Array<[number, number]>): [number, number] {
  const top = h[0];
  const last = h.pop()!;
  if (h.length) {
    h[0] = last;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= h.length) break;
      if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++;
      if (h[i][0] <= h[c][0]) break;
      [h[c], h[i]] = [h[i], h[c]];
      i = c;
    }
  }
  return top;
}
