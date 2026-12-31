import * as THREE from 'three';
import layout from '../data/mingdao-campus.json';
import { getAllDestinations } from '../data/campus';
import { CampusNav } from './pathfinding';
import { buildWorld, type CampusWorld } from './world/world.js';

export interface WaypointVisual {
  id: string;
  x: number;
  z: number;
  ring: THREE.Mesh;
  crystal: THREE.Mesh;
  lightMat: THREE.MeshBasicMaterial;
}

export interface CampusBuildResult {
  world: CampusWorld;
  nav: CampusNav;
  waypoints: WaypointVisual[];
  updateWaypoints: (elapsed: number, unlockedIds: Set<string>) => void;
}

const SUN_DIR = new THREE.Vector3(0.45, 0.8, 0.5).normalize();

function buildSky(scene: THREE.Scene): THREE.Mesh {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color('#2f7fd6') },
        hor: { value: new THREE.Color('#bcdcf2') },
        sun: { value: SUN_DIR },
      },
      vertexShader:
        'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 v; uniform vec3 top, hor, sun;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+1.), f.x), f.y); }
float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a*n(p); p = p*2.1 + 3.; a *= .5; } return s; }
void main(){
  vec3 d = normalize(v); float y = max(d.y, 0.); vec3 c = mix(hor, top, pow(y, .5));
  float s = max(dot(d, sun), 0.); c += vec3(1., .95, .85) * (pow(s, 900.) * 6. + pow(s, 12.) * .1);
  if (d.y > .02) { float k = smoothstep(.52, .8, fb(d.xz / (d.y + .12) * 1.6 + vec2(2., 7.))) * smoothstep(.06, .3, d.y); c = mix(c, vec3(1.8), k * .85); }
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  sky.renderOrder = -200;
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

/** 天空、日光與陰影。日光跟著玩家移動，讓近處陰影保持清楚。 */
export function buildEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.fog = new THREE.Fog('#bcdcf2', 260, 980);
  scene.add(new THREE.HemisphereLight('#f2f6ff', '#b0a898', 1.9));

  const reach = 85;
  const sun = new THREE.DirectionalLight('#fff4e0', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 20, far: 520 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);

  const sky = buildSky(scene);
  const skyScene = new THREE.Scene();
  skyScene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(skyScene, 0, 1, 3000).texture;
  scene.environmentIntensity = 0.3;
  pmrem.dispose();
  scene.add(sky);

  return (x: number, z: number, camera: THREE.Camera) => {
    sky.position.copy(camera.position);
    const grid = 4;
    sun.target.position.set(Math.round(x / grid) * grid, 0, Math.round(z / grid) * grid);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 260);
  };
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

const WAYPOINT_IDS = ['main-gate', 'mingdao-building', 'hongdao-building', 'mingyuan-building', 'blue-run'];

export function buildCampus(scene: THREE.Scene): CampusBuildResult {
  const world = buildWorld(layout, scene);
  const nav = new CampusNav(world.colliders);

  const waypoints: WaypointVisual[] = [];
  for (const dest of getAllDestinations()) {
    if (!WAYPOINT_IDS.includes(dest.id)) continue;
    const p = nav.goalPoint(dest.targetNodeId);
    if (p) waypoints.push(buildWaypoint(dest.id, p.x, p.z, scene));
  }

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

  return { world, nav, waypoints, updateWaypoints };
}
