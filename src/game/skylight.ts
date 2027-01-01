import * as THREE from 'three';
import type { CampusWorld } from './world/world.js';
import layout from '../data/mingdao-campus.json';

/**
 * 天空光遮蔽：載入時把校園切成小格，算每一格「看得到多少天空」，存成一張 3D 貼圖。
 * 走廊深處、門廳、天橋下的環境光因此會自然變暗，開闊處不變；手機也只多讀一次貼圖。
 * 只影響天空散射光與環境反射，不影響直射日光。
 */
const CELL = 1.25;
const LAYER = 1.2;
const X0 = -190;
const Z0 = -45;
const NX = 292;
const NZ = 266;
const NY = 34;

type Poly = [number, number][];
const inside = (x: number, z: number, p: Poly): boolean => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i];
    const b = p[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

const raster = (p: Poly, grow: number, hit: (i: number) => void): void => {
  const xs = p.map((v) => v[0]);
  const zs = p.map((v) => v[1]);
  const ix = (v: number) => (v - X0) / CELL;
  const iz = (v: number) => (v - Z0) / CELL;
  const a = Math.max(0, Math.floor(ix(Math.min(...xs)) - grow));
  const b = Math.min(NX - 1, Math.ceil(ix(Math.max(...xs)) + grow));
  const c = Math.max(0, Math.floor(iz(Math.min(...zs)) - grow));
  const d = Math.min(NZ - 1, Math.ceil(iz(Math.max(...zs)) + grow));
  for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) if (grow || inside(X0 + (x + 0.5) * CELL, Z0 + (z + 0.5) * CELL, p)) hit(z * NX + x);
};

function bake(world: CampusWorld): Uint8Array<ArrayBuffer> {
  const A = NX * NZ;
  const solid = new Uint8Array(A * NY);
  const slab = new Uint8Array(A * (NY + 1)); // 第 k 層底下有沒有樓板
  const near = new Uint8Array(A); // 建築附近才需要算，存要算到第幾層
  const mark = (p: Poly, y: number) => {
    const k = Math.round(y / LAYER);
    if (k < 1 || k > NY) return;
    raster(p, 0, (i) => (slab[k * A + i] = 1));
    raster(p, 3, (i) => (near[i] = Math.max(near[i], Math.min(NY, k + 1))));
  };
  for (const b of layout.buildings) {
    for (const pt of b.model.parts) {
      for (let l = pt.baseLevel + Math.max(pt.baseLevel ? 0 : 1, pt.voidLevels); l <= pt.baseLevel + pt.floors; l++) mark(pt.footprint as Poly, l * pt.floorHeightM);
    }
  }
  for (const w of world.walk) {
    const p = w.poly as Poly;
    const y = w.y(p[0][0], p[0][1]);
    if (y > 2.4 && (w.x1 - w.x0) * (w.z1 - w.z0) > 6) mark(p, y);
  }
  for (const c of world.colliders) {
    if (c.y1 - c.y0 < 2 || c.y1 < 2) continue;
    const k0 = Math.max(0, Math.round(c.y0 / LAYER));
    const k1 = Math.min(NY, Math.round(c.y1 / LAYER));
    raster(c.poly as Poly, 0, (i) => {
      for (let k = k0; k < k1; k++) solid[k * A + i] = 1;
    });
  }

  const rays: [number, number, number, number][] = [[0, 1, 0, 1]];
  for (const [el, n] of [[12, 8], [35, 8], [62, 4]]) {
    const e = (el * Math.PI) / 180;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      rays.push([(Math.cos(a) * Math.cos(e)) / CELL, Math.sin(e) / LAYER, (Math.sin(a) * Math.cos(e)) / CELL, 0.4 + 0.6 * Math.sin(e)]);
    }
  }
  const total = rays.reduce((s, r) => s + r[3], 0);
  const out = new Uint8Array(A * NY).fill(255);
  for (let i = 0; i < A; i++) {
    for (let k = 0; k < near[i]; k++) {
      if (solid[k * A + i]) continue;
      const x = (i % NX) + 0.5;
      const z = Math.floor(i / NX) + 0.5;
      let sum = 0;
      for (const [dx, dy, dz, w] of rays) {
        let last = k;
        let open = true;
        for (let s = 1; s <= 15; s++) {
          const px = Math.floor(x + dx * s);
          const pz = Math.floor(z + dz * s);
          const py = Math.floor(k + 0.5 + dy * s);
          if (py >= NY || px < 0 || pz < 0 || px >= NX || pz >= NZ) break;
          const c = pz * NX + px;
          if (solid[py * A + c] || (py > last && slab[py * A + c])) {
            open = false;
            break;
          }
          last = py;
        }
        if (open) sum += w;
      }
      out[k * A + i] = Math.round(Math.min(1, sum / total / 0.55) * 254);
    }
  }
  // 有天花板燈的室內走廊：白天也開著燈，不會暗到像沒電
  for (const b of layout.buildings) {
    for (const pt of b.model.parts) {
      const I = (pt as { interior?: { hall?: Poly[]; levels?: number; lights?: unknown[] } }).interior;
      if (!I?.hall || !I.lights?.length) continue;
      for (const h of I.hall) {
        raster(h, 1, (i) => {
          const top = Math.min(NY, Math.round(((pt.baseLevel + (I.levels ?? pt.floors)) * pt.floorHeightM) / LAYER));
          for (let k = Math.round((pt.baseLevel * pt.floorHeightM) / LAYER); k < top; k++) out[k * A + i] = Math.max(out[k * A + i], 118);
        });
      }
    }
  }
  // 牆體內部的格子補上旁邊的值，貼圖內插到牆面時才不會透光
  const filled = out.slice();
  for (let i = 0; i < A * NY; i++) {
    if (!solid[i]) continue;
    let s = 0;
    let n = 0;
    for (const d of [1, -1, NX, -NX, NX + 1, NX - 1, 1 - NX, -NX - 1]) {
      const j = i + d;
      if (j < 0 || j >= A * NY || solid[j]) continue;
      s += out[j];
      n++;
    }
    if (n) filled[i] = s / n;
  }
  return filled;
}

let patched = false;
function patchChunk(): void {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  C.lights_pars_begin += `
#ifdef USE_SKYVIS
uniform highp sampler3D uSkyVis;
float skyVisibility( const in vec3 viewPos, const in vec3 viewNormal ) {
  mat3 toWorld = transpose( mat3( viewMatrix ) );
  vec3 wp = cameraPosition + toWorld * viewPos + toWorld * viewNormal * .62;
  float v = texture( uSkyVis, ( ( wp - vec3( ${X0}., 0., ${Z0}. ) ) / vec3( ${(NX * CELL).toFixed(3)}, ${(NY * LAYER).toFixed(3)}, ${(NZ * CELL).toFixed(3)} ) ).xzy ).r;
  v = mix( .4, 1., v * ( 1.55 - .55 * v ) );
  return mix( 1., v, smoothstep( -.9, -.3, wp.y ) );
}
#endif
`;
  C.aomap_fragment += `
#ifdef USE_SKYVIS
  float skyVis = skyVisibility( - vViewPosition, geometryNormal );
  // 被遮住的地方主要是牆面與地面反彈的光，不是藍天直射，色調偏中性
  float ambLum = dot( reflectedLight.indirectDiffuse, vec3( .2126, .7152, .0722 ) ), albLum = max( dot( material.diffuseColor, vec3( .2126, .7152, .0722 ) ), .001 );
  reflectedLight.indirectDiffuse = mix( material.diffuseColor * ( ambLum / albLum ) * vec3( 1.02, 1., .965 ), reflectedLight.indirectDiffuse, .55 * smoothstep( .55, 1., skyVis ) ) * skyVis;
  reflectedLight.indirectSpecular *= skyVis;
#endif
`;
}

export function applySkylight(scene: THREE.Scene, world: CampusWorld): void {
  patchChunk();
  const tex = new THREE.Data3DTexture(bake(world), NX, NZ, NY);
  tex.format = THREE.RedFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  const uniform = { value: tex };
  const done = new Set<THREE.Material>();
  scene.traverse((o) => {
    const mats = (o as THREE.Mesh).material;
    if (!mats) return;
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      if (!(m instanceof THREE.MeshStandardMaterial) || done.has(m)) continue;
      done.add(m);
      const inner = m.onBeforeCompile.bind(m);
      const key = m.customProgramCacheKey();
      m.defines = { ...m.defines, USE_SKYVIS: '' };
      m.onBeforeCompile = (shader, renderer) => {
        inner(shader, renderer);
        shader.uniforms.uSkyVis = uniform;
      };
      m.customProgramCacheKey = () => `sky-${key}`;
      m.needsUpdate = true;
    }
  });
}
