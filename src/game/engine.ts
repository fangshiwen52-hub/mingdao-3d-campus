import campusLayout from '../data/mingdao-campus.json';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { applySkylight } from './skylight';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import {
  BUILDINGS,
  CAMPUS_META,
  LANDMARKS,
  QUEST_ORDER,
  getAllDestinations,
  getRoomDestination,
  type DestinationItem,
} from '../data/campus';
import layout from '../data/mingdao-campus.json';
import {
  MISSION_START_ID,
  drawMissions,
  isMissionCorrect,
  type MissionDef,
} from '../data/missions';
import { buildCampus, nearestWall, type WaypointVisual } from './campusBuilder';
import { buildEnvironment, type CampusEnvironment, type Weather } from './environment';
import { createDualPlayerRig, type DualPlayerRig, type PlayerGender } from './vrmCharacter';
import { describeSteps } from './directions';
import { buildStudents } from './students';
import { ROOMS, getRoomSpot } from '../data/rooms';
import { EMPTY_ROUTE, describeFloors, type CampusNav, type RouteResult } from './pathfinding';
import type { CampusWorld } from './world/world.js';

export type MissionStopStatus =
  | 'pending'
  | 'in_progress'
  | 'correct'
  | 'correct_with_hint'
  | 'wrong'
  | 'skipped';

export interface PlaytestStopRecord {
  missionId: string;
  placeId: string;
  name: string;
  scenario: string;
  hint: string;
  hintRevealed: boolean;
  usedHint: boolean;
  status: MissionStopStatus;
  /** Only populated & revealed after submitting/skipping this mission */
  submitted: boolean;
  guessedBuildingId: string | null;
  guessedBuildingName: string | null;
  guessedFloor: string | null;
  answerBuildingId?: string;
  answerBuildingName?: string;
  answerFloor?: string;
  completionText?: string;
  independentComplete: boolean;
  elapsedSec: number;
  pathLengthM: number;
  pathPoints: Array<{ x: number; z: number; t: number }>;
}

export interface PlaytestState {
  active: boolean;
  awaitingNext: boolean;
  finished: boolean;
  currentIndex: number;
  total: number;
  startedAtIso: string | null;
  stops: PlaytestStopRecord[];
}

export interface EngineSnapshot {
  player: { x: number; y: number; z: number; yawDeg: number; speed: number };
  target: { id: string; name: string; distance: number; routeDistance: number; floorHint: string } | null;
  route: Array<{ x: number; z: number }>;
  hintsEnabled: boolean;
  autoWalking: boolean;
  playtest: {
    active: boolean;
    awaitingNext: boolean;
    finished: boolean;
    currentIndex: number;
    total: number;
    currentMissionId: string | null;
    independentCount: number;
    correctWithHintCount: number;
  };
  visitedIds: string[];
  unlockedWaypointIds: string[];
  questCompletedIds: string[];
  consoleErrors: number;
  lastCollisionId: string | null;
  cameraBlocked: boolean;
  isStuck: boolean;
  layoutVerified: boolean;
}

export interface EngineCallbacks {
  onSnapshot: (snap: EngineSnapshot) => void;
  onArrive: (dest: DestinationItem) => void;
  onUnlockWaypoint: (dest: DestinationItem) => void;
  onNearbyChange: (dest: DestinationItem | null) => void;
  onPlaytestUpdate?: (state: PlaytestState) => void;
}

declare global {
  interface Window {
    __MINGDAO_DEBUG__?: {
      getState: () => EngineSnapshot;
      listDestinations: () => Array<{ id: string; name: string; x: number; z: number; grade: string }>;
      getCameraYaw: () => number;
    };
    __MINGDAO_TEST__?: {
      setTarget: (id: string | null) => boolean;
      setWeather: (w: 'sunny' | 'cloudy' | 'rain' | 'dusk') => void;
      teleportTo: (id: string) => boolean;
      /** 以固定時間步沿導航路線走到目標，回傳是否抵達 */
      autoWalk: (id: string) => boolean;
      walkRoute: (id: string, maxSeconds?: number) => { arrived: boolean; seconds: number; distance: number };
      listRooms: () => Array<{ id: string; name: string; floor: string; walkable: boolean }>;
      wander: (id: string, steps: number) => number;
      /** 把人物放在指定位置並轉動鏡頭，回傳鏡頭與頭部之間隔著樓板的角度數（應為 0） */
      probeCamera: (x: number, y: number, z: number) => number;
      /** 站到指定位置並面向某個方向，截圖比對用 */
      look: (x: number, y: number, z: number, yaw: number) => void;
      /** 不靠導航，照給定的轉折點直線推著人物走，回傳最後位置；測樓梯與門口是否真的走得過去 */
      push: (points: [number, number][]) => { x: number; y: number; z: number };
    };
  }
}

/** 鏡頭被擋住時依序嘗試的角度：[左右偏、往上抬]（弧度） */
const CAMERA_ASSIST: [number, number][] = [[0, 0.35], [0, 0.65], [0, 0.95], [0.6, 0.2], [-0.6, 0.2], [0.6, 0.6], [-0.6, 0.6], [1.1, 0.3], [-1.1, 0.3]];

/** [x, z, 樹種, 高] */
const TREES = campusLayout.trees.items as unknown as [number, number, string, number][];

/** 抵達點 6 公尺內的一樓門口中點；有門口時，抵達後面向門口 */
function doorNear(destId: string, x: number, z: number): [number, number] | null {
  const layoutId = BUILDINGS.find((b) => b.id === destId)?.layoutId;
  const building = layout.buildings.find((b) => b.id === layoutId);
  let best: [number, number] | null = null;
  let bestDist = 6;
  for (const part of building?.model.parts ?? []) {
    const openings = (part as { interior?: { openings: { a: number[]; b: number[]; levels: number[] }[] } }).interior?.openings ?? [];
    for (const o of openings) {
      if (!o.levels.includes(0)) continue;
      const mid: [number, number] = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
      const d = Math.hypot(mid[0] - x, mid[1] - z);
      if (d < bestDist) {
        bestDist = d;
        best = mid;
      }
    }
  }
  return best;
}

export class CampusEngine {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private gtaoPass: GTAOPass | null = null;
  private atmosphereFxPass: ShaderPass | null = null;
  private colorGradePass: ShaderPass | null = null;
  private usePost = false;
  private aoEnabled = true;
  private motionBlurEnabled = false;
  private prevCamYaw = CAMPUS_META.spawn.facingRad;
  private prevCamPitch = 0.16;
  private blurVel = new THREE.Vector2();
  private sunProjVec = new THREE.Vector3();
  private camFwdVec = new THREE.Vector3();
  private world!: CampusWorld;
  private nav!: CampusNav;
  private goals = new Map<string, { x: number; y: number; z: number }>();
  private environment!: CampusEnvironment;
  private updateStudents!: (dt: number, camera: THREE.Camera, raining: boolean) => void;
  private waypoints: WaypointVisual[] = [];
  private updateWaypoints!: ReturnType<typeof buildCampus>['updateWaypoints'];
  private playerRig: DualPlayerRig;
  private destinations = getAllDestinations();

  private playerPos = new THREE.Vector3(CAMPUS_META.spawn.x, 0, CAMPUS_META.spawn.z);
  private playerVelY = 0;
  private playerYaw = CAMPUS_META.spawn.facingRad;
  private isGrounded = true;
  private lastSpeed = 0;

  // Camera orbit state
  private arrivePitch = 0.1;
  /** 「帶我走」：角色沿著路線自己走，使用者一動就交還控制 */
  private autoPath: { points: { x: number; y: number; z: number }[]; k: number } | null = null;
  private lastLookTime = -10; // 上次手動轉視角的時間；剛轉過就不自動跟上
  private arriveYaw: number | null = null; // 到教室後，鏡頭慢慢轉向教室外牆
  private camYaw = CAMPUS_META.spawn.facingRad; // 站在玩家身後
  private camPitch = 0.16;
  private camDist = 7.5;
  private userPitch = 0.16; // 使用者最後自己轉到的俯仰角，離開樓梯後回到這裡
  private autoPitch: number | null = null;
  private autoCamTick = 0;
  private currentCamDist = 7.5;
  private camAssist: [number, number] = [0, 0];
  private lastSafeDist = 7.5;
  private smoothCamY = 0;
  private smoothPlayerY = 0;
  private dragPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private cameraBlocked = false;
  private lastCollisionId: string | null = null;

  // Input state
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;

  // Guidance & progress
  private activeTarget: DestinationItem | null = null;
  private hintsEnabled = true;
  private currentRoute: RouteResult = EMPTY_ROUTE;
  private routeGroup = new THREE.Group();
  private beaconGroup = new THREE.Group();
  private beaconBeam!: THREE.Mesh;
  private beaconRing!: THREE.Mesh;

  private spawnId = LANDMARKS.find((l) => l.isSpawn)?.id ?? null;
  private visitedIds = new Set<string>();
  private unlockedWaypointIds = new Set<string>();
  private questCompletedIds = new Set<string>();
  private lastArrivedTargetId: string | null = null;
  private nearbyDest: DestinationItem | null = null;

  private consoleErrors = 0;
  private stuckTimer = 0;
  private lastProgressPos = new THREE.Vector3(CAMPUS_META.spawn.x, 0, CAMPUS_META.spawn.z);
  private isStuck = false;

  private rafId = 0;
  private clock = new THREE.Clock();
  private snapshotAccum = 0;
  private callbacks: EngineCallbacks;
  private routeMesh: THREE.InstancedMesh;
  private routeShader: THREE.ShaderMaterial;
  private routeOrderAttr: THREE.InstancedBufferAttribute;
  private routeDistAttr: THREE.InstancedBufferAttribute;
  private routeTurnAttr: THREE.InstancedBufferAttribute;
  private routeDotPositions: Array<{ x: number; y: number; z: number; dist: number; turn: number }> = [];
  private routeDummy = new THREE.Object3D();
  private maxRouteDots = 260;
  private lastRouteSignature = '';
  private origConsoleError: typeof console.error;

  // Playtest acceptance mode (strictly local, anonymous — no names collected)
  private playtestMissions: MissionDef[] = [];
  private playtest: PlaytestState = {
    active: false,
    awaitingNext: false,
    finished: false,
    currentIndex: 0,
    total: 0,
    startedAtIso: null,
    stops: [],
  };
  private playtestPrevHints = true;
  private playtestStopStartTime = 0;
  private playtestLastSampleTime = 0;
  private playtestLastSamplePos = new THREE.Vector2();

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    window.addEventListener('error', () => {
      this.consoleErrors += 1;
    });
    window.addEventListener('unhandledrejection', () => {
      this.consoleErrors += 1;
    });
    this.origConsoleError = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      this.consoleErrors += 1;
      this.origConsoleError(...args);
    };

    // 單次繪製的細緻引導光點（面向鏡頭的小菱形光珠＋淡暈＋深琥珀細邊，白牆／灰磚／雨天皆清楚，轉彎與樓梯稍亮）
    const dotGeo = new THREE.PlaneGeometry(0.42, 0.42);
    this.routeOrderAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.maxRouteDots), 1);
    this.routeDistAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.maxRouteDots), 1);
    this.routeTurnAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.maxRouteDots), 1);
    dotGeo.setAttribute('aOrder', this.routeOrderAttr);
    dotGeo.setAttribute('aDist', this.routeDistAttr);
    dotGeo.setAttribute('aTurn', this.routeTurnAttr);
    this.routeShader = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      vertexShader: `
        attribute float aOrder;
        attribute float aDist;
        attribute float aTurn;
        uniform float uTime;
        varying vec2 vUv;
        varying float vDist;
        varying float vTurn;
        varying float vPulse;
        void main() {
          vUv = uv;
          vDist = aDist;
          vTurn = aTurn;
          float wave = 0.5 + 0.5 * sin(uTime * 3.4 - aOrder * 0.62);
          vPulse = pow(wave, 2.2);
          vec4 mvCenter = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.y += sin(uTime * 2.8 - aOrder * 0.5) * 0.055;
          float nearFade = mix(1.0, 0.52, smoothstep(14.0, 68.0, aDist));
          float sz = (0.9 + 0.34 * aTurn + 0.14 * vPulse) * nearFade;
          mvCenter.xy += position.xy * sz;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        varying float vDist;
        varying float vTurn;
        varying float vPulse;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0; // [-1, 1]，實寸約 0.42m 寬
          float diamond = abs(p.x) * 1.15 + abs(p.y) * 0.92;
          float rad = length(p);
          // 8–12cm 的細小菱形主體（約佔貼圖半寬 0.24–0.28）＋深琥珀描邊＋淡柔外暈
          float core = 1.0 - smoothstep(0.18, 0.27, diamond);
          float innerHot = 1.0 - smoothstep(0.0, 0.16, diamond);
          float rim = smoothstep(0.18, 0.26, diamond) * (1.0 - smoothstep(0.28, 0.44, diamond));
          float halo = exp(-rad * rad * 7.2) * (0.28 + 0.22 * vPulse + 0.16 * vTurn);
          vec3 colRim = vec3(0.76, 0.40, 0.02);
          vec3 colCore = mix(vec3(1.0, 0.72, 0.16), vec3(1.0, 0.88, 0.42), vTurn * 0.55);
          vec3 colHot = vec3(1.0, 0.98, 0.84);
          vec3 colHalo = mix(vec3(1.0, 0.76, 0.26), vec3(0.58, 0.92, 1.0), vTurn * 0.38);
          vec3 col = colHalo * halo + colRim * rim * 0.9 + colCore * core + colHot * innerHot * 0.65;
          float a = clamp(halo * 0.72 + rim * 0.62 + core * (0.86 + 0.14 * vPulse), 0.0, 1.0);
          float distFade = smoothstep(92.0, 26.0, vDist) * smoothstep(0.55, 1.6, vDist);
          a *= distFade;
          if (a < 0.015) discard;
          gl_FragColor = vec4(col / max(a, 0.2), a);
        }
      `,
    });
    this.routeMesh = new THREE.InstancedMesh(dotGeo, this.routeShader, this.maxRouteDots);
    this.routeMesh.count = 0;
    this.routeMesh.frustumCulled = false;
    this.routeMesh.renderOrder = 10;
    this.routeGroup.add(this.routeMesh);

    this.scene = new THREE.Scene();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.15, 2200);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    container.appendChild(this.renderer.domElement);

    if (this.spawnId) {
      this.visitedIds.add(this.spawnId);
      this.unlockedWaypointIds.add(this.spawnId);
      if (QUEST_ORDER.includes(this.spawnId)) {
        this.questCompletedIds.add(this.spawnId);
      }
    }

    const campus = buildCampus(this.scene);
    this.world = campus.world;
    this.environment = buildEnvironment(this.scene, this.renderer, this.world);
    if (new URLSearchParams(window.location.search).get('sky') !== '0') applySkylight(this.scene, this.world);

    // 桌面版啟用輕量後製（GTAOPass 自帶法線／深度＋傍晚無邊緣霧光與可選動態模糊＋色彩分級）；觸控手機與自動降畫質時關閉直接渲染
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    const qsAo = new URLSearchParams(window.location.search).get('ao');
    const qsMblur = new URLSearchParams(window.location.search).get('mblur');
    try {
      this.aoEnabled = qsAo !== null ? qsAo !== '0' : localStorage.getItem('mingdao-ao') !== '0';
      this.motionBlurEnabled = !isTouch && (qsMblur !== null ? qsMblur === '1' : localStorage.getItem('mingdao-mblur') === '1');
    } catch {
      this.aoEnabled = qsAo !== '0';
      this.motionBlurEnabled = !isTouch && qsMblur === '1';
    }
    if (!isTouch) {
      this.usePost = true;
      // 使用 HalfFloat + 4x MSAA 繪圖緩衝，消除電腦版建築斜邊鋸齒與道路白線虛線
      const drawSize = new THREE.Vector2();
      this.renderer.getDrawingBufferSize(drawSize);
      const msaaTarget = new THREE.WebGLRenderTarget(
        Math.max(1, drawSize.x),
        Math.max(1, drawSize.y),
        { type: THREE.HalfFloatType, samples: 4 },
      );
      this.composer = new EffectComposer(this.renderer, msaaTarget);
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      // GTAOPass 使用自己的法線與深度緩衝，因此 depthWrite:false 的地面材質仍能寫入深度與 (0,1,0) 法線產生牆腳接觸陰影
      const gtao = new GTAOPass(this.scene, this.camera, w, h);
      gtao.output = GTAOPass.OUTPUT.Default;
      gtao.blendIntensity = 0.7;
      gtao.updateGtaoMaterial({
        radius: 1.3,
        distanceExponent: 1.05,
        thickness: 2.2,
        scale: 1.12,
        samples: 14,
        distanceFallOff: 0.78,
        screenSpaceRadius: false,
      });
      // 加強 Poisson 去噪，消除暗處門窗上的黑色顆粒
      gtao.updatePdMaterial({
        lumaPhi: 8,
        depthPhi: 1.5,
        normalPhi: 2.2,
        radius: 10,
        radiusExponent: 1,
        rings: 3,
        samples: 16,
      });
      // 排除天空、粒子、樹葉卡片（alphaTest）、透明物（玻璃護欄／光柱／光束／招牌透明層）
      const shouldExcludeFromAO = (obj: THREE.Object3D): boolean => {
        if ((obj as THREE.Points).isPoints || (obj as THREE.Line).isLine) return true;
        if (obj.renderOrder <= -200 || obj.userData?.noAO === true) return true;
        const m = (obj as THREE.Mesh).material;
        if (!m) return false;
        const mats = Array.isArray(m) ? m : [m];
        return mats.some((mat) => mat.transparent || (mat as THREE.MeshStandardMaterial).alphaTest > 0);
      };
      gtao.overrideVisibility = function () {
        const cache = (this as unknown as { _visibilityCache: Map<THREE.Object3D, boolean> })._visibilityCache;
        this.scene.traverse((object: THREE.Object3D) => {
          cache.set(object, object.visible);
          if (shouldExcludeFromAO(object)) object.visible = false;
        });
      };
      gtao.enabled = this.aoEnabled;
      this.gtaoPass = gtao;
      this.composer.addPass(gtao);

      // 傍晚朝太陽方向的無邊緣體積霧光（螢幕空間散射，完全不用光片／卡片）＋預設關閉的鏡頭旋轉動態模糊
      this.atmosphereFxPass = new ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uSunScreen: { value: new THREE.Vector2(0.5, 0.5) },
          uAspect: { value: Math.max(0.5, w / Math.max(1, h)) },
          uDuskGlow: { value: 0.0 },
          uSunColor: { value: new THREE.Vector3(1.0, 0.72, 0.44) },
          uBlurVec: { value: new THREE.Vector2(0, 0) },
          uBlurAmp: { value: 0.0 },
        },
        vertexShader:
          'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform sampler2D tDiffuse;
uniform vec2 uSunScreen, uBlurVec;
uniform float uAspect, uDuskGlow, uBlurAmp;
uniform vec3 uSunColor;
varying vec2 vUv;
void main(){
  vec4 base = texture2D(tDiffuse, vUv);
  vec3 c = max(base.rgb, vec3(0.0));
  if (uBlurAmp > 0.0005) {
    vec3 acc = c * 0.24;
    acc += max(texture2D(tDiffuse, clamp(vUv + uBlurVec * 0.35, 0.001, 0.999)).rgb, vec3(0.0)) * 0.16;
    acc += max(texture2D(tDiffuse, clamp(vUv - uBlurVec * 0.35, 0.001, 0.999)).rgb, vec3(0.0)) * 0.16;
    acc += max(texture2D(tDiffuse, clamp(vUv + uBlurVec * 0.72, 0.001, 0.999)).rgb, vec3(0.0)) * 0.12;
    acc += max(texture2D(tDiffuse, clamp(vUv - uBlurVec * 0.72, 0.001, 0.999)).rgb, vec3(0.0)) * 0.12;
    acc += max(texture2D(tDiffuse, clamp(vUv + uBlurVec, 0.001, 0.999)).rgb, vec3(0.0)) * 0.10;
    acc += max(texture2D(tDiffuse, clamp(vUv - uBlurVec, 0.001, 0.999)).rgb, vec3(0.0)) * 0.10;
    c = acc;
  }
  if (uDuskGlow > 0.001) {
    vec2 diff = (vUv - uSunScreen) * vec2(uAspect, 1.0);
    float d = length(diff);
    // 柔和指數衰減米氏散射光暈：完全沒有平面邊緣
    // 太陽被大樓或樹擋住時收掉光暈，才不會像光穿過牆
    float seen = 0.0;
    for (int i = 0; i < 5; i++) {
      vec2 o = i == 0 ? vec2(0.0) : vec2(i < 3 ? (i == 1 ? 0.012 : -0.012) : 0.0, i < 3 ? 0.0 : (i == 3 ? 0.016 : -0.016));
      vec2 q = uSunScreen + o;
      float off = step(q.x, 0.0) + step(1.0, q.x) + step(q.y, 0.0) + step(1.0, q.y);
      float l = dot(max(texture2D(tDiffuse, clamp(q, 0.002, 0.998)).rgb, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
      seen += (off > 0.5 ? 0.4 : smoothstep(0.9, 1.8, l)) * 0.2;
    }
    float mie = mix(0.1, 1.0, seen) * (exp(-d * 1.9) * 0.14 + exp(-d * 5.0) * 0.18) * uDuskGlow;
    // 沿太陽方向 10 階徑向取樣，只採集亮天空／地平線光，讓建築與樹木自然遮出黃昏霧光
    vec2 rayStep = (uSunScreen - vUv) * (0.62 / 10.0);
    vec2 p = vUv;
    float weight = 0.22;
    float scatter = 0.0;
    for (int i = 0; i < 10; i++) {
      p += rayStep;
      vec2 cp = clamp(p, 0.002, 0.998);
      vec3 sCol = max(texture2D(tDiffuse, cp).rgb, vec3(0.0));
      float lum = dot(sCol, vec3(0.2126, 0.7152, 0.0722));
      float mask = smoothstep(0.46, 0.96, lum);
      float inFrame = smoothstep(0.0, 0.08, p.x) * (1.0 - smoothstep(0.92, 1.0, p.x)) * smoothstep(0.0, 0.08, p.y) * (1.0 - smoothstep(0.92, 1.0, p.y));
      scatter += mask * weight * inFrame;
      weight *= 0.87;
    }
    float rayGlow = scatter * exp(-d * 1.25) * 0.18 * uDuskGlow;
    c += uSunColor * (mie + rayGlow);
  }
  gl_FragColor = vec4(c, base.a);
}`,
      });
      this.composer.addPass(this.atmosphereFxPass);

      this.colorGradePass = new ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uContrast: { value: 1.1 },
          uSaturation: { value: 1.06 },
          uShadowTint: { value: new THREE.Vector3(0.96, 0.985, 1.045) },
          uHighlightTint: { value: new THREE.Vector3(1.015, 1.008, 0.99) },
        },
        vertexShader:
          'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform sampler2D tDiffuse; uniform float uContrast, uSaturation; uniform vec3 uShadowTint, uHighlightTint; varying vec2 vUv;
void main(){
  vec4 tex = texture2D(tDiffuse, vUv);
  vec3 c = max(tex.rgb, vec3(0.0));
  // 線性空間以中性灰 0.18 做輕微對比，保留白牆純淨不死白
  c = max(vec3(0.0), 0.18 + (c - 0.18) * uContrast);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // 陰影微冷、亮部極微暖分離，維持白牆純白、招牌紅與跑道藍不偏色
  float hi = smoothstep(0.08, 0.65, lum);
  vec3 tint = mix(uShadowTint, uHighlightTint, hi);
  c *= tint;
  lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(vec3(0.0), mix(vec3(lum), c, uSaturation));
  gl_FragColor = vec4(c, tex.a);
}`,
      });
      this.composer.addPass(this.colorGradePass);
      this.composer.addPass(new OutputPass());
    }
    this.nav = campus.nav;
    for (const d of this.destinations) {
      const p = this.nav.goalPoint(d.targetNodeId);
      if (p) this.goals.set(d.id, p);
    }
    this.waypoints = campus.waypoints;
    this.updateWaypoints = campus.updateWaypoints;

    const qsGender = new URLSearchParams(window.location.search).get('gender');
    let initGender: PlayerGender = 'male';
    try {
      const saved = qsGender ?? localStorage.getItem('mingdao-gender');
      if (saved === 'female' || saved === 'male') initGender = saved;
    } catch {
      if (qsGender === 'female') initGender = 'female';
    }
    this.playerRig = createDualPlayerRig(initGender);
    this.playerRig.root.position.copy(this.playerPos);
    this.scene.add(this.playerRig.root);
    this.updateStudents = buildStudents(this.scene);

    this.routeGroup.userData.noAO = true;
    this.scene.add(this.routeGroup);
    this.initBeacon();

    // Snap camera immediately to starting view (avoid initial lerp flash)
    this.camera.position.copy(this.computeSafeCameraPos());
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.8, this.playerPos.z);

    this.bindEvents();
    this.exposeDebugApi();

    // Default guide to first non-spawn quest stop (or first available destination)
    const defaultStop =
      QUEST_ORDER.find((id) => id !== this.spawnId && this.destinations.some((d) => d.id === id)) ??
      this.destinations.find((d) => d.id !== this.spawnId)?.id ??
      null;
    if (defaultStop) {
      this.setTarget(defaultStop);
    }
    this.animate();
  }

  private initBeacon() {
    this.beaconBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.16, 22, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ffd95e',
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.beaconBeam.position.y = 11;
    this.beaconGroup.add(this.beaconBeam);

    this.beaconRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.045, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#ffcf54', transparent: true, opacity: 0.62, depthWrite: false }),
    );
    this.beaconRing.rotation.x = Math.PI / 2;
    this.beaconRing.position.y = 0.12;
    this.beaconGroup.add(this.beaconRing);

    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (this.dragPointerId !== null) return;
      this.dragPointerId = e.pointerId;
      this.arriveYaw = null;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (this.dragPointerId !== e.pointerId) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.camYaw -= dx * 0.0055;
      this.lastLookTime = this.clock.elapsedTime;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004, -0.45, 1.3);
      this.userPitch = this.camPitch;
      this.autoPitch = null;
    });
    const endDrag = (e: PointerEvent) => {
      if (this.dragPointerId === e.pointerId) {
        this.dragPointerId = null;
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1;
        const delta = THREE.MathUtils.clamp(e.deltaY * scale, -180, 180);
        // When zooming in while occluded against a wall/railing, start from actual safe distance so zoom never feels stuck
        if (delta < 0 && this.camDist > this.lastSafeDist + 0.5) {
          this.camDist = this.lastSafeDist;
        }
        this.camDist = THREE.MathUtils.clamp(this.camDist + delta * 0.015, 2.5, 40);
      },
      { passive: false },
    );
  }

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      const drawSize = new THREE.Vector2();
      this.renderer.getDrawingBufferSize(drawSize);
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
      this.composer.renderTarget1.setSize(Math.max(1, drawSize.x), Math.max(1, drawSize.y));
      this.composer.renderTarget2.setSize(Math.max(1, drawSize.x), Math.max(1, drawSize.y));
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === ' ' && this.isGrounded) {
      this.playerVelY = 7.2;
      this.isGrounded = false;
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  public setJoystick(x: number, y: number) {
    this.joyX = x;
    this.joyY = y;
  }

  public setHintsEnabled(enabled: boolean) {
    if (this.playtest.active && enabled) {
      // Keep hints strictly disabled while in playtest acceptance mode
      return;
    }
    this.hintsEnabled = enabled;
    this.syncGuidanceVisibility();
    this.emitSnapshot();
  }

  public isHintsEnabled(): boolean {
    return this.hintsEnabled;
  }

  public getPlaytestState(): PlaytestState {
    return {
      ...this.playtest,
      stops: this.playtest.stops.map((s) => ({ ...s, pathPoints: [...s.pathPoints] })),
    };
  }

  /**
   * Detect the nearest building to (x, z) using real building polygon footprints from mingdao-campus.json.
   * Any side of the building counts (distance 0 when inside footprint).
   */
  public detectNearestBuilding(maxDistM = 18): { id: string; name: string; distanceM: number } | null {
    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    let best: { id: string; name: string; distanceM: number } | null = null;

    const pointToSegDist = (ax: number, az: number, bx: number, bz: number) => {
      const abx = bx - ax;
      const abz = bz - az;
      const lenSq = abx * abx + abz * abz;
      const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1) : 0;
      return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
    };

    const pointInPoly = (poly: number[][]) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0];
        const zi = poly[i][1];
        const xj = poly[j][0];
        const zj = poly[j][1];
        const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    };

    for (const b of BUILDINGS) {
      const lb = layout.buildings.find((x) => x.id === b.layoutId);
      if (!lb) continue;
      let minDist = Infinity;
      for (const part of lb.model.parts) {
        const poly = part.footprint;
        if (pointInPoly(poly)) {
          minDist = 0;
          break;
        }
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const c = poly[(i + 1) % poly.length];
          const d = pointToSegDist(a[0], a[1], c[0], c[1]);
          if (d < minDist) minDist = d;
        }
      }
      if (minDist <= maxDistM && (!best || minDist < best.distanceM)) {
        best = { id: b.id, name: b.name, distanceM: Math.round(minDist * 10) / 10 };
      }
    }
    return best;
  }

  /**
   * Start a 5-mission blind playtest drawn randomly from M01–M10 (`src/data/missions.ts`).
   * Each mission restarts from MISSION_START_ID and hides building/floor answers until submitted.
   */
  public startPlaytest(count = 5): boolean {
    const picked = drawMissions(count);
    if (picked.length === 0) return false;

    this.playtestMissions = picked;
    this.playtestPrevHints = this.hintsEnabled;
    this.hintsEnabled = false;
    this.setTarget(null);
    this.syncGuidanceVisibility();

    // Start every mission from MISSION_START_ID (第一校門)
    this.teleportTo(MISSION_START_ID);

    this.playtest = {
      active: true,
      awaitingNext: false,
      finished: false,
      currentIndex: 0,
      total: picked.length,
      startedAtIso: new Date().toISOString(),
      stops: picked.map((m, idx) => ({
        missionId: m.id,
        placeId: m.placeId,
        name: m.name,
        scenario: m.scenario,
        hint: m.hint,
        hintRevealed: false,
        usedHint: false,
        status: idx === 0 ? 'in_progress' : 'pending',
        submitted: false,
        guessedBuildingId: null,
        guessedBuildingName: null,
        guessedFloor: null,
        independentComplete: false,
        elapsedSec: 0,
        pathLengthM: 0,
        pathPoints:
          idx === 0
            ? [
                {
                  x: Math.round(this.playerPos.x * 10) / 10,
                  z: Math.round(this.playerPos.z * 10) / 10,
                  t: 0,
                },
              ]
            : [],
      })),
    };
    this.playtestStopStartTime = performance.now();
    this.playtestLastSampleTime = this.playtestStopStartTime;
    this.playtestLastSamplePos.set(this.playerPos.x, this.playerPos.z);

    this.callbacks.onPlaytestUpdate?.(this.getPlaytestState());
    this.emitSnapshot();
    return true;
  }

  public revealPlaytestHint() {
    if (!this.playtest.active || this.playtest.awaitingNext) return;
    const stop = this.playtest.stops[this.playtest.currentIndex];
    if (!stop) return;
    stop.hintRevealed = true;
    stop.usedHint = true;
    this.callbacks.onPlaytestUpdate?.(this.getPlaytestState());
    this.emitSnapshot();
  }

  public submitPlaytestAnswer(buildingId: string, floor: string): PlaytestStopRecord | null {
    if (!this.playtest.active || this.playtest.awaitingNext) return null;
    const idx = this.playtest.currentIndex;
    const stop = this.playtest.stops[idx];
    const mission = this.playtestMissions[idx];
    if (!stop || !mission) return null;

    this.recordPlaytestPoint(true);
    stop.elapsedSec = Math.round(((performance.now() - this.playtestStopStartTime) / 1000) * 10) / 10;
    stop.submitted = true;
    stop.guessedBuildingId = buildingId;
    stop.guessedBuildingName = BUILDINGS.find((b) => b.id === buildingId)?.name ?? buildingId;
    stop.guessedFloor = floor;

    const correct = isMissionCorrect(mission, buildingId, floor);
    stop.independentComplete = correct && !stop.usedHint;
    stop.status = correct ? (stop.usedHint ? 'correct_with_hint' : 'correct') : 'wrong';
    // Reveal answer & completion only AFTER this mission is submitted
    stop.answerBuildingId = mission.answer.buildingId;
    stop.answerBuildingName =
      BUILDINGS.find((b) => b.id === mission.answer.buildingId)?.name ?? mission.answer.buildingId;
    stop.answerFloor = mission.answer.floor;
    stop.completionText = mission.completion;

    this.playtest.awaitingNext = true;
    this.callbacks.onPlaytestUpdate?.(this.getPlaytestState());
    this.emitSnapshot();
    return { ...stop, pathPoints: [...stop.pathPoints] };
  }

  public nextPlaytestMission() {
    if (!this.playtest.active || !this.playtest.awaitingNext) return;
    this.playtest.awaitingNext = false;
    this.advancePlaytest();
  }

  public skipPlaytestStop() {
    if (!this.playtest.active || this.playtest.awaitingNext) return;
    const idx = this.playtest.currentIndex;
    const stop = this.playtest.stops[idx];
    const mission = this.playtestMissions[idx];
    if (!stop || !mission) return;
    this.recordPlaytestPoint(true);
    stop.elapsedSec = Math.round(((performance.now() - this.playtestStopStartTime) / 1000) * 10) / 10;
    stop.submitted = true;
    stop.status = 'skipped';
    stop.answerBuildingId = mission.answer.buildingId;
    stop.answerBuildingName =
      BUILDINGS.find((b) => b.id === mission.answer.buildingId)?.name ?? mission.answer.buildingId;
    stop.answerFloor = mission.answer.floor;
    stop.completionText = mission.completion;
    this.playtest.awaitingNext = true;
    this.callbacks.onPlaytestUpdate?.(this.getPlaytestState());
    this.emitSnapshot();
  }

  public finishPlaytestEarly() {
    if (!this.playtest.active) return;
    for (let i = this.playtest.currentIndex; i < this.playtest.stops.length; i++) {
      const stop = this.playtest.stops[i];
      const mission = this.playtestMissions[i];
      if (stop.status === 'in_progress') {
        this.recordPlaytestPoint(true);
        stop.elapsedSec =
          Math.round(((performance.now() - this.playtestStopStartTime) / 1000) * 10) / 10;
      }
      if (!stop.submitted && mission) {
        stop.submitted = true;
        stop.status = 'skipped';
        stop.answerBuildingId = mission.answer.buildingId;
        stop.answerBuildingName =
          BUILDINGS.find((b) => b.id === mission.answer.buildingId)?.name ?? mission.answer.buildingId;
        stop.answerFloor = mission.answer.floor;
        stop.completionText = mission.completion;
      }
    }
    this.completePlaytest();
  }

  public cancelPlaytest() {
    if (!this.playtest.active && !this.playtest.finished) return;
    this.playtestMissions = [];
    this.playtest = {
      active: false,
      awaitingNext: false,
      finished: false,
      currentIndex: 0,
      total: 0,
      startedAtIso: null,
      stops: [],
    };
    this.hintsEnabled = this.playtestPrevHints;
    this.syncGuidanceVisibility();
    this.callbacks.onPlaytestUpdate?.(this.getPlaytestState());
    this.emitSnapshot();
  }

  private recordPlaytestPoint(force = false) {
    if (!this.playtest.active || this.playtest.awaitingNext) return;
    const stop = this.playtest.stops[this.playtest.currentIndex];
    if (!stop || stop.status !== 'in_progress') return;
    const now = performance.now();
    const moved = Math.hypot(
      this.playerPos.x - this.playtestLastSamplePos.x,
      this.playerPos.z - this.playtestLastSamplePos.y,
    );
    if (!force && moved < 2.0 && now - this.playtestLastSampleTime < 2000) return;
    if (moved > 0.05) {
      stop.pathLengthM = Math.round((stop.pathLengthM + moved) * 10) / 10;
    }
    if (stop.pathPoints.length < 250) {
      const t = Math.round(((now - this.playtestStopStartTime) / 1000) * 10) / 10;
      stop.pathPoints.push({
        x: Math.round(this.playerPos.x * 10) / 10,
        z: Math.round(this.playerPos.z * 10) / 10,
        t,
      });
    }
    this.playtestLastSampleTime = now;
    this.playtestLastSamplePos.set(this.playerPos.x, this.playerPos.z);
  }

  private advancePlaytest() {
    const nextIdx = this.playtest.currentIndex + 1;
    if (nextIdx >= this.playtest.stops.length) {
      this.completePlaytest();
      return;
    }
    // Every mission restarts from MISSION_START_ID (第一校門)
    this.teleportTo(MISSION_START_ID);
    this.setTarget(null);

    this.playtest.currentIndex = nextIdx;
    const nextStop = this.playtest.stops[nextIdx];
    nextStop.status = 'in_progress';
    nextStop.pathPoints = [
      {
        x: Math.round(this.playerPos.x * 10) / 10,
        z: Math.round(this.playerPos.z * 10) / 10,
        t: 0,
      },
    ];
    this.playtestStopStartTime = performance.now();
    this.playtestLastSampleTime = this.playtestStopStartTime;
    this.playtestLastSamplePos.set(this.playerPos.x, this.playerPos.z);
    this.callbacks.onPlaytestUpdate?.(this.getPlaytestState());
    this.emitSnapshot();
  }

  private completePlaytest() {
    this.playtest.active = false;
    this.playtest.awaitingNext = false;
    this.playtest.finished = true;
    this.hintsEnabled = this.playtestPrevHints;
    this.setTarget(null);
    this.callbacks.onPlaytestUpdate?.(this.getPlaytestState());
    this.emitSnapshot();
  }

  private syncGuidanceVisibility() {
    const show = this.hintsEnabled && Boolean(this.activeTarget);
    this.routeGroup.visible = show;
    this.beaconGroup.visible = show;
  }

  public setTarget(destId: string | null): boolean {
    this.autoPath = null;
    if (!destId) {
      this.activeTarget = null;
      this.currentRoute = EMPTY_ROUTE;
      this.lastArrivedTargetId = null;
      this.syncGuidanceVisibility();
      this.rebuildRouteVisual();
      this.emitSnapshot();
      return true;
    }
    const found = this.findDestination(destId);
    if (!found) return false;

    this.activeTarget = found;
    this.lastArrivedTargetId = null;
    const node = this.goals.get(found.id);
    if (node) {
      this.beaconGroup.position.set(node.x, node.y, node.z);
    }
    this.syncGuidanceVisibility();
    this.recomputeRoute();
    this.emitSnapshot();
    return true;
  }

  /** 教室不放進 destinations（逐幀檢查附近地點用），需要時才查 */
  private findDestination(id: string): DestinationItem | undefined {
    const found = this.destinations.find((d) => d.id === id) ?? getRoomDestination(id);
    if (found && !this.goals.has(id)) {
      const p = this.nav.goalPoint(found.targetNodeId);
      if (p) this.goals.set(id, p);
    }
    return found;
  }

  public teleportTo(destId: string): boolean {
    this.autoPath = null;
    const found = this.findDestination(destId);
    if (!found) return false;
    const node = this.goals.get(found.id);
    if (!node) return false;

    this.playerPos.set(node.x, node.y, node.z);
    this.playerVelY = 0;
    this.isGrounded = true;
    this.smoothPlayerY = node.y;
    this.smoothCamY = node.y;
    // 抵達後面向建築；第一校門則面向校園內
    let lookYaw = Math.atan2(-(found.x - node.x), -(found.z - node.z));
    // 走廊裡背後就是牆或欄杆時，改挑背後最空的方向，鏡頭才看得到人和路
    const facing = lookYaw;
    let best = -Infinity;
    for (let k = 0; k < 16; k++) {
      this.camYaw = facing + (k * Math.PI) / 8;
      this.computeSafeCameraPos(true);
      if (k === 0 && this.lastSafeDist > 3) break;
      const score = Math.min(this.lastSafeDist, 4.5) + Math.cos(this.camYaw - facing) * 0.8;
      if (score > best) {
        best = score;
        lookYaw = this.camYaw;
      }
    }
    this.playerYaw = lookYaw;
    this.camYaw = lookYaw;
    this.currentCamDist = this.camDist;
    this.camera.position.copy(this.computeSafeCameraPos(true));
    this.camera.lookAt(this.playerPos.x, this.smoothCamY + 1.8, this.playerPos.z);
    this.playerRig.root.position.copy(this.playerPos);
    this.markVisited(found);
    this.recomputeRoute();
    this.emitSnapshot();
    return true;
  }

  /** 目前目標門口的座標，給找路挑戰算方向 */
  public getTargetPoint(): { x: number; y: number; z: number } | null {
    return (this.activeTarget && this.goals.get(this.activeTarget.id)) || null;
  }

  public getWaypoints(): { id: string; x: number; z: number }[] {
    return this.waypoints;
  }

  public getSnapshotPublic(): EngineSnapshot {
    return this.getSnapshot();
  }

  /** 目前導航路線的文字步驟；關閉提示或沒有導航時回傳空陣列 */
  public getRouteSteps(): string[] {
    if (!this.activeTarget || !this.hintsEnabled || this.currentRoute.points.length < 2) return [];
    return describeSteps(this.currentRoute.points, this.activeTarget.name);
  }

  public setWeather(w: Weather) {
    this.environment.setWeather(w);
  }

  public setAOEnabled(enabled: boolean) {
    this.aoEnabled = enabled;
    if (this.gtaoPass) this.gtaoPass.enabled = enabled && this.environment.getQualityLevel() === 0;
    try {
      localStorage.setItem('mingdao-ao', enabled ? '1' : '0');
    } catch {
      // 無痕模式等不能存就算了
    }
  }

  public isAOEnabled(): boolean {
    return this.aoEnabled;
  }

  public setMotionBlurEnabled(enabled: boolean) {
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    this.motionBlurEnabled = !isTouch && enabled;
    try {
      localStorage.setItem('mingdao-mblur', enabled ? '1' : '0');
    } catch {
      // 無痕模式等不能存就算了
    }
  }

  public isMotionBlurEnabled(): boolean {
    return this.motionBlurEnabled;
  }

  public setPlayerGender(g: PlayerGender) {
    this.playerRig.setGender(g);
    try {
      localStorage.setItem('mingdao-gender', g);
    } catch {
      // 無痕模式等不能存就算了
    }
  }

  public getPlayerGender(): PlayerGender {
    return this.playerRig.getGender();
  }

  public getWeather(): Weather {
    return this.environment.getWeather();
  }

  public getDestinations(): DestinationItem[] {
    return this.destinations;
  }

  private castCamera(head: THREE.Vector3, yaw: number, pitch: number, base: number): number {
    const c = Math.cos(pitch);
    const step = 0.2;
    let lastY = head.y;
    for (let d = step; d <= this.camDist; d += step) {
      const px = head.x + Math.sin(yaw) * c * d;
      const py = head.y + Math.sin(pitch) * d;
      const pz = head.z + Math.cos(yaw) * c * d;
      // Only treat as blocking camera if above stair-railing grazing noise
      const throughFloor = this.world.crossesFloor(px, pz, lastY, py);
      lastY = py;
      if (throughFloor || (py > base + 0.2 && this.world.collide({ x: px, z: pz }, Math.max(base, py - 0.9)))) return Math.max(0.3, d - step);
    }
    return this.camDist;
  }

  private computeSafeCameraPos(snap = false): THREE.Vector3 {
    const targetY = snap ? this.playerPos.y : this.smoothCamY;
    const head = new THREE.Vector3(this.playerPos.x, targetY + 1.9, this.playerPos.z);
    // 在地下一樓或往下的樓梯上，鏡頭可以低於地面
    const base = this.playerPos.y < -0.2 ? this.world.ground(this.playerPos.x, this.playerPos.z, -1.5) : 0;
    const straight = this.castCamera(head, this.camYaw, this.camPitch, base);
    // 背後貼著牆或柱子時鏡頭會擠到頭上、看不到自己：改從斜上方或側後方看，離開後再平順轉回
    let want: [number, number] = [0, 0];
    if (straight < 1.7) {
      let best = straight + 0.35;
      const keep = this.camAssist;
      for (const [dy, dp] of CAMERA_ASSIST) {
        const pitch = Math.min(1.25, this.camPitch + dp);
        // 已經在用的角度加一點分數，避免兩個角度來回跳
        const held = Math.abs(keep[0] - dy) + Math.abs(keep[1] - dp) < 0.3 ? 0.5 : 0;
        const d = Math.min(1.9, this.castCamera(head, this.camYaw + dy, pitch, base)) - Math.abs(dy) * 0.3 - dp * 0.15 + held;
        if (d > best) {
          best = d;
          want = [dy, pitch - this.camPitch];
        }
      }
    }
    const turn = snap ? 1 : 0.12;
    this.camAssist[0] += (want[0] - this.camAssist[0]) * turn;
    this.camAssist[1] += (want[1] - this.camAssist[1]) * turn;
    const yaw = this.camYaw + this.camAssist[0];
    const pitch = this.camPitch + this.camAssist[1];
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // 換角度時只退一小段，免得鏡頭越過欄板跑到走廊外面
    const cap = Math.hypot(...this.camAssist) > 0.15 ? 2 : this.camDist;
    const safeDist = Math.min(cap, this.castCamera(head, yaw, pitch, base));
    this.cameraBlocked = safeDist < this.camDist;
    this.lastSafeDist = safeDist;
    if (snap) {
      this.currentCamDist = safeDist;
    } else {
      // 往內收要立刻完成，否則鏡頭會有幾格穿進牆或樓板
      const alpha = safeDist < this.currentCamDist ? 1 : 0.07;
      this.currentCamDist = THREE.MathUtils.lerp(this.currentCamDist, safeDist, alpha);
    }
    const out = head.addScaledVector(dir, this.currentCamDist);
    out.y = Math.max(base + 0.5, out.y);
    return out;
  }

  /** 從人物頭部沿某個方向看出去，鏡頭最遠能退多少（不改變目前鏡頭） */
  private clearance(yaw: number, pitch: number, max: number): number {
    const { x, y, z } = this.playerPos;
    const c = Math.cos(pitch);
    const base = y < -0.2 ? this.world.ground(x, z, -1.5) : 0;
    let last = y + 1.9;
    for (let d = 0.3; d <= max; d += 0.3) {
      const px = x + Math.sin(yaw) * c * d;
      const py = y + 1.9 + Math.sin(pitch) * d;
      const pz = z + Math.cos(yaw) * c * d;
      if (py < base + 0.5) return d;
      if (this.world.crossesFloor(px, pz, last, py) || this.world.collide({ x: px, z: pz }, Math.max(base, py - 0.9))) return d - 0.3;
      last = py;
    }
    return max;
  }

  /**
   * 上下樓梯與狹窄處的自動視角：走路時順著樓梯方向轉正，下樓時抬高鏡頭看得到下面的踏階，
   * 上樓時放低；鏡頭被牆或樓板擋住時，換到看得比較遠的角度。自己轉過視角後 1.2 秒內不介入。
   */
  private followStairs(dt: number, canFollow: boolean, moving: boolean): void {
    if (!canFollow || !moving || this.arriveYaw !== null) return;
    const { x, y, z } = this.playerPos;
    const g = (dx: number, dz: number) => {
      const h = this.world.ground(x + dx, z + dz, y + 0.3);
      return Math.abs(h - y) < 0.9 ? h - y : 0;
    };
    const gx = (g(0.6, 0) - g(-0.6, 0)) / 1.2;
    const gz = (g(0, 0.6) - g(0, -0.6)) / 1.2;
    const slope = Math.hypot(gx, gz);
    const headX = -Math.sin(this.playerYaw);
    const headZ = -Math.cos(this.playerYaw);
    const along = slope > 0.01 ? (gx * headX + gz * headZ) / slope : 0;
    const onStairs = slope > 0.28 && slope < 1.4 && Math.abs(along) > 0.6;
    if (onStairs && !this.autoPath) {
      const up = Math.sign(along);
      const want = Math.atan2((-gx / slope) * up, (-gz / slope) * up);
      const diff = Math.atan2(Math.sin(want - this.camYaw), Math.cos(want - this.camYaw));
      if (Math.abs(diff) < 1) this.camYaw += diff * (1 - Math.exp(-2.6 * dt));
    }
    if (this.autoCamTick-- <= 0) {
      this.autoCamTick = 5;
      const pref = onStairs ? (along < 0 ? 0.52 : 0.02) : this.userPitch;
      const reach = Math.min(this.camDist, 5);
      const room = this.clearance(this.camYaw, pref, reach);
      if (!onStairs && room > 2.6) this.autoPitch = this.autoPitch === null ? null : pref;
      else {
        let best = pref;
        let score = room;
        for (const d of [-0.16, 0.16, -0.32, 0.32, 0.48]) {
          const p = THREE.MathUtils.clamp(pref + d, -0.3, 1);
          const s = this.clearance(this.camYaw, p, reach) - Math.abs(d) * 2.2;
          if (s > score + 0.35) [best, score] = [p, s];
        }
        this.autoPitch = best;
      }
    }
    if (this.autoPitch !== null) {
      this.camPitch += (this.autoPitch - this.camPitch) * (1 - Math.exp(-3.2 * dt));
      if (!onStairs && Math.abs(this.camPitch - this.userPitch) < 0.01) this.autoPitch = null;
    }
  }

  /** 走廊窄，正對教室時鏡頭會貼牆；試各個方向，挑門牌入鏡、又沒被柱子擋住的角度 */
  private pickArriveView(signX: number, signY: number, signZ: number, facing: number): { yaw: number; pitch: number } {
    const keep = [this.camYaw, this.camPitch, this.currentCamDist] as const;
    let best = { yaw: facing, pitch: 0.1 };
    let bestScore = -Infinity;
    const look = new THREE.Vector3();
    const toSign = new THREE.Vector3();
    for (let k = -12; k < 12; k++) {
      for (const pitch of [0, 0.1, 0.22]) {
        this.camYaw = facing + (k * Math.PI) / 12;
        this.camPitch = pitch;
        const cam = this.computeSafeCameraPos(true);
        look.set(this.playerPos.x, this.playerPos.y + 1.8, this.playerPos.z).sub(cam);
        toSign.set(signX, signY, signZ).sub(cam);
        const angle = look.angleTo(toSign);
        const away = toSign.length();
        let hidden = false;
        for (let t = 0.03; t < 0.9 && !hidden; t += 0.05) {
          // 視線兩側各留一點寬度，柱子才不會剛好擋住半個畫面
          for (const side of [-0.45, 0, 0.45]) {
            const off = (side * (1 - t)) / Math.max(1, away);
            const p = { x: cam.x + toSign.x * t - toSign.z * off, z: cam.z + toSign.z * t + toSign.x * off };
            if (this.world.collide(p, cam.y + toSign.y * t - 0.9)) hidden = true;
          }
        }
        // 樹葉沒有碰撞，另外檢查鏡頭到人物、鏡頭到門牌的視線
        const leafy = TREES.some(([tx, tz, , h]) => {
          const near = Math.hypot(tx - this.playerPos.x, tz - this.playerPos.z) < 14;
          if (!near) return false;
          for (let t = 0; t <= 0.9; t += 0.15) {
            const y = cam.y + toSign.y * t;
            const side = Math.hypot(cam.x + toSign.x * t - tx, cam.z + toSign.z * t - tz) / (h * 0.5);
            const up = (y - h * 0.55) / (h * 0.4);
            if (side * side + up * up < 1) return true;
          }
          return false;
        });
        const score =
          Math.min(this.lastSafeDist, 3.2) * 0.6 -
          Math.max(0, angle - 0.22) * 8 -
          Math.max(0, 3 - away) * 2 -
          (this.lastSafeDist < 1.3 ? 2 : 0) -
          Math.abs(k) * 0.05 -
          Math.max(0, away - 4.2) * 0.5 -
          (hidden ? 3 : 0) -
          (leafy ? 2 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = { yaw: this.camYaw, pitch };
        }
      }
    }
    [this.camYaw, this.camPitch, this.currentCamDist] = keep;
    return best;
  }

  private recomputeRoute() {
    if (!this.activeTarget) {
      this.currentRoute = EMPTY_ROUTE;
      this.lastRouteSignature = '';
      this.rebuildRouteVisual();
      return;
    }
    this.currentRoute = this.nav.findRoute(
      this.playerPos.x,
      this.playerPos.z,
      this.activeTarget.targetNodeId,
      this.playerPos.y,
    );
    const sig = `${this.currentRoute.nodeIds.join('|')}:${Math.round(this.playerPos.x / 2)}:${Math.round(this.playerPos.z / 2)}`;
    if (sig !== this.lastRouteSignature) {
      this.lastRouteSignature = sig;
      this.rebuildRouteVisual();
    }
  }

  private rebuildRouteVisual() {
    this.routeDotPositions = [];
    const pts = this.currentRoute.points;
    if (pts.length < 2) {
      this.routeMesh.count = 0;
      return;
    }

    let accumDist = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const dy = Math.abs(b.y - a.y);
      const isStair = dy > 0.25;
      // 偵測轉角：前後段水平方向夾角大於約 25° 處標亮
      let turnStart = 0;
      let turnEnd = 0;
      if (i > 1 && segLen > 0.05) {
        const p0 = pts[i - 2];
        const pl = Math.hypot(a.x - p0.x, a.z - p0.z);
        if (pl > 0.05) {
          const dot = ((a.x - p0.x) * (b.x - a.x) + (a.z - p0.z) * (b.z - a.z)) / (pl * segLen);
          if (dot < 0.9) turnStart = 1;
        }
      }
      if (i < pts.length - 1 && segLen > 0.05) {
        const p2 = pts[i + 1];
        const nl = Math.hypot(p2.x - b.x, p2.z - b.z);
        if (nl > 0.05) {
          const dot = ((b.x - a.x) * (p2.x - b.x) + (b.z - a.z) * (p2.z - b.z)) / (segLen * nl);
          if (dot < 0.9) turnEnd = 1;
        }
      }
      const stepLen = isStair ? 1.45 : 1.9;
      const count = Math.max(1, Math.floor(Math.hypot(segLen, dy) / stepLen));
      for (let s = i === 1 ? 1 : 0; s < count; s++) {
        if (this.routeDotPositions.length >= this.maxRouteDots) break;
        const t = s / count;
        const nearTurn = (turnStart && t < 0.28) || (turnEnd && t > 0.72) ? 1 : 0;
        const turn = isStair ? 1 : nearTurn;
        this.routeDotPositions.push({
          x: THREE.MathUtils.lerp(a.x, b.x, t),
          y: THREE.MathUtils.lerp(a.y, b.y, t),
          z: THREE.MathUtils.lerp(a.z, b.z, t),
          dist: accumDist + Math.hypot(segLen, dy) * t,
          turn,
        });
      }
      accumDist += Math.hypot(segLen, dy);
    }
    this.routeMesh.count = this.routeDotPositions.length;
    for (let i = 0; i < this.routeDotPositions.length; i++) {
      const p = this.routeDotPositions[i];
      this.routeDummy.position.set(p.x, p.y + (p.turn ? 0.56 : 0.44), p.z);
      this.routeDummy.updateMatrix();
      this.routeMesh.setMatrixAt(i, this.routeDummy.matrix);
      this.routeOrderAttr.setX(i, i);
      this.routeDistAttr.setX(i, p.dist);
      this.routeTurnAttr.setX(i, p.turn);
    }
    this.routeMesh.instanceMatrix.needsUpdate = true;
    this.routeOrderAttr.needsUpdate = true;
    this.routeDistAttr.needsUpdate = true;
    this.routeTurnAttr.needsUpdate = true;
  }

  private burstWaypoint(id: string) {
    const w = this.waypoints.find((p) => p.id === id);
    if (w) w.burst = 1;
  }

  /** 從錨點清單傳送：只能去走到過的錨點，抵達時錨點會亮一下 */
  public teleportToWaypoint(id: string): boolean {
    if (!this.unlockedWaypointIds.has(id) || !this.teleportTo(id)) return false;
    this.burstWaypoint(id);
    return true;
  }

  private markVisited(dest: DestinationItem) {
    this.visitedIds.add(dest.id);
    if (QUEST_ORDER.includes(dest.id)) {
      this.questCompletedIds.add(dest.id);
    }
    if (this.waypoints.some((w) => w.id === dest.id) && !this.unlockedWaypointIds.has(dest.id)) {
      this.unlockedWaypointIds.add(dest.id);
      this.burstWaypoint(dest.id);
      this.callbacks.onUnlockWaypoint(dest);
    }
  }

  /** 分段移動，避免高速時穿過薄牆 */
  private movePlayer(dx: number, dz: number) {
    const { minX, maxX, minZ, maxZ } = CAMPUS_META.bounds;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
    this.lastCollisionId = null;
    for (let i = 0; i < n; i++) {
      const p = {
        x: THREE.MathUtils.clamp(this.playerPos.x + dx / n, minX, maxX),
        z: THREE.MathUtils.clamp(this.playerPos.z + dz / n, minZ, maxZ),
      };
      if (this.world.collide(p, this.playerPos.y)) {
        this.lastCollisionId = 'obstacle';
        const step = Math.hypot(dx, dz) / n;
        const gone = (p.x - this.playerPos.x) * dx + (p.z - this.playerPos.z) * dz;
        if (!this.autoPath && step > 0.01 && gone < step * step * n * 0.3) this.slipAround(p, dx / n / step, dz / n / step, step);
      }
      // 不鑽進樓梯正下方：那裡站不直，鏡頭也會卡進踏階裡
      if (!this.autoPath && this.isGrounded) {
        const { x, y, z } = this.playerPos;
        const low = (px: number, pz: number) => this.world.tooLow(px, pz, this.world.ground(px, pz, y));
        if (low(p.x, p.z) && !low(x, z)) {
          if (!low(p.x, z)) p.z = z;
          else if (!low(x, p.z)) p.x = x;
          else return;
        }
      }
      this.playerPos.x = p.x;
      this.playerPos.z = p.z;
      this.followGround();
    }
  }

  /** 正面撞上柱子、樹幹或牆角時，往較近的空側滑開；正對一整面牆則停住 */
  private slipAround(p: { x: number; z: number }, fx: number, fz: number, step: number) {
    const free = (x: number, z: number) => {
      const q = { x, z };
      this.world.collide(q, this.playerPos.y);
      return Math.hypot(q.x - x, q.z - z) < 0.02;
    };
    const { x, z } = this.playerPos;
    for (let side = 0.15; side <= 0.9; side += 0.15) {
      for (const sign of [1, -1]) {
        const sx = -fz * sign;
        const sz = fx * sign;
        const ax = x + sx * side - fx * 0.03;
        const az = z + sz * side - fz * 0.03;
        if (!free(ax, az) || !free(ax + fx * 0.5, az + fz * 0.5) || !free(ax + fx, az + fz)) continue;
        p.x = x + sx * step - fx * 0.01;
        p.z = z + sz * step - fz * 0.01;
        this.world.collide(p, this.playerPos.y);
        return;
      }
    }
  }

  /** 站在台階、平台或天橋上時貼合地面，踏空則開始下落 */
  private followGround() {
    if (!this.isGrounded) return;
    const g = this.world.ground(this.playerPos.x, this.playerPos.z, this.playerPos.y);
    if (g < this.playerPos.y - 0.6) this.isGrounded = false;
    else this.playerPos.y = g;
  }

  private animate = () => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    // Q / E keyboard camera rotation
    if (this.keys.has('q')) this.camYaw += dt * 1.9;
    if (this.keys.has('e')) this.camYaw -= dt * 1.9;
    if (this.keys.has('q') || this.keys.has('e')) this.lastLookTime = elapsed;

    // Compute input direction relative to camera yaw
    let inputForward = 0;
    let inputRight = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) inputForward += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) inputForward -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) inputRight += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) inputRight -= 1;
    inputForward -= this.joyY;
    inputRight += this.joyX;

    const inputLen = Math.hypot(inputForward, inputRight);
    if (inputLen > 0.05) this.autoPath = null;
    const canFollow = this.dragPointerId === null && elapsed - this.lastLookTime > 1.2;
    if (this.autoPath) this.stepAutoWalk(dt, canFollow);
    if (this.arriveYaw !== null && inputLen <= 0.05 && !this.autoPath) {
      const diff = Math.atan2(Math.sin(this.arriveYaw - this.camYaw), Math.cos(this.arriveYaw - this.camYaw));
      this.camYaw += diff * Math.min(1, dt * 4);
      this.playerYaw = this.camYaw;
      this.camPitch += (this.arrivePitch - this.camPitch) * Math.min(1, dt * 3);
      if (Math.abs(diff) < 0.02) this.arriveYaw = null;
    }
    const sprint = this.keys.has('shift');
    const moveSpeed = sprint ? 10 : 5;

    if (inputLen > 0.05) {
      const nf = inputForward / Math.max(1, inputLen);
      const nr = inputRight / Math.max(1, inputLen);
      // 往左右走時鏡頭慢慢跟著轉，手機單手也能轉彎；往後退時不轉（不要再加上朝人物方向的拉力，兩者相加會一直打轉）
      if (canFollow && nf > -0.3) {
        this.camYaw -= nr * dt * 1.5;
      }
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);

      const moveX = fwdX * nf + rightX * nr;
      const moveZ = fwdZ * nf + rightZ * nr;
      const targetYaw = Math.atan2(-moveX, -moveZ);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 11);

      const prevX = this.playerPos.x;
      const prevZ = this.playerPos.z;
      this.movePlayer(moveX * moveSpeed * dt, moveZ * moveSpeed * dt);
      const actualDist = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
      this.lastSpeed = dt > 0 ? actualDist / dt : 0;

      // Stuck check for AI acceptance
      const moved = Math.hypot(
        this.playerPos.x - this.lastProgressPos.x,
        this.playerPos.z - this.lastProgressPos.z,
      );
      if (moved < 0.08) {
        this.stuckTimer += dt;
        this.isStuck = this.stuckTimer > 1.5;
      } else {
        this.stuckTimer = 0;
        this.isStuck = false;
        this.lastProgressPos.copy(this.playerPos);
      }
    } else if (!this.autoPath) {
      this.lastSpeed = 0;
      this.stuckTimer = 0;
      this.isStuck = false;
    }

    this.followStairs(dt, canFollow, this.lastSpeed > 0.5);

    // Simple gravity / jump
    if (!this.isGrounded || this.playerVelY > 0) {
      this.playerPos.y += this.playerVelY * dt;
      this.playerVelY -= 24 * dt;
      const floor = this.world.ground(this.playerPos.x, this.playerPos.z, this.playerPos.y);
      if (this.playerVelY <= 0 && this.playerPos.y <= floor) {
        this.playerPos.y = floor;
        this.playerVelY = 0;
        this.isGrounded = true;
      }
    }

    // Smooth vertical height on stairs so discrete step height never shakes character or camera
    const yBlend = 1 - Math.exp(-14 * dt);
    const camYBlend = 1 - Math.exp(-8.5 * dt);
    this.smoothPlayerY = this.isGrounded
      ? THREE.MathUtils.lerp(this.smoothPlayerY, this.playerPos.y, yBlend)
      : this.playerPos.y;
    this.smoothCamY = this.isGrounded
      ? THREE.MathUtils.lerp(this.smoothCamY, this.playerPos.y, camYBlend)
      : THREE.MathUtils.lerp(this.smoothCamY, this.playerPos.y, 1 - Math.exp(-12 * dt));

    this.playerRig.root.position.set(this.playerPos.x, this.smoothPlayerY, this.playerPos.z);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.updateAnimation(dt, this.lastSpeed, this.isGrounded);

    // Smooth orbit camera behind player with obstacle pull-in
    const safeCam = this.computeSafeCameraPos();
    const camLerp = 1 - Math.exp(-11 * dt);
    this.playerRig.root.visible = this.currentCamDist > 1.1; // 貼牆時鏡頭會靠到頭部，先隱藏人物
    if (this.cameraBlocked) this.camera.position.copy(safeCam);
    else this.camera.position.lerp(safeCam, camLerp);
    this.camera.lookAt(this.playerPos.x, this.smoothCamY + 1.8, this.playerPos.z);

    this.environment.setViewDistance(this.currentCamDist);
    this.environment.update(this.playerPos.x, this.playerPos.z, this.camera, dt);
    this.updateStudents(dt, this.camera, this.environment.getWeather() === 'rain');

    // Animate waypoints & beacon (fade beam when camera is close so it never splits the screen)
    this.updateWaypoints(elapsed, dt, this.unlockedWaypointIds, this.camera.position);
    if (this.beaconGroup.visible) {
      const pulse = 1 + Math.sin(elapsed * 3.0) * 0.1;
      this.beaconRing.scale.set(pulse, pulse, 1);
      const camToBeacon = Math.hypot(
        this.camera.position.x - this.beaconGroup.position.x,
        this.camera.position.z - this.beaconGroup.position.z,
      );
      const fade = THREE.MathUtils.clamp((camToBeacon - 3.5) / 8, 0, 1);
      (this.beaconBeam.material as THREE.MeshBasicMaterial).opacity =
        (0.11 + Math.sin(elapsed * 2.2) * 0.035) * fade;
      (this.beaconRing.material as THREE.MeshBasicMaterial).opacity = 0.58 * fade;
    }
    if (this.routeDotPositions.length > 0) {
      this.routeShader.uniforms.uTime.value = elapsed;
    }

    // Check waypoint unlocks & arrival
    let closest: DestinationItem | null = null;
    let closestDist = 11;
    for (const dest of this.destinations) {
      const node = this.goals.get(dest.id);
      if (!node) continue;
      if (Math.abs(this.playerPos.y - node.y) > 2) continue;
      const d = Math.hypot(this.playerPos.x - node.x, this.playerPos.z - node.z);
      if (d < 5) {
        this.markVisited(dest);
      }
      if (d < closestDist) {
        closestDist = d;
        closest = dest;
      }
    }

    if (closest?.id !== this.nearbyDest?.id) {
      this.nearbyDest = closest;
      this.callbacks.onNearbyChange(closest);
    }

    if (this.playtest.active) {
      this.recordPlaytestPoint(false);
    }

    if (!this.playtest.active && this.activeTarget) {
      const node = this.goals.get(this.activeTarget.id);
      if (node) {
        const dist = Math.hypot(this.playerPos.x - node.x, this.playerPos.z - node.z);
        const reach = this.activeTarget.kind === 'room' ? 2.5 : 4.5;
        if (dist < reach && Math.abs(this.playerPos.y - node.y) < 1.5 && !this.autoPath && this.lastArrivedTargetId !== this.activeTarget.id) {
          this.lastArrivedTargetId = this.activeTarget.id;
          this.markVisited(this.activeTarget);
          this.recomputeRoute();
          const wall = this.activeTarget.kind === 'room' ? nearestWall(this.world, node.x, node.y, node.z) : null;
          if (!wall && this.activeTarget.kind === 'room') {
            const view = this.pickArriveView(node.x, node.y + 2.6, node.z, this.camYaw);
            this.arriveYaw = view.yaw;
            this.arrivePitch = view.pitch;
          }
          if (this.activeTarget.kind === 'building') {
            // 抵達建築時，鏡頭轉向建築外牆，不要停在背對它的方向
            const door = doorNear(this.activeTarget.id, node.x, node.z);
            const dx = (door?.[0] ?? this.activeTarget.x) - this.playerPos.x;
            const dz = (door?.[1] ?? this.activeTarget.z) - this.playerPos.z;
            const far = Math.hypot(dx, dz) || 1;
            let d = 1;
            while (d < far && !this.world.collide({ x: this.playerPos.x + (dx / far) * d, z: this.playerPos.z + (dz / far) * d }, node.y + 1)) d += 0.5;
            const reachOut = Math.max(1, d - 1) / far;
            const view = this.pickArriveView(this.playerPos.x + dx * reachOut, node.y + 4, this.playerPos.z + dz * reachOut, Math.atan2(-dx, -dz));
            this.arriveYaw = door ? Math.atan2(-dx, -dz) : view.yaw;
            this.arrivePitch = door ? 0.08 : Math.min(view.pitch, -0.06); // 略抬頭，看得到樓名
          }
          if (wall) {
            const reachOut = wall.d - 0.5;
            const view = this.pickArriveView(node.x + wall.nx * reachOut, node.y + 2.6, node.z + wall.nz * reachOut, Math.atan2(-wall.nx, -wall.nz));
            this.arriveYaw = view.yaw;
            this.arrivePitch = view.pitch;
          }
          this.callbacks.onArrive(this.activeTarget);
        }
      }
    }

    this.snapshotAccum += dt;
    if (this.snapshotAccum >= 0.22) {
      this.snapshotAccum = 0;
      if (this.activeTarget && this.lastSpeed > 0.2) {
        this.recomputeRoute();
      }
      if (this.playtest.active) {
        const stop = this.playtest.stops[this.playtest.currentIndex];
        if (stop && stop.status === 'in_progress') {
          stop.elapsedSec =
            Math.round(((performance.now() - this.playtestStopStartTime) / 1000) * 10) / 10;
        }
        this.callbacks.onPlaytestUpdate?.(this.getPlaytestState());
      }
      this.emitSnapshot();
    }

    if (this.usePost && this.composer && this.colorGradePass && this.environment.getQualityLevel() === 0) {
      if (this.gtaoPass) this.gtaoPass.enabled = this.aoEnabled;
      if (this.atmosphereFxPass) {
        const u = this.atmosphereFxPass.uniforms;
        u.uAspect.value = Math.max(0.5, this.camera.aspect);
        const duskBase = this.environment.getDuskGlow();
        if (duskBase > 0.001) {
          const sunDir = this.environment.getSunDirection();
          this.camera.getWorldDirection(this.camFwdVec);
          const facing = THREE.MathUtils.smoothstep(this.camFwdVec.dot(sunDir), 0.02, 0.52);
          this.sunProjVec.copy(this.camera.position).addScaledVector(sunDir, 900).project(this.camera);
          const sx = this.sunProjVec.x * 0.5 + 0.5;
          const sy = this.sunProjVec.y * 0.5 + 0.5;
          const offFade =
            THREE.MathUtils.smoothstep(sx, -0.45, 0.05) *
            THREE.MathUtils.smoothstep(1.45 - sx, 0.0, 0.5) *
            THREE.MathUtils.smoothstep(sy, -0.35, 0.08) *
            THREE.MathUtils.smoothstep(1.45 - sy, 0.0, 0.5);
          u.uSunScreen.value.set(sx, sy);
          u.uDuskGlow.value = duskBase * facing * offFade;
        } else {
          u.uDuskGlow.value = 0;
        }
        const safeDt = Math.max(0.008, dt);
        const dYaw = Math.atan2(Math.sin(this.camYaw - this.prevCamYaw), Math.cos(this.camYaw - this.prevCamYaw));
        const dPitch = this.camPitch - this.prevCamPitch;
        this.prevCamYaw = this.camYaw;
        this.prevCamPitch = this.camPitch;
        if (this.motionBlurEnabled) {
          const tx = THREE.MathUtils.clamp((dYaw / safeDt) * 0.0011, -0.011, 0.011);
          const ty = THREE.MathUtils.clamp((dPitch / safeDt) * 0.0011, -0.007, 0.007);
          const k = 1 - Math.exp(-14 * safeDt);
          this.blurVel.x += (tx - this.blurVel.x) * k;
          this.blurVel.y += (ty - this.blurVel.y) * k;
          const amp = this.blurVel.length();
          u.uBlurVec.value.copy(this.blurVel);
          u.uBlurAmp.value = amp > 0.0005 ? amp : 0;
        } else {
          this.blurVel.set(0, 0);
          u.uBlurAmp.value = 0;
        }
      }
      const g = this.environment.getColorGrade();
      this.colorGradePass.uniforms.uContrast.value = g.contrast;
      this.colorGradePass.uniforms.uSaturation.value = g.saturation;
      this.colorGradePass.uniforms.uShadowTint.value.set(...g.shadowTint);
      this.colorGradePass.uniforms.uHighlightTint.value.set(...g.highlightTint);
      this.composer.render();
    } else {
      if (this.gtaoPass) this.gtaoPass.enabled = false;
      this.renderer.render(this.scene, this.camera);
    }
  };

  /** 開始或停止「帶我走」。關閉提示或試玩驗收時不提供，免得變成代答 */
  public toggleAutoWalk(): boolean {
    if (this.autoPath || !this.activeTarget || !this.hintsEnabled || this.playtest.active) {
      this.autoPath = null;
      return false;
    }
    this.recomputeRoute();
    const points = this.currentRoute.points;
    if (points.length < 2) return false;
    this.autoPath = { points: points.map((p) => ({ x: p.x, y: p.y, z: p.z })), k: 1 };
    return true;
  }

  private stepAutoWalk(dt: number, turnCamera: boolean) {
    const path = this.autoPath!;
    let budget = 6 * dt;
    const from = this.playerPos.clone();
    while (budget > 1e-4 && path.k < path.points.length) {
      const dx = path.points[path.k].x - this.playerPos.x;
      const dz = path.points[path.k].z - this.playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.35) {
        path.k++;
        continue;
      }
      const step = Math.min(budget, d, 0.2);
      this.movePlayer((dx / d) * step, (dz / d) * step);
      budget -= step;
    }
    const moved = Math.hypot(this.playerPos.x - from.x, this.playerPos.z - from.z);
    this.lastSpeed = dt > 0 ? moved / dt : 0;
    this.stuckTimer = moved < dt ? this.stuckTimer + dt : 0;
    if (path.k >= path.points.length || this.stuckTimer > 1.5) {
      this.autoPath = null;
      this.stuckTimer = 0;
      return;
    }
    // 看向前方約 3.5 公尺的路，轉彎才平順
    let ahead = 0;
    let look = path.points[path.k];
    let prev: { x: number; z: number } = this.playerPos;
    for (let i = path.k; i < path.points.length && ahead < 3.5; i++) {
      look = path.points[i];
      ahead += Math.hypot(look.x - prev.x, look.z - prev.z);
      prev = look;
    }
    const heading = Math.atan2(-(look.x - this.playerPos.x), -(look.z - this.playerPos.z));
    const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
    this.playerYaw += turn(this.playerYaw, heading) * Math.min(1, dt * 8);
    if (turnCamera) {
      this.camYaw += turn(this.camYaw, heading) * Math.min(1, dt * 2.6);
      if (this.autoPitch === null) this.camPitch += (this.userPitch - this.camPitch) * Math.min(1, dt * 1.5);
    }
  }

  private walkRoute(id: string, maxSeconds = 300) {
    const reached = this.setTarget(id);
    const goal = this.goals.get(id);
    if (!goal || !reached) return { arrived: false, seconds: 0, distance: 0 };
    const { points, distance } = this.currentRoute;
    const dt = 1 / 30;
    let k = 1;
    let t = 0;
    for (; t < maxSeconds && k < points.length; t += dt) {
      const dx = points[k].x - this.playerPos.x;
      const dz = points[k].z - this.playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.35) k++;
      else this.movePlayer((dx / d) * 5 * dt, (dz / d) * 5 * dt);
    }
    const left = Math.hypot(goal.x - this.playerPos.x, goal.z - this.playerPos.z);
    this.recomputeRoute();
    return { arrived: left < 1 && Math.abs(goal.y - this.playerPos.y) < 0.6, seconds: Math.round(t), distance: Math.round(distance) };
  }

  private getSnapshot(): EngineSnapshot {
    let targetInfo: EngineSnapshot['target'] = null;
    if (this.activeTarget) {
      const node = this.goals.get(this.activeTarget.id);
      const dist = node
        ? Math.hypot(this.playerPos.x - node.x, this.playerPos.z - node.z)
        : 0;
      targetInfo = {
        id: this.activeTarget.id,
        name: this.activeTarget.name,
        distance: Math.round(dist * 10) / 10,
        routeDistance: Math.round(this.currentRoute.distance * 10) / 10,
        floorHint: describeFloors(this.currentRoute.points),
      };
    }

    return {
      player: {
        x: Math.round(this.playerPos.x * 100) / 100,
        y: Math.round(this.playerPos.y * 100) / 100,
        z: Math.round(this.playerPos.z * 100) / 100,
        yawDeg: Math.round(((this.playerYaw * 180) / Math.PI + 360) % 360),
        speed: Math.round(this.lastSpeed * 10) / 10,
      },
      target: targetInfo,
      route: this.currentRoute.points,
      hintsEnabled: this.hintsEnabled,
      autoWalking: this.autoPath !== null,
      playtest: {
        active: this.playtest.active,
        awaitingNext: this.playtest.awaitingNext,
        finished: this.playtest.finished,
        currentIndex: this.playtest.currentIndex,
        total: this.playtest.total,
        currentMissionId: this.playtest.active
          ? (this.playtest.stops[this.playtest.currentIndex]?.missionId ?? null)
          : null,
        independentCount: this.playtest.stops.filter((s) => s.independentComplete).length,
        correctWithHintCount: this.playtest.stops.filter((s) => s.status === 'correct_with_hint').length,
      },
      visitedIds: Array.from(this.visitedIds),
      unlockedWaypointIds: Array.from(this.unlockedWaypointIds),
      questCompletedIds: Array.from(this.questCompletedIds),
      consoleErrors: this.consoleErrors,
      lastCollisionId: this.lastCollisionId,
      cameraBlocked: this.cameraBlocked,
      isStuck: this.isStuck,
      layoutVerified: CAMPUS_META.layoutVerified,
    };
  }

  /** 測試用：在某地點附近隨機推擠，回傳一步內最大的掉落高度 */
  private wander(id: string, steps: number): number {
    if (!this.teleportTo(id)) return -1;
    const y0 = this.playerPos.y;
    let worst = 0;
    let a = 0;
    for (let k = 0; k < steps && worst < 1; k++) {
      if (k % 50 === 0) a = Math.random() * Math.PI * 2;
      this.movePlayer(Math.cos(a) * 0.12, Math.sin(a) * 0.12);
      if (this.isGrounded) continue;
      worst = Math.max(worst, this.playerPos.y - this.world.ground(this.playerPos.x, this.playerPos.z, this.playerPos.y));
      this.isGrounded = true;
    }
    return y0 > 1 ? worst : 0;
  }

  private emitSnapshot() {
    this.callbacks.onSnapshot(this.getSnapshot());
  }

  private exposeDebugApi() {
    // Strictly read-only inspection API for AI / automated verification
    window.__MINGDAO_DEBUG__ = {
      getState: () => this.getSnapshot(),
      listDestinations: () =>
        this.destinations.map((d) => ({
          id: d.id,
          name: d.name,
          x: d.x,
          z: d.z,
          grade: d.dataGrade,
        })),
      getCameraYaw: () => Math.round(((this.camYaw * 180) / Math.PI + 360) % 360),
    };
    // Optional test hooks only when explicitly loaded with ?test=1
    if (new URLSearchParams(window.location.search).get('test') === '1') {
      window.__MINGDAO_TEST__ = {
        setTarget: (id) => this.setTarget(id),
        setWeather: (w) => this.setWeather(w),
        teleportTo: (id) => this.teleportTo(id),
        walkRoute: (id, maxSeconds) => this.walkRoute(id, maxSeconds),
        autoWalk: (id) => {
          this.setTarget(id);
          const goal = this.goals.get(id);
          if (!goal || !this.toggleAutoWalk()) return false;
          for (let i = 0; i < 9000 && this.autoPath; i++) this.stepAutoWalk(1 / 30, true);
          return Math.hypot(goal.x - this.playerPos.x, goal.z - this.playerPos.z) < 1 && Math.abs(goal.y - this.playerPos.y) < 0.6;
        },
        listRooms: () => ROOMS.map((r) => ({ id: r.id, name: r.name, floor: r.floor, walkable: !!getRoomSpot(r.id) })),
        wander: (id, steps) => this.wander(id, steps),
        look: (x, y, z, yaw) => {
          this.playerPos.set(x, y, z);
          this.isGrounded = true;
          this.smoothCamY = this.smoothPlayerY = y;
          this.camYaw = this.playerYaw = yaw;
          this.camPitch = 0.02;
          this.computeSafeCameraPos(true);
        },
        push: (points) => {
          for (const [tx, tz] of points) {
            for (let i = 0; i < 400; i++) {
              const dx = tx - this.playerPos.x;
              const dz = tz - this.playerPos.z;
              const d = Math.hypot(dx, dz);
              if (d < 0.12) break;
              this.movePlayer((dx / d) * Math.min(0.1, d), (dz / d) * Math.min(0.1, d));
            }
          }
          return { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z };
        },
        probeCamera: (x, y, z) => {
          this.playerPos.set(x, y, z);
          this.smoothCamY = this.smoothPlayerY = y;
          let bad = 0;
          for (let k = 0; k < 24; k++) {
            this.camYaw = (k / 24) * Math.PI * 2;
            const cam = this.computeSafeCameraPos(true);
            const head = y + 1.9;
            let last = head;
            for (let i = 1; i <= 40; i++) {
              const t = i / 40;
              const py = head + (cam.y - head) * t;
              if (this.world.crossesFloor(x + (cam.x - x) * t, z + (cam.z - z) * t, last, py - 0.44)) {
                bad++;
                break;
              }
              last = py;
            }
          }
          this.camera.position.copy(this.computeSafeCameraPos(true));
          return bad;
        },
      };
    }
  }

  public dispose() {
    cancelAnimationFrame(this.rafId);
    console.error = this.origConsoleError;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.routeMesh.geometry.dispose();
    (this.routeMesh.material as THREE.Material).dispose();
    this.gtaoPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
