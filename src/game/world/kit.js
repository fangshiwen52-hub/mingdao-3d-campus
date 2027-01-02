// 幾何與貼圖工具。所有貼圖都在瀏覽器內用畫布產生，沒有使用任何校園照片。
import * as THREE from 'three';

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export function inside(x, z, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
export function nearest(x, z, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1]; let t = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1); t = Math.max(0, Math.min(1, t)); return [a[0] + t * dx, a[1] + t * dz]; }
// 邊 i 的朝外法線（多邊形先整理成 area > 0）
export const normal = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; };
// 每條邊各自向外位移 d[i]，回傳新頂點
export function offset(p, d) {
  const n = p.length, D = i => Array.isArray(d) ? d[i] : d, out = [];
  for (let i = 0; i < n; i++) {
    const h = (i + n - 1) % n, a = p[h], b = p[i], c = p[(i + 1) % n], n1 = normal(a, b), n2 = normal(b, c), d1 = D(h), d2 = D(i);
    const cr = n1[0] * n2[1] - n1[1] * n2[0];
    if (Math.abs(cr) < 0.12) { const k = (d1 + d2) / 2, m = [n1[0] + n2[0], n1[1] + n2[1]], L = Math.hypot(...m) || 1; out.push([b[0] + m[0] / L * k, b[1] + m[1] / L * k]); continue; }
    out.push([b[0] + (d1 * n2[1] - d2 * n1[1]) / cr, b[1] + (n1[0] * d2 - n2[0] * d1) / cr]);
  }
  return out;
}

export class Buckets {
  constructor() { this.b = new Map(); }
  get(m) { let x = this.b.get(m); if (!x) this.b.set(m, x = { p: [], n: [], u: [], i: [] }); return x; }
  quad(m, a, b, c, d, uv = [0, 0, 1, 0, 1, 1, 0, 1]) { // a b c d 從外側看為逆時針
    const g = this.get(m), k = g.p.length / 3, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
    g.p.push(...a, ...b, ...c, ...d); for (let j = 0; j < 4; j++) g.n.push(nx, ny, nz); g.u.push(...uv); g.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  // 朝外立面：a→b 為 area>0 多邊形的一條邊
  wall(m, a, b, y0, y1, uv) { this.quad(m, [b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], uv ?? this.wuv(a, b, y0, y1)); }
  wuv(a, b, y0, y1, s = 3) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) / s; return [0, y0 / s, L, y0 / s, L, y1 / s, 0, y1 / s]; }
  cap(m, poly, y, up = true, s = 3) {
    if (up && typeof y === 'number' && y > .02) y += (this.capN = ((this.capN ?? 0) + 1) % 13) * .0025; // 同高的樓板錯開幾公釐，避免互相搶著顯示而閃爍
    const g = this.get(m), k = g.p.length / 3, T = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p[0], p[1])), []);
    for (const p of poly) { g.p.push(p[0], typeof y === 'function' ? y(p) : y, p[1]); g.n.push(0, up ? 1 : -1, 0); g.u.push(p[0] / s, p[1] / s); }
    for (const t of T) { const [a, b, c] = t, A = poly[a], B = poly[b], C = poly[c], cw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0; const f = cw === up; g.i.push(k + a, k + (f ? c : b), k + (f ? b : c)); }
  }
  prism(poly, y0, y1, side, top = side, bottom = null) { if (area(poly) < 0) poly = [...poly].reverse(); poly.forEach((a, i) => this.wall(side, a, poly[(i + 1) % poly.length], y0, y1)); if (top) this.cap(top, poly, y1); if (bottom) this.cap(bottom, poly, y0, false); }
  // 以中心、沿向 u、寬 w、深 d 放一個方塊
  box(m, x, z, w, d, y0, y1, ux = 1, uz = 0, top = m) { const vx = -uz, vz = ux, p = (s, t) => [x + ux * w / 2 * s + vx * d / 2 * t, z + uz * w / 2 * s + vz * d / 2 * t]; this.prism([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], y0, y1, m, top, m); }
  strip(m, pts, w, y0, y1, closed = false) { for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .02) continue; this.box(m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L + w * .6, w, y0, y1, (b[0] - a[0]) / L, (b[1] - a[1]) / L); } }
  flat(m, pts, w, closed) { for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .02) continue; const n = [(b[1] - a[1]) / L * w / 2, -(b[0] - a[0]) / L * w / 2]; this.cap(m, [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]], 0); } }
  cyl(m, x, z, r, y0, y1, n = 14, top = m) { const p = []; for (let i = 0; i < n; i++) p.push([x + r * Math.cos(i / n * 6.2832), z + r * Math.sin(i / n * 6.2832)]); this.prism(p, y0, y1, m, top, m); }
  geometry(x) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(x.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(x.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(x.u, 2)); g.setIndex(x.i); return g; }
  addTo(scene, mats, opt = {}) { for (const [k, x] of this.b) { if (!mats[k]) throw new Error('缺少材質 ' + k); const o = new THREE.Mesh(this.geometry(x), mats[k]); o.name = k; o.castShadow = opt.cast ?? true; o.receiveShadow = true; scene.add(o); } }
}

const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
const tex = (c, rep = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const R = rng(11);
function noise(g, w, h, base, amt, n, s = 2) { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const v = R() < .5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${R() * amt})`; const q = 1 + R() * s; g.fillRect(R() * w, R() * h, q, q); } }
let CURT = .3;
function pane(g, x, y, w, h, c1, c2, frame, cols = 2, rows = 1) {
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x - 4, y - 5, w + 8, 4); g.fillStyle = frame; g.fillRect(x - 3, y - 3, w + 6, h + 6);
  const cw = w / cols, rh = h / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const X = x + c * cw + 1.4, Y = y + r * rh + 1.4, W = cw - 2.8, H = rh - 2.8, gr = g.createLinearGradient(X, Y, X + W * .35, Y + H);
    gr.addColorStop(0, c2); gr.addColorStop(.42, c1); gr.addColorStop(1, c1); g.fillStyle = gr; g.fillRect(X, Y, W, H);
    // 同一排窗有開有閉、簾子高低隨機不同，反映自然校園使用感
    g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,255,255'},${R() * .16})`; g.fillRect(X, Y, W, H);
    const open = R() < .22;
    if (open) {
      g.fillStyle = 'rgba(10,16,22,.46)';
      g.fillRect(X, Y, W * .46, H);
    } else if (R() < CURT + .14) {
      const k = .22 + R() * .74;
      g.fillStyle = `rgba(222,215,196,${.36 + R() * .28})`; g.fillRect(X, Y, W, H * k);
      g.fillStyle = 'rgba(0,0,0,.09)'; for (let q = X; q < X + W; q += 4) g.fillRect(q, Y, 1.4, H * k);
    }
    if (c % 2 === 0) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(X + W, Y, 1.2, H); }
    g.save(); g.beginPath(); g.rect(X, Y, W, H); g.clip(); g.fillStyle = 'rgba(225,240,250,.13)'; g.beginPath(); g.moveTo(X + W * .15, Y); g.lineTo(X + W * .5, Y); g.lineTo(X + W * .1, Y + H); g.lineTo(X - W * .25, Y + H); g.fill(); g.restore();
  }
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y, w, Math.min(6, h * .07)); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - 5, y + h + 3, w + 10, 2.5); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x - 5, y + h + 5.5, w + 10, 2);
}
// 走廊窗內看到的教室：對側窗戶、天花板燈與課桌椅，為示意；隨機留一格維持窗簾
// 教室窗戶：不畫平面的桌椅，改由像素著色器算出窗內的房間（地板、天花板、對側窗、一排排桌椅），走動時會有前後視差。
// 房間大小、桌椅與窗簾都是示意，不代表個別教室的實際擺設。
function seeThrough(mat) {
  const prev = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => 'md-room-' + (LOW ? 'l' : 'h');
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTile;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvTile = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vTile;
float rmBox(vec2 p, vec2 a, vec2 b) { vec2 q = step(a, p) * step(p, b); return q.x * q.y; }
float rmKind = 0.; // 0 教室、1 廁所、2 辦公室、3 實驗室、4 儲藏、5 其他、6 電腦教室
float rmIs(float k) { return step(abs(rmKind - k), .5); }
vec3 rmColor(vec2 px, vec3 wp, vec3 d, vec3 T, vec3 N, float far, float desks) {
  vec3 o = vec3(dot(wp, T), (256. - px.y) / 256. * 3.6, 0.), r = vec3(dot(d, T), d.y, max(.02, -dot(d, N)));
  float tb = 7. / r.z, tf = r.y < -.001 ? (.06 - o.y) / r.y : 1e4, tc = r.y > .001 ? (3.15 - o.y) / r.y : 1e4, t = min(tb, min(tf, tc));
  vec3 h = o + r * t, c; float glow = mix(.6, 1., smoothstep(.0, 7., h.z));
  if (t == tb) { float m = mod(h.x, 1.4); c = vec3(.58, .56, .5); float win = step(.95, h.y) * step(h.y, 2.55); c = mix(c, vec3(.78, .88, .95) * 1.25, win * step(.07, m)); c *= mix(1., .8, step(h.y, .9)); }
  else if (t == tf) { vec2 g = abs(fract(h.xz / .6) - .5); c = vec3(.4, .39, .36) * glow * (1. - .12 * step(.47, max(g.x, g.y))); }
  else { float L = rmBox(vec2(mod(h.x, 2.8), mod(h.z, 2.3)), vec2(.7, 1.), vec2(1.9, 1.2)); c = mix(vec3(.52, .52, .5) * glow, vec3(1.2, 1.2, 1.12), L); }
  float fade = desks * (1. - smoothstep(14., 34., far)) * smoothstep(.1, .34, r.z), tt = r.y < -.001 ? (.75 - o.y) / r.y : 1e4; vec3 tp = o + r * tt; float tx = mod(tp.x + .2, 1.3);
  for (int k = 3; k >= 0; k--) {
    float z = 1.3 + float(k) * 1.35, q = z / r.z; if (q > t || fade <= 0.) continue;
    vec3 a = o + r * q; float x = mod(a.x + .2, 1.3), y = a.y; vec3 wood = mix(mix(vec3(.5, .36, .21), vec3(.55, .56, .55), rmIs(2.) + rmIs(6.)), vec3(.1, .12, .13), rmIs(3.)), steel = vec3(.2, .22, .23);
    float top = rmBox(vec2(x, y), vec2(.2, .69), vec2(.86, .76)), leg = max(rmBox(vec2(x, y), vec2(.23, .06), vec2(.265, .7)), rmBox(vec2(x, y), vec2(.795, .06), vec2(.83, .7))), box = rmBox(vec2(x, y), vec2(.26, .56), vec2(.8, .69));
    vec3 e = o + r * ((z + .42) / r.z); float ex = mod(e.x + .2, 1.3);
    float back = rmBox(vec2(ex, e.y), vec2(.33, .62), vec2(.73, .84)), post = max(rmBox(vec2(ex, e.y), vec2(.34, .06), vec2(.365, .84)), rmBox(vec2(ex, e.y), vec2(.695, .06), vec2(.72, .84)));
    float li = mix(.62, .95, z / 6.);
    if (rmKind > 3.5 && rmKind < 4.5) { // 儲藏室：一排排層架與箱子
      float sx = mod(a.x, 1.5), fy = fract(y / .5), id = floor(a.x / .5) + floor(y / .5) * 3. + float(k); vec3 bc = mix(vec3(.5, .38, .24), vec3(.36, .42, .46), step(.55, fract(id * .37)));
      float sh = step(y, 2.05) * step(.06, y) * step(sx, 1.25); c = mix(c, bc * li, sh * step(fy, .66) * step(.06, fract(a.x / .5)) * step(.3, fract(id * .61)) * fade); c = mix(c, vec3(.52, .55, .57) * li, sh * max(step(.92, fy), step(sx, .05)) * fade); continue; }
    float lab = rmIs(3.), pc = max(rmIs(2.), rmIs(6.));
    if (lab > .5) { top = rmBox(vec2(x, y), vec2(.0, .82), vec2(1.18, .88)); leg = 0.; box = rmBox(vec2(x, y), vec2(.03, .08), vec2(1.15, .82)); back = 0.; post = rmBox(vec2(x, y), vec2(.56, .88), vec2(.6, 1.14)); steel = vec3(.62, .66, .67); } // 實驗桌：黑色檯面、白櫃身、水龍頭
    c = mix(c, steel * li, post * fade); c = mix(c, mix(wood * .72, vec3(.13, .15, .18), pc) * li, back * fade); c = mix(c, steel * .8 * li, max(leg, box) * fade); c = mix(c, wood * 1.1 * li, top * fade);
    c = mix(c, vec3(.05, .09, .14) * (1. + .8 * step(.44, x)), rmBox(vec2(x, y), vec2(.34, .8), vec2(.74, 1.08)) * pc * fade); // 電腦螢幕
    c = mix(c, wood * 1.45 * li, rmBox(vec2(tx, tp.z), vec2(.2, z), vec2(.86, z + .44)) * step(tt, t) * desks * (1. - step(2.5, rmKind) * step(rmKind, 4.5)) * (1. - smoothstep(16., 40., far))); // 桌面：從上往下看得到的那一面
  }
  return mix(c, vec3(.3, .33, .34), smoothstep(30., 75., far) * .75) * .8;
}`).replace('#include <map_fragment>', `#include <map_fragment>
  float rmGlass = 0., rmLum = 1., kind = floor(vTile.x / 64.);
  { vec2 px = vec2(fract(vTile.x) * 256., (1. - vTile.y) * 256.); float sx = mod(px.x - 16., 50.), sash = floor((px.x - 16.) / 50.), inW = step(16., px.x) * step(px.x, 166.) * step(2.6, sx) * step(sx, 47.4);
    float big = inW * step(85., px.y) * step(px.y, 165.), up = inW * step(51., px.y) * step(px.y, 71.); rmGlass = max(max(big, up), rmBox(px, vec2(202., 102.), vec2(224., 144.)));
    if (rmGlass > 0.) {
      mat3 toW = transpose(mat3(viewMatrix)); vec3 rel = toW * -vViewPosition, N = normalize(toW * vNormal); N = normalize(vec3(N.x, 0., N.z)); float far = length(rel);
      rmKind = kind; vec3 c = rmColor(px, cameraPosition + rel, rel / far, vec3(N.z, 0., -N.x), N, far, 1. - rmIs(1.) - rmIs(5.));
      if (kind > .5 && kind < 1.5) c = vec3(.66, .7, .71) * (.9 + .1 * sin(px.x * .9) * sin(px.y * 1.1)) * mix(1.06, .9, smoothstep(51., 165., px.y)); // 廁所：霧面玻璃
      float v = mod(floor(vTile.x), 4.), cur = big * step(abs(sash - mod(v * 1.7 + 1., 4.)), .5) * (1. - step(.5, kind)), blind = big * step(1.5, kind) * step(kind, 2.5) * step(1.5, abs(sash - mod(v, 3.))) + big * step(4.5, kind) * step(kind, 5.5) * step(.5, abs(sash - mod(v, 3.)));
      c = mix(c, vec3(.6, .6, .56) * (.8 + .2 * smoothstep(0., .5, abs(fract(px.y / 5.) - .5))), blind); // 辦公室等：橫式百葉簾，不擺課桌椅
      // // 每四格窗有三格拉上一片窗簾
      c = mix(c, vec3(.56, .55, .5) * (.86 + .14 * sin(sx * 1.05)), cur);
      c += vec3(.05, .06, .07) * smoothstep(.0, .25, .25 - abs(fract((px.x + px.y * .45) / 62.) - .5)); // 玻璃上淡淡的斜向反光
      diffuseColor.rgb = c; rmLum = .25 + 1.5 * dot(c, vec3(.33));
    } }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= rmLum;');
  };
}
const AC = (g, x, y) => { g.fillStyle = '#d9dad6'; g.fillRect(x, y, 34, 24); g.fillStyle = '#8d918f'; g.beginPath(); g.arc(x + 13, y + 12, 9, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y + 24, 34, 4); };

// 每種立面一格：f 畫白天，lit 是夜間發光區域
const FACADES = {
  // 明道／明仁／明智／輸智走廊牆面加深背光層次，突出白色連續欄板與橫樑
  c(g, w, h) { noise(g, w, h, '#d2cfc5', .055, 900); pane(g, 16, 82, 150, 86, '#233038', '#4f626a', '#c9ccca', 3); g.fillStyle = '#b4b0a4'; g.fillRect(16, 171, 150, 5); pane(g, 16, 48, 150, 26, '#2d3b42', '#596b72', '#c9ccca', 3); g.fillStyle = '#536b6b'; g.fillRect(183, 62, 60, 194); g.fillStyle = '#718d8d'; g.fillRect(187, 88, 52, 168); pane(g, 189, 66, 48, 18, '#2d3b42', '#596b72', '#c9ccca', 1); g.fillStyle = '#33444b'; g.fillRect(200, 100, 26, 46); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1.5; g.strokeRect(194, 160, 38, 80); g.fillStyle = '#d5d8d6'; g.fillRect(230, 168, 4, 12); g.fillStyle = '#b8b3a6'; g.fillRect(0, 236, 180, 20); shade(g, w, h, .22); return [[16, 82, 150, 86], [16, 48, 150, 26], [200, 100, 26, 46]]; },
  w(g, w, h) { noise(g, w, h, '#d6d6d1', .06, 1200); g.fillStyle = '#c0c0ba'; g.fillRect(0, 196, w, 60); pane(g, 22, 62, 212, 96, '#1f3b45', '#5a8895', '#d8dbd9', 4, 2); g.fillStyle = '#f0f0ec'; g.fillRect(0, 0, w, 34); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 34, w, 8); return [[22, 62, 212, 96]]; },
  // 輸智大樓與第一校門上方：連續平滑的藍灰反光玻璃帶＋細鋁框（不畫粗白柱免與 3D 遮陽板打架破碎）
  s(g, w, h) {
    noise(g, w, h, '#e8e8e4', .025, 400);
    g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, 54); g.fillRect(0, 174, w, h - 174);
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, 54, w, 8);
    // 連續平滑深藍灰反射玻璃帶
    const gr = g.createLinearGradient(0, 58, 0, 174);
    gr.addColorStop(0, '#23384a'); gr.addColorStop(.35, '#355770'); gr.addColorStop(.75, '#2b485e'); gr.addColorStop(1, '#1e3140');
    g.fillStyle = gr; g.fillRect(0, 58, w, 116);
    // 柔和斜向天空反光帶
    g.save(); g.beginPath(); g.rect(0, 58, w, 116); g.clip();
    g.fillStyle = 'rgba(205,224,240,.11)';
    g.beginPath(); g.moveTo(28, 58); g.lineTo(96, 58); g.lineTo(52, 174); g.lineTo(-16, 174); g.fill();
    g.beginPath(); g.moveTo(168, 58); g.lineTo(222, 58); g.lineTo(178, 174); g.lineTo(124, 174); g.fill();
    g.restore();
    // 均勻細鋁窗框（無隨機黑洞或高對比亮塊）
    g.fillStyle = '#8b96a0';
    for (let i = 0; i <= 4; i++) g.fillRect(i * 64 - 1.5, 58, 3, 116);
    g.fillRect(0, 94, w, 2.5);
    g.fillRect(0, 172, w, 3);
    g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(0, 175, w, 4);
    return [[2, 60, 60, 112], [66, 60, 60, 112], [130, 60, 60, 112], [194, 60, 60, 112]];
  },
  // 弘道大樓：加深直柱間的窗帶陰影，貼合對照圖 09
  n(g, w, h) { noise(g, w, h, '#dcdbd6', .045, 700); pane(g, 28, 74, 200, 88, '#28333a', '#4f5f68', '#c6cac9', 4); g.fillStyle = '#eeede9'; g.fillRect(0, 0, w, 40); g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(0, 40, w, 10); return [[28, 74, 200, 88]]; },
  // 弘道大樓（對照圖 09）：窗帶略窄於下方白色箱形欄板，深暗凹退突出遮陽板與直柱
  h(g, w, h) { noise(g, w, h, '#d7d6d0', .05, 700); g.fillStyle = '#0c1114'; g.fillRect(26, 12, 204, 128); pane(g, 30, 22, 196, 110, '#0c1418', '#1e2a30', '#7e8382', 5); g.fillStyle = 'rgba(0,0,0,.74)'; g.fillRect(26, 12, 204, 42); g.fillStyle = 'rgba(0,0,0,.48)'; g.fillRect(26, 12, 14, 128); g.fillRect(216, 12, 14, 128); return [[30, 46, 196, 82]]; },
  // 明衡大樓（對照圖 10）：寬青綠色玻璃窗配白框＋窗下灰色水泥直紋板（照片 23）
  M(g, w, h) {
    noise(g, w, h, '#8c8780', .11, 2800, 2);
    stain(g, w, h);
    g.fillStyle = 'rgba(18,22,26,.46)'; g.fillRect(16, 38, 224, 12);
    // 寬青綠色玻璃窗配清晰白框
    pane(g, 22, 46, 212, 108, '#286663', '#5ba59e', '#efefe9', 4, 2);
    g.fillStyle = '#efefe9';
    g.fillRect(18, 42, 220, 5); g.fillRect(18, 154, 220, 5);
    g.fillRect(18, 42, 5, 117); g.fillRect(233, 42, 5, 117);
    // 窗下灰色水泥直紋板
    g.fillStyle = '#807d77'; g.fillRect(20, 160, 216, 70);
    for (let x = 22; x < 234; x += 10) {
      g.fillStyle = 'rgba(30,30,28,.28)'; g.fillRect(x, 160, 3, 70);
      g.fillStyle = 'rgba(220,218,210,.18)'; g.fillRect(x + 3, 160, 2, 70);
    }
    g.fillStyle = 'rgba(16,14,12,.4)'; g.fillRect(16, 230, 224, 8);
    return [[22, 46, 212, 108]];
  },
  // 明衡大樓（對照圖 10）：洗石子灰牆加深雨痕色差與窗上下遮雨陰影
  H(g, w, h) {
    noise(g, w, h, '#948e84', .14, 3400, 3);
    stain(g, w, h); stain(g, w, h); stain(g, w, h);
    for (let x = 14; x < 248; x += 38) {
      const gr = g.createLinearGradient(0, 158, 0, 248);
      gr.addColorStop(0, `rgba(48,44,38,${.22 + R() * .16})`);
      gr.addColorStop(1, 'rgba(48,44,38,0)');
      g.fillStyle = gr; g.fillRect(x, 158, 12 + R() * 14, 90);
    }
    g.fillStyle = 'rgba(18,22,26,.48)'; g.fillRect(20, 44, 216, 12);
    pane(g, 26, 52, 204, 104, '#2f5f5e', '#639794', '#bdc0ba', 4, 2);
    g.fillStyle = 'rgba(16,18,20,.44)'; g.fillRect(20, 158, 216, 12);
    g.fillStyle = '#7b766e'; g.fillRect(26, 162, 204, 46);
    return [[26, 52, 204, 104]];
  },
  // 明謹大樓弧翼（對照圖 06）：接近白色的細橫百葉，間隔看得到後方深色玻璃
  L(g, w, h) {
    g.fillStyle = '#243038'; g.fillRect(0, 0, w, h);
    pane(g, 8, 12, 240, 232, '#1f2e36', '#46616e', '#6f787d', 4, 2);
    for (let y = 2; y < h; y += 12) {
      g.fillStyle = '#f1f0eb'; g.fillRect(0, y, w, 4.4);
      g.fillStyle = 'rgba(12,18,24,.48)'; g.fillRect(0, y + 4.4, w, 2.2);
    }
    // 垂直細鋁結構線與每層樓板分隔帶
    g.fillStyle = '#dcdad2'; g.fillRect(0, 0, w, 7); g.fillRect(0, h - 5, w, 5);
    for (const x of [0, 84, 170, 250]) g.fillRect(x, 0, 6, h);
    return [[8, 12, 240, 232]];
  },
  // 明謹大樓彩色玻璃塔（對照圖 06）：深色細框、不規則拼貼黃綠/天藍/淡紫與深色玻璃（中等飽和度）
  j(g, w, h) {
    const pal = [
      '#24303a', '#2c3a45', '#1d2730', // 深色燻黑玻璃
      '#8bb03c', '#a3c253', '#719639', // 黃綠玻璃
      '#4792c7', '#67b0de', '#3b7ba8', // 天藍玻璃
      '#8e7cb5', '#a997cc', '#736599', // 淡紫玻璃
      '#588f88', '#3c4f59', '#b5b858', // 青綠／橄欖點綴
    ];
    // 每格以種子產生大小不一的不規則水平與垂直切割
    const ys = [0, 44 + ((R() * 20) | 0), 104 + ((R() * 28) | 0), 168 + ((R() * 24) | 0), h];
    g.fillStyle = '#252b30'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < ys.length - 1; r++) {
      const y0 = ys[r], y1 = ys[r + 1];
      const ncols = 2 + ((R() * 3) | 0);
      const xs = [0];
      for (let c = 1; c < ncols; c++) xs.push(Math.round((c / ncols + (R() - .5) * .16) * w));
      xs.push(w);
      for (let c = 0; c < ncols; c++) {
        const x0 = xs[c], x1 = xs[c + 1], col = pal[(R() * pal.length) | 0];
        g.fillStyle = col; g.fillRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4);
        const gr = g.createLinearGradient(x0, y0, x1, y1);
        gr.addColorStop(0, `rgba(235,244,252,${.12 + R() * .16})`);
        gr.addColorStop(.52, 'rgba(255,255,255,0)');
        gr.addColorStop(1, `rgba(14,20,28,${.14 + R() * .16})`);
        g.fillStyle = gr; g.fillRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4);
      }
    }
    // 深色細鋁框外框
    g.fillStyle = '#272e35';
    g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
    g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h);
    return [[0, 0, w, h]];
  },
  // 明謹大樓百葉牆頂層（對照圖 06）：無百葉、淺米白實牆與大面積深框方窗
  J(g, w, h) {
    noise(g, w, h, '#e2dfd6', .035, 800);
    g.fillStyle = '#484d52'; g.fillRect(0, 0, w, 14);
    g.fillStyle = '#d1cdc2'; g.fillRect(0, h - 22, w, 22);
    pane(g, 34, 46, 188, 152, '#22313b', '#4d6f80', '#384046', 4, 2);
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(30, 198, 196, 8);
    return [[34, 46, 188, 152]];
  },
  // 明遠大樓正面（對照圖 07）：米白色實牆＋細格線，每格僅一扇小的直立藍窗
  G(g, w, h) {
    noise(g, w, h, '#eeeadd', .03, 700);
    // 細格凹縫線
    g.fillStyle = 'rgba(130,124,112,.34)';
    for (const x of [0, 85, 171]) g.fillRect(x, 0, 3, h);
    for (const y of [0, 74, 214]) g.fillRect(0, y, w, 3);
    g.fillStyle = 'rgba(255,255,252,.55)';
    for (const x of [3, 88, 174]) g.fillRect(x, 0, 2, h);
    for (const y of [3, 77, 217]) g.fillRect(0, y, w, 2);
    // 每格一扇小直立深藍反射窗（不套隨機米色窗簾，避免遠看窗戶變灰白糊成牆面）
    const wins = [[28, 92, 28, 102], [114, 92, 28, 102], [200, 92, 28, 102]];
    for (const [x, y, W, H] of wins) {
      g.fillStyle = 'rgba(0,0,0,.36)'; g.fillRect(x - 3, y - 4, W + 6, H + 7);
      g.fillStyle = '#33404a'; g.fillRect(x - 2, y - 2, W + 4, H + 4);
      const gr = g.createLinearGradient(x, y, x + W, y + H);
      gr.addColorStop(0, '#2c7ea6'); gr.addColorStop(.45, '#134766'); gr.addColorStop(1, '#0d2e45');
      g.fillStyle = gr; g.fillRect(x, y, W, H);
      g.fillStyle = 'rgba(215,240,252,.22)'; g.fillRect(x, y, W * .35, H * .55);
      g.fillStyle = '#6b7780'; g.fillRect(x, y + H * .56, W, 2.5);
    }
    return wins;
  },
  // 明遠大樓正面靠校名那一欄（對照圖 07）：同樣米白實牆，但直立藍窗明顯加寬
  W(g, w, h) {
    noise(g, w, h, '#eeeadd', .03, 700);
    g.fillStyle = 'rgba(130,124,112,.34)';
    for (const x of [0, 128]) g.fillRect(x, 0, 3, h);
    for (const y of [0, 74, 214]) g.fillRect(0, y, w, 3);
    g.fillStyle = 'rgba(255,255,252,.55)';
    for (const x of [3, 131]) g.fillRect(x, 0, 2, h);
    for (const y of [3, 77, 217]) g.fillRect(0, y, w, 2);
    const wins = [[22, 90, 84, 106], [150, 90, 84, 106]];
    for (const [x, y, W, H] of wins) {
      g.fillStyle = 'rgba(0,0,0,.36)'; g.fillRect(x - 3, y - 4, W + 6, H + 7);
      g.fillStyle = '#33404a'; g.fillRect(x - 2, y - 2, W + 4, H + 4);
      const gr = g.createLinearGradient(x, y, x + W, y + H);
      gr.addColorStop(0, '#3086ad'); gr.addColorStop(.45, '#134766'); gr.addColorStop(1, '#0d2e45');
      g.fillStyle = gr; g.fillRect(x, y, W, H);
      g.fillStyle = 'rgba(215,240,252,.2)'; g.fillRect(x, y, W * .3, H * .6);
      g.fillStyle = '#6b7780'; g.fillRect(x + W / 2 - 1.5, y, 3, H); g.fillRect(x, y + H * .56, W, 2.5);
    }
    return wins;
  },
  // 明謹玻璃塔：降低彩度，改為真實冷灰藍青反光玻璃與細鋁框，對照圖 06
  // 明謹玻璃塔（對照圖 06）：低彩度冷灰藍青反光玻璃、每格微幅角度反光差與清晰細鋁框
  g(g, w, h) {
    const C = ['#4a5e66', '#566b72', '#647675', '#5d7176', '#53626c', '#6c7c77', '#4b6362', '#3f525a'];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) {
      const X = x * 52, Y = y * 64;
      g.fillStyle = C[(R() * 8) | 0]; g.fillRect(X, Y, 52, 64);
      const gr = g.createLinearGradient(X, Y, X + 52, Y + 64);
      gr.addColorStop(0, `rgba(220,238,248,${.1 + R() * .16})`);
      gr.addColorStop(.55, 'rgba(220,238,248,0)');
      gr.addColorStop(1, `rgba(18,28,36,${.08 + R() * .14})`);
      g.fillStyle = gr; g.fillRect(X, Y, 52, 64);
    }
    g.fillStyle = '#c8ced2';
    for (let x = 0; x <= 5; x++) g.fillRect(x * 51.2 - 1.8, 0, 3.6, h);
    for (let y = 0; y <= 4; y++) g.fillRect(0, y * 64 - 1.8, w, 3.6);
    return [[0, 0, w, h]];
  },
  k(g, w, h) { g.fillStyle = '#152029'; g.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) { g.fillStyle = `hsl(205 ${22 + R() * 14}% ${17 + R() * 12}%)`; g.fillRect(x * 85 + 3, y * 64 + 3, 80, 58); } return [[0, 0, w, h]]; },
  B(g, w, h) { noise(g, w, h, '#e8e0cf', .045, 800); g.fillStyle = '#b49c78'; g.fillRect(0, 148, w, 48); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, 146, w, 3); g.fillRect(0, 196, w, 4); return []; },
  // 明道樓圓樓（對照圖 02）：連續深色反射玻璃帶、黑褐色細框、上緣厚板陰影，下方白牆整齊小方窗
  D(g, w, h) {
    g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h);
    // 連續深藍黑玻璃帶（拿掉突兀灰藍直片）
    const gr = g.createLinearGradient(0, 8, 0, 146);
    gr.addColorStop(0, '#0f171e');
    gr.addColorStop(.2, '#1d2b36');
    gr.addColorStop(.55, '#2b3d4a');
    gr.addColorStop(1, '#18242e');
    g.fillStyle = gr; g.fillRect(0, 8, w, 138);
    // 斜向柔和天空反光帶
    g.fillStyle = 'rgba(205,228,244,.12)';
    for (const x of [18, 128, 210]) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 34, 8); g.lineTo(x - 10, 146); g.lineTo(x - 44, 146); g.fill(); }
    // 上緣白色外挑厚板投下的深色陰影帶
    const sh = g.createLinearGradient(0, 6, 0, 44);
    sh.addColorStop(0, 'rgba(0,0,0,.68)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh; g.fillRect(0, 6, w, 38);
    // 黑褐色細鋁框分隔（連續感）
    g.fillStyle = '#27211e';
    for (let x = 0; x <= 256; x += 32) g.fillRect(x - 1.5, 8, 3, 138);
    for (const y of [8, 56, 142]) g.fillRect(0, y, w, 4);
    // 下緣白牆與一排小方窗（窗與窗之間為乾淨白牆）
    g.fillStyle = '#f3f3ef'; g.fillRect(0, 146, w, 110);
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, 146, w, 6);
    for (let x = 10; x < 248; x += 42) {
      g.fillStyle = '#b9bdbb'; g.fillRect(x - 2, 168, 26, 28);
      g.fillStyle = '#1b242c'; g.fillRect(x + 1, 171, 20, 22);
      g.fillStyle = 'rgba(180,210,225,.16)'; g.fillRect(x + 1, 171, 20, 9);
    }
    return [[0, 10, w, 134]];
  },
  // 明遠大樓（對照圖 07）：加深正面青綠反光玻璃帷幕與細鋁框對比
  e(g, w, h) { pane(g, 0, 0, 256, 256, '#196280', '#63bdd0', '#8fa0a6', 4, 2); g.fillStyle = 'rgba(18,28,36,.34)'; g.fillRect(0, 0, w, 14); g.fillStyle = '#a4aba8'; g.fillRect(0, 232, w, 24); return [[0, 0, 256, 230]]; },
  // 明遠大樓底部兩層深色石材（對照圖 07）：補齊清晰水平與錯縫垂直石材分割線
  d(g, w, h) {
    noise(g, w, h, '#544e47', .065, 950);
    g.fillStyle = 'rgba(20,18,15,.48)';
    for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 2.2);
    for (let r = 0; r < 8; r++) for (let x = (r % 2) * 32; x < w; x += 64) g.fillRect(x, r * 32, 2, 32);
    pane(g, 20, 40, 216, 190, '#18242b', '#445963', '#6e7270', 4, 2);
    return [[20, 40, 216, 190]];
  },
  p(g, w, h) { noise(g, w, h, '#eeeeeb', .035, 900); return []; },
  a(g, w, h, coloured, door) { // 明倫堂（依實景照校正）：溫潤深紅磚、窄白框寬拱面、置中較窄的雙欄彩窗、純紅磚主立面（無黑氣窗）
    brick(g, w, h);
    if (coloured) {
      // 實景照比例：兩側保留寬厚紅磚牆邊，彩窗寬度約 x=72..184（112px 寬）
      const wins = [
        { y: 68, hh: 136, rows: 3, arch: true },
        { y: 234, hh: 106, rows: 2, arch: false },
        { y: 374, hh: 170, rows: 3, arch: false },
      ];
      const pal = [
        ['#9e2d32', '#cf9f26'],
        ['#264b78', '#222b33'],
        ['#cf9f26', '#9e2d32'],
      ];
      for (const win of wins) {
        g.save();
        if (win.arch) {
          g.beginPath();
          g.arc(128, win.y + 56, 56, Math.PI, 0);
          g.lineTo(184, win.y + win.hh);
          g.lineTo(72, win.y + win.hh);
          g.closePath();
          g.clip();
        }
        // 深炭灰窗框與微內凹陰影
        g.fillStyle = '#1b2024';
        g.fillRect(69, win.y - 3, 118, win.hh + 6);
        const rh = (win.hh - 10) / win.rows;
        for (let r = 0; r < win.rows; r++) for (let c = 0; c < 2; c++) {
          const px = 75 + c * 55, py = win.y + 5 + r * rh, pw = 51, ph = rh - 4;
          const isTiltSash = !win.arch && win.rows === 3 && r === 2 && c === 1;
          g.fillStyle = isTiltSash ? '#202a33' : pal[(r + (win.arch ? 0 : 1)) % 3][(c + r) % 2];
          g.fillRect(px, py, pw, ph);
          g.fillStyle = 'rgba(255,255,255,.11)';
          g.fillRect(px, py, pw, ph * .26);
          if (isTiltSash) {
            g.strokeStyle = 'rgba(220,232,240,.35)'; g.lineWidth = 2;
            g.beginPath(); g.moveTo(px + 2, py + ph - 3); g.lineTo(px + pw - 2, py + ph - 10); g.stroke();
          }
        }
        g.fillStyle = 'rgba(0,0,0,.34)';
        g.fillRect(72, win.y, 112, 10);
        g.restore();
        if (!win.arch) {
          g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(69, win.y + win.hh + 3, 118, 4);
        }
      }
    }
    // 拱頂與兩側白邊收窄（10px，半徑 118），保留飽滿紅磚拱面
    const sh = g.createLinearGradient(0, 0, 0, 44); sh.addColorStop(0, 'rgba(20,14,10,.34)'); sh.addColorStop(1, 'rgba(20,14,10,0)');
    g.fillStyle = sh; g.fillRect(10, 0, 236, 44);
    g.fillStyle = '#eceae3'; g.beginPath(); g.rect(0, 0, w, h); g.moveTo(246, h); g.lineTo(246, 128); g.arc(128, 128, 118, 0, Math.PI, true); g.lineTo(10, h); g.closePath(); g.fill('evenodd');
    // 拱圈內緣柔和暗邊
    g.strokeStyle = 'rgba(26,18,14,.28)'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(244, h); g.lineTo(244, 128); g.arc(128, 128, 116, 0, Math.PI, true); g.lineTo(12, h); g.stroke();
    if (door) {
      g.fillStyle = '#25292d'; g.fillRect(20, 386, 216, 190);
      g.fillStyle = '#181c20'; g.fillRect(24, 392, 208, 184);
      pane(g, 32, 404, 192, 168, '#2d3f4d', '#628091', '#384046', 4, 1);
      const lobby = g.createLinearGradient(0, 430, 0, 560);
      lobby.addColorStop(0, 'rgba(255,232,196,.04)');
      lobby.addColorStop(1, 'rgba(255,232,196,.18)');
      g.fillStyle = lobby; g.fillRect(32, 404, 192, 168);
      g.fillStyle = '#d4d8dc';
      for (const x of [76, 126, 176]) g.fillRect(x, 488, 3, 22);
    }
    return coloured ? [[72, 68, 112, 136], [72, 234, 112, 106], [72, 374, 112, 170]] : door ? [[32, 404, 192, 168]] : [];
  },
  m(g, w, h) { noise(g, w, h, '#a7a8a6', .05, 1200); const P = ['#3f86a3', '#8c5b43', '#54804a', '#b98a35']; g.fillStyle = '#ebeae5'; g.fillRect(0, 0, w, 28); for (let i = 0; i < 2; i++) { g.fillStyle = P[(R() * 4) | 0]; g.fillRect(10 + i * 124, 40, 112, 116); g.fillStyle = 'rgba(255,255,255,.35)'; for (let k = 0; k < 5; k++) g.fillRect(16 + i * 124 + R() * 80, 56 + R() * 70, 20, 26); } g.fillStyle = '#7e9fb2'; g.fillRect(0, 168, w, 92); for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 168, 2, 92); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 2, 168, 2, 92); } g.fillStyle = 'rgba(18,22,26,.42)'; g.fillRect(6, 274, 244, 8); pane(g, 8, 280, 240, 74, '#243c36', '#567a6c', '#b4b6b0', 4); g.fillStyle = '#e4e2dc'; g.fillRect(0, 378, w, 26); g.fillStyle = 'rgba(0,0,0,.46)'; g.fillRect(0, 404, w, 40); pane(g, 20, 444, 216, 120, '#1f2625', '#46504d', '#8b8d88', 4); return [[8, 280, 240, 74], [20, 444, 216, 120]]; },
};
// 屋簷下的陰影與牆腳的灰塵，讓上下樓層的交界有重量
function weather(g, w, h, key) {
  if ('kgDe'.includes(key)) return;
  const top = g.createLinearGradient(0, 0, 0, h * .22); top.addColorStop(0, 'rgba(24,28,36,.16)'); top.addColorStop(.35, 'rgba(24,28,36,.06)'); top.addColorStop(1, 'rgba(24,28,36,0)'); g.fillStyle = top; g.fillRect(0, 0, w, h * .22);
  const low = g.createLinearGradient(0, h * .86, 0, h); low.addColorStop(0, 'rgba(58,50,40,0)'); low.addColorStop(1, 'rgba(58,50,40,.24)'); g.fillStyle = low; g.fillRect(0, h * .86, w, h * .14);
}
// 由立面畫布算出切線空間法線貼圖（Sobel 梯度）：磚縫、窗框與百葉斜光更銳利，玻璃退後平整
function relief(c, w, h, lit, key) {
  const heightCanvas = cv(w, h, g => {
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, h);
    g.globalAlpha = 'aLBm'.includes(key) ? .9 : .42; // 壓低粉刷牆斑駁噪點，強化磚縫、窗框與百葉斜光
    g.filter = 'grayscale(1) contrast(1.5)';
    g.drawImage(c, 0, 0, w, h);
    g.filter = 'none'; g.globalAlpha = 1;
    if (key === 'L') return;
    for (const [x, y, W, H] of lit) {
      g.fillStyle = '#f2f2f2'; g.fillRect(x - 3, y - 3, W + 6, H + 6);
      g.fillStyle = '#2c2c2c'; g.fillRect(x, y, W, H);
      g.fillStyle = '#c8c8c8';
      const n = Math.max(1, Math.round(W / 50));
      for (let k = 1; k < n; k++) g.fillRect(x + W * k / n - 1.5, y, 3, H);
    }
  });
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const strength = 'gkeDG'.includes(key) ? 2.1 : 'aLBmH'.includes(key) ? 4.0 : 2.8;
  const normCanvas = cv(w, h, g => {
    const out = g.createImageData(w, h);
    const dst = out.data;
    const at = (x, y) => {
      const cx = (x + w) % w;
      const cy = Math.max(0, Math.min(h - 1, y));
      return src[(cy * w + cx) * 4] / 255;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = at(x - 1, y - 1), tc = at(x, y - 1), tr = at(x + 1, y - 1);
        const ml = at(x - 1, y),                         mr = at(x + 1, y);
        const bl = at(x - 1, y + 1), bc = at(x, y + 1), br = at(x + 1, y + 1);
        // Three.js OpenGL 切線空間 +Y 朝上：dy = 下方減上方，綠色通道用 +dy 才不會上下顛倒
        const dx = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * strength;
        const dy = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * strength;
        const dz = 1.0;
        const inv = 1 / Math.hypot(dx, dy, dz);
        const idx = (y * w + x) * 4;
        dst[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
  });
  const t = tex(normCanvas);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
function shade(g, w, h, a) { const s = g.createLinearGradient(0, 0, 0, h * .8); s.addColorStop(0, `rgba(20,25,32,${a})`); s.addColorStop(1, 'rgba(20,25,32,0)'); g.fillStyle = s; g.fillRect(0, 0, w, h); }
function stain(g, w, h) { for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(50,45,40,${R() * .09})`; g.fillRect(R() * w, 0, 2 + R() * 8, h * R()); } }
function brick(g, w, h) {
  // 依實景照調整為溫潤低飽和赤陶紅磚＋柔和淺灰磚縫（降低橙紅玩具感）
  g.fillStyle = '#c8beb5'; g.fillRect(0, 0, w, h);
  for (let y = 0, r = 0; y < h; y += 6, r++) {
    for (let x = (r % 2) * -8; x < w; x += 16) {
      g.fillStyle = `hsl(${8 + (R() - .5) * 2.4} ${44 + (R() - .5) * 4}% ${39 + (R() - .5) * 3.8}%)`;
      g.fillRect(x + .5, y + .6, 14.8, 4.9);
    }
  }
}

const _qTier = typeof location === 'object' ? new URLSearchParams(location.search).get('quality') : null;
const LOW = _qTier === 'mobile' ? true : _qTier === 'pc' ? false : typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches, HD = LOW ? 1 : 2;
const PBR_BASE = `${import.meta.env.BASE_URL ?? '/'}textures/pbr/`;
const _pbrLoader = !LOW ? new THREE.TextureLoader() : null;
const _pbrBase = new Map();
const _pbrCache = new Map();

/** 僅電腦版（!LOW）載入免費 CC0 ambientCG 1K PBR 貼圖；每張圖檔僅下載並解碼一次，不同 repeat 共用同一 source。 */
function loadPbrMap(file, isColor, repX = 1, repY = 1) {
  if (!_pbrLoader) return null;
  const key = `${file}:${repX}:${repY}`;
  if (_pbrCache.has(key)) return _pbrCache.get(key);
  let base = _pbrBase.get(file);
  if (!base) {
    base = _pbrLoader.load(PBR_BASE + file);
    base.wrapS = base.wrapT = THREE.RepeatWrapping;
    base.anisotropy = 8;
    base.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    _pbrBase.set(file, base);
  }
  const t = base.repeat.x === repX && base.repeat.y === repY ? base : base.clone();
  t.repeat.set(repX, repY);
  if (t !== base) t.needsUpdate = true;
  _pbrCache.set(key, t);
  return t;
}

function applyPbr(mat, name, { repX = 1, repY = 1, useColor = true, normal = 0.85, roughness = 1.0, tint = null } = {}) {
  if (LOW || !mat) return mat;
  if (useColor) {
    mat.map = loadPbrMap(`${name}_color.jpg`, true, repX, repY);
    if (tint !== null) mat.color.setHex(tint);
  }
  mat.normalMap = loadPbrMap(`${name}_normalgl.jpg`, false, repX, repY);
  mat.normalScale = new THREE.Vector2(normal, normal);
  mat.roughnessMap = loadPbrMap(`${name}_roughness.jpg`, false, repX, repY);
  mat.roughness = roughness;
  mat.needsUpdate = true;
  return mat;
}
// 以世界座標產生程序化噪點：打散重複貼圖、加入白牆大範圍深淺不均、窗台/女兒牆下微雨痕與牆腳 0.55 m 髒污
// 僅套用在牆面與地面材質，絕不覆蓋 environment.ts 的樹葉擺動與 SSS onBeforeCompile
function applyWorldNoise(mat, { tag, mode = 'wall', macro = 0.09, streak = 0.1, grime = 0.22 }) {
  if (!mat || mat.alphaTest > 0 || mat.transparent || mat.userData?.worldNoise) return mat;
  mat.userData.worldNoise = tag;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => `${prevKey}|md-wn-${tag}`;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(mat, shader, renderer);
    shader.uniforms.uWnMacro = { value: macro };
    shader.uniforms.uWnStreak = { value: streak };
    shader.uniforms.uWnGrime = { value: grime };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWNPos;\nvarying vec3 vWNorm;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 wnWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wnWp = instanceMatrix * wnWp;
#endif
vWNPos = (modelMatrix * wnWp).xyz;
vWNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    const fn = `
float wnHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wnNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wnHash(i), wnHash(i + vec2(1.0, 0.0)), f.x),
    mix(wnHash(i + vec2(0.0, 1.0)), wnHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float wnFbm(vec2 p){
  float a = 0.55 * wnNoise(p);
  p = p * 2.07 + vec2(13.1, 7.7);
  return a + 0.45 * wnNoise(p);
}`;
    const body = mode === 'ground'
      ? `
  float gBig = wnFbm(vWNPos.xz * 0.075) - 0.5;
  float gMid = wnNoise(vWNPos.xz * 0.36) - 0.5;
  float gMod = clamp(1.0 + gBig * uWnMacro * 2.1 + gMid * uWnMacro * 0.9, 0.78, 1.14);
  diffuseColor.rgb *= gMod;`
      : `
  float isWall = 1.0 - smoothstep(0.32, 0.62, abs(vWNorm.y));
  vec2 wUv = vec2(vWNPos.x + vWNPos.z, vWNPos.y);
  // 大範圍深淺不均（消除白色積木感）
  float wBig = wnFbm(wUv * 0.13) - 0.5;
  float wMod = 1.0 + wBig * uWnMacro * 1.9;
  // 垂直雨痕（依實際樓高 3.6 公尺分層，對齊各樓層女兒牆與窗台下緣）
  float sBand = wnFbm(vec2(wUv.x * 0.92, wUv.y * 0.14));
  float sThin = wnNoise(vec2(wUv.x * 2.6, wUv.y * 0.22));
  float lf = fract(vWNPos.y / 3.6), underLedge = smoothstep(0.15, 0.9, lf) * (1.0 - smoothstep(0.9, 1.0, lf));
  float rainStreak = smoothstep(0.46, 0.88, sBand * 0.7 + sThin * 0.3) * (0.25 + 0.75 * underLedge) * isWall;
  wMod *= (1.0 - rainStreak * uWnStreak);
  // 牆腳 0.55 m 地面泥塵髒污（地下室 y < -0.2 不套用）
  float baseH = smoothstep(0.58, 0.0, vWNPos.y) * smoothstep(-0.25, -0.02, vWNPos.y) * isWall;
  float baseNoise = 0.65 + 0.35 * wnNoise(vec2(wUv.x * 1.4, vWNPos.y * 2.0));
  vec3 grimeTint = mix(vec3(1.0), vec3(0.76, 0.73, 0.68), baseH * baseNoise * uWnGrime);
  diffuseColor.rgb *= clamp(wMod, 0.74, 1.1) * grimeTint;`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWNPos;\nvarying vec3 vWNorm;\nuniform float uWnMacro, uWnStreak, uWnGrime;\n${fn}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${body}`);
  };
  return mat;
}
export function makeMaterials() {
  const M = {}, night = [], std = o => new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, ...o });
  // 同一種立面橫向排四格不同的樣子（窗簾、教室內景、公告欄），牆面依序取用，長走廊才不會每格都一樣
  const VARY = { c: 4, w: 4, H: 4, M: 4, L: 4, n: 4, s: 2, h: 2, G: 2, W: 2, D: 2, e: 2, d: 2, B: 1, p: 1, g: 2, k: 2, j: 4, J: 2 };
  const facade = (key, w = 256, h = 256, ...arg) => {
    const glassy = 'gkeDGjW'.includes(key[0]), N = LOW ? Math.min(2, VARY[key] ?? 1) : VARY[key] ?? 1, rep = t => { t.repeat.set(1 / N, 1); return t; };
    const draw = k0 => { const lit = [], c = cv(w * HD * N, h * HD, g => { g.scale(HD, HD); for (let k = 0; k < N; k++) { CURT = [.16, .5, .3, .72][(k + k0) % 4]; g.save(); g.translate(k * w, 0); g.beginPath(); g.rect(0, 0, w, h); g.clip(); for (const q of FACADES[key[0]](g, w, h, ...arg)) lit.push([q[0] + k * w, ...q.slice(1)]); weather(g, w, h, key[0]); g.restore(); } }); CURT = .3; return [c, lit]; };
    const sheet = (bg, fg, lit, blur, srgb = true) => { const t = tex(cv(w * N, h, g => { g.fillStyle = bg; g.fillRect(0, 0, w * N, h); if (blur) g.filter = 'blur(3px)'; g.fillStyle = fg; for (const r of lit) g.fillRect(...r); g.filter = 'none'; })); if (!srgb) t.colorSpace = THREE.NoColorSpace; return rep(t); };
    const [a, lit] = draw(0), gloss = key[0] === 's'
      ? { roughness: 1, roughnessMap: sheet('#e2e2e2', '#3a3a3a', lit, false, false), metalness: .08, envMapIntensity: .85 }
      : lit.length
        ? { roughness: 1, roughnessMap: sheet('#e0e0e0', glassy ? '#141414' : '#1e1e1e', lit, false, false), ...(glassy ? { metalness: .24, envMapIntensity: 1.6 } : { envMapIntensity: 1.15 }) }
        : { roughness: .88 };
    // 切線空間法線貼圖：磚縫、窗框與百葉斜光更銳利；輸智玻璃窗帶暫關閉法線與低粗糙度以隔離反光破面
    if (!LOW && key[0] !== 's') {
      const ns = glassy ? 0.8 : 1.5;
      Object.assign(gloss, {
        normalMap: rep(relief(a, w * N, h, lit, key[0])),
        normalScale: new THREE.Vector2(ns, ns),
      });
    }
    const map = rep(tex(a)); M[key] = std({ map, ...gloss });
    M[key + '*'] = std({ map, ...gloss, emissive: 0xffffff, emissiveMap: sheet('#000', '#e8b877', lit, true), emissiveIntensity: 0 }); night.push(M[key + '*']);
  };
  for (const k of 'cwsnhHLGgkBDedpjJWM') facade(k);
  seeThrough(M.c); seeThrough(M['c*']);
  M.mjglass = M.j; M['mjglass*'] = M['j*'];
  M.mjtopwin = M.J; M['mjtopwin*'] = M['J*'];
  M.mywide = M.W; M['mywide*'] = M['W*'];
  M.mhwin = M.M; M['mhwin*'] = M['M*'];
  facade('a', 256, 576); facade('ac', 256, 576, true); facade('ad', 256, 576, false, true); facade('m', 256, 576);
  const grain = (c, a = .05, s = 256, n = 2500, z = 2) => tex(cv(s, s, g => noise(g, s, s, c, a, n, z)));
  const rmap = (baseHex, amt = .12, s = 128) => {
    const t = tex(cv(s, s, g => {
      // 細碎均勻微顆粒粗糙度，不畫大型橢圓避免重複斑塊
      noise(g, s, s, baseHex, amt, 3600, 2);
      noise(g, s, s, baseHex, amt * 0.55, 1400, 1);
    }));
    t.colorSpace = THREE.NoColorSpace;
    return t;
  };
  Object.assign(M, {
    white: std({ map: grain('#f3f3f0', .035), roughness: 1, roughnessMap: rmap('#c8c8c8', .1) }), gray: std({ map: tex(cv(256, 256, g => { noise(g, 256, 256, '#9c9b95', .16, 9000, 2); noise(g, 256, 256, '#a8a7a1', .12, 4500, 1); g.fillStyle = 'rgba(42,40,36,.22)'; for (let y = 0; y < 256; y += 64) g.fillRect(0, y, 256, 2); stain(g, 256, 256); })), roughness: 1, roughnessMap: rmap('#dfdfdf', .18) }), tan: std({ map: grain('#bfb5a2', .06), roughness: 1, roughnessMap: rmap('#dcdcdc', .14) }), concrete: std({ map: tex(cv(256, 256, g => { noise(g, 256, 256, '#b1aca2', .08, 3000, 3); stain(g, 256, 256); })), roughness: 1, roughnessMap: rmap('#d6d6d6', .16) }),
    aged: std({ map: tex(cv(512, 512, g => { noise(g, 512, 512, '#e9e6dc', .05, 5000, 3); for (let i = 0; i < 90; i++) { const x = R() * 512, L = 60 + R() * 300, gr = g.createLinearGradient(0, 0, 0, L); gr.addColorStop(0, `rgba(96,90,76,${.05 + R() * .1})`); gr.addColorStop(1, 'rgba(96,90,76,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + R() * 9, L); } })), roughness: 1, roughnessMap: rmap('#dadada', .18) }),
    acface: std({ map: tex(cv(128, 96, g => { g.fillStyle = '#dcdcd6'; g.fillRect(0, 0, 128, 96); g.fillStyle = '#5d6262'; g.beginPath(); g.arc(50, 48, 36, 0, 7); g.fill(); g.strokeStyle = '#c9cbc6'; g.lineWidth = 2.5; for (let r = 8; r < 36; r += 7) { g.beginPath(); g.arc(50, 48, r, 0, 7); g.stroke(); } g.fillStyle = '#c4c5bf'; g.fillRect(96, 10, 24, 76); })), roughness: .62, metalness: .15 }),
    neutral: std({ map: grain('#dddcd8', .04), roughness: 1, roughnessMap: rmap('#d8d8d8', .12) }), darkglass: std({ color: 0x1c2831, roughness: .09, metalness: .28, envMapIntensity: 1.7 }), elevglass: new THREE.MeshStandardMaterial({ color: 0x768995, transparent: true, opacity: .74, roughness: .14, metalness: .28, envMapIntensity: 1.6 }), mcliftglass: new THREE.MeshStandardMaterial({ color: 0x93aebc, transparent: true, opacity: .34, roughness: .12, metalness: .24, envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide }), slabUnder: std({ color: 0xd4d3ce }), floor: std({ map: tex(cv(256, 256, g => { noise(g, 256, 256, '#a9aca9', .06, 1500); g.strokeStyle = 'rgba(60,60,60,.25)'; for (let i = 0; i <= 4; i++) { g.strokeRect(i * 64, -1, 64, 258); g.strokeRect(-1, i * 64, 258, 64); } })), roughness: 1, roughnessMap: rmap('#cccccc', .16) }),
    roof: std({ map: grain('#b9bcbc', .06), roughness: 1, roughnessMap: rmap('#dddddd', .15) }), roofdark: std({ color: 0x2c3338, roughness: .55, metalness: .15 }), rooflight: std({ map: tex(cv(128, 128, g => { g.fillStyle = '#e4e6e5'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(0,0,0,.09)'; for (let i = 0; i < 128; i += 16) g.fillRect(i, 0, 3, 128); })), roughness: .42, metalness: .12 }),
    metalroof: std({ roughness: .38, metalness: .48, envMapIntensity: 1.35, map: tex(cv(256, 256, g => { g.fillStyle = '#66848d'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 256; i += 16) { g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(i, 0, 2, 256); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(i + 2, 0, 2, 256); } })), side: THREE.DoubleSide }),
    carwhite: std({ color: 0xe9ebec, roughness: .22, metalness: .25, envMapIntensity: 1.3 }), cargray: std({ color: 0x7e858b, roughness: .22, metalness: .35, envMapIntensity: 1.3 }), cardark: std({ color: 0x2b3036, roughness: .22, metalness: .35, envMapIntensity: 1.3 }),
    greendeck: std({ color: 0x6d9270, roughness: .9 }), pvpanel: std({ roughness: .16, metalness: .35, envMapIntensity: 1.5, map: tex(cv(128, 128, g => { g.fillStyle = '#c4ccd3'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#1d2f4d'; for (let y = 0; y < 2; y++) for (let x = 0; x < 3; x++) g.fillRect(x * 42.6 + 2, y * 64 + 2, 39, 60); })) }),
    siding: std({ roughness: .5, map: tex(cv(256, 256, g => { g.fillStyle = '#5d6f87'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 256; i += 16) { g.fillStyle = 'rgba(12,18,30,.38)'; g.fillRect(i, 0, 3, 256); g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(i + 3, 0, 3, 256); } stain(g, 256, 256); })) }),
    slate: std({ map: tex(cv(128, 128, g => { g.fillStyle = '#47535f'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 128; i += 12) g.fillRect(i, 0, 3, 128); })), side: THREE.DoubleSide }),
    tile: std({ color: 0x6f7780, side: THREE.DoubleSide }), wood: std({ color: 0x7a2f22 }), brick: std({ map: tex(cv(256, 256, g => brick(g, 256, 256))), roughness: 1, roughnessMap: rmap('#dcdcdc', .14) }),
    metal: std({ color: 0xc9ced0, roughness: .28, metalness: .72, envMapIntensity: 1.4 }), red: std({ color: 0xb3201f }), blue: std({ color: 0x2b6cc4 }), bluelt: std({ color: 0x3f9ac4 }), redfloor: std({ color: 0x9a4b38, roughness: .85 }), solar: std({ color: 0x1c2c4f, roughness: .18, metalness: .48, envMapIntensity: 1.5 }), bus: std({ color: 0x3a93b8, roughness: .32, metalness: .2 }), bustop: std({ color: 0x6fc7a8, roughness: .35 }), black: std({ color: 0x1a1c1e, roughness: .5 }), green: std({ color: 0x3f7d57 }), yellow: std({ color: 0xe8b62c }),
    pooltile: std({ roughness: .5, map: tex(cv(128, 128, g => { g.fillStyle = '#e8f3f6'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = `hsl(${196 + R() * 8} ${48 + R() * 16}% ${58 + R() * 10}%)`; g.fillRect(x * 16 + 1, y * 16 + 1, 14, 14); } })) }),
    woodtone: std({ color: 0xb58a5e, roughness: .75 }), bluetone: std({ color: 0x8fa9bd, roughness: .8 }),
    whitebrick: std({ roughness: .8, map: tex(cv(256, 256, g => { g.fillStyle = '#b9b9b4'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 16; y++) for (let x = -1; x < 5; x++) { const v = 222 + R() * 18 | 0; g.fillStyle = `rgb(${v},${v},${v - 4})`; g.fillRect(x * 64 + (y % 2) * 32 + 1, y * 16 + 1, 62, 14); } })) }),
    lattice: std({ roughness: .45, map: tex(cv(256, 512, g => { g.fillStyle = '#6e2417'; g.fillRect(0, 0, 256, 512); for (const x0 of [6, 130]) { g.fillStyle = '#8f3520'; g.fillRect(x0, 6, 120, 500); g.fillStyle = '#74291a'; g.fillRect(x0 + 12, 350, 96, 144); g.fillStyle = '#9a3d26'; g.fillRect(x0 + 20, 360, 80, 124); g.fillStyle = '#2a1512'; g.fillRect(x0 + 12, 18, 96, 110); g.fillRect(x0 + 12, 142, 96, 192); g.fillStyle = '#9a3d26'; for (let k = 0; k < 9; k++) g.fillRect(x0 + 14 + k * 11, 142, 6, 192); for (let k = 0; k < 6; k++) { g.fillRect(x0 + 12 + k * 18, 18, 5, 110); g.fillRect(x0 + 12, 24 + k * 18, 96, 5); } } })) }),
    redwood: std({ color: 0x8a2a1a, roughness: .35 }), darkwood: std({ color: 0x2a211d, roughness: .7 }), pottery: std({ color: 0xb4623d, roughness: .85 }), yellow: std({ color: 0xe9c21f, roughness: .6 }),
    mosaic: std({ roughness: .4, map: tex(cv(128, 128, g => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = `hsl(${222 + R() * 22} ${34 + R() * 20}% ${38 + R() * 24}%)`; g.fillRect(x * 8, y * 8, 7, 7); } })) }),
    creamtile: std({ roughness: .45, map: tex(cv(128, 128, g => { g.fillStyle = '#c9bb9c'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = `hsl(42 ${38 + R() * 8}% ${80 + R() * 5}%)`; g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30); } })) }),
    mural: std({ roughness: .6, map: tex(cv(512, 384, g => { g.fillStyle = '#d9c391'; g.fillRect(0, 0, 512, 384); g.fillStyle = '#1f1c1a'; const leaf = (x, y, l, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * .5, -l * .22, l, 0); g.quadraticCurveTo(l * .5, l * .12, 0, 0); g.fill(); g.restore(); }; for (const [x, y] of [[90, 90], [410, 110], [120, 320], [390, 300]]) for (let k = 0; k < 7; k++) leaf(x, y, 60 + R() * 50, k * .9 + R() * .3); for (const [x, y, a] of [[250, 120, -.5], [230, 220, .4], [300, 280, -.2]]) { leaf(x - 60, y, 130, a); leaf(x, y - 6, 36, a - 1.5); leaf(x - 58, y, 36, a + 2.5); } }), false) }),
    mosaicart: std({ roughness: .5, map: tex(cv(1024, 96, g => { g.fillStyle = '#dfe3e2'; g.fillRect(0, 0, 1024, 96); const c = ['#6fa9c9', '#c98f6a', '#8d9aa0', '#e6d3b3', '#4f7f9c', '#b7c9c4']; for (let k = 0; k < 46; k++) { g.fillStyle = c[k % 6]; g.beginPath(); g.ellipse(R() * 1024, R() * 96, 18 + R() * 55, 8 + R() * 26, R() * 3, 0, 6.3); g.fill(); } g.fillStyle = 'rgba(255,255,255,.35)'; for (let x = 0; x < 1024; x += 8) g.fillRect(x, 0, 1, 96); for (let y = 0; y < 96; y += 8) g.fillRect(0, y, 1024, 1); }), false) }),
    darktile: std({ color: 0x243a78, roughness: .3 }),
    railpaint: std({ color: 0xe9ecec, roughness: .32, metalness: .15 }), stagefloor: std({ roughness: .8, map: tex(cv(256, 256, g => { noise(g, 256, 256, '#b9b7b0', .07, 4000, 2); stain(g, 256, 256); g.strokeStyle = 'rgba(70,66,60,.45)'; g.lineWidth = 2; g.strokeRect(1, 1, 254, 254); })) }),
    gatestone: std({ color: 0x5f3a36, roughness: .45 }), gateblue: std({ color: 0x2f7fc0, roughness: .6 }),
    bluesign: std({ color: 0x1d4f91, roughness: .6 }),
    poolwater: std({ color: 0x39a9d6, roughness: .12, metalness: .1, emissive: 0x0b4a66, emissiveIntensity: .35 }),
    terrace: std({ map: tex(cv(256, 128, g => { g.fillStyle = '#5d564b'; g.fillRect(0, 0, 256, 128); for (let y = 0; y < 3; y++) for (let x = -1; x < 5; x++) { const v = 128 + R() * 46 | 0; g.fillStyle = `rgb(${v},${v - 9},${v - 24})`; g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 43 + 2, 60, 39); } for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(30,28,20,${R() * .22})`; g.fillRect(R() * 256, R() * 128, 3, 2); } })), roughness: .95 }),
    darkstone: std({ map: tex(cv(256, 256, g => {
      noise(g, 256, 256, '#58514a', .12, 4200, 2);
      // 深色石材板分割線（對照圖 07 明遠大樓底部兩層）
      g.fillStyle = 'rgba(18,16,14,.52)';
      for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 2.2);
      for (let r = 0; r < 8; r++) for (let x = (r % 2) * 32; x < 256; x += 64) g.fillRect(x, r * 32, 2, 32);
    })), roughness: .6 }),
    myfin: std({ map: grain('#989da1', .05, 128, 1200), roughness: .62, metalness: .1 }),
    mytower: std({ map: tex(cv(256, 128, g => {
      noise(g, 256, 128, '#dcd4c2', .045, 2200, 2);
      g.fillStyle = '#474c52'; g.fillRect(0, 0, 256, 8);
      g.fillStyle = 'rgba(40,36,30,.22)'; g.fillRect(0, 8, 256, 5);
      // 屋頂層上方整排小方窗（對照圖 07）
      for (let x = 14; x < 248; x += 42) {
        g.fillStyle = '#2d3740'; g.fillRect(x, 26, 24, 24);
        g.fillStyle = '#4d6f80'; g.fillRect(x + 3, 29, 18, 18);
        g.fillStyle = '#8b9196'; g.fillRect(x + 11, 29, 2, 18);
      }
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 114, 256, 14);
    })), roughness: .78 }), granite: std({ map: grain('#c3beb4', .16, 256, 6000) }), ceillight: std({ color: 0xffffff, emissive: 0xf4f7ff, emissiveIntensity: .9 }), redtile: std({ map: tex(cv(128, 128, g => { g.fillStyle = '#b4543f'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = `rgba(${x % 2 ? '60,15,10' : '255,190,160'},.12)`; g.fillRect(x * 16, y * 16, 15, 14); } })), roughness: .8, side: THREE.DoubleSide }), greenglass: new THREE.MeshStandardMaterial({ color: 0x4fae97, transparent: true, opacity: .55, roughness: .2, depthWrite: false, side: THREE.DoubleSide }), glassrail: new THREE.MeshStandardMaterial({ color: 0x8fc0bc, transparent: true, opacity: .42, roughness: .15, depthWrite: false }),
    mdtealglass: new THREE.MeshStandardMaterial({ color: 0x3b9e8d, transparent: true, opacity: .62, roughness: .16, metalness: .15, envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide }),
    mdgblock: new THREE.MeshStandardMaterial({
      map: tex(cv(128, 128, g => {
        // 明道樓圓樓與走廊交接處弧形玻璃磚牆（對照圖 02）
        g.fillStyle = '#eef2f3'; g.fillRect(0, 0, 128, 128);
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const gr = g.createLinearGradient(x * 16, y * 16, x * 16 + 14, y * 16 + 14);
          gr.addColorStop(0, '#cfe2e8'); gr.addColorStop(.5, '#a8c6cf'); gr.addColorStop(1, '#dcebef');
          g.fillStyle = gr; g.fillRect(x * 16 + 1.5, y * 16 + 1.5, 13, 13);
        }
      })),
      transparent: true, opacity: .88, roughness: .22, metalness: .12, envMapIntensity: 1.4, side: THREE.DoubleSide,
    }),
    clearglass: new THREE.MeshStandardMaterial({ color: 0xbcd4dc, transparent: true, opacity: .2, roughness: .05, metalness: .2, depthWrite: false, side: THREE.DoubleSide }),
    awning: new THREE.MeshStandardMaterial({ color: 0xc678b4, transparent: true, opacity: .62, roughness: .4, depthWrite: false, side: THREE.DoubleSide }),
    hedge: std({ map: tex(cv(256, 256, g => { g.fillStyle = '#2f5a26'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { g.fillStyle = `hsl(${85 + R() * 30} ${35 + R() * 25}% ${16 + R() * 26}%)`; g.fillRect(R() * 256, R() * 256, 5, 4); } })) }),
    mjgray: std({ map: tex(cv(256, 256, g => { noise(g, 256, 256, '#8b8e90', .07, 3600, 2); stain(g, 256, 256); })), roughness: 1, roughnessMap: rmap('#d6d6d6', .14) }),
    mjblue: std({ map: grain('#224b9c', .045, 256, 2000), roughness: .72, metalness: .04 }),
    mjstone: std({ map: tex(cv(256, 256, g => {
      noise(g, 256, 256, '#c6c9cb', .05, 4200, 2);
      // 淺灰花崗石板材水平與錯縫垂直分割線（對照圖 06 明謹大樓石柱）
      g.fillStyle = 'rgba(58,62,68,.42)';
      for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 2.2);
      for (let r = 0; r < 8; r++) for (let x = (r % 2) * 32; x < 256; x += 64) g.fillRect(x, r * 32, 2, 32);
      g.fillStyle = 'rgba(255,255,255,.2)';
      for (let y = 2; y < 256; y += 32) g.fillRect(0, y, 256, 1.5);
    })), roughness: .64, metalness: .05 }),
    mrbbrick: std({ map: tex(cv(256, 256, g => {
      // 明仁樓右側垂直量體（對照圖 05）：灰褐色小磚，每層淺色橫線由幾何結構加飾
      g.fillStyle = '#736c64'; g.fillRect(0, 0, 256, 256);
      for (let y = 0, r = 0; y < 256; y += 8, r++) for (let x = (r % 2) * -10; x < 256; x += 20) {
        const l = 48 + R() * 10;
        g.fillStyle = `hsl(${28 + R() * 6} ${8 + R() * 6}% ${l}%)`;
        g.fillRect(x + .8, y + .8, 18.4, 6.4);
      }
      stain(g, 256, 256);
    })), roughness: .84 }),
    mhgrid: std({ map: tex(cv(128, 256, g => {
      // 明衡大樓中間直排小格玻璃窗（對照圖 10）
      g.fillStyle = '#8b867f'; g.fillRect(0, 0, 128, 256);
      g.fillStyle = '#ecece6'; g.fillRect(14, 14, 100, 228);
      for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) {
        const x = 20 + c * 30, y = 20 + r * 36;
        g.fillStyle = '#294c54'; g.fillRect(x, y, 26, 30);
        g.fillStyle = 'rgba(180,220,230,.22)'; g.fillRect(x, y, 10, 16);
      }
    })), roughness: .35, metalness: .15 }),
    lamp: std({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0 }), rail: new THREE.MeshStandardMaterial({ alphaTest: .5, side: THREE.DoubleSide, roughness: .5, map: tex(cv(128, 128, g => { g.clearRect(0, 0, 128, 128); g.fillStyle = '#2f3436'; for (let i = 0; i < 8; i++) g.fillRect(i * 16 + 5, 0, 5, 128); g.fillRect(0, 4, 128, 8); g.fillRect(0, 112, 128, 8); })) }),
  });
  M.lampGlow = M.lamp; night.push(M.lamp);
  // 套用世界座標程序化噪點（保留招牌紅、玻璃反射、水池與發光材質純淨）
  const wallLight = ['white', 's', 's*', 'p', 'p*', 'D', 'D*', 'B', 'B*', 'w', 'w*', 'n', 'n*', 'c', 'c*', 'h', 'h*', 'G', 'G*', 'W', 'W*', 'd', 'd*', 'J', 'J*'];
  const wallHeavy = ['gray', 'mjgray', 'mjstone', 'mrbbrick', 'myfin', 'mytower', 'tan', 'concrete', 'aged', 'neutral', 'H', 'H*', 'M', 'M*', 'L', 'L*', 'm', 'm*', 'stagefloor', 'terrace', 'granite', 'darkstone'];
  const wallBrick = ['brick', 'whitebrick', 'a', 'a*', 'ac', 'ac*', 'ad', 'ad*', 'creamtile'];
  for (const k of wallLight) if (M[k]) applyWorldNoise(M[k], { tag: 'wl', mode: 'wall', macro: 0.07, streak: 0.045, grime: 0.28 });
  for (const k of wallHeavy) if (M[k]) applyWorldNoise(M[k], { tag: 'wh', mode: 'wall', macro: 0.1, streak: 0.1, grime: 0.36 });
  for (const k of wallBrick) if (M[k]) applyWorldNoise(M[k], { tag: 'wb', mode: 'wall', macro: 0.09, streak: 0.06, grime: 0.26 });
  // 電腦版（!LOW）掛載真實 CC0 ambientCG 1K 攝影 PBR 貼圖（擴及室內牆、地坪、石材與屋頂；手機版完全跳過、維持原預算）
  if (!LOW) {
    applyPbr(M.white, 'tile', { repX: 1.15, repY: 1.15, useColor: true, normal: 0.72, roughness: 0.94, tint: 0xf6f5f0 });
    applyPbr(M.concrete, 'concrete', { repX: 0.75, repY: 0.75, useColor: true, normal: 0.95, roughness: 0.98, tint: 0xd9d6ce });
    applyPbr(M.neutral, 'concrete', { repX: 0.75, repY: 0.75, useColor: true, normal: 0.75, roughness: 0.95, tint: 0xe6e4de });
    applyPbr(M.aged, 'concrete', { repX: 0.65, repY: 0.65, useColor: true, normal: 0.85, roughness: 0.98, tint: 0xeae8e0 });
    applyPbr(M.brick, 'brick', { repX: 0.9, repY: 0.9, useColor: true, normal: 1.55, roughness: 0.98, tint: 0xe8cfc0 });
    // 擴充主要結構／石材／磚牆與室內壁面的攝影法線凹凸與粗糙度（保留原識別色調）
    for (const k of ['creamtile', 'floor']) applyPbr(M[k], 'tile', { repX: 0.95, repY: 0.95, useColor: false, normal: 0.82, roughness: 0.92 });
    for (const k of ['granite', 'gray', 'mjgray', 'roof', 'slabUnder', 'stagefloor', 'darkstone', 'mjstone']) {
      if (M[k]) applyPbr(M[k], 'concrete', { repX: 0.85, repY: 0.85, useColor: false, normal: 0.92, roughness: 0.96 });
    }
    for (const k of ['whitebrick', 'mrbbrick']) {
      if (M[k]) applyPbr(M[k], 'brick', { repX: 1.2, repY: 1.2, useColor: false, normal: 1.15, roughness: 0.96 });
    }
    // 明倫堂 a/ac/ad 不覆蓋整張 brick normal/roughness（保留 relief() 分區遮罩，避免彩窗、門片與白框變粗糙磚面）
  }
  return { M, night };
}

const GROUND = {
  cityblock: ['#a5a39d', .07, 3], paver: null, concrete: ['#b7b5ae', .07, 4], parking: ['#74777a', .1, 4], lane: ['#8d8e8c', .1, 4], asphalt: ['#6f7274', .13, 4], street: ['#54575b', .13, 5],
  trail: null, brick: null, grass: null, pitch: null, water: null, track: ['#1f69cf', .06, 3], courtgray: ['#b9bfc4', .05, 4], courtgreen: ['#5c9276', .05, 4],
};
export function groundMaterials() {
  const out = {}, flat = o => new THREE.MeshStandardMaterial({ roughness: .95, depthTest: false, depthWrite: false, ...o });
  for (const [k, v] of Object.entries(GROUND)) if (v) { const t = tex(cv(512, 512, g => noise(g, 512, 512, v[0], v[1], 9000, 2))); t.repeat.set(1 / v[2], 1 / v[2]); out[k] = flat({ map: t }); }
  const pav = (c, m, w, h) => tex(cv(512, 512, g => { g.fillStyle = m; g.fillRect(0, 0, 512, 512); for (let y = 0, r = 0; y < 512; y += h, r++) for (let x = (r % 2) * -w / 2; x < 512; x += w) { g.fillStyle = `hsl(${c[0] + R() * 5} ${c[1]}% ${c[2] + R() * c[3]}%)`; g.fillRect(x, y, w - 2, h - 2); } }));
  const put = (k, t, s) => { t.repeat.set(1 / s, 1 / s); out[k] = flat({ map: t }); };
  put('paver', pav([34, 12, 71, 7], '#a9a499', 64, 32), 4); put('brick', pav([12, 38, 50, 10], '#a28a7d', 32, 16), 3); put('trail', pav([22, 24, 55, 11], '#8f8170', 32, 32), 3);
  const grass = (a, b) => tex(cv(512, 512, g => { g.fillStyle = a; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 22000; i++) { g.strokeStyle = `hsl(${80 + R() * 28} ${38 + R() * 22}% ${b + R() * 20}%)`; const x = R() * 512, y = R() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + R() * 6 - 3, y - 3 - R() * 5); g.stroke(); } }));
  put('grass', grass('#55803a', 24), 5); put('pitch', grass('#5f9440', 29), 7);
  out.water = flat({ color: 0x3b8fb0, roughness: .08, metalness: .1 }); out.line = flat({ color: 0xf4f6f6 }); out.yellow = flat({ color: 0xe3b23a });
  // 地面世界座標噪點：打散鋪面、柏油與草地重複方格感；藍色跑道與球場只加極淡變化避免偏色
  const groundRough = tex(cv(256, 256, g => {
    // 細碎均勻的柏油／鋪面顆粒變化，移除會在前庭形成大淺色橢圓的 ellipse 繪製
    noise(g, 256, 256, '#dadada', .11, 9000, 2);
    noise(g, 256, 256, '#d6d6d6', .07, 4500, 1);
  }));
  groundRough.colorSpace = THREE.NoColorSpace;
  groundRough.repeat.set(1 / 4, 1 / 4);
  for (const k of ['cityblock', 'paver', 'concrete', 'parking', 'lane', 'asphalt', 'street', 'trail', 'brick', 'grass', 'pitch']) {
    if (out[k]) {
      out[k].roughness = 1;
      out[k].roughnessMap = groundRough;
      applyWorldNoise(out[k], { tag: 'gm', mode: 'ground', macro: k === 'grass' || k === 'pitch' ? 0.15 : 0.12, streak: 0, grime: 0 });
    }
  }
  for (const k of ['track', 'courtgray', 'courtgreen']) {
    if (out[k]) applyWorldNoise(out[k], { tag: 'gt', mode: 'ground', macro: 0.045, streak: 0, grime: 0 });
  }
  // 電腦版（!LOW）地面疊加真實 CC0 ambientCG 1K PBR 法線凹凸與粗糙度（壓低 envMapIntensity 消除第一校門廣場藍色塑膠反光）
  if (!LOW) {
    applyPbr(out.asphalt, 'asphalt', { repX: 0.72, repY: 0.72, useColor: false, normal: 1.05, roughness: 1.0 });
    applyPbr(out.street, 'asphalt', { repX: 0.62, repY: 0.62, useColor: false, normal: 1.0, roughness: 1.0 });
    applyPbr(out.parking, 'asphalt', { repX: 0.68, repY: 0.68, useColor: false, normal: 0.95, roughness: 1.0 });
    applyPbr(out.lane, 'asphalt', { repX: 0.75, repY: 0.75, useColor: false, normal: 0.95, roughness: 1.0 });
    applyPbr(out.grass, 'grass', { repX: 0.65, repY: 0.65, useColor: false, normal: 1.25, roughness: 1.0 });
    applyPbr(out.pitch, 'grass', { repX: 0.55, repY: 0.55, useColor: false, normal: 1.1, roughness: 1.0 });
    applyPbr(out.concrete, 'concrete', { repX: 0.58, repY: 0.58, useColor: true, normal: 0.95, roughness: 1.0, tint: 0xd9d6ce });
    applyPbr(out.paver, 'tile', { repX: 0.72, repY: 0.72, useColor: false, normal: 0.85, roughness: 1.0 });
    applyPbr(out.brick, 'brick', { repX: 0.78, repY: 0.78, useColor: true, normal: 1.35, roughness: 1.0, tint: 0xdabcae });
    for (const k of ['cityblock', 'paver', 'concrete', 'parking', 'lane', 'asphalt', 'street', 'trail', 'brick', 'grass', 'pitch']) {
      if (out[k]) out[k].envMapIntensity = 0.16;
    }
  }
  return out;
}

export function courtTexture(t) {
  const [L, W, a, b, line] = { 'basketball-new': [28, 15, '#2f66c9', '#c23b32', '#fff'], 'basketball-old': [28, 15, '#2f56a8', '#8f9aa6', '#fff'], 'basketball-green': [28, 15, '#5c9276', '#a5404b', '#e9efe9'], volleyball: [18, 9, '#2f66c9', '#c23b32', '#fff'], badminton: [13.4, 6.1, '#2f66c9', '#2f66c9', '#fff'] }[t], k = 36;
  return tex(cv(L * k, W * k, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = line; g.lineWidth = 3; const C = h / 2;
    if (t[1] === 'a' && t.startsWith('bas')) for (const s of [0, 1]) { g.save(); if (s) { g.translate(w, 0); g.scale(-1, 1); } g.fillStyle = b; g.fillRect(0, C - 2.45 * k, 5.8 * k, 4.9 * k); g.strokeRect(0, C - 2.45 * k, 5.8 * k, 4.9 * k); g.beginPath(); g.arc(5.8 * k, C, 1.8 * k, -1.571, 1.571); g.stroke(); g.beginPath(); g.moveTo(0, C - 6.6 * k); g.lineTo(3 * k, C - 6.6 * k); g.arc(1.575 * k, C, 6.75 * k, -1.36, 1.36); g.lineTo(0, C + 6.6 * k); g.stroke(); g.restore(); }
    if (t.startsWith('bas')) { g.fillStyle = b; g.beginPath(); g.arc(w / 2, C, 1.8 * k, 0, 7); g.fill(); g.stroke(); }
    if (t === 'volleyball') { g.fillStyle = b; g.fillRect(6 * k, 0, 6 * k, h); g.strokeRect(6 * k, 0, 6 * k, h); }
    if (t === 'badminton') { g.strokeRect(0, .46 * k, w, h - .92 * k); for (const x of [.76, 4.72, 8.68, 12.64]) { g.beginPath(); g.moveTo(x * k, 0); g.lineTo(x * k, h); g.stroke(); } }
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); g.strokeRect(1.5, 1.5, w - 3, h - 3);
  }), false);
}
export function textTexture(text, { color = '#b3201f', vertical = false, font = '"LXGW WenKai TC","DFKai-SB","BiauKai","Kaiti TC",KaiTi,serif' } = {}) {
  const ch = [...text], s = 128, latin = /^[\x00-\x7f]+$/.test(text), m = document.createElement('canvas').getContext('2d'), f = latin ? 'bold 110px Georgia,"Times New Roman",serif' : `bold 116px ${font}`; m.font = f;
  const w = latin ? m.measureText(text).width + 20 : vertical ? s : ch.length * s, h = vertical ? ch.length * s : s;
  return { t: tex(cv(w, h, g => { g.font = f; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; if (latin) g.fillText(text, w / 2, h / 2); else ch.forEach((c, i) => g.fillText(c, vertical ? s / 2 : i * s + s / 2, vertical ? i * s + s / 2 : s / 2 + 4)); }), false), ratio: w / h };
}
export { cv, tex, LOW };
