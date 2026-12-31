import { CAMPUS_META, NAV_NODES, type NavNode } from '../data/campus';
import { getRoomSpot } from '../data/rooms';
import { inside, nearest } from './world/kit.js';
import type { CampusWorld } from './world/world.js';

const nodeMap = new Map<string, NavNode>(NAV_NODES.map((n) => [n.id, n]));

export function getNavNode(id: string): NavNode | undefined {
  return nodeMap.get(id);
}

export interface RoutePoint {
  x: number;
  z: number;
  /** 腳底高度；地面層約為 0，樓上約為 3.6 × (樓層 − 1) */
  y: number;
}

export interface RouteResult {
  points: RoutePoint[];
  nodeIds: string[];
  distance: number;
}

export const EMPTY_ROUTE: RouteResult = { points: [], nodeIds: [], distance: 0 };

const CELL = 0.6;
/** 跨一格最多能踏上或踏下的高度，要和 world.js 的 STEP 一致 */
const STEP = 0.55;
const HEAD = 1.7;
const B = CAMPUS_META.bounds;
const NX = Math.ceil((B.maxX - B.minX) / CELL);
const NZ = Math.ceil((B.maxZ - B.minZ) / CELL);
const MAX_FIELDS = 12;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/**
 * 由可站立的面與碰撞資料產生多樓層網格：同一格可以有地面、二樓、三樓等好幾個節點，
 * 高度差在一階以內的相鄰節點相通，樓梯與連通道因此自然接起各樓層。
 * 每個目的地只做一次 Dijkstra，之後玩家移動時沿著結果往回走即可。
 */
export class CampusNav {
  /** 第 c 格的節點是 start[c] 到 start[c + 1] − 1，由低到高 */
  private start = new Int32Array(NX * NZ + 1);
  private cellOf: Int32Array;
  private height: Float32Array;
  private blocked: Uint8Array;
  private fields = new Map<string, { next: Int32Array; goal: number }>();

  constructor(world: CampusWorld) {
    const levels = new Map<number, number[]>();
    for (const w of world.walk) {
      const [i0, j0] = this.cell(w.x0, w.z0);
      const [i1, j1] = this.cell(w.x1, w.z1);
      for (let j = Math.max(0, j0); j <= Math.min(NZ - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) {
          const c = j * NX + i;
          const [x, z] = this.centre(c);
          if (!inside(x, z, w.poly)) continue;
          const hit = levels.get(c);
          if (hit) hit.push(w.y(x, z));
          else levels.set(c, [0, w.y(x, z)]);
        }
      }
    }
    // 地下一樓：樓梯井沒有地面，其餘範圍是地面加上地下室地板
    for (const b of world.basements) {
      const [i0, j0] = this.cell(b.x0, b.z0);
      const [i1, j1] = this.cell(b.x1, b.z1);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const c = j * NX + i;
          const [x, z] = this.centre(c);
          if (!inside(x, z, b.poly)) continue;
          const ys = levels.get(c) ?? [0];
          if (inside(x, z, b.hole)) ys.splice(ys.indexOf(0), 1);
          levels.set(c, [b.floor, ...ys]);
        }
      }
    }
    const heights: number[] = [];
    const cells: number[] = [];
    for (let c = 0; c < NX * NZ; c++) {
      this.start[c] = heights.length;
      const ys = levels.get(c)?.sort((a, b) => a - b) ?? [0];
      ys.forEach((y, k) => {
        // 一階以內的重疊面只留最高的，站上去的就是它
        if (k + 1 < ys.length && ys[k + 1] - y <= STEP) return;
        heights.push(y);
        cells.push(c);
      });
    }
    this.start[NX * NZ] = heights.length;
    this.height = Float32Array.from(heights);
    this.cellOf = Int32Array.from(cells);
    this.blocked = new Uint8Array(heights.length);

    // 頭頂不到一個人高就有樓梯踏面的地方不能走
    for (let u = 0; u + 1 < heights.length; u++) {
      if (cells[u] === cells[u + 1] && heights[u + 1] - heights[u] < HEAD) this.blocked[u] = 1;
    }
    for (const c of world.colliders) {
      const [i0, j0] = this.cell(c.x0 - 0.6, c.z0 - 0.6);
      const [i1, j1] = this.cell(c.x1 + 0.6, c.z1 + 0.6);
      for (let j = Math.max(0, j0); j <= Math.min(NZ - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) {
          const at = j * NX + i;
          for (let u = this.start[at]; u < this.start[at + 1]; u++) {
            const y = this.height[u];
            if (this.blocked[u] || c.y0 >= y + HEAD || c.y1 <= y + STEP) continue;
            const [x, z] = this.centre(at);
            // 走廊與樓梯較窄，樓上離牆的距離放寬一點
            if (inside(x, z, c.poly) || nearEdge(x, z, c.poly, y > 0.6 || y < -0.3 ? 0.45 : 0.6)) this.blocked[u] = 1;
          }
        }
      }
    }
  }

  private cell(x: number, z: number): [number, number] {
    return [Math.floor((x - B.minX) / CELL), Math.floor((z - B.minZ) / CELL)];
  }

  private centre(c: number): [number, number] {
    return [B.minX + ((c % NX) + 0.5) * CELL, B.minZ + (Math.floor(c / NX) + 0.5) * CELL];
  }

  /** 格 (i, j) 裡高度最接近 y、可走、且差距不超過 tol 的節點 */
  private nodeAt(i: number, j: number, y: number, tol = STEP): number {
    if (i < 0 || j < 0 || i >= NX || j >= NZ) return -1;
    const c = j * NX + i;
    let best = -1;
    let gap = tol;
    for (let u = this.start[c]; u < this.start[c + 1]; u++) {
      const d = Math.abs(this.height[u] - y);
      if (d <= gap && !this.blocked[u]) {
        gap = d;
        best = u;
      }
    }
    return best;
  }

  /** 找離 (x, z) 最近、和 y 同一層、且符合條件的可走節點 */
  private freeNode(x: number, z: number, y: number, ok: (u: number) => boolean = () => true): number {
    const [i, j] = this.cell(x, z);
    for (let r = 0; r < 14; r++) {
      let best = -1;
      let bd = Infinity;
      for (let a = -r; a <= r; a++) {
        for (let b = -r; b <= r; b++) {
          if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
          const u = this.nodeAt(i + a, j + b, y, 0.65);
          if (u >= 0 && ok(u) && Math.hypot(a, b) < bd) {
            best = u;
            bd = Math.hypot(a, b);
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  private goalNode(id: string): number {
    const n = nodeMap.get(id);
    if (n) return this.freeNode(n.x, n.z, 0);
    const spot = getRoomSpot(id);
    return spot ? this.freeNode(spot.x, spot.z, spot.y) : -1;
  }

  /** 目的地實際可站立的位置；教室回傳該樓層走廊上的點 */
  public goalPoint(id: string): RoutePoint | null {
    const u = this.goalNode(id);
    return u < 0 ? null : this.point(u);
  }

  private point(u: number): RoutePoint {
    const [x, z] = this.centre(this.cellOf[u]);
    return { x, y: this.height[u], z };
  }

  private field(id: string) {
    const hit = this.fields.get(id);
    if (hit) return hit;
    const goal = this.goalNode(id);
    if (goal < 0) return null;

    const n = this.height.length;
    const dist = new Float32Array(n).fill(Infinity);
    const next = new Int32Array(n).fill(-1);
    const heap: Array<[number, number]> = [[0, goal]];
    dist[goal] = 0;
    next[goal] = goal;
    while (heap.length) {
      const [d, u] = heapPop(heap);
      if (d > dist[u]) continue;
      const i = this.cellOf[u] % NX;
      const j = Math.floor(this.cellOf[u] / NX);
      const y = this.height[u];
      for (const [a, b] of DIRS) {
        const v = this.nodeAt(i + a, j + b, y);
        if (v < 0) continue;
        if (a && b && (this.nodeAt(i + a, j, y) < 0 || this.nodeAt(i, j + b, y) < 0)) continue;
        // 爬樓梯比平地累，能走平路就不跨花台與升旗台
        const nd = Math.fround(d + Math.hypot(a, b) + Math.abs(this.height[v] - y) * 4);
        if (nd < dist[v]) {
          dist[v] = nd;
          next[v] = u;
          heapPush(heap, [nd, v]);
        }
      }
    }
    const f = { next, goal };
    if (this.fields.size >= MAX_FIELDS) this.fields.delete(this.fields.keys().next().value!);
    this.fields.set(id, f);
    return f;
  }

  /** a 到 b 能不能直走：沿途每格都接得上，而且高度大致沿著直線（光點才不會穿進樓梯） */
  private clear(a: RoutePoint, b: RoutePoint): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25);
    let y = a.y;
    for (let k = 1; k <= n; k++) {
      const [i, j] = this.cell(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n);
      const u = this.nodeAt(i, j, y);
      if (u < 0) return false;
      y = this.height[u];
      if (Math.abs(y - (a.y + ((b.y - a.y) * k) / n)) > 0.4) return false;
    }
    return Math.abs(y - b.y) < 0.1;
  }

  public findRoute(startX: number, startZ: number, goalId: string, startY = 0): RouteResult {
    const f = this.field(goalId);
    if (!f) return EMPTY_ROUTE;
    let u = this.freeNode(startX, startZ, startY, (c) => f.next[c] >= 0);
    if (u < 0) return EMPTY_ROUTE;

    const path = [this.point(u)];
    while (u !== f.goal) {
      u = f.next[u];
      path.push(this.point(u));
    }
    const points: RoutePoint[] = [{ x: startX, y: startY, z: startZ }];
    let i = 0;
    while (i < path.length - 1) {
      let j = Math.min(path.length - 1, i + 80);
      while (j > i + 1 && !this.clear(path[i], path[j])) j--;
      points.push(path[j]);
      i = j;
    }
    let distance = 0;
    for (let k = 1; k < points.length; k++) {
      distance += Math.hypot(points[k].x - points[k - 1].x, points[k].z - points[k - 1].z);
    }
    return { points, nodeIds: [goalId], distance };
  }
}

const FLOOR_H = 3.6;
export const floorOf = (y: number) => Math.round(y / FLOOR_H) + 1;

export const floorName = (n: number) => (n < 1 ? '地下一樓' : ` ${n} 樓`);

/** 給導航列的一句話：還要走多遠到樓梯、要上或下到幾樓。全程同一層時回傳空字串 */
export function describeFloors(points: RoutePoint[]): string {
  if (points.length < 2) return '';
  const goal = floorOf(points[points.length - 1].y);
  const y0 = points[0].y;
  if (floorOf(y0) === goal) return goal !== 1 ? `就在這一層（${floorName(goal).trim()}）` : '';
  let d = 0;
  for (let k = 1; k < points.length; k++) {
    const [a, b] = [points[k - 1], points[k]];
    if (Math.abs(b.y - y0) > 0.9) break;
    d += Math.hypot(b.x - a.x, b.z - a.z);
  }
  const way = `走樓梯${goal > floorOf(y0) ? '上' : '下'}到${floorName(goal)}`;
  return d > 3 ? `先走 ${Math.round(d)} m，再${way}` : way;
}

function nearEdge(x: number, z: number, poly: number[][], clearance: number): boolean {
  return poly.some((a, k) => {
    const q = nearest(x, z, a, poly[(k + 1) % poly.length]);
    return Math.hypot(q[0] - x, q[1] - z) < clearance;
  });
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
