import {
  BUILDINGS,
  CAMPUS_META,
  LANDMARKS,
  NAV_EDGES,
  NAV_NODES,
  QUEST_ORDER,
  type DestinationItem,
} from '../data/campus';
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
    const spawnLabel = LANDMARKS.find((l) => l.isSpawn)?.name ?? '起點';
    this.root.innerHTML = `
      <div class="hud-card minimap-wrap">
        <canvas class="minimap-canvas" width="220" height="186" title="點擊開啟建築清單"></canvas>
        <div class="minimap-label">
          <span>${CAMPUS_META.name.replace('臺中市私立', '').replace('高級', '')}（北↑）</span>
          <span id="coord-readout">${Math.round(CAMPUS_META.spawn.x)}, ${Math.round(CAMPUS_META.spawn.z)}</span>
        </div>
      </div>

      <div class="hud-card quest-card" id="quest-card"></div>

      <div class="top-right">
        <div class="btn-row">
          <button class="hud-btn primary" id="btn-search">🔍 找處室 / 建築</button>
          <button class="hud-btn" id="btn-hints">🙈 關閉提示</button>
          <button class="hud-btn" id="btn-gate" title="回到 ${spawnLabel}">⟲ 回校門</button>
        </div>
        <div class="status-badge" title="${CAMPUS_META.layoutNote}">⚠ ${CAMPUS_META.layoutVerified ? '已校正佈局' : '示意佈局 · 待官方地圖校正'}</div>
      </div>

      <div class="hud-card drawer hidden" id="search-drawer">
        <input class="search-input" id="search-input" type="text" placeholder="搜尋：教務處、圖書館、星象館、1F、Fab Lab…" />
        <div class="dest-list" id="dest-list"></div>
      </div>

      <div class="hud-card info-card hidden" id="info-card"></div>

      <div class="hud-card nav-banner" id="nav-banner">
        <span class="dot" id="nav-dot"></span>
        <span>導航中：<strong>--</strong></span>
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
      const spawnId = LANDMARKS.find((l) => l.isSpawn)?.id ?? this.destinations[0]?.id;
      if (spawnId) this.engine.teleportTo(spawnId);
    });
    this.root.querySelector('#btn-hints')!.addEventListener('click', () => {
      const next = !this.engine.isHintsEnabled();
      this.engine.setHintsEnabled(next);
      this.showToast(next ? '👁 已開啟導航提示' : '🙈 已關閉導航提示（記憶找路模式）');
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
    const matched = this.destinations
      .map((d) => {
        const floorEntries = d.floorDirectory ? Object.entries(d.floorDirectory) : [];
        const matchedFloors = q
          ? floorEntries.filter(
              ([floor, desc]) =>
                floor.toLowerCase().includes(q) || desc.toLowerCase().includes(q),
            )
          : floorEntries.slice(0, 2);

        const hits =
          !q ||
          d.name.toLowerCase().includes(q) ||
          d.summary.toLowerCase().includes(q) ||
          d.keywords.some((kw) => kw.toLowerCase().includes(q)) ||
          matchedFloors.length > 0;

        return { dest: d, matchedFloors, hits };
      })
      .filter((item) => item.hits);

    if (matched.length === 0) {
      this.destListEl.innerHTML = `<div class="dest-sub" style="padding:10px;text-align:center;">找不到符合「${query.replace(/</g, '&lt;')}」的建築或處室</div>`;
      return;
    }

    this.destListEl.innerHTML = matched
      .map(({ dest: d, matchedFloors }) => {
        const locationLabel = d.floorsLabel ? `${d.name} · ${d.floorsLabel}` : d.name;
        const floorHtml =
          matchedFloors.length > 0
            ? `<div class="dest-floors">${matchedFloors
                .map(([floor, desc]) => `<span class="floor-chip">${floor}</span> ${desc}`)
                .join(' ｜ ')}</div>`
            : '';
        return `
        <div class="dest-item" data-id="${d.id}">
          <div class="dest-head">
            <span>${locationLabel}</span>
            <span class="grade-pill grade-${d.dataGrade}">資料 ${d.dataGrade}</span>
          </div>
          ${floorHtml}
          <div class="dest-sub">${d.summary}</div>
        </div>
      `;
      })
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

    const hintsBtn = this.root.querySelector('#btn-hints') as HTMLButtonElement;
    hintsBtn.textContent = snap.hintsEnabled ? '🙈 關閉提示' : '👁 開啟提示';
    hintsBtn.classList.toggle('muted', !snap.hintsEnabled);

    if (snap.target) {
      this.navBannerEl.style.display = 'flex';
      this.navBannerEl.querySelector('strong')!.textContent = snap.target.name;
      const distEl = this.navBannerEl.querySelector('#nav-dist')!;
      const dotEl = this.navBannerEl.querySelector('#nav-dot') as HTMLElement;
      if (snap.hintsEnabled) {
        distEl.textContent = `${Math.round(snap.target.distance)} m`;
        dotEl.style.visibility = 'visible';
      } else {
        distEl.textContent = '記憶找路中（提示已關閉）';
        dotEl.style.visibility = 'hidden';
      }
    } else {
      this.navBannerEl.style.display = 'none';
    }

    // Quest progress card (guarded against missing ids when layout changes)
    const activeQuestIds = QUEST_ORDER.filter((id) => this.destinations.some((x) => x.id === id));
    const doneCount = activeQuestIds.filter((id) => snap.questCompletedIds.includes(id)).length;
    this.questEl.innerHTML = `
      <div class="quest-title">
        <span>打卡路線</span>
        <span>${doneCount}/${activeQuestIds.length}</span>
      </div>
      ${activeQuestIds
        .map((id) => {
          const d = this.destinations.find((x) => x.id === id)!;
          const done = snap.questCompletedIds.includes(id);
          return `<div class="quest-item ${done ? 'done' : ''}" data-qid="${id}">${done ? '✓' : '◇'} ${d.name}</div>`;
        })
        .join('')}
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

    // Derive world-to-minimap transform dynamically from CAMPUS_META.bounds
    const pad = 6;
    const minX = CAMPUS_META.bounds.minX - pad;
    const maxX = CAMPUS_META.bounds.maxX + pad;
    const minZ = CAMPUS_META.bounds.minZ - pad;
    const maxZ = CAMPUS_META.bounds.maxZ + pad;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const toX = (x: number) => ((x - minX) / spanX) * w;
    const toY = (z: number) => ((z - minZ) / spanZ) * h;

    // Grass background
    ctx.fillStyle = '#73ab62';
    ctx.fillRect(0, 0, w, h);

    // Draw campus bounds outline
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      toX(CAMPUS_META.bounds.minX),
      toY(CAMPUS_META.bounds.minZ),
      ((CAMPUS_META.bounds.maxX - CAMPUS_META.bounds.minX) / spanX) * w,
      ((CAMPUS_META.bounds.maxZ - CAMPUS_META.bounds.minZ) / spanZ) * h,
    );

    // Walkways derived dynamically from NAV_NODES + NAV_EDGES
    const nodeById = new Map(NAV_NODES.map((n) => [n.id, n]));
    ctx.strokeStyle = '#ddd6c6';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const edge of NAV_EDGES) {
      const a = nodeById.get(edge.from);
      const b = nodeById.get(edge.to);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(toX(a.x), toY(a.z));
      ctx.lineTo(toX(b.x), toY(b.z));
      ctx.stroke();
    }

    // Track / landmark markers derived from LANDMARKS
    for (const lm of LANDMARKS) {
      if (lm.id.includes('blue-run') || lm.name.includes('跑道') || lm.name.includes('操場')) {
        ctx.fillStyle = '#2b70ba';
        ctx.beginPath();
        ctx.roundRect(toX(lm.x) - 34, toY(lm.z) - 16, 68, 32, 14);
        ctx.fill();
        ctx.fillStyle = '#53a64b';
        ctx.beginPath();
        ctx.roundRect(toX(lm.x) - 24, toY(lm.z) - 9, 48, 18, 9);
        ctx.fill();
      } else if (lm.isSpawn) {
        ctx.fillStyle = '#b9342c';
        ctx.fillRect(toX(lm.x) - 6, toY(lm.z) - 3, 12, 6);
      }
    }

    // Buildings (only highlight target when hints are enabled!)
    for (const b of BUILDINGS) {
      const bx = toX(b.x - b.width / 2);
      const by = toY(b.z - b.depth / 2);
      const bw = Math.max(2, (b.width / spanX) * w);
      const bh = Math.max(2, (b.depth / spanZ) * h);
      const isHighlighted = snap.hintsEnabled && b.id === snap.target?.id;
      ctx.fillStyle = isHighlighted ? '#ffd95e' : '#f1f5f9';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = b.signColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
    }

    // Active route line (hidden when hints are OFF)
    if (snap.hintsEnabled && snap.route.length >= 2) {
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
