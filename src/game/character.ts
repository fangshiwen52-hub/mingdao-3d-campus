import * as THREE from 'three';
import { FACE_Y, REST, bodyGeometry } from './bodyMesh';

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

/** 手機用較粗的網格，載入與繪製都省 */
const COARSE = window.matchMedia('(pointer: coarse)').matches;
const HIP = REST.hip;
const THIGH = REST.thigh;
const SHIN = 0.45; // 膝蓋到鞋底

// 眼睛畫成一張小貼圖，遠近都清楚；通用造型，不對應任何真人
let eyeMap: THREE.CanvasTexture | null = null;
function eyeTexture(): THREE.CanvasTexture {
  if (eyeMap) return eyeMap;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9e4df';
  g.fillRect(0, 0, 256, 128);
  const iris = g.createRadialGradient(128, 64, 4, 128, 64, 20);
  iris.addColorStop(0, '#0d0807');
  iris.addColorStop(0.42, '#120b09');
  iris.addColorStop(0.5, '#4a2d1d');
  iris.addColorStop(0.9, '#2c1a12');
  iris.addColorStop(1, 'rgba(44,26,18,0)');
  g.fillStyle = iris;
  g.fillRect(100, 36, 56, 56);
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.beginPath();
  g.arc(134, 57, 3, 0, 7);
  g.fill();
  eyeMap = new THREE.CanvasTexture(c);
  eyeMap.colorSpace = THREE.SRGBColorSpace;
  return eyeMap;
}

/**
 * 學生角色，身高約 1.7 m。藍色運動上衣、袖口白線與淺色短褲參考學校活動照片的運動服樣式，
 * 是簡化示意；臉部是通用造型，不對應任何真人。
 */
export function createPlayerRig(look: { longHair?: boolean; backpack?: boolean; hair?: string; skin?: string; detail?: boolean } = {}): PlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const detail = look.detail !== false;
  const skinColor = look.skin ?? '#e8b592';
  const hairColor = look.hair ?? '#1d191b';

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 24),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const joint = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const leg = (side: number): Limb => {
    const upper = joint(body, side * REST.hipX, HIP);
    const lower = joint(upper, 0, -THIGH);
    return { upper, lower, foot: joint(lower, 0, -REST.shin) };
  };
  const legL = leg(-1);
  const legR = leg(1);
  const torso = joint(body, 0, HIP);
  const arm = (side: number): Limb => {
    const upper = joint(torso, side * REST.shoulderX, REST.shoulderY - HIP);
    upper.rotation.z = side * REST.armTilt;
    return { upper, lower: joint(upper, 0, -REST.upperArm) };
  };
  const armL = arm(-1);
  const armR = arm(1);
  const head = joint(torso, 0, REST.neck - HIP);
  const headY = head.position.y;

  // 骨架順序與 bodyMesh 的 BONE 一致；此刻的姿勢就是網格的初始姿勢
  const bones = [body, torso, head, armL.upper, armL.lower, armR.upper, armR.lower, legL.upper, legL.lower, legL.foot!, legR.upper, legR.lower, legR.foot!];
  root.updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh(
    bodyGeometry({ longHair: !!look.longHair, backpack: look.backpack !== false, hair: hairColor, skin: skinColor, fine: detail && !COARSE }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  root.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones as unknown as THREE.Bone[]));

  // 臉上會動的部分：眼珠、眼皮、眉毛
  const face = joint(head, 0, FACE_Y - REST.neck);
  const eyeMat = new THREE.MeshStandardMaterial({ map: eyeTexture(), roughness: 0.25 });
  const lidMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.7 });
  const lash = new THREE.MeshStandardMaterial({ color: '#1c1412', roughness: 0.9 });
  const lids: THREE.Group[] = [];
  const brows = joint(face, 0, 0);
  for (const s of [-1, 1]) {
    // 球面貼圖中央轉到正前方（-Z）
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 18, 14).rotateY(Math.PI / 2).scale(1.1, 1, 1), eyeMat);
    eye.position.set(s * 0.0325, -0.0005, -0.0745);
    face.add(eye);
    const upperLid = new THREE.Mesh(new THREE.TorusGeometry(0.0138, 0.0013, 5, 14, Math.PI * 0.8).rotateZ(Math.PI * 0.1).scale(1.12, 0.5, 1), lash);
    upperLid.position.set(s * 0.0325, 0.0005, -0.0855);
    face.add(upperLid);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0028, 0.025, 3, 8).rotateZ(Math.PI / 2 + s * 0.1).scale(1, 1, 0.6), new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.9 }));
    brow.position.set(s * 0.033, 0.0245, -0.0885);
    brow.rotation.y = s * -0.5;
    brows.add(brow);
    if (detail) {
      const lid = joint(face, s * 0.0325, -0.0005, -0.0745);
      lid.visible = false;
      lid.add(new THREE.Mesh(new THREE.SphereGeometry(0.0134, 14, 10).scale(1.12, 1, 1), lidMat));
      lids.push(lid);
    }
  }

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
    // 眨眼與眉毛的小動作
    const blink = idle % 3.7 < 0.13 || (idle % 11.3 > 5 && idle % 11.3 < 5.12);
    for (const lid of lids) lid.visible = blink;
    brows.position.y = (0.5 + 0.5 * Math.sin(idle * 0.5)) * 0.0015 + run * 0.002;
  };

  updateAnimation(0.016, 0, true);
  return { root, head, updateAnimation };
}

