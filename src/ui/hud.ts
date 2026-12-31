import { BUILDINGS, CAMPUS_META, LANDMARKS, QUEST_ORDER, type DestinationItem } from '../data/campus';
import layout from '../data/mingdao-campus.json';
import type { CampusEngine, EngineSnapshot, PlaytestState } from '../game/engine';

const MINIMAP_COLORS: Record<string, string> = {
  cityblock: '#8a9099',
  paver: '#ddd6c6',
  concrete: '#c4c4bf',
  asphalt: '#a9acb0',
  lane: '#b9babb',
  brick: '#c99a86',
  trail: '#c2ad94',
  grass: '#73ab62',
  pitch: '#53a64b',
  track: '#2b70ba',
  courtgray: '#a9b8c6',
  water: '#4ea8d4',
};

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
  private playtestEl!: HTMLElement;
  private playtestResultEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private toastTimer = 0;
  private latestPlaytest: PlaytestState | null = null;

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
      <div class="hud-card playtest-card hidden" id="playtest-card"></div>
      <div class="hud-card playtest-result hidden" id="playtest-result"></div>

      <div class="top-right">
        <div class="btn-row">
          <button class="hud-btn primary" id="btn-search">🔍 找處室 / 建築</button>
          <button class="hud-btn" id="btn-playtest">🧪 試玩驗收</button>
          <button class="hud-btn" id="btn-hints">🙈 關閉提示</button>
          <button class="hud-btn" id="btn-gate" title="回到 ${spawnLabel}">⟲ 回校門</button>
        </div>
        <div class="status-badge" title="${CAMPUS_META.layoutNote}">⚠ 位置依官方地圖推估，非實測</div>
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
    this.playtestEl = this.root.querySelector('#playtest-card')!;
    this.playtestResultEl = this.root.querySelector('#playtest-result')!;
    this.toastEl = this.root.querySelector('#toast')!;

    this.root.querySelector('#btn-search')!.addEventListener('click', () => {
      if (this.latestPlaytest?.active) {
        this.showToast('🧪 試玩驗收中已停用搜尋提示');
        return;
      }
      this.drawerEl.classList.toggle('hidden');
      if (!this.drawerEl.classList.contains('hidden')) this.searchInput.focus();
    });
    this.root.querySelector('#btn-playtest')!.addEventListener('click', () => {
      if (this.latestPlaytest?.active) {
        this.engine.finishPlaytestEarly();
        return;
      }
      const ok = this.engine.startPlaytest(5);
      if (ok) {
        this.drawerEl.classList.add('hidden');
        this.infoCardEl.classList.add('hidden');
        this.showToast('🧪 試玩驗收開始：已關閉提示，請依序走到 5 個目的地');
      }
    });
    this.minimapCanvas.addEventListener('click', () => {
      if (this.latestPlaytest?.active) {
        this.showToast('🧪 試玩驗收中已停用建築清單');
        return;
      }
      this.drawerEl.classList.toggle('hidden');
    });
    this.root.querySelector('#btn-gate')!.addEventListener('click', () => {
      const spawnId = LANDMARKS.find((l) => l.isSpawn)?.id ?? this.destinations[0]?.id;
      if (spawnId) this.engine.teleportTo(spawnId);
    });
    this.root.querySelector('#btn-hints')!.addEventListener('click', () => {
      if (this.latestPlaytest?.active) {
        this.showToast('🧪 試玩驗收期間無法開啟提示');
        return;
      }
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
    if (this.latestPlaytest?.active) {
      this.showToast(`✅ 已抵達「${dest.name}」`);
      return;
    }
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

  public updatePlaytest(state: PlaytestState) {
    this.latestPlaytest = state;
    const playBtn = this.root.querySelector('#btn-playtest') as HTMLButtonElement | null;
    if (playBtn) {
      playBtn.textContent = state.active ? '🧪 結束驗收' : '🧪 試玩驗收';
      playBtn.classList.toggle('active-test', state.active);
    }

    if (state.active) {
      this.questEl.style.display = 'none';
      this.playtestResultEl.classList.add('hidden');
      this.playtestEl.classList.remove('hidden');
      const cur = state.stops[state.currentIndex];
      const mm = String(Math.floor((cur?.elapsedSec ?? 0) / 60)).padStart(2, '0');
      const ss = String(Math.floor((cur?.elapsedSec ?? 0) % 60)).padStart(2, '0');
      this.playtestEl.innerHTML = `
        <div class="quest-title">
          <span>試玩驗收 · 第 ${state.currentIndex + 1}/${state.total} 題</span>
          <span>${mm}:${ss}</span>
        </div>
        <div class="pt-target">請走去：<strong>${cur?.name ?? '--'}</strong></div>
        <div class="pt-sub">已關閉提示，紀錄僅存在本機（不含姓名）</div>
        <div class="pt-stops">
          ${state.stops
            .map((s, i) => {
              const icon =
                s.status === 'reached' ? '✓' : s.status === 'skipped' ? '−' : i === state.currentIndex ? '→' : '○';
              return `<div class="pt-stop ${s.status}">${icon} ${i + 1}. ${s.name}</div>`;
            })
            .join('')}
        </div>
        <div class="pt-actions">
          <button class="hud-btn pt-btn" id="pt-skip">跳過這題</button>
          <button class="hud-btn pt-btn" id="pt-cancel">取消</button>
        </div>
      `;
      this.playtestEl.querySelector('#pt-skip')!.addEventListener('click', () => {
        this.engine.skipPlaytestStop();
      });
      this.playtestEl.querySelector('#pt-cancel')!.addEventListener('click', () => {
        this.engine.cancelPlaytest();
        this.showToast('已取消試玩驗收');
      });
    } else if (state.finished) {
      this.questEl.style.display = '';
      this.playtestEl.classList.add('hidden');
      const reached = state.stops.filter((s) => s.status === 'reached').length;
      const totalSec = Math.round(state.stops.reduce((acc, s) => acc + s.elapsedSec, 0) * 10) / 10;
      const passed = reached >= Math.min(4, state.total);
      this.playtestResultEl.classList.remove('hidden');
      this.playtestResultEl.innerHTML = `
        <div class="info-header">
          <h3>試玩驗收結果：${reached}/${state.total}</h3>
          <span class="grade-pill ${passed ? 'grade-A' : 'grade-B'}">${passed ? '達標（≥4/5）' : '再練習'}</span>
        </div>
        <div class="info-meta">總耗時 ${totalSec} 秒 · 紀錄僅保存在你的裝置，未收集姓名或個資。</div>
        <div class="pt-table">
          ${state.stops
            .map(
              (s, i) => `
              <div class="pt-row">
                <span>${i + 1}. ${s.name}</span>
                <span>${s.status === 'reached' ? '✓ 抵達' : '− 跳過'}</span>
                <span>${s.elapsedSec.toFixed(1)}s</span>
                <span>${s.pathLengthM.toFixed(0)}m</span>
              </div>`,
            )
            .join('')}
        </div>
        <div class="info-actions">
          <button class="hud-btn" id="pt-close">關閉</button>
          <button class="hud-btn" id="pt-retry">再測一次</button>
          <button class="hud-btn primary" id="pt-download">⬇ 下載紀錄 JSON</button>
        </div>
      `;
      this.playtestResultEl.querySelector('#pt-close')!.addEventListener('click', () => {
        this.engine.cancelPlaytest();
      });
      this.playtestResultEl.querySelector('#pt-retry')!.addEventListener('click', () => {
        this.engine.startPlaytest(5);
      });
      this.playtestResultEl.querySelector('#pt-download')!.addEventListener('click', () => {
        this.downloadPlaytestJson(state);
      });
    } else {
      this.questEl.style.display = '';
      this.playtestEl.classList.add('hidden');
      this.playtestResultEl.classList.add('hidden');
    }
  }

  private downloadPlaytestJson(state: PlaytestState) {
    const payload = {
      schemaVersion: 1,
      anonymous: true,
      layoutVerified: CAMPUS_META.layoutVerified,
      recordedAt: new Date().toISOString(),
      startedAt: state.startedAtIso,
      summary: {
        total: state.total,
        reached: state.stops.filter((s) => s.status === 'reached').length,
        skipped: state.stops.filter((s) => s.status === 'skipped').length,
        totalElapsedSec: Math.round(state.stops.reduce((a, s) => a + s.elapsedSec, 0) * 10) / 10,
      },
      stops: state.stops,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const ts = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mingdao-playtest-${ts}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast('⬇ 已下載匿名試玩紀錄（僅存本機）');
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
    const { minX, maxX, minZ, maxZ } = CAMPUS_META.bounds;
    const scale = Math.min(w / (maxX - minX), h / (maxZ - minZ));
    const padX = (w - (maxX - minX) * scale) / 2;
    const padZ = (h - (maxZ - minZ) * scale) / 2;
    const toX = (x: number) => padX + (x - minX) * scale;
    const toY = (z: number) => padZ + (z - minZ) * scale;
    const fill = (poly: number[][], color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const [x, z] of poly) ctx.lineTo(toX(x), toY(z));
      ctx.closePath();
      ctx.fill();
    };

    ctx.fillStyle = '#5b6470';
    ctx.fillRect(0, 0, w, h);
    for (const g of layout.ground.layers) {
      const color = MINIMAP_COLORS[g.kind];
      if (color) fill(g.footprint, color);
    }
    for (const b of BUILDINGS) {
      const color = snap.hintsEnabled && b.id === snap.target?.id ? '#ffd95e' : '#f1f5f9';
      const parts = layout.buildings.find((l) => l.id === b.layoutId)!.model.parts;
      for (const p of parts) fill(p.footprint, color);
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
