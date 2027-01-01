import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { createPlayerRig, type PlayerRig } from './character';

const PHONE = window.matchMedia('(pointer: coarse)').matches;

export type PlayerGender = 'male' | 'female';

export interface DualPlayerRig extends PlayerRig {
  setGender: (g: PlayerGender) => void;
  getGender: () => PlayerGender;
  isVRMLoaded: () => boolean;
}

const MODEL_URL: Record<PlayerGender, string> = {
  male: './models/male.vrm',
  female: './models/female.vrm',
};

/**
 * 建立貼合曲線表面的扁平寬肩帶幾何（非細圓管），無扭轉地繞過前胸、肩頂、背部與腋下肋側
 */
function buildFlatStrapGeometry(points: THREE.Vector3[], sideSign: number, halfW: number, halfT: number, anchorX: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.45);
  const segs = 28;
  // 略帶倒角的扁平寬帶剖面（寬度遠大於厚度，邊緣柔順反光）
  const profile: Array<[number, number]> = [
    [-halfW, 0],
    [-halfW * 0.82, halfT],
    [halfW * 0.82, halfT],
    [halfW, 0],
    [halfW * 0.82, -halfT],
    [-halfW * 0.82, -halfT],
  ];
  const pn = profile.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const tang = new THREE.Vector3();
  const out = new THREE.Vector3();
  const side = new THREE.Vector3();
  const nrm = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, tang).normalize();
    // 以脊椎至肩峰中線作為外法線基準，前胸朝 +Z、肩頂朝 +Y、背後朝 -Z、腋側朝 ±X，避免整圈旋轉扭結
    const ay = THREE.MathUtils.clamp(p.y, -0.16, 0.08);
    out.set(p.x - sideSign * anchorX, p.y - ay, p.z).normalize();
    side.crossVectors(tang, out);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    nrm.crossVectors(side, tang).normalize();
    if (nrm.dot(out) < 0) nrm.negate();
    for (const [u, v] of profile) {
      pos.push(
        p.x + side.x * u + nrm.x * v,
        p.y + side.y * u + nrm.y * v,
        p.z + side.z * u + nrm.z * v,
      );
    }
  }
  for (let i = 0; i < segs; i++) {
    const r0 = i * pn;
    const r1 = (i + 1) * pn;
    for (let j = 0; j < pn; j++) {
      const jn = (j + 1) % pn;
      const a = r0 + j;
      const b = r0 + jn;
      const c = r1 + jn;
      const d = r1 + j;
      idx.push(a, c, b, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 依性別實測壓縮後 VRM（含父骨骼 rest 旋轉修正後的真實 upperChest 世界原點，並排除手臂權重）的純軀幹表面建立書包：
 * - male (uc=[0, 1.2561, 0.0066], s=0.9978, leftUpperArm X=0.146):
 *     |x|=0.082 backZ=-0.101..-0.104 (spine center -0.114),
 *     frontZ: y=0.150→0.017, y=0.125→0.028, y=0.100→0.043, y=0.075→0.061, y=0.050→0.080,
 *             y=0.025→0.087, y=0.000→0.093, y=-0.050→0.096, y=-0.100→0.099, y=-0.150→0.101
 *     rib y=-0.14: ang30(0.073,0.101) ang60(0.133,0.054) ang90(0.144,0.001) ang120(0.128,-0.049) ang150(0.069,-0.101)
 * - female (uc=[0, 1.2135, 0.0046], s=1.0426, leftUpperArm X=0.0932):
 *     |x|=0.066 backZ=-0.078..-0.084 (spine center -0.097),
 *     frontZ: y=0.125→0.027, y=0.100→0.033, y=0.075→0.076, y=0.050→0.098, y=0.025→0.113,
 *             y=-0.025→0.123, y=-0.075→0.112, y=-0.125→0.104, y=-0.150→0.103
 *     rib y=-0.14: ang30(0.060,0.104) ang60(0.112,0.058) ang90(0.120,0.009) ang120(0.095,-0.056) ang150(0.059,-0.084)
 */
function createBackpack(gender: PlayerGender, scaleFactor: number): THREE.Group {
  const g = new THREE.Group();
  const bagMat = new THREE.MeshStandardMaterial({ color: '#1a2333', roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#141c2b', roughness: 0.65, side: THREE.DoubleSide });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#d8b24c', roughness: 0.45, metalness: 0.25 });

  // 書包主體依世界公尺反算，保持尺寸比例一致
  const k = scaleFactor > 0.01 ? 1 / scaleFactor : 1;
  const isF = gender === 'female';
  const spec = isF
    ? { w: 0.215 * k, h: 0.285 * k, d: 0.092 * k, backZ: -0.084, packY: -0.018 }
    : { w: 0.24 * k, h: 0.31 * k, d: 0.105 * k, backZ: -0.106, packY: -0.022 };

  // 書包內側面（+Z 面）貼齊背部實測表面（微嵌 4mm，絕不浮空也絕不埋入胸腔）
  const packCenterZ = spec.backZ + 0.004 - spec.d * 0.5;
  const pack = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, spec.d), bagMat);
  pack.position.set(0, spec.packY, packCenterZ);
  pack.castShadow = true;
  pack.receiveShadow = true;
  pack.frustumCulled = false;
  g.add(pack);

  const pocketD = 0.028 * k;
  const pocketZ = packCenterZ - spec.d * 0.5 - pocketD * 0.42;
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.78, spec.h * 0.42, pocketD), trimMat);
  pocket.position.set(0, spec.packY - spec.h * 0.2, pocketZ);
  pocket.castShadow = true;
  pocket.frustumCulled = false;
  g.add(pocket);

  const zip = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.7, 0.011 * k, 0.01 * k), accentMat);
  zip.position.set(0, spec.packY - spec.h * 0.02, pocketZ - pocketD * 0.55);
  zip.frustumCulled = false;
  g.add(zip);

  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.048 * k, 0.022 * k, 0.008 * k), new THREE.MeshStandardMaterial({ color: '#e9ecef', roughness: 0.5 }));
  tag.position.set(spec.w * 0.21, spec.packY - spec.h * 0.27, pocketZ - pocketD * 0.55);
  tag.frustumCulled = false;
  g.add(tag);

  // 扁平寬肩帶：控制點貼合實測純軀幹輪廓（+3~4mm 中心外移，搭配半厚 4mm 讓內側正好緊貼布料表面）
  const halfW = isF ? 0.016 : 0.018; // 女生寬 3.2cm、男生寬 3.6cm
  const halfT = 0.004;               // 厚度 0.8cm
  const anchorX = isF ? 0.046 : 0.055;
  for (const s of [-1, 1]) {
    const pts = isF
      ? [
          new THREE.Vector3(s * 0.065, 0.104, -0.088),
          new THREE.Vector3(s * 0.066, 0.126, -0.064),
          new THREE.Vector3(s * 0.066, 0.136, -0.022),
          new THREE.Vector3(s * 0.066, 0.122, 0.030),
          new THREE.Vector3(s * 0.066, 0.100, 0.038),
          new THREE.Vector3(s * 0.066, 0.075, 0.080),
          new THREE.Vector3(s * 0.066, 0.050, 0.102),
          new THREE.Vector3(s * 0.066, 0.025, 0.117),
          new THREE.Vector3(s * 0.066, -0.025, 0.127),
          new THREE.Vector3(s * 0.066, -0.075, 0.116),
          new THREE.Vector3(s * 0.066, -0.125, 0.108),
          new THREE.Vector3(s * 0.116, -0.140, 0.060),
          new THREE.Vector3(s * 0.124, -0.142, 0.009),
          new THREE.Vector3(s * 0.099, -0.142, -0.058),
          new THREE.Vector3(s * 0.066, -0.140, -0.088),
        ]
      : [
          new THREE.Vector3(s * 0.080, 0.118, -0.110),
          new THREE.Vector3(s * 0.082, 0.150, -0.094),
          new THREE.Vector3(s * 0.082, 0.159, -0.028),
          new THREE.Vector3(s * 0.082, 0.126, 0.031),
          new THREE.Vector3(s * 0.082, 0.100, 0.047),
          new THREE.Vector3(s * 0.082, 0.075, 0.065),
          new THREE.Vector3(s * 0.082, 0.050, 0.084),
          new THREE.Vector3(s * 0.082, 0.025, 0.091),
          new THREE.Vector3(s * 0.082, 0.000, 0.097),
          new THREE.Vector3(s * 0.082, -0.050, 0.100),
          new THREE.Vector3(s * 0.082, -0.100, 0.103),
          new THREE.Vector3(s * 0.078, -0.136, 0.104),
          new THREE.Vector3(s * 0.136, -0.140, 0.056),
          new THREE.Vector3(s * 0.148, -0.142, 0.001),
          new THREE.Vector3(s * 0.132, -0.142, -0.052),
          new THREE.Vector3(s * 0.076, -0.140, -0.108),
        ];
    const strap = new THREE.Mesh(buildFlatStrapGeometry(pts, s, halfW, halfT, anchorX), trimMat);
    strap.castShadow = true;
    strap.frustumCulled = false;
    g.add(strap);
  }
  return g;
}

/** 調整女生裙擺／襯衫下襬彈簧骨骼阻尼、重力與大腿碰撞球，防止跑步時翻飛、穿模或拉成尖角 */
function tuneFemaleSkirtSprings(vrm: VRM) {
  const sbm = vrm.springBoneManager;
  if (!sbm) return;
  const centerNode = vrm.humanoid?.getRawBoneNode('hips') ?? vrm.scene;
  const shrunk = new Set<object>();
  for (const joint of sbm.joints) {
    const nm = joint.bone.name;
    const isSkirt = /Skirt/i.test(nm) && !/CoatSkirt/i.test(nm);
    const isBlouse = /CoatSkirt/i.test(nm);
    const isHair = /Hair/i.test(nm);
    if (isHair) {
      // 急轉與急停時頭髮略微增加阻尼，避免往側邊爆開
      joint.settings.dragForce = Math.max(joint.settings.dragForce, 0.62);
      joint.center = centerNode;
      continue;
    }
    if (!isSkirt && !isBlouse) continue;
    joint.settings.stiffness = isSkirt ? 2.1 : 1.9;
    joint.settings.dragForce = isSkirt ? 0.74 : 0.7;
    joint.settings.gravityPower = isSkirt ? 0.7 : 0.45;
    joint.settings.gravityDir.set(0, -1, 0);
    joint.settings.hitRadius = isSkirt ? 0.016 : 0.015;
    // 以骨盆為相對參考系，高速奔跑時裙擺只隨步伐輕擺，不會被世界風速整片往後掀飛
    joint.center = centerNode;
    if (isSkirt) {
      for (const cg of joint.colliderGroups) {
        if (!/UpperLeg/i.test(cg.name ?? '')) continue;
        for (const col of cg.colliders) {
          if (shrunk.has(col)) continue;
          shrunk.add(col);
          const sp = col.shape as { radius?: number };
          if (typeof sp.radius === 'number') sp.radius *= 0.85;
        }
      }
    }
  }
  sbm.reset();
}

/**
 * 雙性別 VRM 1.0 學生角色（含即時切換與自動備援）：
 * - 優先載入 `/models/male.vrm` 與 `/models/female.vrm`（作者 fang，VRoid Studio 匯出）
 * - 載入完成前或失敗時自動顯示原本程式建模角色，避免空白
 */
export function createDualPlayerRig(initialGender: PlayerGender = 'male'): DualPlayerRig {
  const root = new THREE.Group();
  const vrmHolder = new THREE.Group();
  root.add(vrmHolder);

  // 腳底柔和接觸陰影
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 24),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.18, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  // 備援程式建模角色（VRM 載入完成即隱藏）
  const fallbacks = new Map<PlayerGender, PlayerRig>();
  const showFallback = (g: PlayerGender | null) => {
    if (g && !fallbacks.has(g)) {
      const rig = createPlayerRig({ longHair: g === 'female' });
      fallbacks.set(g, rig);
      root.add(rig.root);
    }
    for (const [k, rig] of fallbacks) rig.root.visible = k === g;
  };
  showFallback(initialGender);

  const headProxy = new THREE.Group();
  headProxy.position.set(0, 1.52, 0);
  root.add(headProxy);

  const loader = new GLTFLoader();
  loader.register((parser) => {
    // 貼圖改用 <img> 讀 blob：試玩連結的安全規則只允許圖片用 blob，不允許 fetch(blob)
    (parser as unknown as { textureLoader: THREE.TextureLoader }).textureLoader = new THREE.TextureLoader(loader.manager);
    return new VRMLoaderPlugin(parser);
  });

  const cache = new Map<PlayerGender, VRM>();
  const loading = new Set<PlayerGender>();
  let gender: PlayerGender = initialGender;
  let activeVrm: VRM | null = null;

  const activateVrm = (g: PlayerGender, vrm: VRM) => {
    for (const [k, v] of cache) {
      v.scene.visible = k === g;
    }
    activeVrm = vrm;
    showFallback(null);
  };

  const loadGender = (g: PlayerGender) => {
    const cached = cache.get(g);
    if (cached) {
      if (gender === g) activateVrm(g, cached);
      return;
    }
    if (loading.has(g)) return;
    loading.add(g);
    loader.load(
      MODEL_URL[g],
      (gltf) => {
        loading.delete(g);
        const vrm = gltf.userData.vrm as VRM | undefined;
        if (!vrm) return;
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        if (PHONE) {
          // 手機輕量版：合併骨架，省掉描邊和即時投影（腳下另有柔和陰影），讓人物只畫一次
          VRMUtils.combineSkeletons(gltf.scene);
        }
        // VRM 1.0 正面朝 +Z，遊戲角色正面朝 -Z，轉 180° 對齊
        vrm.scene.rotation.y = Math.PI;
        vrm.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = !PHONE;
            obj.receiveShadow = true;
            obj.frustumCulled = false;
            if (PHONE && Array.isArray(obj.material)) obj.material = obj.material.find((m) => !(m as { isOutline?: boolean }).isOutline) ?? obj.material[0];
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              // 關鍵修正：絕對不可以把 MToon 的反面描邊材質 (isOutline) 改成 DoubleSide，否則整件衣服會被深紅黑描邊殼包住！
              const mt = m as THREE.Material & { isOutline?: boolean; color?: THREE.Color; shadeColorFactor?: THREE.Color };
              if (mt.isOutline) continue;
              const nm = m.name?.toLowerCase() ?? '';
              if (nm.includes('skirt') || nm.includes('bottoms_01_cloth_03')) {
                m.side = THREE.DoubleSide;
              }
              if (nm.includes('bottoms') && mt.shadeColorFactor) {
                // 修正 VRoid 匯出時長褲／百褶裙陰影色偏淺灰（0.81），避免陽光面與背光面變成卡其色與黑褲
                mt.shadeColorFactor.setRGB(0.015, 0.025, 0.06);
              }
              if (nm.includes('skin') && mt.color) {
                // 微降晴天膚色過曝，讓日照下皮膚溫潤自然
                mt.color.multiplyScalar(0.92);
              }
            }
          }
        });

        // 依實際高度等比縮放至約 1.70 m，並讓腳底精準貼地 y = 0
        vrm.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(vrm.scene);
        const rawH = Math.max(0.2, box.max.y - box.min.y);
        const s = 1.7 / rawH;
        vrm.scene.scale.setScalar(s);
        vrm.scene.updateMatrixWorld(true);
        const grounded = new THREE.Box3().setFromObject(vrm.scene);
        vrm.scene.position.y -= grounded.min.y;
        vrm.scene.updateMatrixWorld(true);
        const baseY = vrm.scene.getWorldPosition(tmp).y - vrm.scene.position.y;
        const boneY = (n: 'leftFoot' | 'leftToes') => (vrm.humanoid?.getNormalizedBoneNode(n) ?? vrm.scene).getWorldPosition(tmp).y - baseY;
        soles.set(g, [boneY('leftFoot'), vrm.humanoid?.getNormalizedBoneNode('leftToes') ? boneY('leftToes') : boneY('leftFoot')]);

        if (g === 'female') tuneFemaleSkirtSprings(vrm);

        // 把獨立書包掛在 upperChest 或 chest 骨骼上，依性別與原始胸廓厚度定位，跟著身體自然律動
        const chest =
          vrm.humanoid?.getNormalizedBoneNode('upperChest') ??
          vrm.humanoid?.getNormalizedBoneNode('chest') ??
          vrm.humanoid?.getNormalizedBoneNode('spine');
        if (chest) {
          const bag = createBackpack(g, s);
          chest.add(bag);
        }

        vrm.scene.visible = gender === g;
        vrmHolder.add(vrm.scene);
        cache.set(g, vrm);
        if (gender === g) activateVrm(g, vrm);
      },
      undefined,
      (err) => {
        loading.delete(g);
        console.warn(`[VRM] Failed to load ${MODEL_URL[g]}, keeping procedural fallback:`, err);
      },
    );
  };

  // 依「單一高畫質版 + 即時按需載入」策略：只先載入目前選擇的性別（省下另一位約 16–17 MB 下載）；切換性別時才即時載入並快取
  loadGender(initialGender);

  const setGender = (g: PlayerGender) => {
    if (g === gender && activeVrm) return;
    gender = g;
    const cached = cache.get(g);
    if (cached) {
      activateVrm(g, cached);
    } else {
      for (const v of cache.values()) v.scene.visible = false;
      activeVrm = null;
      showFallback(g);
      loadGender(g);
    }
  };

  // 跑步一個週期（0＝該腳觸地）的關節角度，單位為度：觸地、承重、蹬地、後收、高抬膝
  const cycle = (keys: [number, number][], t: number) => {
    const u = t - Math.floor(t);
    let i = 0;
    while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
    const [a, b] = [keys[i], keys[i + 1]];
    const k = (u - a[0]) / (b[0] - a[0]);
    return THREE.MathUtils.degToRad(a[1] + (b[1] - a[1]) * k * k * (3 - 2 * k));
  };
  const RUN_HIP_M: [number, number][] = [[0, 30], [0.15, 16], [0.36, -20], [0.5, -4], [0.8, 52], [1, 30]];
  const RUN_KNEE_M: [number, number][] = [[0, 16], [0.14, 36], [0.36, 16], [0.58, 100], [0.72, 84], [0.94, 14], [1, 16]];
  // 女生百褶裙跑步：降低大腿抬高與後勾角度，讓裙擺自然輕擺不翻飛、不拉尖角
  const RUN_HIP_F: [number, number][] = [[0, 18], [0.15, 10], [0.36, -13], [0.5, -2], [0.8, 28], [1, 18]];
  const RUN_KNEE_F: [number, number][] = [[0, 12], [0.14, 24], [0.36, 12], [0.58, 72], [0.72, 58], [0.94, 10], [1, 12]];
  const RUN_ANKLE: [number, number][] = [[0, -4], [0.15, -16], [0.36, 26], [0.6, 18], [0.85, -6], [1, -4]];
  const soles = new Map<PlayerGender, [number, number]>(); // 站直時腳踝、腳趾骨骼離地高度
  const tmp = new THREE.Vector3();

  let phase = 0;
  let idle = 0;
  let gait = 0;
  let air = 0;
  const hipsHeight = new Map<PlayerGender, number>(); // 男女模型骨盆高度不同，各記一份
  let prevGrounded = true;
  let landingRecoil = 0;
  let prevYaw = root.rotation.y;
  let smoothTurn = 0;
  const lerp = THREE.MathUtils.lerp;

  const updateAnimation = (dt: number, speed: number, isGrounded: boolean) => {
    if (!activeVrm) {
      fallbacks.get(gender)?.updateAnimation(dt, speed, isGrounded);
      prevGrounded = isGrounded;
      prevYaw = root.rotation.y;
      return;
    }

    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    idle += safeDt;

    // 偵測轉彎角速度（讓跑步過彎有自然傾身）
    const dYaw = Math.atan2(Math.sin(root.rotation.y - prevYaw), Math.cos(root.rotation.y - prevYaw));
    prevYaw = root.rotation.y;
    smoothTurn = lerp(smoothTurn, THREE.MathUtils.clamp(dYaw / safeDt, -5, 5), 1 - Math.exp(-8 * safeDt));

    // 落地緩衝彈簧（從空中觸地瞬間微微屈膝吸收衝擊）
    if (!prevGrounded && isGrounded) landingRecoil = 1.0;
    prevGrounded = isGrounded;
    landingRecoil *= Math.exp(-9.5 * safeDt);

    // 區分待機 (0)、走路 (1)、跑步 (2)
    const want = speed < 0.2 ? 0 : speed < 6.8 ? 1 : 2;
    gait = lerp(gait, want, 1 - Math.exp(-9.5 * safeDt));
    air = lerp(air, isGrounded ? 0 : 1, 1 - Math.exp(-14 * safeDt));
    const walk = Math.min(1, gait);
    const run = Math.max(0, gait - 1);
    const stand = 1 - walk;
    const ground = 1 - air;

    // 走路步幅輕鬆自然；跑步步頻更快、步幅與騰空彈性更強
    const swing = walk * (0.44 + run * 0.34);
    const cadence = run > 0.15 ? speed * 1.38 : speed * 1.48;
    phase += safeDt * walk * THREE.MathUtils.clamp(cadence, 4.8, 12.2);
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const breath = Math.sin(idle * 1.55);
    const idleShift = Math.sin(idle * 0.62);

    const bone = (name: Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0]) =>
      activeVrm?.humanoid?.getNormalizedBoneNode(name) ?? null;

    // 骨盆：走路細微上下起伏 + 左右畫 8 字擺動；跑步高彈跳；待機自然重心偏移 (Contrapposto)
    const hips = bone('hips');
    if (hips) {
      const baseHipsY = hipsHeight.get(gender) ?? hips.position.y;
      hipsHeight.set(gender, baseHipsY);
      const walkBob = Math.abs(c) * 0.022 * walk * (1 - run * 0.35);
      const runBounce = Math.max(0, Math.abs(c) - 0.15) * 0.068 * run;
      const crouch = landingRecoil * 0.085;
      hips.position.y = baseHipsY + (walkBob + runBounce) * ground - crouch;
      hips.position.x = (c * 0.016 * walk + idleShift * 0.018 * stand) * ground;
      hips.rotation.y = s * (0.075 + run * 0.05) * walk * ground + idleShift * 0.03 * stand;
      hips.rotation.z = c * (0.022 + run * 0.012) * walk * ground - idleShift * 0.028 * stand;
    }

    // 脊椎與胸腔：與骨盆反向扭轉；走路微挺胸、跑步明顯前傾、過彎內傾
    const spine = bone('spine');
    const chest = bone('chest') ?? bone('upperChest');
    if (spine) {
      const lean = (0.03 * walk + 0.19 * run + landingRecoil * 0.14) * ground + air * 0.08;
      spine.rotation.x = lean + breath * 0.012 * stand;
      spine.rotation.y = -s * (0.055 + run * 0.045) * walk * ground;
      spine.rotation.z = -smoothTurn * (0.035 + run * 0.035) * walk * ground + idleShift * 0.018 * stand;
    }
    if (chest) {
      chest.rotation.x = (0.02 * walk + 0.09 * run) * ground + breath * 0.02 * stand;
      chest.rotation.y = -s * (0.04 + run * 0.035) * walk * ground;
    }

    // 頭部：走路放鬆自然、跑步穩定注視前方、待機偶爾左右張望
    const head = bone('head');
    if (head) {
      const glanceYaw = (Math.sin(idle * 0.37) * Math.max(0, Math.sin(idle * 0.16)) * 0.32) * stand;
      const glancePitch = Math.sin(idle * 0.29) * 0.035 * stand;
      head.rotation.y = glanceYaw - (spine?.rotation.y ?? 0) * 0.55;
      head.rotation.x = -(run * 0.14 + landingRecoil * 0.06) + breath * 0.014 + glancePitch;
      head.rotation.z = -(spine?.rotation.z ?? 0) * 0.45;
    }

    // 手臂：VRM 1.0 左 -Z／右 +Z 垂下；走路自然擺動、跑步大幅彎肘前後擺臂並微向身體中線收攏
    const lArm = bone('leftUpperArm');
    const rArm = bone('rightUpperArm');
    const lFore = bone('leftLowerArm');
    const rFore = bone('rightLowerArm');
    const lHand = bone('leftHand');
    const rHand = bone('rightHand');

    const armSwingAmp = walk * (0.58 + run * 0.12);
    if (lArm) {
      lArm.rotation.z = -(1.32 - breath * 0.016 * stand - run * 0.08 - air * 0.18);
      lArm.rotation.x = (s * armSwingAmp + 0.16 * run) * ground + air * 0.5;
      lArm.rotation.y = -(0.04 + run * 0.14) * Math.max(0, s);
    }
    if (rArm) {
      rArm.rotation.z = 1.32 - breath * 0.016 * stand - run * 0.08 - air * 0.18;
      rArm.rotation.x = (-s * armSwingAmp + 0.16 * run) * ground + air * 0.5;
      rArm.rotation.y = (0.04 + run * 0.14) * Math.max(0, -s);
    }
    if (lFore) {
      const walkElb = 0.18 + Math.max(0, s) * 0.26;
      const runElb = 1.72 - s * 0.16;
      lFore.rotation.y = -(lerp(walkElb, runElb, run) * walk + 0.14 * stand + air * 0.35);
    }
    if (rFore) {
      const walkElb = 0.18 + Math.max(0, -s) * 0.26;
      const runElb = 1.72 + s * 0.16;
      rFore.rotation.y = lerp(walkElb, runElb, run) * walk + 0.11 * stand + air * 0.35;
    }
    // 前臂往身體中線收，手不往外張
    if (lFore) lFore.rotation.x = 0.28 * run;
    if (rFore) rFore.rotation.x = 0.28 * run;
    if (lHand) lHand.rotation.z = -0.06;
    if (rHand) rHand.rotation.z = 0.06;

    // 手指微彎放鬆（避免手指攤平像木板）
    const fingerCurl = 0.22 + run * 0.75;
    for (const side of ['left', 'right'] as const) {
      const sgn = side === 'left' ? -1 : 1;
      const thumb = bone(`${side}ThumbProximal`);
      if (thumb) thumb.rotation.set(0, -sgn * run * 0.55, sgn * run * 0.5);
      for (const f of ['Index', 'Middle', 'Ring', 'Little'] as const) {
        const prox = bone(`${side}${f}Proximal` as Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0]);
        const inter = bone(`${side}${f}Intermediate` as Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0]);
        if (prox) prox.rotation.z = sgn * fingerCurl;
        if (inter) inter.rotation.z = sgn * fingerCurl * 0.85;
      }
    }

    // 雙腿與腳掌／腳趾：走路腳跟先落地、腳尖推進；跑步高抬腿與後踢收腿
    const lUp = bone('leftUpperLeg');
    const rUp = bone('rightUpperLeg');
    const lLo = bone('leftLowerLeg');
    const rLo = bone('rightLowerLeg');
    const lFoot = bone('leftFoot');
    const rFoot = bone('rightFoot');
    const lToe = bone('leftToes');
    const rToe = bone('rightToes');

    const liftL = Math.max(0, Math.cos(phase + 0.38));
    const liftR = Math.max(0, Math.cos(phase + Math.PI + 0.38));
    const kickL = Math.max(0, -Math.sin(phase - 0.3));
    const kickR = Math.max(0, Math.sin(phase - 0.3));

    const idleRelaxL = Math.max(0, idleShift);
    const idleRelaxR = Math.max(0, -idleShift);

    if (lUp) {
      lUp.rotation.x = -(s * swing + liftL * (0.1 + run * 0.22) * walk + idleRelaxL * 0.04 * stand) * ground - air * 0.42 - landingRecoil * 0.28;
      lUp.rotation.z = -(idleRelaxL * 0.025 * stand);
    }
    if (rUp) {
      rUp.rotation.x = -(-s * swing + liftR * (0.1 + run * 0.22) * walk + idleRelaxR * 0.04 * stand) * ground - air * 0.28 - landingRecoil * 0.28;
      rUp.rotation.z = idleRelaxR * 0.025 * stand;
    }
    if (lLo) {
      const kBend = liftL * (0.64 + run * 0.56) + kickL * (0.08 + run * 0.52);
      lLo.rotation.x = (kBend * walk + (0.02 + idleRelaxL * 0.07) * stand) * ground + air * 0.68 + landingRecoil * 0.48;
    }
    if (rLo) {
      const kBend = liftR * (0.64 + run * 0.56) + kickR * (0.08 + run * 0.52);
      rLo.rotation.x = (kBend * walk + (0.02 + idleRelaxR * 0.07) * stand) * ground + air * 0.46 + landingRecoil * 0.48;
    }
    if (lFoot) lFoot.rotation.x = (s * (0.2 + run * 0.16) - liftL * 0.1) * walk * ground + air * 0.15;
    if (rFoot) rFoot.rotation.x = (-s * (0.2 + run * 0.16) - liftR * 0.1) * walk * ground + air * 0.15;
    if (lToe) lToe.rotation.x = -Math.max(0, -s) * (0.18 + run * 0.28) * walk * ground;
    if (rToe) rToe.rotation.x = -Math.max(0, s) * (0.18 + run * 0.28) * walk * ground;

    // 跑步：改用真實跑步的關節節奏（女生百褶裙降低抬膝幅度）
    if (run > 0.001) {
      const t = phase / (Math.PI * 2) + 0.55;
      const k = run * ground;
      const runHip = gender === 'female' ? RUN_HIP_F : RUN_HIP_M;
      const runKnee = gender === 'female' ? RUN_KNEE_F : RUN_KNEE_M;
      for (const [up, lo, foot, toe, u] of [[lUp, lLo, lFoot, lToe, t], [rUp, rLo, rFoot, rToe, t + 0.5]] as const) {
        if (up) up.rotation.x = lerp(up.rotation.x, -cycle(runHip, u), k);
        if (lo) lo.rotation.x = lerp(lo.rotation.x, cycle(runKnee, u), k);
        if (foot) foot.rotation.x = lerp(foot.rotation.x, cycle(RUN_ANKLE, u), k);
        if (toe) toe.rotation.x = lerp(toe.rotation.x, -Math.max(0, cycle(RUN_ANKLE, u)) * 0.8, k);
      }
    }

    // 支撐腳貼地：量出較低那隻腳離地多少，用骨盆高度補回；跑步時每步留一小段騰空
    if (hips && lFoot && rFoot && ground > 0.01) {
      root.updateWorldMatrix(true, false);
      activeVrm.scene.updateMatrixWorld(true);
      const rootY = root.getWorldPosition(tmp).y;
      const h = (o: THREE.Object3D | null, d: THREE.Object3D) => (o ?? d).getWorldPosition(tmp).y - rootY;
      const sole = soles.get(gender);
      if (sole) {
        const low = Math.min(h(lFoot, lFoot) - sole[0], h(rFoot, rFoot) - sole[0], h(lToe, lFoot) - sole[1], h(rToe, rFoot) - sole[1]);
        const hop = Math.max(0, -Math.cos((phase / Math.PI + 1.1 - 0.18) * Math.PI * 2)) * 0.055 * run;
        hips.position.y += ((hop - low) * ground) / Math.max(0.01, activeVrm.scene.getWorldScale(tmp).y);
      }
    }

    // 自然單／雙眨眼 + 微笑微表情；跑步時隨呼吸微張嘴
    const blinkCycle = idle % 4.1;
    const singleBlink = blinkCycle < 0.12 ? Math.sin((blinkCycle / 0.12) * Math.PI) : 0;
    const doubleBlink = idle % 11.7 > 5.0 && idle % 11.7 < 5.12 ? Math.sin(((idle % 11.7 - 5.0) / 0.12) * Math.PI) : 0;
    activeVrm.expressionManager?.setValue('blink', Math.max(singleBlink, doubleBlink));
    activeVrm.expressionManager?.setValue('relaxed', 0.12 + 0.08 * Math.sin(idle * 0.45));
    activeVrm.expressionManager?.setValue('aa', run * (0.16 + 0.12 * Math.sin(phase * 0.5)));
    activeVrm.expressionManager?.setValue('happy', run * 0.14);
    activeVrm.update(safeDt);
  };

  return {
    root,
    head: headProxy,
    updateAnimation,
    setGender,
    getGender: () => gender,
    isVRMLoaded: () => activeVrm !== null,
  };
}
