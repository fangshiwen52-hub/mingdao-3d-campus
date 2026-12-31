import layout from '../data/mingdao-campus.json';
import { floorName, floorOf, type RoutePoint } from './pathfinding';
import { inside, nearest } from './world/kit.js';

/** 走在建築裡或外牆幾公尺內，就說「經過」那一棟 */
const BESIDE = 4;
/** 太短的一段併到前一段，步驟才不會太碎 */
const MIN_LEG = 14;

const ZONES = layout.buildings.map((b) => ({
  name: b.names.official,
  polys: (b.model.parts as Array<{ footprint: number[][] }>).map((p) => p.footprint),
}));
const FIELD = (layout.ground.layers as Array<{ kind: string; footprint: number[][] }>)
  .filter((l) => l.kind === 'track' || l.kind === 'pitch' || l.kind === 'courtgray')
  .map((l) => l.footprint);

function placeAt(x: number, z: number): string {
  let best = '';
  let gap = BESIDE;
  for (const b of ZONES) {
    for (const p of b.polys) {
      if (inside(x, z, p)) return b.name;
      p.forEach((a, i) => {
        const q = nearest(x, z, a, p[(i + 1) % p.length]);
        const d = Math.hypot(q[0] - x, q[1] - z);
        if (d < gap) {
          gap = d;
          best = b.name;
        }
      });
    }
  }
  return best || (FIELD.some((p) => inside(x, z, p)) ? '操場' : '');
}

function heading(dx: number, dz: number): string {
  // +x 向東、+z 向南
  const k = Math.round(Math.atan2(dx, -dz) / (Math.PI / 4));
  return ['北', '東北', '東', '東南', '南', '西南', '西', '西北'][(k + 8) % 8];
}

interface Leg {
  kind: 'walk' | 'stairs';
  place: string;
  y0: number;
  y1: number;
  length: number;
  from: RoutePoint;
  to: RoutePoint;
}

/** 把路線整理成幾句話：經過哪幾棟、在哪裡上下樓。樓層用語和導航列一致 */
export function describeSteps(points: RoutePoint[], goalName: string): string[] {
  const legs: Leg[] = [];
  const push = (leg: Leg) => {
    const last = legs[legs.length - 1];
    if (last && last.kind === leg.kind && (last.place === leg.place || leg.kind === 'stairs')) {
      last.length += leg.length;
      last.y1 = leg.y1;
      last.to = leg.to;
      last.place ||= leg.place;
    } else legs.push(leg);
  };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(d / 3));
    for (let k = 0; k < n; k++) {
      const at = (t: number): RoutePoint => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
      const [p, q] = [at(k / n), at((k + 1) / n)];
      const m = at((k + 0.5) / n);
      push({ kind: Math.abs(q.y - p.y) > 0.12 * (d / n) ? 'stairs' : 'walk', place: placeAt(m.x, m.z), y0: p.y, y1: q.y, length: d / n, from: p, to: q });
    }
  }

  // 台階與坡道不算換樓層；樓梯中間的平台併進樓梯
  const merged: Leg[] = [];
  for (const leg of legs) {
    const last = merged[merged.length - 1];
    if (leg.kind === 'stairs' && floorOf(leg.y0) === floorOf(leg.y1) && Math.abs(leg.y1 - leg.y0) < 1.2) leg.kind = 'walk';
    const landing = last?.kind === 'stairs' && (leg.kind === 'stairs' || (leg.length < 8 && floorOf(leg.y1) !== floorOf(leg.y0)));
    const midFloor = last?.kind === 'stairs' && leg.kind === 'walk' && leg.length < 8 && Math.abs(leg.y1 / 3.6 - Math.round(leg.y1 / 3.6)) > 0.2;
    if (last && (landing || midFloor || (leg.kind === 'walk' && last.kind === 'walk' && (leg.place === last.place || leg.length < MIN_LEG)))) {
      last.length += leg.length;
      last.y1 = leg.y1;
      last.to = leg.to;
    } else if (last && last.kind === 'walk' && leg.kind === 'walk' && last.length < MIN_LEG) {
      Object.assign(last, { place: leg.place, length: last.length + leg.length, y1: leg.y1, to: leg.to });
    } else merged.push({ ...leg });
  }

  // 地面上方向相同的連續兩段合成一句，經過的大樓一起列
  const way = (l: Leg) => heading(l.to.x - l.from.x, l.to.z - l.from.z);
  const joined: Leg[] = [];
  for (const [k, leg] of merged.entries()) {
    if (leg.kind === 'walk' && leg.length < 9 && merged[k - 1]?.kind === 'stairs' && merged[k + 1]?.kind === 'stairs') continue; // 樓梯轉折
    const last = joined[joined.length - 1];
    const ground = (l?: Leg) => l?.kind === 'walk' && floorOf(l.y1) === 1 && l.place !== '操場';
    if (last && ground(last) && ground(leg) && way(last) === way(leg)) {
      last.length += leg.length;
      last.to = leg.to;
      last.y1 = leg.y1;
      last.place = [...new Set([...last.place.split('、'), leg.place])].filter(Boolean).join('、');
    } else if (last?.kind === 'stairs' && leg.kind === 'stairs' && last.y1 > last.y0 === leg.y1 > leg.y0) {
      last.y1 = leg.y1; // 連續幾層樓梯說成一次
      last.to = leg.to;
    } else joined.push(leg);
  }

  const steps = joined
    .filter((l) => l.kind === 'stairs' || l.length >= 5)
    .map((l) => {
      if (l.kind === 'stairs') {
        const up = l.y1 > l.y0;
        return `${l.place ? `在${l.place}` : ''}走樓梯${up ? '上' : '下'}到${floorName(floorOf(l.y1))}`;
      }
      const m = Math.max(5, Math.round(l.length / 5) * 5);
      const dir = `往${way(l)}`;
      const floor = floorOf(l.y1);
      if (floor !== 1) return `沿${l.place || ''}${floorName(floor)}走廊${dir}走約 ${m} 公尺`;
      if (l.place === '操場') return `沿操場${dir}走約 ${m} 公尺`;
      return `${dir}走約 ${m} 公尺${l.place ? `，經過${l.place}` : ''}`;
    });
  return [...steps, `抵達${goalName}`];
}
