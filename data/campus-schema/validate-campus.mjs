#!/usr/bin/env node
// 用法：node validate-campus.mjs [campus.json] [--release]
// 默认：检查结构、引用与路线。--release：另外要求没有占位数据、关键字段齐全、照片文件存在。
import fs from "node:fs";
import path from "node:path";
const args = process.argv.slice(2), release = args.includes("--release");
const file = args.find(a => !a.startsWith("--")) ?? "campus.json";
const d = JSON.parse(fs.readFileSync(file, "utf8")), dir = path.dirname(path.resolve(file));
const errors = [], err = m => errors.push(m);
const STATUS = ["placeholder", "unverified", "estimated", "verified", "conflict"];
const get = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);

const index = (list, label) => {
  const m = new Map();
  for (const x of list ?? []) {
    if (!x.id) err(`${label}: 有条目缺少 id`);
    else if (m.has(x.id)) err(`${label}: id 重复 ${x.id}`);
    m.set(x.id, x);
  }
  return m;
};
const src = index(d.sources, "sources"), photos = index(d.photos, "photos"), zones = index(d.zones, "zones");
const blds = index(d.buildings, "buildings"), nodes = index(d.navigation?.nodes, "nodes"), edges = index(d.navigation?.edges, "edges");
index(d.landmarks, "landmarks"); index(d.roomCodeRules, "roomCodeRules"); index(d.autoplayTests, "autoplayTests");
const ref = (map, id, where) => { if (id != null && !map.has(id)) err(`${where}: 找不到引用 ${id}`); };

for (const id of d.campus?.sourceIds ?? []) ref(src, id, "campus");
for (const p of photos.values()) { ref(blds, p.buildingId, p.id); ref(src, p.sourceId, p.id); }
for (const l of d.landmarks ?? []) { ref(nodes, l.nodeId, l.id); l.photoIds?.forEach(i => ref(photos, i, l.id)); l.sourceIds?.forEach(i => ref(src, i, l.id)); }
for (const r of d.roomCodeRules ?? []) {
  r.appliesTo?.forEach(i => ref(blds, i, r.id)); r.sourceIds?.forEach(i => ref(src, i, r.id));
  if (r.regex && r.example && !new RegExp(r.regex).test(r.example)) err(`${r.id}: example 不符合 regex`);
}
for (const b of blds.values()) {
  const w = `building ${b.id}`, g = b.geometry ?? {};
  if (!STATUS.includes(b.dataStatus)) err(`${w}: dataStatus 无效`);
  if (g.headingDeg != null && !(g.headingDeg >= 0 && g.headingDeg < 360)) err(`${w}: headingDeg 须在 0–359`);
  for (const k of ["widthM", "depthM", "heightM"]) if (g[k] != null && !(g[k] > 0)) err(`${w}: ${k} 须大于 0`);
  if (g.footprint?.length && g.footprint.length < 3) err(`${w}: footprint 至少 3 点`);
  ref(zones, b.zone, w);
  for (const f of Object.values(b.appearance?.facades ?? {})) f.photoIds?.forEach(i => ref(photos, i, w));
  for (const s of b.appearance?.signage ?? []) ref(photos, s.photoId, w);
  for (const e of b.entrances ?? []) {
    ref(nodes, e.nodeId, `${w} 入口`);
    const n = nodes.get(e.nodeId);
    if (n && n.buildingId !== b.id) err(`${w}: 入口节点 ${n.id} 不属于本栋`);
  }
  for (const f of b.guide?.floors ?? []) {
    if (!Number.isInteger(f.level) || f.level === 0) err(`${w}: 楼层 level 须为非 0 整数`);
    if (b.floors?.aboveGround != null && f.level > b.floors.aboveGround) err(`${w}: 导览 ${f.label} 超过楼层数`);
    if (b.floors?.basement != null && f.level < -b.floors.basement) err(`${w}: 导览 ${f.label} 超过地下层数`);
    f.spaces?.forEach(s => ref(nodes, s.nodeId, `${w} ${s.name}`));
  }
  for (const [p, s] of Object.entries(b.fieldStatus ?? {})) {
    if (get(b, p) === undefined) err(`${w}: fieldStatus 指向不存在的字段 ${p}`);
    if (!STATUS.includes(s.status)) err(`${w}: ${p} 状态无效`);
    if (s.status === "verified" && !s.sourceIds?.length) err(`${w}: ${p} 标为 verified 但没有来源`);
    if (s.status === "verified" && get(b, p) == null) err(`${w}: ${p} 标为 verified 但值为空`);
    s.sourceIds?.forEach(i => ref(src, i, `${w} ${p}`));
  }
  if (release && !b.isPlaceholder) {
    for (const p of ["names.official", "geometry.center.x", "geometry.center.z", "geometry.widthM", "geometry.depthM", "geometry.headingDeg", "floors.aboveGround", "guide.summary"]) {
      if (get(b, p) == null) err(`${w}: 发布前必填 ${p}`);
      else if (!["verified", "estimated"].includes(b.fieldStatus?.[p]?.status)) err(`${w}: ${p} 未标 verified 或 estimated`);
    }
    if (!b.entrances?.some(e => e.isMain && nodes.has(e.nodeId))) err(`${w}: 缺少已接入导航的主入口`);
  }
}

// 路网
const h = l => (l > 0 ? l - 1 : l) * (d.renderDefaults?.floorHeightM ?? 3.6);
const pos = n => [n.x, h(n.level), n.z], dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const adj = new Map([...nodes.keys()].map(k => [k, []]));
for (const n of nodes.values()) {
  ref(blds, n.buildingId, n.id);
  if (typeof n.x !== "number" || typeof n.z !== "number" || !Number.isInteger(n.level) || n.level === 0) err(`${n.id}: x/z/level 无效`);
}
for (const e of edges.values()) {
  ref(nodes, e.from, e.id); ref(nodes, e.to, e.id);
  const a = nodes.get(e.from), b = nodes.get(e.to);
  if (!a || !b) { if (!e.from || !e.to) err(`${e.id}: from/to 不可为空`); continue; }
  if (a.level !== b.level && !["stairs", "elevator", "ramp"].includes(e.type)) err(`${e.id}: 跨楼层只能用 stairs/elevator/ramp`);
  if (e.type === "stairs" && e.stepFree) err(`${e.id}: 楼梯不可标 stepFree`);
  const pts = [pos(a), ...(e.waypoints ?? []).map(p => [p.x, p.y ?? h(a.level), p.z]), pos(b)];
  const len = e.lengthM ?? pts.slice(1).reduce((s, p, i) => s + dist(pts[i], p), 0);
  adj.get(e.from).push({ to: e.to, len, e });
  if (e.bidirectional) adj.get(e.to).push({ to: e.from, len, e });
}
function route(s, t, stepFree) {
  const D = new Map([[s, 0]]), prev = new Map(), open = new Set([s]);
  while (open.size) {
    const u = [...open].reduce((a, b) => (D.get(a) <= D.get(b) ? a : b));
    open.delete(u);
    if (u === t) { const p = [t]; while (p[0] !== s) p.unshift(prev.get(p[0])); return { path: p, len: D.get(t) }; }
    for (const { to, len, e } of adj.get(u) ?? []) {
      if (stepFree && e.stepFree !== true) continue;
      if (D.get(u) + len < (D.get(to) ?? Infinity)) { D.set(to, D.get(u) + len); prev.set(to, u); open.add(to); }
    }
  }
  return null;
}
for (const t of d.autoplayTests ?? []) {
  ref(nodes, t.startNodeId, t.id); ref(nodes, t.targetNodeId, t.id);
  t.expect.mustPassNodeIds?.forEach(i => ref(nodes, i, t.id));
  const r = route(t.startNodeId, t.targetNodeId, t.options?.stepFreeOnly);
  if (!!r !== t.expect.reachable) { err(`${t.id}: 可达性与预期不符`); continue; }
  if (!r) continue;
  for (const i of t.expect.mustPassNodeIds ?? []) if (!r.path.includes(i)) err(`${t.id}: 路线没有经过 ${i}`);
  if (t.expect.maxRouteLengthM != null && r.len > t.expect.maxRouteLengthM) err(`${t.id}: 路线 ${r.len.toFixed(1)}m 超过上限`);
  console.log(`路线 ${t.id}: ${r.len.toFixed(1)}m  ${r.path.join(" > ")}`);
}
const gates = [...nodes.values()].filter(n => n.type === "gate");
if (nodes.size && !gates.length) err("导航缺少 gate 节点");
for (const b of blds.values()) for (const e of b.entrances ?? [])
  if (gates.length && nodes.has(e.nodeId) && !gates.some(g => route(g.id, e.nodeId, false))) err(`${b.id}: 从校门走不到入口 ${e.id}`);

if (release) {
  const scan = (v, p) => {
    if (typeof v === "string" && v.includes("示例占位")) err(`占位文字残留: ${p}`);
    if (v && typeof v === "object") { if (v.isPlaceholder) err(`占位条目残留: ${p} (${v.id})`); else for (const k in v) scan(v[k], `${p}.${k}`); }
  };
  for (const k in d) if (!k.startsWith("_")) scan(d[k], k);
  if (d.coordinateSystem.origin.lat == null || d.coordinateSystem.origin.lon == null) err("坐标原点的经纬度未填");
  if (!blds.size) err("没有任何建筑");
  for (const p of photos.values()) if (!p.file || !fs.existsSync(path.join(dir, p.file))) err(`${p.id}: 照片文件不存在 ${p.file}`);
}
errors.forEach(e => console.error("✗ " + e));
console.log(errors.length ? `未通过：${errors.length} 个问题` : "通过");
process.exit(errors.length ? 1 : 0);
