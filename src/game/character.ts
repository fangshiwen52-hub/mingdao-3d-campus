import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface PlayerRig {
  root: THREE.Group;
  head: THREE.Group;
  updateAnimation: (dt: number, speed: number, isGrounded: boolean) => void;
}

/** 關節：群組原點在關節上，往下長出肢體，轉群組就等於彎關節 */
interface Limb {
  upper: THREE.Group;
  lower: THREE.Group;
}

const HIP = 0.86;
const SHOULDER = 1.31;

/**
 * 學生角色，身高約 1.7 m。藍色運動上衣、袖口白線與淺藍短褲參考學校活動照片的運動服樣式，
 * 是簡化示意；臉部是通用造型，不對應任何真人。
 */
export function createPlayerRig(look: { longHair?: boolean; backpack?: boolean; hair?: string; skin?: string } = {}): PlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const std = (color: string, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
  const skin = std(look.skin ?? '#f0c3a0', 0.65);
  const hair = std(look.hair ?? '#231f24', 0.55);
  const shirt = std('#3f66b8');
  const white = std('#f3f5f7');
  const shorts = std('#cfdcec');
  const trim = std('#3a5fae');
  const shoe = std('#eef1f4', 0.5);
  const sole = std('#5b6470', 0.7);
  const bag = std('#26364f', 0.7);
  const bagTrim = std('#e0a83c', 0.6);

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const tube = (top: number, bottom: number, len: number) => new THREE.CylinderGeometry(top, bottom, len, 14).translate(0, -len / 2, 0);
  const ball = (r: number) => new THREE.SphereGeometry(r, 14, 12);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // 腿：短褲、膝蓋、襪子與鞋
  const leg = (side: number): Limb => {
    const upper = new THREE.Group();
    upper.position.set(side * 0.095, HIP, 0);
    body.add(upper);
    add(upper, tube(0.1, 0.108, 0.27), shorts);
    add(upper, tube(0.11, 0.111, 0.045), trim, 0, -0.235);
    add(upper, tube(0.074, 0.055, 0.42), skin);
    const lower = new THREE.Group();
    lower.position.y = -0.41;
    upper.add(lower);
    add(lower, ball(0.056), skin);
    add(lower, tube(0.056, 0.038, 0.38), skin);
    add(lower, tube(0.047, 0.045, 0.13), white, 0, -0.26);
    add(lower, new THREE.CapsuleGeometry(0.05, 0.13, 4, 12).rotateX(Math.PI / 2).scale(1, 0.85, 1), shoe, 0, -0.392, -0.045);
    add(lower, new THREE.BoxGeometry(0.1, 0.025, 0.24), sole, 0, -0.432, -0.045);
    return { upper, lower };
  };
  const legL = leg(-1);
  const legR = leg(1);

  // 軀幹：用旋轉體再壓扁，肩寬腰窄
  const torso = new THREE.Group();
  torso.position.y = HIP;
  body.add(torso);
  const profile = [
    [0, -0.05], [0.15, -0.05], [0.158, 0.02], [0.15, 0.16], [0.165, 0.32], [0.176, 0.42], [0.16, 0.49], [0.1, 0.535], [0.052, 0.555], [0, 0.555],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  add(torso, new THREE.LatheGeometry(profile, 24).scale(1.08, 1, 0.66), shirt);
  add(torso, new THREE.CylinderGeometry(0.157, 0.178, 0.17, 24).scale(1.07, 1, 0.66), shorts, 0, -0.055);
  add(torso, new THREE.TorusGeometry(0.058, 0.016, 8, 20).rotateX(Math.PI / 2 - 0.18), white, 0, 0.545, -0.004);
  add(torso, new THREE.BoxGeometry(0.03, 0.11, 0.012), white, 0, 0.475, -0.108);
  add(torso, tube(0.05, 0.056, 0.1), skin, 0, 0.62);

  // 手臂：短袖加兩道白線
  const arm = (side: number): Limb => {
    const upper = new THREE.Group();
    upper.position.set(side * 0.2, SHOULDER - HIP, 0);
    torso.add(upper);
    add(upper, ball(0.066), shirt);
    add(upper, tube(0.066, 0.062, 0.2), shirt);
    add(upper, tube(0.0645, 0.0642, 0.018), white, 0, -0.12);
    add(upper, tube(0.064, 0.0635, 0.018), white, 0, -0.155);
    add(upper, tube(0.042, 0.036, 0.29), skin);
    const lower = new THREE.Group();
    lower.position.y = -0.285;
    upper.add(lower);
    add(lower, ball(0.037), skin);
    add(lower, tube(0.036, 0.027, 0.235), skin);
    const hand = add(lower, ball(0.042), skin, 0, -0.265);
    hand.scale.set(0.72, 1.25, 0.95);
    upper.rotation.z = side * 0.09;
    return { upper, lower };
  };
  const armL = arm(-1);
  const armR = arm(1);

  // 後背包
  const pack = new THREE.Group();
  pack.position.set(0, 0.29, 0.19);
  if (look.backpack !== false) torso.add(pack);
  add(pack, new THREE.CapsuleGeometry(0.13, 0.17, 6, 16).scale(1.02, 1, 0.62), bag);
  add(pack, new THREE.CapsuleGeometry(0.09, 0.06, 6, 14).scale(1.05, 0.9, 0.4), bag, 0, -0.07, 0.08);
  add(pack, new THREE.BoxGeometry(0.2, 0.012, 0.012), bagTrim, 0, 0.01, 0.098);
  for (const s of look.backpack === false ? [] : [-1, 1]) {
    add(torso, new THREE.TorusGeometry(0.155, 0.014, 6, 18, Math.PI).rotateZ(-Math.PI / 2).rotateY(Math.PI / 2).scale(1, 1.15, 0.86), bag, s * 0.1, 0.34, 0);
  }

  // 頭
  const head = new THREE.Group();
  head.position.y = 0.72;
  torso.add(head);
  const headY = head.position.y;
  add(head, ball(0.112).scale(0.92, 1.12, 1), skin);
  add(head, ball(0.03).scale(0.5, 1, 0.8), skin, -0.104, -0.01, 0.01);
  add(head, ball(0.03).scale(0.5, 1, 0.8), skin, 0.104, -0.01, 0.01);
  add(head, new THREE.SphereGeometry(0.124, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.95, 1.08, 1.02), hair, 0, 0.012, 0.008).rotation.x = 0.32;
  add(head, ball(0.115).scale(0.93, 0.95, 0.72), hair, 0, 0.01, 0.038);
  for (let k = -2; k <= 2; k++) {
    const f = add(head, ball(0.036).scale(0.95, 0.85, 0.55), hair, k * 0.037, 0.082 - Math.abs(k) * 0.006, -0.088 + Math.abs(k) * 0.012);
    f.rotation.z = k * -0.22;
  }
  if (look.longHair) {
    add(head, new THREE.CapsuleGeometry(0.036, 0.15, 4, 10), hair, 0, -0.04, 0.15).rotation.x = -0.22;
    add(head, ball(0.03), hair, 0, 0.06, 0.13);
  }
  const dark = new THREE.MeshBasicMaterial({ color: '#241c1a' });
  for (const s of [-1, 1]) {
    add(head, ball(0.0115).scale(0.9, 1.35, 0.5), dark, s * 0.038, 0.002, -0.1065);
    add(head, new THREE.BoxGeometry(0.032, 0.006, 0.008), hair, s * 0.038, 0.036, -0.105);
  }
  add(head, ball(0.012).scale(0.8, 1, 1), skin, 0, -0.022, -0.114);
  add(head, new THREE.BoxGeometry(0.03, 0.005, 0.006), std('#b5705f'), 0, -0.055, -0.103);

  let phase = 0;
  let idle = 0;
  let gait = 0; // 0 站著、1 走路、2 跑步
  let air = 0;
  const lerp = THREE.MathUtils.lerp;
  const updateAnimation = (dt: number, speed: number, isGrounded: boolean) => {
    idle += dt;
    const want = speed < 0.2 ? 0 : speed < 7 ? 1 : 2;
    gait = lerp(gait, want, 1 - Math.exp(-9 * dt));
    air = lerp(air, isGrounded ? 0 : 1, 1 - Math.exp(-14 * dt));
    const walk = Math.min(1, gait);
    const run = Math.max(0, gait - 1);
    phase += dt * (walk * 8.2 + run * 3.4);

    const swing = walk * (0.46 + run * 0.28);
    const ground = 1 - air;
    const pose = (l: Limb, p: number) => {
      l.upper.rotation.x = Math.sin(p) * swing * ground + air * 0.35;
      // 往前擺的那一段才彎膝蓋
      l.lower.rotation.x = -(Math.max(0, Math.cos(p)) * (0.75 + run * 0.65) * walk + 0.04) * ground - air * 0.7;
    };
    pose(legL, phase);
    pose(legR, phase + Math.PI);
    const reach = (l: Limb, p: number) => {
      l.upper.rotation.x = Math.sin(p) * swing * 0.85 * ground - air * 0.4 + Math.sin(idle * 1.5) * 0.015;
      l.lower.rotation.x = 0.16 + walk * 0.2 + run * 0.95 + air * 0.5;
    };
    reach(armL, phase + Math.PI);
    reach(armR, phase);

    const bob = Math.abs(Math.cos(phase)) * walk * (0.022 + run * 0.025) * ground;
    body.position.y = bob - walk * 0.018;
    torso.rotation.x = -(walk * 0.03 + run * 0.13);
    torso.rotation.y = Math.sin(phase) * walk * 0.07;
    head.rotation.y = -torso.rotation.y;
    head.rotation.x = run * 0.1;
    head.position.y = headY + Math.sin(idle * 1.5) * 0.003;
    torso.scale.z = 1 + Math.sin(idle * 1.5) * 0.008;
  };

  mergeParts(body);
  updateAnimation(0.016, 0, true);
  return { root, head, updateAnimation };
}

/** 同一個關節上同材質的零件合成一個網格，減少繪製次數 */
function mergeParts(root: THREE.Object3D) {
  const joints: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Group) joints.push(o);
  });
  for (const joint of joints) {
    const byMat = new Map<THREE.Material, THREE.Mesh[]>();
    for (const c of joint.children) {
      if (c instanceof THREE.Mesh) byMat.set(c.material, [...(byMat.get(c.material) ?? []), c]);
    }
    for (const [mat, parts] of byMat) {
      if (parts.length < 2) continue;
      const geos = parts.map((m) => {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        return g.applyMatrix4(m.matrix);
      });
      const merged = new THREE.Mesh(mergeGeometries(geos), mat);
      merged.castShadow = true;
      joint.remove(...parts);
      joint.add(merged);
    }
  }
}
