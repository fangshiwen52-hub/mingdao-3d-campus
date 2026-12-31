import * as THREE from 'three';
import {
  CAMPUS_META,
  LANDMARKS,
  QUEST_ORDER,
  getAllDestinations,
  type DestinationItem,
} from '../data/campus';
import { buildCampus, type ColliderBox, type WaypointVisual } from './campusBuilder';
import { createPlayerRig } from './character';
import { findRoute, getNavNode, type RouteResult } from './pathfinding';

export interface EngineSnapshot {
  player: { x: number; y: number; z: number; yawDeg: number; speed: number };
  target: { id: string; name: string; distance: number; routeDistance: number } | null;
  route: Array<{ x: number; z: number }>;
  hintsEnabled: boolean;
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
      teleportTo: (id: string) => boolean;
    };
  }
}

export class CampusEngine {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private colliders: ColliderBox[] = [];
  private waypoints: WaypointVisual[] = [];
  private updateWaypoints!: (elapsed: number, unlocked: Set<string>) => void;
  private playerRig = createPlayerRig();
  private destinations = getAllDestinations();

  private playerPos = new THREE.Vector3(CAMPUS_META.spawn.x, 0, CAMPUS_META.spawn.z);
  private playerVelY = 0;
  private playerYaw = CAMPUS_META.spawn.facingRad;
  private isGrounded = true;
  private lastSpeed = 0;

  // Camera orbit state
  private camYaw = CAMPUS_META.spawn.facingRad;
  private camPitch = 0.34;
  private camDist = 15.5;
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
  private currentRoute: RouteResult = { points: [], nodeIds: [], distance: 0 };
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
  private routeDotPositions: Array<{ x: number; z: number }> = [];
  private routeDummy = new THREE.Object3D();
  private maxRouteDots = 160;
  private lastRouteSignature = '';
  private origConsoleError: typeof console.error;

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

    const dotGeo = new THREE.SphereGeometry(0.42, 10, 10);
    const dotMat = new THREE.MeshBasicMaterial({
      color: '#ffe066',
      transparent: true,
      opacity: 0.92,
    });
    this.routeMesh = new THREE.InstancedMesh(dotGeo, dotMat, this.maxRouteDots);
    this.routeMesh.count = 0;
    this.routeMesh.frustumCulled = false;
    this.routeGroup.add(this.routeMesh);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#d8eeff', 135, 420);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(54, w / h, 0.3, 700);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Sunlit Genshin-like lighting
    const hemi = new THREE.HemisphereLight('#c4e4ff', '#6a8f5e', 0.95);
    this.scene.add(hemi);

    if (this.spawnId) {
      this.visitedIds.add(this.spawnId);
      this.unlockedWaypointIds.add(this.spawnId);
      if (QUEST_ORDER.includes(this.spawnId)) {
        this.questCompletedIds.add(this.spawnId);
      }
    }

    const { minX, maxX, minZ, maxZ } = CAMPUS_META.bounds;
    const centerX = (minX + maxX) / 2;
    const centerZ = (minZ + maxZ) / 2;
    const halfSpan = Math.max(maxX - minX, maxZ - minZ) * 0.55;

    const sun = new THREE.DirectionalLight('#fff4dc', 1.65);
    sun.position.set(centerX + halfSpan * 0.65, Math.max(120, halfSpan * 0.9), centerZ + halfSpan * 0.55);
    sun.target.position.set(centerX, 0, centerZ);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = halfSpan * 3.2;
    sun.shadow.camera.left = -halfSpan;
    sun.shadow.camera.right = halfSpan;
    sun.shadow.camera.top = halfSpan;
    sun.shadow.camera.bottom = -halfSpan;
    sun.shadow.bias = -0.00015;
    sun.shadow.normalBias = 0.18;
    sun.shadow.radius = 2.5;
    this.scene.add(sun);
    this.scene.add(sun.target);

    const campus = buildCampus(this.scene);
    this.colliders = campus.colliders;
    this.waypoints = campus.waypoints;
    this.updateWaypoints = campus.updateWaypoints;

    this.playerRig.root.position.copy(this.playerPos);
    this.scene.add(this.playerRig.root);

    this.scene.add(this.routeGroup);
    this.initBeacon();

    // Snap camera immediately to starting view (avoid initial lerp flash)
    this.camera.position.copy(this.computeSafeCameraPos());
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 2.2, this.playerPos.z);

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
      new THREE.CylinderGeometry(1.1, 1.9, 68, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ffd95e',
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.beaconBeam.position.y = 34;
    this.beaconGroup.add(this.beaconBeam);

    this.beaconRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.6, 0.22, 10, 32),
      new THREE.MeshBasicMaterial({ color: '#ffdf6b', transparent: true, opacity: 0.9 }),
    );
    this.beaconRing.rotation.x = Math.PI / 2;
    this.beaconRing.position.y = 0.25;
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
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004, 0.14, 1.05);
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
        this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.015, 7, 46);
      },
      { passive: true },
    );
  }

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === ' ' && this.isGrounded) {
      this.playerVelY = 8.4;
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
    this.hintsEnabled = enabled;
    this.syncGuidanceVisibility();
    this.emitSnapshot();
  }

  public isHintsEnabled(): boolean {
    return this.hintsEnabled;
  }

  private syncGuidanceVisibility() {
    const show = this.hintsEnabled && Boolean(this.activeTarget);
    this.routeGroup.visible = show;
    this.beaconGroup.visible = show;
  }

  public setTarget(destId: string | null): boolean {
    if (!destId) {
      this.activeTarget = null;
      this.currentRoute = { points: [], nodeIds: [], distance: 0 };
      this.lastArrivedTargetId = null;
      this.syncGuidanceVisibility();
      this.rebuildRouteVisual();
      this.emitSnapshot();
      return true;
    }
    const found = this.destinations.find((d) => d.id === destId);
    if (!found) return false;

    this.activeTarget = found;
    this.lastArrivedTargetId = null;
    const node = getNavNode(found.targetNodeId);
    if (node) {
      this.beaconGroup.position.set(node.x, 0, node.z);
    }
    this.syncGuidanceVisibility();
    this.recomputeRoute();
    this.emitSnapshot();
    return true;
  }

  public teleportTo(destId: string): boolean {
    const found = this.destinations.find((d) => d.id === destId);
    if (!found) return false;
    const node = getNavNode(found.targetNodeId);
    if (!node) return false;

    this.playerPos.set(node.x, 0, node.z);
    this.playerVelY = 0;
    this.isGrounded = true;
    // Orient player & camera toward campus bounds center so the arrival view never faces a wall
    const centerX = (CAMPUS_META.bounds.minX + CAMPUS_META.bounds.maxX) / 2;
    const centerZ = (CAMPUS_META.bounds.minZ + CAMPUS_META.bounds.maxZ) / 2;
    const toCenterX = centerX - node.x;
    const toCenterZ = centerZ - node.z;
    if (Math.hypot(toCenterX, toCenterZ) > 2) {
      const lookYaw = Math.atan2(-toCenterX, -toCenterZ);
      this.playerYaw = lookYaw;
      this.camYaw = lookYaw;
    } else {
      this.playerYaw = CAMPUS_META.spawn.facingRad;
      this.camYaw = CAMPUS_META.spawn.facingRad;
    }
    this.camera.position.copy(this.computeSafeCameraPos());
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 2.2, this.playerPos.z);
    this.playerRig.root.position.copy(this.playerPos);
    this.markVisited(found);
    this.recomputeRoute();
    this.emitSnapshot();
    return true;
  }

  public getSnapshotPublic(): EngineSnapshot {
    return this.getSnapshot();
  }

  public getDestinations(): DestinationItem[] {
    return this.destinations;
  }

  private computeSafeCameraPos(): THREE.Vector3 {
    const headX = this.playerPos.x;
    const headY = this.playerPos.y + 2.4;
    const headZ = this.playerPos.z;
    const dirX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const dirY = Math.sin(this.camPitch);
    const dirZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);

    let safeDist = this.camDist;
    let blocked = false;
    const steps = 16;
    for (let i = 1; i <= steps; i++) {
      const dist = (this.camDist * i) / steps;
      const px = headX + dirX * dist;
      const pz = headZ + dirZ * dist;
      for (const c of this.colliders) {
        if (px >= c.minX - 0.8 && px <= c.maxX + 0.8 && pz >= c.minZ - 0.8 && pz <= c.maxZ + 0.8) {
          safeDist = Math.max(4.5, dist - 1.2);
          blocked = true;
          break;
        }
      }
      if (blocked) break;
    }
    this.cameraBlocked = blocked;
    return new THREE.Vector3(headX + dirX * safeDist, headY + dirY * safeDist, headZ + dirZ * safeDist);
  }

  private recomputeRoute() {
    if (!this.activeTarget) {
      this.currentRoute = { points: [], nodeIds: [], distance: 0 };
      this.lastRouteSignature = '';
      this.rebuildRouteVisual();
      return;
    }
    this.currentRoute = findRoute(
      this.playerPos.x,
      this.playerPos.z,
      this.activeTarget.targetNodeId,
      this.colliders,
    );
    const sig = `${this.currentRoute.nodeIds.join('|')}:${Math.round(this.playerPos.x / 2)}:${Math.round(this.playerPos.z / 2)}`;
    if (sig !== this.lastRouteSignature) {
      this.lastRouteSignature = sig;
      this.rebuildRouteVisual();
    }
  }

  private rebuildRouteVisual() {
    this.routeDotPositions = [];
    if (this.currentRoute.points.length < 2) {
      this.routeMesh.count = 0;
      return;
    }

    for (let i = 1; i < this.currentRoute.points.length; i++) {
      const a = this.currentRoute.points[i - 1];
      const b = this.currentRoute.points[i];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const count = Math.max(1, Math.floor(segLen / 4.2));
      for (let s = 0; s < count; s++) {
        if (this.routeDotPositions.length >= this.maxRouteDots) break;
        const t = s / count;
        this.routeDotPositions.push({
          x: THREE.MathUtils.lerp(a.x, b.x, t),
          z: THREE.MathUtils.lerp(a.z, b.z, t),
        });
      }
    }
    this.routeMesh.count = this.routeDotPositions.length;
    for (let i = 0; i < this.routeDotPositions.length; i++) {
      this.routeDummy.position.set(this.routeDotPositions[i].x, 0.38, this.routeDotPositions[i].z);
      this.routeDummy.updateMatrix();
      this.routeMesh.setMatrixAt(i, this.routeDummy.matrix);
    }
    this.routeMesh.instanceMatrix.needsUpdate = true;
  }

  private markVisited(dest: DestinationItem) {
    this.visitedIds.add(dest.id);
    if (QUEST_ORDER.includes(dest.id)) {
      this.questCompletedIds.add(dest.id);
    }
    if (this.waypoints.some((w) => w.id === dest.id) && !this.unlockedWaypointIds.has(dest.id)) {
      this.unlockedWaypointIds.add(dest.id);
      this.callbacks.onUnlockWaypoint(dest);
    }
  }

  private resolveCollisions(nx: number, nz: number): { x: number; z: number } {
    const r = 0.72;
    let x = THREE.MathUtils.clamp(nx, CAMPUS_META.bounds.minX + r, CAMPUS_META.bounds.maxX - r);
    let z = THREE.MathUtils.clamp(nz, CAMPUS_META.bounds.minZ + r, CAMPUS_META.bounds.maxZ - r);

    this.lastCollisionId = null;
    for (const c of this.colliders) {
      const closestX = THREE.MathUtils.clamp(x, c.minX, c.maxX);
      const closestZ = THREE.MathUtils.clamp(z, c.minZ, c.maxZ);
      const dx = x - closestX;
      const dz = z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < r * r) {
        this.lastCollisionId = c.id ?? 'obstacle';
        if (distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          x = closestX + (dx / dist) * r;
          z = closestZ + (dz / dist) * r;
        } else {
          // Push out along shallowest axis
          const dl = Math.abs(x - c.minX);
          const dr = Math.abs(c.maxX - x);
          const dt = Math.abs(z - c.minZ);
          const db = Math.abs(c.maxZ - z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) x = c.minX - r;
          else if (m === dr) x = c.maxX + r;
          else if (m === dt) z = c.minZ - r;
          else z = c.maxZ + r;
        }
      }
    }
    return { x, z };
  }

  private animate = () => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    // Q / E keyboard camera rotation
    if (this.keys.has('q')) this.camYaw += dt * 1.9;
    if (this.keys.has('e')) this.camYaw -= dt * 1.9;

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
    const sprint = this.keys.has('shift');
    const moveSpeed = sprint ? 16.5 : 10.2;

    if (inputLen > 0.05) {
      const nf = inputForward / Math.max(1, inputLen);
      const nr = inputRight / Math.max(1, inputLen);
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
      const next = this.resolveCollisions(
        this.playerPos.x + moveX * moveSpeed * dt,
        this.playerPos.z + moveZ * moveSpeed * dt,
      );
      this.playerPos.x = next.x;
      this.playerPos.z = next.z;
      const actualDist = Math.hypot(next.x - prevX, next.z - prevZ);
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
    } else {
      this.lastSpeed = 0;
      this.stuckTimer = 0;
      this.isStuck = false;
    }

    // Simple gravity / jump
    if (!this.isGrounded || this.playerVelY > 0) {
      this.playerPos.y += this.playerVelY * dt;
      this.playerVelY -= 24 * dt;
      if (this.playerPos.y <= 0) {
        this.playerPos.y = 0;
        this.playerVelY = 0;
        this.isGrounded = true;
      }
    }

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.updateAnimation(dt, this.lastSpeed, this.isGrounded);

    // Smooth orbit camera behind player with obstacle pull-in
    const safeCam = this.computeSafeCameraPos();
    this.camera.position.lerp(safeCam, Math.min(1, dt * 8.5));
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 2.2, this.playerPos.z);

    // Animate waypoints & beacon
    this.updateWaypoints(elapsed, this.unlockedWaypointIds);
    if (this.beaconGroup.visible) {
      const pulse = 1 + Math.sin(elapsed * 3.5) * 0.14;
      this.beaconRing.scale.set(pulse, pulse, 1);
      (this.beaconBeam.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(elapsed * 2.4) * 0.08;
    }
    if (this.routeDotPositions.length > 0) {
      for (let i = 0; i < this.routeDotPositions.length; i++) {
        this.routeDummy.position.set(
          this.routeDotPositions[i].x,
          0.38 + Math.sin(elapsed * 4.5 - i * 0.45) * 0.16,
          this.routeDotPositions[i].z,
        );
        this.routeDummy.updateMatrix();
        this.routeMesh.setMatrixAt(i, this.routeDummy.matrix);
      }
      this.routeMesh.instanceMatrix.needsUpdate = true;
    }

    // Check waypoint unlocks & arrival
    let closest: DestinationItem | null = null;
    let closestDist = 11;
    for (const dest of this.destinations) {
      const node = getNavNode(dest.targetNodeId);
      if (!node) continue;
      const d = Math.hypot(this.playerPos.x - node.x, this.playerPos.z - node.z);
      if (d < 7.5) {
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

    if (this.activeTarget) {
      const node = getNavNode(this.activeTarget.targetNodeId);
      if (node) {
        const dist = Math.hypot(this.playerPos.x - node.x, this.playerPos.z - node.z);
        if (dist < 6.8 && this.lastArrivedTargetId !== this.activeTarget.id) {
          this.lastArrivedTargetId = this.activeTarget.id;
          this.markVisited(this.activeTarget);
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
      this.emitSnapshot();
    }

    this.renderer.render(this.scene, this.camera);
  };

  private getSnapshot(): EngineSnapshot {
    let targetInfo: EngineSnapshot['target'] = null;
    if (this.activeTarget) {
      const node = getNavNode(this.activeTarget.targetNodeId);
      const dist = node
        ? Math.hypot(this.playerPos.x - node.x, this.playerPos.z - node.z)
        : 0;
      targetInfo = {
        id: this.activeTarget.id,
        name: this.activeTarget.name,
        distance: Math.round(dist * 10) / 10,
        routeDistance: Math.round(this.currentRoute.distance * 10) / 10,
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
        teleportTo: (id) => this.teleportTo(id),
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
    this.renderer.dispose();
  }
}
