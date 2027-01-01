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
  foot?: THREE.Group;
}

const HIP = 0.86;
const THIGH = 0.41;
const SHIN = 0.445; // 膝蓋到鞋底
const SHOULDER = 1.31;

/**
 * 學生角色，身高約 1.7 m。藍色運動上衣、袖口白線與淺藍短褲參考學校活動照片的運動服樣式，
 * 是簡化示意；臉部是通用造型，不對應任何真人。
 */
export function createPlayerRig(look: { longHair?: boolean; backpack?: boolean; hair?: string; skin?: string; detail?: boolean } = {}): PlayerRig {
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
    const foot = new THREE.Group();
    foot.position.y = -0.37;
    lower.add(foot);
    add(foot, new THREE.CapsuleGeometry(0.05, 0.13, 4, 12).rotateX(Math.PI / 2).scale(1, 0.85, 1), shoe, 0, -0.022, -0.045);
    add(foot, new THREE.BoxGeometry(0.1, 0.025, 0.24), sole, 0, -0.062, -0.045);
    return { upper, lower, foot };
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

  // 後背包：貼著背面，背帶沿肩膀、胸前、腋下的身體表面走，不穿進衣服
  if (look.backpack !== false) {
    const pack = new THREE.Group();
    pack.position.set(0, 0.29, 0.191);
    torso.add(pack);
    add(pack, new THREE.CapsuleGeometry(0.12, 0.17, 6, 16).scale(1, 1, 0.64), bag);
    add(pack, new THREE.CapsuleGeometry(0.085, 0.06, 6, 14).scale(1.02, 0.9, 0.4), bag, 0, -0.07, 0.072);
    add(pack, new THREE.BoxGeometry(0.18, 0.012, 0.012), bagTrim, 0, 0.01, 0.092);
    add(pack, new THREE.TorusGeometry(0.03, 0.007, 6, 12, Math.PI), bag, 0, 0.2, 0);
    for (const s of [-1, 1]) {
      const path = [
        [0.07, 0.455, 0.135], [0.09, 0.51, 0.075], [0.094, 0.538, 0.015], [0.095, 0.53, -0.04], [0.095, 0.49, -0.1], [0.096, 0.42, -0.113], [0.097, 0.32, -0.105],
        [0.105, 0.23, -0.096], [0.145, 0.17, -0.066], [0.172, 0.145, 0], [0.148, 0.135, 0.075], [0.085, 0.13, 0.145],
      ].map(([x, y, z]) => new THREE.Vector3(x * s, y, z));
      add(torso, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 40, 0.012, 6), bag);
    }
  }

  // 頭
  const head = new THREE.Group();
  head.position.y = 0.72;
  torso.add(head);
  const headY = head.position.y;
  const skull = new THREE.SphereGeometry(0.112, 28, 22).scale(0.92, 1.12, 1);
  { // 下半臉往下巴收窄，輪廓才不是一顆圓球
    const at = skull.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const y = at.getY(i);
      const t = THREE.MathUtils.clamp(-y / 0.125, 0, 1);
      at.setX(i, at.getX(i) * (1 - t * t * 0.16));
      at.setY(i, y * (1 + t * 0.05));
      if (at.getZ(i) > 0) at.setZ(i, at.getZ(i) * (1 - t * 0.25));
    }
    skull.computeVertexNormals();
  }
  add(head, skull, skin);
  add(head, ball(0.03).scale(0.5, 1, 0.8), skin, -0.104, -0.01, 0.01);
  add(head, ball(0.03).scale(0.5, 1, 0.8), skin, 0.104, -0.01, 0.01);
  add(head, new THREE.SphereGeometry(0.124, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.95, 1.08, 1.02), hair, 0, 0.012, 0.008).rotation.x = 0.32;
  add(head, ball(0.115).scale(0.93, 0.95, 0.72), hair, 0, 0.01, 0.038);
  for (let k = -3; k <= 3; k++) { // 瀏海貼著額頭的弧度
    const a = k * 0.27;
    add(head, ball(0.034).scale(0.9, 1.05, 0.42).rotateZ(-0.3).rotateY(-a), hair, Math.sin(a) * 0.1, 0.078 - Math.abs(k) * 0.003, -Math.cos(a) * 0.101);
  }
  if (look.longHair) {
    add(head, new THREE.CapsuleGeometry(0.036, 0.15, 4, 10), hair, 0, -0.04, 0.15).rotation.x = -0.22;
    add(head, ball(0.03), hair, 0, 0.06, 0.13);
  }
  // 臉：眼白、虹膜、眉毛、鼻樑與微笑的嘴，是通用造型
  const dark = new THREE.MeshBasicMaterial({ color: '#2a1d18' });
  const detail = look.detail !== false;
  const lids: THREE.Group[] = [];
  const brows = new THREE.Group();
  head.add(brows);
  for (const s of [-1, 1]) {
    add(head, ball(0.0165).scale(1.2, 0.82, 0.38), white, s * 0.038, 0.002, -0.1);
    add(head, ball(0.0098).scale(0.95, 1.12, 0.42), dark, s * 0.0375, 0.002, -0.1045);
    add(head, new THREE.TorusGeometry(0.0195, 0.0022, 5, 12, Math.PI * 0.72).rotateZ(Math.PI * 0.14).scale(1, 0.72, 1), dark, s * 0.038, 0.001, -0.1045);
    add(brows, new THREE.CapsuleGeometry(0.0035, 0.026, 3, 6).rotateZ(Math.PI / 2 - s * -0.1).scale(1, 1, 0.7), hair, s * 0.039, 0.033, -0.1055);
    if (detail) {
      add(head, ball(0.003), new THREE.MeshBasicMaterial({ color: '#ffffff' }), s * 0.0375 + 0.0035, 0.0065, -0.1088);
      const lid = new THREE.Group();
      lid.position.set(s * 0.038, 0.002, -0.1005);
      lid.visible = false;
      add(lid, ball(0.0185).scale(1.16, 0.84, 0.52), skin);
      add(lid, new THREE.BoxGeometry(0.03, 0.0025, 0.004), dark, 0, -0.004, -0.0092);
      head.add(lid);
      lids.push(lid);
    }
  }
  add(head, new THREE.CapsuleGeometry(0.0068, 0.02, 3, 8).rotateX(-0.28), skin, 0, -0.013, -0.1115);
  add(head, ball(0.0115).scale(1.05, 0.8, 0.9), skin, 0, -0.026, -0.1145);
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.045, -0.1035);
  head.add(mouth);
  add(mouth, new THREE.TorusGeometry(0.0225, 0.0031, 6, 14, Math.PI * 0.64).rotateZ(Math.PI * 1.18).rotateX(-0.3), std('#b0594f', 0.5));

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
    const swing = walk * (0.44 + run * 0.26);
    // 步頻跟著實際速度走，腳才不會在地上滑；太快時設上限，改由步幅表現
    const pace = (Math.PI * speed) / (2 * Math.sin(Math.max(0.2, swing)) * (THIGH + SHIN));
    phase += dt * walk * THREE.MathUtils.clamp(pace, 5, 9.5 + run * 3);

    const ground = 1 - air;
    const pose = (l: Limb, p: number): number => {
      const s = Math.sin(p);
      // 擺盪期彎膝把腳提起來，腳跟著地時幾乎打直，承重時再微彎
      const lift = Math.max(0, Math.cos(p + 0.4));
      const load = Math.max(0, -Math.cos(p - 0.5));
      const hip = (s * swing + walk * 0.06 + lift * walk * 0.12) * ground + air * 0.35;
      const knee = (lift * (0.9 + run * 0.65) * walk + load * walk * (0.1 + run * 0.18) + 0.04) * ground + air * 0.7;
      l.upper.rotation.x = hip;
      l.lower.rotation.x = -knee;
      // 腳跟先著地、腳尖最後離地
      const pitch = (s > 0 ? s * 0.28 : s * 0.5) * walk * ground - air * 0.3;
      l.foot!.rotation.x = THREE.MathUtils.clamp(pitch - hip + knee, -0.6, 0.6);
      return THIGH * Math.cos(hip) + SHIN * Math.cos(hip - knee) + Math.max(0, -pitch) * 0.1;
    };
    const reach2 = Math.max(pose(legL, phase), pose(legR, phase + Math.PI));
    const reach = (l: Limb, side: number, p: number) => {
      const s = Math.sin(p - 0.15);
      l.upper.rotation.x = s * swing * 0.72 * ground - air * 0.4 + Math.sin(idle * 1.5 + side) * 0.015;
      l.upper.rotation.z = side * (0.09 + run * 0.06 + air * 0.25);
      l.lower.rotation.x = 0.16 + walk * (0.14 + Math.max(0, s) * 0.22) + run * 0.9 + air * 0.5;
    };
    reach(armL, -1, phase + Math.PI);
    reach(armR, 1, phase);

    // 身體高度由踩地的那隻腳決定，走路自然起伏；跑步多一點騰空
    const hop = Math.abs(Math.cos(phase)) * run * 0.05;
    body.position.y = ((reach2 - THIGH - SHIN) * 0.9 + hop) * ground;
    const sway = Math.cos(phase);
    body.position.x = sway * walk * (1 - run * 0.5) * 0.014 + Math.sin(idle * 0.55) * 0.006 * (1 - walk);
    torso.rotation.x = -(walk * 0.035 + run * 0.13);
    torso.rotation.y = Math.sin(phase) * walk * 0.08;
    torso.rotation.z = -sway * walk * 0.018;
    // 站著時偶爾轉頭看看四周，走路時頭保持朝前
    const glance = Math.sin(idle * 0.43) * Math.max(0, Math.sin(idle * 0.17)) * 0.35 * (1 - walk);
    head.rotation.y = glance - torso.rotation.y;
    head.rotation.z = -torso.rotation.z;
    head.rotation.x = run * 0.1 + Math.sin(idle * 0.9) * 0.012;
    head.position.y = headY + Math.sin(idle * 1.5) * 0.003;
    torso.scale.z = 1 + Math.sin(idle * 1.5) * 0.008;
    // 眨眼、笑容深淺與眉毛的小動作
    const blink = idle % 3.7 < 0.13 || (idle % 11.3 > 5 && idle % 11.3 < 5.12);
    for (const lid of lids) lid.visible = blink;
    const smile = 0.5 + 0.5 * Math.sin(idle * 0.5);
    mouth.scale.set(1 + smile * 0.14 * (1 - run), 0.85 + smile * 0.25 + run * 0.35, 1);
    brows.position.y = smile * 0.0025 + run * 0.003;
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
