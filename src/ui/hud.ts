import { BUILDINGS, CAMPUS_META, QUEST_ORDER, type DestinationItem } from '../data/campus';
import type { CampusEngine, EngineSnapshot } from '../game/engine';

export class CampusHUD {
  private root: HTMLElement;
  private engine: CampusEngine;
  private destinations: DestinationItem[];
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private drawerEl!: HTMLElement;
  private destListEl!: HTMLElement;
  private searchInput!: HTMLInputElement;
  private infoCardEl!: HTMLElement;
  private navBannerEl!: HTMLElement;
  private questEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private toastTimer = 0;

  constructor(root: HTMLElement, engine: CampusEngine) {
    this.root = root;
    this.engine = engine;
    this.destinations = engine.getDestinations();
    this.buildDOM();
    this.renderDestList('');
  }

  private buildDOM() {
    this.root.innerHTML = `
      <div class="hud-card minimap-wrap">
        <canvas class="minimap-canvas" width="220" height="186" title="點擊開啟建築清單"></canvas>
        <div class="minimap-label">
          <span>明道中學（北↑）</span>
          <span id="coord-readout">0, 95</span>
        </div>
      </div>

      <div class="hud-card quest-card" id="quest-card"></div>

      <div class="top-right">
        <div class="btn-row">
          <button class="hud-btn primary" id="btn-search">🔍 找建築 / 教室</button>
          <button class="hud-btn" id="btn-gate">⟲ 回正門</button>
        </div>
        <div class="status-badge" title="${CAMPUS_META.layoutNote}">⚠ 示意佈局 · 待 2025 平面圖校正</div>
      </div>

      <div class="hud-card drawer hidden" id="search-drawer">
        <input class="search-input" id="search-input" type="text" placeholder="搜尋：圖書館、星象館、Fab Lab、操場、國際部…" />
        <div class="dest-list" id="dest-list"></div>
      </div>

      <div class="hud-card info-card hidden" id="info-card"></div>

      <div class="hud-card nav-banner" id="nav-banner">
        <span class="dot"></span>
        <span>導航中：<strong>明道樓</strong></span>
        <span id="nav-dist">-- m</span>
        <button id="btn-clear-nav">取消</button>
      </div>

      <div class="hud-card toast" id="toast"></div>

      <div class="hud-card controls-hint">
        WASD 移動 · Shift 衝刺 · Space 跳躍 · 拖曳/Q/E 轉視角 · 滾輪縮放
      </div>

      <div class="joy-pad" id="joy-pad">
        <div class="joy-knob" id="joy-knob"></div>
      </div>
    `;

    this.minimapCanvas = this.root.querySelector('.minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.drawerEl = this.root.querySelector('#search-drawer')!;
    this.destListEl = this.root.querySelector('#dest-list')!;
    this.searchInput = this.root.querySelector('#search-input')!;
    this.infoCardEl = this.root.querySelector('#info-card')!;
    this.navBannerEl = this.root.querySelector('#nav-banner')!;
    this.questEl = this.root.querySelector('#quest-card')!;
    this.toastEl = this.root.querySelector('#toast')!;

    this.root.querySelector('#btn-search')!.addEventListener('click', () => {
      this.drawerEl.classList.toggle('hidden');
      if (!this.drawerEl.classList.contains('hidden')) this.searchInput.focus();
    });
    this.minimapCanvas.addEventListener('click', () => {
      this.drawerEl.classList.toggle('hidden');
    });
    this.root.querySelector('#btn-gate')!.addEventListener('click', () => {
      this.engine.teleportTo('main-gate');
    });
    this.root.querySelector('#btn-clear-nav')!.addEventListener('click', () => {
      this.engine.setTarget(null);
    });
    this.searchInput.addEventListener('input', () => {
      this.renderDestList(this.searchInput.value.trim());
    });

    this.initJoystick();
  }

  private initJoystick() {
    const pad = this.root.querySelector('#joy-pad') as HTMLElement;
    const knob = this.root.querySelector('#joy-knob') as HTMLElement;
    let active = false;
    const update = (e: PointerEvent) => {
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.36;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > maxR) {
        dx = (dx / len) * maxR;
        dy = (dy / len) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.engine.setJoystick(dx / maxR, dy / maxR);
    };
    pad.addEventListener('pointerdown', (e) => {
      active = true;
      pad.setPointerCapture(e.pointerId);
      update(e);
    });
    pad.addEventListener('pointermove', (e) => {
      if (active) update(e);
    });
    const end = () => {
      active = false;
      knob.style.transform = '';
      this.engine.setJoystick(0, 0);
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
  }

  private renderDestList(query: string) {
    const q = query.toLowerCase();
    const list = this.destinations.filter((d) => {
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q) ||
        d.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });

    this.destListEl.innerHTML = list
      .map(
        (d) => `
        <div class="dest-item" data-id="${d.id}">
          <div class="dest-head">
            <span>${d.name}${d.floorsLabel ? ` <small style="font-weight:400;opacity:0.8">${d.floorsLabel}</small>` : ''}</span>
            <span class="grade-pill grade-${d.dataGrade}">資料 ${d.dataGrade}</span>
          </div>
          <div class="dest-sub">${d.summary}</div>
        </div>
      `,
      )
      .join('');

    this.destListEl.querySelectorAll('.dest-item').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-id')!;
        const dest = this.destinations.find((x) => x.id === id)!;
        this.engine.setTarget(id);
        this.showInfoCard(dest);
        this.drawerEl.classList.add('hidden');
      });
    });
  }

  public showInfoCard(dest: DestinationItem) {
    const floorsHtml = dest.floorDirectory
      ? Object.entries(dest.floorDirectory)
          .map(([f, desc]) => `<div><strong>${f}</strong>：${desc}</div>`)
          .join('')
      : '';
    this.infoCardEl.innerHTML = `
      <div class="info-header">
        <h3>${dest.name}</h3>
        <span class="grade-pill grade-${dest.dataGrade}">外觀資料 ${dest.dataGrade}</span>
      </div>
      <div style="font-size:12px;line-height:1.45">${dest.summary}</div>
      ${floorsHtml ? `<div class="info-floors">${floorsHtml}</div>` : ''}
      ${dest.appearanceNotes ? `<div class="info-meta">外觀：${dest.appearanceNotes}</div>` : ''}
      <div class="info-actions">
        <button class="hud-btn" id="info-close">關閉</button>
        <button class="hud-btn" id="info-guide">🧭 設為導航</button>
        <button class="hud-btn primary" id="info-tp">✦ 傳送至此</button>
      </div>
    `;
    this.infoCardEl.classList.remove('hidden');
    this.infoCardEl.querySelector('#info-close')!.addEventListener('click', () => {
      this.infoCardEl.classList.add('hidden');
    });
    this.infoCardEl.querySelector('#info-guide')!.addEventListener('click', () => {
      this.engine.setTarget(dest.id);
    });
    this.infoCardEl.querySelector('#info-tp')!.addEventListener('click', () => {
      this.engine.teleportTo(dest.id);
      this.showToast(`已傳送至 ${dest.name}`);
    });
  }

  public showToast(msg: string) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 2600);
  }

  public update(snap: EngineSnapshot) {
    const coord = this.root.querySelector('#coord-readout')!;
    coord.textContent = `${Math.round(snap.player.x)}, ${Math.round(snap.player.z)}`;

    if (snap.target) {
      this.navBannerEl.style.display = 'flex';
      this.navBannerEl.querySelector('strong')!.textContent = snap.target.name;
      this.navBannerEl.querySelector('#nav-dist')!.textContent = `${Math.round(snap.target.distance)} m`;
    } else {
      this.navBannerEl.style.display = 'none';
    }

    // Quest progress card
    const doneCount = snap.questCompletedIds.length;
    this.questEl.innerHTML = `
      <div class="quest-title">
        <span>新生打卡路線</span>
        <span>${doneCount}/${QUEST_ORDER.length}</span>
      </div>
      ${QUEST_ORDER.map((id) => {
        const d = this.destinations.find((x) => x.id === id)!;
        const done = snap.questCompletedIds.includes(id);
        return `<div class="quest-item ${done ? 'done' : ''}" data-qid="${id}">${done ? '✓' : '◇'} ${d.name}</div>`;
      }).join('')}
    `;
    this.questEl.querySelectorAll('.quest-item').forEach((el) => {
      el.addEventListener('click', () => {
        this.engine.setTarget(el.getAttribute('data-qid')!);
      });
    });

    this.drawMinimap(snap);
  }

  private drawMinimap(snap: EngineSnapshot) {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const toX = (x: number) => ((x + 136) / 272) * w;
    const toY = (z: number) => ((z + 116) / 228) * h;

    // Grass background
    ctx.fillStyle = '#73ab62';
    ctx.fillRect(0, 0, w, h);

    // Main walkways
    ctx.fillStyle = '#ddd6c6';
    ctx.fillRect(toX(-7), toY(-24), (14 / 272) * w, (128 / 228) * h);
    ctx.fillRect(toX(-67), toY(86), (134 / 272) * w, (12 / 228) * h);
    ctx.fillRect(toX(-70), toY(37), (140 / 272) * w, (10 / 228) * h);
    ctx.fillRect(toX(-70), toY(-22), (140 / 272) * w, (8 / 228) * h);
    ctx.fillRect(toX(-67), toY(-88), (10 / 272) * w, (186 / 228) * h);
    ctx.fillRect(toX(57), toY(-88), (10 / 272) * w, (186 / 228) * h);

    // Blue Run track
    ctx.fillStyle = '#2b70ba';
    ctx.fillRect(toX(-52), toY(-76), (104 / 272) * w, (48 / 228) * h);
    ctx.fillStyle = '#53a64b';
    ctx.fillRect(toX(-38), toY(-66), (76 / 272) * w, (28 / 228) * h);

    // Buildings
    for (const b of BUILDINGS) {
      const bx = toX(b.x - b.width / 2);
      const by = toY(b.z - b.depth / 2);
      const bw = (b.width / 272) * w;
      const bh = (b.depth / 228) * h;
      ctx.fillStyle = b.id === snap.target?.id ? '#ffd95e' : '#f1f5f9';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = b.signColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
    }

    // Active route line
    if (snap.route.length >= 2) {
      ctx.strokeStyle = '#ffdf5e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(toX(snap.route[0].x), toY(snap.route[0].z));
      for (let i = 1; i < snap.route.length; i++) {
        ctx.lineTo(toX(snap.route[i].x), toY(snap.route[i].z));
      }
      ctx.stroke();
    }

    // Player arrow
    const px = toX(snap.player.x);
    const py = toY(snap.player.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((-snap.player.yawDeg * Math.PI) / 180);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
