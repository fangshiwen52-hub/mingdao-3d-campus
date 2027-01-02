import type * as THREE from 'three';

export interface WorldCollider {
  poly: number[][];
  y0: number;
  y1: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface CampusWorld {
  colliders: WorldCollider[];
  /** 之後才加的障礙物；要在建立導航網格之前呼叫 */
  addCollider(c: WorldCollider): void;
  /** 可以站的面（地坪、樓板、樓梯踏面），y 可能隨位置變化 */
  walk: Array<{ poly: number[][]; y(x: number, z: number): number; x0: number; x1: number; z0: number; z1: number }>;
  /** 地下一樓：poly 是範圍，hole 是樓梯井（地面在這裡挖開），floor 是地板高度 */
  basements: Array<{ poly: number[][]; hole: number[][]; floor: number; x0: number; x1: number; z0: number; z1: number }>;
  /** 腳底高度為 feet 時，(x, z) 可站立的最高面 */
  ground(x: number, z: number, feet: number): number;
  /** 從高度 y0 移到 y1 途中有沒有穿過樓板（鏡頭用） */
  crossesFloor(x: number, z: number, y0: number, y1: number): boolean;
  tooLow(x: number, z: number, feet: number): boolean;
  /** 傍晚會亮的窗戶與路燈材質 */
  night: THREE.MeshStandardMaterial[];
  /** 路燈位置 [x, z] */
  lamps: number[][];
  /** 就地把 p 推出牆外，回傳是否碰到東西 */
  collide(p: { x: number; z: number }, feet: number): boolean;
  /** 分區載入室內空間（靠近 25 m 建立，離開 40 m 移除釋放） */
  updateInteriors?(pos: { x: number; z: number }): void;
  getInteriorStats?(): {
    loadedZones: string[];
    activeGeos: number;
    activeMats: number;
    activeTexs: number;
    createdGeos: number;
    createdMats: number;
    createdTexs: number;
  };
}

export function buildWorld(layout: unknown, scene: THREE.Scene, roomKind?: (x: number, z: number, y: number) => number): CampusWorld;
