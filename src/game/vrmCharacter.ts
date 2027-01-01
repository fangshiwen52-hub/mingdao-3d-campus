import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { createPlayerRig, type PlayerRig } from './character';

export type PlayerGender = 'male' | 'female';

export interface DualPlayerRig extends PlayerRig {
  setGender: (g: PlayerGender) => void;
  getGender: () => PlayerGender;
  isVRMLoaded: () => boolean;
}

const MODEL_URL: Record<PlayerGender, string> = {
  male: '/models/male.vrm',
  female: '/models/female.vrm',
};

/** 獨立掛在 upperChest／chest 骨骼背後的明道深藍書包（避免和人物網格黏在一起穿模） */
function createBackpack(): THREE.Group {
  const g = new THREE.Group();
  const bagMat = new THREE.MeshStandardMaterial({ color: '#1a2333', roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#0f1622', roughness: 0.6 });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#d8b24c', roughness: 0.45, metalness: 0.25 });

  // 書包主體（相對 chest 骨骼原點；VRM 1.0 本地背面為 -Z，絕不可再重複偏移 bag.position.z）
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.31, 0.105), bagMat);
  pack.position.set(0, -0.02, -0.145);
  pack.castShadow = true;
  pack.receiveShadow = true;
  g.add(pack);

  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.13, 0.03), trimMat);
  pocket.position.set(0, -0.08, -0.205);
  pocket.castShadow = true;
  g.add(pocket);

  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.011, 0.01), accentMat);
  zip.position.set(0, -0.025, -0.221);
  g.add(zip);

  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.024, 0.008), new THREE.MeshStandardMaterial({ color: '#e9ecef', roughness: 0.5 }));
  tag.position.set(0.05, -0.102, -0.221);
  g.add(tag);

  // 左右肩帶貼合肩膀（稍微彎曲繞向前側上肩）
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.088, 0.115, -0.092),
      new THREE.Vector3(s * 0.096, 0.145, -0.012),
      new THREE.Vector3(s * 0.094, 0.05, 0.086),
      new THREE.Vector3(s * 0.096, -0.125, 0.08),
      new THREE.Vector3(s * 0.096, -0.155, -0.09),
    ]);
    const strap = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.013, 6, false), trimMat);
    strap.castShadow = true;
    g.add(strap);
  }
  return g;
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
  const fallback = createPlayerRig({ longHair: initialGender === 'female' });
  fallback.root.visible = true;
  root.add(fallback.root);

  const headProxy = new THREE.Group();
  headProxy.position.set(0, 1.52, 0);
  root.add(headProxy);

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  const cache = new Map<PlayerGender, VRM>();
  const loading = new Set<PlayerGender>();
  let gender: PlayerGender = initialGender;
  let activeVrm: VRM | null = null;

  const activateVrm = (g: PlayerGender, vrm: VRM) => {
    for (const [k, v] of cache) {
      v.scene.visible = k === g;
    }
    activeVrm = vrm;
    fallback.root.visible = false;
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
        // VRM 1.0 正面朝 +Z，遊戲角色正面朝 -Z，轉 180° 對齊
        vrm.scene.rotation.y = Math.PI;
        vrm.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            obj.frustumCulled = false;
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

        // 把獨立書包掛在 upperChest 或 chest 骨骼上，跟著身體自然律動
        const chest =
          vrm.humanoid?.getNormalizedBoneNode('upperChest') ??
          vrm.humanoid?.getNormalizedBoneNode('chest') ??
          vrm.humanoid?.getNormalizedBoneNode('spine');
        if (chest) {
          const bag = createBackpack();
          // 抵消外層縮放，且只做垂直微調（Z 偏移已在 createBackpack 內對齊背部）
          bag.scale.setScalar(1 / s);
          bag.position.set(0, 0.02 / s, 0);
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

  // 先載入當前性別，再在背景預載另一位以便即時切換
  loadGender(initialGender);
  const other: PlayerGender = initialGender === 'male' ? 'female' : 'male';
  setTimeout(() => loadGender(other), 900);

  const setGender = (g: PlayerGender) => {
    if (g === gender && activeVrm) return;
    gender = g;
    const cached = cache.get(g);
    if (cached) {
      activateVrm(g, cached);
    } else {
      activeVrm = null;
      fallback.root.visible = true;
      loadGender(g);
    }
  };

  let phase = 0;
  let idle = 0;
  let gait = 0;
  let air = 0;
  let baseHipsY: number | null = null;
  const lerp = THREE.MathUtils.lerp;

  const updateAnimation = (dt: number, speed: number, isGrounded: boolean) => {
    if (!activeVrm) {
      fallback.updateAnimation(dt, speed, isGrounded);
      return;
    }

    idle += dt;
    const want = speed < 0.2 ? 0 : speed < 7 ? 1 : 2;
    gait = lerp(gait, want, 1 - Math.exp(-9 * dt));
    air = lerp(air, isGrounded ? 0 : 1, 1 - Math.exp(-14 * dt));
    const walk = Math.min(1, gait);
    const run = Math.max(0, gait - 1);
    const stand = 1 - walk;
    const ground = 1 - air;

    const swing = walk * (0.48 + run * 0.26);
    phase += dt * walk * THREE.MathUtils.clamp(speed * 1.45, 5.2, 11.2);
    const s = Math.sin(phase);
    const breath = Math.sin(idle * 1.6);

    const bone = (name: Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0]) =>
      activeVrm?.humanoid?.getNormalizedBoneNode(name) ?? null;

    const hips = bone('hips');
    if (hips) {
      if (baseHipsY === null) baseHipsY = hips.position.y;
      const bounce = Math.abs(Math.cos(phase)) * (0.025 + run * 0.03) * walk * ground;
      hips.position.y = baseHipsY + bounce;
      hips.rotation.y = s * 0.06 * walk;
      hips.rotation.z = Math.cos(phase) * 0.018 * walk + 0.015 * stand;
    }

    const spine = bone('spine');
    if (spine) {
      spine.rotation.x = (0.035 + run * 0.14) * walk + breath * 0.012 * stand;
      spine.rotation.y = -s * 0.05 * walk;
    }

    const head = bone('head');
    if (head) {
      const glance = Math.sin(idle * 0.42) * Math.max(0, Math.sin(idle * 0.18)) * 0.26 * stand;
      head.rotation.y = glance;
      head.rotation.x = -run * 0.06 + breath * 0.012;
    }

    // VRM 1.0 手臂從 T-pose 往下放下（左 -Z、右 +Z），前後擺動為 X 軸、手肘自然彎曲為 Y 軸
    const lArm = bone('leftUpperArm');
    const rArm = bone('rightUpperArm');
    const lFore = bone('leftLowerArm');
    const rFore = bone('rightLowerArm');
    if (lArm) {
      lArm.rotation.z = -(1.32 - breath * 0.015 * stand - run * 0.06);
      lArm.rotation.x = s * swing * 0.72 * ground + air * 0.45;
    }
    if (rArm) {
      rArm.rotation.z = 1.32 - breath * 0.015 * stand - run * 0.06;
      rArm.rotation.x = -s * swing * 0.72 * ground + air * 0.45;
    }
    if (lFore) {
      lFore.rotation.y = -(0.16 + walk * (0.14 + Math.max(0, s) * 0.25) + run * 0.65);
    }
    if (rFore) {
      rFore.rotation.y = 0.16 + walk * (0.14 + Math.max(0, -s) * 0.25) + run * 0.65;
    }

    // 雙腿（VRM 1.0：X 負值往前抬腿、膝蓋 X 正值往後彎）
    const lUp = bone('leftUpperLeg');
    const rUp = bone('rightUpperLeg');
    const lLo = bone('leftLowerLeg');
    const rLo = bone('rightLowerLeg');
    const lFoot = bone('leftFoot');
    const rFoot = bone('rightFoot');

    const liftL = Math.max(0, Math.cos(phase + 0.4));
    const liftR = Math.max(0, Math.cos(phase + Math.PI + 0.4));

    if (lUp) lUp.rotation.x = -(s * swing + liftL * 0.1 * walk) * ground - air * 0.35;
    if (rUp) rUp.rotation.x = -(-s * swing + liftR * 0.1 * walk) * ground - air * 0.35;
    if (lLo) lLo.rotation.x = (liftL * (0.68 + run * 0.55) * walk + 0.03 * stand) * ground + air * 0.55;
    if (rLo) rLo.rotation.x = (liftR * (0.68 + run * 0.55) * walk + 0.02 * stand) * ground + air * 0.55;
    if (lFoot) lFoot.rotation.x = Math.sin(phase) * 0.18 * walk * ground;
    if (rFoot) rFoot.rotation.x = -Math.sin(phase) * 0.18 * walk * ground;

    // 自然眨眼與微笑微表情
    const blinkCycle = idle % 3.8;
    const blinkAmt = blinkCycle < 0.12 ? Math.sin((blinkCycle / 0.12) * Math.PI) : 0;
    activeVrm.expressionManager?.setValue('blink', blinkAmt);
    activeVrm.update(dt);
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
