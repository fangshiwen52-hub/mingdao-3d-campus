import * as THREE from 'three';

/** 人物外形：用距離場描述身體、衣服與頭髮，再轉成一整塊會跟著骨架彎曲的網格，關節處才不會像積木接起來 */

type V3 = [number, number, number];
type Field = (x: number, y: number, z: number) => number;
type Weigh = (x: number, y: number, z: number) => Array<[number, number]>;

/** 骨頭編號，順序要和 character.ts 建立骨架時一致 */
export const BONE = { body: 0, torso: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12 } as const;

export const REST = { hip: 0.86, thigh: 0.41, shin: 0.37, hipX: 0.088, shoulderX: 0.15, shoulderY: 1.32, upperArm: 0.275, armTilt: 0.18, neck: 1.43 } as const;

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const smin = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
};
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const ell = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
  const a = (x - cx) / rx;
  const b = (y - cy) / ry;
  const c = (z - cz) / rz;
  const k0 = Math.sqrt(a * a + b * b + c * c);
  const k1 = Math.sqrt((a * a) / (rx * rx) + (b * b) / (ry * ry) + (c * c) / (rz * rz));
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
const limb = (x: number, y: number, z: number, a: V3, b: V3, ra: number, rb: number) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (ra + (rb - ra) * t);
};
const hash = (i: number, j: number, k: number) => {
  const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x: number, y: number, z: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - i);
  const v = f(y - j);
  const w = f(z - k);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const at = (c: number) => mix(mix(hash(i, j, c), hash(i + 1, j, c), u), mix(hash(i, j + 1, c), hash(i + 1, j + 1, c), u), v);
  return mix(at(k), at(k + 1), w) * 2 - 1;
};

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  bone: number[] = [];
  weight: number[] = [];
  index: number[] = [];

  private vertex(p: V3, n: V3, c: THREE.Color, w: Array<[number, number]>) {
    this.pos.push(...p);
    this.nor.push(...n);
    this.col.push(c.r, c.g, c.b);
    const total = w.reduce((s, q) => s + q[1], 0) || 1;
    for (let k = 0; k < 4; k++) {
      this.bone.push(w[k]?.[0] ?? 0);
      this.weight.push((w[k]?.[1] ?? 0) / total);
    }
  }

  /** surface nets：每個跨過表面的格子放一個點，再沿梯度貼回表面 */
  field(f: Field, lo: V3, hi: V3, h: number, tint: string | ((x: number, y: number, z: number) => THREE.Color), weigh: Weigh) {
    const n = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / h) + 1);
    const [nx, ny, nz] = n;
    const val = new Float32Array(nx * ny * nz);
    for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) val[q] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
    const id = new Int32Array(nx * ny * nz).fill(-1);
    const step = [1, nx, nx * ny];
    const flat = typeof tint === 'string' ? new THREE.Color(tint) : null;
    const e = 0.003;
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const q = i + j * nx + k * nx * ny;
          let count = 0;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          for (let c = 0; c < 8; c++) {
            const A = val[q + (c & 1) + ((c >> 1) & 1) * nx + ((c >> 2) & 1) * nx * ny];
            for (let a = 0; a < 3; a++) {
              if ((c >> a) & 1) continue;
              const d = c | (1 << a);
              const B = val[q + (d & 1) + ((d >> 1) & 1) * nx + ((d >> 2) & 1) * nx * ny];
              if (A < 0 === B < 0) continue;
              const t = A / (A - B);
              sx += (c & 1) + (a === 0 ? t : 0);
              sy += ((c >> 1) & 1) + (a === 1 ? t : 0);
              sz += ((c >> 2) & 1) + (a === 2 ? t : 0);
              count++;
            }
          }
          if (!count) continue;
          let x = lo[0] + (i + sx / count) * h;
          let y = lo[1] + (j + sy / count) * h;
          let z = lo[2] + (k + sz / count) * h;
          let g: V3 = [0, 1, 0];
          for (let it = 0; it < 2; it++) {
            const gx = f(x + e, y, z) - f(x - e, y, z);
            const gy = f(x, y + e, z) - f(x, y - e, z);
            const gz = f(x, y, z + e) - f(x, y, z - e);
            const L = Math.hypot(gx, gy, gz) || 1;
            g = [gx / L, gy / L, gz / L];
            if (it) break;
            const d = clamp(f(x, y, z), -h * 0.5, h * 0.5);
            x -= g[0] * d;
            y -= g[1] * d;
            z -= g[2] * d;
          }
          id[q] = this.pos.length / 3;
          this.vertex([x, y, z], g, flat ?? (tint as (x: number, y: number, z: number) => THREE.Color)(x, y, z), weigh(x, y, z));
        }
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const q = i + j * nx + k * nx * ny;
          for (let a = 0; a < 3; a++) {
            const inA = val[q] < 0;
            if (inA === val[q + step[a]] < 0) continue;
            const u = step[(a + 1) % 3];
            const v = step[(a + 2) % 3];
            const [p0, p1, p2, p3] = [id[q - u - v], id[q - v], id[q], id[q - u]];
            if (p0 < 0 || p1 < 0 || p2 < 0 || p3 < 0) continue;
            if (inA) this.index.push(p0, p1, p2, p0, p2, p3);
            else this.index.push(p0, p2, p1, p0, p3, p2);
          }
        }
  }

  /** 一般幾何，整塊跟著同一根骨頭 */
  rigid(geo: THREE.BufferGeometry, color: string, bone: number) {
    const base = this.pos.length / 3;
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) this.vertex([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], c, [[bone, 1]]);
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.index.push(base + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(base + i);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bone, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weight, 4));
    g.setIndex(this.index);
    return g;
  }
}

const { hip, thigh, shin, hipX, shoulderX, shoulderY, upperArm, armTilt } = REST;
const knee = hip - thigh;
const ankle = knee - shin;
/** 沿手臂方向，從肩關節往下 t 公尺的點 */
const onArm = (s: number, t: number, z = 0): V3 => [s * (shoulderX + Math.sin(armTilt) * t), shoulderY - Math.cos(armTilt) * t, z];
const alongArm = (s: number, x: number, y: number) => (x * s - shoulderX) * Math.sin(armTilt) - (y - shoulderY) * Math.cos(armTilt);

const trunk: Field = (x, y, z) => {
  const ax = Math.abs(x);
  // 較修長自然的中學生胸腔與斜下肩膀，消除墊肩感
  let d = ell(x, y, z, 0, 1.2, 0.002, 0.142, 0.195, 0.096);
  d = smin(d, ell(x, y, z, 0, 0.99, -0.004, 0.134, 0.215, 0.093), 0.06);
  d = smin(d, limb(ax, y, z, [0, 1.39, 0.014], [shoulderX - 0.012, shoulderY - 0.022, 0.006], 0.044, 0.045), 0.055);
  d = smin(d, ell(ax, y, z, 0.058, 1.23, -0.052, 0.064, 0.068, 0.042), 0.05);
  return d;
};

/** 上衣：在身體外面一層，下襬乾淨直邊，皺褶集中在腋下和腰側 */
const shirtField: Field = (x, y, z) => {
  const s = x < 0 ? -1 : 1;
  let d = trunk(x, y, z) - 0.013;
  const r = Math.hypot(x / 1.4, z);
  const skirt = Math.max(r - 0.114 - (0.98 - y) * 0.045, Math.abs(y - 0.88) - 0.12);
  d = smin(d, skirt, 0.045);
  const t = alongArm(s, x, y);
  const sleeve = Math.max(limb(x, y, z, onArm(s, 0.01, 0.004), onArm(s, 0.23, 0.004), 0.056, 0.062), t - 0.198);
  d = smin(d, sleeve, 0.032);
  d = smax(d, 0.061 - Math.hypot(x, (y - 1.43) * 0.9, z * 1.05 - 0.004), 0.008);
  // 皺褶只集中在腋下與腰側，下襬 5 cm 漸減為 0，確保下襬筆直不呈波浪鋸齒
  const hemMask = smooth(0.805, 0.865, y);
  const sideWaist = smooth(0.085, 0.135, Math.abs(x)) * smooth(1.06, 0.88, y);
  const pit = smooth(0.12, 0.02, Math.hypot(x * s - 0.135, y - 1.23));
  const folds = hemMask * (
    noise(x * 11 + y * 8 * s, y * 22 + x * 9 * s, z * 10) * 0.0028 * sideWaist +
    noise(x * 24 - y * 16 * s, y * 10, z * 14) * 0.003 * pit
  );
  return smax(d + folds, 0.795 - y, 0.0025);
};

const shortsField: Field = (x, y, z) => {
  const s = x < 0 ? -1 : 1;
  let d = ell(x, y, z, 0, 0.84, 0.002, 0.142, 0.11, 0.096);
  const leg = Math.max(limb(x, y, z, [s * (hipX - 0.012), 0.83, 0.002], [s * (hipX + 0.012), 0.5, 0], 0.074, 0.106), 0.565 - y);
  d = smin(d, leg, 0.03);
  // 兩條褲管之間留縫
  d = smax(d, 0.006 - Math.abs(x) - Math.max(0, y - 0.74) * 0.5, 0.008);
  const folds = noise(x * 12, y * 15 + Math.abs(x) * 20, z * 12) * 0.0042 + Math.sin(Math.atan2(z, x * s - hipX) * 6 + y * 9) * 0.0032 * smooth(0.8, 0.6, y);
  return smax(d + folds, 0.57 - y, 0.005);
};

const legField = (s: number): Field => (x, y, z) => {
  const a: V3 = [s * hipX, hip, 0];
  // 移除突出膝蓋橢球，直接以大圓角平滑過渡大腿到小腿，徹底消除球狀膝蓋
  let d = limb(x, y, z, a, [s * hipX, knee + 0.01, -0.002], 0.074, 0.046);
  d = smin(d, limb(x, y, z, [s * hipX, knee, -0.002], [s * hipX, ankle, 0.008], 0.044, 0.031), 0.055);
  d = smin(d, ell(x, y, z, s * hipX, knee - 0.125, 0.016, 0.042, 0.115, 0.042), 0.042); // 平順小腿肚
  return d;
};

const armField = (s: number): Field => (x, y, z) => {
  const elbow = onArm(s, upperArm);
  let d = limb(x, y, z, onArm(s, 0.08), elbow, 0.045, 0.036);
  d = smin(d, limb(x, y, z, elbow, onArm(s, upperArm + 0.225), 0.036, 0.023), 0.02);
  d = smin(d, limb(x, y, z, onArm(s, upperArm + 0.035), onArm(s, upperArm + 0.11), 0.039, 0.034), 0.02);
  return d;
};

/** 手掌加微彎的手指 */
const handField = (s: number): Field => (x, y, z) => {
  const t0 = upperArm + 0.21;
  const at = (t: number, side: number, out: number): V3 => {
    const p = onArm(s, t0 + t, side);
    return [p[0] + s * out, p[1], p[2]];
  };
  let d = limb(x, y, z, at(0, 0, 0), at(0.03, 0, 0), 0.0225, 0.021);
  for (let k = 0; k < 4; k++) {
    const side = (k - 1.5) * 0.0165;
    const len = [0.072, 0.083, 0.08, 0.064][3 - k];
    d = smin(d, limb(x, y, z, at(0.022, side * 0.85, 0), at(0.072, side, 0.001), 0.0115, 0.0098), 0.007);
    d = Math.min(d, limb(x, y, z, at(0.07, side, 0.001), at(0.07 + len * 0.55, side * 0.95, -0.013), 0.0092, 0.0072));
  }
  return smin(d, limb(x, y, z, at(0.02, -0.018, -0.004), at(0.072, -0.042, -0.014), 0.0115, 0.0082), 0.008);
};

const shoeField = (s: number): Field => (x, y, z) => {
  const cx = s * (hipX + 0.004);
  let d = ell(x, y, z, cx, 0.045, -0.1, 0.046, 0.04, 0.085);
  d = smin(d, ell(x, y, z, cx, 0.055, 0.005, 0.04, 0.052, 0.058), 0.05);
  d = smin(d, limb(x, y, z, [cx, 0.085, 0.008], [cx, 0.065, -0.05], 0.036, 0.034), 0.02);
  return smax(smax(d, 0.022 - y, 0.004), y - 0.108, 0.006);
};
const soleField = (s: number): Field => (x, y, z) => {
  const cx = s * (hipX + 0.004);
  const d = smin(Math.hypot((x - cx) * 1.05, (z + 0.112) * 0.72) - 0.049, Math.hypot(x - cx, (z - 0.012) * 0.8) - 0.041, 0.05);
  return smax(d, Math.abs(y - 0.0155) - 0.0155, 0.006);
};

/** 頭：13–17 歲學生平順圓潤輪廓（平順額頭、飽滿臉頰、柔和下巴、微揚嘴角與較細頸部）。通用造型，不對應任何真人 */
const HY = 1.58;
const headField: Field = (x, y0, z) => {
  const y = y0 - HY;
  const ax = Math.abs(x);
  // 平順顱骨與額頭（拿掉容易造成太陽穴凸塊的眉骨硬塊）
  let d = ell(x, y, z, 0, 0.035, 0.012, 0.0785, 0.088, 0.095);
  // 飽滿平順的下臉與雙頰弧線，不再有顴骨凸與下巴被捏住的感覺
  d = smin(d, ell(x, y, z, 0, -0.022, -0.025, 0.066, 0.069, 0.067), 0.052);
  d = smin(d, ell(ax, y, z, 0.034, -0.032, -0.048, 0.032, 0.03, 0.032), 0.048);
  d = smin(d, ell(x, y, z, 0, -0.058, -0.042, 0.046, 0.048, 0.052), 0.048);
  d = smin(d, ell(x, y, z, 0, -0.082, -0.052, 0.031, 0.021, 0.027), 0.042);
  // 柔和微凹的眼窩，讓眼球與眼皮平順服貼
  d = smax(d, -ell(ax, y, z, 0.0325, 0.001, -0.095, 0.017, 0.0085, 0.0125), 0.01);
  // 明顯自然的鼻樑與鼻尖，正面與側面都看得到立體轮廓
  d = smin(d, limb(x, y, z, [0, 0.012, -0.077], [0, -0.022, -0.098], 0.0068, 0.0086), 0.01);
  d = smin(d, ell(ax, y, z, 0.0076, -0.0255, -0.091, 0.0068, 0.0055, 0.0086), 0.006);
  // 嘴角微微上揚的唇形＋清楚柔和的唇縫線（不再只是一塊色斑）
  const smile = Math.min(0.0034, x * x * 7.8);
  d = smin(d, ell(x, y - smile, z, 0, -0.0515, -0.079, 0.019, 0.0042, 0.0075), 0.008);
  d = smin(d, ell(x, y - smile, z, 0, -0.0595, -0.0775, 0.0155, 0.0048, 0.0075), 0.008);
  d = smax(d, -ell(x, y - smile, z, 0, -0.0555, -0.0885, 0.0185, 0.0022, 0.0095), 0.004);
  let ear = ell(ax, y, z, 0.0785, -0.004, 0.016, 0.0088, 0.028, 0.017);
  ear = smax(ear, -ell(ax, y, z, 0.0885, 0.0, 0.01, 0.0068, 0.017, 0.009), 0.006);
  d = smin(d, ear, 0.006);
  // 較細脖子（明顯窄於下巴），自然順接斜方肌
  return smin(d, limb(x, y, z, [0, -0.048, 0.018], [0, -0.175, 0.014], 0.038, 0.044), 0.036);
};

const hairField = (long: boolean): Field => (x, y0, z) => {
  const y = y0 - HY;
  const ax = Math.abs(x);
  const swirl = Math.atan2(x, -z + 0.02);
  const crown = smooth(0.012, 0.06, Math.hypot(x, z - 0.02));
  const strand = crown * noise(swirl * 15, y * 9 + 4, 2) * 0.0045 + crown * noise(swirl * 36, y * 12, 7) * 0.0028;
  let d = ell(x, y, z, 0, 0.04, 0.016, 0.0885, 0.096, 0.107) + strand;
  // 露出臉：瀏海下緣斜斜的、不整齊；耳朵前留鬢角
  const fringe = 0.041 + noise(x * 42, 3, 1) * 0.011 + x * 0.12 + ax * ax * 1.2;
  const face = Math.max(y - fringe, z + 0.016 + Math.max(0, y) * 0.25, ax - 0.083);
  d = smax(d, -face, 0.006);
  const nape = long ? -0.07 : -0.05 + noise(x * 50, 1, 5) * 0.008;
  d = smax(d, nape - y + (z < 0.02 ? (0.02 - z) * 1.2 : 0), 0.008);
  // 耳朵外露
  d = smax(d, -ell(ax, y, z, 0.09, -0.012, 0.012, 0.022, 0.034, 0.024), 0.006);
  if (long) {
    const tail = limb(x, y, z, [0, 0.045, 0.125], [Math.sin(y * 20) * 0.004, -0.15, 0.142], 0.03, 0.014);
    d = smin(d, tail + noise(Math.atan2(x, z - 0.135) * 5, y * 8, 3) * 0.006, 0.012);
  }
  return d;
};

const packField: Field = (x, y, z) => {
  const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number) => {
    const qx = Math.abs(x - cx) - hx + r;
    const qy = Math.abs(y - cy) - hy + r;
    const qz = Math.abs(z - cz) - hz + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  };
  const top = (y - 1.14) * 0.16;
  let d = box(0, 1.145, 0.178 - top * 0.3, 0.138 - Math.max(0, top), 0.2, 0.072 - Math.max(0, top) * 0.5, 0.05);
  d = smin(d, box(0, 1.055, 0.25, 0.108, 0.088, 0.03, 0.026), 0.008);
  d = smax(d, -(Math.abs(Math.hypot(x, (y - 1.18) * 0.72) - 0.126) - 0.0022 + (z < 0.2 ? 1 : 0)), 0.003);
  return d + noise(x * 13, y * 11, z * 13) * 0.005;
};

export interface BodyLook {
  longHair: boolean;
  backpack: boolean;
  hair: string;
  skin: string;
  fine: boolean;
}

const cache = new Map<string, THREE.BufferGeometry>();

export function bodyGeometry(look: BodyLook): THREE.BufferGeometry {
  const key = JSON.stringify(look);
  const hit = cache.get(key);
  if (hit) return hit;
  const b = new Builder();
  const k = look.fine ? 1 : 1.9;
  const B = BONE;
  const only = (bone: number): Weigh => () => [[bone, 1]];
  const SHIRT = '#2f5fb8';
  const WHITE = '#eef1f4';

  const skin = new THREE.Color(look.skin);
  const blush = skin.clone().lerp(new THREE.Color('#d47f6e'), 0.22);
  // 唇色只比膚色略深一點、加上細緻唇線
  const lip = skin.clone().lerp(new THREE.Color('#c06d67'), 0.34);
  const lipLine = skin.clone().lerp(new THREE.Color('#7c3e3a'), 0.58);
  const noseShade = skin.clone().lerp(new THREE.Color('#b8826a'), 0.24);
  const faceTint = (x: number, y0: number, z: number) => {
    const y = y0 - HY;
    const c = skin.clone();
    const smile = Math.min(0.0034, x * x * 7.8);
    const cheek = Math.exp(-((Math.abs(x) - 0.04) ** 2 + (y + 0.024) ** 2) / 0.00038) * (z < -0.03 ? 1 : 0);
    c.lerp(blush, cheek * 0.48 + Math.exp(-(x * x + (y + 0.024) ** 2) / 0.00012) * (z < -0.08 ? 0.3 : 0));
    // 鼻尖下方微陰影增加正面立體感
    if (z < -0.075 && Math.abs(x) < 0.014) c.lerp(noseShade, smooth(0.009, 0.002, Math.abs(y + 0.031)) * smooth(0.013, 0.004, Math.abs(x)) * 0.65);
    if (z < -0.06 && Math.abs(x) < 0.022) {
      const mY = Math.abs(y - smile + 0.0555);
      const mX = smooth(0.021, 0.014, Math.abs(x));
      c.lerp(lip, smooth(0.0085, 0.0032, mY) * mX);
      c.lerp(lipLine, smooth(0.0026, 0.0006, mY) * smooth(0.019, 0.012, Math.abs(x)) * 0.85);
    }
    return c;
  };
  b.field(headField, [-0.1, HY - 0.24, -0.12], [0.1, HY + 0.14, 0.13], (look.fine ? 0.0048 : 0.0095), faceTint, (_x, y) => {
    const w = smooth(HY - 0.14, HY - 0.07, y);
    return [[B.head, w], [B.torso, 1 - w]];
  });
  const hairBase = new THREE.Color(look.hair);
  const hairLight = hairBase.clone().lerp(new THREE.Color('#6a5140'), 0.16);
  b.field(hairField(look.longHair), [-0.115, HY - 0.19, -0.115], [0.115, HY + 0.155, 0.19], 0.0062 * k, (x, y, z) => hairBase.clone().lerp(hairLight, 0.5 + 0.5 * noise(Math.atan2(x, -z) * 22, y * 7, 1)), only(B.head));

  const arms: Array<[number, number, number]> = [[-1, B.armL, B.foreL], [1, B.armR, B.foreR]];
  const legs: Array<[number, number, number, number]> = [[-1, B.thighL, B.shinL, B.footL], [1, B.thighR, B.shinR, B.footR]];

  b.field(shirtField, [-0.31, 0.77, -0.17], [0.31, 1.46, 0.17], 0.0125 * k, SHIRT, (x, y) => {
    const s = x < 0 ? -1 : 1;
    const w = smooth(-0.035, 0.075, (x * s - shoulderX) * 0.85 + (shoulderY - y) * 0.16) * smooth(1.08, 1.17, y);
    return [[s < 0 ? B.armL : B.armR, w], [B.torso, 1 - w]];
  });
  b.field(shortsField, [-0.24, 0.545, -0.16], [0.24, 1.0, 0.17], 0.0125 * k, '#dfe5ec', (x, y) => {
    const w = smooth(0.9, 0.76, y);
    const r = smooth(-0.03, 0.03, x);
    return [[B.body, 1 - w], [B.thighL, w * (1 - r)], [B.thighR, w * r]];
  });

  for (const [s, upper, lower] of arms) {
    const box = (t0: number, t1: number, pad: number): [V3, V3] => {
      const p = onArm(s, t0);
      const q = onArm(s, t1);
      return [[Math.min(p[0], q[0]) - pad, q[1] - pad, -pad], [Math.max(p[0], q[0]) + pad, p[1] + pad, pad]];
    };
    b.field(armField(s), ...box(0.08, upperArm + 0.235, 0.065), 0.0105 * k, look.skin, (x, y) => {
      const w = smooth(upperArm - 0.045, upperArm + 0.045, alongArm(s, x, y));
      return [[upper, 1 - w], [lower, w]];
    });
    b.field(handField(s), ...box(upperArm + 0.19, upperArm + 0.34, 0.06), look.fine ? 0.0055 : 0.0095, look.skin, only(lower));
    // 袖口兩道白線，貼著袖子外緣
    for (const t of [0.15, 0.178]) {
      const ring = new THREE.CylinderGeometry(0.0625, 0.063, 0.011, look.fine ? 28 : 14, 1, true);
      ring.scale(1.02, 1, 1.02).rotateZ(s * armTilt).translate(...onArm(s, t, 0.004));
      b.rigid(ring, WHITE, upper);
    }
  }
  for (const [s, upper, lower, foot] of legs) {
    const cx = s * hipX;
    b.field(legField(s), [cx - 0.085, 0.07, -0.085], [cx + 0.085, 0.68, 0.095], 0.0115 * k, (x, y) => (y < 0.17 + noise(x * 40, 0, 1) * 0.002 ? new THREE.Color(WHITE) : skin), (_x, y) => {
      const w = smooth(knee + 0.05, knee - 0.05, y);
      const f = smooth(ankle + 0.03, ankle - 0.02, y);
      return [[upper, 1 - w], [lower, w * (1 - f)], [foot, w * f]];
    });
    const sock = new THREE.CylinderGeometry(0.0405, 0.0395, 0.075, 18, 1, true).translate(cx, 0.142, 0.008);
    b.rigid(sock, WHITE, lower);
    b.field(shoeField(s), [cx - 0.07, 0.0, -0.21], [cx + 0.075, 0.13, 0.085], 0.0095 * k, '#e6e9ec', only(foot));
    b.field(soleField(s), [cx - 0.07, -0.02, -0.21], [cx + 0.075, 0.05, 0.085], 0.0095 * k, '#4f5864', only(foot));
    for (const side of [-1, 1]) {
      const mark = new THREE.BoxGeometry(0.004, 0.012, 0.06).rotateX(0.5).translate(cx + s * 0.004 + side * 0.0425, 0.058, -0.055);
      b.rigid(mark, '#2f5fb8', foot);
    }
  }

  // 平滑的直邊下襬環帶（覆蓋距離場水平切面避免鋸齒）
  const hemRing: THREE.Vector3[] = [];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 0.175, 0.806, Math.sin(a) * 0.125);
    for (let it = 0; it < 20; it++) {
      const d = shirtField(p.x, p.y, p.z);
      if (Math.abs(d) < 0.002) break;
      const e = 0.004;
      const gx = shirtField(p.x + e, p.y, p.z) - shirtField(p.x - e, p.y, p.z);
      const gz = shirtField(p.x, p.y, p.z + e) - shirtField(p.x, p.y, p.z - e);
      const L = Math.hypot(gx, gz) || 1;
      p.x -= (gx / L) * d * 0.7;
      p.z -= (gz / L) * d * 0.7;
    }
    hemRing.push(p);
  }
  b.rigid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hemRing, true), look.fine ? 56 : 24, 0.0115, 8, true), SHIRT, B.torso);

  // 領口與前襟
  const ring: THREE.Vector3[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 0.073, 1.44 + Math.sin(a) * 0.012, Math.sin(a) * 0.07 + 0.003);
    for (let it = 0; it < 40 && shirtField(p.x, p.y, p.z) > 0.002; it++) p.y -= 0.0025;
    ring.push(p);
  }
  b.rigid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), look.fine ? 48 : 20, 0.0085, 7, true), WHITE, B.torso);

  if (look.backpack) {
    b.field(packField, [-0.17, 0.92, 0.07], [0.17, 1.39, 0.31], 0.0125 * k, '#243349', only(B.torso));
    b.rigid(new THREE.TorusGeometry(0.03, 0.006, 6, 14, Math.PI).translate(0, 1.34, 0.17), '#1a2434', B.torso);
    b.rigid(new THREE.BoxGeometry(0.17, 0.007, 0.006).translate(0, 1.118, 0.281), '#c99a3c', B.torso);
    b.rigid(new THREE.BoxGeometry(0.05, 0.028, 0.004).translate(0, 1.045, 0.282), '#c9ced6', B.torso);
    for (const s of [-1, 1]) {
      // 背帶沿衣服表面走：先給大略路徑，再推到布料外 8 mm
      const path = [[0.066, 1.33, 0.13], [0.08, 1.4, 0.05], [0.084, 1.41, -0.01], [0.086, 1.36, -0.088], [0.088, 1.27, -0.128], [0.094, 1.17, -0.128], [0.112, 1.09, -0.108], [0.142, 1.04, -0.048], [0.15, 1.02, 0.03], [0.112, 1.0, 0.12]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z));
      const curve = new THREE.CatmullRomCurve3(path);
      const pts = curve.getPoints(36);
      const across: THREE.Vector3[] = [];
      for (const p of pts) {
        for (let it = 0; it < 4; it++) {
          const e = 0.004;
          const g = new THREE.Vector3(
            shirtField(p.x + e, p.y, p.z) - shirtField(p.x - e, p.y, p.z),
            shirtField(p.x, p.y + e, p.z) - shirtField(p.x, p.y - e, p.z),
            shirtField(p.x, p.y, p.z + e) - shirtField(p.x, p.y, p.z - e),
          ).normalize();
          p.addScaledVector(g, 0.007 - shirtField(p.x, p.y, p.z));
          if (it === 3) across.push(g);
        }
      }
      const pos: number[] = [];
      const nor: number[] = [];
      const idx: number[] = [];
      pts.forEach((p, i) => {
        const t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize();
        const side = t.clone().cross(across[i]).normalize();
        const half = i > 24 ? 0.009 : 0.021;
        for (const [o, lift] of [[-1, -0.008], [-0.85, 0.003], [0.85, 0.003], [1, -0.008]]) {
          const v = p.clone().addScaledVector(side, half * o).addScaledVector(across[i], lift);
          pos.push(v.x, v.y, v.z);
          const n = across[i].clone().addScaledVector(side, Math.abs(o) === 1 ? o : o * 0.3).normalize();
          nor.push(n.x, n.y, n.z);
        }
        if (i) for (let q = 0; q < 3; q++) {
          const a = (i - 1) * 4 + q;
          idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4, a, a + 4, a + 1, a + 1, a + 4, a + 5);
        }
      });
      const strap = new THREE.BufferGeometry();
      strap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      strap.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      strap.setIndex(idx);
      b.rigid(strap, '#1f2c40', B.torso);
    }
  }

  const g = b.geometry();
  cache.set(key, g);
  return g;
}

export const FACE_Y = HY;
