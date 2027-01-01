import * as THREE from 'three';
import layout from '../data/mingdao-campus.json';
import { createPlayerRig, type PlayerRig } from './character';

/** 背景學生：純裝飾，不擋路、不參與導航，也不對應任何真人 */
interface Student {
  rig: PlayerRig;
  /** 沿著封閉路線移動；沒有路線就站著 */
  path?: { points: number[][]; cum: number[]; length: number };
  s: number;
  speed: number;
}

/** 站著聊天的位置：[中心 x, z, 人數]，都在一樓開放空間 */
const GROUPS: Array<[number, number, number]> = [
  [-20, 40, 2], // 前庭草地
  [44, 98, 3], // 校歌牆前廣場東側
  [-71, 137, 2], // 弘道大樓前草地旁
];
const SHOW_WITHIN = 110;

const LOOKS = [
  { hair: '#231f24' },
  { hair: '#2e2320', longHair: true },
  { hair: '#1c1b20', skin: '#e2b08a' },
  { hair: '#33251f', longHair: true, skin: '#f4cdb0' },
];

export function buildStudents(scene: THREE.Scene) {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const students: Student[] = [];
  const spawn = (k: number, backpack: boolean) => {
    const rig = createPlayerRig({ ...LOOKS[k % (touch ? 2 : LOOKS.length)], backpack, detail: false });
    rig.root.scale.setScalar(0.94 + ((k * 37) % 10) * 0.009);
    scene.add(rig.root);
    return rig;
  };

  // 操場慢跑：沿第三到第五道繞圈
  const lines = layout.ground.trackLines as number[][][];
  const runners = touch ? 2 : 4;
  for (let k = 0; k < runners; k++) {
    const a = lines[2 + (k % 3)];
    // 往外推約半條跑道寬，跑在兩條白線中間
    const c = a.reduce((p, q) => [p[0] + q[0] / a.length, p[1] + q[1] / a.length], [0, 0]);
    const mid = a.map(([x, z]) => [c[0] + (x - c[0]) * 1.009, c[1] + (z - c[1]) * 1.012]);
    const points = [...mid, mid[0]];
    const cum = [0];
    for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const length = cum[cum.length - 1];
    students.push({ rig: spawn(k, false), path: { points, cum, length }, s: (length * k) / runners + k * 7, speed: 2.7 + k * 0.22 });
  }

  let id = runners;
  for (const [cx, cz, n] of GROUPS.slice(0, touch ? 1 : GROUPS.length)) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + cx;
      const rig = spawn(id++, k % 2 === 0);
      rig.root.position.set(cx + Math.cos(a) * 0.62, 0, cz + Math.sin(a) * 0.62);
      rig.root.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)); // 面向中心（人物正面是 −z）
      students.push({ rig, s: k, speed: 0 });
    }
  }

  return (dt: number, camera: THREE.Camera, raining: boolean) => {
    for (const st of students) {
      const root = st.rig.root;
      if (st.path) {
        const { points, cum, length } = st.path;
        st.s = (st.s + st.speed * dt) % length;
        let i = 1;
        while (cum[i] < st.s) i++;
        const t = (st.s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
        const [a, b] = [points[i - 1], points[i]];
        root.position.set(a[0] + (b[0] - a[0]) * t, 0, a[1] + (b[1] - a[1]) * t);
        const yaw = Math.atan2(a[0] - b[0], a[1] - b[1]);
        let d = yaw - root.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        root.rotation.y += d * Math.min(1, dt * 6);
      }
      root.visible = !raining && Math.hypot(root.position.x - camera.position.x, root.position.z - camera.position.z) < SHOW_WITHIN;
      // 慢跑速度比遊戲角色低，動作用跑步姿勢
      if (root.visible) st.rig.updateAnimation(st.path ? dt * 0.8 : dt, st.path ? 8 : 0, true);
      if (root.visible && !st.path) st.rig.head.rotation.y = Math.sin(performance.now() / 1700 + st.s * 2) * 0.28;
    }
  };
}
