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

// 眼睛畫成一張小貼圖，放大虹膜並加上眼皮柔和陰影，遠近都自然溫和；通用造型，不對應任何真人
let eyeMap: THREE.CanvasTexture | null = null;
function eyeTexture(): THREE.CanvasTexture {
  if (eyeMap) return eyeMap;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ece8e3';
  g.fillRect(0, 0, 256, 128);
  // 放大虹膜（半徑 29 px），讓眼神柔和不露整圈眼白
  const iris = g.createRadialGradient(128, 66, 5, 128, 66, 29);
  iris.addColorStop(0, '#0f0a08');
  iris.addColorStop(0.38, '#170f0c');
  iris.addColorStop(0.5, '#4c3020');
  iris.addColorStop(0.86, '#2b1b13');
  iris.addColorStop(1, 'rgba(43,27,19,0)');
  g.fillStyle = iris;
  g.fillRect(92, 30, 72, 72);
  // 上眼皮投影陰影，避免瞪眼感
  const topShade = g.createLinearGradient(0, 28, 0, 62);
  topShade.addColorStop(0, 'rgba(32,22,18,0.42)');
  topShade.addColorStop(1, 'rgba(32,22,18,0)');
  g.fillStyle = topShade;
  g.fillRect(0, 0, 256, 62);
  // 柔和眼高光
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.beginPath();
  g.arc(136, 56, 4.2, 0, 7);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.45)';
  g.beginPath();
  g.arc(121, 74, 2.0, 0, 7);
  g.fill();
  eyeMap = new THREE.CanvasTexture(c);
  eyeMap.colorSpace = THREE.SRGBColorSpace;
  return eyeMap;
}

/** 兩端變細、平或微彎的自然眉毛幾何 */
function createBrowGeometry(side: number): THREE.BufferGeometry {
  const segs = 12;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; // 0 內側 → 1 外側
    const x = (t - 0.5) * 0.03 * side;
    const arch = Math.sin(t * Math.PI) * 0.0022 - t * 0.0004;
    const z = -Math.pow(t - 0.3, 2) * 0.006;
    pts.push(new THREE.Vector3(x, arch, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, segs, 0.0024, 6, false);
  const pos = g.getAttribute('position');
  const ring = 7; // radialSegments + 1
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const taper = 0.25 + 0.75 * Math.sin(t * Math.PI);
    const center = curve.getPoint(t);
    for (let j = 0; j < ring; j++) {
      const idx = i * ring + j;
      pos.setXYZ(
        idx,
        center.x + (pos.getX(idx) - center.x) * taper,
        center.y + (pos.getY(idx) - center.y) * taper * 0.78,
        center.z + (pos.getZ(idx) - center.z) * taper * 0.65,
      );
    }
  }
  g.computeVertexNormals();
  return g;
}

/** 為皮膚頂點加上簡化次表面散射（暖膚邊緣透光，只作用於膚色頂點不影響衣服與頭髮） */
function applySkinSSS(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'md-skin-sss';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkinCol;\nvarying vec3 vSkinPos;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
#ifdef USE_COLOR
  vSkinCol = color;
#else
  vSkinCol = vec3(0.0);
#endif
vSkinPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkinCol;\nvarying vec3 vSkinPos;')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
float isSkin = smoothstep(0.08, 0.18, vSkinCol.r - vSkinCol.b) * smoothstep(0.45, 0.68, vSkinCol.r);
if (isSkin > 0.01) {
  vec3 vDir = normalize(cameraPosition - vSkinPos);
  float rim = pow(clamp(1.0 - max(dot(normalize(vNormal), vDir), 0.0), 0.0, 1.0), 2.4);
  float litAmt = clamp(dot(reflectedLight.directDiffuse, vec3(0.3, 0.59, 0.11)), 0.0, 1.0);
  reflectedLight.directDiffuse += vec3(0.95, 0.42, 0.30) * isSkin * rim * (0.12 + litAmt * 0.24);
}`,
      );
  };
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
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  applySkinSSS(bodyMat);
  const mesh = new THREE.SkinnedMesh(
    bodyGeometry({ longHair: !!look.longHair, backpack: look.backpack !== false, hair: hairColor, skin: skinColor, fine: detail && !COARSE }),
    bodyMat,
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  root.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones as unknown as THREE.Bone[]));

  // 臉上會動的部分：放大虹膜眼珠、貼合上下眼皮（消除整圈眼白瞪人感）、柔和細淡漸細眉毛
  const face = joint(head, 0, FACE_Y - REST.neck);
  const eyeMat = new THREE.MeshStandardMaterial({ map: eyeTexture(), roughness: 0.22 });
  const lidMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.72 });
  const lash = new THREE.MeshStandardMaterial({ color: '#241916', roughness: 0.9 });
  const browColor = new THREE.Color(hairColor).lerp(new THREE.Color(skinColor), 0.24);
  const browMat = new THREE.MeshStandardMaterial({ color: browColor, roughness: 0.9 });
  const eyes: THREE.Object3D[] = [];
  const lids: THREE.Group[] = [];
  const brows = joint(face, 0, 0);
  for (const s of [-1, 1]) {
    // 球面貼圖中央轉到正前方（-Z）
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0132, 18, 14).rotateY(Math.PI / 2).scale(1.12, 1, 1), eyeMat);
    eye.position.set(s * 0.0325, -0.0005, -0.0762);
    face.add(eye);
    eyes.push(eye);
    // 上眼皮輕蓋虹膜上緣（膚色弧面 + 細睫毛緣，保留清楚明亮眼神）
    const upperCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.0138, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.24).rotateX(-0.56).scale(1.12, 1.0, 1.0),
      lidMat,
    );
    upperCap.position.set(s * 0.0325, -0.0005, -0.0762);
    face.add(upperCap);
    const upperLid = new THREE.Mesh(new THREE.TorusGeometry(0.0139, 0.0013, 5, 14, Math.PI * 0.8).rotateZ(Math.PI * 0.1).scale(1.12, 0.44, 1), lash);
    upperLid.position.set(s * 0.0325, 0.0032, -0.0872);
    face.add(upperLid);
    // 下眼皮輕觸虹膜下緣，不露出下方整條眼白
    const lowerLid = new THREE.Mesh(new THREE.TorusGeometry(0.0136, 0.0016, 5, 12, Math.PI * 0.72).rotateZ(Math.PI * 1.14).scale(1.1, 0.34, 1), lidMat);
    lowerLid.position.set(s * 0.0325, -0.0062, -0.086);
    face.add(lowerLid);
    // 較靠近眼睛、較長較淡、兩端漸細、平或微彎的眉毛
    const brow = new THREE.Mesh(createBrowGeometry(s), browMat);
    brow.position.set(s * 0.0325, 0.0172, -0.0875);
    brow.rotation.y = s * -0.34;
    brows.add(brow);
    if (detail) {
      // 眨眼時隱藏眼珠並蓋上完整膚色眼皮＋閉眼睫毛線，絕不會露出白框
      const lid = joint(face, s * 0.0325, -0.0005, -0.0762);
      lid.visible = false;
      lid.add(new THREE.Mesh(new THREE.SphereGeometry(0.0148, 14, 10).scale(1.12, 1, 1), lidMat));
      const closedLash = new THREE.Mesh(new THREE.TorusGeometry(0.0146, 0.0012, 5, 12, Math.PI * 0.7).rotateZ(Math.PI * 1.15).scale(1.12, 0.28, 1), lash);
      closedLash.position.set(0, -0.002, -0.0108);
      lid.add(closedLash);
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
    const stand = 1 - walk;
    const pose = (l: Limb, p: number, relaxed: boolean): number => {
      const s = Math.sin(p);
      // 擺盪期彎膝把腳提起來，腳跟著地時幾乎打直，承重時再微彎；站姿重心略偏右腳、左膝微彎放鬆
      const lift = Math.max(0, Math.cos(p + 0.4));
      const load = Math.max(0, -Math.cos(p - 0.5));
      const idleHip = relaxed ? 0.065 : -0.012;
      const idleKnee = relaxed ? 0.11 : 0.025;
      const hip = (s * swing + walk * 0.06 + lift * walk * 0.12 + idleHip * stand) * ground + air * 0.35;
      const knee = (lift * (0.9 + run * 0.65) * walk + load * walk * (0.1 + run * 0.18) + 0.04 + idleKnee * stand) * ground + air * 0.7;
      l.upper.rotation.x = hip;
      l.lower.rotation.x = -knee;
      // 腳跟先著地、腳尖最後離地；站姿雙腳微外開自然
      const pitch = (s > 0 ? s * 0.28 : s * 0.5) * walk * ground - air * 0.3;
      l.foot!.rotation.x = THREE.MathUtils.clamp(pitch - hip + knee, -0.6, 0.6);
      l.upper.rotation.z = (relaxed ? -0.035 : 0.02) * stand;
      return THIGH * Math.cos(hip) + SHIN * Math.cos(hip - knee) + Math.max(0, -pitch) * 0.1;
    };
    const reach2 = Math.max(pose(legL, phase, true), pose(legR, phase + Math.PI, false));
    const breath = Math.sin(idle * 1.45);
    const reach = (l: Limb, side: number, p: number) => {
      const s = Math.sin(p - 0.15);
      // 站姿手肘微彎、左右微不對稱，搭配呼吸起伏
      const elbowRest = side < 0 ? 0.22 : 0.17;
      l.upper.rotation.x = s * swing * 0.72 * ground - air * 0.4 + breath * 0.02 * stand + (side < 0 ? 0.04 : -0.02) * stand;
      l.upper.rotation.z = side * (0.08 + breath * 0.012 * stand + run * 0.06 + air * 0.25);
      l.lower.rotation.x = elbowRest + walk * (0.1 + Math.max(0, s) * 0.22) + run * 0.9 + air * 0.5;
    };
    reach(armL, -1, phase + Math.PI);
    reach(armR, 1, phase);

    // 身體高度由踩地的那隻腳決定，走路自然起伏；站姿重心略偏右腳
    const hop = Math.abs(Math.cos(phase)) * run * 0.05;
    body.position.y = ((reach2 - THIGH - SHIN) * 0.9 + hop) * ground;
    const sway = Math.cos(phase);
    body.position.x = sway * walk * (1 - run * 0.5) * 0.014 + (0.016 + Math.sin(idle * 0.55) * 0.005) * stand;
    torso.rotation.x = -(walk * 0.035 + run * 0.13) + breath * 0.012 * stand;
    torso.rotation.y = Math.sin(phase) * walk * 0.08 + 0.025 * stand;
    torso.rotation.z = -sway * walk * 0.018 - 0.024 * stand;
    // 站著時偶爾轉頭看看四周，走路時頭保持朝前
    const glance = Math.sin(idle * 0.43) * Math.max(0, Math.sin(idle * 0.17)) * 0.35 * stand;
    head.rotation.y = glance - torso.rotation.y;
    head.rotation.z = -torso.rotation.z * 0.8;
    head.rotation.x = run * 0.1 + breath * 0.014;
    head.position.y = headY + breath * 0.004;
    torso.scale.z = 1 + breath * 0.014;
    // 眨眼時隱藏眼珠避免白框露出
    const blink = idle % 3.7 < 0.13 || (idle % 11.3 > 5 && idle % 11.3 < 5.12);
    for (let i = 0; i < lids.length; i++) {
      lids[i].visible = blink;
      if (eyes[i]) eyes[i].visible = !blink;
    }
    brows.position.y = (0.5 + 0.5 * Math.sin(idle * 0.5)) * 0.0012 + run * 0.002;
  };

  updateAnimation(0.016, 0, true);
  return { root, head, updateAnimation };
}

