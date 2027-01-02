export interface InteriorStats {
  loadedZones: string[];
  activeGeos: number;
  activeMats: number;
  activeTexs: number;
  createdGeos: number;
  createdMats: number;
  createdTexs: number;
}

export function initInteriors(ctx: Record<string, unknown>): {
  update: (cameraPos: { x: number; z: number }) => void;
  getStats: () => InteriorStats;
  zones: unknown[];
};

export function getInteriorRoomSpot(
  buildingId: string,
  floor: string,
  name: string,
): { x: number; y: number; z: number } | null;

export function getInteriorHoles(): number[][][];
export function isPointInInterior(x: number, pz: number): boolean;
