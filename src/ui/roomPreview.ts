// 各處室與教室的差異化室內示意瀏覽器（純 Canvas 2D 等角剖面，零額外 WebGL Context、零校園效能負擔）。
// 所有擺設與隔間皆標註「示意推估，非實景照片」，不含真實師生姓名、校徽或虛構公告。

export type RoomInteriorKind =
  | 'academic'
  | 'affairs'
  | 'counseling'
  | 'library'
  | 'health'
  | 'lab'
  | 'classroom';

export interface RoomInteriorMeta {
  kind: RoomInteriorKind;
  title: string;
  subtitle: string;
  tags: string[];
  minigame?: 'lab' | 'library';
  minigameLabel?: string;
}

/** 依地點名稱與樓層判斷要展示哪一種差異化室內空間 */
export function resolveRoomInterior(name: string, floorsLabel = ''): RoomInteriorMeta | null {
  if (/教務處/.test(name)) {
    return {
      kind: 'academic',
      title: name,
      subtitle: floorsLabel || '明道樓 1F',
      tags: ['服務櫃台', '雙螢幕電腦', '鐵捲檔案櫃', '等候椅', '公告欄'],
    };
  }
  if (/學務處/.test(name)) {
    return {
      kind: 'affairs',
      title: name,
      subtitle: floorsLabel || '明道樓 2F',
      tags: ['L 型執勤桌', '獎盃展示櫃', '失物招領架', '晤談圓桌'],
    };
  }
  if (/輔導處|諮商|晤談/.test(name)) {
    return {
      kind: 'counseling',
      title: name,
      subtitle: floorsLabel || '明仁樓 2F',
      tags: ['暖色沙發', '落地黃燈', '木茶几', '木格柵隔屏', '綠植盆栽'],
    };
  }
  if (/圖書館|閱覽室/.test(name)) {
    return {
      kind: 'library',
      title: name,
      subtitle: floorsLabel || '弘道大樓 2F',
      tags: ['木質書架', '閱覽長桌', '綠色護眼燈', '借還書櫃台'],
      minigame: 'library',
      minigameLabel: '玩索書分類挑戰',
    };
  }
  if (/健康中心|保健室/.test(name)) {
    return {
      kind: 'health',
      title: name,
      subtitle: floorsLabel || '明仁樓 1F',
      tags: ['護理櫃台', '醫護病床', '白色隔簾', '藥品櫃', '身高體重計'],
    };
  }
  if (/實驗室|BioLab|地科專業|創客|前瞻/.test(name)) {
    return {
      kind: 'lab',
      title: name,
      subtitle: floorsLabel,
      tags: ['耐酸鹼黑桌', '水槽龍頭', '燒杯試管架', '安全藥品櫃', '週期表'],
      minigame: 'lab',
      minigameLabel: '開始實驗小遊戲',
    };
  }
  if (/高[一二三]\d|國[一二三]\d|教室/.test(name)) {
    return {
      kind: 'classroom',
      title: name,
      subtitle: floorsLabel,
      tags: ['綠色黑板', '木講台', '整齊課桌椅', '窗邊書櫃'],
    };
  }
  return null;
}

interface IsoCtx {
  ctx: CanvasRenderingContext2D;
  ox: number;
  oy: number;
  s: number;
  box: (x: number, y: number, z: number, w: number, d: number, h: number, top: string, left: string, right: string) => void;
  iso: (x: number, y: number, z: number) => [number, number];
}

function makeIso(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): IsoCtx {
  const iso = (x: number, y: number, z: number): [number, number] => [
    ox + (x - y) * 0.866 * s,
    oy + (x + y) * 0.5 * s - z * s,
  ];
  const poly = (pts: [number, number][], fill: string, stroke?: string) => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  };
  const box = (x: number, y: number, z: number, w: number, d: number, h: number, top: string, left: string, right: string) => {
    const p000 = iso(x, y, z);
    const p100 = iso(x + w, y, z);
    const p110 = iso(x + w, y + d, z);
    const p010 = iso(x, y + d, z);
    const p001 = iso(x, y, z + h);
    const p101 = iso(x + w, y, z + h);
    const p111 = iso(x + w, y + d, z + h);
    const p011 = iso(x, y + d, z + h);
    // 左前（y=d 面）與右前（x=w 面）＋頂面
    poly([p010, p110, p111, p011], left, 'rgba(0,0,0,0.08)');
    poly([p100, p110, p111, p101], right, 'rgba(0,0,0,0.08)');
    poly([p001, p101, p111, p011], top, 'rgba(0,0,0,0.06)');
    void p000;
  };
  return { ctx, ox, oy, s, box, iso };
}

function drawShell(I: IsoCtx, floorTop: string, tileLine: string, wallL: string, wallR: string, wainscot?: string) {
  const { ctx, iso, box } = I;
  // 地板厚板
  box(0, 0, -0.35, 10, 8, 0.35, floorTop, '#b7b3a8', '#a39f95');
  // 地板地磚格線
  ctx.strokeStyle = tileLine;
  ctx.lineWidth = 1;
  for (let x = 1; x < 10; x++) {
    const a = iso(x, 0, 0.01);
    const b = iso(x, 8, 0.01);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  for (let y = 1; y < 8; y++) {
    const a = iso(0, y, 0.01);
    const b = iso(10, y, 0.01);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  // 左後牆（y=0）與右後牆（x=0）
  box(0, -0.25, 0, 10, 0.25, 4.4, '#ebe9e1', wallL, '#d8d4c9');
  box(-0.25, 0, 0, 0.25, 8, 4.4, '#ebe9e1', '#d8d4c9', wallR);
  if (wainscot) {
    box(0, 0.01, 0, 10, 0.06, 1.35, wainscot, wainscot, wainscot);
    box(0.01, 0, 0, 0.06, 8, 1.35, wainscot, wainscot, wainscot);
  }
}

function drawDesk(I: IsoCtx, x: number, y: number, w: number, d: number, top: string, leg: string) {
  I.box(x, y, 0.72, w, d, 0.08, top, leg, leg);
  I.box(x + 0.08, y + 0.08, 0, 0.1, 0.1, 0.72, leg, leg, leg);
  I.box(x + w - 0.18, y + 0.08, 0, 0.1, 0.1, 0.72, leg, leg, leg);
  I.box(x + 0.08, y + d - 0.18, 0, 0.1, 0.1, 0.72, leg, leg, leg);
  I.box(x + w - 0.18, y + d - 0.18, 0, 0.1, 0.1, 0.72, leg, leg, leg);
}

function drawPlant(I: IsoCtx, x: number, y: number) {
  I.box(x, y, 0, 0.6, 0.6, 0.65, '#c48358', '#b06d42', '#955832');
  I.box(x - 0.1, y - 0.1, 0.65, 0.8, 0.8, 0.65, '#59a653', '#3e843a', '#2e6b2b');
  I.box(x + 0.1, y + 0.05, 1.2, 0.5, 0.5, 0.45, '#6ec066', '#4a9845', '#3b7e36');
}

function drawMonitor(I: IsoCtx, x: number, y: number, z = 0.8) {
  I.box(x + 0.18, y + 0.15, z, 0.25, 0.2, 0.08, '#2d3748', '#1a202c', '#11161f');
  I.box(x, y + 0.18, z + 0.1, 0.6, 0.08, 0.48, '#2d3748', '#1e293b', '#38bdf8');
}

function renderRoomDiorama(canvas: HTMLCanvasElement, kind: RoomInteriorKind, tiltX: number, tiltY: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // 背景柔和色調（依不同處室有明確氣氛差異）
  const bgMap: Record<RoomInteriorKind, [string, string]> = {
    academic: ['#e7eef5', '#cbd8e6'],
    affairs: ['#e2e7ee', '#c3ccd8'],
    counseling: ['#f7efe3', '#e8d7c0'],
    library: ['#ebe3d5', '#d5c6ad'],
    health: ['#e3f4f1', '#c1e5df'],
    lab: ['#e4e9ee', '#cad3dc'],
    classroom: ['#eef2e9', '#d2ddc8'],
  };
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, bgMap[kind][0]);
  bg.addColorStop(1, bgMap[kind][1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const s = Math.min(W / 18.2, H / 12.6);
  const ox = W * 0.52 + tiltX * 14;
  const oy = H * 0.34 + tiltY * 8;
  const I = makeIso(ctx, ox, oy, s);

  if (kind === 'academic') {
    drawShell(I, '#e5e2d9', 'rgba(120,120,115,0.18)', '#f4f6f8', '#e6ebf0');
    // 公告欄
    I.box(1.8, 0.04, 1.8, 3.8, 0.08, 1.6, '#d9b584', '#c59d65', '#a6824d');
    I.box(2.1, 0.13, 2.2, 0.9, 0.03, 0.9, '#fff', '#f8fafc', '#e2e8f0');
    I.box(3.3, 0.13, 2.1, 1.1, 0.03, 1.0, '#fef3c7', '#fde68a', '#fcd34d');
    // 灰白檔案鐵櫃
    for (let i = 0; i < 3; i++) {
      I.box(6.6 + i * 1.05, 0.2, 0, 0.95, 0.75, 2.35, '#cbd5e1', '#94a3b8', '#7d8fa6');
    }
    // 服務櫃台＋雙螢幕電腦
    I.box(1.2, 3.2, 0, 6.2, 1.05, 1.05, '#dfb98a', '#c99c68', '#ae8150');
    I.box(1.2, 3.2, 1.05, 6.2, 0.45, 0.12, '#f8fafc', '#e2e8f0', '#cbd5e1');
    drawMonitor(I, 2.1, 3.4, 1.05);
    drawMonitor(I, 4.9, 3.4, 1.05);
    // 等候座椅
    I.box(1.8, 6.1, 0, 3.8, 0.75, 0.48, '#2b6cb0', '#21548a', '#1a426d');
    I.box(1.8, 6.65, 0.48, 3.8, 0.18, 0.52, '#3182ce', '#2563a6', '#1e4f85');
    drawPlant(I, 8.7, 6.2);
  } else if (kind === 'affairs') {
    drawShell(I, '#dcdad3', 'rgba(80,90,105,0.18)', '#edf0f5', '#dce2eb', '#3b4e68');
    // 獎盃／錦旗展示櫃
    I.box(1.0, 0.2, 0, 3.4, 0.7, 2.7, '#7c5132', '#5f3b21', '#4a2d18');
    I.box(1.2, 0.25, 1.3, 0.4, 0.35, 0.55, '#f5c542', '#d4a11e', '#b58412');
    I.box(2.1, 0.25, 1.3, 0.5, 0.35, 0.65, '#f8d262', '#d9ad2b', '#b88e16');
    I.box(3.1, 0.25, 1.3, 0.4, 0.35, 0.5, '#cbd5e1', '#94a3b8', '#7d8fa6');
    // 失物招領置物架
    I.box(6.4, 0.2, 0, 2.8, 0.75, 2.1, '#64748b', '#475569', '#334155');
    I.box(6.7, 0.3, 0.7, 0.7, 0.5, 0.45, '#e07a5f', '#c76247', '#a84d35');
    I.box(7.8, 0.3, 1.3, 0.8, 0.5, 0.4, '#3d85c6', '#2c6aa3', '#225380');
    // L 型執勤辦公桌
    drawDesk(I, 1.4, 2.8, 4.4, 1.3, '#cfa373', '#334155');
    drawDesk(I, 4.5, 4.1, 1.3, 2.4, '#cfa373', '#334155');
    drawMonitor(I, 2.6, 3.1, 0.8);
    // 訓育晤談圓桌（方塊示意）
    I.box(7.0, 4.6, 0, 1.6, 1.6, 0.72, '#ebe4d6', '#b8afa0', '#9f9687');
    I.box(6.3, 5.1, 0, 0.5, 0.5, 0.45, '#2b4560', '#1e3247', '#162535');
    I.box(8.8, 5.1, 0, 0.5, 0.5, 0.45, '#2b4560', '#1e3247', '#162535');
  } else if (kind === 'counseling') {
    drawShell(I, '#d9b98c', 'rgba(130,90,50,0.14)', '#faf3e6', '#f2e5d0');
    // 木格柵隔屏
    for (let i = 0; i < 6; i++) {
      I.box(0.25, 1.2 + i * 0.48, 0, 0.18, 0.2, 3.6, '#b8834c', '#9c6a38', '#83562a');
    }
    // 矮書櫃
    I.box(1.5, 0.2, 0, 4.6, 0.65, 1.35, '#c49461', '#a67848', '#8a6035');
    I.box(2.0, 0.3, 1.35, 0.5, 0.4, 0.35, '#7fa68a', '#64896f', '#4e6d57');
    I.box(3.0, 0.3, 1.35, 0.7, 0.4, 0.28, '#e3a572', '#c88854', '#a86e3f');
    // L 型暖米布沙發＋茶几＋抱枕
    I.box(2.0, 2.8, 0, 4.8, 1.15, 0.52, '#e8dcc8', '#d2c2a7', '#bfae92');
    I.box(2.0, 2.8, 0.52, 4.8, 0.32, 0.62, '#dfd0b8', '#c8b69a', '#b3a084');
    I.box(2.5, 3.2, 0.52, 0.7, 0.35, 0.42, '#d67e61', '#bc6549', '#9e5138');
    I.box(5.3, 3.2, 0.52, 0.7, 0.35, 0.42, '#6f9c88', '#58826f', '#456a5a');
    // 暖木茶几
    I.box(2.8, 4.6, 0, 2.8, 1.4, 0.48, '#ba8856', '#9b6c3e', '#80572f');
    // 落地黃燈
    I.box(7.4, 1.6, 0, 0.45, 0.45, 0.12, '#6b7280', '#4b5563', '#374151');
    I.box(7.55, 1.75, 0.12, 0.14, 0.14, 2.1, '#8c6e4f', '#6f5439', '#57402a');
    I.box(7.22, 1.42, 2.2, 0.8, 0.8, 0.55, '#fef08a', '#facc15', '#eab308');
    drawPlant(I, 8.2, 5.2);
    drawPlant(I, 1.0, 5.8);
  } else if (kind === 'library') {
    drawShell(I, '#c49d6e', 'rgba(100,70,35,0.16)', '#f3ece0', '#e8decb');
    // 三排高書架＋彩色書脊
    const bookColors = ['#b5483a', '#2c6496', '#3d7d57', '#d1982e', '#6f528e'];
    for (let r = 0; r < 3; r++) {
      const sy = 0.3 + r * 2.0;
      I.box(0.8, sy, 0, 4.8, 0.55, 2.55, '#8c5c32', '#704520', '#5a3617');
      for (let b = 0; b < 6; b++) {
        const col = bookColors[(b + r * 2) % bookColors.length];
        I.box(1.0 + b * 0.72, sy + 0.08, 0.6 + (r % 2) * 0.6, 0.58, 0.42, 0.55, col, col, col);
      }
    }
    // 借還書弧形服務櫃台
    I.box(6.7, 1.2, 0, 2.6, 1.1, 1.02, '#a47144', '#865831', '#6d4524');
    drawMonitor(I, 7.6, 1.45, 1.02);
    // 長條閱覽木桌＋經典綠色桌燈
    drawDesk(I, 6.2, 3.8, 3.2, 1.7, '#d9b584', '#6e4726');
    I.box(7.5, 4.4, 0.8, 0.45, 0.45, 0.45, '#1f6e4a', '#165236', '#0f3d28');
    I.box(6.5, 5.7, 0, 0.6, 0.55, 0.45, '#5b4028', '#422d1c', '#332215');
    I.box(8.1, 5.7, 0, 0.6, 0.55, 0.45, '#5b4028', '#422d1c', '#332215');
  } else if (kind === 'health') {
    drawShell(I, '#eef5f4', 'rgba(90,150,145,0.16)', '#f7fbfa', '#e9f4f2', '#9ed4ca');
    // 白色護理櫃台
    I.box(0.8, 0.8, 0, 4.0, 1.0, 1.05, '#ffffff', '#e2e8f0', '#cbd5e1');
    drawMonitor(I, 1.6, 1.0, 1.05);
    // 玻璃藥品櫃
    I.box(6.4, 0.2, 0, 2.6, 0.65, 2.6, '#ffffff', '#d8eef2', '#b8dee6');
    I.box(6.7, 0.28, 1.2, 0.45, 0.3, 0.45, '#ef4444', '#dc2626', '#b91c1c');
    I.box(7.6, 0.28, 1.2, 0.5, 0.3, 0.45, '#3b82f6', '#2563eb', '#1d4ed8');
    // 兩張醫護病床＋隔簾軌道
    for (let b = 0; b < 2; b++) {
      const by = 3.2 + b * 2.5;
      I.box(2.2, by, 0, 3.6, 1.35, 0.58, '#dbeafe', '#bfdbfe', '#93c5fd');
      I.box(2.35, by + 0.12, 0.58, 0.75, 1.1, 0.2, '#ffffff', '#e2e8f0', '#cbd5e1');
      I.box(3.4, by + 0.05, 0.58, 2.2, 1.25, 0.16, '#93c5fd', '#60a5fa', '#3b82f6');
    }
    // 白色隔簾示意
    I.box(2.0, 5.05, 0.4, 3.8, 0.08, 2.1, '#f8fafc', '#f1f5f9', '#e2e8f0');
    // 身高體重計
    I.box(8.1, 4.8, 0, 0.8, 0.8, 0.18, '#e2e8f0', '#cbd5e1', '#94a3b8');
    I.box(8.4, 4.9, 0.18, 0.15, 0.15, 2.2, '#94a3b8', '#64748b', '#475569');
  } else if (kind === 'lab') {
    drawShell(I, '#d7dde3', 'rgba(70,85,100,0.2)', '#f2f5f7', '#e1e7ec');
    // 元素週期表掛圖
    I.box(2.0, 0.05, 1.8, 4.6, 0.08, 2.0, '#ffffff', '#e0f2fe', '#bae6fd');
    I.box(2.3, 0.14, 2.1, 1.1, 0.03, 1.2, '#fde047', '#facc15', '#eab308');
    I.box(3.6, 0.14, 2.1, 1.5, 0.03, 1.2, '#86efac', '#4ade80', '#22c55e');
    I.box(5.3, 0.14, 2.1, 1.0, 0.03, 1.2, '#93c5fd', '#60a5fa', '#3b82f6');
    // 藥品與護目鏡櫃
    I.box(7.4, 0.2, 0, 2.0, 0.7, 2.5, '#cbd5e1', '#94a3b8', '#7d8fa6');
    // 兩座黑色耐酸鹼實驗台＋燒杯
    for (let t = 0; t < 2; t++) {
      const ty = 2.4 + t * 2.8;
      I.box(1.5, ty, 0, 6.2, 1.45, 0.92, '#2d3748', '#e2e8f0', '#cbd5e1');
      I.box(1.5, ty, 0.92, 6.2, 1.45, 0.1, '#1a202c', '#11161f', '#0d1117');
      // 彩色燒杯／試管
      I.box(2.4, ty + 0.45, 1.02, 0.34, 0.34, 0.45, '#38bdf8', '#0ea5e9', '#0284c7');
      I.box(3.1, ty + 0.45, 1.02, 0.3, 0.3, 0.55, '#4ade80', '#22c55e', '#16a34a');
      I.box(5.6, ty + 0.45, 1.02, 0.38, 0.38, 0.4, '#f472b6', '#ec4899', '#db2777');
    }
  } else {
    // 標準教室共用模板
    drawShell(I, '#e8e5dc', 'rgba(110,110,100,0.16)', '#f7f5ee', '#ebe7db', '#d9d3c3');
    // 綠色黑板＋講台
    I.box(1.8, 0.05, 1.5, 6.2, 0.1, 2.1, '#265c42', '#1d4934', '#163827');
    I.box(3.6, 0.5, 0, 2.4, 1.05, 0.85, '#c99c68', '#b0824f', '#946a3c');
    // 3x3 課桌椅陣列
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const dx = 1.6 + c * 2.4;
        const dy = 2.6 + r * 1.75;
        drawDesk(I, dx, dy, 1.35, 0.82, '#dbb17a', '#64748b');
        I.box(dx + 0.32, dy + 0.92, 0, 0.72, 0.42, 0.42, '#c89c66', '#9e7442', '#825e33');
      }
    }
    drawPlant(I, 8.8, 0.5);
  }
}

export class RoomPreviewModal {
  private el: HTMLElement;
  private onLaunchMinigame?: (game: 'lab' | 'library') => void;

  constructor(root: HTMLElement, onLaunchMinigame?: (game: 'lab' | 'library') => void) {
    this.onLaunchMinigame = onLaunchMinigame;
    this.el = document.createElement('div');
    this.el.className = 'welcome room-preview-modal hidden';
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });
    root.appendChild(this.el);
  }

  public open(meta: RoomInteriorMeta, canPlayHere = false, onGuideThere?: () => void) {
    this.el.innerHTML = `
      <div class="welcome-card room-preview-card" role="dialog" aria-modal="true" aria-labelledby="rp-title">
        <div class="rp-head">
          <div>
            <h2 id="rp-title">${meta.title}</h2>
            <div class="rp-sub">${meta.subtitle} · 佈置為示意推估，非實景照片</div>
          </div>
          <button type="button" class="hud-btn rp-close" id="rp-close" aria-label="關閉室內示意">關閉</button>
        </div>
        <canvas class="rp-canvas" width="640" height="390"></canvas>
        <div class="rp-tags">${meta.tags.map((t) => `<span class="floor-chip">${t}</span>`).join('')}</div>
        ${
          meta.minigame && !canPlayHere
            ? `<div class="rp-sub" style="margin-top:8px">走到現場後即可開啟「${meta.minigameLabel}」。</div>`
            : ''
        }
        <div class="rp-actions">
          ${
            meta.minigame
              ? canPlayHere
                ? `<button type="button" class="hud-btn primary" id="rp-play">${meta.minigameLabel}</button>`
                : `<button type="button" class="hud-btn primary" id="rp-guide">帶我走去現場</button>`
              : ''
          }
          <button type="button" class="hud-btn" id="rp-ok">回到校園</button>
        </div>
      </div>`;
    this.el.classList.remove('hidden');

    const canvas = this.el.querySelector<HTMLCanvasElement>('.rp-canvas')!;
    let tx = 0;
    let ty = 0;
    const redraw = () => renderRoomDiorama(canvas, meta.kind, tx, ty);
    redraw();

    // 輕微視差傾角（移動滑鼠或手指滑動即可微幅轉動視角）
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
      redraw();
    };
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', () => {
      tx = 0;
      ty = 0;
      redraw();
    });

    this.el.querySelector('#rp-close')!.addEventListener('click', () => this.close());
    this.el.querySelector('#rp-ok')!.addEventListener('click', () => this.close());
    this.el.querySelector('#rp-play')?.addEventListener('click', () => {
      const g = meta.minigame!;
      this.close();
      this.onLaunchMinigame?.(g);
    });
    this.el.querySelector('#rp-guide')?.addEventListener('click', () => {
      this.close();
      onGuideThere?.();
    });
  }

  public close() {
    this.el.classList.add('hidden');
    this.el.replaceChildren();
  }
}
