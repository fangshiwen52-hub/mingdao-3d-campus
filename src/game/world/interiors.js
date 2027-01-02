// 第 21 批：明倫堂可走進去的室內空間（分區載入：接近入口 25 m 建立，離開 40 m 移除並釋放記憶體）。
// 碰撞與可行走樓板在啟動時即註冊，確保從第一校門即可計算完整跨樓層路線；3D 網格僅在靠近時建立。
// 所有隔間尺寸、樓梯位置與座椅排法皆為推估（layoutVerified: false），不含舞台布置、標語或校徽。
import * as THREE from 'three';
import interiorsData from '../../data/interiors.json';
import { Buckets, cv, inside, tex } from './kit.js';

const ZONES = interiorsData.zones;

function makeFrame(z) {
  const [ox, oz] = z.origin;
  const [sx, sz] = z.axisS;
  const [dx, dz] = z.axisD;
  const pt = (s, d) => [ox + sx * s + dx * d, oz + sz * s + dz * d];
  const rect = (s0, s1, d0, d1) => [pt(s0, d0), pt(s1, d0), pt(s1, d1), pt(s0, d1)];
  const cx = (s0, s1) => (s0 + s1) / 2;
  const cd = (d0, d1) => (d0 + d1) / 2;
  return { pt, rect, cx, cd, sx, sz, dx, dz };
}

/** 計算點到明倫堂入口與外牆範圍的最近距離（公尺） */
function distToZone(z, x, pz) {
  const [ox, oz] = z.origin;
  const [sx, sz] = z.axisS;
  const [dx, dz] = z.axisD;
  const vx = x - ox;
  const vz = pz - oz;
  const s = vx * sx + vz * sz;
  const d = vx * dx + vz * dz;
  const cs = Math.max(z.span.sMin, Math.min(z.span.sMax, s));
  const cd = Math.max(0, Math.min(z.span.dMax, d));
  return Math.hypot(s - cs, d - cd);
}

/**
 * 啟動時註冊明倫堂的碰撞牆、樓板與樓梯踏面，並回傳分區串流控制器。
 */
export function initInteriors({ scene, M, solid, surface, basements, boxed }) {
  const live = new Map();
  let createdGeos = 0;
  let createdMats = 0;
  let createdTexs = 0;
  let activeGeos = 0;
  let activeMats = 0;
  let activeTexs = 0;

  // 為明倫堂註冊 B1 地下室、各層樓板、樓梯與牆面碰撞
  for (const z of ZONES) {
    if (z.id !== 'minglun-interior') continue;
    const F = makeFrame(z);
    const L = z.levels;
    const { sMin, sMax, dMin, dMax } = z.span;

    basements.push(Object.assign(boxed(z.basementPoly, 0), { floor: L.B1, hole: z.basementHole }));

    const addWalk = (s0, s1, d0, d1, y) => surface(F.rect(s0, s1, d0, d1), y);
    const addWall = (s0, s1, d0, d1, y0, y1) => solid(F.rect(s0, s1, d0, d1), y0, y1);

    // 外牆碰撞（西側正門留 4.6m 寬入口 s ∈ [-2.3, 2.3], d ∈ [0, 0.8]）
    addWall(sMin - 0.5, sMin + 0.15, dMin - 0.5, dMax + 0.5, L.B1, 13.2);
    addWall(sMax - 0.15, sMax + 0.5, dMin - 0.5, dMax + 0.5, L.B1, 13.2);
    addWall(sMin - 0.5, sMax + 0.5, dMax - 0.15, dMax + 0.5, 0, 13.2);
    addWall(sMin - 0.5, -2.3, -0.35, dMin + 0.12, 0, 13.2);
    addWall(2.3, sMax + 0.5, -0.35, dMin + 0.12, 0, 13.2);
    addWall(-2.3, 2.3, -0.35, dMin + 0.12, L.B1 + 7.6, 13.2); // 門楣上方

    // === 1F (y = 0.48) ===
    // 入口前廳（避開南側往 B1 樓梯洞 s ∈ [-14.6, -11.6], d ∈ [2.6, 10.6]）
    addWalk(-2.5, 2.5, -0.2, dMin + 0.1, L['1F']);
    addWalk(-11.6, sMax, dMin, 11.5, L['1F']);
    addWalk(sMin, -14.6, dMin, 11.5, L['1F']);
    addWalk(-14.6, -11.6, dMin, 2.6, L['1F']);
    addWalk(-14.6, -11.6, 10.6, 11.5, L['1F']);
    // 大禮堂主廳 (d ∈ [11.5, 38.5]) 與舞台 (d ∈ [38.5, 47.2])
    addWalk(sMin, sMax, 11.5, 38.5, L['1F']);
    addWalk(-13.0, 13.0, 38.5, 47.2, 1.28);
    // 舞台兩側階梯
    addWalk(-13.0, 13.0, 37.3, 37.9, 0.88);
    addWalk(-13.0, 13.0, 37.9, 38.5, 1.28);
    addWalk(-15.4, -13.0, 38.5, 47.2, L['1F']);
    addWalk(13.0, 15.4, 38.5, 47.2, L['1F']);
    // 座位區低矮碰撞（保留中央寬 3.6m 走道與兩側走道）
    addWall(-10.8, -2.5, 14.0, 35.0, L['1F'], L['1F'] + 1.0);
    addWall(2.5, 10.8, 14.0, 35.0, L['1F'], L['1F'] + 1.0);
    // 南側往 B1 樓梯開口護欄（北側與西側）
    addWall(-11.72, -11.48, 2.6, 10.6, L['1F'], L['1F'] + 1.15);
    addWall(-14.6, -11.6, 2.48, 2.72, L['1F'], L['1F'] + 1.15);

    // === 樓梯：南側 1F(0.48) → B1(-3.60)，20 階（約 0.20m/階，可平順上下），沿 d: 10.6 → 2.6 ===
    const nB1 = 20;
    for (let k = 0; k < nB1; k++) {
      const d0 = 10.6 - ((k + 1) * 8.0) / nB1;
      const d1 = 10.6 - (k * 8.0) / nB1;
      const y = L['1F'] + ((L.B1 - L['1F']) * (k + 1)) / nB1;
      addWalk(-14.6, -11.6, d0 - 0.06, d1 + 0.06, y);
    }

    // === B1 (y = -3.60)：樓梯平台 → 連通走道 → 社團中心1 / 學生會辦公室（完整封閉無空洞）===
    addWalk(sMin, sMax, 0.8, 10.5, L.B1);
    addWalk(-2.2, 2.2, 10.5, 29.0, L.B1);
    addWalk(-14.8, -2.2, 10.5, 29.0, L.B1);
    addWalk(2.2, 14.8, 10.5, 29.0, L.B1);
    // B1 外圍牆與隔間牆（中央通道兩側各留寬 2.6m 門口 d ∈ [14.0, 16.6]）
    addWall(sMin, sMax, 29.0, 29.35, L.B1, L['1F'] - 0.2);
    addWall(-14.8, -2.2, 10.2, 10.5, L.B1, L['1F'] - 0.2);
    addWall(2.2, 14.8, 10.2, 10.5, L.B1, L['1F'] - 0.2);
    addWall(-2.35, -2.05, 10.2, 14.0, L.B1, L['1F'] - 0.2);
    addWall(-2.35, -2.05, 16.6, 29.0, L.B1, L['1F'] - 0.2);
    addWall(2.05, 2.35, 10.2, 14.0, L.B1, L['1F'] - 0.2);
    addWall(2.05, 2.35, 16.6, 29.0, L.B1, L['1F'] - 0.2);
    // B1 梯洞西、南、東邊收牆
    addWall(sMin, sMax, 0.4, 0.8, L.B1, L['1F'] - 0.2);

    // === 樓梯：北側 1F(0.48) → 2F(3.60)，16 階（約 0.195m/階），s ∈ [12.0, 14.8]，沿 d: 10.5 → 2.5 ===
    const n2F = 16;
    for (let k = 0; k < n2F; k++) {
      const d0 = 10.5 - ((k + 1) * 8.0) / n2F;
      const d1 = 10.5 - (k * 8.0) / n2F;
      const y = L['1F'] + ((L['2F'] - L['1F']) * (k + 1)) / n2F;
      addWalk(12.0, 14.8, d0 - 0.06, d1 + 0.06, y);
    }

    // === 2F 大禮堂看台層 (y = 3.60) ===
    addWalk(9.0, 14.8, dMin, 2.6, L['2F']); // 梯間轉台
    addWalk(sMin, 9.0, dMin, 15.6, L['2F']); // 大禮堂看台廊
    addWalk(9.0, 11.8, 10.6, 15.6, L['2F']);
    // 2F 看台欄杆（面向大禮堂 d = 15.6）
    addWall(sMin, 11.8, 15.45, 15.72, L['2F'], L['2F'] + 1.15);
    addWall(11.68, 11.95, 2.6, 15.6, L['2F'], L['2F'] + 1.15);

    // === 樓梯：北側 2F(3.60) → 3F(7.20)，18 階（0.20m/階），s ∈ [9.0, 11.6]，沿 d: 2.5 → 10.5 ===
    const n3F = 18;
    for (let k = 0; k < n3F; k++) {
      const d0 = 2.5 + (k * 8.0) / n3F;
      const d1 = 2.5 + ((k + 1) * 8.0) / n3F;
      const y = L['2F'] + ((L['3F'] - L['2F']) * (k + 1)) / n3F;
      addWalk(9.0, 11.6, d0 - 0.06, d1 + 0.06, y);
    }

    // === 3F (y = 7.20)：走廊 + Chapel表演藝術教室 + Church表演藝術教室 ===
    addWalk(sMin, 8.6, 1.2, 12.2, L['3F']);
    addWalk(8.6, 14.8, 10.4, 12.2, L['3F']);
    addWalk(-14.8, -0.6, 12.2, 26.2, L['3F']); // Chapel表演藝術教室
    addWalk(0.6, 14.8, 12.2, 26.2, L['3F']);   // Church表演藝術教室
    addWalk(-0.8, 0.8, 11.8, 12.4, L['3F']);
    // 3F 隔間牆（兩間教室各留寬 2.6m 門口）
    addWall(sMin, sMax, 26.1, 26.4, L['3F'], L.roof);
    addWall(-0.15, 0.15, 12.2, 26.2, L['3F'], L.roof);
    addWall(-14.8, -8.8, 12.05, 12.35, L['3F'], L.roof);
    addWall(-6.2, 6.2, 12.05, 12.35, L['3F'], L.roof);
    addWall(8.8, 14.8, 12.05, 12.35, L['3F'], L.roof);
    // 3F 臨梯井護欄
    addWall(8.55, 8.85, 1.2, 10.4, L['3F'], L['3F'] + 1.15);
    addWall(sMin, 8.8, 1.05, 1.32, L['3F'], L['3F'] + 1.15);
  }

  function buildZoneMesh(z) {
    const group = new THREE.Group();
    group.name = `interior-${z.id}`;
    const F = makeFrame(z);
    const L = z.levels;
    const { sMin, sMax, dMin, dMax } = z.span;
    const B = new Buckets();
    const disposables = [];
    const localMats = [];
    const localTexs = [];

    const addBox = (mat, s0, s1, d0, d1, y0, y1) => {
      const p = F.pt(F.cx(s0, s1), F.cd(d0, d1));
      B.box(mat, p[0], p[1], s1 - s0, d1 - d0, y0, y1, F.sx, F.sz);
    };
    const addQuadFace = (mat, s0, d0, s1, d1, y0, y1) => {
      const a = F.pt(s0, d0);
      const b = F.pt(s1, d1);
      B.quad(mat, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
    };
    const addHFloor = (mat, s0, s1, d0, d1, y, thick = 0.14) => addBox(mat, s0, s1, d0, d1, y - thick, y);

    // === 內部牆殼（全部內縮於紅磚外牆 8cm 以上，避免蓋住正面紅磚拱面與彩玻窗）===
    addBox('neutral', sMin + 0.08, sMin + 0.26, dMin + 0.08, dMax - 0.08, L.B1, L.roof - 0.05);
    addBox('neutral', sMax - 0.26, sMax - 0.08, dMin + 0.08, dMax - 0.08, L.B1, L.roof - 0.05);
    addBox('neutral', sMin + 0.08, sMax - 0.08, dMax - 0.26, dMax - 0.08, L['1F'], L.roof - 0.05);
    addBox('neutral', sMin + 0.08, -2.3, dMin + 0.08, dMin + 0.26, L['1F'], L.roof - 0.05);
    addBox('neutral', 2.3, sMax - 0.08, dMin + 0.08, dMin + 0.26, L['1F'], L.roof - 0.05);
    addBox('neutral', -2.3, 2.3, dMin + 0.08, dMin + 0.26, 3.55, L.roof - 0.05);
    addHFloor('white', sMin + 0.08, sMax - 0.08, dMin + 0.08, dMax - 0.08, L.roof - 0.05, 0.22); // 室內頂板

    // === 門口玻璃鋁框 ===
    addBox('metal', -2.34, -2.22, -0.05, 0.35, L['1F'], 3.55);
    addBox('metal', 2.22, 2.34, -0.05, 0.35, L['1F'], 3.55);
    addBox('metal', -2.34, 2.34, -0.05, 0.35, 3.45, 3.58);

    // === 1F 大廳與大禮堂 ===
    addHFloor('granite', -11.6, sMax, dMin, 11.5, L['1F']);
    addHFloor('granite', sMin, -14.6, dMin, 11.5, L['1F']);
    addHFloor('granite', -14.6, -11.6, dMin, 2.6, L['1F']);
    addHFloor('granite', -14.6, -11.6, 10.6, 11.5, L['1F']);
    addHFloor('woodtone', sMin, sMax, 11.5, 38.5, L['1F']);
    addHFloor('woodtone', -13.0, 13.0, 38.5, 47.2, 1.28, 0.8);
    addHFloor('woodtone', -13.0, 13.0, 37.3, 37.9, 0.88, 0.4);
    addHFloor('woodtone', -13.0, 13.0, 37.9, 38.5, 1.28, 0.4);
    addHFloor('woodtone', -15.4, -13.0, 38.5, 47.2, L['1F']);
    addHFloor('woodtone', 13.0, 15.4, 38.5, 47.2, L['1F']);
    // 舞台素面背板（不編造標語或校徽）
    addBox('darkwood', -12.8, 12.8, 46.8, 47.1, 1.28, 9.6);
    // 1F 大禮堂頂燈
    for (const s of [-9, 0, 9]) for (const d of [6, 18, 28, 40]) addBox('ceillight', s - 1.2, s + 1.2, d - 0.3, d + 0.3, L.roof - 0.32, L.roof - 0.25);

    // === B1 社團中心1 / 學生會辦公室 + 樓梯（完整樓板封閉無空洞）===
    addHFloor('concrete', sMin, sMax, 0.8, 10.5, L.B1);
    addHFloor('concrete', -2.2, 2.2, 10.5, 29.0, L.B1);
    addHFloor('woodtone', -14.8, -2.2, 10.5, 29.0, L.B1);
    addHFloor('woodtone', 2.2, 14.8, 10.5, 29.0, L.B1);
    addBox('neutral', sMin, sMax, 29.0, 29.3, L.B1, L['1F'] - 0.14);
    addBox('neutral', sMin, sMax, 0.45, 0.8, L.B1, L['1F'] - 0.14);
    addBox('neutral', -14.8, -2.2, 10.25, 10.5, L.B1, L['1F'] - 0.14);
    addBox('neutral', 2.2, 14.8, 10.25, 10.5, L.B1, L['1F'] - 0.14);
    addBox('neutral', -2.3, -2.08, 10.25, 14.0, L.B1, L['1F'] - 0.14);
    addBox('neutral', -2.3, -2.08, 16.6, 29.0, L.B1, L['1F'] - 0.14);
    addBox('neutral', 2.08, 2.3, 10.25, 14.0, L.B1, L['1F'] - 0.14);
    addBox('neutral', 2.08, 2.3, 16.6, 29.0, L.B1, L['1F'] - 0.14);
    for (const s of [-8, 0, 8]) for (const d of [16, 24]) addBox('ceillight', s - 0.9, s + 0.9, d - 0.2, d + 0.2, L['1F'] - 0.24, L['1F'] - 0.18);
    // 往 B1 樓梯踏階與扶手（20 階平順踏面＋立柱）
    for (let k = 0; k < 20; k++) {
      const d0 = 10.6 - ((k + 1) * 8.0) / 20;
      const d1 = 10.6 - (k * 8.0) / 20;
      const y = L['1F'] + ((L.B1 - L['1F']) * (k + 1)) / 20;
      addBox('granite', -14.6, -11.6, d0, d1, L.B1, y);
    }
    addBox('metal', -11.65, -11.55, 2.6, 10.6, L['1F'] + 0.95, L['1F'] + 1.03);
    addBox('metal', -14.6, -11.6, 2.55, 2.65, L['1F'] + 0.95, L['1F'] + 1.03);
    for (const d of [2.65, 5.3, 7.9, 10.5]) addBox('metal', -11.64, -11.56, d - 0.04, d + 0.04, L['1F'], L['1F'] + 0.98);
    for (const s of [-14.5, -13.1]) addBox('metal', s - 0.04, s + 0.04, 2.56, 2.64, L['1F'], L['1F'] + 0.98);

    // === 2F 看台層 + 兩段樓梯（16 / 18 階平順踏面＋實心梯底消除懸空感）===
    for (let k = 0; k < 16; k++) {
      const d0 = 10.5 - ((k + 1) * 8.0) / 16;
      const d1 = 10.5 - (k * 8.0) / 16;
      const y = L['1F'] + ((L['2F'] - L['1F']) * (k + 1)) / 16;
      addBox('granite', 12.0, 14.8, d0, d1, Math.max(L['1F'], y - 0.45), y);
    }
    addHFloor('granite', 9.0, 14.8, dMin, 2.6, L['2F']);
    addHFloor('granite', sMin, 9.0, dMin, 15.6, L['2F']);
    addHFloor('granite', 9.0, 11.8, 10.6, 15.6, L['2F']);
    addBox('metal', sMin, 11.8, 15.52, 15.62, L['2F'] + 0.95, L['2F'] + 1.05);
    addBox('clearglass', sMin, 11.8, 15.54, 15.6, L['2F'] + 0.08, L['2F'] + 0.95);
    addBox('metal', 11.75, 11.85, 2.6, 15.6, L['2F'] + 0.95, L['2F'] + 1.05);

    for (let k = 0; k < 18; k++) {
      const d0 = 2.5 + (k * 8.0) / 18;
      const d1 = 2.5 + ((k + 1) * 8.0) / 18;
      const y = L['2F'] + ((L['3F'] - L['2F']) * (k + 1)) / 18;
      addBox('granite', 9.0, 11.6, d0, d1, Math.max(L['2F'], y - 0.45), y);
    }

    // === 3F 走廊 + Chapel + Church表演藝術教室（天花板與陽台底面改乾淨淺白色）===
    addHFloor('neutral', sMin, 8.6, 1.2, 12.2, L['3F'], 0.22);
    addHFloor('neutral', 8.6, 14.8, 10.4, 12.2, L['3F'], 0.22);
    addHFloor('neutral', -14.8, -0.6, 12.2, 26.2, L['3F'], 0.22);
    addHFloor('neutral', 0.6, 14.8, 12.2, 26.2, L['3F'], 0.22);
    addHFloor('neutral', -0.8, 0.8, 11.8, 12.4, L['3F'], 0.22);
    // 2F/3F 上層地板鋪木紋（厚 0.04m 蓋在 neutral 結構板上方，避免從 1F 往上看成咖啡色）
    addHFloor('woodtone', -14.8, -0.6, 12.2, 26.2, L['3F'] + 0.02, 0.04);
    addHFloor('woodtone', 0.6, 14.8, 12.2, 26.2, L['3F'] + 0.02, 0.04);
    addBox('white', sMin, sMax, 26.15, 26.35, L['3F'], L.roof);
    addBox('white', -0.1, 0.1, 12.2, 26.2, L['3F'], L.roof);
    addBox('white', -14.8, -8.8, 12.1, 12.3, L['3F'], L.roof);
    addBox('white', -6.2, 6.2, 12.1, 12.3, L['3F'], L.roof);
    addBox('white', 8.8, 14.8, 12.1, 12.3, L['3F'], L.roof);
    addBox('metal', 8.65, 8.75, 1.2, 10.4, L['3F'] + 0.95, L['3F'] + 1.05);
    addBox('metal', sMin, 8.8, 1.15, 1.25, L['3F'] + 0.95, L['3F'] + 1.05);
    // 簡易講台（Chapel）
    addBox('darkwood', -8.3, -6.7, 23.6, 24.6, L['3F'], L['3F'] + 1.08);
    // Church 排練鏡牆示意（素面亮灰玻璃感）
    addQuadFace('clearglass', 2.0, 26.05, 13.6, 26.05, L['3F'] + 0.15, L['3F'] + 2.4);

    for (const [k, b] of B.b) {
      const geo = B.geometry(b);
      disposables.push(geo);
      const m = new THREE.Mesh(geo, M[k]);
      m.receiveShadow = true;
      group.add(m);
    }

    // === InstancedMesh 座椅（簡易禮堂椅造型：椅面＋椅背＋腳座，仍是 1 次繪製！）===
    const makeChairGeo = () => {
      const parts = [
        new THREE.BoxGeometry(0.50, 0.08, 0.46).translate(0, 0.44, 0.02),   // 椅墊
        new THREE.BoxGeometry(0.50, 0.46, 0.07).translate(0, 0.67, -0.18),  // 椅背
        new THREE.BoxGeometry(0.42, 0.40, 0.08).translate(0, 0.20, -0.12),  // 椅腳支座
      ];
      const posArr = [];
      const normArr = [];
      const idxArr = [];
      let vOff = 0;
      for (const g of parts) {
        const p = g.getAttribute('position');
        const n = g.getAttribute('normal');
        const idx = g.getIndex();
        for (let i = 0; i < p.count; i++) {
          posArr.push(p.getX(i), p.getY(i), p.getZ(i));
          normArr.push(n.getX(i), n.getY(i), n.getZ(i));
        }
        if (idx) {
          for (let i = 0; i < idx.count; i++) idxArr.push(idx.getX(i) + vOff);
        } else {
          for (let i = 0; i < p.count; i++) idxArr.push(i + vOff);
        }
        vOff += p.count;
        g.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
      geo.setIndex(idxArr);
      return geo;
    };
    const seatGeo = makeChairGeo();
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x7c312b, roughness: 0.78 });
    disposables.push(seatGeo);
    localMats.push(seatMat);
    const positions = [];
    // 1F 大禮堂左右各 10 排 × 8 張
    for (const side of [-1, 1]) {
      for (let row = 0; row < 10; row++) {
        const d = 14.8 + row * 2.05;
        for (let col = 0; col < 8; col++) {
          const s = side * (3.1 + col * 0.96);
          positions.push([s, d, L['1F']]);
        }
      }
    }
    // 3F Chapel 兩側各 4 排 × 6 張
    for (const side of [-1, 1]) {
      for (let row = 0; row < 4; row++) {
        const d = 16.0 + row * 1.75;
        for (let col = 0; col < 6; col++) {
          const s = -7.5 + side * (1.2 + col * 0.82);
          positions.push([s, d, L['3F']]);
        }
      }
    }
    const seats = new THREE.InstancedMesh(seatGeo, seatMat, positions.length);
    const dummy = new THREE.Object3D();
    const rotY = Math.atan2(F.dx, F.dz);
    positions.forEach(([s, d, y], i) => {
      const p = F.pt(s, d);
      dummy.position.set(p[0], y, p[1]);
      dummy.rotation.set(0, rotY, 0);
      dummy.updateMatrix();
      seats.setMatrixAt(i, dummy.matrix);
    });
    seats.instanceMatrix.needsUpdate = true;
    seats.receiveShadow = true;
    group.add(seats);

    // === 室內簡易房名牌（合併為單張圖集＋單一網格，僅佔 1 次繪製）===
    const signs = [
      ['社團中心1', -2.35, 15.3, L.B1 + 2.5, F.sx, F.sz],
      ['學生會辦公室', 2.35, 15.3, L.B1 + 2.5, -F.sx, -F.sz],
      ['大禮堂 1F', 0, 11.4, L['1F'] + 2.8, -F.dx, -F.dz],
      ['大禮堂 2F', 0, 15.4, L['2F'] + 2.4, -F.dx, -F.dz],
      ['Chapel 表演藝術教室', -7.5, 12.02, L['3F'] + 2.5, -F.dx, -F.dz],
      ['Church 表演藝術教室', 7.5, 12.02, L['3F'] + 2.5, -F.dx, -F.dz],
    ];
    const sw = 512;
    const sh = 96;
    const atlasTex = tex(cv(sw, sh * signs.length, (g) => {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      signs.forEach(([text], i) => {
        const y0 = i * sh;
        g.fillStyle = '#1d4f91';
        g.fillRect(0, y0, sw, sh);
        g.strokeStyle = 'rgba(255,255,255,0.65)';
        g.lineWidth = 4;
        g.strokeRect(4, y0 + 4, sw - 8, sh - 8);
        g.fillStyle = '#ffffff';
        g.font = 'bold 42px "Microsoft JhengHei","Noto Sans TC",sans-serif';
        g.fillText(String(text), sw / 2, y0 + sh / 2 + 2);
      });
    }), false);
    const sp = [];
    const suv = [];
    const si = [];
    signs.forEach(([, s, d, y, nx, nz], i) => {
      const H = 0.42;
      const W = H * (sw / sh);
      const tx = nz * (W / 2);
      const tz = -nx * (W / 2);
      const p = F.pt(s, d);
      const v0 = 1 - ((i + 1) * sh) / (sh * signs.length);
      const v1 = 1 - (i * sh) / (sh * signs.length);
      // 雙面獨立正向四邊形（相距 2cm），無論從哪一側看文字都不會鏡像！
      const pushFace = (ox, oz, sgn) => {
        const k = sp.length / 3;
        const cx = p[0] + ox;
        const cz = p[1] + oz;
        const sx2 = tx * sgn;
        const sz2 = tz * sgn;
        sp.push(
          cx - sx2, y - H / 2, cz - sz2,
          cx + sx2, y - H / 2, cz + sz2,
          cx + sx2, y + H / 2, cz + sz2,
          cx - sx2, y + H / 2, cz - sz2,
        );
        suv.push(0, v0, 1, v0, 1, v1, 0, v1);
        si.push(k, k + 1, k + 2, k, k + 2, k + 3);
      };
      pushFace(nx * 0.012, nz * 0.012, 1);
      pushFace(-nx * 0.012, -nz * 0.012, -1);
    });
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(suv, 2));
    signGeo.setIndex(si);
    signGeo.computeVertexNormals();
    const signMat = new THREE.MeshBasicMaterial({ map: atlasTex, side: THREE.FrontSide });
    group.add(new THREE.Mesh(signGeo, signMat));
    disposables.push(signGeo);
    localMats.push(signMat);
    localTexs.push(atlasTex);

    createdGeos += disposables.length;
    createdMats += localMats.length;
    createdTexs += localTexs.length;
    activeGeos += disposables.length;
    activeMats += localMats.length;
    activeTexs += localTexs.length;

    return {
      group,
      dispose() {
        scene.remove(group);
        for (const g of disposables) g.dispose();
        for (const m of localMats) m.dispose();
        for (const t of localTexs) t.dispose();
        activeGeos -= disposables.length;
        activeMats -= localMats.length;
        activeTexs -= localTexs.length;
      },
    };
  }

  function update(cameraPos) {
    for (const z of ZONES) {
      const d = distToZone(z, cameraPos.x, cameraPos.z);
      const has = live.has(z.id);
      if (!has && d <= z.loadDistanceM) {
        const entry = buildZoneMesh(z);
        scene.add(entry.group);
        live.set(z.id, entry);
      } else if (has && d > z.unloadDistanceM) {
        live.get(z.id).dispose();
        live.delete(z.id);
      }
    }
  }

  function getStats() {
    return {
      loadedZones: [...live.keys()],
      activeGeos,
      activeMats,
      activeTexs,
      createdGeos,
      createdMats,
      createdTexs,
    };
  }

  return { update, getStats, zones: ZONES };
}

export function getInteriorRoomSpot(buildingId, floor, name) {
  for (const z of ZONES) {
    if (`${z.buildingId}-hall` !== buildingId && z.buildingId !== buildingId) continue;
    const hit = (z.rooms ?? []).find((r) => r.floor === floor && (r.name === name || name.startsWith(r.name)));
    if (hit) {
      const F = makeFrame(z);
      const [x, pz] = F.pt(hit.s, hit.d);
      return { x, y: hit.y, z: pz };
    }
  }
  return null;
}

export function getInteriorHoles() {
  return ZONES.map((z) => z.basementHole).filter(Boolean);
}

export function isPointInInterior(x, pz) {
  return ZONES.some((z) => z.basementPoly && inside(x, pz, z.basementPoly));
}
