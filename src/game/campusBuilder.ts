import * as THREE from 'three';
import { BUILDINGS, CAMPUS_META, type BuildingDef } from '../data/campus';
import {
  createBasketballCourtTexture,
  createBlueRunTexture,
  createFacadeTexture,
  createGrassTexture,
  createPlazaTexture,
  createSignTexture,
} from './textures';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  id?: string;
}

export interface WaypointVisual {
  id: string;
  x: number;
  z: number;
  ring: THREE.Mesh;
  crystal: THREE.Mesh;
  lightMat: THREE.MeshBasicMaterial;
}

export interface CampusBuildResult {
  colliders: ColliderBox[];
  waypoints: WaypointVisual[];
  updateWaypoints: (elapsed: number, unlockedIds: Set<string>) => void;
}

function addSignBoard(
  parent: THREE.Group,
  text: string,
  w: number,
  h: number,
  pos: THREE.Vector3,
  rotY: number,
  textColor: string,
) {
  const mat = new THREE.MeshStandardMaterial({
    map: createSignTexture(text, '#faf8f3', textColor, textColor),
    roughness: 0.45,
    metalness: 0.05,
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.25), mat);
  plate.position.copy(pos);
  plate.rotation.y = rotY;
  plate.castShadow = true;
  parent.add(plate);
}

function buildSkyDome(scene: THREE.Scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#4d92d9');
  grad.addColorStop(0.32, '#86bef2');
  grad.addColorStop(0.55, '#d5ecff');
  grad.addColorStop(0.66, '#f4f8fb');
  grad.addColorStop(1.0, '#cfe0c8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(520, 32, 24),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  scene.add(sky);

  // Soft stylized puffy clouds
  const cloudMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.78,
    fog: false,
  });
  const cloudCoords = [
    [-120, 125, -180, 1.4],
    [100, 140, -140, 1.7],
    [20, 118, -240, 2.0],
    [-190, 130, 40, 1.3],
    [180, 135, 90, 1.5],
    [-40, 148, 170, 1.6],
  ];
  for (const [cx, cy, cz, scale] of cloudCoords) {
    const cluster = new THREE.Group();
    const offsets = [
      [0, 0, 0, 16],
      [-14, -2, 3, 12],
      [15, -3, -2, 13],
      [4, 6, 4, 11],
    ];
    for (const [ox, oy, oz, r] of offsets) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r * scale, 12, 10), cloudMat);
      puff.scale.set(1.3, 0.55, 0.9);
      puff.position.set(ox * scale, oy * scale, oz * scale);
      cluster.add(puff);
    }
    cluster.position.set(cx, cy, cz);
    scene.add(cluster);
  }
}

function buildMainGate(scene: THREE.Scene, colliders: ColliderBox[]) {
  const gate = new THREE.Group();
  const z = 104;

  const whiteMat = new THREE.MeshStandardMaterial({ color: '#ecebe6', roughness: 0.65 });
  const greyMat = new THREE.MeshStandardMaterial({ color: '#7d858d', roughness: 0.72 });
  const darkGlassMat = new THREE.MeshStandardMaterial({
    color: '#2d4b63',
    roughness: 0.2,
    metalness: 0.45,
  });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#e2dfd7', roughness: 0.75 });

  // Left & right monumental portal piers (wide 16m opening so player walks smoothly!)
  const pierGeo = new THREE.BoxGeometry(8, 9.5, 4.5);
  const leftPier = new THREE.Mesh(pierGeo, whiteMat);
  leftPier.position.set(-12, 4.75, z);
  leftPier.castShadow = true;
  leftPier.receiveShadow = true;
  gate.add(leftPier);

  const rightPier = new THREE.Mesh(pierGeo, whiteMat);
  rightPier.position.set(12, 4.75, z);
  rightPier.castShadow = true;
  rightPier.receiveShadow = true;
  gate.add(rightPier);

  // Guard booth inset on west pier
  const boothWindow = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 4.7), darkGlassMat);
  boothWindow.position.set(-12, 2.5, z);
  gate.add(boothWindow);

  // Horizontal lintel spanning across the gate
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(34, 3.6, 5.2), whiteMat);
  lintel.position.set(0, 10.6, z);
  lintel.castShadow = true;
  lintel.receiveShadow = true;
  gate.add(lintel);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(34.6, 0.7, 5.6), greyMat);
  trim.position.set(0, 12.6, z);
  gate.add(trim);

  // Horizontal upper window strip
  const upperBand = new THREE.Mesh(new THREE.BoxGeometry(22, 1.0, 5.35), darkGlassMat);
  upperBand.position.set(0, 9.9, z);
  gate.add(upperBand);

  // Iconic red school name sign (both outside and inside!)
  addSignBoard(gate, '臺中市私立明道高級中學', 18, 2.2, new THREE.Vector3(0, 11.4, z + 2.7), 0, '#b9342c');
  addSignBoard(gate, '明道中學 正門', 11, 1.8, new THREE.Vector3(0, 11.2, z - 2.7), Math.PI, '#b9342c');

  // Campus perimeter fence walls
  const addFence = (x: number, fz: number, w: number, d: number) => {
    const f = new THREE.Mesh(new THREE.BoxGeometry(w, 2.8, d), wallMat);
    f.position.set(x, 1.4, fz);
    f.castShadow = true;
    f.receiveShadow = true;
    gate.add(f);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.35, d + 0.2), greyMat);
    cap.position.set(x, 2.95, fz);
    gate.add(cap);
  };
  addFence(-76, z, 120, 1.2);
  addFence(76, z, 120, 1.2);
  addFence(-136, -6, 1.2, 222);
  addFence(136, -6, 1.2, 222);
  addFence(0, -116, 274, 1.2);

  // Zhongshan Road strip outside the gate
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 18),
    new THREE.MeshStandardMaterial({ color: '#474c54', roughness: 0.92 }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, z + 13);
  road.receiveShadow = true;
  gate.add(road);

  // Dashed road centerline
  const dashMat = new THREE.MeshBasicMaterial({ color: '#f3d366' });
  for (let x = -150; x <= 150; x += 14) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.45), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.05, z + 13);
    gate.add(dash);
  }

  scene.add(gate);

  // Colliders for gate piers + south fence walls (center arch stays completely open!)
  colliders.push({ minX: -16, maxX: -8, minZ: z - 2.4, maxZ: z + 2.4, id: 'gate-left' });
  colliders.push({ minX: 8, maxX: 16, minZ: z - 2.4, maxZ: z + 2.4, id: 'gate-right' });
  colliders.push({ minX: -136, maxX: -16, minZ: z - 0.8, maxZ: z + 0.8, id: 'fence-south-west' });
  colliders.push({ minX: 16, maxX: 136, minZ: z - 0.8, maxZ: z + 0.8, id: 'fence-south-east' });
}

function buildDetailedBuilding(b: BuildingDef, scene: THREE.Scene) {
  const group = new THREE.Group();
  group.position.set(b.x, 0, b.z);

  const roofMat = new THREE.MeshStandardMaterial({ color: '#cfd3d6', roughness: 0.8 });
  const parapetMat = new THREE.MeshStandardMaterial({ color: b.primaryColor, roughness: 0.65 });
  const accentMat = new THREE.MeshStandardMaterial({ color: b.accentColor, roughness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: b.style === 'mingyuan' ? '#2c76b0' : '#3a5972',
    roughness: 0.18,
    metalness: 0.5,
  });

  if (b.style === 'mingdao') {
    // Ground floor open pilotis with dark recessed lobby & white round columns!
    const groundH = 4.2;
    const upperH = b.height - groundH;
    const coreLobby = new THREE.Mesh(new THREE.BoxGeometry(b.width - 5, groundH, b.depth - 5), glassMat);
    coreLobby.position.y = groundH / 2;
    group.add(coreLobby);

    const colGeo = new THREE.CylinderGeometry(0.55, 0.55, groundH, 16);
    for (let x = -b.width / 2 + 1.8; x <= b.width / 2 - 1.8; x += 6.8) {
      for (const zSign of [-1, 1]) {
        const col = new THREE.Mesh(colGeo, parapetMat);
        col.position.set(x, groundH / 2, zSign * (b.depth / 2 - 1.2));
        col.castShadow = true;
        group.add(col);
      }
    }

    // Upper curved-style massing
    const facadeTex = createFacadeTexture(b.primaryColor, b.accentColor, b.floorsAbove - 1, {
      curvedLight: true,
    });
    const upperBody = new THREE.Mesh(
      new THREE.BoxGeometry(b.width, upperH, b.depth),
      new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.5 }),
    );
    upperBody.position.y = groundH + upperH / 2;
    upperBody.castShadow = true;
    upperBody.receiveShadow = true;
    group.add(upperBody);

    // Signature curved white balcony ribbons wrapping each floor!
    const balconyMat = new THREE.MeshStandardMaterial({ color: '#fafaf7', roughness: 0.48 });
    const floorStep = upperH / (b.floorsAbove - 1);
    for (let i = 0; i < b.floorsAbove - 1; i++) {
      const y = groundH + i * floorStep + 0.35;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(b.width + 1.8, 0.75, b.depth + 1.8), balconyMat);
      slab.position.y = y;
      slab.castShadow = true;
      group.add(slab);

      // Curved rounded prow bulge facing the main plaza (+X east)
      const curve = new THREE.Mesh(
        new THREE.CylinderGeometry(b.depth * 0.42, b.depth * 0.42, 0.78, 24, 1, false, 0, Math.PI),
        balconyMat,
      );
      curve.position.set(b.width / 2 - 0.6, y, 0);
      curve.castShadow = true;
      group.add(curve);
    }

    // Sleek overhanging roof canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(b.width + 2.8, 0.9, b.depth + 2.8), parapetMat);
    canopy.position.y = b.height + 0.45;
    canopy.castShadow = true;
    group.add(canopy);

    // Iconic rooftop planetarium dome (星象館)!
    const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.0, 2.0, 24), parapetMat);
    domeBase.position.set(-6, b.height + 1.8, 0);
    domeBase.castShadow = true;
    group.add(domeBase);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.3, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: '#e6edf5', roughness: 0.25, metalness: 0.35 }),
    );
    dome.position.set(-6, b.height + 2.7, 0);
    dome.castShadow = true;
    group.add(dome);
  } else if (b.style === 'mingyuan') {
    // 11-floor landmark blue-glass international tower!
    const podiumH = 5.0;
    const podium = new THREE.Mesh(new THREE.BoxGeometry(b.width + 2.2, podiumH, b.depth + 2.2), glassMat);
    podium.position.y = podiumH / 2;
    podium.castShadow = true;
    group.add(podium);

    const facadeTex = createFacadeTexture(b.primaryColor, b.accentColor, b.floorsAbove, {
      blueGlass: true,
    });
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(b.width, b.height - podiumH, b.depth),
      new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.35, metalness: 0.22 }),
    );
    tower.position.y = podiumH + (b.height - podiumH) / 2;
    tower.castShadow = true;
    tower.receiveShadow = true;
    group.add(tower);

    // Vertical white grid fins for high-rise crispness
    for (let z = -b.depth / 2 + 2; z <= b.depth / 2 - 2; z += 7) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(b.width + 0.9, b.height - 1, 0.7), parapetMat);
      fin.position.set(0, b.height / 2, z);
      group.add(fin);
    }

    // Flat crown + rooftop skylight & mech box
    const crown = new THREE.Mesh(new THREE.BoxGeometry(b.width + 1.4, 1.4, b.depth + 1.4), accentMat);
    crown.position.y = b.height + 0.6;
    group.add(crown);
    const mech = new THREE.Mesh(new THREE.BoxGeometry(10, 3.2, 12), parapetMat);
    mech.position.set(0, b.height + 2.4, -3);
    group.add(mech);
  } else if (b.style === 'minglun') {
    // Grand auditorium with vaulted crest roof!
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(b.width, b.height - 3.5, b.depth),
      new THREE.MeshStandardMaterial({
        map: createFacadeTexture(b.primaryColor, b.accentColor, 3, { tilePattern: true }),
        roughness: 0.6,
      }),
    );
    base.position.y = (b.height - 3.5) / 2;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const vault = new THREE.Mesh(
      new THREE.CylinderGeometry(b.width * 0.56, b.width * 0.56, b.depth + 1.4, 24, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#8f4c3f', roughness: 0.55 }),
    );
    vault.rotation.z = Math.PI / 2;
    vault.rotation.y = Math.PI / 2;
    vault.position.y = b.height - 3.8;
    vault.castShadow = true;
    group.add(vault);

    // Grand west portico canopy
    const portico = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.0, 14), parapetMat);
    portico.position.set(-b.width / 2 - 2.0, 5.2, 0);
    portico.castShadow = true;
    group.add(portico);
  } else {
    // Clean, recognizable multi-floor academic architecture (Hongdao, Mingjin, Lihai, etc.)
    const facadeTex = createFacadeTexture(b.primaryColor, b.accentColor, b.floorsAbove, {
      tilePattern: true,
    });
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(b.width, b.height, b.depth),
      new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.58 }),
    );
    body.position.y = b.height / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Hongdao classical vertical pilasters on all 4 facades (east/west + north/south)
    if (b.style === 'hongdao') {
      for (let z = -b.depth / 2 + 2; z <= b.depth / 2 - 2; z += 4.5) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(b.width + 0.8, b.height, 0.8), parapetMat);
        pil.position.set(0, b.height / 2, z);
        group.add(pil);
      }
      for (let x = -b.width / 2 + 3; x <= b.width / 2 - 3; x += 6) {
        const pilNS = new THREE.Mesh(new THREE.BoxGeometry(0.85, b.height, b.depth + 0.8), parapetMat);
        pilNS.position.set(x, b.height / 2, 0);
        group.add(pilNS);
      }
    }

    // Lihai warm storefront awning on south ground floor
    if (b.style === 'lihai') {
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(b.width - 2, 0.5, 3.2),
        new THREE.MeshStandardMaterial({ color: '#c46f3d', roughness: 0.6 }),
      );
      awning.position.set(0, 3.6, b.depth / 2 + 1.5);
      awning.rotation.x = 0.14;
      awning.castShadow = true;
      group.add(awning);
    }

    // Mingjin open corridor balcony ledges + colorful glass accent
    if (b.style === 'mingjin') {
      const accentGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, b.height * 0.72, 6),
        new THREE.MeshStandardMaterial({ color: '#39a399', roughness: 0.2, metalness: 0.35 }),
      );
      accentGlass.position.set(b.width / 2 + 0.25, b.height * 0.48, 0);
      group.add(accentGlass);
    }

    // Parapet & flat roof slab
    const roof = new THREE.Mesh(new THREE.BoxGeometry(b.width + 0.8, 0.9, b.depth + 0.8), roofMat);
    roof.position.y = b.height + 0.45;
    group.add(roof);

    // Rooftop stair bulkhead for realistic skyline silhouette
    const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.6, 5.5), parapetMat);
    bulkhead.position.set(b.width * 0.22, b.height + 2.0, 0);
    bulkhead.castShadow = true;
    group.add(bulkhead);
  }

  // Entrance canopy + readable Chinese signboard facing entrance side
  let signPos = new THREE.Vector3(
    0,
    b.style === 'mingyuan' ? 14 : b.style === 'minglun' ? 7.2 : b.height - 1.5,
    0,
  );
  let signRot = 0;
  let canopyPos = new THREE.Vector3();
  let canopySize: [number, number, number] = [8, 0.6, 3.2];

  if (b.entranceSide === 'east') {
    signPos.set(b.width / 2 + 0.65, signPos.y, 0);
    signRot = Math.PI / 2;
    canopyPos.set(b.width / 2 + 1.5, 4.2, 0);
    canopySize = [3.2, 0.6, 8];
  } else if (b.entranceSide === 'west') {
    signPos.set(b.style === 'minglun' ? -b.width / 2 - 4.25 : -b.width / 2 - 0.65, signPos.y, 0);
    signRot = -Math.PI / 2;
    canopyPos.set(-b.width / 2 - 1.5, 4.2, 0);
    canopySize = [3.2, 0.6, 8];
  } else if (b.entranceSide === 'south') {
    signPos.set(0, signPos.y, b.depth / 2 + 0.65);
    signRot = 0;
    canopyPos.set(0, 4.2, b.depth / 2 + 1.5);
  } else {
    signPos.set(0, signPos.y, -b.depth / 2 - 0.65);
    signRot = Math.PI;
    canopyPos.set(0, 4.2, -b.depth / 2 - 1.5);
  }

  addSignBoard(group, b.shortName, 9.5, 2.2, signPos, signRot, b.signColor);

  // Also add south-facing rooftop-edge label so player sees names straight from the main gate!
  if (b.entranceSide !== 'south') {
    addSignBoard(
      group,
      b.shortName,
      8.5,
      2.0,
      new THREE.Vector3(0, b.style === 'minglun' ? 7.2 : b.height + 2.2, b.style === 'minglun' ? b.depth / 2 + 0.65 : b.depth / 2 - 0.4),
      0,
      b.signColor,
    );
  }

  if (b.style !== 'mingdao' && b.style !== 'minglun') {
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(...canopySize), accentMat);
    canopy.position.copy(canopyPos);
    canopy.castShadow = true;
    group.add(canopy);
  }

  scene.add(group);
}

function buildTree(x: number, z: number, scale = 1): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28 * scale, 0.4 * scale, 3.0 * scale, 8),
    new THREE.MeshStandardMaterial({ color: '#7a583f', roughness: 0.92 }),
  );
  trunk.position.y = 1.5 * scale;
  trunk.castShadow = true;
  tree.add(trunk);

  const leafColors = ['#4d9c4b', '#5fb055', '#428a45'];
  const mat = new THREE.MeshStandardMaterial({
    color: leafColors[Math.abs(Math.round(x + z)) % leafColors.length],
    roughness: 0.85,
  });
  const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3 * scale, 1), mat);
  crown.position.y = 4.2 * scale;
  crown.scale.set(1.05, 0.9, 1.05);
  crown.castShadow = true;
  tree.add(crown);

  tree.position.set(x, 0, z);
  return tree;
}

function buildSculpture(x: number, z: number): THREE.Group {
  // Colorful contemporary sculpture inspired by Hung Yi's "馬上封侯"
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.3, 0.8, 24),
    new THREE.MeshStandardMaterial({ color: '#dcd8cf', roughness: 0.7 }),
  );
  plinth.position.y = 0.4;
  plinth.receiveShadow = true;
  g.add(plinth);

  const colors = ['#e5484d', '#f5a623', '#2d9cdb', '#7bc950', '#f26d9b'];
  const body = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.95, 0.34, 48, 8, 2, 3),
    new THREE.MeshStandardMaterial({ color: colors[0], roughness: 0.28, metalness: 0.2 }),
  );
  body.position.y = 2.1;
  body.castShadow = true;
  g.add(body);

  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 16, 16),
    new THREE.MeshStandardMaterial({ color: colors[1], roughness: 0.3 }),
  );
  orb.position.set(0.65, 3.1, 0.3);
  g.add(orb);

  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.7, 12),
    new THREE.MeshStandardMaterial({ color: colors[2], roughness: 0.3 }),
  );
  cap.position.set(-0.55, 3.25, -0.2);
  g.add(cap);

  return g;
}

function buildWaypoint(id: string, x: number, z: number, scene: THREE.Scene): WaypointVisual {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.45, 0.28, 6),
    new THREE.MeshStandardMaterial({ color: '#cfd9e3', roughness: 0.45, metalness: 0.35 }),
  );
  base.position.y = 0.14;
  base.receiveShadow = true;
  group.add(base);

  const lightMat = new THREE.MeshBasicMaterial({
    color: '#ff6b6b',
    transparent: true,
    opacity: 0.85,
  });

  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), lightMat);
  crystal.scale.set(0.75, 1.65, 0.75);
  crystal.position.y = 2.1;
  group.add(crystal);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.25, 0.08, 8, 28),
    lightMat,
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.32;
  group.add(ring);

  scene.add(group);
  return { id, x, z, ring, crystal, lightMat };
}

export function buildCampus(scene: THREE.Scene): CampusBuildResult {
  const colliders: ColliderBox[] = [];
  const waypoints: WaypointVisual[] = [];

  buildSkyDome(scene);

  // Soft grass campus ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(540, 480),
    new THREE.MeshStandardMaterial({ map: createGrassTexture(), roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Main campus paved walkways (exact match to NAV_NODES grid!)
  const plazaMat = new THREE.MeshStandardMaterial({ map: createPlazaTexture(), roughness: 0.85 });
  const addWalk = (x: number, z: number, w: number, d: number, y = 0.04) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), plazaMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
  };

  // Central spine 青雲路 (extra grand!)
  addWalk(0, 40, 14, 128, 0.05);
  // Gate plaza
  addWalk(0, 92, 134, 12, 0.045);
  // South cross avenue (z = 42)
  addWalk(0, 42, 140, 10, 0.045);
  // Central track south avenue (z = -18)
  addWalk(0, -18, 140, 9, 0.045);
  // North perimeter path (z = -84)
  addWalk(0, -84, 140, 8, 0.045);
  // West & East spines (x = -62, +62)
  addWalk(-62, 4, 10, 186, 0.042);
  addWalk(62, 4, 10, 186, 0.042);

  // Iconic Blue Run 400m running track & central pitch (NO wall collision — run right on it!)
  const track = new THREE.Mesh(
    new THREE.PlaneGeometry(106, 52),
    new THREE.MeshStandardMaterial({ map: createBlueRunTexture(), roughness: 0.88 }),
  );
  track.rotation.x = -Math.PI / 2;
  track.position.set(0, 0.06, -52);
  track.receiveShadow = true;
  scene.add(track);

  // 中正台 viewing stand edge (south side of Blue Run, small decorative platform) + collider
  const stand = new THREE.Mesh(
    new THREE.BoxGeometry(20, 1.5, 4.2),
    new THREE.MeshStandardMaterial({ color: '#e6e1d6', roughness: 0.7 }),
  );
  stand.position.set(0, 0.75, -81);
  stand.castShadow = true;
  scene.add(stand);
  colliders.push({ minX: -10, maxX: 10, minZ: -83.1, maxZ: -78.9, id: 'zhongzheng-stand' });

  // Outdoor basketball courts (north-east courtyard)
  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 19),
    new THREE.MeshStandardMaterial({ map: createBasketballCourtTexture(), roughness: 0.85 }),
  );
  court.rotation.x = -Math.PI / 2;
  court.position.set(84, 0.06, -100);
  court.receiveShadow = true;
  scene.add(court);

  // Eco pond / Blue Habitat (藍星棲地) north-west garden
  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(10.5, 28),
    new THREE.MeshStandardMaterial({
      color: '#4ea8d4',
      roughness: 0.16,
      metalness: 0.25,
    }),
  );
  pond.rotation.x = -Math.PI / 2;
  pond.scale.set(1.5, 0.85, 1);
  pond.position.set(-34, 0.07, -100);
  scene.add(pond);

  // Colorful sculpture near 明道樓 plaza corner + small plinth collider
  scene.add(buildSculpture(-9, 80));
  colliders.push({ minX: -11.3, maxX: -6.7, minZ: 77.7, maxZ: 82.3, id: 'sculpture-plinth' });

  // Main gate + perimeter fences
  buildMainGate(scene, colliders);

  // Build all 12 official buildings + register collision boxes
  for (const b of BUILDINGS) {
    buildDetailedBuilding(b, scene);
    colliders.push({
      minX: b.x - b.width / 2,
      maxX: b.x + b.width / 2,
      minZ: b.z - b.depth / 2,
      maxZ: b.z + b.depth / 2,
      id: b.id,
    });
  }

  // Stylized campus trees framing 青雲路 & perimeter (kept clear of paths!)
  const treeSpots: Array<[number, number, number]> = [
    [-9, 88, 1.05], [9, 88, 1.0],
    [-9, 53, 1.0], [9, 53, 1.1],
    [-9, 30, 0.95], [9, 30, 1.05],
    [-9, -6, 1.0], [9, -6, 0.95],
    [-55, 86, 1.15], [55, 86, 1.1],
    [-55, 51, 1.0], [55, 51, 1.0],
    [-55, -24, 1.05], [55, -24, 1.0],
    [-112, 72, 1.2], [-112, 20, 1.25], [-112, -36, 1.3], [-112, -88, 1.2],
    [112, 72, 1.2], [112, 20, 1.25], [112, -36, 1.3], [112, -88, 1.2],
    [-58, -100, 1.1], [-12, -100, 1.15], [26, -100, 1.2], [52, -100, 1.15],
  ];
  for (const [tx, tz, s] of treeSpots) {
    scene.add(buildTree(tx, tz, s));
  }

  // Subtle street lamps along 青雲路
  const poleMat = new THREE.MeshStandardMaterial({ color: '#39434d', metalness: 0.5, roughness: 0.4 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#fff7d6' });
  for (const lz of [80, 56, 26, 4]) {
    for (const lx of [-7.8, 7.8]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 4.4, 8), poleMat);
      pole.position.set(lx, 2.2, lz);
      scene.add(pole);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), bulbMat);
      bulb.position.set(lx, 4.5, lz);
      scene.add(bulb);
    }
  }

  // Genshin-style Teleport Waypoints at spawn & key landmarks
  waypoints.push(buildWaypoint('main-gate', CAMPUS_META.spawn.x + 4, 92, scene));
  waypoints.push(buildWaypoint('mingdao-building', -10, 67, scene));
  waypoints.push(buildWaypoint('hongdao-building', 11, 67, scene));
  waypoints.push(buildWaypoint('mingyuan-building', -70, -52, scene));
  waypoints.push(buildWaypoint('blue-run', 0, -18, scene));

  const updateWaypoints = (elapsed: number, unlockedIds: Set<string>) => {
    for (const wp of waypoints) {
      const unlocked = unlockedIds.has(wp.id);
      wp.crystal.position.y = 2.1 + Math.sin(elapsed * 2.5 + wp.x) * 0.22;
      wp.crystal.rotation.y = elapsed * (unlocked ? 1.5 : 0.7);
      wp.ring.rotation.z = elapsed * 0.8;
      wp.lightMat.color.set(unlocked ? '#42e8ff' : '#ff6b6b');
      wp.lightMat.opacity = unlocked ? 0.92 : 0.65;
    }
  };

  return { colliders, waypoints, updateWaypoints };
}
