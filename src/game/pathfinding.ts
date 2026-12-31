import { NAV_EDGES, NAV_NODES, type NavNode } from '../data/campus';

const nodeMap = new Map<string, NavNode>();
const adjacency = new Map<string, Array<{ to: string; dist: number }>>();

for (const node of NAV_NODES) {
  nodeMap.set(node.id, node);
  adjacency.set(node.id, []);
}

for (const edge of NAV_EDGES) {
  const a = nodeMap.get(edge.from);
  const b = nodeMap.get(edge.to);
  if (!a || !b) continue;
  const dist = Math.hypot(a.x - b.x, a.z - b.z);
  adjacency.get(a.id)!.push({ to: b.id, dist });
  adjacency.get(b.id)!.push({ to: a.id, dist });
}

export function getNavNode(id: string): NavNode | undefined {
  return nodeMap.get(id);
}

export interface Box2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function segmentIntersectsBox(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: Box2D,
  pad = 0.72,
): boolean {
  const minX = box.minX - pad;
  const maxX = box.maxX + pad;
  const minZ = box.minZ - pad;
  const maxZ = box.maxZ + pad;
  const dx = bx - ax;
  const dz = bz - az;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-8) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  return (
    clip(-dx, ax - minX) &&
    clip(dx, maxX - ax) &&
    clip(-dz, az - minZ) &&
    clip(dz, maxZ - az)
  );
}

function isLineClear(ax: number, az: number, bx: number, bz: number, colliders: Box2D[]): boolean {
  for (const box of colliders) {
    if (segmentIntersectsBox(ax, az, bx, bz, box, 0.72)) return false;
  }
  return true;
}

export function findNearestNode(x: number, z: number, colliders: Box2D[] = []): NavNode {
  let bestClear: NavNode | null = null;
  let bestClearDist = Infinity;
  let bestAny = NAV_NODES[0];
  let bestAnyDist = Infinity;

  for (const n of NAV_NODES) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bestAnyDist) {
      bestAnyDist = d;
      bestAny = n;
    }
    if (colliders.length > 0 && d < bestClearDist && isLineClear(x, z, n.x, n.z, colliders)) {
      bestClearDist = d;
      bestClear = n;
    }
  }
  return bestClear ?? bestAny;
}

export interface RouteResult {
  points: Array<{ x: number; z: number }>;
  nodeIds: string[];
  distance: number;
}

export function findRoute(
  startX: number,
  startZ: number,
  goalNodeId: string,
  colliders: Box2D[] = [],
): RouteResult {
  const goal = nodeMap.get(goalNodeId);
  if (!goal) return { points: [], nodeIds: [], distance: 0 };

  const startNode = findNearestNode(startX, startZ, colliders);
  if (startNode.id === goal.id) {
    const direct = Math.hypot(goal.x - startX, goal.z - startZ);
    return {
      points: [
        { x: startX, z: startZ },
        { x: goal.x, z: goal.z },
      ],
      nodeIds: [goal.id],
      distance: direct,
    };
  }

  const open = new Set<string>([startNode.id]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startNode.id, 0]]);
  const fScore = new Map<string, number>([
    [startNode.id, Math.hypot(goal.x - startNode.x, goal.z - startNode.z)],
  ]);

  while (open.size > 0) {
    let current = '';
    let lowestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        current = id;
      }
    }

    if (current === goal.id) {
      const nodeIds: string[] = [current];
      while (cameFrom.has(current)) {
        current = cameFrom.get(current)!;
        nodeIds.unshift(current);
      }
      const points: Array<{ x: number; z: number }> = [{ x: startX, z: startZ }];
      for (const id of nodeIds) {
        const n = nodeMap.get(id)!;
        points.push({ x: n.x, z: n.z });
      }
      let distance = 0;
      for (let i = 1; i < points.length; i++) {
        distance += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      }
      return { points, nodeIds, distance };
    }

    open.delete(current);
    const neighbors = adjacency.get(current) ?? [];
    for (const { to, dist } of neighbors) {
      const tentativeG = (gScore.get(current) ?? Infinity) + dist;
      if (tentativeG < (gScore.get(to) ?? Infinity)) {
        cameFrom.set(to, current);
        gScore.set(to, tentativeG);
        const target = nodeMap.get(to)!;
        fScore.set(to, tentativeG + Math.hypot(goal.x - target.x, goal.z - target.z));
        open.add(to);
      }
    }
  }

  return {
    points: [
      { x: startX, z: startZ },
      { x: goal.x, z: goal.z },
    ],
    nodeIds: [goal.id],
    distance: Math.hypot(goal.x - startX, goal.z - startZ),
  };
}
