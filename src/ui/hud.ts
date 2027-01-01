import { floorAt, roomDirectory, shortenNames } from '../data/rooms';
import {
  BUILDINGS,
  CAMPUS_META,
  LANDMARKS,
  QUEST_ORDER,
  getRoomDestination,
  isToiletQuery,
  searchRooms,
  type DestinationItem,
} from '../data/campus';
import layout from '../data/mingdao-campus.json';
import { FLOOR_CHOICES } from '../data/missions';
import { WEATHER_LABEL, type Weather } from '../game/environment';
import type { CampusEngine, EngineSnapshot, PlaytestState } from '../game/engine';
import type { PlayerGender } from '../game/vrmCharacter';
import { WayfindingChallenge } from './challenge';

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

/** 歡迎畫面的常用地點 */
const QUICK_PLACES: Array<[string, string]> = [
  ['place-02', '教務處'],
  ['place-04', '學務處'],
  ['place-26', '輔導處'],
  ['place-24', '健康中心'],
  ['place-35', '圖書館'],
  ['place-46', '學生餐廳'],
];

export class CampusHUD {
  public readonly challenge: WayfindingChallenge;
  private root: HTMLElement;
  private engine: CampusEngine;
  private destinations: DestinationItem[];
  private questHtml = '';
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
  private renderedPlaytestKey = '';
  private answerModalOpen = false;
  private selectedBuildingId = '';
  private selectedFloor = '';

  constructor(root: HTMLElement, engine: CampusEngine) {
    this.root = root;
    this.engine = engine;
    this.destinations = engine.getDestinations();
    this.buildDOM();
    this.challenge = new WayfindingChallenge(root, engine, (msg) => this.showToast(msg));
    this.root.querySelector('#btn-challenge')!.addEventListener('click', () => this.openChallenge());
    this.renderDestList('');
    if (!new URLSearchParams(window.location.search).has('test')) this.showWelcome();
  }

  private openChallenge() {
    if (this.latestPlaytest?.active) {
      this.showToast('🧪 試玩驗收結束後再玩挑戰');
      return;
    }
    this.drawerEl.classList.add('hidden');
    this.infoCardEl.classList.add('hidden');
    this.challenge.openMenu();
  }

  /** 第一次打開的畫面：先選擇角色性別，再一鍵開始帶路或探索 */
  private showWelcome() {
    const quick = QUICK_PLACES.map(([id, label]) => ({ id, label, dest: this.destinations.find((d) => d.id === id) })).filter((q) => q.dest);
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const current = this.engine.getPlayerGender();
    const el = document.createElement('div');
    el.className = 'welcome';
    el.innerHTML = `
      <div class="welcome-card" role="dialog" aria-labelledby="welcome-title">
        <h1 id="welcome-title">你要找明道中學的哪裡？</h1>
        <p class="welcome-step">先選你的學生角色（進入後也能隨時切換）：</p>
        <div class="welcome-gender" role="group" aria-label="選擇角色性別">
          <button type="button" class="gender-btn ${current === 'male' ? 'active' : ''}" data-gender="male">👦 男同學</button>
          <button type="button" class="gender-btn ${current === 'female' ? 'active' : ''}" data-gender="female">👧 女同學</button>
        </div>
        <button class="welcome-search" id="welcome-search">輸入班級、教室或處室，例如 國三8</button>
        <div class="welcome-quick">
          ${quick.map((q) => `<button data-id="${q.id}"><strong>${q.label}</strong><span>${q.dest!.floorsLabel ?? ''}</span></button>`).join('')}
        </div>
        <div class="welcome-more">
          <button class="welcome-free" id="welcome-game">🎮 玩找路挑戰</button>
          <button class="welcome-free" id="welcome-free">開始逛校園</button>
        </div>
        <p class="welcome-help">${
          touch ? '左下圓盤移動，在畫面上滑動可以轉頭。' : 'W A S D 或方向鍵移動，按住 Shift 跑步，拖曳滑鼠轉頭。'
        }<br />位置依學校 2026 年 10 月地圖與 115 學年度教室圖推估，不是實測。<br />人物模型：fang</p>
      </div>`;
    this.root.appendChild(el);
    el.querySelectorAll<HTMLButtonElement>('.gender-btn').forEach((btn) =>
      btn.addEventListener('click', () => {
        const g = btn.dataset.gender as PlayerGender;
        this.engine.setPlayerGender(g);
        el.querySelectorAll('.gender-btn').forEach((b) => b.classList.toggle('active', b === btn));
        this.syncDrawerGender(g);
      }),
    );
    const close = () => el.remove();
    el.querySelector('#welcome-free')!.addEventListener('click', close);
    el.querySelector('#welcome-game')!.addEventListener('click', () => {
      close();
      this.openChallenge();
    });
    el.querySelector('#welcome-search')!.addEventListener('click', () => {
      close();
      this.drawerEl.classList.remove('hidden');
      this.searchInput.focus();
    });
    el.querySelectorAll<HTMLElement>('.welcome-quick button').forEach((b) =>
      b.addEventListener('click', () => {
        close();
        this.engine.setTarget(b.dataset.id!);
        this.showToast(`跟著黃色光點走，就會到${b.querySelector('strong')!.textContent}`);
      }),
    );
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
          <button class="hud-btn" id="btn-challenge">🎮 找路挑戰</button>
          <button class="hud-btn" id="btn-playtest">🧪 試玩驗收</button>
          <button class="hud-btn" id="btn-hints">🙈 關閉提示</button>
          <button class="hud-btn" id="btn-weather" title="切換晴天、陰天、下雨、傍晚">☀️ 晴天</button>
          <button class="hud-btn" id="btn-gate" title="回到 ${spawnLabel}">⟲ 回校門</button>
        </div>
        <div class="status-badge" title="${CAMPUS_META.layoutNote}">⚠ 位置依官方地圖推估，非實測</div>
      </div>

      <div class="hud-card drawer hidden" id="search-drawer">
        <input class="search-input" id="search-input" type="text" placeholder="搜尋：國三8、第五電腦教室、學務處、廁所…" />
        <div class="dest-list" id="dest-list"></div>
        <div class="drawer-gender">
          <span>角色</span>
          <button type="button" class="drawer-gbtn" data-gender="male">👦 男同學</button>
          <button type="button" class="drawer-gbtn" data-gender="female">👧 女同學</button>
        </div>
        <label class="drawer-opt" title="轉動視角時加上輕微殘影（預設關閉，僅電腦版）">
          <input type="checkbox" id="opt-mblur" />
          <span>動態模糊（預設關閉）</span>
        </label>
        <div class="drawer-opt" style="color:#dbe4ef;opacity:.92;font-size:12px;pointer-events:none">人物模型：fang</div>
      </div>

      <div class="hud-card info-card hidden" id="info-card"></div>

      <button class="hud-card near-tip hidden" id="near-tip"></button>

      <div class="hud-card nav-banner" id="nav-banner">
        <span class="dot" id="nav-dot"></span>
        <span class="nav-name"><span class="nav-label">導航中：</span><strong>--</strong></span>
        <span id="nav-dist">-- m</span>
        <button id="btn-auto" class="nav-auto">🚶 帶我走</button>
        <button id="btn-steps">怎麼走</button>
        <button id="btn-clear-nav">取消</button>
      </div>

      <div class="hud-card toast" id="toast"></div>

      <div class="hud-card controls-hint">
        WASD 移動 · Shift 衝刺 · Space 跳躍 · 拖曳/Q/E 轉視角 · 滾輪縮放
      </div>

      <div class="joy-pad" id="joy-pad">
        <div class="joy-tip" id="joy-tip">按住圓盤往前推，就能走路</div>
        <i style="--a: 0deg"></i><i style="--a: 90deg"></i><i style="--a: 180deg"></i><i style="--a: 270deg"></i>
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
    this.root.querySelector('#btn-weather')!.addEventListener('click', (e) => {
      const all = Object.keys(WEATHER_LABEL) as Weather[];
      const next = all[(all.indexOf(this.engine.getWeather()) + 1) % all.length];
      this.engine.setWeather(next);
      (e.currentTarget as HTMLElement).textContent = WEATHER_LABEL[next];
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
      if (this.challenge.active) return;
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
    this.root.querySelector('#btn-auto')!.addEventListener('click', () => {
      if (this.engine.toggleAutoWalk()) {
        this.infoCardEl.classList.add('hidden');
        this.showToast('沿路線帶你走，想自己走就推搖桿或按方向鍵');
      }
    });
    this.root.querySelector('#btn-steps')!.addEventListener('click', () => {
      const showing = !this.infoCardEl.classList.contains('hidden') && this.infoCardEl.querySelector('.route-steps');
      if (showing) this.infoCardEl.classList.add('hidden');
      else this.showSteps();
    });
    this.root.querySelector('#btn-clear-nav')!.addEventListener('click', () => {
      this.engine.setTarget(null);
    });
    this.searchInput.addEventListener('input', () => {
      this.renderDestList(this.searchInput.value.trim());
    });
    this.syncDrawerGender(this.engine.getPlayerGender());
    this.root.querySelectorAll<HTMLButtonElement>('.drawer-gbtn').forEach((btn) =>
      btn.addEventListener('click', () => {
        const g = btn.dataset.gender as PlayerGender;
        this.engine.setPlayerGender(g);
        this.syncDrawerGender(g);
        this.showToast(g === 'male' ? '已切換為男同學' : '已切換為女同學');
      }),
    );
    const mblurBox = this.root.querySelector('#opt-mblur') as HTMLInputElement | null;
    if (mblurBox) {
      mblurBox.checked = this.engine.isMotionBlurEnabled();
      mblurBox.addEventListener('change', () => {
        this.engine.setMotionBlurEnabled(mblurBox.checked);
        this.showToast(mblurBox.checked ? '已開啟轉頭動態模糊（僅電腦版）' : '已關閉動態模糊');
      });
    }

    this.initJoystick();
  }

  private syncDrawerGender(g: PlayerGender) {
    this.root.querySelectorAll<HTMLButtonElement>('.drawer-gbtn').forEach((b) =>
      b.classList.toggle('active', b.dataset.gender === g),
    );
  }

  private initJoystick() {
    const pad = this.root.querySelector('#joy-pad') as HTMLElement;
    const knob = this.root.querySelector('#joy-knob') as HTMLElement;
    const tip = this.root.querySelector('#joy-tip') as HTMLElement;
    const touchable = window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !window.matchMedia('(any-pointer: fine)').matches);
    if (touchable) document.body.classList.add('touch');

    // 遊戲放在別的頁面裡時，底部可能被外框裁掉；量出看不到的高度，把搖桿往上推
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;inset:0;pointer-events:none;visibility:hidden';
    document.body.append(probe);
    new IntersectionObserver(
      ([e]) => {
        const seen = e.intersectionRect;
        const hidden = seen.height > 120 ? Math.max(0, e.boundingClientRect.bottom - seen.bottom) : 0;
        document.documentElement.style.setProperty('--hidden-bottom', `${Math.round(Math.min(hidden, window.innerHeight * 0.5))}px`);
      },
      { threshold: Array.from({ length: 41 }, (_, k) => k / 40) },
    ).observe(probe);

    let id: number | null = null;
    let cx = 0;
    let cy = 0;
    const update = (e: PointerEvent) => {
      const maxR = pad.offsetWidth * 0.36;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > maxR) {
        dx = (dx / len) * maxR;
        dy = (dy / len) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.engine.setJoystick(dx / maxR, dy / maxR);
      if (len > maxR * 0.6) tip.remove();
    };
    // 在捕獲階段接手，才會比轉視角的拖曳先拿到手指
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') document.body.classList.add('touch');
        if (id !== null) return;
        const target = e.target as HTMLElement;
        const onPad = pad.contains(target);
        // 手指按在左下方空白處也算搖桿，圓盤會移到手指下面
        const inZone = e.pointerType === 'touch' && target.tagName === 'CANVAS' && target !== this.minimapCanvas && e.clientX < window.innerWidth * 0.42 && e.clientY > window.innerHeight * 0.45;
        if (!onPad && !inZone) return;
        e.stopPropagation();
        id = e.pointerId;
        const rect = pad.getBoundingClientRect();
        cx = rect.left + rect.width / 2;
        cy = rect.top + rect.height / 2;
        if (!onPad) {
          pad.style.transform = `translate(${e.clientX - cx}px, ${e.clientY - cy}px)`;
          cx = e.clientX;
          cy = e.clientY;
        }
        pad.classList.add('held');
        update(e);
      },
      true,
    );
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId === id) update(e);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      knob.style.transform = '';
      pad.style.transform = '';
      pad.classList.remove('held');
      this.engine.setJoystick(0, 0);
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  private renderDestList(query: string) {
    const q = query.toLowerCase();
    const matched = this.destinations
      .map((d) => {
        // When search box is empty, keep the list clean by showing buildings & landmarks only
        if (!q && d.kind === 'place') {
          return { dest: d, matchedFloors: [] as Array<[string, string]>, hits: false };
        }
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

    // 教室與處室排最前面，可以直接導航到該樓層
    const here = this.engine.getSnapshotPublic().player;
    const rooms = searchRooms(query, 12, here);
    if (isToiletQuery(query)) matched.length = 0;
    matched.unshift(...rooms.map((dest) => ({ dest, matchedFloors: [], hits: true })));

    if (matched.length === 0) {
      this.destListEl.innerHTML = `<div class="dest-sub" style="padding:10px;text-align:center;">找不到符合「${query.replace(/</g, '&lt;')}」的建築或處室</div>`;
      return;
    }

    this.destListEl.innerHTML = matched
      .map(({ dest: d, matchedFloors }) => {
        const locationLabel = d.floorsLabel ? `${d.name} · ${d.floorsLabel}` : d.name;
        const badgeHtml =
          d.kind === 'place' || d.kind === 'room'
            ? `<span class="grade-pill grade-place">${d.kind === 'room' ? '教室／處室' : '地點'}</span>`
            : `<span class="grade-pill grade-${d.dataGrade}">資料 ${d.dataGrade}</span>`;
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
            ${badgeHtml}
          </div>
          ${floorHtml}
          <div class="dest-sub">${d.summary}</div>
        </div>
      `;
      })
      .join('');
    if (isToiletQuery(query)) {
      this.destListEl.insertAdjacentHTML(
        'beforeend',
        '<div class="dest-sub" style="padding:10px;">由近到遠排列。學校的教室圖只標了明道、輸智、明謹、明遠四棟的廁所，其他棟請看現場標示。</div>',
      );
    }

    this.destListEl.querySelectorAll('.dest-item').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-id')!;
        const dest = this.destinations.find((x) => x.id === id) ?? getRoomDestination(id)!;
        this.engine.setTarget(id);
        this.showInfoCard(dest);
        this.drawerEl.classList.add('hidden');
      });
    });
  }

  public showInfoCard(dest: DestinationItem, arrived = false) {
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
        <h3>${arrived ? '📍 到了，' : ''}${dest.name}</h3>
        <span class="grade-pill grade-${dest.dataGrade}">外觀資料 ${dest.dataGrade}</span>
      </div>
      <div style="font-size:12px;line-height:1.45">${dest.summary}</div>
      ${floorsHtml ? `<div class="info-floors">${floorsHtml}</div>` : ''}
      ${dest.appearanceNotes && !arrived ? `<div class="info-meta">外觀：${dest.appearanceNotes}</div>` : ''}
      <div class="info-actions">
        <button class="hud-btn" id="info-close">關閉</button>
        ${
          arrived
            ? '<button class="hud-btn primary" id="info-next">🔍 找下一個地方</button>'
            : `<button class="hud-btn" id="info-guide">🧭 設為導航</button>
        <button class="hud-btn primary" id="info-tp">${dest.kind === 'room' ? '✦ 從這裡出發' : '✦ 傳送至此'}</button>`
        }
      </div>
    `;
    this.infoCardEl.classList.toggle('arrived', arrived);
    this.infoCardEl.classList.remove('hidden');
    this.infoCardEl.querySelector('#info-close')!.addEventListener('click', () => {
      this.infoCardEl.classList.add('hidden');
    });
    this.infoCardEl.querySelector('#info-next')?.addEventListener('click', () => {
      this.engine.setTarget(null);
      this.infoCardEl.classList.add('hidden');
      this.root.querySelector<HTMLElement>('#btn-search')?.click();
    });
    this.infoCardEl.querySelector('#info-guide')?.addEventListener('click', () => {
      this.engine.setTarget(dest.id);
    });
    this.infoCardEl.querySelector('#info-tp')?.addEventListener('click', () => {
      this.engine.teleportTo(dest.id);
      if (dest.kind === 'room') {
        this.engine.setTarget(null);
        this.infoCardEl.classList.add('hidden');
        this.showToast(`你在 ${dest.name}（${dest.floorsLabel}）。再搜尋要去的地方，就會從這裡帶路`);
        return;
      }
      this.showToast(`已傳送至 ${dest.name}`);
    });
  }

  /** 從目前位置到目的地的文字步驟，方便先記路線或念給別人聽 */
  private showSteps() {
    const steps = this.engine.getRouteSteps();
    if (!steps.length) return;
    this.infoCardEl.innerHTML = `
      <div class="info-header"><h3>從這裡怎麼走</h3></div>
      <ol class="route-steps">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
      <div class="info-meta">棟別與樓層依學校官方圖；距離與走法是推估，還沒到現場確認。</div>
      <div class="info-actions"><button class="hud-btn" id="info-close">關閉</button></div>`;
    this.infoCardEl.classList.remove('hidden');
    this.infoCardEl.querySelector('#info-close')!.addEventListener('click', () => this.infoCardEl.classList.add('hidden'));
  }

  private formatTimer(sec: number): string {
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(Math.floor(sec % 60)).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  private openAnswerModal() {
    const detected = this.engine.detectNearestBuilding(18);
    this.selectedBuildingId = detected?.id ?? '';
    this.selectedFloor = '';
    this.answerModalOpen = true;
    this.renderAnswerModal(detected);
  }

  private renderAnswerModal(detected: { id: string; name: string; distanceM: number } | null) {
    const cur = this.latestPlaytest?.stops[this.latestPlaytest.currentIndex];
    if (!cur) return;
    this.playtestResultEl.classList.remove('hidden');
    this.playtestResultEl.innerHTML = `
      <div class="info-header">
        <h3>確認你到達的位置</h3>
        <span class="grade-pill grade-place">${cur.missionId} · ${cur.name}</span>
      </div>
      <div class="info-meta">
        ${
          detected
            ? `系統偵測你目前靠近：<strong>${detected.name}</strong>（距外牆 ${detected.distanceM} m，任何一側都算到達）`
            : '目前離各棟建築較遠，請確認你站在哪一棟旁或先再走近一點。'
        }
      </div>
      <label class="pt-field-label" for="pt-building-select">1. 你到了哪一棟？</label>
      <select class="search-input" id="pt-building-select">
        <option value="">— 請選擇棟別 —</option>
        ${BUILDINGS.map(
          (b) => `<option value="${b.id}" ${b.id === this.selectedBuildingId ? 'selected' : ''}>${b.name}</option>`,
        ).join('')}
      </select>
      <div class="pt-field-label">2. 這個地點在幾樓？（每題選項相同）</div>
      <div class="pt-floor-grid">
        ${FLOOR_CHOICES.map(
          (f) => `<button type="button" class="pt-floor-btn ${f === this.selectedFloor ? 'selected' : ''}" data-floor="${f}">${f}</button>`,
        ).join('')}
      </div>
      <div class="info-actions">
        <button class="hud-btn" id="pt-ans-back">繼續走</button>
        <button class="hud-btn primary" id="pt-ans-submit">送出答案</button>
      </div>
    `;

    const sel = this.playtestResultEl.querySelector('#pt-building-select') as HTMLSelectElement;
    sel.addEventListener('change', () => {
      this.selectedBuildingId = sel.value;
    });
    this.playtestResultEl.querySelectorAll('.pt-floor-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedFloor = btn.getAttribute('data-floor')!;
        this.playtestResultEl.querySelectorAll('.pt-floor-btn').forEach((b) => {
          b.classList.toggle('selected', b.getAttribute('data-floor') === this.selectedFloor);
        });
      });
    });
    this.playtestResultEl.querySelector('#pt-ans-back')!.addEventListener('click', () => {
      this.answerModalOpen = false;
      this.playtestResultEl.classList.add('hidden');
    });
    this.playtestResultEl.querySelector('#pt-ans-submit')!.addEventListener('click', () => {
      if (!this.selectedBuildingId || !this.selectedFloor) {
        this.showToast('請先選擇棟別與樓層');
        return;
      }
      this.answerModalOpen = false;
      this.engine.submitPlaytestAnswer(this.selectedBuildingId, this.selectedFloor);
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
      this.playtestEl.classList.remove('hidden');
      const cur = state.stops[state.currentIndex];
      const key = `active:${state.currentIndex}:${cur?.hintRevealed ? 1 : 0}:${state.awaitingNext ? 1 : 0}:${cur?.status}`;

      // Fast-path: only tick the timer without wiping buttons mid-click
      const existingTimer = this.playtestEl.querySelector('#pt-timer');
      if (key === this.renderedPlaytestKey && existingTimer) {
        existingTimer.textContent = this.formatTimer(cur?.elapsedSec ?? 0);
        return;
      }
      this.renderedPlaytestKey = key;

      if (state.awaitingNext && cur) {
        this.answerModalOpen = false;
        const badgeClass =
          cur.status === 'correct'
            ? 'grade-A'
            : cur.status === 'correct_with_hint'
              ? 'grade-B'
              : 'grade-C';
        const statusText =
          cur.status === 'correct'
            ? '✓ 獨立完成'
            : cur.status === 'correct_with_hint'
              ? '使用提示完成'
              : cur.status === 'wrong'
                ? '✗ 答錯了'
                : '− 已跳過';
        const isLast = state.currentIndex + 1 >= state.total;
        this.playtestResultEl.classList.remove('hidden');
        this.playtestResultEl.innerHTML = `
          <div class="info-header">
            <h3>${cur.missionId} · ${cur.name}</h3>
            <span class="grade-pill ${badgeClass}">${statusText}</span>
          </div>
          ${
            cur.guessedBuildingName
              ? `<div class="info-meta">你選的位置：${cur.guessedBuildingName} ${cur.guessedFloor ?? ''}（${cur.elapsedSec.toFixed(1)}s · ${cur.pathLengthM.toFixed(0)}m${cur.usedHint ? ' · 用過提示' : ''}）</div>`
              : `<div class="info-meta">已跳過（${cur.elapsedSec.toFixed(1)}s · ${cur.pathLengthM.toFixed(0)}m）</div>`
          }
          <div class="info-floors">
            <div><strong>正確位置</strong>：${cur.answerBuildingName ?? ''} ${cur.answerFloor ?? ''}</div>
            <div>${cur.completionText ?? ''}</div>
          </div>
          <div class="info-actions">
            <button class="hud-btn primary" id="pt-next">${isLast ? '查看最終結果' : '下一題（回第一校門）'}</button>
          </div>
        `;
        this.playtestResultEl.querySelector('#pt-next')!.addEventListener('click', () => {
          this.engine.nextPlaytestMission();
        });
      } else if (!this.answerModalOpen) {
        this.playtestResultEl.classList.add('hidden');
      }

      this.playtestEl.innerHTML = `
        <div class="quest-title">
          <span>任務 · 第 ${state.currentIndex + 1}/${state.total} 題</span>
          <span id="pt-timer">${this.formatTimer(cur?.elapsedSec ?? 0)}</span>
        </div>
        <div class="pt-target">請找到：<strong>${cur?.name ?? '--'}</strong></div>
        <div class="pt-scenario">${cur?.scenario ?? ''}</div>
        ${
          cur?.hintRevealed
            ? `<div class="pt-hint">💡 提示（已紀錄使用提示）：${cur.hint}</div>`
            : ''
        }
        <div class="pt-sub">每題從第一校門出發 · 僅存本機（不含姓名）</div>
        <div class="pt-actions">
          <button class="hud-btn primary pt-btn" id="pt-arrived" ${state.awaitingNext ? 'disabled' : ''}>📍 我到了</button>
          <button class="hud-btn pt-btn" id="pt-hint" ${cur?.hintRevealed || state.awaitingNext ? 'disabled' : ''}>💡 提示</button>
        </div>
        <div class="pt-actions">
          <button class="hud-btn pt-btn" id="pt-skip" ${state.awaitingNext ? 'disabled' : ''}>跳過</button>
          <button class="hud-btn pt-btn" id="pt-cancel">取消</button>
        </div>
      `;
      this.playtestEl.querySelector('#pt-arrived')!.addEventListener('click', () => {
        this.openAnswerModal();
      });
      this.playtestEl.querySelector('#pt-hint')!.addEventListener('click', () => {
        this.engine.revealPlaytestHint();
      });
      this.playtestEl.querySelector('#pt-skip')!.addEventListener('click', () => {
        this.answerModalOpen = false;
        this.engine.skipPlaytestStop();
      });
      this.playtestEl.querySelector('#pt-cancel')!.addEventListener('click', () => {
        this.answerModalOpen = false;
        this.engine.cancelPlaytest();
        this.showToast('已取消試玩驗收');
      });
    } else if (state.finished) {
      const key = `finished:${state.startedAtIso}`;
      if (key === this.renderedPlaytestKey) return;
      this.renderedPlaytestKey = key;
      this.answerModalOpen = false;
      this.questEl.style.display = '';
      this.playtestEl.classList.add('hidden');
      const indep = state.stops.filter((s) => s.independentComplete).length;
      const withHint = state.stops.filter((s) => s.status === 'correct_with_hint').length;
      const totalSec = Math.round(state.stops.reduce((acc, s) => acc + s.elapsedSec, 0) * 10) / 10;
      const passed = indep >= Math.min(4, state.total);
      this.playtestResultEl.classList.remove('hidden');
      this.playtestResultEl.innerHTML = `
        <div class="info-header">
          <h3>試玩驗收：獨立完成 ${indep}/${state.total}</h3>
          <span class="grade-pill ${passed ? 'grade-A' : 'grade-B'}">${passed ? '達標（≥4/5）' : '再練習'}</span>
        </div>
        <div class="info-meta">用提示完成 ${withHint} 題 · 總耗時 ${totalSec} 秒 · 紀錄僅存本機裝置，未收集姓名或個資。</div>
        <div class="pt-table">
          ${state.stops
            .map((s) => {
              const label =
                s.status === 'correct'
                  ? '✓ 獨立'
                  : s.status === 'correct_with_hint'
                    ? '提示✓'
                    : s.status === 'wrong'
                      ? '✗ 答錯'
                      : '− 跳過';
              const guess = s.guessedBuildingName ? `${s.guessedBuildingName} ${s.guessedFloor ?? ''}` : '—';
              return `
              <div class="pt-row-mission">
                <div><strong>${s.missionId} ${s.name}</strong> <span class="pt-row-meta">(${s.elapsedSec.toFixed(1)}s · ${s.pathLengthM.toFixed(0)}m)</span></div>
                <span class="pt-row-status">${label}</span>
                <div class="pt-row-sub">你選：${guess} ｜ 正解：${s.answerBuildingName ?? ''} ${s.answerFloor ?? ''}</div>
              </div>`;
            })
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
      this.renderedPlaytestKey = '';
      this.answerModalOpen = false;
      this.questEl.style.display = '';
      this.playtestEl.classList.add('hidden');
      this.playtestResultEl.classList.add('hidden');
    }
  }

  private downloadPlaytestJson(state: PlaytestState) {
    const payload = {
      schemaVersion: 2,
      anonymous: true,
      layoutVerified: CAMPUS_META.layoutVerified,
      recordedAt: new Date().toISOString(),
      startedAt: state.startedAtIso,
      summary: {
        total: state.total,
        independentComplete: state.stops.filter((s) => s.independentComplete).length,
        correctWithHint: state.stops.filter((s) => s.status === 'correct_with_hint').length,
        wrong: state.stops.filter((s) => s.status === 'wrong').length,
        skipped: state.stops.filter((s) => s.status === 'skipped').length,
        totalElapsedSec: Math.round(state.stops.reduce((a, s) => a + s.elapsedSec, 0) * 10) / 10,
      },
      missions: state.stops.map((s) => ({
        missionId: s.missionId,
        name: s.name,
        status: s.status,
        usedHint: s.usedHint,
        independentComplete: s.independentComplete,
        guessedBuildingId: s.guessedBuildingId,
        guessedFloor: s.guessedFloor,
        answerBuildingId: s.answerBuildingId,
        answerFloor: s.answerFloor,
        elapsedSec: s.elapsedSec,
        pathLengthM: s.pathLengthM,
        pathPoints: s.pathPoints,
      })),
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

  private nearKey = '';

  /** 走近大樓時跳出棟名和這一層有哪些教室，點開看各樓。場景裡不放立牌，免得擋路 */
  private updateNearTip(snap: EngineSnapshot) {
    const tip = this.root.querySelector<HTMLElement>('#near-tip')!;
    const testing = this.latestPlaytest?.active || !!this.root.querySelector('.playtest-result:not(.hidden)');
    const covered = [this.infoCardEl, this.drawerEl].some((e) => !e.classList.contains('hidden'));
    const b = testing || covered ? null : this.engine.detectNearestBuilding(12);
    tip.classList.toggle('hidden', !b);
    if (!b) return;
    const floor = floorAt(b.id, snap.player.y);
    const key = `${b.id}/${floor}`;
    if (key === this.nearKey) return;
    this.nearKey = key;
    const names = roomDirectory(b.id)[floor];
    tip.innerHTML = `<strong>${b.name}</strong> ${floor}<span class="near-rooms">${names ? shortenNames(names.split('、')) : '這一層沒有標示教室'}</span><span class="near-more">看各樓 ›</span>`;
    tip.onclick = () => {
      const dest = this.destinations.find((d) => d.id === b.id);
      if (dest) this.showInfoCard(dest);
    };
  }

  public update(snap: EngineSnapshot) {
    this.challenge.update(snap);
    this.updateNearTip(snap);
    const coord = this.root.querySelector('#coord-readout')!;
    coord.textContent = `${Math.round(snap.player.x)}, ${Math.round(snap.player.z)}`;

    const hintsBtn = this.root.querySelector('#btn-hints') as HTMLButtonElement;
    hintsBtn.textContent = snap.hintsEnabled ? '🙈 關閉提示' : '👁 開啟提示';
    hintsBtn.classList.toggle('muted', !snap.hintsEnabled);

    const guideOff = this.latestPlaytest?.active || !snap.hintsEnabled || !snap.target || snap.target.routeDistance < 1.5;
    for (const id of ['#btn-steps', '#btn-auto']) this.root.querySelector<HTMLElement>(id)!.style.display = guideOff ? 'none' : '';
    this.root.querySelector('#btn-auto')!.textContent = snap.autoWalking ? '⏸ 停下' : '🚶 帶我走';
    if (this.latestPlaytest?.active) {
      const cur = this.latestPlaytest.stops[this.latestPlaytest.currentIndex];
      this.navBannerEl.style.display = 'flex';
      this.navBannerEl.querySelector('strong')!.textContent = cur?.name ?? '任務中';
      (this.navBannerEl.querySelector('#nav-dist')!).textContent = '找棟別與樓層（提示已關閉）';
      (this.navBannerEl.querySelector('#nav-dot') as HTMLElement).style.visibility = 'hidden';
    } else if (snap.target) {
      this.navBannerEl.style.display = 'flex';
      this.navBannerEl.querySelector('strong')!.textContent = snap.target.name;
      const distEl = this.navBannerEl.querySelector('#nav-dist')!;
      const dotEl = this.navBannerEl.querySelector('#nav-dot') as HTMLElement;
      const here = snap.target.routeDistance < 1.5;
      this.navBannerEl.querySelector('.nav-label')!.textContent = here ? '已抵達：' : '導航中：';
      if (here) {
        distEl.textContent = '';
        dotEl.style.visibility = 'hidden';
      } else if (snap.hintsEnabled) {
        distEl.textContent = [`${Math.round(snap.target.routeDistance)} m`, snap.target.floorHint].filter(Boolean).join(' · ');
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
    const canTp = !this.latestPlaytest?.active && !this.challenge.active;
    const html = `
      <div class="quest-title">
        <span>打卡路線</span>
        <span>${doneCount}/${activeQuestIds.length}</span>
      </div>
      ${activeQuestIds
        .map((id) => {
          const d = this.destinations.find((x) => x.id === id)!;
          const done = snap.questCompletedIds.includes(id);
          return `<div class="quest-item ${done ? 'done' : ''}" data-qid="${id}"><span class="quest-name">${done ? '✓' : '◇'} ${d.name}</span>${canTp && snap.unlockedWaypointIds.includes(id) ? `<button class="quest-tp" data-tp="${id}" title="傳送到${d.name}">✦ 傳送</button>` : ''}</div>`;
        })
        .join('')}
    `;
    this.drawMinimap(snap);
    if (html === this.questHtml) return; // 內容沒變就不重建，按鈕才不會在按下的瞬間被換掉
    this.questHtml = html;
    this.questEl.innerHTML = html;
    this.questEl.querySelectorAll<HTMLElement>('.quest-tp').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.warpTo(el.dataset.tp!);
      });
    });
    this.questEl.querySelectorAll('.quest-item').forEach((el) => {
      el.addEventListener('click', () => {
        this.engine.setTarget(el.getAttribute('data-qid')!);
      });
    });
  }

  /** 傳送轉場：畫面先亮起再淡出，換位置的那一格才不會突兀 */
  private warpTo(id: string) {
    const veil = document.createElement('div');
    veil.className = 'warp-veil';
    document.body.append(veil);
    window.setTimeout(() => {
      const d = this.destinations.find((x) => x.id === id);
      if (this.engine.teleportToWaypoint(id) && d) this.showToast(`✦ 已傳送到${d.name}`);
    }, 260);
    window.setTimeout(() => veil.remove(), 900);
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

    // 傳送錨點：走到過的是藍色，還沒去過的是橘色空心
    for (const wp of this.engine.getWaypoints()) {
      const on = snap.unlockedWaypointIds.includes(wp.id);
      const [x, y, k] = [toX(wp.x), toY(wp.z), 5.5];
      ctx.beginPath();
      ctx.moveTo(x, y - k);
      ctx.lineTo(x + k * 0.75, y);
      ctx.lineTo(x, y + k);
      ctx.lineTo(x - k * 0.75, y);
      ctx.closePath();
      ctx.fillStyle = on ? '#1fb6e8' : '#3b4450';
      ctx.strokeStyle = on ? '#ffffff' : '#ffb84d';
      ctx.lineWidth = 1.5;
      ctx.fill();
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
