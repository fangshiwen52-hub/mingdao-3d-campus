// 依 campus.json 建立整座校園，同時收集碰撞與可行走面。
import * as THREE from 'three';
import { rng, area, inside, nearest, normal, offset, Buckets, makeMaterials, groundMaterials, courtTexture, textTexture, cv, tex, LOW } from './kit.js';
import { initInteriors, getInteriorHoles } from './interiors.js';

export function buildWorld(D, scene, roomKind = () => 0) { // roomKind(x, z, y)：0 教室、1 廁所、2 辦公室等，決定窗內看得到什麼
  const U = D.coordinateSystem.mapScale.metersPerPdfPoint / .1052; // 手放物件的座標是以舊比例 0.1052 量的
  const { M, night } = makeMaterials(), GM = groundMaterials(), S = new Buckets(), GL = new Buckets(), R = rng(5);
  // 不同材質共用同一平面時，固定誰在上面：地磚最前、屋頂與天花最後
  for (const [k, r] of Object.entries({ floor: -3, granite: -2, slabUnder: 1, roof: 3, rooflight: 2, rooftop: 2 })) if (M[k]) Object.assign(M[k], { polygonOffset: true, polygonOffsetFactor: r * .4, polygonOffsetUnits: r * 4 });
  const slabs = [], basements = [];
  const colliders = [], walk = [], signMeshes = [], roofTrees = [];
  const solid = (poly, y0, y1) => { const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]); colliders.push({ poly, y0, y1, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }); };
  const surface = (poly, y) => { const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]); walk.push({ poly, y: typeof y === 'function' ? y : () => y, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }); };
  const boxed = (poly, y) => { const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]); return { poly, y: () => y, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; };
  const orient = p => area(p) < 0 ? [...p].reverse() : p;
  const rect = (x, z, w, d, ux = 1, uz = 0) => { const p = (s, t) => [x + ux * w / 2 * s - uz * d / 2 * t, z + uz * w / 2 * s + ux * d / 2 * t]; return [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)]; };
  const block = (m, x, z, w, d, y0, y1, ux, uz, top) => { S.box(m, x, z, w, d, y0, y1, ux, uz, top); solid(rect(x, z, w, d, ux, uz), y0, y1); };

  function sign({ text, x, z, y, nx, nz, h, color, vertical }) {
    const { t, ratio } = textTexture(text, { color, vertical }), n = [...text].length, H = vertical ? h * n : h;
    const o = new THREE.Mesh(new THREE.PlaneGeometry(H * ratio, H), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: .25, roughness: .6 }));
    o.position.set(x, y, z); o.rotation.y = Math.atan2(nx, nz); scene.add(o); signMeshes.push(o); return o;
  }

  // ---------- 地面 ----------
  const base = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: GM.street.map.clone(), roughness: .95 }));
  base.material.map.repeat.set(520, 520); base.position.y = -.02; base.receiveShadow = true; base.renderOrder = -100; scene.add(base);
  // 樓梯通往地下一樓的地方不畫地面（含明倫堂 B1 梯洞）
  const holes = D.landmarks.filter(l => l.type === 'basement').map(l => l.hole).concat(getInteriorHoles());
  if (holes.length) { const O = holes.map(h => new THREE.Vector4(h[0][0], h[0][1], h[1][0] - h[0][0], h[1][1] - h[0][1])), V = holes.map(h => new THREE.Vector2(h[3][0] - h[0][0], h[3][1] - h[0][1])), n = holes.length;
    for (const m of [base.material, ...Object.values(GM)]) {
      const prevCompile = m.onBeforeCompile;
      const prevKey = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
      m.customProgramCacheKey = () => `${prevKey}-hole${n}`;
      m.onBeforeCompile = (s, renderer) => {
        if (prevCompile) prevCompile.call(m, s, renderer);
        s.uniforms.hO = { value: O }; s.uniforms.hV = { value: V };
        s.vertexShader = 'varying vec2 vHole;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vHole = (modelMatrix * vec4(position, 1.)).xz;');
        s.fragmentShader = `varying vec2 vHole; uniform vec4 hO[${n}]; uniform vec2 hV[${n}];\n` + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n for (int i = 0; i < ${n}; i++) { vec2 d = vHole - hO[i].xy; float a = dot(d, hO[i].zw) / dot(hO[i].zw, hO[i].zw), b = dot(d, hV[i]) / dot(hV[i], hV[i]); if (a > 0. && a < 1. && b > 0. && b < 1.) discard; }`);
      };
    } }
  let order = -99; const layer = b => { for (const [k, x] of b.b) { const o = new THREE.Mesh(b.geometry(x), GM[k]); o.receiveShadow = true; o.renderOrder = order; o.frustumCulled = false; scene.add(o); } order += .5; };
  const curbKinds = { grass: ['granite', .16], water: ['granite', .45] };
  for (const g of D.ground.layers) {
    const p = orient(g.footprint), b = new Buckets(); b.cap(g.kind, p, 0, true, 1); layer(b);
    const c = g.flush ? null : curbKinds[g.kind], onTrack = (a, b) => D.ground.layers.some(t => t.kind === 'track' && [.02, .25, .5, .75, .98].some(k => inside(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, t.footprint)));
    if (c && g.id !== 'g46') p.forEach((a, i) => { const b = p[(i + 1) % p.length], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)), f = k => [a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]; let s0 = -1; for (let k = 0; k <= m; k++) { const ok = k < m && !onTrack(f(k), f(k + 1)); if (ok && s0 < 0) s0 = k; if (!ok && s0 >= 0) { S.strip(c[0], [f(s0), f(k)], .22, 0, c[1]); s0 = -1; } } }); // 路緣石不畫在跑道上
    if (g.kind === 'water') solid(p, -1, .8);
    if (g.id === 'g66') lotus(p); if (g.id === 'pavilion-pond') cascade(g.footprint);
    if (g.kind === 'parking') parking(p);
  }
  function lotus(p) { // 明謹大樓旁的蓮池（使用者口述有蓮花）：浮葉、挺水葉與蓮花，數量和位置為示意
    let q = 7; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, xs = p.map(v => v[0]), zs = p.map(v => v[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const spots = (n, gap) => { const o = []; for (let t = 0; t < 4000 && o.length < n; t++) { const c = [x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0)]; if ([[gap, 0], [-gap, 0], [0, gap], [0, -gap]].every(d => inside(c[0] + d[0], c[1] + d[1], p)) && o.every(e => Math.hypot(e[0] - c[0], e[1] - c[1]) > gap * 1.25)) o.push(c); } return o; };
    const merge = gs => { const pos = [], col = []; for (const [g, c] of gs) { const n = g.index ? g.toNonIndexed() : g, a = n.attributes.position, k = new THREE.Color(c); for (let i = 0; i < a.count; i++) { pos.push(a.getX(i), a.getY(i), a.getZ(i)); col.push(k.r, k.g, k.b); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g; };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide }), D3 = new THREE.Object3D();
    const put = (g, list, s0, s1, y, tint) => { const o = new THREE.InstancedMesh(g, mat, list.length), c = new THREE.Color(); list.forEach((v, i) => { D3.position.set(v[0], y + rnd() * .03, v[1]); D3.rotation.set(0, rnd() * 6.28, 0); D3.scale.setScalar(s0 + rnd() * (s1 - s0)); D3.updateMatrix(); o.setMatrixAt(i, D3.matrix); const k = 1 - rnd() * tint; o.setColorAt(i, c.setRGB(k, k, k * .9)); }); o.receiveShadow = true; o.frustumCulled = false; scene.add(o); };
    const petal = (len, w, lean, y, a) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, y, 0, len * .55, y + lean * .5, -w, len * .55, y + lean * .5, w, len * .55, y + lean * .5, w, len * .55, y + lean * .5, -w, len, y + lean, 0], 3)).rotateY(a);
    const stem = h => [new THREE.CylinderGeometry(.018, .022, h, 5, 1, true).translate(0, h / 2, 0), '#5f8a3c'], pads = spots(LOW ? 60 : 95, .42), tall = spots(LOW ? 16 : 26, .6), bloom = spots(LOW ? 10 : 16, .7);
    put(merge([[new THREE.CircleGeometry(.5, 16, .2, 5.9).rotateX(-Math.PI / 2), '#4f8f45']]), pads, .6, 1.1, .05, .35);
    put(merge([stem(.75), [new THREE.ConeGeometry(.48, .14, 14, 1, true).rotateX(Math.PI).translate(0, .8, 0), '#5d9c4b']]), tall, .7, 1.15, 0, .3);
    put(merge([stem(.9), ...Array.from({ length: 8 }, (_, i) => [petal(.25, .075, .1, .9, i * .785), '#ef9fbe']), ...Array.from({ length: 6 }, (_, i) => [petal(.17, .06, .2, .9, i * 1.047 + .4), '#f8c9da']), [new THREE.CylinderGeometry(.055, .03, .07, 8).translate(0, .96, 0), '#e2c64a']]), bloom, .8, 1.15, 0, .12);
  }
  function cascade(f) { // 兆棠亭旁池塘（優先修正 B）：高處縮成一小塊、四周種矮灌木與觀葉植物半遮住，方向可一鍵反轉
    const FLOW_REVERSE = true; // true = 與舊版相反方向流進大池（待使用者確認現場方向時，改此布林即可反轉）
    const mapT = t => FLOW_REVERSE ? 1 - t : t;
    const at = (s, t, y) => { const T = mapT(t); return [f[0][0] + (f[1][0] - f[0][0]) * s + (f[3][0] - f[0][0]) * T, y, f[0][1] + (f[1][1] - f[0][1]) * s + (f[3][1] - f[0][1]) * T]; };
    const R4 = (a, b, c, d) => orient([at(a, c, 0), at(b, c, 0), at(b, d, 0), at(a, d, 0)].map(v => [v[0], v[2]]));
    const map = new THREE.CanvasTexture(cv(128, 128, g => { g.fillStyle = '#4fa1b8'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 100; i++) { g.fillStyle = `rgba(255,255,255,${.12 + (i * 37 % 20) / 80})`; const y = i * 53 % 128, h = 16 + i * 29 % 38; for (const k of [0, -128]) g.fillRect(i * 71 % 128, y + k, 1.5 + i % 3, h); } })); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace;
    const P = [], U = [], quad = (a, b, c, d, v0, v1) => { P.push(...a, ...d, ...b, ...b, ...d, ...c); U.push(0, v0, 0, v1, 2.5, v0, 2.5, v0, 0, v1, 2.5, v1); };
    // t=0 為高處出水小池，往 t 增大的方向流進大池；切換 FLOW_REVERSE 會同時翻轉幾何位置與流動方向
    const tiers = [[.56, .94, .03, .27, .92], [.46, .96, .27, .44, .46]]; let v = 0;
    tiers.forEach(([s0, s1, t0, t1, y], i) => {
      const low = i ? .02 : tiers[1][4];
      S.prism(R4(s0, s1, t0, t1), 0, y - .06, 'granite', 'granite');
      solid(R4(s0, s1, t0, t1), -1, 1.4);
      for (const q of [[s0, s0 + .05, t0, t1], [s1 - .05, s1, t0, t1], ...(i ? [] : [[s0, s1, t0, t0 + .06]])]) S.prism(R4(...q), y - .06, y + .14, 'granite', 'granite');
      const a = s0 + .05, b = s1 - .05;
      // 水面貼圖 UV：v 從出水口（v0）往跌水下游（v0 - len）遞減，搭配 offset.y 遞增即可穩定由高處流向大池
      quad(at(a, t0, y), at(b, t0, y), at(b, t1 + .008, y), at(a, t1 + .008, y), v, v - .75); v -= .75;
      quad(at(a, t1 + .008, y), at(b, t1 + .008, y), at(b, t1 + .032, low), at(a, t1 + .032, low), v, v - .38); v -= .38;
    });
    // 高處小石池四周矮灌木與觀葉植物半遮住（保留正面出水口可見）
    const shrubs = [
      [.54, .08, .72, .05], [.72, .04, .92, .05], [.9, .09, .86, .05],
      [.97, .24, .78, .02], [.51, .26, .62, .02], [.97, .4, .58, 0],
    ];
    for (const [s, t, sz, by] of shrubs) { const p3 = at(s, t, by); roofTrees.push([p3[0], p3[2], 'shrub', sz, by]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals();
    const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: .18, metalness: .05, side: THREE.DoubleSide })); o.receiveShadow = true;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) o.onBeforeRender = () => { map.offset.y = (performance.now() / 2200) % 1; };
    scene.add(o);
  }
  function parking(p) { // 停車格為示意
    let k = 0, best = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) best = L, k = i; });
    const a = p[k], b = p[(k + 1) % p.length], n = normal(a, b), u = [(b[0] - a[0]) / best, (b[1] - a[1]) / best], q = new Buckets();
    for (let s = 2; s < best - 2; s += 2.5) { const A = [a[0] + u[0] * s - n[0] * .6, a[1] + u[1] * s - n[1] * .6], B = [A[0] - n[0] * 5, A[1] - n[1] * 5]; if (inside(...A, p) && inside(...B, p)) q.flat('line', [A, B], .1); } layer(q);
  }
  { // 第二校門前的黃網線與斑馬線，依 2024 正射影像位置推估
    const q = new Buckets(), A = [-99.9, 209.6], B = [-86.6, 231.6], C = [-95.6, 236.4], E = [-110.2, 217], mx = (p, r, t) => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t];
    for (let k = 0; k <= 14; k++) q.flat('yellow', [mx(A, B, k / 14), mx(E, C, k / 14)], k % 14 ? .1 : .2); for (let k = 0; k <= 8; k++) q.flat('yellow', [mx(A, E, k / 8), mx(B, C, k / 8)], k % 8 ? .1 : .2);
    for (let k = 0; k < 9; k++) { const c = mx([-110.9, 214.9], [-101.5, 207.6], (k + .5) / 9); q.flat('line', [[c[0] - .75, c[1] - .95], [c[0] + .75, c[1] + .95]], .5); } layer(q); }
  { const q = new Buckets(); for (const l of D.ground.trackLines) q.flat('line', l, .09, true); for (const l of D.ground.straightLines) q.flat('line', l, .07); layer(q); }
  { // 足球場線與球門
    const p = D.ground.pitch, q = new Buckets(), c = [0, 1].map(k => p.reduce((s, v) => s + v[k], 0) / p.length), inn = offset(orient(p), -1.2); q.flat('line', inn, .1, true);
    const mids = inn.map((a, i) => { const b = inn[(i + 1) % inn.length]; return { m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L: Math.hypot(b[0] - a[0], b[1] - a[1]), u: [b[0] - a[0], b[1] - a[1]] }; }).sort((a, b) => a.L - b.L);
    q.flat('line', [mids[mids.length - 1].m, mids[mids.length - 2].m], .1); const ring = []; for (let i = 0; i < 40; i++) ring.push([c[0] + 7 * Math.cos(i * .157), c[1] + 7 * Math.sin(i * .157)]); q.flat('line', ring, .1, true); layer(q);
    for (const e of mids.slice(0, 2)) { const u = [e.u[0] / e.L, e.u[1] / e.L]; for (const s of [-2.5, 2.5]) S.cyl('white', e.m[0] + u[0] * s, e.m[1] + u[1] * s, .06, 0, 2.1, 6); S.box('white', e.m[0], e.m[1], 5.1, .12, 2.05, 2.17, ...u); }
  }
  for (const c of D.ground.courts) {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(c.lengthM, c.widthM).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: courtTexture(c.type), roughness: .9, depthTest: false, depthWrite: false }));
    o.position.set(c.center[0], 0, c.center[1]); o.rotation.y = -c.angle; o.receiveShadow = true; o.renderOrder = order; scene.add(o);
    const u = [Math.cos(c.angle), Math.sin(c.angle)], at = (s, t = 0) => [c.center[0] + u[0] * s - u[1] * t, c.center[1] + u[1] * s + u[0] * t];
    if (c.type.startsWith('bas')) for (const s of [-1, 1]) { const [x, z] = at(s * (c.lengthM / 2 + .9)), [bx, bz] = at(s * (c.lengthM / 2 - 1.2)), [mx, mz] = at(s * (c.lengthM / 2 - .15)), [rx, rz] = at(s * (c.lengthM / 2 - 1.6)); block('blue', x, z, .3, .3, 0, 3.3, ...u); S.box('blue', mx, mz, 2.2, .16, 3.15, 3.35, ...u); S.box('white', bx, bz, .06, 1.8, 2.9, 3.95, ...u); S.cyl('red', rx, rz, .23, 3.02, 3.06, 10); }
    else { for (const s of [-1, 1]) { const [x, z] = at(0, s * (c.widthM / 2 + .5)); block('metal', x, z, .1, .1, 0, c.type === 'volleyball' ? 2.4 : 1.55, ...u); } }
  }
  { // 道路標線：中山路沿校地北界推估，為示意
    const q = new Buckets(), d = [.9373, -.3485], n = [-.3485, -.9373], a = [(-64.2 + n[0] * 14) * U, (-.7 + n[1] * 14) * U];
    for (const o of [-.15, .15]) q.flat('yellow', [[a[0] - d[0] * 150 + n[0] * o, a[1] - d[1] * 150 + n[1] * o], [a[0] + d[0] * 260 + n[0] * o, a[1] + d[1] * 260 + n[1] * o]], .1);
    for (let s = -150; s < 260; s += 8) for (const o of [-4, 4]) q.flat('line', [[a[0] + d[0] * s + n[0] * o, a[1] + d[1] * s + n[1] * o], [a[0] + d[0] * (s + 3.5) + n[0] * o, a[1] + d[1] * (s + 3.5) + n[1] * o]], .11); layer(q);
  }

  // ---------- 建築 ----------
  const wallMat = { white: 'white', aged: 'aged', neutral: 'neutral', concrete: 'concrete', tan: 'tan', gray: 'gray', darkglass: 'darkglass', elevglass: 'elevglass' };
  const RECESS = { c: -2.5, C: -2.7, k: -2.8, D: -.7, w: -.35, s: -.15, n: -.12, H: -.3, h: -.7, L: -.1, G: -.05, g: -.1, B: 0, e: -.9, p: 0, b: 0, t: 0, a: -.3, m: 0 };
  const TEX = { C: 'c', k: 'c', b: null, t: 's' };
  const Rv = rng(9), cell = (f, kind = 0) => { const o = ((Rv() * 4) | 0) + kind * 64; return [o, 0, o + f, 0, o + f, 1, o, 1]; }; // 從四格樣子裡挑一格
  function buildPart(bd, pt) {
    let p = pt.footprint, st = pt.facadeStyles, gaps = pt.gaps ?? []; const I = pt.interior; const n = p.length, fh = pt.floorHeightM, W = pt.palette === 'white' && st.every(s => s === 'n') ? 'neutral' : wallMat[pt.palette];
    if (area(p) < 0) { p = [...p].reverse(); st = [...st.slice(0, n - 1)].reverse().concat(st[n - 1]); }
    const core = offset(p, st.map(s => RECESS[s])), y = l => l * fh, B = pt.baseLevel, V = pt.voidLevels, F = pt.floors, top = y(B + F);
    const gapped = (a, b, l = 1) => gaps.some(g => (g[3] ?? [1]).includes(l) && Math.hypot((a[0] + b[0]) / 2 - g[0], (a[1] + b[1]) / 2 - g[1]) < g[2]);
    const at = (i, t, o = 0) => { const a = p[i], b = p[(i + 1) % n], N = normal(a, b); return [a[0] + (b[0] - a[0]) * t + N[0] * o, a[1] + (b[1] - a[1]) * t + N[1] * o]; };
    const len = i => { const a = p[i], b = p[(i + 1) % n]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }, dir = i => { const a = p[i], b = p[(i + 1) % n], L = len(i) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    const outA = offset(p, .14), outB = offset(p, -.12);
    const band = (i, y0, y1, m = W, A = outA, Bz = outB) => { const j = (i + 1) % n; S.wall(m, A[i], A[j], y0, y1); S.wall(m, Bz[j], Bz[i], y0, y1); S.cap(m, [A[i], A[j], Bz[j], Bz[i]], y1); S.cap(m, [A[i], A[j], Bz[j], Bz[i]], y0, false); };
    // 樓板
    for (let l = B + (B ? 0 : 1); l <= B + F; l++) { if (l <= B + V && l > B && V) { if (l < B + V) continue; } if (l === B && V) continue; const t = pt.deck ? .3 : .28; if (pt.deck && l === B + F && pt.roof === 'none') continue; for (const q of I && l < B + I.levels + (I.roofWalk ? 1 : 0) ? I.slabs : [p]) { S.prism(offset(orient(q), pt.deck ? .055 : .03), y(l) - t, y(l), W, l === B + F ? 'roof' : 'floor', 'slabUnder'); slabs.push(boxed(q, y(l))); if ((l < B + F || I?.roofWalk || pt.roofWalk) && (bd.id === 'mingdao' || pt.deck || pt.walk)) surface(offset(orient(q), I ? .05 : .08), y(l)); } }
    // 主體牆面
    const solidFrom = y(B + V);
    const mcElev = bd.id === 'mingcheng' && Boolean(pt.lift);
    if (!pt.deck && !mcElev) {
      for (let i = 0; i < n; i++) {
        const s = st[i], a = core[i], b = core[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .05) continue;
        const N = normal(a, b), key = s in TEX ? TEX[s] : s;
        if (s === 'a') { luntang(a, b, N, L); continue; }
        // 出入口：開口所在的那一段改成素牆、留洞、加門楣
        const eL = Math.hypot(b[0] - a[0], b[1] - a[1]), eu = [(b[0] - a[0]) / eL, (b[1] - a[1]) / eL], along = q => (q[0] - a[0]) * eu[0] + (q[1] - a[1]) * eu[1], off = q => Math.abs((q[0] - a[0]) * eu[1] - (q[1] - a[1]) * eu[0]), pq = t => [a[0] + eu[0] * t, a[1] + eu[1] * t];
        const holes = (I?.openings ?? []).filter(o => off(o.a) < 1.2 && off(o.b) < 1.2 && Math.min(along(o.a), along(o.b)) > -.4 && Math.max(along(o.a), along(o.b)) < eL + .4).map(o => ({ t: [along(o.a), along(o.b)].sort((x, y) => x - y), levels: o.levels }));
        const cut = (t0, t1, l) => { const h = holes.find(h => h.levels.includes(l) && h.t[0] < t1 && h.t[1] > t0); if (!h) return false; const u0 = Math.max(t0, h.t[0]), u1 = Math.min(t1, h.t[1]); if (u0 > t0 + .02) S.wall(W, pq(t0), pq(u0), y(l), y(l + 1)); if (u1 < t1 - .02) S.wall(W, pq(u1), pq(t1), y(l), y(l + 1)); S.wall(W, pq(u0), pq(u1), y(l) + 2.7, y(l + 1)); return true; };
        for (const h of holes) for (let l = B + V; l < B + F; l++) if (!h.levels.includes(l)) { const c = pq((h.t[0] + h.t[1]) / 2); solid(rect(c[0], c[1], h.t[1] - h.t[0] + .3, .3, ...eu), y(l), y(l + 1));
          if (I && l < B + I.levels) { // 走廊盡頭沒有出口的樓層：外牆從裡面看是透明的，補上窗台、窗框與窗楣
            const [t0, t1] = h.t, e = .28, w = t1 - t0 + .3, c = pq((t0 + t1) / 2), box = (m, t, d, y0, y1, k = .16) => { const q = pq(t); S.box(m, q[0], q[1], d, k, y(l) + y0, y(l) + y1, ...eu); };
            const Wd = bd.id === 'mingheng' ? 'concrete' : W; // 明衡是灰色水泥外牆，窗台補牆不能用白色
            box(Wd, (t0 + t1) / 2, w, 0, 1.05); box(Wd, (t0 + t1) / 2, w, 2.5, fh); for (const t of [t0 - .15 + e / 2, t1 + .15 - e / 2]) box(Wd, t, e, 1.05, 2.5); for (const v of [1.05, 2.44]) box('metal', (t0 + t1) / 2, w - e * 2, v, v + .06, .1); for (const t of [t0 + e - .12, (t0 + t1) / 2, t1 - e + .12]) box('metal', t, .06, 1.05, 2.5, .1);
          } }
        if (key === 'p' || pt.palette === 'gray') { if (holes.length) { for (let l = B + V; l < B + F; l++) if (!cut(0, eL, l)) S.wall(W, a, b, y(l), y(l + 1)); } else if (gaps.some(g => g[3] && Math.hypot((a[0] + b[0]) / 2 - g[0], (a[1] + b[1]) / 2 - g[1]) < g[2])) { for (let l = B + V; l < B + F; l++) if (!gapped(a, b, l)) S.wall(W, a, b, y(l), y(l + 1)); } else S.wall(W, a, b, solidFrom, top); continue; }
        const bay = s === 'm' ? 7.4 : s === 'h' ? 5.7 : s === 'G' ? 5 : s === 'g' || s === 'D' ? 3.6 : 4.2, nb = bd.id === 'mingjin' && s === 'L' ? 4 : Math.max(1, Math.round(L / bay)), full = s === 'm';
        for (let l = B + V; l < (full ? B + V + 1 : B + F); l++) for (let k = 0; k < nb; k++) {
          const q = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], f = Math.min(1, L / bay / nb * 1.0), dark = pt.dark && l < B + pt.dark;
          // 明謹大樓（對照圖 06）＋明遠大樓（對照圖 07）：合併保留 elevglass、mjglass、mjtopwin 與明遠實牆寬窗／10F 內退玻璃
          const isMyTop10 = bd.id === 'mingyuan' && s === 'G' && l === B + F - 1;
          const kk = dark ? 'd' : key === 'g' && pt.palette === 'darkglass' ? (bd.id === 'mingzhi' ? 'elevglass' : 'k') : bd.id === 'mingjin' && key === 'g' ? 'mjglass' : bd.id === 'mingjin' && s === 'L' && l === B + F - 1 ? 'mjtopwin' : isMyTop10 ? 'k' : bd.id === 'mingyuan' && s === 'G' && i === 7 ? 'mywide' : bd.id === 'mingheng' && s === 'H' ? 'mhwin' : key;
          if (holes.length && cut(k / nb * L, (k + 1) / nb * L, l)) continue;
          if (isMyTop10) {
            const cA = [q(k / nb)[0] - N[0] * .45, q(k / nb)[1] - N[1] * .45], cB = [q((k + 1) / nb)[0] - N[0] * .45, q((k + 1) / nb)[1] - N[1] * .45];
            S.wall('k*', cA, cB, y(l), y(l + 1), cell(f, 0));
          } else {
            S.wall(kk === 'elevglass' ? kk : kk + (R() < .5 ? '*' : ''), q(k / nb), q((k + 1) / nb), y(l), y(l + 1), kk === 'elevglass' ? [0, 0, 1, 0, 1, 1, 0, 1] : cell(f, kk === 'c' ? roomKind(...q((k + .5) / nb), y(l)) : 0));
          }
        }
      }
      if (V) S.cap('slabUnder', core, solidFrom, false);
      if (!I) { if (bd.id !== 'minglun') solid(core, solidFrom, top); }
      else {
        for (const q of I.solids) solid(q, solidFrom, top); if (I.levels < F) for (const q of I.hall) solid(q, y(B + I.levels), top);
        for (const q of I.ground ?? I.hall) S.cap('floor', orient(q), .05); for (const e of I.extra) { S.prism(orient(e.footprint), 0, e.y, 'granite', 'floor'); surface(e.footprint, e.y); }
        for (const [a, b] of I.walls) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nb = Math.max(1, Math.round(L / 4.2)), q = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], f = Math.min(1, L / 4.2 / nb); for (let l = B; l < B + I.levels; l++) for (let k = 0; k < nb; k++) { if (L < 2.6) S.wall('white', q((k + 1) / nb), q(k / nb), y(l), y(l + 1)); else S.wall('c' + (R() < .5 ? '*' : ''), q((k + 1) / nb), q(k / nb), y(l), y(l + 1), cell(f, roomKind(...q((k + .5) / nb), y(l)))); } }
        for (const [x, z, r] of I.lights) for (let l = B; l < B + I.levels; l++) S.box('ceillight', x, z, 1.3, .22, y(l + 1) - .36, y(l + 1) - .29, Math.cos(r), Math.sin(r));
      }
    } else if (mcElev) {
      solid(core, solidFrom, top);
    }
    if (B === 0 && !V && st.some(q => 'cCk'.includes(q))) { S.cap('floor', p, .06); }
    // 立面層次
    const doorAt = (c, l, m = .3) => I?.openings.some(o => o.levels.includes(l) && Math.hypot(o.a[0] - o.b[0], o.a[1] - o.b[1]) / 2 + m > Math.hypot((o.a[0] + o.b[0]) / 2 - c[0], (o.a[1] + o.b[1]) / 2 - c[1])), upright = (c, m, draw, lo = solidFrom, hi = top) => { let from = lo; for (let l = B; l < B + F; l++) if (doorAt(c, l, m)) { if (y(l) > from + .05) draw(from, y(l)); from = Math.max(from, y(l) + 2.7); } if (hi > from + .05) draw(from, hi); }; // 直立構件遇到門口就斷開
    const holes0 = i => I?.openings.some(o => o.levels.includes(0) && [o.a, o.b].every(q => { const e = nearest(q[0], q[1], p[i], p[(i + 1) % n]); return Math.hypot(e[0] - q[0], e[1] - q[1]) < 1.2; }));
    // 輸智大樓與明智樓（第 12 批，照片 03、04）：排除第一校門門廳 pt.gate；不動碰撞、招牌或天花板亮度
    const sz = (bd.id === 'shuzhi' || bd.id === 'mingzhi') && !pt.gate;
    const mrAll = bd.id === 'mingren' && !pt.gate;
    const szElev = bd.id === 'mingzhi' && pt.palette === 'darkglass';
    const szA = offset(p, .18), szLip = offset(p, .24);
    // 明道樓陽台（照片 02、03、27、34）：厚實波浪白色橫帶＋兩階厚下緣線腳＋白色扶手與立柱；尺寸為目視推估
    const lipA = offset(p, bd.id === 'mingdao' ? .56 : .34), lipMid = offset(p, .34), lipD = offset(p, .68), lipD2 = offset(p, .48), lipB = offset(p, .13), sill = (i, d, h0, h1, l, m = W) => { const c = at(i, .5, d); S.box(m, c[0], c[1], len(i) + .03, .05, y(l) + h0, y(l) + h1, ...dir(i)); };
    const balcony = (i, l) => {
      if (bd.id !== 'mingdao') return;
      band(i, y(l) - .68, y(l) - .42, W, lipA, lipB);
      if (!LOW) {
        band(i, y(l) - .42, y(l) - .18, W, lipMid, lipB);
        sill(i, .16, .72, .78, l, W);
        sill(i, -.12, .94, .99, l, 'white');
        const L = len(i), k = Math.max(1, Math.round(L / 1.4));
        for (let j = 0; j < k; j++) { const c = at(i, (j + .5) / k, -.05); S.box('white', c[0], c[1], .055, .07, y(l) + .72, y(l) + 1.15, ...dir(i)); }
      }
      const c = at(i, .5, .01); S.box('white', c[0], c[1], len(i) + .04, .09, y(l) + 1.12, y(l) + 1.2, ...dir(i));
    };
    let run = 0;
    for (let i = 0; i < n; i++) {
      const s = st[i], L = len(i), u = dir(i), N = normal(p[i], p[(i + 1) % n]);
      if ('cCkb'.includes(s)) {
        for (let l = Math.max(1, B + (V || 0) + (pt.deck ? 0 : 0)); l < B + F; l++) {
          const holed = gaps.some(g => (g[3] ?? [1]).includes(l)) && (bd.id !== 'mingdao' || Array.from({ length: Math.max(1, Math.ceil(L / .8)) }, (_, k, q = Math.max(1, Math.ceil(L / .8))) => gapped(at(i, k / q), at(i, (k + 1) / q), l)).some(Boolean));
          if (holed) { const parts = Math.max(1, Math.ceil(L / .8)); for (let k = 0; k < parts; k++) { const a = at(i, k / parts), b = at(i, (k + 1) / parts); if (gapped(a, b, l)) continue; if (parts === 1) band(i, y(l) - .5, y(l) + .72); else { const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; S.box(W, c[0], c[1], L / parts + .05, .26, y(l) - .5, y(l) + .72, ...u); } const c = at(i, (k + .5) / parts); S.box('glassrail', c[0], c[1], L / parts, .05, y(l) + .72, y(l) + 1.12, ...u); solid(rect(c[0], c[1], L / parts + .1, .3, ...u), y(l) - .4, y(l) + 1.1); } continue; }
          if (s === 'k') {
            // 明謹北側陽台（對照圖 06）：中灰色欄板加橫向金屬管，最頂層改淺色磚配深灰線腳
            const mj = bd.id === 'mingjin', mjTop = mj && l === B + F - 1;
            band(i, y(l) - .55, y(l) + .35, mjTop ? 'creamtile' : mj ? 'mjgray' : W);
            if (mjTop) {
              band(i, y(l) - .62, y(l) - .46, 'roofdark', offset(p, .22), outB);
              band(i, y(l) + .32, y(l) + .46, 'roofdark', offset(p, .2), outB);
            }
            if (!LOW && mj) {
              const nb = Math.max(2, Math.round(L / .9));
              for (let j = 1; j < nb; j++) { const bc = at(i, j / nb, 0); S.box('metal', bc[0], bc[1], .035, .04, y(l) + .35, y(l) + 1.08, ...u); }
            }
            for (const h of [.55, .8, 1.05]) { const c = at(i, .5); S.box('metal', c[0], c[1], L, .055, y(l) + h, y(l) + h + .055, ...u); }
          }
          else if (s === 'C' || s === 'b') { band(i, y(l) - (bd.id === 'mingdao' ? .68 : .5), y(l) + (bd.id === 'mingdao' ? .76 : .72)); balcony(i, l); const c = at(i, .5); S.box(bd.id === 'mingdao' ? 'mdtealglass' : 'glassrail', c[0], c[1], L, bd.id === 'mingdao' ? .07 : .05, y(l) + .72, y(l) + 1.12, ...u); if (bd.id === 'mingdao') solid(rect(c[0], c[1], L + .1, .3, ...u), y(l) - .4, y(l) + 1.1); }
          else {
            const mr = bd.id === 'mingren';
            if (sz || mr) {
              // 輸智／明智／明仁（照片 03、04、05）：加寬加厚連續白色橫帶（外側限 0.18m 以免遮住 out=0.25m 紅字招牌），上方留縫加細長扶手
              band(i, y(l) - .54, y(l) + .9, W, szA, outB);
              band(i, y(l) - .54, y(l) - .34, W, szLip, outB);
              const rc = at(i, .5, .04);
              S.box('metal', rc[0], rc[1], L + .04, .06, y(l) + 1.09, y(l) + 1.15, ...u);
              if (!LOW) {
                const np = Math.max(2, Math.round(L / 2.2));
                for (let j = 0; j <= np; j++) {
                  const pc = at(i, Math.min(1 - .1 / L, Math.max(.1 / L, j / np)), .04);
                  S.box('metal', pc[0], pc[1], .05, .05, y(l) + .9, y(l) + 1.09, ...u);
                }
              }
            } else {
              band(i, y(l) - .45, y(l) + .84);
              const c = at(i, .5, .07);
              S.box('roofdark', ...at(i, .5), L, .1, y(l) + .84, y(l) + .97, ...u);
              S.box(W, c[0], c[1], L, .46, y(l) + .97, y(l) + 1.1, ...u);
              S.box(W, ...at(i, .5, .2), L, .2, y(l) - .45, y(l) - .28, ...u);
            }
            if (pt.walk) solid(rect(at(i, .5, .07)[0], at(i, .5, .07)[1], L + .1, .3, ...u), y(l) - .4, y(l) + 1.1);
          }
        }
        if (s !== 'b') {
          const mjKTop = bd.id === 'mingjin' && s === 'k';
          band(i, top - (sz || mrAll ? .54 : .55), top + .12, mjKTop ? 'creamtile' : W, sz || mrAll ? szA : outA, outB);
          if (mjKTop) band(i, top - .02, top + .22, 'roofdark', offset(p, .22), outB);
          // 明仁一樓挑空柱廊（第 16 批，對照圖 05）：柱列上方補一條清晰橫樑線
          if (mrAll && s === 'c' && B === 0 && F >= 1) band(i, y(1) - .54, y(1) - .18, W, szA, offset(p, -.35));
          const step = s === 'C' ? 6.2 : 4.2;
          if (L > 3) {
            const k = Math.max(1, Math.round(L / step));
            for (let j = 0; j <= k; j++) {
              const c = at(i, Math.min(1 - .25 / L, Math.max(.25 / L, j / k)), -.42);
              if (gaps.some(g => g[3] && Math.hypot(c[0] - g[0], c[1] - g[1]) < g[2] + .3)) continue;
              if ((sz || mrAll) && s === 'c') {
                // 輸智／明智／明仁：一樓柱保留前緣，二樓以上柱退至教室牆邊，讓白色橫帶連續
                if (y(1) - .2 > solidFrom + .05) {
                  S.box(W, c[0], c[1], .42, .5, solidFrom, y(1) - .2, ...u);
                  solid(rect(c[0], c[1], .42, .5, ...u), solidFrom, y(1) - .2);
                }
                const rc = at(i, Math.min(1 - .25 / L, Math.max(.25 / L, j / k)), -2.18);
                const rLo = Math.max(solidFrom, y(1) - .2);
                if (top > rLo + .05) S.box(W, rc[0], rc[1], .36, .42, rLo, top, ...u);
              } else if (bd.id === 'mingdao' && s === 'C') {
                // 明道樓波浪走廊（第 17 批，對照圖 02）：方柱改圓柱外觀，半徑 0.21m 不超過原柱半寬 0.21m
                S.cyl(W, c[0], c[1], .21, solidFrom, top, 12);
                solid(rect(c[0], c[1], .42, .42, ...u), solidFrom, top);
              } else {
                block(W, c[0], c[1], .42, .5, solidFrom, top, ...u);
              }
            }
          } else { run += L; if (run > step) { run = 0; const c = at(i, .5, -.7); S.cyl(W, c[0], c[1], .32, 0, top, 12); solid(rect(c[0], c[1], .6, .6), 0, top); } }
        }
        // 明謹北側陽台凹角（對照圖 06）：門窗上方的牆面塗深藍，微微外凸；下半段留給國一6 班與廁所的門窗，走廊寬度不變
        if (bd.id === 'mingjin' && s === 'k' && i === 0) {
          const segs = LOW ? 7 : 14, tEnd = .68, bPt = (t, h) => { const q = at(i, t, RECESS.k + .05 + Math.sin(t / tEnd * Math.PI) * .07); return [q[0], h, q[1]]; };
          for (let l = 1; l < 5; l++) for (let q = 0; q < segs; q++) {
            const t0 = tEnd * q / segs, t1 = tEnd * (q + 1) / segs;
            S.quad('mjblue', bPt(t1, y(l) + 2.12), bPt(t0, y(l) + 2.12), bPt(t0, y(l + 1) - .28), bPt(t1, y(l + 1) - .28));
          }
        }
      }
      if ((s === 'w' || s === 'H' || s === 'h') && L > 3 && pt.palette !== 'gray') {
        const mhP = bd.id === 'mingheng' && s === 'H';
        const k = Math.max(1, Math.round(L / (s === 'h' ? 5.7 : 4.2)));
        for (let j = 0; j <= k; j++) {
          const c = at(i, Math.min(1 - .25 / L, Math.max(.25 / L, j / k)), s === 'h' ? .34 : mhP ? .14 : -.12);
          upright(c, .3, (y0, y1) => {
            S.box(mhP ? 'concrete' : W, c[0], c[1], mhP ? .48 : .42, s === 'h' ? 1.18 : mhP ? .68 : .5, y0, y1, ...u);
            if (y0 < .1) solid(rect(c[0], c[1], mhP ? .48 : .42, s === 'h' ? 1.1 : mhP ? .68 : .9, ...u), y0, y1);
          });
        }
      }
      if (s === 'h' && L > 3 && pt.palette === 'white') { // 弘道大樓（第 18 批，對照圖 09）：獨立外凸白色箱形欄板（與直柱留明顯縫）＋薄遮陽板＋屋簷下短樑
        const k = Math.max(1, Math.round(L / 5.7)), wBox = L / k - 1.16, wShade = L / k - 1.08;
        for (let j = 0; j < k; j++) { const T = (j + .5) / k;
          for (let l = B; l < B + F; l++) { if (l < V || (!l && !i && Math.abs(T - .5) * L < 10.5)) continue; const c = at(i, T, .32), f = at(i, T, .52); S.box(W, c[0], c[1], wBox, .58, y(l) + (l ? .05 : .5), y(l) + 1.42, ...u); if (!l) solid(rect(f[0], f[1], wBox, .72, ...u), 0, 1.42); S.box(W, f[0], f[1], wShade, .92, y(l) + 2.46, y(l) + 2.6, ...u); }
          for (const t of [-.24, .24]) { const c = at(i, T + t / k, 1.25); S.box(W, c[0], c[1], .28, 2.45, top - .62, top + .12, ...u); } } }
      if ((s === 'w' || s === 'H' || s === 'h') && L > 3 && pt.palette !== 'gray') {
        const bay = s === 'h' ? 5.7 : 4.2, k = Math.max(1, Math.round(L / bay)), rec = s === 'w' ? -.35 : s === 'H' ? -.3 : -.2;
        if (s === 'w' && bd.id === 'mingzhi' && !LOW) {
          // 明智樓西側有窗面（照片 03）：保留壁柱與冷氣，強化窗上遮陽眉與窗台陰影
          for (let l = B + Math.max(V, 0); l < B + F; l++) {
            const hood = at(i, .5, .14), sil = at(i, .5, .08);
            S.box('neutral', hood[0], hood[1], L - .2, .48, y(l) + 2.74, y(l) + 2.9, ...u);
            S.box('neutral', sil[0], sil[1], L - .2, .34, y(l) + .74, y(l) + .88, ...u);
          }
        }
        if (s === 'H' && bd.id === 'mingheng' && !LOW) {
          // 明衡大樓（照片 10、23）：立體窗上雨遮與窗台出挑，讓洗石子灰牆出現真實陰影條帶
          for (let l = B + Math.max(V, 0); l < B + F; l++) {
            const hood = at(i, .5, .14), A0 = p[i], door = I?.openings.filter(o => o.levels.includes(l) && Math.abs((o.a[0] - A0[0]) * u[1] - (o.a[1] - A0[1]) * u[0]) < 1.2).map(o => [o.a, o.b].map(q => (q[0] - A0[0]) * u[0] + (q[1] - A0[1]) * u[1]).sort((x, y) => x - y)).find(t => t[0] > -.5 && t[1] < L + .5);
            S.box('concrete', hood[0], hood[1], L - .2, .56, y(l) + 2.74, y(l) + 2.94, ...u);
            for (const [t0, t1] of door ? [[.1, door[0] - .25], [door[1] + .25, L - .1]] : [[.1, L - .1]]) { const sil = at(i, (t0 + t1) / 2 / L, .08); if (t1 > t0) S.box('concrete', sil[0], sil[1], t1 - t0, .42, y(l) + 1.24, y(l) + 1.38, ...u); } // 窗台到門口就斷開，不橫在門前
          }
        }
        for (let l = B + Math.max(V, 1); l < B + F; l++) for (let j = 0; j < k; j++) {
          const isMh = bd.id === 'mingheng' && s === 'H';
          if (!isMh && R() >= .62) continue;
          const c = at(i, (j + (s === 'h' ? .5 : isMh ? .82 : .7) + (isMh ? 0 : (R() - .5) * .12)) / k, rec + .24), h0 = s === 'h' ? y(l) + 1.56 : isMh ? y(l) + .78 : y(l) + .55;
          if (doorAt(c, l, .6) || I?.openings.some(o => Math.hypot((o.a[0] + o.b[0]) / 2 - c[0], (o.a[1] + o.b[1]) / 2 - c[1]) < 2.4)) continue;
          S.box('metal', c[0], c[1], .95, .44, h0 - .05, h0, ...u); S.box('neutral', c[0], c[1], .84, .36, h0, h0 + .6, ...u); const f = [c[0] + N[0] * .21, c[1] + N[1] * .21], q = t => [f[0] + u[0] * t, f[1] + u[1] * t]; S.wall('acface', q(-.42), q(.42), h0, h0 + .6, [0, 0, 1, 0, 1, 1, 0, 1]);
        }
        if (s !== 'h') for (let j = 1; j < k; j += 2) { const c = at(i, j / k, .2); upright(c, .3, (y0, y1) => S.cyl('neutral', c[0], c[1], .06, y0, y1, 6)); }
      }
      if (s === 'h') { /* 弘道箱形欄板與遮陽板已由上方 s === 'h' 分段外凸繪製，避免寬板把直柱縫填滿 */ }
      if (s === 'D') for (let l = B; l <= B + F; l++) {
        // 明道樓圓樓（第 17 批，對照圖 02）：每層三道外挑白色圓邊厚板（像疊盤子＋弧形陰影），拿掉舊灰藍直條金屬片
        band(i, y(l) - .2, y(l) + .34, W, lipA, lipB);
        if (l < B + F) {
          band(i, y(l) - .42, y(l) - .2, W, lipD2, lipB);
          band(i, y(l) - .66, y(l) - .42, W, lipD, lipB);
          if (!LOW) band(i, y(l) - .72, y(l) - .66, 'slabUnder', offset(p, .56), lipB);
        }
        // 圓樓與波浪走廊交接處（西北弧面靠近南端梯廳）：每層補一片弧形玻璃磚牆（僅外觀，不伸進走廊）
        if (l < B + F && p[i][0] > 5.4 && p[i][0] < 13.5 && p[i][1] < 52.2 && p[i][1] > 43.4) {
          const gA = at(i, 0, .06), gB = at(i, 1, .06);
          S.wall('mdgblock', gA, gB, y(l) + .34, y(l + 1) - .66, [0, 0, 1, 0, 1, 1, 0, 1]);
        }
      }
      if (s === 'e') for (let l = B + (pt.dark || 0); l <= B + F; l++) {
        // 明遠大樓右側（對照圖 07）：每層青藍玻璃帶間加明顯外挑的灰色薄板（尖轉角），玻璃前補細金屬欄杆
        const c = at(i, .5, .48);
        S.box('myfin', c[0], c[1], L + 1.85, 2.55, y(l) - .2, y(l) - .02, ...u);
        if (l > B + (pt.dark || 0) && l < B + F) {
          const rc = at(i, .5, .46);
          S.box('metal', rc[0], rc[1], L + .8, .06, y(l) + .94, y(l) + 1.0, ...u);
          if (!LOW) {
            const np = Math.max(2, Math.round(L / 2.2));
            for (let j = 0; j <= np; j++) { const pc = at(i, j / np, .46); S.box('metal', pc[0], pc[1], .05, .05, y(l) - .02, y(l) + .96, ...u); }
          }
        }
      }
      if (s === 's') for (let l = B + V; l < B + F; l++) { const c = at(i, .5, .24); S.box('white', c[0], c[1], L, .68, y(l) + 3.05, y(l) + 3.25, ...u); S.box('white', c[0], c[1], L, .44, y(l) - .1, y(l) + .95, ...u); if (!l && !holes0(i)) solid(rect(c[0], c[1], L, .44, ...u), 0, 1);
        if (!LOW && L > 3) { const k = Math.max(1, Math.round(L / 4.2)) * 4; for (let j = 0; j <= k; j++) { const c = at(i, Math.min(1 - .08 / L, Math.max(.08 / L, j / k)), .01); S.box('white', c[0], c[1], .13, .26, y(l) + .95, y(l) + 3.05, ...u); if (l === B + V) { const d = at(i, Math.min(1 - .08 / L, Math.max(.08 / L, j / k)), .3); S.box('white', d[0], d[1], .2, .42, y(l) - .42, y(l) - .1, ...u); } } } } // 窗間直立遮陽板與樑頭（收斂深度免斜角遮碎玻璃窗）
      if (s === 'G' && !LOW) { // 明遠大樓（對照圖 07）：淺浮於米白實牆上的細格線（貼近牆面，絕不遮擋 out:0.75 校名），9F 頂加收邊板接 10F 內退玻璃
        const k = i === 7 ? 4 : Math.max(1, Math.round(L / 1.7)), lo = y(B + (pt.dark || 0)), hi = y(B + F - 1);
        for (let j = 0; j <= k; j++) { const c = at(i, j / k, .03); S.box('white', c[0], c[1], .12, .18, lo, hi, ...u); }
        for (let l = B + (pt.dark || 0); l < B + F; l++) { const c = at(i, .5, .03); S.box('white', c[0], c[1], L + .08, .18, y(l) - .08, y(l) + .08, ...u); }
        const ledge = at(i, .5, -.22); S.box('white', ledge[0], ledge[1], L + .12, .68, hi - .12, hi + .06, ...u);
      }
      if (pt.dark && 'GeH'.includes(s)) { const k = Math.max(1, Math.round(L / 5)); for (let j = 0; j <= k; j++) { const c = at(i, Math.min(1 - .4 / L, Math.max(.4 / L, j / k)), .1); upright(c, .45, (y0, y1) => { S.box('darkstone', c[0], c[1], .8, .55, y0, y1, ...u); if (y0 < .1) solid(rect(c[0], c[1], .8, .55, ...u), y0, y1); }, 0, y(B + pt.dark)); } S.box('darkstone', ...at(i, .5, .14), L + .1, .6, y(B + pt.dark) - .58, y(B + pt.dark) + .12, ...u); if (!LOW) S.box('metal', ...at(i, .5, .42), L + .14, .08, y(B + pt.dark) + .06, y(B + pt.dark) + .13, ...u); }
      // 走廊天花下的橫樑（照片 03、04、05、07、13）：淺色天花板下每根柱位一支，輸智／明智加深樑端層次
      if (!LOW && 'cCk'.includes(s) && !pt.deck && L > 3) { const d = -RECESS[s], mr = bd.id === 'mingren', k = Math.max(1, Math.round(L / (s === 'C' ? 6.2 : 4.2))); for (let j = 0; j <= k; j++) { const c = at(i, Math.min(1 - .25 / L, Math.max(.25 / L, j / k)), -d / 2); if (gaps.some(g => Math.hypot(c[0] - g[0], c[1] - g[1]) < g[2] + 1.5)) continue; for (let l = B + V + 1; l <= B + F; l++) S.box(W, c[0], c[1], mr || sz ? .34 : .28, d, y(l) - (mr || sz ? .76 : .62), y(l) - .27, ...u); } }
      // 明謹大樓（照片 06、13、22）：近白色細橫百葉只覆蓋 1～6F，頂層留開闊大窗；彩玻塔改深色細框；米色弧牆與玻璃塔交界加直立高出屋頂的灰色薄牆
      if (s === 'L' && bd.id === 'mingjin') {
        const divY = y(B + F - 1);
        S.box('creamtile', ...at(i, .5, .24), L + .16, .62, divY - .18, divY + .18, ...u);
        S.box('roofdark', ...at(i, .5, .28), L + .22, .68, top - .08, top + .26, ...u);
        if (!LOW) {
          const k = 4;
          for (let l = B + V; l < B + F - 1; l++) for (let h = .42; h < 3.45; h += .36) { const c = at(i, .5, .16); S.box('white', c[0], c[1], L, .24, y(l) + h, y(l) + h + .055, ...u); }
          for (let j = 0; j <= k; j++) { const c = at(i, j / k, .18); S.box('white', c[0], c[1], .2, .46, solidFrom, divY, ...u); }
        }
      }
      if (bd.id === 'mingjin' && s === 'B' && i === 3) {
        // 米色弧牆（e3）與彩玻塔（e4）交界處：從地面一路高出屋頂約 2.6m 的灰色直立薄牆（僅外觀）
        const jPt = p[(i + 1) % n], fn = [-0.91, -0.41];
        S.box('mjgray', jPt[0] + fn[0] * .95, jPt[1] + fn[1] * .95, 2.3, .52, 0, top + 2.6, ...fn);
        S.box('roofdark', jPt[0] + fn[0] * .95, jPt[1] + fn[1] * .95, 2.38, .6, top + 2.6, top + 2.78, ...fn);
      }
      if (!LOW && s === 'g' && pt.palette === 'concrete') {
        const fm = bd.id === 'mingjin' ? 'roofdark' : 'metal';
        const k = Math.max(1, Math.round(L / 1.2));
        for (let j = 0; j <= k; j++) { const c = at(i, j / k, .07); upright(c, .1, (y0, y1) => S.box(fm, c[0], c[1], .09, .24, y0, y1, ...u)); }
        for (let l = B + V; l <= B + F; l++) {
          const c = at(i, .5, .07);
          S.box(fm, c[0], c[1], L, .26, y(l) - .08, y(l) + .08, ...u);
          if (bd.id === 'mingjin' && l > B + V && l < B + F) {
            S.box(fm, c[0], c[1], L, .22, y(l) - .55, y(l) - .43, ...u);
          }
        }
      }
      if (s === 'n' && L > 2) for (let l = B + 1; l <= B + F; l++) { const c = at(i, .5, .05); S.box(W, c[0], c[1], L, .3, y(l) - .22, y(l), ...u); }
    }
    // 一樓人看得到的細節：踢腳、落水管（位置為示意）；手機省略
    if (!LOW && B === 0 && !V && !pt.deck && !['gray', 'darkglass'].includes(pt.palette)) for (let i = 0; i < n; i++) if ('cCwHh'.includes(st[i])) {
      const a = core[i], b = core[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .6) continue; const e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], N = normal(a, b), open = (x, z) => I?.openings.some(o => o.levels.includes(0) && (q => Math.hypot(q[0] - x, q[1] - z) < 1.6)(nearest(x, z, o.a, o.b)));
      const k = Math.max(1, Math.round(L / 1.4)); for (let j = 0; j < k; j++) { const t = (j + .5) / k * L, x = a[0] + e[0] * t, z = a[1] + e[1] * t; if (!open(x, z)) S.box('concrete', x + N[0] * .02, z + N[1] * .02, L / k + .01, .05, 0, .16, ...e); }
      if ('cC'.includes(st[i])) for (let t = 8.4; t < L - 2; t += 16.8) { const x = a[0] + e[0] * t + N[0] * .09, z = a[1] + e[1] * t + N[1] * .09; if (open(x, z)) continue; S.cyl('neutral', x, z, .055, .1, top, 6); for (let l = 0; l < F; l++) S.box('metal', x, z, .15, .13, y(l) + 1.9, y(l) + 1.95, ...e); }
    }
    // 架空層柱
    if (pt.gate) { // 三層樓高的門廳（115 學年度教室圖：校門上方 4F 才有教室）；柱位、樑高由照片 01 反推視角量得，仍是推估
      const Y0 = 8, Y1 = 9.4, T = { 0: [.2, .825], 2: [.175, .8] }, O = { 0: -.55, 2: -2.75 }, u = dir(0), v = [-u[1], u[0]];
      for (const i of [0, 2]) { for (const t of T[i]) { const c = at(i, t, O[i]); block('white', c[0], c[1], .95, 1.1, 0, solidFrom - .2, ...dir(i)); } const c = at(i, .5, i ? -2.62 : -.35); S.box('white', c[0], c[1], len(i), .6, Y0, Y1, ...dir(i)); }
      for (const k of [0, 1]) { const a = at(0, T[0][k], -1), b = at(2, T[2][1 - k], -3.2), L = Math.hypot(b[0] - a[0], b[1] - a[1]); S.box('white', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L, .5, Y0, Y1, (b[0] - a[0]) / L, (b[1] - a[1]) / L); }
      const c0 = at(0, .5), c2 = at(2, .5), D0 = Math.hypot(c2[0] - c0[0], c2[1] - c0[1]), rk = LOW ? 7 : 13, rn = LOW ? 9 : 15;
      for (let k = 1; k < rk; k++) S.box('white', c0[0] + (c2[0] - c0[0]) * k / rk, c0[1] + (c2[1] - c0[1]) * k / rk, len(0) - .3, .18, Y1 + .15, solidFrom - .25, ...u);
      for (let k = 1; k < rn; k++) { const o = (k / rn - .5) * len(0); S.box('white', (c0[0] + c2[0]) / 2 + u[0] * o, (c0[1] + c2[1]) / 2 + u[1] * o, .18, D0 - .4, Y1 + .15, solidFrom - .25, ...u); }
      // 東側牆藍色矮牆面（補白色頂部收邊）與外側一層樓警衛室（窗戶／門補鋁框與門把，消除死黑方塊）
      { const a = at(1, .5), d = dir(1), N = [-d[1], d[0]], f = (m, o, l, w, y0, y1, k = 0) => S.box(m, a[0] + d[0] * o + N[0] * k, a[1] + d[1] * o + N[1] * k, l, w, y0, y1, ...d); f('gateblue', -1.6, 12, .14, 0, 3.2); f('white', -1.6, 12.16, .24, 3.2, 3.36); for (const o of [-5, -.9, 2.4]) { f('darkglass', o, 2.6, .2, 1, 2.5); for (const t of [-1.3, 0, 1.3]) f('metal', o + t, .07, .24, 1, 2.5); } }
      const g = at(0, 1, 1.1), c = [g[0] + u[0] * 3, g[1] + u[1] * 3]; block('white', c[0], c[1], 5, 2.4, 0, 3.5, ...u); S.box('white', c[0], c[1], 5.5, 2.9, 3.5, 3.74, ...u);
      // 警衛室窗戶（鋁框＋中柱＋窗台）
      const wx = c[0] + u[0] - v[0] * 1.22, wz = c[1] + u[1] - v[1] * 1.22;
      S.box('darkglass', wx, wz, 1.5, .08, 1.0, 2.1, ...u);
      S.box('metal', wx - v[0] * .03, wz - v[1] * .03, 1.62, .08, .96, 1.04, ...u);
      S.box('metal', wx - v[0] * .03, wz - v[1] * .03, 1.62, .08, 2.06, 2.14, ...u);
      for (const s of [-.78, 0, .78]) S.box('metal', wx + u[0] * s - v[0] * .03, wz + u[1] * s - v[1] * .03, .06, .09, 1.0, 2.1, ...u);
      // 警衛室門（鋁框＋上窗＋門把＋門楣雨遮）
      const dx = c[0] - u[0] * 1.2 - v[0] * 1.22, dz = c[1] - u[1] * 1.2 - v[1] * 1.22;
      S.box('neutral', dx, dz, .92, .08, 0, 2.2, ...u);
      S.box('darkglass', dx - v[0] * .02, dz - v[1] * .02, .68, .08, 1.15, 2.0, ...u);
      S.box('metal', dx - v[0] * .04, dz - v[1] * .04, 1.04, .1, 2.16, 2.26, ...u);
      for (const s of [-.48, .48]) S.box('metal', dx + u[0] * s - v[0] * .04, dz + u[1] * s - v[1] * .04, .06, .1, 0, 2.22, ...u);
      S.box('metal', dx + u[0] * .34 - v[0] * .06, dz + u[1] * .34 - v[1] * .06, .05, .06, .95, 1.12, ...u);
      S.box('white', dx - v[0] * .24, dz - v[1] * .24, 1.35, .42, 2.38, 2.48, ...u); }
    else if (V && !pt.pillars) for (let i = 0; i < n; i++) if (len(i) > 4) { const k = Math.round(len(i) / 6) || 1; for (let j = 0; j < k; j++) { const c = at(i, (j + .15) / k, -.8); block(W, c[0], c[1], .8, .8, 0, solidFrom, ...dir(i)); } }
    for (const c of pt.pillars ?? []) { S.cyl('white', c[0], c[1], .5, 0, y(B), 18); solid(rect(c[0], c[1], .9, .9), 0, y(B)); }
    // 屋頂
    const parapet = (h, m = W) => { for (let i = 0; i < n; i++) band(i, top - .05, top + h, m); }, rf = pt.roof;
    if (szElev) {
      // 明智樓玻璃電梯塔：內部水平樓板線對齊明智樓各翼實高（3.6m 倍數），消除與 2F-5F 欄板錯位
      for (const h of [3.6, 7.2, 10.8, 14.4, 18.0]) {
        if (h >= top - .6) continue;
        for (let i = 0; i < n; i++) band(i, h - .52, h - .22, 'neutral', offset(p, -.02), offset(p, -.22));
      }
      if (!LOW) {
        for (let i = 0; i < n; i++) {
          const L = len(i), u = dir(i), k = Math.max(2, Math.round(L / 1.4));
          for (let j = 0; j <= k; j++) {
            const c = at(i, j / k, .03);
            S.box('metal', c[0], c[1], .08, .12, 0, top, ...u);
          }
        }
      }
      S.prism(offset(p, .42), top, top + .32, 'neutral', 'roof', 'slabUnder');
    }
    if (rf === 'flat' && !pt.roofWalk && !szElev) parapet(1);
    if (pt.roofWalk) for (let i = 0; i < n; i++) { const c = at(i, .5); if (Math.hypot(c[0] - pt.roofWalk[0], c[1] - pt.roofWalk[1]) < 1) continue; band(i, top - .05, top + 1.12); solid(rect(c[0], c[1], len(i) + .1, .3, ...dir(i)), top - .1, top + 1.2); } // 走得上去的屋頂，樓梯口不做女兒牆
    // 明仁樓（照片 05）：右側灰褐色小磚直立量體、每層淺色橫線、頂端略寬外挑冠帽與清楚收邊（不動校歌牆與北側門廳）
    if (bd.id === 'mingren' && pt.palette === 'gray') {
      const gOut = offset(p, .06), gIn = offset(p, -.02), gCap = offset(p, .28);
      for (let i = 0; i < n; i++) S.wall('mrbbrick', offset(p, .04)[i], offset(p, .04)[(i + 1) % n], solidFrom, top - .5);
      for (const h of [3.6, 7.2, 10.8, 14.4, 18.0]) if (h < top - .8) for (let i = 0; i < n; i++) band(i, h - .54, h - .34, 'white', gOut, gIn);
      for (let i = 0; i < n; i++) {
        band(i, top - .52, top + .14, 'mrbbrick', gCap, gIn);
        band(i, top + .14, top + .34, 'roofdark', offset(p, .34), gIn);
      }
      if (!LOW) for (let i = 0; i < n; i++) {
        const j = p[i]; S.box('roofdark', j[0], j[1], .12, .12, solidFrom, top - .5);
      }
    }
    if (rf === 'canopy') {
      if (sz) {
        // 輸智／明智屋頂邊（照片 03、04）：薄深色浪板外挑、與頂層欄板間留空隙，由短支架撐住
        S.prism(offset(p, 1.05), top + .72, top + .88, 'roofdark', 'rooflight', 'roofdark');
        if (!LOW) for (let i = 0; i < n; i++) if (st[i] === 'c') {
          const L = len(i), u = dir(i), k = Math.max(2, Math.round(L / 2.6));
          for (let j = 0; j <= k; j++) {
            const bc = at(i, Math.min(1 - .2 / L, Math.max(.2 / L, j / k)), .38);
            S.box('neutral', bc[0], bc[1], .14, .88, top + .12, top + .74, ...u);
          }
        }
      } else if (bd.id === 'mingren') {
        // 明仁樓屋頂邊緣（第 16 批，對照圖 05）：拿掉實心黑塊，改為薄深色浪板外挑、清楚空隙與亮色短支架（從集合場中央看得見）
        S.prism(offset(p, 1.32), top + .78, top + .92, 'roofdark', 'rooflight', 'roofdark');
        for (let i = 0; i < n; i++) if (st[i] === 'c') {
          const L = len(i), u = dir(i), c = at(i, .5, 1.34);
          S.box('metal', c[0], c[1], L + .18, .16, top + .72, top + .86, ...u);
          if (!LOW && L > 3) {
            const k = Math.max(2, Math.round(L / 2.6));
            for (let j = 0; j <= k; j++) {
              const bc = at(i, Math.min(1 - .2 / L, Math.max(.2 / L, j / k)), .56);
              S.box('white', bc[0], bc[1], .16, 1.15, top + .12, top + .78, ...u);
            }
          }
        }
      } else {
        S.prism(offset(p, -1.2), top, top + .75, 'roofdark'); S.prism(offset(p, .75), top + .75, top + .93, 'roofdark', 'rooflight', 'roofdark');
      }
    }
    if (rf === 'disc') { const c = [0, 1].map(k => p.reduce((s, v) => s + v[k], 0) / n), r = Math.hypot(p[0][0] - c[0], p[0][1] - c[1]), Rg = q => Array.from({ length: 56 }, (_, i) => [c[0] + q * Math.cos(i / 56 * 6.28319), c[1] + q * Math.sin(i / 56 * 6.28319)]); S.prism(Rg(r - .4), top, top + .58, 'white', 'roof'); S.strip('white', Rg(r + 3.05), .62, top + .62, top + 1.18, true); S.strip('white', Rg(r + .45), .32, top + .42, top + .98, true); for (let i = 0; i < 56; i++) { const a = i / 56 * 6.28319, q = r + .75; S.box('white', c[0] + q * Math.cos(a), c[1] + q * Math.sin(a), 4.6, LOW ? .16 : .2, top + .42, top + .98, Math.cos(a), Math.sin(a)); } }
    if (I?.roofWalk) for (const [x, z, w, d] of [[-101.4, 144.5, 4, 6], [-113, 142, 6, 4]]) { block('granite', x, z, w, d, top, top + .45, 1, 0, 'hedge'); for (let k = 0; k < 7; k++) roofTrees.push([x + (R() - .5) * (w - 1), z + (R() - .5) * (d - 1), k ? 'shrub' : 'broad', k ? .8 + R() * .6 : 2.6, top + .4]); } // 五樓庭院，花台位置為示意
    if (rf === 'garden') {
      // 弘道大樓屋簷（第 18 批，對照圖 09）：加高至又厚又斜的整片白牆（2.55m 高），保持乾淨平面
      const gA = offset(p, 2.55), gB = offset(p, -.9), gBot = offset(p, 1.9), gTop = offset(p, 3.15);
      if (I?.roofWalk) for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        band(i, top, top + 2.55, 'white', gA, gB);
        if (st[i] === 'h') S.quad('white', [gBot[j][0], top + .04, gBot[j][1]], [gBot[i][0], top + .04, gBot[i][1]], [gTop[i][0], top + 2.6, gTop[i][1]], [gTop[j][0], top + 2.6, gTop[j][1]]);
        solid(orient([gA[i], gA[j], gB[j], gB[i]]), top, top + 2.4);
      } else S.prism(gA, top, top + 2.55, 'white', 'roof', 'slabUnder');
      for (let i = 0; i < n; i++) if (st[i] === 'h') {
        const L = len(i);
        // 弘道屋頂植栽（第 18 批，對照圖 09）：沿屋簷為連續竹叢狀矮綠帶，僅右半邊（北端 s/L < 0.36）有數棵較高的樹
        for (let s = .45; s < L; s += .9) {
          const frac = s / L;
          const c = at(i, frac, .55 + R() * 1.45);
          roofTrees.push([c[0], c[1], 'shrub', 1.6 + R() * .75, top + 2.2]);
          if (i === 0 && frac < .36 && (Math.sin(s * .55) > .25 || R() < .2)) {
            const tall = 4.2 + R() * 2.2;
            roofTrees.push([c[0], c[1], R() > .45 ? 'broad' : 'slim', tall, top + 2.2]);
          }
        }
      }
    }
    if (rf === 'slate') { const b3 = pt === D.buildings.find(q => q.id === 'mingheng').model.parts[0], a = offset(p, .7), b = offset(p, -3.4); for (let i = 0; i < n; i++) { const j = (i + 1) % n, L = Math.hypot(a[j][0] - a[i][0], a[j][1] - a[i][1]) / 3; S.quad(b3 ? 'metalroof' : 'slate', [a[j][0], top, a[j][1]], [a[i][0], top, a[i][1]], [b[i][0], top + 1.7, b[i][1]], [b[j][0], top + 1.7, b[j][1]], [0, 0, L, 0, L, 1, 0, 1]); } S.cap(b3 ? 'metalroof' : 'roof', b, top + 1.7); S.cap('concrete', a, top - .01, false); }
    if (rf === 'white') {
      // 明倫堂屋簷（依實景照加厚潔白平整挑簷 ~1.35m）＋簷底收邊陰影線
      const mOut = bd.id === 'minglun' ? 1.15 : 1.1;
      const mH = bd.id === 'minglun' ? 1.35 : .95;
      S.prism(offset(p, mOut), top, top + mH, 'white', 'rooflight', 'slabUnder');
      if (bd.id === 'minglun') S.prism(offset(p, mOut - .18), top - .1, top, 'neutral', null, 'slabUnder');
    }
    if (rf === 'tower') {
      // 明遠大樓頂冠（對照圖 07）：深色寬斜挑簷＋下方三角支架＋帶整排小方窗的米色屋頂層
      const eIn = offset(p, -.45), eOut = offset(p, 2.35), eTop = offset(p, 2.15);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        S.quad('roofdark', [eOut[j][0], top + .1, eOut[j][1]], [eOut[i][0], top + .1, eOut[i][1]], [eTop[i][0], top + .95, eTop[i][1]], [eTop[j][0], top + .95, eTop[j][1]]);
        S.quad('roofdark', [eIn[j][0], top - .15, eIn[j][1]], [eIn[i][0], top - .15, eIn[i][1]], [eOut[i][0], top + .1, eOut[i][1]], [eOut[j][0], top + .1, eOut[j][1]]);
      }
      S.cap('roof', eTop, top + .95);
      if (!LOW) for (let i = 0; i < n; i++) if ('Ge'.includes(st[i])) {
        const L = len(i), u = dir(i), k = Math.max(2, Math.round(L / 2.2));
        for (let j = 0; j <= k; j++) {
          const p0 = at(i, j / k, -.35), p1 = at(i, j / k, 2.05), side = .08;
          const ox = u[0] * side, oz = u[1] * side;
          const aP = [p0[0] + ox, top - 1.2, p0[1] + oz], bP = [p1[0] + ox, top + .06, p1[1] + oz], cP = [p0[0] + ox, top + .06, p0[1] + oz];
          const aM = [p0[0] - ox, top - 1.2, p0[1] - oz], bM = [p1[0] - ox, top + .06, p1[1] - oz], cM = [p0[0] - ox, top + .06, p0[1] - oz];
          S.quad('myfin', aP, bP, cP, cP);
          S.quad('myfin', aM, cM, bM, bM);
          S.box('myfin', (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, .16, 2.25, top - .12, top + .06, ...u);
        }
      }
      const tp = offset(p, .18);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, L = Math.hypot(tp[j][0] - tp[i][0], tp[j][1] - tp[i][1]);
        S.wall('mytower', tp[i], tp[j], top + .95, top + 4.7, [0, 0, Math.max(1, L / 7), 0, Math.max(1, L / 7), 1, 0, 1]);
      }
      S.cap('roof', tp, top + 4.7);
    }
    if (rf === 'hip') { const c = [0, 1].map(k => p.reduce((s, v) => s + v[k], 0) / n), e = offset(p, 1.5), q = e.map(v => [c[0] + (v[0] - c[0]) * .3, c[1] + (v[1] - c[1]) * .55]); for (let i = 0; i < n; i++) { const j = (i + 1) % n; S.quad('tile', [e[j][0], top - .1, e[j][1]], [e[i][0], top - .1, e[i][1]], [q[i][0], top + 2.6, q[i][1]], [q[j][0], top + 2.6, q[j][1]]); } S.cap('tile', q, top + 2.6); }
    if (pt.gate) { for (let l = B + V; l < B + F; l++); }
    function luntang(a, b, N, L) { // 明倫堂正面 7 開間（依實景照校正）：純紅磚主牆（無黑氣窗）、纖細白柱、對齊柱寬雨棚、4 階弧形扇狀台階
      const q = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const bw = L / 7;
      for (let k = 0; k < 7; k++) {
        const A = q(k / 7), E = q((k + 1) / 7);
        if (k === 3) {
          // 中央拱門留出 4.6m 寬高 3.55m 通道可走進明倫堂大廳，上方整面純紅磚並正確對齊拱頂 UV
          S.wall('a*', A, E, 3.55, top, [0, 3.55 / top, 1, 3.55 / top, 1, 1, 0, 1]);
        } else {
          // 兩側彩窗（k=0, 6），其餘 5 開間雨棚以上皆為純紅磚
          S.wall((k === 0 || k === 6 ? 'ac' : 'a') + '*', A, E, 0, top, [0, 0, 1, 0, 1, 1, 0, 1]);
        }
        // 雨棚下方兩側門廳深色玻璃雙開門（k=2, 4：深色反光玻璃＋細鋁框＋銀色門把，取代原本拉伸的 d 材質）
        if (k === 2 || k === 4) {
          const dm = q((k + .5) / 7), dw = bw - .28;
          S.box('darkglass', dm[0] + N[0] * .09, dm[1] + N[1] * .09, dw, .08, .48, 3.55, ...u);
          S.box('metal', dm[0] + N[0] * .14, dm[1] + N[1] * .14, dw + .06, .08, 3.45, 3.58, ...u);
          S.box('metal', dm[0] + N[0] * .14, dm[1] + N[1] * .14, dw + .06, .08, 2.55, 2.63, ...u);
          for (const f of [-.5, -.25, 0, .25, .5]) {
            const mp = [dm[0] + u[0] * (f * dw) + N[0] * .14, dm[1] + u[1] * (f * dw) + N[1] * .14];
            S.box('metal', mp[0], mp[1], .07, .09, .48, 3.55, ...u);
          }
          for (const h of [-.04, .04]) {
            const hp = [dm[0] + u[0] * (h * dw) + N[0] * .18, dm[1] + u[1] * (h * dw) + N[1] * .18];
            S.box('metal', hp[0], hp[1], .04, .05, 1.38, 1.66, ...u);
          }
        }
        // 拱圈內側平滑 16 段立體弧邊（使用 railpaint 平滑淺白免法線噪點顆粒，dIn=0.06 防陰影雜訊與 Z-fighting）
        if (!LOW) {
          const mid = q((k + .5) / 7), rx = bw * (118 / 256), ry = top * (118 / 576), archY = top * (1 - 128 / 576);
          const pad = .16, dIn = .06, dOut = .28, segs = 20;
          const pt3 = (t, ex, ey, d) => [mid[0] + u[0] * Math.cos(t) * ex + N[0] * d, archY + Math.sin(t) * ey, mid[1] + u[1] * Math.cos(t) * ex + N[1] * d];
          for (let s = 0; s < segs; s++) {
            const t0 = Math.PI * s / segs, t1 = Math.PI * (s + 1) / segs;
            const i0 = pt3(t0, rx, ry, dOut), i1 = pt3(t1, rx, ry, dOut);
            const o0 = pt3(t0, rx + pad, ry + pad * (ry / rx), dOut), o1 = pt3(t1, rx + pad, ry + pad * (ry / rx), dOut);
            const ib0 = pt3(t0, rx, ry, dIn), ib1 = pt3(t1, rx, ry, dIn);
            const ob0 = pt3(t0, rx + pad, ry + pad * (ry / rx), dIn), ob1 = pt3(t1, rx + pad, ry + pad * (ry / rx), dIn);
            S.quad('railpaint', i0, i1, o1, o0);
            S.quad('slabUnder', i0, ib0, ib1, i1);
            S.quad('railpaint', ob0, o0, o1, ob1);
          }
        }
      }
      // 8 根纖細白柱（寬 0.34、深 0.56，貼近實景照比例）＋兩側落水管
      for (let k = 0; k <= 7; k++) {
        const c = q(Math.min(.995, Math.max(.005, k / 7)));
        block('white', c[0] + N[0] * .22, c[1] + N[1] * .22, .34, .56, 0, top, ...u);
        if (!LOW && (k === 1 || k === 6)) {
          const sx = k === 1 ? .22 : -.22;
          S.cyl('neutral', c[0] + u[0] * sx + N[0] * .44, c[1] + u[1] * sx + N[1] * .44, .055, .2, top, 8);
        }
      }
      const c = q(.5), f = (o, w, d, y0, y1, m, t) => S.box(m, c[0] + N[0] * o, c[1] + N[1] * o, w, d, y0, y1, ...u, t);
      // 門廊薄白板雨棚（寬度精準對齊第 2～5 根柱外側，厚 0.38m；移除與第 2、5 柱重疊的 wPos 翼牆消除 Z-fighting）
      const porchW = L * 3 / 7 + .88;
      f(2.12, porchW, 4.24, 4.5, 4.88, 'white');
      if (!LOW) {
        f(2.08, porchW - .24, 4.04, 4.44, 4.5, 'slabUnder');
      }
      // 4 根前緣門廊柱直接對齊第 2、3、4、5 柱與雨棚前緣
      for (const k of [2, 3, 4, 5]) { const s = q(k / 7); block('white', s[0] + N[0] * 3.74, s[1] + N[1] * 3.74, .34, .34, .48, 4.5, ...u); }
      // 4 階淺灰石材弧形扇狀台階（0.12, 0.24, 0.36, 0.48m，加大幅度 arc=2.85 讓正面視角清楚呈現弧形）
      const segs = 24;
      for (let k = 0; k < 4; k++) {
        const yTop = .12 * (k + 1);
        const hw = L * 3 / 14 + .4 + (3 - k) * .46;
        const dBase = 3.75 + (3 - k) * .44;
        const arc = 2.85;
        const poly = [
          [c[0] - u[0] * hw, c[1] - u[1] * hw],
        ];
        for (let s = segs; s >= 0; s--) {
          const t = Math.PI * s / segs;
          const so = hw * Math.cos(t), d = dBase + arc * Math.sin(t);
          poly.push([c[0] + u[0] * so + N[0] * d, c[1] + u[1] * so + N[1] * d]);
        }
        poly.push([c[0] + u[0] * hw, c[1] + u[1] * hw]);
        const op = orient(poly);
        S.prism(op, 0, yTop, 'granite', 'neutral');
        surface(op, yTop);
      }
      // 「明倫堂」三金字置於中央純紅磚拱面正中（完全無背後黑玻璃氣窗）
      sign({ text: '明倫堂', x: c[0] + N[0] * .2, z: c[1] + N[1] * .2, y: 8.95, nx: N[0], nz: N[1], h: 1.5, color: '#ffd248', vertical: true });
    }
  }
  const partAll = D.buildings.flatMap(b => b.model.parts.map(p => p.footprint));
  for (const b of D.buildings) {
    for (const p of b.model.parts) buildPart(b, p);
    for (const s of b.model.signs) {
      const [a, c] = [s.edgeFrom, s.edgeTo]; let N = normal(a, c);
      const x = a[0] + (c[0] - a[0]) * s.t, z = a[1] + (c[1] - a[1]) * s.t;
      if (b.model.parts.some(p => inside(x + N[0] * .8, z + N[1] * .8, p.footprint))) N = [-N[0], -N[1]];
      let out = s.out;
      if (b.id === 'mingyuan' && s.vertical && s.text.includes('明遠')) {
        // 明遠大樓直排校名加淺米白實底板，避免後方橫格柵穿透筆畫
        const el = Math.hypot(c[0] - a[0], c[1] - a[1]), eu = [(c[0] - a[0]) / el, (c[1] - a[1]) / el];
        const ph = s.charM * [...s.text].length * 1.18 + .5;
        S.box('creamtile', x + N[0] * (out - .07), z + N[1] * (out - .07), s.charM * 1.45, .08, s.y - ph / 2, s.y + ph / 2, ...eu);
        out += .04;
      }
      sign({ text: s.text, x: x + N[0] * out, z: z + N[1] * out, y: s.y, nx: N[0], nz: N[1], h: s.charM, color: s.color, vertical: s.vertical });
    }
  }
  const byId = Object.fromEntries(D.buildings.map(b => [b.id, b])), LM = Object.fromEntries(D.landmarks.map(l => [l.id, l]));
  { // 明倫堂屋頂空調／排氣箱：沿正面屋簷後方整齊排列（依實景照）
    const p = byId.minglun.model.parts[0].footprint, a = p[3], b = p[0], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], N = normal(a, b);
    const inN = [-N[0], -N[1]];
    const boxes = [
      [0.14, 2.8, 2.2, 1.45],
      [0.26, 1.75, 1.8, 1.72],
      [0.36, 1.55, 1.7, 1.72],
      [0.44, 1.55, 1.7, 1.62],
      [0.52, 1.55, 1.7, 1.62],
      [0.60, 1.55, 1.7, 1.62],
      [0.74, 3.2, 2.3, 1.58],
    ];
    for (const [t, bw, bd, bh] of boxes) {
      const px = a[0] + (b[0] - a[0]) * t + inN[0] * 3.1;
      const pz = a[1] + (b[1] - a[1]) * t + inN[1] * 3.1;
      S.box('neutral', px, pz, bw, bd, 14.45, 14.55 + bh, ...u, 'metal');
    }
  }
  { // 弘道大樓入口：雨庇、平台、台階、跨水池
    const p = byId.hongdao.model.parts[0].footprint, a = p[0], b = p[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], N = [1, 0], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    S.box('white', c[0] + 2.5, c[1], 17.5, 5, 3.4, 5.4, ...u, 'roof'); for (const s of [-8, -2.8, 2.8, 8]) block('white', c[0] + 4.4 + u[0] * s, c[1] + u[1] * s, .45, .6, 0, 3.4, ...u);
    // 2024 正射影像與照片 20：平台前是長六角形水池，兩端斜向階梯，外側是喇叭形樹籬；高度與級數為目視推估
    { const H = .45, T = [[-95.9, 131.4], [-92.4, 132.6], [-89.1, 134.7], [-88.2, 155.2], [-91.3, 157.5], [-95.6, 158.7]], bar = (m, a, b, w, y0, y1, tall) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), v = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; S.box(m, q[0], q[1], l + w * .6, w, y0, y1, ...v); solid(rect(q[0], q[1], l, w, ...v), 0, tall); };
      S.prism(orient(T), 0, H, 'granite', 'floor'); surface(orient(T), H); S.box('granite', -96.5, 145.9, 1.2, 3, 0, .22, 1, 0, 'floor'); surface(rect(-96.5, 145.9, 1.2, 3), .22); // 門內一階，平台與室內才接得上
      for (const [C, d, w] of [[[-90.75, 133.7], [.72, -.69], 3.5], [[-89.75, 156.35], [.74, .673], 3.5]]) { const n = [-d[1], d[0]], at = (t, o = 0) => [C[0] + d[0] * t + n[0] * o, C[1] + d[1] * t + n[1] * o];
        for (const [t0, t1, h] of [[-1.6, 2.9, .45], [2.9, 3.7, .3], [3.7, 4.5, .15]]) { const q = at((t0 + t1) / 2); S.box('granite', q[0], q[1], t1 - t0, w, 0, h - (h === H ? .006 : 0), ...d, 'floor'); surface(rect(q[0], q[1], t1 - t0 + .02, w, ...d), h); }
        for (const o of [-1, 1]) bar('white', at(o * n[0] > 0 ? 1.2 : .6, o * (w / 2 + .12)), at(5, o * (w / 2 + .12)), .26, 0, .82, 1.3); }
      const P = [[-86.2, 131.5], [-83.2, 135.4], [-82.3, 155], [-84.9, 159], [-88.1, 155.2], [-89, 134.7]]; for (let k = 0; k < 6; k++) { const a = P[k], b = P[(k + 1) % 6], ter = k === 4; bar('white', a, b, .34, 0, ter ? .74 : .42, 1.3); }
      const hb = orient([[-84.6, 131.6], [-78, 131.3], [-80.6, 135.8], [-80, 144.5], [-79.5, 153.1], [-77.9, 159], [-83.6, 158.8], [-81.9, 155.2], [-82.8, 135.4]]); S.prism(hb, 0, .5, 'hedge', 'hedge'); solid(hb, 0, 1);
      for (let k = 0; k < 26; k++) { const t = k / 25, x = -81.6 + .9 * t + (R() - .5) * 1.2; roofTrees.push([x, 134 + 22.5 * t, 'shrub', .55 + R() * .3, .28]); } }
    walk.water = [[0, 9e3], [1, 9e3], [1, 9001]];
    for (const [t, w] of [[-5.85, 2.3], [3.15, 7.7]]) { S.box('d', c[0] + .25 + u[0] * t, c[1] + u[1] * t, w, .3, .45, 3.4, ...u); solid(rect(c[0] + .25 + u[0] * t, c[1] + u[1] * t, w, .36, ...u), 0, 3.4); } // 中間留大門
    // 平台前修剪過的矮樹籬（照片 20）、南側無障礙坡道與綠色玻璃欄杆、池邊植栽；坡道長度與植栽位置為示意
    { const x0 = -94.6, x1 = -92.8, z0 = 157.9, z1 = z0 + 8, H = z => .45 * Math.max(0, Math.min(1, (z1 - z) / (z1 - z0))), Q = (x, z, h) => [x, h, z];
      S.quad('floor', Q(x0, z0, .45), Q(x0, z1, .02), Q(x1, z1, .02), Q(x1, z0, .45)); surface([[x0, z0 - .5], [x1, z0 - .5], [x1, z1], [x0, z1]], (x, z) => H(z));
      for (const x of [x0, x1]) { S.quad('white', Q(x, z0, 0), Q(x, z1, 0), Q(x, z1, .02), Q(x, z0, .45)); S.quad('white', Q(x, z1, 0), Q(x, z0, 0), Q(x, z0, .45), Q(x, z1, .02)); S.quad('greenglass', Q(x, z0, .5), Q(x, z1, .1), Q(x, z1, 1.05), Q(x, z0, 1.45)); for (let k = 0; k <= 5; k++) { const z = z0 + (z1 - z0) * k / 5; S.box('metal', x, z, .05, .05, H(z), H(z) + 1.02); } solid(rect(x, (z0 + z1) / 2, .12, z1 - z0), 0, 1.7); } }
    for (const [ax, az, bx, bz] of [[-91, 125.6, -94.6, 129.4]]) for (let k = 0; k < 7; k++) { const t = (k + .5) / 7, X = ax + (bx - ax) * t, Z = az + (bz - az) * t; if (k % 3 === 1) S.box('granite', X, Z, .7 + R() * .4, .5, 0, .35 + R() * .3, .8, .6); else roofTrees.push([X, Z, 'shrub', .7 + R() * .35, 0]); }
    for (const [X, Z, h] of [[-79, 108, 11], [-75.5, 103.5, 13], [-82, 113, 10], [-86, 109, 12], [-66, 103, 11]]) roofTrees.push([X, Z, 'palm', h, 0]);
  }
  for (const b of D.buildings) for (const pt of b.model.parts.filter(q => /電梯塔/.test(q.label ?? '') && q.lift)) { // 明誠大樓南側透明電梯：保留每層朝走廊的門、樓層牌、外牆「電梯」牌與碰撞，改為細金屬框＋透明玻璃＋內部車廂/導軌/樓板（推估，無照片）
    const [A, B, C, E] = pt.footprint, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = mid(A, B), L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], o = [u[1], -u[0]], Dp = Math.hypot(C[0] - B[0], C[1] - B[1]), Htop = pt.floorHeightM;
    const bx = (M, s, t, w, d, y0, y1) => S.box(M, n[0] + u[0] * s + o[0] * t, n[1] + u[1] * s + o[1] * t, w, d, y0, y1, ...u);
    for (let f = 0; f < pt.lift.floors; f++) { const y = f * pt.lift.riseM; bx('neutral', 0, .1, L - .1, .2, y, y + 3); bx('black', 0, .2, 1.56, .06, y, y + 2.35); for (const s of [-.34, .34]) bx('metal', s, .24, .66, .04, y + .02, y + 2.15); bx('black', 1.12, .22, .16, .05, y + 1, y + 1.35); bx('bluesign', 0, .22, 1.5, .06, y + 2.42, y + 2.78);
      sign({ text: `電梯 ${f + 1}F`, x: n[0] + o[0] * .26, z: n[1] + o[1] * .26, y: y + 2.6, nx: o[0], nz: o[1], h: .24, color: '#ffffff' }); }
    // 四角細金屬柱與頂部外框
    for (const [cx, cz] of [[A[0] + .06, A[1] + .06], [B[0] - .06, B[1] + .06], [C[0] - .06, C[1] - .06], [E[0] + .06, E[1] - .06]]) S.box('metal', cx, cz, .13, .13, 0, Htop, ...u);
    for (const [a, b] of [[B, C], [C, E], [E, A]]) {
      const c = mid(a, b), l = Math.hypot(b[0] - a[0], b[1] - a[1]), eu = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [eu[1], -eu[0]];
      // 透明玻璃幕牆（退後 3cm 避開「電梯」藍牌）
      const p0 = [a[0] - v[0] * .03, a[1] - v[1] * .03], p1 = [b[0] - v[0] * .03, b[1] - v[1] * .03];
      S.quad('mcliftglass', [p0[0], 0, p0[1]], [p1[0], 0, p1[1]], [p1[0], Htop - .28, p1[1]], [p0[0], Htop - .28, p0[1]]);
      // 南側寬面兩道細直框
      if (l > 2.5) for (const k of [-.32, .32]) { const mp = [c[0] + eu[0] * l * k - v[0] * .02, c[1] + eu[1] * l * k - v[1] * .02]; S.box('metal', mp[0], mp[1], .07, .08, 0, Htop - .26, ...eu); }
      // 外牆「電梯」牌維持原位與大小
      S.box('bluesign', c[0] + v[0] * .04, c[1] + v[1] * .04, 1.5, .08, 2.5, 3.2, ...eu); sign({ text: '電梯', x: c[0] + v[0] * .1, z: c[1] + v[1] * .1, y: 2.85, nx: v[0], nz: v[1], h: .5, color: '#ffffff' });
      // 每層橫向金屬框＋桌面版半層細橫條
      for (let f = 1; f <= pt.lift.floors; f++) S.box('metal', c[0] + v[0] * .01, c[1] + v[1] * .01, l + .04, .09, f * pt.lift.riseM - .05, f * pt.lift.riseM + .05, ...eu);
      if (!LOW) for (let f = 0; f < pt.lift.floors; f++) S.box('metal', c[0] - v[0] * .01, c[1] - v[1] * .01, l - .06, .04, f * pt.lift.riseM + 1.8, f * pt.lift.riseM + 1.84, ...eu);
    }
    // 井道內每層樓板緣（中空讓車廂通過）
    for (let f = 1; f < pt.lift.floors; f++) {
      const fy = f * pt.lift.riseM;
      bx('concrete', 0, -.16, L - .22, .26, fy - .14, fy + .02);
      bx('concrete', -L * .5 + .22, -Dp * .5, .28, Dp - .22, fy - .14, fy + .02);
      bx('concrete', L * .5 - .22, -Dp * .5, .28, Dp - .22, fy - .14, fy + .02);
    }
    // 兩支主導軌＋電梯車廂（示意停在 2F）＋配重塊與鋼纜
    const shaftZ = -Dp * .5 - .02;
    for (const sx of [-1.02, 1.02]) bx('metal', sx, shaftZ, .08, .1, 0, Htop - .5);
    const cabY = pt.lift.riseM; // 2F y=3.6..6.1
    bx('neutral', 0, shaftZ, 1.76, 1.24, cabY, cabY + 2.48); // 車廂殼
    bx('metal', 0, shaftZ, 1.88, 1.32, cabY - .06, cabY + .08); // 底盤樑
    bx('metal', 0, shaftZ, 1.88, 1.32, cabY + 2.42, cabY + 2.58); // 頂部鋼架
    bx('ceillight', 0, shaftZ, 1.26, .76, cabY + 2.48, cabY + 2.54); // 頂燈
    bx('darkglass', 0, shaftZ + .64, 1.12, .05, cabY + .08, cabY + 2.22); // 車廂門窗
    if (!LOW) {
      for (const sx of [-.18, .18]) bx('metal', sx, shaftZ, .035, .035, cabY + 2.58, Htop - .4);
      bx('darkstone', 1.44, shaftZ - .06, .34, .78, pt.lift.riseM * 3, pt.lift.riseM * 3 + 1.9); // 配重塊
      for (const sz of [-.34, .34]) bx('metal', 1.44, shaftZ - .06 + sz, .04, .05, 0, Htop - .5);
      bx('metal', 0, shaftZ, .48, .58, Htop - .95, Htop - .4); // 頂部曳引輪示意
    }
    // 頂部淺色收邊帽
    bx('neutral', 0, -Dp * .5, L + .22, Dp + .22, Htop - .28, Htop + .06);
  }
  { // 明倫堂（照片 16）：兩側外掛混凝土樓梯、門廊兩旁花台；樓梯長度與高度為目視推估，只做外觀
    const p = byId.minglun.model.parts[0].footprint, side = (o, e, f) => { // o 正面角點，e 沿側牆往後，f 朝外
      const at = (s, w) => [o[0] + e[0] * s + f[0] * w, o[1] + e[1] * s + f[1] * w], bx = (m, s, w, l, d, y0, y1) => { const q = at(s, w); S.box(m, q[0], q[1], l, d, y0, y1, ...e); };
      // 兩折樓梯、三層：外側梯段往前上，內側梯段貼牆往後上，扶手是跟著斜度走的混凝土欄板加金屬管（照片 15）
      const N = 12, F0 = 2.1, F1 = 5.9, wall = 1.5, O = [1.72, 2.78], I = [.5, 1.56], hs = 2.2;
      const rail = (w, s0, y0, s1, y1) => { const V = (s, y, d) => { const q = at(s, w + d); return [q[0], y, q[1]]; }, two = (m, a, b, c, d) => { S.quad(m, a, b, c, d); S.quad(m, d, c, b, a); };
        for (const d of [-.06, .06]) two('white', V(s0, y0 - .34, d), V(s1, y1 - .34, d), V(s1, y1 + .8, d), V(s0, y0 + .8, d)); two('white', V(s0, y0 + .8, -.06), V(s1, y1 + .8, -.06), V(s1, y1 + .8, .06), V(s0, y0 + .8, .06)); two('white', V(s0, y0 - .34, -.06), V(s1, y1 - .34, -.06), V(s1, y1 - .34, .06), V(s0, y0 - .34, .06));
        for (const s of [[s0, y0], [s1, y1]]) two('white', V(s[0], s[1] - .34, -.06), V(s[0], s[1] - .34, .06), V(s[0], s[1] + .8, .06), V(s[0], s[1] + .8, -.06));
        two('metal', V(s0, y0 + 1, 0), V(s1, y1 + 1, 0), V(s1, y1 + 1.06, 0), V(s0, y0 + 1.06, 0));
        const n = Math.max(1, Math.ceil(Math.abs(y1 - y0) / .4)); for (let k = 0; k < n; k++) { const a = s0 + (s1 - s0) * k / n, b = s0 + (s1 - s0) * (k + 1) / n, c = at((a + b) / 2, w), lo = Math.min(y0 + (y1 - y0) * k / n, y0 + (y1 - y0) * (k + 1) / n); S.box('metal', c[0], c[1], .04, .04, lo + .8 + Math.abs(y1 - y0) / n / 2, lo + 1.03 + Math.abs(y1 - y0) / n / 2, ...e); solid(rect(c[0], c[1], Math.abs(b - a) + .04, .14, ...e), lo - .34, lo + 1.4); } };
      const run = (lane, s0, y0, s1, y1) => { const c = (lane[0] + lane[1]) / 2, d = lane[1] - lane[0]; for (let k = 0; k < N; k++) { const y = y0 + (y1 - y0) * (k + 1) / N; bx('granite', s0 + (s1 - s0) * (k + .5) / N, c, Math.abs(s1 - s0) / N + .01, d, Math.max(0, y - .36), y); }
        const q = [at(s0, lane[0] - .06), at(s1, lane[0] - .06), at(s1, lane[1] + .06), at(s0, lane[1] + .06)]; surface(q, (x, z) => { const t = ((x - o[0]) * e[0] + (z - o[1]) * e[1] - s0) / (s1 - s0); return y0 + (y1 - y0) * Math.max(0, Math.min(1, t)); });
        rail(lane[1], s0, y0, s1, y1); if (lane === O) rail(lane[0], s0, y0, s1, y1); };
      const plat = (a, b, y, end) => { const q = [at(a, .26), at(b, .26), at(b, O[1] + .06), at(a, O[1] + .06)]; S.prism(orient(q), y - .3, y, 'white', 'granite', 'slabUnder'); surface(q, y); rail(O[1], a, y, b, y); const c = at(end, wall); S.box('white', c[0], c[1], .12, O[1] - .2, y - .34, y + .8, ...e); S.box('metal', c[0], c[1], .05, O[1] - .2, y + 1, y + 1.06, ...e); solid(rect(c[0], c[1], .16, O[1] - .1, ...e), y - .34, y + 1.4); };
      const c0 = at(4, .1); S.box('brick', c0[0], c0[1], 7.6, .34, 0, 11.3, ...e, 'white'); { const q = at(4, .55); S.box('white', q[0], q[1], 8.2, 1.3, 11.3, 12.5, ...e); }
      for (const y of [0, 2 * hs]) { run(O, F1, y, F0, y + hs); plat(.6, F0, y + hs, .6); run(I, F0, y + hs, F1, y + 2 * hs); plat(F1, 7.5, y + 2 * hs, 7.5); bx('metal', 6.7, .3, 1.1, .08, y + 2 * hs, y + 2 * hs + 2.15); bx('black', 6.7, .345, .03, .01, y + 2 * hs + .05, y + 2 * hs + 2.1); }
      rail(O[0], F1, 4 * hs, 7.5, 4 * hs); // 頂層平台沒有再往上的梯段
      { const c = at(F1 + .06, (O[0] + O[1]) / 2); S.box('white', c[0], c[1], .12, 1.06, 4 * hs - .34, 4 * hs + .8, ...e); solid(rect(c[0], c[1], .16, 1.1, ...e), 4 * hs - .3, 4 * hs + 1.4); }
      { const c = at(F1 - .1, (I[0] + I[1]) / 2 - .1); S.box('white', c[0], c[1], .12, 1.35, 0, 2 * hs - .3, ...e); solid(rect(c[0], c[1], .16, 1.4, ...e), 0, 2 * hs - .3); }
      for (const [s, h] of [[.75, 6.3], [7.35, 8.5]]) bx('white', s, O[1] - .2, .32, .32, 0, h);
      for (const [a, b, y1] of [[.6, F1 - .1, 1.9]]) { const c = at((a + F0) / 2 + .2, (O[0] + O[1]) / 2 - .5); solid(rect(c[0], c[1], F0 - a + 1.2, 2.3, ...e), 0, y1); } // 平台下方低矮處
      { const c = at(4, .1); solid(rect(c[0], c[1], 7.6, .4, ...e), 0, 12); } };
    const U = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, e0 = U(p[0], p[1]), e1 = U(p[3], p[2]), fr = U(p[0], p[3]);
    side(p[0], e0, [-fr[0], -fr[1]]); side(p[3], e1, fr);
    for (const [o, d] of [[p[0], fr], [p[3], [-fr[0], -fr[1]]]]) { const at = s => [o[0] + d[0] * s - e0[0] * 1.1, o[1] + d[1] * s - e0[1] * 1.1], c = at(4.6); S.box('white', c[0], c[1], 8, 1.5, 0, .72, ...d); S.box('hedge', c[0], c[1], 7.7, 1.2, .72, .8, ...d); solid(rect(c[0], c[1], 8, 1.5, ...d), 0, 1.4); for (let k = 0; k < 9; k++) { const q = at(1.1 + k * .88); if (k % 3 === 1) S.box('granite', q[0], q[1], .8, .6, .78, 1.1 + R() * .2, .8, .6); else roofTrees.push([q[0], q[1], 'shrub', .55 + R() * .25, .75]); } }
  }
  { // 前庭草坪邊的弧形矮牆與馬賽克壁畫（照片 05）；位置為示意
    const W = [[-22.2, 41], [-23.2, 45], [-23.7, 49], [-23.6, 52.6]]; for (let i = 0; i < 3; i++) { const [a, b] = [W[i], W[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; S.box('granite', m[0], m[1], l + .1, .4, 0, .85, ...d); solid(rect(m[0], m[1], l, .4, ...d), 0, 1.2); const o = [d[1] * .22, -d[0] * .22]; for (const s of [1, -1]) { const A = [a[0] + o[0] * s, a[1] + o[1] * s], B = [b[0] + o[0] * s, b[1] + o[1] * s]; s > 0 ? S.wall('mosaicart', A, B, .1, .75, [i / 3, 0, (i + 1) / 3, 0, (i + 1) / 3, 1, i / 3, 1]) : S.wall('mosaicart', B, A, .1, .75, [i / 3, 0, (i + 1) / 3, 0, (i + 1) / 3, 1, i / 3, 1]); } }
  }
  for (const [i, [x, z, r]] of (D.parkedCars?.items ?? []).entries()) { // 二校區停車場的車，示意
    const u = [Math.cos(r), Math.sin(r)], c = ['carwhite', 'cargray', 'cardark', 'carwhite'][i % 4]; S.box(c, x, z, 4.4, 1.78, .3, .92, ...u); S.box('black', x - u[0] * .2, z - u[1] * .2, 2.5, 1.56, .92, 1.36, ...u); S.box(c, x - u[0] * .2, z - u[1] * .2, 2.1, 1.5, 1.36, 1.46, ...u); for (const s of [-1.35, 1.35]) S.box('black', x + u[0] * s, z + u[1] * s, .62, 1.8, 0, .6, ...u); solid(rect(x, z, 4.4, 1.8, ...u), 0, 1.5); }
  if (byId.mingheng) { const y = byId.mingheng.model.parts[0], h = y.floorHeightM * (y.floorTo ?? y.floors ?? 5) + 1.7, u = [.946, -.325]; for (const [t, d, l, w] of [[-3.4, 0, .2, 7], [3.4, 0, .2, 7], [0, -3.4, 7, .2], [0, 3.4, 7, .2]]) S.box('concrete', -179.8 + u[0] * t - u[1] * d, 236 + u[1] * t + u[0] * d, l, w, h, h + 2, ...u); for (const t of [-1.6, 1.6]) S.box('metal', -179.8 + u[0] * t, 236 + u[1] * t, 2, 3.4, h, h + 1.7, ...u); } // 屋頂機房圍籬，位置依正射影像
  for (const [label, y] of [['二樓平台', 3.3], ['圓弧量體', 6.9]]) { // 明道樓架空層：格子梁天花板與嵌燈（照片 28），間距為目視推估
    const F = offset(D.buildings.find(b => b.id === 'mingdao').model.parts.find(q => q.label === label).footprint, -.5), G = 2.4, xs = F.map(q => q[0]), zs = F.map(q => q[1]);
    const cut = (ax, v) => { const o = []; F.forEach((a, i) => { const b = F[(i + 1) % F.length]; if ((a[ax] > v) !== (b[ax] > v)) o.push(a[1 - ax] + (b[1 - ax] - a[1 - ax]) * (v - a[ax]) / (b[ax] - a[ax])); }); return o.sort((p, q) => p - q); };
    for (const ax of [0, 1]) { const V = ax ? zs : xs; for (let v = Math.min(...V) + G / 2; v < Math.max(...V); v += G) { const c = cut(ax, v); for (let k = 0; k + 1 < c.length; k += 2) { const q = (c[k] + c[k + 1]) / 2, L = c[k + 1] - c[k]; ax ? S.box('white', q, v, L, .26, y - .36, y + .02) : S.box('white', v, q, .24, L, y - .355, y + .02); } } }
    for (let x = Math.min(...xs) + G; x < Math.max(...xs); x += G) for (let z = Math.min(...zs) + G; z < Math.max(...zs); z += G) if (inside(x, z, F)) S.cyl('lamp', x, z, .13, y - .05, y + .01, 8);
  }
  { // 屋頂設施，位置依 2024 正射影像判讀，高度為示意
    for (const [x0, x1] of [[70, 96], [116, 142]]) for (let r = 0; r < 4; r++) for (let x = x0; x < x1; x += 4.4) { const z = 76.4 + r * 2.5, w = Math.min(4.2, x1 - x), uv = [0, 0, 1.4, 0, 1.4, 1, 0, 1]; S.quad('pvpanel', [x, 19.7, z + 2.2], [x + w, 19.7, z + 2.2], [x + w, 20.35, z], [x, 20.35, z], uv); S.quad('metal', [x, 20.33, z], [x + w, 20.33, z], [x + w, 19.68, z + 2.2], [x, 19.68, z + 2.2]); for (const px of [x + .3, x + w - .3]) { S.box('metal', px, z + .1, .07, .07, 18.9, 20.3); S.box('metal', px, z + 2.1, .07, .07, 18.9, 19.7); } }
    S.box('greendeck', 5, 82, 15, 12, 18.9, 19.02); for (const [x, z, l, w] of [[5, 76, 15, .14], [5, 88, 15, .14], [-2.5, 82, .14, 12], [12.5, 82, .14, 12]]) S.box('white', x, z, l, w, 18.9, 20);
    S.cyl('white', 3.5, 79.6, 2, 19, 20.4, 24); for (let k = 0; k < 10; k++) { const a0 = k / 10 * Math.PI / 2; S.cyl('white', 3.5, 79.6, 2.15 * Math.cos(a0), 20.4 + 2.1 * Math.sin(a0), 20.4 + 2.1 * Math.sin(a0 + Math.PI / 20) + .02, 24); }
    for (let k = 0; k < 7; k++) for (const o of [0, 5.5]) { const x = 98.3 + k * 6.03 - o * .13, z = 105.6 + k * 1 + o; S.cyl('metal', x, z, .28, 14, 14.5, 10); S.cyl('metal', x, z, .5, 14.5, 15.1, 12); }
  }
  { // 弘道五樓（照片 21）：白磚牆、朱紅格扇門與圓柱、深色出簷、匾額、石板庭院、灰瓦白牆；開間數與位置為示意
    const Y = 14, hall = (x0, x1, z, N, text) => {
      const f = (x, w, o, d, y0, y1, m) => S.box(m, x, z + N * o, w, d, Y + y0, Y + y1), W = (m, a, b, y0, y1, uv) => N < 0 ? S.wall(m, [a, z + N * .12], [b, z + N * .12], Y + y0, Y + y1, uv) : S.wall(m, [b, z + N * .12], [a, z + N * .12], Y + y0, Y + y1, uv);
      f((x0 + x1) / 2, x1 - x0, 0, .16, 0, 3.4, 'whitebrick'); const c = (x0 + x1) / 2, n = 3, bw = 2.7, D0 = c - n * bw / 2;
      for (let k = 0; k < n; k++) W('lattice', D0 + k * bw + .2, D0 + (k + 1) * bw - .2, .12, 2.5, [0, 0, 2, 0, 2, 1, 0, 1]);
      for (let k = 0; k <= n; k++) { const x = D0 + k * bw; S.cyl('redwood', x, z + N * .3, .2, Y, Y + 2.75, 14); S.cyl('yellow', x, z + N * .3, .23, Y, Y + .1, 14); solid(rect(x, z + N * .3, .45, .45), Y, Y + 2.7); }
      f(c, n * bw + .8, .28, .34, 2.5, 2.85, 'darkwood'); for (const s of [-1, 1]) { const x = c + s * (n * bw / 2 + 1.1); if (x > x0 + .6 && x < x1 - .6) W('lattice', x - .5, x + .5, .9, 2.4, [0, .35, 1, .35, 1, 1, 0, 1]); }
      for (let x = x0 - .9; x < x1 + .9; x += .42) f(x, .12, .75, 1.5, 3.12, 3.28, 'darkwood');
      if (text) { S.box('redwood', c, z + N * .55, 2.7, .1, Y + 2.62, Y + 3.2); sign({ text, x: c, z: z + N * .62, y: Y + 2.91, nx: 0, nz: N, h: .46, color: '#f0c64a' }); } };
    hall(-108, -97.6, 156.4, -1, '壇講學國'); hall(-127, -103, 133.4, 1, '集雅亭蘭');
    S.cap('floor', [[-108.2, 133.6], [-108.2, 156.2], [-98.2, 156.2], [-98.2, 133.6]].reverse(), Y + .02);
    S.box('white', -98, 144.9, .22, 21, Y, Y + 2.05); S.box('roofdark', -98, 144.9, .62, 21.2, Y + 2.05, Y + 2.2); solid(rect(-98, 144.9, .3, 21), Y, Y + 2);
    for (const z of [138.5, 145, 151.5]) S.quad('lattice', [-98.13, Y + .95, z - .8], [-98.13, Y + .95, z + .8], [-98.13, Y + 1.65, z + .8], [-98.13, Y + 1.65, z - .8], [0, .62, 1, .62, 1, 1, 0, 1]);
    for (const [x, z] of [[-107.4, 155.2], [-98.9, 155.2], [-109.6, 134.8], [-120.4, 134.8]]) { S.cyl('pottery', x, z, .3, Y, Y + .5, 12); roofTrees.push([x, z, 'shrub', 1, Y + .4]); solid(rect(x, z, .6, .6), Y, Y + 1.2); }
  }
  { // 明衡大樓：東北面樓頂圓塔與中間直排小格玻璃窗（保留第 600 行既有門洞 y=3.6..6.35，白字校舍名不動）
    const p = byId.mingheng.model.parts[0].footprint, a = p[0], b = p[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], N = normal(a, b), t = .27, x = a[0] + (b[0] - a[0]) * t - N[0] * 5.2, z = a[1] + (b[1] - a[1]) * t - N[1] * 5.2, y = 18;
    { const q = (t, o) => [a[0] + (b[0] - a[0]) * t + N[0] * o, a[1] + (b[1] - a[1]) * t + N[1] * o], c = q(.137, -5); S.box('concrete', c[0], c[1], L * .274, 10.4, 17.9, 19.5, ...u, 'roof'); const g0 = q(.31, .22), g1 = q(.4, .22); for (const [y0, y1] of [[0, 3.6], [6.35, 18]]) S.prism([q(.3, -.3), q(.41, -.3), q(.41, .16), q(.3, .16)], y0, y1, 'concrete', 'concrete', 'concrete'); for (let l = 2; l < 5; l++) S.wall('mhgrid', g0, g1, l * 3.6 + .2, l * 3.6 + 3.4, [0, 0, 1, 0, 1, 1, 0, 1]); }
    const ring = r => Array.from({ length: 32 }, (_, i) => [x + r * Math.cos(i / 32 * 6.2832), z + r * Math.sin(i / 32 * 6.2832)]);
    S.prism(ring(5), y, y + 4.4, 'concrete', 'roof');
    // 水泥圓筒下方一圈整齊方窗（位於白字校名下方，絕不蓋到「明衡大樓」白字）
    for (let i = 0; i < 16; i++) { const g = i * (6.2832 / 16); S.box('darkglass', x + 5.02 * Math.cos(g), z + 5.02 * Math.sin(g), .12, .95, y + .95, y + 1.95, Math.cos(g), Math.sin(g)); }
    // 最上方細柱撐起的鏤空圓環
    S.strip('concrete', ring(5.05), .48, y + 5.8, y + 6.35, true);
    for (let i = 0; i < 14; i++) S.cyl('concrete', x + 4.92 * Math.cos(i * (6.2832 / 14)), z + 4.92 * Math.sin(i * (6.2832 / 14)), .13, y + 4.4, y + 5.82, 8);
    const A = Math.atan2(N[1], N[0]); [...'明衡大樓'].forEach((ch, i) => { const g = A + (i - 1.5) * .42 * (N[0] * u[1] - N[1] * u[0] > 0 ? -1 : 1); sign({ text: ch, x: x + 5.1 * Math.cos(g), z: z + 5.1 * Math.sin(g), y: y + 3.05, nx: Math.cos(g), nz: Math.sin(g), h: 1.2, color: '#f2f2ee' }); });
  }
  { // 觀測圓頂：照片 10、11、27 都在校歌牆後方的明仁樓屋頂上
    const x = 3.3, z = 80.2, /* 天文圓頂：2024 正射影像在主屋頂上 */ d = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 12, 0, 6.2832, 0, 1.5708), M.metal); d.position.set(x, 19.9, z); d.castShadow = true; scene.add(d); S.cyl('metal', x, z, 2.7, 18, 19.9, 24);
  }
  { // 明道樓：大樓梯
    const l = LM.grandstair, P = l.path, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const T = cum[cum.length - 1], curve = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(p[0], 0, p[1]))), n = 24, wd = t => l.widthM[0] + (l.widthM[1] - l.widthM[0]) * Math.min(1, t * 1.6);
    const side = t => { const c = curve.getPointAt(t), d = curve.getTangentAt(t), w = wd(t) / 2; return [[c.x - d.z * w, c.z + d.x * w], [c.x + d.z * w, c.z - d.x * w]]; };
    for (let k = 0; k < n; k++) { const [a, b] = side(k / n), [c, d] = side((k + 1) / n), h = l.riseM * (k + 1) / n, q = orient([a, b, d, c]); S.prism(q, Math.max(0, h - .55), h, 'granite', 'granite', 'slabUnder'); surface(q, h); if (h > .6 && h < 2.5) solid(q, 0, h - .58); for (const [e, f] of [[a, c], [b, d]]) { const L = Math.hypot(f[0] - e[0], f[1] - e[1]), u = [(f[0] - e[0]) / L, (f[1] - e[1]) / L], m = [(e[0] + f[0]) / 2, (e[1] + f[1]) / 2]; S.box('white', m[0], m[1], L + .08, .22, Math.max(0, h - .7), h + .5, ...u); S.box('glassrail', m[0], m[1], L, .05, h + .5, h + 1, ...u); solid(rect(m[0], m[1], L + .1, .25, ...u), 0, h + 1); } }
    
  }
  // ---------- 連通道、樓梯、美食街 ----------
  // 一段坡道或樓梯：a→b，高度 h0→h1，steps=0 為斜坡
  const stairSigns = [], floorName = k => k < 0 ? `B${-k}` : `${k + 1}F`;
  function flight(a, b, w, h0, h1, steps, rail = true) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], N = [-u[1], u[0]], P = (s, t) => [a[0] + u[0] * s + N[0] * t, a[1] + u[1] * s + N[1] * t], H = s => h0 + (h1 - h0) * s / L, h = w / 2;
    if (steps) for (let k = 0; k < steps; k++) { const c = P((k + .5) * L / steps, 0), y = h0 + (h1 - h0) * (k + 1) / steps; S.box('granite', c[0], c[1], L / steps + .02, w, y - .38, y, ...u); surface(rect(c[0], c[1], L / steps + .04, w, ...u), y); }
    else {
      const Q = (s, t, y) => { const q = P(s, t); return [q[0], y, q[1]]; };
      S.quad('floor', Q(0, h, h0), Q(L, h, h1), Q(L, -h, h1), Q(0, -h, h0), [0, 0, L / 3, 0, L / 3, w / 3, 0, w / 3]); S.quad('slabUnder', Q(0, -h, h0 - .3), Q(L, -h, h1 - .3), Q(L, h, h1 - .3), Q(0, h, h0 - .3));
      surface([P(0, -h), P(L, -h), P(L, h), P(0, h)], (x, z) => H(Math.max(0, Math.min(L, (x - a[0]) * u[0] + (z - a[1]) * u[1]))));
    }
    if (!rail) { // 靠牆的不鏽鋼扶手
      const Q = (s, t, y) => { const q = P(s, t); return [q[0], y, q[1]]; };
      for (const o of [-1, 1]) { const t = o * (h - .09), i = o * (h - .02), v = [Q(.1, t, h0 + .92), Q(L - .1, t, h1 + .92), Q(L - .1, t, h1 + .98), Q(.1, t, h0 + .98)]; S.quad('metal', ...(o < 0 ? [v[1], v[0], v[3], v[2]] : v)); const e = [v[3], Q(.1, i, h0 + .98), Q(L - .1, i, h1 + .98), v[2]]; S.quad('metal', ...(o < 0 ? [e[0], e[3], e[2], e[1]] : e)); }
      return;
    }
    const Q = (s, t, y) => { const q = P(s, t); return [q[0], y, q[1]]; };
    for (const t of [-h, h]) {
      // 護欄與斜側板外推 10.5cm 避開 granite 踏階邊緣，徹底消除樓梯側面 Z-fighting 鋸齒破面
      const o = t > 0 ? 1 : -1, tc = t + o * .105;
      for (const [m, lo, hi, e] of [['white', -.6, .62, .09], ['glassrail', .62, 1.08, .02]]) { for (const [d, f] of [[tc + o * e, o], [tc - o * e, -o]]) { const v = [Q(0, d, h0 + lo), Q(L, d, h1 + lo), Q(L, d, h1 + hi), Q(0, d, h0 + hi)]; S.quad(m, ...(f > 0 ? [v[1], v[0], v[3], v[2]] : v)); } if (m === 'white') S.quad(m, Q(0, tc - e, h0 + hi), Q(0, tc + e, h0 + hi), Q(L, tc + e, h1 + hi), Q(L, tc - e, h1 + hi)); }
      const n = Math.ceil(L / 1.2); for (let k = 0; k < n; k++) { const s = (k + .5) * L / n, c = P(s, tc); solid(rect(c[0], c[1], L / n + .05, .16, ...u), H(s) - .5, H(s) + 1.1); }
    }
  }
  for (const l of D.landmarks) {
    if (l.type === 'skybridge') { // 照片 25：四層上坡連通道與圓柱
      const [a, b] = l.path, L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], w = l.widthM;
      for (const n of l.levels) { flight(a, b, w, n * l.riseM, (n + 1) * l.riseM, 0); if (!l.openLevels.includes(n)) { S.box('metal', a[0], a[1], .08, w, n * l.riseM + .2, n * l.riseM + 1.1, ...u); solid(rect(a[0], a[1], .3, w, ...u), n * l.riseM, n * l.riseM + 1.2); } }
      for (const t of [.12, .8]) for (const s of [-1, 1]) { const x = a[0] + (b[0] - a[0]) * t - u[1] * s * (w / 2 + .3), z = a[1] + (b[1] - a[1]) * t + u[0] * s * (w / 2 + .3); S.cyl('white', x, z, .32, 0, (l.levels.at(-1) + t) * l.riseM, 14); solid(rect(x, z, .6, .6), 0, 22); }
    }
    if (l.type === 'stairwell') { // 雙跑樓梯，每層一折；frame 是斜向大樓的局部座標，inner 表示在大樓內部（不另做屋頂）
      const [x0, z0, x1, z1] = l.rect, m = (x0 + x1) / 2, w = m - x0 - .2, T = z0 + 1.7, h = l.riseM, F = l.frame ?? { o: [0, 0], u: [1, 0] }, fu = F.u, P = (x, z) => [F.o[0] + fu[0] * x - fu[1] * z, F.o[1] + fu[1] * x + fu[0] * z];
      const bx = (M, x, z, W, d, y0, y1, hard = [y0, y1]) => { const c = P(x, z); S.box(M, c[0], c[1], W, d, y0, y1, ...fu); solid(rect(c[0], c[1], W, Math.max(d, .18), ...fu), ...hard); };
      const kb = l.base ?? 0; for (let k = kb; k < l.levels - 1; k++) { flight(P(m + .12 + w / 2, z1), P(m + .12 + w / 2, T), w, k * h, (k + .5) * h, 10, false); const y = (k + .5) * h, p = [P(x0, z0), P(x1, z0), P(x1, T), P(x0, T)]; S.prism(p, y - .3, y, 'white', 'granite', 'slabUnder'); surface(p, y); flight(P(x0 + .08 + w / 2, T), P(x0 + .08 + w / 2, z1), w, y, (k + 1) * h, 10, false); }
      // 沒有地下室的樓梯，一樓上行梯段底下封起來，免得留一個用途不明的空洞
      if (kb === 0) bx('white', (x0 + m) / 2, z1 - .12, m - x0, .1, 0, h - .3);
      // 地下室往上梯段底下的低矮處封起來，人才不會鑽進梯底
      if (kb < 0) { const Y = kb * h, e = T + 2.4, c = P((x0 + m) / 2, (z0 + e) / 2); bx('white', (x0 + m) / 2, e, m - x0, .1, Y, Y + 2.15); solid(rect(c[0], c[1], m - x0, e - z0, ...fu), Y, Y + 1.5); }
      const top = l.levels * h - (l.inner ? .3 : 0); for (const [x, a, b] of [[m, T + .05, z1 - .1], [x0, z0, z1], [x1, z0, z1]]) bx('white', x, (a + b) / 2, .18, b - a, kb * h, x === m ? l.levels * h - h + 1.1 : top, [kb * h, top]);
      if (kb < 0 && !l.inner) bx('white', m, z0, x1 - x0, .18, kb * h, 0); if (l.inner) bx('white', m, z0, x1 - x0, .18, kb * h, top); if (!l.inner || l.cap) { const q = [P(x0, z0), P(x1, z0), P(x1, z1), P(x0, z1)]; S.prism(q, top - .28, top, 'white', 'roof', 'slabUnder'); slabs.push(boxed(q, top - .28)); }
      if (l.shaft) bx('white', m, (z0 + z1) / 2, x1 - x0, z1 - z0, l.levels * h - .3, l.shaft * h); // 只往下的樓梯：上面各樓填實，不留洞
      if (!l.inner) { const c = P(m, z0 + .16); S.box('white', c[0], c[1], x1 - x0 - .1, .32, (kb + .5) * h - .3, top, ...fu); } // 平台牆：擋住後面建築外牆的窗與橫帶，樓層牌才不會被切斷
      if (l.back) bx('white', m, z0 + .05, x1 - x0, .1, 0, top);
      bx('metal', (m + x1) / 2, z1, x1 - m, .08, (l.levels - 1) * h + .2, (l.levels - 1) * h + 1.1);
      // 樓層標示：平台牆寫往上、往下各到幾樓，靠走廊的側牆寫這一層；樣式為示意
      for (let k = kb; k < l.levels - 1; k++) { const y = (k + .5) * h + 1.45, zs = z0 + (l.inner ? .12 : .36), a = P(m - .65, zs), b = P(m + .65, zs); stairSigns.push([a, b, y, .55, `↑ ${floorName(k + 1)}   ↓ ${floorName(k)}`]); }
      for (let k = kb; k < l.levels; k++) for (const [x, za, zb] of [[x0 + .11, z1 - .35, z1 - 1.25], [x1 - .11, z1 - 1.25, z1 - .35]]) stairSigns.push([P(x, za), P(x, zb), k * h + 1.45, .5, floorName(k)]);
    }
    if (l.type === 'basement') { // 地下一樓：地板、天花板、四面牆與示意家具；樓梯井上方的地面在 cutHoles 挖開
      const Y = l.y, p = orient(l.footprint); S.cap('floor', p, Y); basements.push(Object.assign(boxed(p, 0), { floor: Y, hole: l.hole }));
      for (const q of l.ceiling) { S.prism(orient(q), -.3, -.03, 'white', null, 'slabUnder'); slabs.push(boxed(q, -.03)); }
      const wall = (a, b, t) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; return [(a[0] + b[0]) / 2 + u[1] * t, (a[1] + b[1]) / 2 - u[0] * t, L, u]; };
      p.forEach((a, i) => { const b = p[(i + 1) % p.length], [x, z, L, u] = wall(a, b, .2); S.wall(l.tone, b, a, Y, Y + 1.1); S.wall('white', b, a, Y + 1.1, -.03); solid(rect(x, z, L + .4, .4, ...u), Y, -.1); });
      for (const [a, b] of l.walls) { const [x, z, L, u] = wall(a, b, 0); S.box(l.tone, x, z, L, .16, Y, Y + 1.1, ...u); S.box('white', x, z, L, .16, Y + 1.1, -.03, ...u); solid(rect(x, z, L, .18, ...u), Y, -.1); }
      { // 樓梯口的指示牌：左側往下到 B1
        const [A, B, , E] = l.hole, W = Math.hypot(B[0] - A[0], B[1] - A[1]), H = Math.hypot(E[0] - A[0], E[1] - A[1]), u = [(B[0] - A[0]) / W, (B[1] - A[1]) / W], v = [(E[0] - A[0]) / H, (E[1] - A[1]) / H], t = '↓ B1 ' + l.label, c = [E[0] + u[0] * W * .27, E[1] + u[1] * W * .27];
        S.box('bluesign', c[0], c[1], W * .46, .06, 2.3, 2.62, ...u); sign({ text: t, x: c[0] + v[0] * .04, z: c[1] + v[1] * .04, y: 2.46, nx: v[0], nz: v[1], h: Math.min(.24, W * .42 / [...t].length * .95), color: '#ffffff' }); }
      const X = p.map(q => q[0]), Z = p.map(q => q[1]); for (let x = Math.min(...X) + 2.5; x < Math.max(...X) - 1; x += 5) for (let z = Math.min(...Z) + 2.5; z < Math.max(...Z) - 1; z += 4) if (inside(x, z, p) && l.ceiling.some(q => inside(x, z, q))) S.box('ceillight', x, z, 1.5, .3, -.36, -.3);
      for (const it of l.items) { const [x, z] = it.at, [w, d] = it.size, u = it.u, v = [-u[1], u[0]], bx = (M, s, t, W, D, y0, y1) => S.box(M, x + u[0] * s + v[0] * t, z + u[1] * s + v[1] * t, W, D, Y + y0, Y + y1, ...u), hard = h => solid(rect(x, z, w, d, ...u), Y, Y + h);
        if (it.k === 'table') { bx('white', 0, 0, w, d, .7, .75); for (const s of [-1, 1]) { bx('metal', s * (w / 2 - .15), 0, .08, d * .7, 0, .7); bx('blue', 0, s * (d / 2 + .35), w * .9, .3, .4, .45); bx('metal', 0, s * (d / 2 + .35), w * .8, .06, 0, .4); } solid(rect(x, z, w, d + 1, ...u), Y, Y + .9); }
        else if (it.k === 'counter') { bx('granite', 0, 0, w, d, 0, 1); bx('metal', 0, 0, w, d + .1, 1, 1.05); hard(1.1); }
        else if (it.k === 'glass') { for (const [y0, y1] of [[0, .1], [2.35, 2.45]]) bx('metal', 0, 0, w, d, y0, y1); for (let k = 0, m = Math.round(w / 1.25); k <= m; k++) bx('metal', -w / 2 + w * k / m, 0, .06, d, 0, 2.45); const e = s => [x + u[0] * w / 2 * s, z + u[1] * w / 2 * s]; S.quad('clearglass', [e(-1)[0], Y + .1, e(-1)[1]], [e(1)[0], Y + .1, e(1)[1]], [e(1)[0], Y + 2.35, e(1)[1]], [e(-1)[0], Y + 2.35, e(-1)[1]]); solid(rect(x, z, w, .2, ...u), Y, Y + 2.5); }
        else if (it.k === 'column') { bx('white', 0, 0, w, d, 0, 3.3); hard(3.3); }
        else if (it.k === 'longtable') { bx('woodtone', 0, 0, w, d, .74, .8); for (const s of [-1, 1]) for (const t of [-1, 1]) bx('metal', s * (w / 2 - .1), t * (d / 2 - .1), .06, .06, 0, .74); for (const s of [-1.2, 0, 1.2]) for (const t of [-1, 1]) bx('blue', s, t * (d / 2 + .3), .36, .36, .4, .46); hard(.9); }
        else if (it.k === 'store') { bx('darkglass', 0, 0, w, d, .1, 2.1); for (let k = 0; k <= 6; k++) bx('metal', -w / 2 + w * k / 6, 0, .07, d + .06, 0, 2.15); bx('white', 0, 0, w, d + .1, 2.15, 2.75); bx('green', 0, 0, w, d + .12, 2.2, 2.3); bx('red', 0, 0, w, d + .12, 2.34, 2.44); hard(2.8); }
        else if (it.k === 'shelf') { for (const y of [.1, .55, 1, 1.45]) { bx('white', 0, 0, w, d, y, y + .04); ['red', 'yellow', 'blue', 'green', 'pottery', 'bluelt'].forEach((m, k) => bx(m, -w / 2 + w * (k + .5) / 6, 0, w / 6 - .12, d - .16, y + .04, y + .3)); } for (const s of [-1, 1]) bx('metal', s * w / 2, 0, .05, d, 0, 1.55); hard(1.6); }
        else if (it.k === 'bench') { bx('white', 0, 0, w, d, .4, .48); bx('metal', 0, 0, w * .85, .1, 0, .4); hard(.7); }
        else if (it.k === 'frame') { bx('black', 0, 0, w, d, 1, 2.4); bx('neutral', 0, 0, w - .24, d + .04, 1.12, 2.28); }
        else if (it.k === 'plinth') { bx('white', 0, 0, w, d, 0, 1.05); bx('redtile', 0, 0, .3, .3, 1.05, 1.5); hard(1.5); }
        else if (it.k === 'pingpong') { bx('blue', 0, 0, w, d, .72, .77); bx('white', 0, 0, .03, d + .2, .77, .93); for (const s of [-1, 1]) bx('metal', s * .9, 0, .1, d * .8, 0, .72); hard(1); }
        else if (it.k === 'mat') bx('blue', 0, 0, w, d, 0, .06);
        else if (it.k === 'pool') { // 照片 24：池面與地面齊平、兩側貼磁磚的柱子、黃色出發台、池端壁畫；尺寸與柱數為示意
          bx('mosaic', 0, 0, w + .7, d + .7, 0, .1); bx('poolwater', 0, 0, w, d, .1, .13); for (const k of [-.375, -.125, .125, .375]) bx('darktile', 0, k * d, w - 3, .3, .13, .135); for (let k = -1; k <= 1; k++) { bx('redwood', 0, k * d / 4, w, .09, .13, .21); } solid(rect(x, z, w + .4, d + .4, ...u), Y, Y + 1);
          for (let k = 0; k < 4; k++) bx('yellow', w / 2 + .55, (k - 1.5) * d / 4, .5, .6, .1, .62);
          for (let s = -w / 2 + 1.5; s < w / 2; s += 5) for (const t of [-1, 1]) { bx('creamtile', s, t * (d / 2 + 1), .8, .8, 1.3, 3.55); bx('mosaic', s, t * (d / 2 + 1), .84, .84, 0, 1.3); bx('mosaic', s, t * (d / 2 + 1), .3, .86, 1.3, 3.55); solid(rect(x + u[0] * s + v[0] * t * (d / 2 + 1), z + u[1] * s + v[1] * t * (d / 2 + 1), .84, .84, ...u), Y, Y + 3.5); }
          { const o = -w / 2 - 2.1, q = t => [x + u[0] * (o + .02) + v[0] * t, z + u[1] * (o + .02) + v[1] * t]; bx('creamtile', o - .16, 0, .3, 7, 0, 3.5); S.wall('mural', q(-2.4), q(2.4), Y + .75, Y + 3.2, [0, 0, 1, 0, 1, 1, 0, 1]); S.wall('mural', q(2.4), q(-2.4), Y + .75, Y + 3.2, [0, 0, 1, 0, 1, 1, 0, 1]); solid(rect(x + u[0] * (o - .16), z + u[1] * (o - .16), .3, 7, ...u), Y, Y + 3.5); }
        }
      }
    }
    if (l.type === 'corner-stairs') {
      const [a, b] = l.path, w = l.widthM, [p, q] = l.landing;
      for (const [h0, h1] of l.links) {
        flight(a, b, w, h0, h1, 22);
        const lo = [[a[0] - w / 2, a[1]], [a[0] + w / 2 + .9, a[1]], [a[0] + w / 2 + .9, p[1]], [a[0] - w / 2, p[1]]], hi = [[b[0] - w / 2, q[1]], [b[0] + w / 2, q[1]], [b[0] + w / 2, b[1]], [b[0] - w / 2, b[1]]];
        for (const [r, y] of [[lo, h0], [hi, h1]]) { S.prism(orient(r), y - .35, y, 'white', 'granite', 'slabUnder'); surface(r, y); }
        const rail = (x, z, W, d, y) => { S.box('white', x, z, W, d, y - .4, y + .62); S.box('glassrail', x, z, W, Math.min(d, .05) || d, y + .62, y + 1.08); solid(rect(x, z, W, d), y - .4, y + 1.1); };
        rail(a[0] - w / 2, (a[1] + p[1]) / 2, .18, p[1] - a[1], h0); rail(a[0] + .2, p[1], w + .4, .18, h0);
        for (const s of [-1, 1]) rail(b[0] + s * w / 2, (b[1] + q[1]) / 2 + .15, .18, Math.max(.1, b[1] - q[1] - .3), h1);
      }
      if (l.bridge) { const h = l.links.at(-1)[1]; S.prism(orient(l.bridge), h - .35, h, 'white', 'granite', 'slabUnder'); surface(l.bridge, h); const [x, z0, z1] = l.bridgeRail; S.box('white', x, (z0 + z1) / 2, .18, z1 - z0, h - .4, h + .72); S.box('glassrail', x, (z0 + z1) / 2, .05, z1 - z0, h + .72, h + 1.12); solid(rect(x, (z0 + z1) / 2, .18, z1 - z0), h - .4, h + 1.1); } // 頂層：明道樓五樓走廊接到轉角梯的小平台
      S.box('white', b[0] - w / 2 - .35, b[1] + .3, .6, .7, 0, l.links.at(-1)[1] + .6); solid(rect(b[0] - w / 2 - .35, b[1] + .3, .6, .7), 0, 18);
    }
    if (l.type === 'stones') { // 景石：同一顆不規則石頭轉向、縮放成不同樣子，只多一次繪製；不刻字
      const g = new THREE.IcosahedronGeometry(1, 3), P0 = g.getAttribute('position'), v = new THREE.Vector3(); for (let i = 0; i < P0.count; i++) { v.fromBufferAttribute(P0, i); const n = Math.sin(v.x * 2.3 + 1.1) * Math.cos(v.z * 2.7 + .4) * .13 + Math.sin(v.y * 4.1 + v.x * 3.2) * .05 + Math.sin(v.z * 7 + v.y * 5) * .022; v.multiplyScalar(1 + n); v.y = v.y < -.45 ? -.45 : v.y; P0.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals();
      const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: .92 }), l.items.length), o = new THREE.Object3D(), tint = ['#b9b3a6', '#a39a8b', '#c6c0b4', '#9c9690', '#b3a68f']; m.castShadow = m.receiveShadow = true;
      l.items.forEach(([x, z, h, r], i) => { const w = h * (.42 + (i * 37 % 10) / 50), d = h * .36; o.position.set(x, h * .3, z); o.rotation.set(0, r, 0); o.scale.set(w, h * .68, d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new THREE.Color(tint[i % tint.length])); solid(rect(x, z, w * 1.7, d * 1.7, Math.cos(r), -Math.sin(r)), 0, h); }); m.computeBoundingSphere(); scene.add(m);
    }
    if (l.type === 'solar') { const [x0, z0, x1, z1] = l.rect; for (let x = x0; x < x1 - 2; x += 2.3) for (let z = z0; z < z1 - 1; z += 3) { S.quad('solar', [x, l.y, z + 1.7], [x + 2.1, l.y, z + 1.7], [x + 2.1, l.y + .55, z], [x, l.y + .55, z]); S.quad('metal', [x + 2.1, l.y, z + 1.7], [x, l.y, z + 1.7], [x, l.y + .55, z], [x + 2.1, l.y + .55, z]); } }
    if (l.type === 'windturbine') { const [x, z] = l.position, y = l.y; S.cyl('white', x, z, .16, y, y + 5, 12); S.cyl('blue', x, z, .2, y + 2.6, y + 3.2, 12); for (let k = 0; k < 3; k++) { const g = k * 2.094, X = x + 1.1 * Math.cos(g), Z = z + 1.1 * Math.sin(g); S.box('white', X, Z, .07, .32, y + 3.4, y + 6, Math.cos(g), Math.sin(g)); for (const h of [3.9, 5.4]) S.box('white', x + .55 * Math.cos(g), z + .55 * Math.sin(g), 1.1, .06, y + h, y + h + .06, Math.cos(g), Math.sin(g)); } }
    if (l.type === 'foodcourt') foodcourt(l);
  }
  function foodcourt(l) { // 招牌、菜單與櫃台為依官網照片重畫的示意圖，沒有使用照片
    const [a, b] = l.facade, L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; let N = normal(a, b); if (inside((a[0] + b[0]) / 2 + N[0] * 2, (a[1] + b[1]) / 2 + N[1] * 2, byId.lihai.model.parts[0].footprint)) N = [-N[0], -N[1]];
    const at = (s, o) => [a[0] + u[0] * s + N[0] * o, a[1] + u[1] * s + N[1] * o], W = -2.42, yaw = Math.atan2(N[0], N[1]);
    const panel = (s, o, w, y0, y1, draw, px = 128) => { const c = at(s, o), t = tex(cv(Math.max(64, Math.round(w * px)), Math.max(32, Math.round((y1 - y0) * px)), draw)), m = new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0), new THREE.MeshStandardMaterial({ map: t, roughness: .7 })); m.position.set(c[0], (y0 + y1) / 2, c[1]); m.rotation.y = yaw; m.receiveShadow = true; scene.add(m); };
    const fit = (g, t, x, y, w, h, f) => { let z = h; do { g.font = `900 ${z}px "Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif`; z -= 2; } while (g.measureText(t).width > w && z > 8); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = f; g.fillText(t, x, y); };
    const look = { baobao: ['#e8902c', '#efe3cf', '#ffe14a'], rixin: ['#f2d22e', '#5a4a44', '#ffe14a'], fingas: ['#24302c', '#c9b3b0', '#bfe0cf'], zhenzhuan: ['#d09a4c', '#6fa9cf', '#ffe14a'], chubby: ['#f0dc12', '#f0dc12', '#151515'], fukui: ['#ecd9a6', '#a5603a', '#1b1b1b'] };
    for (const q of l.shops) {
      const w = q.toM - q.fromM - .5, s = (q.fromM + q.toM) / 2;
      if (q.id === 'seven') {
        panel(s, W + .06, w, .05, 2.65, (g, X, Y) => { X = g.canvas.width; Y = g.canvas.height; const d = g.createLinearGradient(0, 0, 0, Y); d.addColorStop(0, '#fff3cf'); d.addColorStop(1, '#cdb98f'); g.fillStyle = d; g.fillRect(0, 0, X, Y); for (let k = 0; k < 60; k++) { g.fillStyle = `hsl(${(k * 47) % 360} 55% 55%)`; g.fillRect((k * 71) % X, Y * (.42 + .13 * (k % 4)), 26, 20); } g.strokeStyle = '#8d9296'; g.lineWidth = 7; for (let x = 0; x <= X; x += X / 10) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, Y); g.stroke(); } g.beginPath(); g.moveTo(0, Y * .16); g.lineTo(X, Y * .16); g.stroke(); });
        panel(s, .5, w, 2.75, 3.75, (g, X, Y) => { X = g.canvas.width; Y = g.canvas.height; for (const [c, y, h] of [['#f4f4f0', 0, 1], ['#ee7a2b', .06, .2], ['#157a4a', .36, .3], ['#d3263a', .74, .2]]) { g.fillStyle = c; g.fillRect(0, Y * y, X, Y * h); } g.fillStyle = '#f7f7f4'; g.fillRect(X * .42, 0, X * .16, Y); fit(g, '7-ELEVEN', X / 2, Y / 2, X * .15, Y * .6, '#157a4a'); });
        const c = at(s, .4); S.box('white', c[0], c[1], w, .16, 2.75, 3.75, ...u);
        for (const [t, k] of [['國中部', .2], ['高級部', .8]]) panel(q.fromM + (q.toM - q.fromM) * k, W + .1, 2.2, 2.68, 3.1, g => { g.fillStyle = '#e9ebe8'; g.fillRect(0, 0, 999, 999); fit(g, t, g.canvas.width / 2, g.canvas.height / 2, 230, 44, '#2c6b57'); });
        continue;
      }
      const [wall, base, ink] = look[q.id];
      panel(s, W + .06, w, 1.05, 2.75, g => { const X = g.canvas.width, Y = g.canvas.height; g.fillStyle = '#3d3732'; g.fillRect(0, 0, X, Y); g.fillStyle = wall; g.fillRect(0, 0, X, Y * .4); const n = Math.max(4, Math.round(w * 1.6)); for (let k = 0; k < n; k++) { const x = X * (k + .12) / n; g.fillStyle = q.id === 'fukui' ? '#f08a4a' : '#fbf3b8'; g.fillRect(x, Y * .06, X * .76 / n, Y * .28); g.fillStyle = '#7a4a2a'; for (let j = 0; j < 4; j++) g.fillRect(x + 6, Y * (.1 + j * .06), X * .5 / n, 3); } g.fillStyle = '#c9ccca'; g.fillRect(X * .08, Y * .6, X * .3, Y * .4); g.fillStyle = '#8fb0b8'; g.fillRect(X * .5, Y * .66, X * .4, Y * .34); });
      const c = at(s, W + .55); block(q.id === 'zhenzhuan' ? 'bluelt' : 'neutral', c[0], c[1], w, .8, 0, 1.05, ...u, 'white');
      panel(s, W + .97, w, .05, 1, g => { const X = g.canvas.width, Y = g.canvas.height; g.fillStyle = base; g.fillRect(0, 0, X, Y); if (q.id === 'baobao') { g.strokeStyle = '#d98a2e'; g.lineWidth = 12; for (let k = 0; k < 4; k++) { g.beginPath(); for (let x = 0; x <= X; x += 10) g.lineTo(x, Y * (.1 + k * .3) + Math.sin(x / 70 + k) * 14); g.stroke(); } } if (q.id === 'fukui') { g.strokeStyle = '#5e3018'; g.lineWidth = 5; for (let x = 0; x <= X; x += 90) g.strokeRect(x, 4, 90, Y - 8); } if (q.id === 'chubby') { g.fillStyle = '#5a3a1a'; g.fillRect(0, 0, X, 14); } });
      panel(s, W + .16, Math.min(w, 4), 2.72, 3.25, g => { const X = g.canvas.width, Y = g.canvas.height; g.fillStyle = q.id === 'chubby' ? '#f0dc12' : q.id === 'fukui' ? '#ecd9a6' : q.id === 'fingas' ? '#3c6b5e' : '#1f1a17'; g.fillRect(0, 0, X, Y); fit(g, q.name, X / 2, Y * .54, X * .9, Y * .8, ink); });
    }
    // 半透明採光雨庇：照片中 7-ELEVEN 前方有鋼架與波浪板，補上外側斜拉鋼桿（InstancedMesh 單次繪製）
    const s0 = l.shops[0].fromM, s1 = l.shops.at(-1).toM, rodSpots = [];
    for (let q = s0; q < s1; q += .3) { const y = o => 4.22 - o * .07, h = k => .045 * Math.sin(k * 7), A = at(q, .2), B = at(Math.min(s1, q + .3), .2), C = at(Math.min(s1, q + .3), 3.6), E = at(q, 3.6); S.quad('awning', [A[0], y(.2) + h(q), A[1]], [B[0], y(.2) + h(q + .3), B[1]], [C[0], y(3.6) + h(q + .3), C[1]], [E[0], y(3.6) + h(q), E[1]]); }
    for (let s = s0; s <= s1; s += 4) { const p = at(s, 1.9); S.box('metal', p[0], p[1], .08, 3.5, 3.9, 4, ...u); rodSpots.push(s); }
    if (rodSpots.length) {
      const pOut0 = at(s0, 3.45), pWall0 = at(s0, .1), a0 = new THREE.Vector3(pOut0[0], 3.98, pOut0[1]), b0 = new THREE.Vector3(pWall0[0], 5.12, pWall0[1]);
      const rodLen = a0.distanceTo(b0), dirV = b0.clone().sub(a0).normalize(), quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirV);
      const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(.032, .032, rodLen, 6), M.metal, rodSpots.length), mat4 = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3(1, 1, 1);
      rodSpots.forEach((s, idx) => { const pO = at(s, 3.45), pW = at(s, .1); pos.set((pO[0] + pW[0]) / 2, 4.55, (pO[1] + pW[1]) / 2); mat4.compose(pos, quat, scl); im.setMatrixAt(idx, mat4); });
      im.instanceMatrix.needsUpdate = true; scene.add(im);
    }
    for (const o of [.3, 3.5]) { const p = at((s0 + s1) / 2, o); S.box('metal', p[0], p[1], s1 - s0, .1, 3.86, 4, ...u); }
  }
  // ---------- 第一校門柵門（開啟）與警衛亭 ----------
  for (const [x, w] of [[-7.4, 2.2], [7.6, 2.2]]) { // 紅色鐵門加白色波浪造型板（照片 01）；遊戲裡門是開著的，只做兩側收起的門片
    for (const h of [.1, .85, 1.62]) S.box('red', x, -7.2, w, .07, h, h + .08); for (let k = -1; k <= 1.01; k += .125) S.box('red', x + k * w / 2, -7.2, .04, .04, .05, 1.7);
    const o = x < 0 ? 1 : -1, N = 14, top = t => .75 + .25 * t + 1.35 * t ** 5, low = t => .62 - .5 * Math.sin(Math.PI * Math.min(1, t * 1.05)) * .35 - .35 * t; for (let k = 0; k < N; k++) { const a = k / N, b = (k + 1) / N, X = t => x + o * (t - .5) * w; for (const [z, f] of [[-7.27, 1], [-7.13, -1]]) { const q = [[X(a), low(a), z], [X(b), low(b), z], [X(b), top(b), z], [X(a), top(a), z]]; S.quad('white', ...(f * o < 0 ? q : [q[1], q[0], q[3], q[2]]), [0, 0, 1, 0, 1, 1, 0, 1]); } } solid(rect(x, -7.2, w, .3), 0, 1.7); }

  // ---------- 小型建物 ----------
  for (const s of D.structures) {
    const p = orient(s.footprint), h = s.heightM;
    if (s.kind === 'neutral') { p.forEach((a, i) => { const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / 4)); for (let j = 0; j < k; j++) { const q = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; S.wall('n', q(j / k), q((j + 1) / k), 0, h, [0, 0, Math.min(1, L / k / 4), 0, Math.min(1, L / k / 4), 1, 0, 1]); } }); S.prism(offset(p, .4), h, h + .25, 'neutral', 'rooflight', 'slabUnder'); solid(p, 0, h); }
    if (s.kind === 'guardroom') { // 後門警衛室：大片玻璃看得到值班櫃檯、監視螢幕與鑰匙櫃，沒有課桌椅；外牆白磚與厚簷依照片，內部為示意
      const q0 = p.map(v => [...v]), c = [0, 1].map(k => q0.reduce((a, v) => a + v[k], 0) / q0.length); let bi = 0, bl = 0; q0.forEach((a, i) => { const b = q0[(i + 1) % q0.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > bl) bl = L, bi = i; });
      const a0 = q0[bi], b0 = q0[(bi + 1) % q0.length], u = [(b0[0] - a0[0]) / bl, (b0[1] - a0[1]) / bl], v = [-u[1], u[0]], W2 = bl / 2, D2 = 2.1, bx = (m, s, t, w, d, y0, y1) => S.box(m, c[0] + u[0] * s + v[0] * t, c[1] + u[1] * s + v[1] * t, w, d, y0, y1, ...u), at = (s, t, y) => [c[0] + u[0] * s + v[0] * t, y, c[1] + u[1] * s + v[1] * t];
      S.cap('floor', orient(q0), .06); q0.forEach((a, i) => { const b = q0[(i + 1) % q0.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = Math.max(2, Math.round(L / 1.8));
        S.box('whitebrick', m[0], m[1], L, .2, 0, .95, ...e); S.box('whitebrick', m[0], m[1], L, .2, 2.55, h, ...e); for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n, big = k === 0 || k === n; S.box(big ? 'whitebrick' : 'metal', x, z, big ? .36 : .07, big ? .36 : .1, .95, 2.55, ...e); }
        S.quad('clearglass', [a[0], .95, a[1]], [b[0], .95, b[1]], [b[0], 2.55, b[1]], [a[0], 2.55, a[1]]); });
      S.prism(offset(p, .75), h - .05, h + .55, 'whitebrick', 'rooflight', 'white'); solid(p, 0, h);
      for (const f of [-1, 1]) { bx('woodtone', 0, f * 1.35, W2 * 1.2, .6, .7, .78); for (const s of [-.55, 0, .55]) bx('white', s * W2, f * 1.35, .06, .55, 0, .7); for (const s of [-.35, 0, .35]) { bx('black', s * W2, f * 1.4, .62, .05, .9, 1.28); bx('bluesign', s * W2, f * 1.36, .56, .05, .93, 1.25); bx('metal', s * W2, f * 1.4, .08, .08, .78, .9); } }
      for (const s of [-.35, .35]) { bx('black', s * W2, 0, .5, .5, .44, .52); bx('black', s * W2, 0, .06, .5, .52, 1.05); bx('metal', s * W2, 0, .07, .07, .06, .44); } bx('metal', W2 * .82, 0, .5, 1.3, .06, 1.9); bx('white', -W2 * .82, 0, .4, 1.6, .06, 1.7); bx('ceillight', 0, 0, 1.6, .3, h - .14, h - .08);
      for (const f of [-1, 1]) sign({ text: '警衛室', x: at(0, f * 1, 0)[0] + v[0] * f * (D2 + .9), z: at(0, f * 1, 0)[2] + v[1] * f * (D2 + .9), y: h + .25, nx: v[0] * f, nz: v[1] * f, h: .42, color: '#17406d' }); }
    if (s.kind === 'shed') { // 童軍團部：藍灰色直條鐵皮、單斜深灰屋頂（照片 13、2024 正射影像）；南側門窗為推估
      const hi = h + .9, top = i => i === 0 || i === 3 ? hi : h, q = s.footprint, e = [[-.5, -.4], [.5, -.4], [.5, .9], [-.5, .9]].map(([x, z], i) => [q[i][0] + x, q[i][1] + z]), at = (i, j, t) => [q[i][0] + (q[j][0] - q[i][0]) * t, q[i][1] + (q[j][1] - q[i][1]) * t];
      q.forEach((a, i) => { const k = (i + 1) % 4, b = q[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]); S.quad('siding', [b[0], .35, b[1]], [a[0], .35, a[1]], [a[0], top(i), a[1]], [b[0], top(k), b[1]], [L / 4, 0, 0, 0, 0, (top(i) - .35) / 4, L / 4, (top(k) - .35) / 4]); S.wall('concrete', a, b, 0, .35); });
      const E = (i, d) => [e[i][0], top(i) + d, e[i][1]], rw = [0, 0, 4, 0, 4, 6, 0, 6]; S.quad('slate', E(3, .16), E(2, .16), E(1, .16), E(0, .16), rw); S.quad('slate', E(0, .02), E(1, .02), E(2, .02), E(3, .02), rw); for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; S.quad('gray', E(k, .02), E(i, .02), E(i, .16), E(k, .16)); }
      const u = [(q[2][0] - q[3][0]), (q[2][1] - q[3][1])], L = Math.hypot(...u); u[0] /= L; u[1] /= L; const f = (m, t, w, d, y0, y1) => { const c = at(3, 2, t); S.box(m, c[0], c[1], w, d, y0, y1, ...u); };
      f('metal', .5, 3.3, .16, 0, 2.75); f('cargray', .26 + .24, 3.0, .24, .05, 2.6); f('metal', .5, .05, .28, .05, 2.6); for (const t of [.18, .82]) { f('metal', t, 2.7, .14, 1, 2.45); f('darkglass', t, 2.54, .2, 1.08, 2.37); f('metal', t, .06, .24, 1.08, 2.37); } solid(p, 0, hi); }
    if (s.kind === 'shelter' || s.kind === 'pavilion') { slabs.push(boxed(p, h - .05)); const pv = s.kind === 'pavilion', m = pv ? 'wood' : 'metal'; for (const c of offset(p, -.4)) { S.cyl(m, c[0], c[1], .12, 0, h, 8); solid(rect(c[0], c[1], .3, .3), 0, h); } if (pv) { // 紅瓦四坡頂、木柱、石台與欄邊長凳（屋頂顏色依 2024 正射影像，其餘示意）
        const c = [0, 1].map(k => p.reduce((q, v) => q + v[k], 0) / p.length), e = offset(orient(p), .9), top = h + Math.min(2.2, Math.sqrt(area(orient(p))) * .32);
        S.prism(offset(orient(p), .35), 0, .16, 'granite', 'floor'); surface(offset(orient(p), .35), .16); S.prism(offset(orient(p), -.2), h - .28, h - .02, 'wood', 'wood', 'wood'); S.prism(e, h - .02, h + .1, 'wood', 'wood', 'wood');
        e.forEach((a, i) => { const b = e[(i + 1) % e.length]; S.quad('redtile', [b[0], h + .1, b[1]], [a[0], h + .1, a[1]], [c[0], top, c[1]], [c[0], top, c[1]]); });
        S.cyl('redtile', c[0], c[1], .22, top - .15, top + .45, 8);
        const q = offset(orient(p), -.45); q.forEach((a, i) => { if (i === 0) return; const b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; S.box('wood', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L - .9, .42, .56, .64, ...u); for (const t of [.2, .5, .8]) S.box('granite', a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, .3, .3, .16, .56, ...u); solid(rect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L - .9, .42, ...u), 0, .9); }); }
      else S.prism(offset(p, .3), h, h + .15, 'blue', 'blue', 'metal'); }
    if (s.kind === 'grandstand') { // 中正台：兩側樓梯先上高平台，平台後方才是綠色階梯座位（照片 19 與使用者描述；尺寸推估）
      const [a, b] = s.front, L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; let N = normal(a, b); if (inside((a[0] + b[0]) / 2 + N[0], (a[1] + b[1]) / 2 + N[1], p)) N = [-N[0], -N[1]];
      const c = (o, t = 0) => [(a[0] + b[0]) / 2 - N[0] * o + u[0] * t, (a[1] + b[1]) / 2 - N[1] * o + u[1] * t], bx = (m, o, t, w, d, y0, y1, top) => { const q = c(o, t); S.box(m, q[0], q[1], w, d, y0, y1, ...u, top); }, wk = (o, t, w, d, y) => { const q = c(o, t); surface(rect(q[0], q[1], w, d, ...u), y); }, sd = (o, t, w, d, y0, y1) => { const q = c(o, t); solid(rect(q[0], q[1], w, d, ...u), y0, y1); };
      // 照片：灰色水泥平台底下是器材室，平台外緣是一圈欄杆；左右各一座樓梯貼著平台側邊，從跑道旁往後爬上平台
      const Y = 3, D0 = 6, W = L + 8, Ws = L + 3.6, T = 9, td = .8, tr = .4, X = W / 2, Xs = Ws / 2, rl = (o, t, w, d, y) => { bx('metal', o, t, w, d, y + .5, y + .55); bx('metal', o, t, w, d, y + 1.02, y + 1.09); sd(o, t, Math.max(w, .14), Math.max(d, .14), y - .5, y + 1.1); };
      bx('concrete', D0 / 2 + .75, 0, L - .3, D0 - 1.5, 0, Y - .55); bx('concrete', D0 / 2, 0, L, D0, Y - .55, Y, 'redfloor'); wk(D0 / 2, 0, L, D0, Y); sd(D0 / 2 + .75, 0, L - .3, D0 - 1.5, 0, Y - .4); sd(D0 / 2, 0, L, D0, Y - .5, Y - .3);
      for (const t of [-.4, -.24, -.08, .08, .24, .4]) bx('black', 1.49, t * L, 1.9, .04, .05, 2.2); for (const t of [-.48, -.32, -.16, 0, .16, .32, .48]) bx('concrete', 1.3, t * L, .35, .45, 0, Y - .5);
      rl(.1, 0, L, .06, Y); for (let k = 0; k <= 60; k++) bx('metal', .1, (k / 60 - .5) * (L - .1), .03, .03, Y, Y + 1.09);
      for (const g of [-1, 1]) { const n = 17, a0 = .1, a1 = 4.5, w = 1.6, t0 = g * (L / 2 + w / 2), run = a1 - a0; // 樓梯：起點在跑道旁，往看台方向爬
        for (let k = 0; k < n; k++) { const o = a0 + (k + .5) * run / n, y = Y * (k + 1) / n; bx('concrete', o, t0, w, run / n + .01, Math.max(0, y - .5), y, 'floor'); wk(o, t0, w, run / n + .06, y); }
        bx('concrete', (a1 + D0) / 2, t0, w, D0 - a1, 0, Y, 'redfloor'); wk((a1 + D0) / 2, t0, w, D0 - a1 + .02, Y); // 頂端小平台，往內接上大平台
        { const q = c(a0 + run * .36, t0); solid(rect(q[0], q[1], w - .1, .1, ...u), 0, .9); } // 梯段下方低矮處不能鑽
        for (const e of [-1, 1]) for (let k = 0; k < 8; k++) { const o = a0 + (k + .5) * run / 8, y = Y * (k + .5) / 8, t = t0 + e * (w / 2 - .03); bx('metal', o, t, .05, .05, y, y + 1.02); sd(o, t, .12, run / 8 + .04, Math.max(0, y - .5), y + 1.1); }
        for (const e of [-1, 1]) { const t = t0 + e * (w / 2 - .03), q0 = c(a0, t), q1 = c(a1, t), V = (q, y) => [q[0], y, q[1]]; for (const h of [.55, 1.02]) { const v = [V(q0, h), V(q1, Y + h), V(q1, Y + h + .07), V(q0, h + .07)]; S.quad('metal', ...v); S.quad('metal', v[1], v[0], v[3], v[2]); } }
        rl((a1 + D0) / 2, g * (L / 2 + w - .03), .06, D0 - a1, Y); rl(a1 / 2, g * L / 2, .06, a1, Y); }
      for (let k = 0; k < T; k++) { const y = Y + tr * (k + 1), o = D0 + td * (k + .5); bx('concrete', o, 0, Ws, td, 0, y, 'green'); bx('green', o - td / 2 - .012, 0, Ws - .5, .03, y - tr, y); wk(o, 0, Ws, td + .04, y); }
      const top = Y + tr * T, back = D0 + td * T, dep = 5, rh = s.heightM; bx('concrete', back + dep / 2, 0, W, dep, 0, top, 'floor'); wk(back + dep / 2, 0, W, dep, top);
      for (const g of [-1, 1]) { const V = (o, t, y) => { const q = c(o, t); return [q[0], y, q[1]]; }, y0 = Y + .7, y1 = top + .7; // 看台兩側的斜牆
        for (const t of [g * Xs, g * (Xs + .24)]) { const v = [V(D0, t, 0), V(back, t, 0), V(back, t, y1), V(D0, t, y0)]; S.quad('concrete', ...v); S.quad('concrete', v[1], v[0], v[3], v[2]); } { const v = [V(D0, g * Xs, y0), V(back, g * Xs, y1), V(back, g * (Xs + .24), y1), V(D0, g * (Xs + .24), y0)]; S.quad('white', ...v); S.quad('white', v[3], v[2], v[1], v[0]); } bx('concrete', D0 + .01, g * (Xs + .12), .24, .02, 0, y0);
        for (let k = 0; k < T; k++) { const y = Y + tr * (k + 1), o = D0 + td * (k + .5); sd(o, g * (Xs + .06), .3, td + .05, 0, y + 1.1); }
        sd(back, g * (Xs + X) / 2, X - Xs, .3, 0, top + 1.1); bx('concrete', back + .1, g * (Xs + X) / 2, X - Xs, .2, top, top + 1);
        bx('white', back + dep / 2, g * (X - .12), .24, dep, top, rh); sd(back + dep / 2, g * (X - .12), .3, dep, 0, rh); }
      sd(back + dep - .15, 0, W, .3, 0, rh); bx('white', back + dep - .15, 0, W, .3, top, top + 1); bx('white', back + dep - .15, 0, W, .3, rh - .5, rh); for (let k = 0; k <= 8; k++) bx('white', back + dep - .15, (k / 8 - .5) * (W - .4), .4, .4, top, rh); bx('red', back + dep - .4, 1.9, 3, .05, rh - 2.45, rh - .45); bx('blue', back + dep - .43, 2.65, 1.5, .05, rh - 1.45, rh - .45); for (const t of [-.3, 0, .3]) { const q = c(7.8, t * W); S.cyl('white', q[0], q[1], .28, rh + .55, rh + 1.1, 10); } for (const g of [-1, 1]) { const q = c(.6, g * (L / 2 + 5.8)); S.cyl('metal', q[0], q[1], .07, 0, 11, 8); solid(rect(q[0], q[1], .2, .2), 0, 3); }
      const r0 = 8, r1 = back + dep + .6; { const q = c((r0 + r1) / 2, 0); slabs.push(boxed(rect(q[0], q[1], W + 1.6, r1 - r0, ...u), rh - .4)); } bx('white', (r0 + r1) / 2, 0, W + 1.6, r1 - r0, rh, rh + .5, 'rooflight'); for (const t of [-.36, 0, .36]) bx('white', (r0 + r1) / 2, t * W, .5, r1 - r0, rh - .35, rh);
      }
  }
  // ---------- 跑道外圈護欄（出入口位置推估） ----------
  // 圓鋼管護欄：立柱沿全長等距，底座鎖在石材緣石上，橫桿在立柱間連續；樣式與高度為推估
  const pipe = (m, a, b, y, rr) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], N = LOW ? 5 : 8, at = (q, k) => { const t = k / N * 6.2832; return [q[0] + n[0] * rr * Math.cos(t), y + rr * Math.sin(t), q[1] + n[1] * rr * Math.cos(t)]; }; for (let k = 0; k < N; k++) S.quad(m, at(a, k), at(b, k), at(b, k + 1), at(a, k + 1), [0, 0, L, 0, L, .1, 0, .1]); };
  for (const l of D.trackRail ?? []) { const len = l.slice(1).map((b, i) => Math.hypot(b[0] - l[i][0], b[1] - l[i][1])), total = len.reduce((a, b) => a + b, 0), count = Math.max(1, Math.round(total / 1.8));
    for (let i = 0; i < l.length - 1; i++) { const a = l[i], b = l[i + 1], L = len[i]; if (L < .02) continue; const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
      S.box('granite', x, z, L + .04, .26, 0, .14, ...u); pipe('railpaint', a, b, 1.1, .032); for (const h of [.36, .6, .84]) pipe('railpaint', a, b, h, .018); solid(rect(x, z, L + .1, .2, ...u), 0, 1.2); }
    for (let k = 0; k <= count; k++) { let d = total * k / count, i = 0; while (i < len.length - 1 && d > len[i]) d -= len[i++]; const t = Math.min(1, d / len[i]), a = l[i], b = l[i + 1], x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, end = k === 0 || k === count, u = [(b[0] - a[0]) / len[i], (b[1] - a[1]) / len[i]];
      S.cyl('railpaint', x, z, end ? .045 : .03, .14, end ? 1.17 : 1.1, LOW ? 6 : 10); S.box('metal', x, z, .15, .15, .14, .155, ...u); if (!LOW) S.cyl('railpaint', x, z, end ? .055 : .04, .155, .2, 10); } }
  // ---------- 跑道外側花台與灌木 ----------
  for (const b of D.trackBorder ?? []) { const q = orient(b.footprint); S.prism(q, 0, b.h, b.kind === 'hedge' ? 'hedge' : 'terrace', b.kind === 'hedge' ? 'hedge' : 'terrace'); solid(q, 0, Math.max(1.2, b.h)); }
  // ---------- 圍牆 ----------
  for (const f of D.fences) for (let i = 0; i < f.footprint.length - 1; i++) {
    const a = f.footprint[i], b = f.footprint[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .3) continue; const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], wall = f.kind === 'wall';
    S.box(wall ? 'neutral' : 'granite', c[0], c[1], L, .25, 0, wall ? 2.3 : .55, ...u); if (wall) { S.box('granite', c[0], c[1], L, .33, 0, .45, ...u); S.box('slate', c[0], c[1], L, .4, 2.3, 2.4, ...u); const n = Math.max(1, Math.round(L / 4)); for (let k = 0; k <= n; k++) S.box('granite', a[0] + u[0] * L * k / n, a[1] + u[1] * L * k / n, .42, .42, 0, 2.55, ...u); } solid(rect(c[0], c[1], L + .2, .35, ...u), 0, 2.4);
    if (!wall) { S.quad('rail', [a[0], .55, a[1]], [b[0], .55, b[1]], [b[0], 1.95, b[1]], [a[0], 1.95, a[1]], [0, 0, L / 1.2, 0, L / 1.2, 1, 0, 1]); for (let s = 0; s <= L; s += 4.5) S.box('granite', a[0] + u[0] * s, a[1] + u[1] * s, .45, .45, 0, 2.15, ...u); }
  }
  // ---------- 地標 ----------
  const mesh = (g, m, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, typeof m === 'string' ? M[m] : m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  for (const l of D.landmarks) {
    const [x, z] = l.position ?? [0, 0];
    if (l.type === 'flag-terrace') { const p = orient(l.footprint); [[1.2, .16], [.7, .32], [0, .48]].forEach(([o, h]) => { const q = offset(p, o); S.prism(q, 0, h, 'granite', 'floor'); surface(q, h); }); const w = 6.9, cx = 7.85 * U, zf = 86.95 * U; S.box('black', cx - 5.05, zf - .8, .35, .3, .5, 20); S.box('black', cx + 5.05, zf - .8, .35, .3, .5, 20); S.box('white', cx, zf - 1.4, 11.8, 3.3, 20.6, 21.3); for (const [t, y] of [['校', 14.1], ['歌', 11.5]]) sign({ text: t, x: cx + 3.55, z: zf - .1, y, nx: 0, nz: 1, h: .95, color: '#b3201f' });
      // 歌詞有著作權，不重現：每格用兩個常用字的左半與右半拼成筆畫，只當立體刻字的紋理，取得學校同意後再換
      const pool = '根針梅松柏棋枝桃村杭秋和種稻話語調講請論設計記詩堆城境地場培組織紅綠線級細絲終給經緯結鋼鐵銅鏡錦鈴鋒拍接推持排打招指挑披晴時映晚昨暖', rr = rng(77), H2 = new THREE.PlaneGeometry(5.6, 11.4);
      const carve = cv(560, 1140, q => { q.font = 'bold 50px "LXGW WenKai TC","DFKai-SB","BiauKai","Kaiti TC",KaiTi,"Noto Serif TC",serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; const pick = () => pool[Math.floor(rr() * pool.length)];
        for (let c = 0; c < 4; c++) for (let r = 0; r < 17; r++) { const X = 490 - c * 140, Y = 34 + r * 67, L = pick(), R = pick(); for (const [o, col] of [[3, 'rgba(60,40,40,.35)'], [0, '#a8262a']]) for (const [ch, x0] of [[L, -30], [R, -4]]) { q.save(); q.beginPath(); q.rect(X + x0 + o, Y - 32 + o, x0 < -9 ? 26 : 34, 64); q.clip(); q.fillStyle = col; q.fillText(ch, X + o, Y + o); q.restore(); } }
        q.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 1500; i++) { q.fillStyle = `rgba(0,0,0,${.15 + rr() * .4})`; q.fillRect(rr() * 560, rr() * 1140, 1 + rr() * 2, 1 + rr() * 3); } });
      const g = new THREE.Mesh(H2, new THREE.MeshStandardMaterial({ transparent: true, roughness: .7, map: tex(carve, false) })); g.position.set(cx - .55, 9.5, zf - .1); scene.add(g);
      for (const s of [-1, 1]) { const X = cx + s * 5.62; S.prism([[X - .28, zf - 3], [X + .28, zf - 3], [X + .28, zf + .32], [X - .28, zf + .32]], 0, 21.3, 'aged'); } S.box('aged', cx, zf + .05, 11.8, .5, 20.2, 21.35);
      for (let k = 0; k < 6; k++) { const d = .5 + (5 - k) * .42, w = 11 + (5 - k) * .9; S.box('granite', cx, zf + d / 2 + .3, w, d, .48, .48 + .15 * (k + 1), 1, 0, 'concrete'); surface(rect(cx, zf + d / 2 + .3, w, d), .48 + .15 * (k + 1)); }
      [['#2456a8', -3.2], ['#c8202f', 0], ['#2b4f8f', 3.2]].forEach(([c, dx], i) => { S.cyl('metal', cx + dx, zf - 1.6, .06, 21.3, 26, 6); mesh(new THREE.PlaneGeometry(1.8, 1.2), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide }), cx + dx + .95, 25.2, zf - 1.6).userData.flag = i + 1; }); }
    if (l.type === 'sculpture-white') { // 頂天立地，依照片 08：石座、兩腳間的空洞、朝天長刺與兩側斜刺
      const m = new THREE.MeshStandardMaterial({ color: 0xf1f1ec, roughness: .85, side: THREE.DoubleSide }), g = new Buckets(), G = g.get('x');
      const horn = (P, R0, N = 26, K = 12) => { const c = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(...p))), F = c.computeFrenetFrames(N, false); let k0 = G.p.length / 3; for (let i = 0; i <= N; i++) { const t = i / N, q = c.getPoint(t), f = t * (R0.length - 1), a = Math.min(R0.length - 2, Math.floor(f)), r = R0[a] + (R0[a + 1] - R0[a]) * (f - a); for (let j = 0; j <= K; j++) { const w = j / K * Math.PI * 2, n = F.normals[i].clone().multiplyScalar(Math.cos(w)).addScaledVector(F.binormals[i], Math.sin(w)); G.p.push(q.x + n.x * r, q.y + n.y * r, q.z + n.z * r * .8); G.n.push(n.x, n.y, n.z); G.u.push(0, 0); if (i < N && j < K) { const e = k0 + i * (K + 1) + j; G.i.push(e, e + 1, e + K + 1, e + 1, e + K + 2, e + K + 1); } } } };
      horn([[-.75, -.1, 0], [-.7, .5, 0], [-.6, 1.05, 0]], [.62, .66, .5]); horn([[.75, -.1, 0], [.78, .55, 0], [.62, 1.1, 0]], [.7, .7, .45]);
      horn([[-.72, .7, 0], [-.8, 1.9, 0], [-.45, 2.7, 0], [.05, 3.15, 0]], [.42, .3, .38, .4]); horn([[.7, .7, 0], [.95, 1.7, 0], [.6, 2.5, 0], [.1, 3.1, 0]], [.42, .3, .36, .4]); horn([[-.7, 1.75, 0], [0, 1.95, .05], [.85, 1.75, 0]], [.2, .22, .2]);
      horn([[0, 2.6, 0], [.05, 3.5, 0], [-.2, 4.6, 0], [-.42, 6.6, 0]], [.42, .4, .24, .02]); horn([[.05, 3.1, 0], [.55, 3.7, 0], [.65, 4.3, 0], [.3, 4.9, 0]], [.36, .24, .2, .03]); horn([[.35, 4.75, 0], [.9, 4.1, 0], [1.55, 3.1, .1]], [.05, .17, .02]); horn([[-.1, 3.5, 0], [-.9, 3.05, 0], [-2, 2.45, .1]], [.26, .17, .02]); horn([[.45, 2.8, 0], [1.05, 2.75, 0], [1.6, 3, 0]], [.28, .18, .03]);
      const o = new THREE.Mesh(g.geometry(G), m); o.position.set(x, 0, z); o.rotation.y = 1.2; o.castShadow = o.receiveShadow = true; scene.add(o); solid(rect(x, z, 2.6, 2.6), 0, 3); }
    if (l.type === 'sculpture-color') { S.cyl('white', x, z, 2.4, 0, .35, 28); solid(rect(x, z, 3.6, 3.6), 0, 2); const m = new THREE.MeshStandardMaterial({ roughness: .5, map: tex(cv(128, 128, g => { for (let i = 0; i < 150; i++) { g.fillStyle = `hsl(${R() * 360} 65% 55%)`; g.beginPath(); g.arc(R() * 128, R() * 128, 5 + R() * 12, 0, 7); g.fill(); } })) }), s = new THREE.SphereGeometry(1, 20, 14); mesh(s, m, x, 1.35, z, 1.35, 1, .85); mesh(s, m, x + .95, 2.2, z, .45, .75, .4); mesh(s, m, x + 1.25, 2.75, z, .55, .33, .32); mesh(s, m, x - .1, 2.6, z, .42, .5, .4); mesh(s, m, x - .1, 3.2, z, .28, .28, .28); }
    if (l.type === 'deck-stage') { // 藍天舞台：面向跑道的矮平台，正面兩階，兩側圓弧花台
      const u = l.axis, v = [-u[1], u[0]], W = l.widthM / 2, Dp = l.depthM / 2, H = l.heightM, P = (a, b) => [x + u[0] * a + v[0] * b, z + u[1] * a + v[1] * b], R4 = (a0, a1, b0, b1) => orient([P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)]);
      const deck = orient([P(-W, -Dp + 1.4), P(-W + 1.9, -Dp), P(W - 1.9, -Dp), P(W, -Dp + 1.4), P(W, Dp), P(-W, Dp)]); S.prism(deck, 0, H - .06, 'concrete', null); S.prism(offset(deck, .05), H - .06, H, 'granite', 'stagefloor', 'granite'); surface(deck, H); solid(deck, -1, H - .01);
      for (const [d, h] of [[.4, .3], [.8, .15]]) { const q = R4(-W + .15, W - .15, Dp - .02, Dp + d); S.prism(q, 0, h, 'concrete', 'granite'); surface(q, h); const e = R4(-W + .15, W - .15, Dp + d - .07, Dp + d - .02); S.prism(e, h, h + .004, 'darkstone', 'darkstone'); }
      const back = R4(-W + 1.95, W - 1.95, -Dp - .4, -Dp + .02); S.prism(back, 0, .22, 'concrete', 'granite'); surface(back, .22);
      for (const s of [-1, 1]) { const N = LOW ? 10 : 20, arc = r => orient(Array.from({ length: N + 1 }, (_, i) => { const t = -Math.PI / 2 + Math.PI * i / N; return P(s * (W + .06 + r * .85 * Math.cos(t)), .3 + r * Math.sin(t)); })); const o = arc(1.9); S.prism(o, 0, .55, 'granite', 'granite'); S.prism(arc(1.66), .55, .98, 'hedge', 'hedge'); solid(o, 0, 1.2); } }
    if (l.type === 'plaza-stage') { // 如意舞台：圓弧量體前的圓形小平台，外圍一階
      const ring = r => orient(Array.from({ length: LOW ? 28 : 48 }, (_, i, n = LOW ? 28 : 48) => [x + r * Math.cos(i / n * 6.2832), z + r * Math.sin(i / n * 6.2832)]));
      for (const [P, h] of [[ring(l.radiusM + .36), .2], [ring(l.radiusM), .4]]) { S.prism(P, 0, h - .05, 'concrete', null); S.prism(offset(P, .04), h - .05, h, 'granite', 'stagefloor', 'granite'); surface(P, h); } }
    if (l.type === 'round-stage') { S.cyl('granite', x, z, l.radiusM, 0, .45, 36, 'floor'); surface(Array.from({ length: 24 }, (_, i) => [x + l.radiusM * Math.cos(i / 24 * 6.2832), z + l.radiusM * Math.sin(i / 24 * 6.2832)]), .45); }
    if (l.type === 'letters') {
      // Discover Yourself（優先修正 B，對照圖 09）：粗白襯線立體字、加厚擠出、放大尺寸、字後加低矮深綠籬，確保 20m／40m 與手機都一眼讀得出
      const a = l.headingDeg * Math.PI / 180, N = [Math.sin(a), -Math.cos(a)], U2 = [-N[1], N[0]];
      const H = 2.9, font = '900 132px Georgia,"Times New Roman",serif';
      const meas = document.createElement('canvas').getContext('2d'); meas.font = font;
      const cw = Math.ceil(meas.measureText(l.text).width + 48), ch = 180;
      const W = Math.min(18.5, H * (cw / ch) * .9);
      const makeTex = (fill, stroke) => tex(cv(cw, ch, g => {
        g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = stroke; g.strokeText(l.text, cw / 2, ch / 2 + 4);
        g.fillStyle = fill; g.fillText(l.text, cw / 2, ch / 2 + 4);
      }), false);
      const frontMat = new THREE.MeshStandardMaterial({ map: makeTex('#ffffff', '#f5f7f8'), transparent: true, alphaTest: .14, roughness: .35, side: THREE.DoubleSide });
      const sideMat = new THREE.MeshStandardMaterial({ map: makeTex('#68737a', '#555e64'), transparent: true, alphaTest: .14, roughness: .6, side: THREE.DoubleSide });
      const layers = LOW ? 9 : 14, depth = .52, geo = new THREE.PlaneGeometry(W, H), yaw = Math.atan2(N[0], N[1]);
      for (let k = 0; k < layers; k++) {
        const isCap = k === 0 || k === layers - 1;
        const m = new THREE.Mesh(geo, isCap ? frontMat : sideMat);
        const off = -(k / (layers - 1)) * depth;
        m.position.set(x + N[0] * off, H * .48, z + N[1] * off);
        m.rotation.y = yaw;
        m.castShadow = isCap;
        m.receiveShadow = true;
        scene.add(m);
        if (isCap) signMeshes.push(m);
      }
      // 字後深綠色矮綠籬背景（字前不放任何樹或綠籬），讓白字在白色弘道大樓前清楚跳出
      const hx = x - N[0] * 1.15, hz = z - N[1] * 1.15;
      S.box('hedge', hx, hz, .85, W + 2.4, 0, 1.08, ...N);
      solid(rect(x - N[0] * (depth / 2), z - N[1] * (depth / 2), depth + .14, W, ...N), 0, H);
      solid(rect(hx, hz, .85, W + 2.4, ...N), 0, 1.08);
    }
    if (l.type === 'pylon') {
      const a = l.headingDeg * Math.PI / 180, N = [Math.sin(a), -Math.cos(a)];
      // 明謹大樓立牌（對照圖 06）：加寬為淺灰石板牆並加石材分割線，保持紅字立牌正面不被遮住
      if (l.id === 'jin-pylon') {
        solid(rect(x, z, .8, 3.6, ...N), 0, 8.9);
        S.box('mjstone', x, z, .78, 3.6, 0, 8.9, ...N);
        S.box('roofdark', x, z, .9, 3.74, 8.9, 9.14, ...N);
      } else {
        block('concrete', x, z, .8, 1.7, 0, 8.6, ...N);
      }
      sign({ text: l.text, x: x + N[0] * .45, z: z + N[1] * .45, y: 5.6, nx: N[0], nz: N[1], h: .95, color: '#b3201f', vertical: true });
    }
    if (l.type === 'trail-wall') { const c = new THREE.CatmullRomCurve3(l.path.map(p => new THREE.Vector3(p[0], 0, p[1]))).getPoints(24).map(v => [v.x, v.z]); S.strip('granite', c, .4, 0, .85); for (let i = 0; i < 24; i++) solid(orient([c[i], c[i + 1], [c[i + 1][0] + .3, c[i + 1][1] + .1], [c[i][0] + .3, c[i][1] + .1]]), 0, .85); }
    if (l.type === 'gate') { const [a, b] = l.path; for (const p of [a, b]) { block('gatestone', p[0], p[1], 1.05, 1.05, 0, 2.6, .77, .64); S.box('gatestone', p[0], p[1], 1.3, 1.3, 2.6, 2.78, .77, .64); } /* 暗紅色石柱加壓頂（二校門照片），高度為推估 */ const u = [.768, .64]; S.box('metal', b[0] - u[0] * 3, b[1] - u[1] * 3, 5, .15, .1, 1.5, ...u); solid(rect(b[0] - u[0] * 3, b[1] - u[1] * 3, 5, .3, ...u), 0, 1.5); }
    if (l.type === 'footbridge') { // 轉角用斜接，橋面和護欄沿同一條外緣；橋面緩緩接到明衡大樓二樓，旁邊的樓梯下到一樓
      const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], V = (p, h) => [p[0], h, p[1]], two = (m, a, b, c, d) => { S.quad(m, a, b, c, d); S.quad(m, d, c, b, a); };
      // 連續的矮牆跟著橋面與樓梯的斜度走，上面是欄杆；兩端用同一條斜接線，轉角不留縫
      const guard = (a, b, c, d, h0, h1) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        const lo = h => Math.max(0, h - .45), hi = h => h + .42; two('white', V(a, lo(h0)), V(b, lo(h1)), V(b, hi(h1)), V(a, hi(h0))); two('white', V(c, lo(h0)), V(d, lo(h1)), V(d, hi(h1)), V(c, hi(h0))); two('white', V(a, hi(h0)), V(b, hi(h1)), V(d, hi(h1)), V(c, hi(h0)));
        for (const [p, q, h] of [[a, c, h0], [b, d, h1]]) two('white', V(p, lo(h)), V(q, lo(h)), V(q, hi(h)), V(p, hi(h)));
        const g = mix(a, c, .5), f = mix(b, d, .5), M2 = p => [p[0] - u[1] * .03, p[1] + u[0] * .03], M3 = p => [p[0] + u[1] * .03, p[1] - u[0] * .03]; for (const y of [.72, .94, 1.16]) { two('bluelt', V(g, h0 + y), V(f, h1 + y), V(f, h1 + y + .06), V(g, h0 + y + .06)); two('bluelt', V(M2(g), h0 + y + .06), V(M2(f), h1 + y + .06), V(M3(f), h1 + y + .06), V(M3(g), h0 + y + .06)); }
        for (let k = 0, m = Math.ceil(L / 1.4); k <= m; k++) { const p = mix(g, f, k / m), h = h0 + (h1 - h0) * k / m; S.box('bluelt', p[0], p[1], .06, .06, h + .4, h + 1.18, ...u); }
        for (let k = 0, m = Math.ceil(L / .6); k < m; k++) { const p = mix(g, f, (k + .5) / m), h = h0 + (h1 - h0) * (k + .5) / m; solid(rect(p[0], p[1], L / m + .08, .16, ...u), Math.max(0, h - .6), h + 1.3); } };
      const run = (P, hs, width, gap) => { const hw = width / 2, n = P.length, dir = i => { const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
        const edge = s => P.map((p, i) => { const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 2, i)), m = [-(a[1] + b[1]), a[0] + b[0]], q = Math.hypot(...m), c = (-a[1] * m[0] + a[0] * m[1]) / q; return [p[0] + m[0] / q * hw * s / c, p[1] + m[1] / q * hw * s / c]; }), A = edge(1), B = edge(-1);
        for (let i = 0; i < n - 1; i++) { const h0 = hs[i], h1 = hs[i + 1], a = A[i], b = A[i + 1], c = B[i], d = B[i + 1], u = dir(i), len = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
          if (h0 && h1) { S.quad('concrete', V(a, h0), V(b, h1), V(d, h1), V(c, h0)); S.quad('concrete', V(c, h0), V(d, h1), V(b, h1), V(a, h0)); two('white', V(a, h0 - .35), V(b, h1 - .35), V(d, h1 - .35), V(c, h0 - .35)); surface([a, b, d, c], h0 === h1 ? h0 : (x, z) => h0 + (h1 - h0) * Math.max(0, Math.min(1, ((x - P[i][0]) * u[0] + (z - P[i][1]) * u[1]) / len))); }
          else { const H = Math.abs(h1 - h0), N = Math.round(H / .17);
            for (let k = 0; k < N; k++) { const q = [mix(a, b, k / N), mix(a, b, (k + 1) / N), mix(c, d, (k + 1) / N), mix(c, d, k / N)], h = h0 + (h1 - h0) * (h1 > h0 ? k + 1 : k) / N; S.prism(q, Math.max(0, h - .22), h, 'concrete', 'floor', 'concrete'); surface(q, h); if (h < 2.1 && h > .5) solid(q, 0, h - .3); // 梯段下方低矮處不能鑽進去
              const t = k / N, t1 = (k + 1) / N, y = Math.max(.01, h0 + (h1 - h0) * t - .40), y1 = Math.max(.01, h0 + (h1 - h0) * t1 - .40), sa = mix(a, c, .02), sb = mix(b, d, .02), sc = mix(c, a, .02), sd = mix(d, b, .02); two('white', V(mix(sa, sb, t), y), V(mix(sa, sb, t1), y1), V(mix(sc, sd, t1), y1), V(mix(sc, sd, t), y)); } } // 梯底內縮避開護牆底線，消除鋸齒共面
          for (const [E, F] of [[A, B], [B, A]]) {
            // 外側護牆外推 2.5cm、內緣維持 14cm 避開踏階與斜底板共面，徹底消除天橋樓梯 Z-fighting
            const shift = (p, q, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) / l * d, p[1] + (q[1] - p[1]) / l * d]; };
            const O0 = shift(E[i], F[i], -.025), O1 = shift(E[i + 1], F[i + 1], -.025);
            const I0 = shift(E[i], F[i], .14), I1 = shift(E[i + 1], F[i + 1], .14), hh = t => h0 + (h1 - h0) * t;
            for (const [t0, t1] of gap && E === B && i === n - 2 ? [[0, gap[0]], [gap[1], 1]] : [[0, 1]]) guard(mix(O0, O1, t0), mix(O0, O1, t1), mix(I0, I1, t0), mix(I0, I1, t1), hh(t0), hh(t1));
          } } };
      run(l.path, l.heightsM, l.widthM, l.stair.gap); run(l.stair.path, l.stair.heightsM, l.stair.widthM);
      const P = l.path, H = l.heightsM, e = P.length - 1, c = mix(P[e - 1], P[e], .78); block('gray', P[1][0], P[1][1], .8, .8, 0, H[1] - .36); block('gray', c[0], c[1], .8, .8, 0, H[e - 1] + (H[e] - H[e - 1]) * .78 - .36); }
  }
  block('granite', 19.3, 41, 3, 3.4, 0, .5, 1, 0, 'hedge'); solid(rect(19.3, 41, 3, 3.4), 0, 1.2); // 大樓梯下方死角改成花台
  { // 紀念校車（照片 17），停在明倫堂前，位置為示意
    const x = 60, z = 101, u = [.99, .13]; S.box('bus', x, z, 9.6, 2.45, .55, 1.75, ...u); S.box('black', x, z, 9.4, 2.4, 1.75, 2.5, ...u); S.box('bustop', x, z, 9.6, 2.45, 2.5, 2.95, ...u); S.box('red', x, z, 9.7, 2.5, .4, .62, ...u); for (let k = -4; k <= 4; k += 1.33) S.box('bus', x + u[0] * k, z + u[1] * k, .12, 2.47, 1.75, 2.5, ...u); solid(rect(x, z, 9.7, 2.5, ...u), 0, 3); for (const s of [-3, 3]) for (const t of [-1.1, 1.1]) { const o = mesh(new THREE.CylinderGeometry(.48, .48, .3, 18), 'black', x + u[0] * s - u[1] * t, .48, z + u[1] * s + u[0] * t); o.rotation.set(Math.PI / 2, 0, -.13, 'YXZ'); } }

  // ---------- 路燈 ----------
  const lamps = [[-14, 20], [-19, 45], [-14, 62], [40, 60], [80, 63], [-60, 100], [-20, 98], [48, 100], [-85, 130], [-70, 160], [-88, 180], [-50, 128], [0, 134], [40, 141], [85, 158], [98, 190], [96, 215], [-30, 250], [30, 262], [-17, -15], [17, -20]].map(p => [p[0] * U, p[1] * U]).filter(p => !colliders.some(c => inside(p[0], p[1], c.poly)));
  for (const [x, z] of lamps) { S.cyl('white', x, z, .08, 0, 4.6, 8); S.box('white', x + .3, z, .7, .07, 4.45, 4.55); S.cyl('white', x + .75, z, .5, 4.66, 4.78, 18); S.cyl('white', x + .75, z, .3, 4.78, 4.9, 14); S.cyl('lamp', x + .75, z, .3, 4.56, 4.66, 14); solid(rect(x, z, .3, .3), 0, 4); }

  // ---------- 走廊端頭與接縫：外側沒有樓板、也沒有牆或欄杆的地方補一段矮牆，避免走偏掉下去 ----------
  for (const bd of D.buildings) for (const pt of bd.model.parts) {
    if (!pt.walk && !pt.deck) continue;
    const p = orient(pt.footprint);
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .3) continue;
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], N = normal(a, b), n = Math.ceil(L / .3);
      const W2 = walk.filter(w => w.x1 > Math.min(a[0], b[0]) - 1 && w.x0 < Math.max(a[0], b[0]) + 1 && w.z1 > Math.min(a[1], b[1]) - 1 && w.z0 < Math.max(a[1], b[1]) + 1), C2 = colliders.filter(w => w.x1 > Math.min(a[0], b[0]) - 1 && w.x0 < Math.max(a[0], b[0]) + 1 && w.z1 > Math.min(a[1], b[1]) - 1 && w.z0 < Math.max(a[1], b[1]) + 1);
      for (let l = pt.baseLevel + Math.max(1, pt.voidLevels); l < pt.baseLevel + pt.floors; l++) {
        const y = l * pt.floorHeightM; let from = -1;
        for (let k = 0; k <= n; k++) {
          const t = (k + .5) / n * L, P = o => [a[0] + u[0] * t + N[0] * o, a[1] + u[1] * t + N[1] * o];
          const out = P(.3), open = k < n && !W2.some(w => { const h = w.y(...out); return Math.abs(h - y) < .7 && inside(...out, w.poly); }) && !C2.some(c => c.y0 < y + 1 && c.y1 > y + .6 && [-.15, 0, .15].some(o => inside(...P(o), c.poly)));
          if (open && from < 0) from = k;
          if (!open && from >= 0) { const m = (from + k) / 2 / n * L, w = (k - from) / n * L + .1, x = a[0] + u[0] * m - N[0] * .1, z = a[1] + u[1] * m - N[1] * .1; S.box(bd.id === 'mingheng' ? 'concrete' : 'white', x, z, w, .2, y - .05, y + 1.1, ...u); solid(rect(x, z, w, .3, ...u), y - .4, y + 1.1); from = -1; }
        }
      }
    }
  }
  S.addTo(scene, M);
  { // 樓梯間標示合成一個網格，只多一次繪製
    const texts = [...new Set(stairSigns.map(q => q[4]))], cw = 256, ch = 100, cols = 4, rows = Math.ceil(texts.length / cols), cn = document.createElement('canvas'), g = (cn.width = cw * cols, cn.height = ch * rows, cn.getContext('2d')); g.textAlign = 'center'; g.textBaseline = 'middle';
    texts.forEach((t, i) => { const X = i % cols * cw, Y = Math.floor(i / cols) * ch; g.fillStyle = '#17406d'; g.fillRect(X, Y, cw, ch); g.fillStyle = '#ffffff'; g.font = `700 ${t.length < 4 ? 78 : 44}px "Noto Sans TC", "PingFang TC", sans-serif`; g.fillText(t, X + cw / 2, Y + ch / 2 + 3); });
    const ps = [], us = [], ix = []; for (const [a, b, y, H, t] of stairSigns) { const i = texts.indexOf(t), u0 = i % cols / cols, u1 = u0 + 1 / cols, v1 = 1 - Math.floor(i / cols) / rows, v0 = v1 - 1 / rows, k = ps.length / 3; ps.push(a[0], y, a[1], b[0], y, b[1], b[0], y + H, b[1], a[0], y + H, a[1]); us.push(u0, v0, u1, v0, u1, v1, u0, v1); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(us, 2)); G.setIndex(ix); G.computeVertexNormals(); const m = new THREE.CanvasTexture(cn); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 4; scene.add(new THREE.Mesh(G, new THREE.MeshBasicMaterial({ map: m, color: 0xdddddd }))); }
  // ---------- 樹 ----------
  const leafT = tex(cv(128, 128, g => { for (let i = 0; i < 90; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 50; g.save(); g.translate(64 + r * Math.cos(a), 64 + r * Math.sin(a)); g.rotate(R() * 6.3); g.fillStyle = `hsl(${88 + R() * 26} ${40 + R() * 20}% ${30 + R() * 26}%)`; g.beginPath(); g.ellipse(0, 0, 10, 4.4, 0, 0, 7); g.fill(); g.restore(); } }), false);
  const frondT = tex(cv(256, 64, g => { g.strokeStyle = '#6c8a3c'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 32); g.lineTo(250, 32); g.stroke(); for (let x = 8; x < 250; x += 5) { const l = 28 * Math.sin(Math.PI * Math.min(1, x / 256 * .9 + .12)); g.strokeStyle = `hsl(${92 + R() * 14} 42% ${26 + R() * 15}%)`; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 13, 32 - l); g.moveTo(x, 32); g.lineTo(x + 13, 32 + l); g.stroke(); } }), false);
  const leafM = (map, c = 0xffffff) => new THREE.MeshStandardMaterial({ map, color: c, alphaTest: .45, side: THREE.DoubleSide, roughness: .9 }), bark = new THREE.MeshStandardMaterial({ color: 0x6b5a49, roughness: 1 }), palmBark = new THREE.MeshStandardMaterial({ color: 0xa8a196, roughness: 1 });
  function crown(n, sx, sy, cy, size) { const b = new Buckets(), g = b.get('x'); for (let i = 0; i < n; i++) { const u = R() * 2 - 1, a = R() * 6.283, r = .55 + .45 * Math.cbrt(R()), s = Math.sqrt(1 - u * u), c = new THREE.Vector3(s * Math.cos(a) * sx * r, cy + u * sy * r, s * Math.sin(a) * sx * r), e = new THREE.Euler(R() * 3, R() * 6, R() * 3), X = new THREE.Vector3(size * (.7 + R() * .6), 0, 0).applyEuler(e), Y = new THREE.Vector3(0, size * (.7 + R() * .6), 0).applyEuler(e), k = g.p.length / 3; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = c.clone().addScaledVector(X, p).addScaledVector(Y, q); g.p.push(v.x, v.y, v.z); const N = v.clone().sub(new THREE.Vector3(0, cy - sy * .5, 0)).normalize(); g.n.push(N.x, N.y, N.z); g.u.push((p + 1) / 2, (q + 1) / 2); } g.i.push(k, k + 1, k + 2, k, k + 2, k + 3); } return b.geometry(g); }
  // 多團樹冠：每團各自成球，葉片法線朝團心外側，受光才有層次
  function clumps(L, n, size) { const b = new Buckets(), g = b.get('x'); for (const [cx, cy, cz, rr] of L) for (let i = 0; i < n * (rr / .2) ** 2; i++) { const u = R() * 1.75 - .75, a = R() * 6.283, r = rr * (.62 + .42 * Math.cbrt(R())), q = Math.sqrt(1 - Math.min(1, u * u)), N0 = new THREE.Vector3(q * Math.cos(a), u, q * Math.sin(a)), c = new THREE.Vector3(cx, cy, cz).addScaledVector(N0, r); c.y = cy + (c.y - cy) * .74; const e = new THREE.Euler(R() * 3, R() * 6, R() * 3), X = new THREE.Vector3(size * (.7 + R() * .6), 0, 0).applyEuler(e), Y = new THREE.Vector3(0, size * (.7 + R() * .6), 0).applyEuler(e), k = g.p.length / 3; for (const [p, o] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = c.clone().addScaledVector(X, p).addScaledVector(Y, o); g.p.push(v.x, v.y, v.z); const N = N0.clone().multiplyScalar(.75).add(new THREE.Vector3(cx, cy - .5, cz).multiplyScalar(.6)).normalize(); g.n.push(N.x, N.y, N.z); g.u.push((p + 1) / 2, (o + 1) / 2); } g.i.push(k, k + 1, k + 2, k, k + 2, k + 3); } return b.geometry(g); }
  function limbs(L, y0, r0) { const b = new Buckets(), g = b.get('x'), tube = (A, B, ra, rb) => { const d = B.clone().sub(A).normalize(), s = new THREE.Vector3(1, 0, .01).cross(d).normalize(), t = d.clone().cross(s), k = g.p.length / 3; for (const [P, q] of [[A, ra], [B, rb]]) for (let i = 0; i <= 6; i++) { const a = i / 6 * 6.2832, N = s.clone().multiplyScalar(Math.cos(a)).addScaledVector(t, Math.sin(a)), v = P.clone().addScaledVector(N, q); g.p.push(v.x, v.y, v.z); g.n.push(N.x, N.y, N.z); g.u.push(i / 6, 0); } for (let i = 0; i < 6; i++) g.i.push(k + i, k + i + 1, k + i + 7, k + i + 1, k + i + 8, k + i + 7); }; const f = new THREE.Vector3(.01, y0, -.008); tube(new THREE.Vector3(0, -.02, 0), f, r0 * 1.35, r0); for (const [x, y, z] of L.slice(0, 5)) { const m = new THREE.Vector3(x * .5, y0 + (y - y0) * .62, z * .5); tube(f, m, r0 * .62, r0 * .4); tube(m, new THREE.Vector3(x, y, z), r0 * .4, r0 * .16); } return b.geometry(g); }
  const C1 = [[.24, .55, .06, .2], [-.21, .58, .16, .21], [.02, .56, -.27, .19], [-.18, .52, -.18, .17], [.14, .57, .25, .18], [0, .76, 0, .23], [.17, .73, -.13, .16], [-.12, .75, .12, .17]], C2 = [[.3, .47, -.05, .2], [-.28, .49, .1, .22], [.05, .46, .29, .2], [-.08, .5, -.3, .2], [.24, .55, .22, .17], [.03, .68, .02, .26], [-.22, .62, -.14, .19], [.2, .64, -.17, .19]];
  function fronds() { const b = new Buckets(), g = b.get('x'); for (let i = 0; i < 15; i++) { const a = i / 15 * 6.283 + R() * .3, el = .75 - (i % 3) * .5; let r = 0, y = 1; const w = .055; let pr; for (let s = 0; s <= 5; s++) { const an = el - s * .32, L = s ? .062 : 0; r += Math.cos(an) * L; y += Math.sin(an) * L; const q = [Math.cos(a) * r, y, Math.sin(a) * r], o = [-Math.sin(a) * w, 0, Math.cos(a) * w]; if (pr) { const k = g.p.length / 3; for (const [p, z, u, v] of [[pr, -1, (s - 1) / 5, 0], [q, -1, s / 5, 0], [q, 1, s / 5, 1], [pr, 1, (s - 1) / 5, 1]]) { g.p.push(p[0] + o[0] * z, p[1], p[2] + o[2] * z); g.n.push(0, 1, 0); g.u.push(u, v); } g.i.push(k, k + 1, k + 2, k, k + 2, k + 3); } pr = q; } } return b.geometry(g); }
  const kinds = { broad: [limbs(C1, .34, .015), bark, clumps(C1, 19, .072), leafM(leafT, 0xd9e6c6)], banyan: [limbs(C2, .24, .022), bark, clumps(C2, 22, .073), leafM(leafT, 0xb4c8a0)], slim: [new THREE.CylinderGeometry(.008, .02, .95, 6).translate(0, .47, 0), bark, crown(150, .14, .4, .6, .042), leafM(leafT, 0xdfe8a0)], palm: [new THREE.CylinderGeometry(.018, .028, 1, 9).translate(0, .5, 0), palmBark, fronds(), leafM(frondT)], red: [new THREE.CylinderGeometry(.012, .022, .55, 7).translate(0, .25, 0), bark, crown(170, .3, .28, .66, .062), leafM(leafT, 0xffc890)], pink: [new THREE.CylinderGeometry(.012, .022, .55, 7).translate(0, .25, 0), bark, crown(170, .32, .26, .66, .062), leafM(leafT, 0xffb7d8)], shrub: [new THREE.CylinderGeometry(.03, .05, .3, 5).translate(0, .15, 0), bark, crown(80, .55, .42, .45, .13), leafM(leafT, 0xd3e2b8)] };
  for (const [k, [tg, tm, lg, lm]] of Object.entries(kinds)) { const cells = new Map(); for (const t of D.trees.items.concat(roofTrees)) if ((t[2] === 'broad' && t[3] >= 6.8 && !t[4] ? 'banyan' : t[2]) === k) { const c = Math.floor(t[0] / 90) + ',' + Math.floor(t[1] / 90); cells.has(c) ? cells.get(c).push(t) : cells.set(c, [t]); } for (const L of cells.values()) { const A = new THREE.InstancedMesh(tg, tm, L.length), B = new THREE.InstancedMesh(lg, lm, L.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(); L.forEach(([x, z, , h, y0 = 0], i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28); const w = h * (.9 + R() * .25); m.compose(new THREE.Vector3(x, y0, z), q, new THREE.Vector3(w, h, w)); A.setMatrixAt(i, m); B.setMatrixAt(i, m); const v = .85 + R() * .3; B.setColorAt(i, c.setRGB(v, v, v * .95)); solid(rect(x, z, .5, .5), y0, y0 + 3); }); for (const o of [A, B]) { o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); scene.add(o); } } }
  // ---------- 周邊街屋（示意） ----------
  { const T = tex(cv(512, 512, g => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512); for (let y = 0; y < 4; y++) { const Y = y * 128; g.fillStyle = '#d9d7d2'; g.fillRect(0, Y + 112, 512, 12); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, Y + 124, 512, 4); for (let x = 0; x < 3; x++) { const X = x * 170 + 26, w = 100 + R() * 26; g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(X - 3, Y + 27, w + 6, 60); g.fillStyle = '#eceae6'; g.fillRect(X, Y + 30, w, 56); g.fillStyle = `hsl(205 14% ${22 + R() * 22}%)`; g.fillRect(X + 4, Y + 34, w / 2 - 6, 48); g.fillStyle = `hsl(205 14% ${26 + R() * 24}%)`; g.fillRect(X + w / 2 + 2, Y + 34, w / 2 - 6, 48); if (R() < .4) { g.fillStyle = 'rgba(235,228,210,.75)'; g.fillRect(X + 4, Y + 34, w * .3, 48); } if (R() < .5) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(X + w - 30, Y + 90, 36, 24); g.fillStyle = '#dfe1e0'; g.fillRect(X + w - 32, Y + 88, 34, 22); g.fillStyle = '#8b9192'; g.beginPath(); g.arc(X + w - 20, Y + 99, 8, 0, 7); g.fill(); } } } })), P = [0xd9d2c5, 0xcfcac0, 0xe2ddd4, 0xc8b8a4, 0xd8c9b4, 0xbfc3c2], L = D.surroundings.items;
    const near = L.filter(b => Math.hypot(b[0] + 20, b[1] - 130) < 430), far = L.filter(b => !near.includes(b)), geos = {}; const mk = (list, cast) => { for (const fl of [2, 3, 4, 5, 10]) { const Z = list.filter(b => { const f = Math.round(b[4] / 3.2); return fl === 10 ? f > 6 : fl === 2 ? f <= 2 : fl === Math.min(5, f) && f <= 6; }); if (!Z.length) continue; const g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const top = i >= 8 && i < 16; uv.setXY(i, top ? .01 : uv.getX(i), top ? .01 : uv.getY(i) * fl / 4); } const o = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: T, roughness: .95 }), Z.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(); Z.forEach((b, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b[5]); m.compose(new THREE.Vector3(b[0], 0, b[1]), q, new THREE.Vector3(b[2], b[4], b[3])); o.setMatrixAt(i, m); o.setColorAt(i, c.setHex(P[b[6]])); }); o.receiveShadow = cast; o.castShadow = cast; if (cast) o.frustumCulled = false; else o.computeBoundingSphere(); scene.add(o); } }; mk(near, true); for (let k = 0; k < 8; k++) mk(far.filter(b => Math.floor((Math.atan2(b[1] - 130, b[0] + 20) / Math.PI + 1) * 3.9999) === k), false);
    { // 鐵皮屋頂顏色（照片 32 的街區是藍、綠、紅、灰鐵皮交錯），逐棟顏色為示意
      const Q = L.filter(b => b[4] < 19), T2 = [0x5b86a8, 0x6f9c8a, 0x9a5b4c, 0xb9bcba, 0xa9a59c, 0x7fa3b5, 0xc9c4b8], o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: .8 }), Q.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
      Q.forEach((b, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b[5]); m.compose(new THREE.Vector3(b[0], b[4] + .12, b[1]), q, new THREE.Vector3(b[2] * .97, 1, b[3] * .97)); o.setMatrixAt(i, m); o.setColorAt(i, c.setHex(T2[Math.floor(Math.abs(Math.sin(b[0] * 12.9 + b[1] * 78.2)) * 9973) % 7])); }); o.frustumCulled = false; o.receiveShadow = true; scene.add(o); }
    { const nr = near.filter(b => Math.hypot(b[0] + 20, b[1] - 110) < 270), tk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.75, .75, 1.7, 8).translate(0, 1.55, 0), new THREE.MeshStandardMaterial({ color: 0xc3c9cc, roughness: .35, metalness: .6 }), nr.length), hd = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 2.6, 3).translate(0, 1.3, 0), new THREE.MeshStandardMaterial({ color: 0xcfc8bc, roughness: .95 }), nr.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(0, 0, 0); nr.forEach((b, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b[5]); const put = (o, dx, dz) => { const C = Math.cos(b[5]), Z = Math.sin(b[5]); m.compose(new THREE.Vector3(b[0] + dx * C + dz * Z, b[4], b[1] - dx * Z + dz * C), q, b[2] > 6 && b[3] > 6 ? one : none); o.setMatrixAt(i, m); }; put(hd, b[2] * .22, b[3] * .18); put(tk, -b[2] * .2, b[3] * .15); }); for (const o of [tk, hd]) { o.frustumCulled = false; scene.add(o); } }
    for (const b of near) solid(rect(b[0], b[1], b[2], b[3], Math.cos(b[5]), -Math.sin(b[5])), 0, b[4]); }

  // ---------- 室內分區載入（第 21 批：明倫堂）----------
  const interiors = initInteriors({ scene, M, solid, surface, basements, boxed });

  // ---------- 碰撞查詢 ----------
  const CELL = 8, hash = new Map(), key = (i, j) => i * 10007 + j, addHash = (c, tag) => { for (let i = Math.floor((c.x0 - .6) / CELL); i <= Math.floor((c.x1 + .6) / CELL); i++) for (let j = Math.floor((c.z0 - .6) / CELL); j <= Math.floor((c.z1 + .6) / CELL); j++) { const k = key(i, j); let h = hash.get(k); if (!h) hash.set(k, h = [[], [], []]); h[tag].push(c); } };
  for (const [list, tag] of [[colliders, 0], [walk, 1], [slabs, 2]]) for (const c of list) addHash(c, tag);
  const addCollider = c => { colliders.push(c); addHash(c, 0); };
  const at = (x, z, t) => hash.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))?.[t] ?? [], STEP = .55, RAD = .38, HEAD = 1.7;
  const ground = (x, z, feet) => { let y = 0; for (const b of basements) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && (feet < -STEP ? inside(x, z, b.poly) : inside(x, z, b.hole))) y = b.floor; for (const w of at(x, z, 1)) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) { const h = w.y(x, z); if (h > y && h <= feet + STEP && inside(x, z, w.poly)) y = h; } return y; };
  const active = (c, feet) => c.y0 < feet + HEAD && c.y1 > feet + STEP;
  function collide(p, feet) { let hit = false; for (let it = 0; it < 4; it++) { let moved = false; for (const c of at(p.x, p.z, 0)) { if (!active(c, feet) || p.x < c.x0 - RAD || p.x > c.x1 + RAD || p.z < c.z0 - RAD || p.z > c.z1 + RAD) continue; if (c.y1 === .8 && inside(p.x, p.z, walk.water)) continue; const inn = inside(p.x, p.z, c.poly); let bd = 1e9, b = null; for (let i = 0; i < c.poly.length; i++) { const q = nearest(p.x, p.z, c.poly[i], c.poly[(i + 1) % c.poly.length]), d = Math.hypot(p.x - q[0], p.z - q[1]); if (d < bd) bd = d, b = q; } if (!inn && bd >= RAD - 1e-4) continue; const L = bd || 1e-4, s = inn ? -(bd + RAD) / L : (RAD - bd) / L; p.x += (p.x - b[0]) * s; p.z += (p.z - b[1]) * s; moved = hit = true; } if (!moved) break; } return hit; }
  const blocked = (x, z, feet) => { const p = { x, z }; collide(p, feet); return Math.hypot(p.x - x, p.z - z) > .02; };
  // 鏡頭用：從高度 y0 移到 y1 途中有沒有穿過樓板（樓板厚約 0.3 m）
  const crossesFloor = (x, z, y0, y1) => { const lo = Math.min(y0, y1) - .1, hi = Math.max(y0, y1) + .45; for (const t of [1, 2]) for (const w of at(x, z, t)) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) { const h = w.y(x, z); if ((h > .6 || lo < -.3) && h > lo && h < hi && (y1 > y0 ? h > y0 : h < y0 - .5) && inside(x, z, w.poly)) return true; } return false; };
  // 頭上有樓梯或平台、站不直的地方（例如樓梯正下方）
  const tooLow = (x, z, feet) => { for (const t of [1, 2]) for (const w of at(x, z, t)) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) { const h = w.y(x, z); if (h > feet + STEP && h < feet + 2.2 && inside(x, z, w.poly)) return true; } return false; };
  return { addCollider, tooLow, crossesFloor, basements, M, night, colliders, walk, ground, collide, blocked, lamps, signMeshes, updateInteriors: interiors.update, getInteriorStats: interiors.getStats };
}
