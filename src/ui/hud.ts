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
import { RoomPreviewModal, resolveRoomInterior } from './roomPreview';
import { CampusMiniGames, type MiniGameId } from './minigames';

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

/** 自製統一線條圖示（取代 emoji） */
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  compass: '<circle cx="12" cy="12" r="9"/><polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5"/>',
  flag: '<path d="M5 21V4m0 1h12l-2.5 4.5L17 14H5"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M6.5 6.6C4.4 8 3 10.2 3 12c1.8 4.2 5.4 6.5 9 6.5 1.8 0 3.5-.6 5-1.6M9.9 5.3A9 9 0 0 1 12 5c3.6 0 7.2 2.3 9 7-.5 1.2-1.2 2.3-2 3.2"/>',
  eye: '<path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"/><circle cx="12" cy="12" r="3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  home: '<path d="M3 12l9-8 9 8M5 10.5V20h14v-9.5"/>',
  play: '<polygon points="7,5 19,12 7,19"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  flask: '<path d="M9 3h6M10 3v6l-5 9a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2l-5-9V3"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.5 1 1.3 1 2.1h5c0-.8.3-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  download: '<path d="M12 4v12m0 0-4.5-4.5M12 16l4.5-4.5M5 20h14"/>',
} as const;

function ico(name: keyof typeof ICONS, size = 16): string {
  return `<svg class="hud-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

export class CampusHUD {
  public readonly challenge: WayfindingChallenge;
  private roomPreview!: RoomPreviewModal;
  private miniGames!: CampusMiniGames;
  private activityBtn!: HTMLButtonElement;
  private activeMiniGame: MiniGameId | null = null;
  private root: HTMLElement;
  private engine: CampusEngine;
  private buildTime: string;
  private destinations: DestinationItem[];
  private questHtml = '';
  private questOpen = false;
  private nearExpanded = false;
  private nearTimer = 0;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private drawerEl!: HTMLElement;
  private menuEl!: HTMLElement;
  private destListEl!: HTMLElement;
  private searchInput!: HTMLInputElement;
  private infoCardEl!: HTMLElement;
  private navBannerEl!: HTMLElement;
  private questEl!: HTMLElement;
  private playtestEl!: HTMLElement;
  private playtestResultEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private moveTipEl!: HTMLElement;
  private moveTipDone = false;
  private toastTimer = 0;
  private autoBusy = false;
  private latestPlaytest: PlaytestState | null = null;
  private renderedPlaytestKey = '';
  private answerModalOpen = false;
  private selectedBuildingId = '';
  private selectedFloor = '';

  constructor(root: HTMLElement, engine: CampusEngine, buildTime = '') {
    this.root = root;
    this.engine = engine;
    this.buildTime = buildTime;
    this.destinations = engine.getDestinations();
    this.buildDOM();
    this.challenge = new WayfindingChallenge(root, engine, (msg) => this.showToast(msg));
    this.miniGames = new CampusMiniGames(root, (msg) => this.showToast(msg));
    this.roomPreview = new RoomPreviewModal(root, (g) => {
      this.closeOverlays();
      this.miniGames.open(g);
    });
    this.root.querySelector('#btn-challenge')!.addEventListener('click', () => this.openChallenge());
    this.renderDestList('');
    if (!new URLSearchParams(window.location.search).has('test')) this.showWelcome();
  }

  /** 同一時間最多展開一張卡片：開啟其中一張就收起其餘 */
  private closeOverlays(except?: 'drawer' | 'menu' | 'info' | 'quest' | 'near') {
    if (except !== 'drawer') this.drawerEl.classList.add('hidden');
    if (except !== 'menu') {
      this.menuEl.classList.add('hidden');
      this.root.querySelector('#btn-menu')?.setAttribute('aria-expanded', 'false');
    }
    if (except !== 'info') this.infoCardEl.classList.add('hidden');
    if (except !== 'quest' && this.questOpen) {
      this.questOpen = false;
      this.questEl.classList.remove('expanded');
    }
    if (except !== 'near' && this.nearExpanded) {
      this.nearExpanded = false;
      this.root.querySelector('#near-tip')?.classList.remove('expanded');
    }
    this.syncOverlayState();
  }

  /** 打開任何面板時在 root 標註 hud-overlay-open，方便隱藏手機搖桿提示等輔助氣泡 */
  private syncOverlayState() {
    const anyOpen =
      !this.infoCardEl?.classList.contains('hidden') ||
      !this.drawerEl?.classList.contains('hidden') ||
      !this.menuEl?.classList.contains('hidden');
    this.root.classList.toggle('hud-overlay-open', anyOpen);
  }

  private openChallenge() {
    if (this.latestPlaytest?.active) {
      this.showToast('試玩驗收結束後再玩挑戰');
      return;
    }
    this.closeOverlays();
    this.challenge.openMenu();
  }

  /** 第一次打開的畫面：精簡聚焦於搜尋、探索校園、找路挑戰與常用清單 */
  private showWelcome() {
    const quick = QUICK_PLACES.map(([id, label]) => ({ id, label, dest: this.destinations.find((d) => d.id === id) })).filter((q) => q.dest);
    const el = document.createElement('div');
    el.className = 'welcome';
    el.innerHTML = `
      <div class="welcome-card" role="dialog" aria-labelledby="welcome-title">
        <h1 id="welcome-title">明道城</h1>
        <form class="welcome-search-form" id="welcome-search-form">
          <input type="text" class="welcome-search" id="welcome-search" placeholder="搜尋教室、處室或建築" aria-label="搜尋教室、處室或建築" autocomplete="off" />
          <button type="submit" class="hud-btn welcome-search-btn" aria-label="開始搜尋">${ico('search', 16)}</button>
        </form>
        <div class="welcome-actions">
          <button type="button" class="hud-btn primary welcome-cta" id="welcome-free">探索校園</button>
          <button type="button" class="hud-btn welcome-cta" id="welcome-game">找路挑戰</button>
        </div>
        <div class="welcome-quick" role="list" aria-label="常用地點">
          ${quick.map((q) => `<button type="button" role="listitem" data-id="${q.id}"><strong>${q.label}</strong><span>${q.dest!.floorsLabel ?? ''}</span></button>`).join('')}
        </div>
        <p class="welcome-help">位置為推估，非實測</p>
      </div>`;
    this.root.appendChild(el);
    const close = () => {
      el.remove();
      this.showMoveTipOnce();
    };
    const openSearchWith = (q: string) => {
      close();
      this.closeOverlays('drawer');
      this.drawerEl.classList.remove('hidden');
      this.searchInput.value = q;
      this.renderDestList(q.trim());
      this.searchInput.focus();
    };
    el.querySelector('#welcome-free')!.addEventListener('click', close);
    el.querySelector('#welcome-game')!.addEventListener('click', () => {
      close();
      this.openChallenge();
    });
    const wInput = el.querySelector<HTMLInputElement>('#welcome-search')!;
    wInput.addEventListener('keydown', (e) => e.stopPropagation());
    wInput.addEventListener('keyup', (e) => e.stopPropagation());
    el.querySelector('#welcome-search-form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      openSearchWith(wInput.value);
    });
    el.querySelectorAll<HTMLElement>('.welcome-quick button').forEach((b) =>
      b.addEventListener('click', () => {
        close();
        this.engine.setTarget(b.dataset.id!);
        this.showToast(`已設定目的地：${b.querySelector('strong')!.textContent}`);
      }),
    );
  }

  /** 進場後第一次移動前的短提示，開始移動就自動消失 */
  private showMoveTipOnce() {
    if (this.moveTipDone) return;
    const touch = window.matchMedia('(pointer: coarse)').matches || document.body.classList.contains('touch');
    if (touch) return; // 手機的搖桿旁已經有一個提示，兩個會疊在一起
    this.moveTipEl.textContent = 'WASD 移動 · 拖曳畫面轉向';
    this.moveTipEl.classList.add('show');
    const dismiss = () => {
      if (this.moveTipDone) return;
      this.moveTipDone = true;
      this.moveTipEl.classList.remove('show');
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPtr, true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) dismiss();
    };
    const onPtr = (e: PointerEvent) => {
      if (this.root.querySelector('#joy-pad')?.contains(e.target as Node)) dismiss();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPtr, true);
    window.setTimeout(dismiss, 9000);
  }

  private buildDOM() {
    const spawnLabel = LANDMARKS.find((l) => l.isSpawn)?.name ?? '起點';
    const verText = this.buildTime ? `版本 ${this.buildTime}` : '開發版';
    this.root.innerHTML = `
      <div class="hud-card minimap-wrap">
        <canvas class="minimap-canvas" width="220" height="186" title="點擊搜尋地方"></canvas>
        <div class="minimap-note" title="${CAMPUS_META.layoutNote}">位置依官方地圖推估，非實測</div>
      </div>

      <div class="hud-card quest-card" id="quest-card"></div>
      <div class="hud-card playtest-card hidden" id="playtest-card"></div>
      <div class="hud-card playtest-result hidden" id="playtest-result"></div>

      <div class="top-right">
        <button class="hud-btn primary" id="btn-search" aria-label="找地方">${ico('search', 16)}<span>找地方</span></button>
        <button class="hud-btn icon-pill" id="btn-menu" aria-label="選單" aria-expanded="false" aria-controls="menu-panel">${ico('menu', 18)}<span>選單</span></button>
      </div>

      <div class="hud-card menu-panel hidden" id="menu-panel" role="dialog" aria-label="功能選單">
        <div class="menu-head">
          <span>功能選單</span>
          <span class="menu-coord" id="coord-readout">${Math.round(CAMPUS_META.spawn.x)}, ${Math.round(CAMPUS_META.spawn.z)}</span>
        </div>
        <div class="menu-grid">
          <button class="menu-item" id="btn-challenge">${ico('compass', 16)}<span>找路挑戰</span></button>
          <button class="menu-item" id="btn-playtest">${ico('flask', 16)}<span>試玩驗收</span></button>
          <button class="menu-item" id="btn-hints">${ico('eyeOff', 16)}<span>關閉提示</span></button>
          <button class="menu-item" id="btn-weather" title="切換晴天、陰天、下雨、傍晚">${ico('sun', 16)}<span>晴天</span></button>
          <button class="menu-item" id="btn-gate" title="回到 ${spawnLabel}">${ico('home', 16)}<span>回校門</span></button>
        </div>
        <div class="drawer-gender">
          <span>角色</span>
          <button type="button" class="drawer-gbtn" data-gender="male">${ico('user', 14)} 男同學</button>
          <button type="button" class="drawer-gbtn" data-gender="female">${ico('user', 14)} 女同學</button>
        </div>
        <label class="drawer-opt" title="轉動視角時加上輕微殘影（預設關閉，僅電腦版）">
          <input type="checkbox" id="opt-mblur" />
          <span>動態模糊（預設關閉）</span>
        </label>
        <div class="menu-meta">
          <div class="menu-about-title">關於</div>
          <div>位置依官方地圖推估，非實測</div>
          <div class="menu-controls">WASD 移動 · Shift 衝刺 · Space 跳躍 · 拖曳/Q/E 轉視角 · 滾輪縮放</div>
          <div>${verText} · 人物模型：fang</div>
        </div>
      </div>

      <div class="hud-card drawer hidden" id="search-drawer">
        <div class="drawer-head">
          <input class="search-input" id="search-input" type="text" placeholder="搜尋教室、處室或建築" aria-label="搜尋教室、處室或建築" autocomplete="off" />
          <button type="button" class="hud-btn drawer-close" id="btn-drawer-close" aria-label="關閉搜尋">${ico('close', 16)}</button>
        </div>
        <div class="dest-list" id="dest-list"></div>
      </div>

      <div class="hud-card info-card hidden" id="info-card"></div>

      <button class="hud-card near-tip hidden" id="near-tip"></button>

      <button type="button" class="hud-btn primary activity-btn hidden" id="btn-activity"></button>

      <div class="hud-card move-tip" id="move-tip" role="status" aria-live="polite"></div>

      <div class="hud-card nav-banner" id="nav-banner">
        <span class="dot" id="nav-dot"></span>
        <span class="nav-name"><span class="nav-label">前往：</span><strong>--</strong></span>
        <span id="nav-dist">-- m</span>
        <button type="button" id="btn-auto" class="nav-auto">${ico('play', 14)}<span>帶我走</span></button>
        <button type="button" id="btn-steps">${ico('list', 14)}<span>怎麼走</span></button>
        <button type="button" id="btn-clear-nav">${ico('close', 14)}<span>取消</span></button>
      </div>

      <div class="hud-card toast" id="toast"></div>

      <div class="joy-pad" id="joy-pad">
        <div class="joy-tip" id="joy-tip">按住圓盤往前推，就能走路</div>
        <i style="--a: 0deg"></i><i style="--a: 90deg"></i><i style="--a: 180deg"></i><i style="--a: 270deg"></i>
        <div class="joy-knob" id="joy-knob"></div>
      </div>
    `;

    this.minimapCanvas = this.root.querySelector('.minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.drawerEl = this.root.querySelector('#search-drawer')!;
    this.menuEl = this.root.querySelector('#menu-panel')!;
    this.destListEl = this.root.querySelector('#dest-list')!;
    this.searchInput = this.root.querySelector('#search-input')!;
    this.infoCardEl = this.root.querySelector('#info-card')!;
    this.navBannerEl = this.root.querySelector('#nav-banner')!;
    this.questEl = this.root.querySelector('#quest-card')!;
    this.playtestEl = this.root.querySelector('#playtest-card')!;
    this.playtestResultEl = this.root.querySelector('#playtest-result')!;
    this.toastEl = this.root.querySelector('#toast')!;
    this.moveTipEl = this.root.querySelector('#move-tip')!;
    this.activityBtn = this.root.querySelector('#btn-activity')!;
    this.activityBtn.addEventListener('click', () => {
      if (!this.activeMiniGame || this.challenge.active || this.latestPlaytest?.active) return;
      this.closeOverlays();
      this.miniGames.open(this.activeMiniGame);
    });

    this.root.querySelector('#btn-search')!.addEventListener('click', () => {
      if (this.latestPlaytest?.active) {
        this.showToast('試玩驗收中已停用搜尋提示');
        return;
      }
      const willOpen = this.drawerEl.classList.contains('hidden');
      this.closeOverlays(willOpen ? 'drawer' : undefined);
      this.drawerEl.classList.toggle('hidden', !willOpen);
      if (willOpen) this.searchInput.focus();
    });
    this.root.querySelector('#btn-drawer-close')!.addEventListener('click', () => {
      this.drawerEl.classList.add('hidden');
    });
    this.root.querySelector('#btn-menu')!.addEventListener('click', (e) => {
      const willOpen = this.menuEl.classList.contains('hidden');
      this.closeOverlays(willOpen ? 'menu' : undefined);
      this.menuEl.classList.toggle('hidden', !willOpen);
      (e.currentTarget as HTMLElement).setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    this.root.querySelector('#btn-weather')!.addEventListener('click', (e) => {
      const all = Object.keys(WEATHER_LABEL) as Weather[];
      const next = all[(all.indexOf(this.engine.getWeather()) + 1) % all.length];
      this.engine.setWeather(next);
      const label = WEATHER_LABEL[next].replace(/^\S+\s*/, '');
      (e.currentTarget as HTMLElement).innerHTML = `${ico('sun', 16)}<span>${label}</span>`;
    });
    this.root.querySelector('#btn-playtest')!.addEventListener('click', () => {
      if (this.latestPlaytest?.active) {
        this.closeOverlays();
        this.engine.finishPlaytestEarly();
        return;
      }
      const ok = this.engine.startPlaytest(5);
      if (ok) {
        this.closeOverlays();
        this.showToast('試玩驗收開始：已關閉提示，請依序走到 5 個目的地');
      }
    });
    this.minimapCanvas.addEventListener('click', () => {
      if (this.challenge.active) return;
      if (this.latestPlaytest?.active) {
        this.showToast('試玩驗收中已停用建築清單');
        return;
      }
      const willOpen = this.drawerEl.classList.contains('hidden');
      this.closeOverlays(willOpen ? 'drawer' : undefined);
      this.drawerEl.classList.toggle('hidden', !willOpen);
      if (willOpen) this.searchInput.focus();
    });
    this.root.querySelector('#btn-gate')!.addEventListener('click', () => {
      const spawnId = LANDMARKS.find((l) => l.isSpawn)?.id ?? this.destinations[0]?.id;
      if (spawnId) this.engine.teleportTo(spawnId);
      this.closeOverlays();
    });
    this.root.querySelector('#btn-hints')!.addEventListener('click', () => {
      if (this.latestPlaytest?.active) {
        this.showToast('試玩驗收期間無法開啟提示');
        return;
      }
      const next = !this.engine.isHintsEnabled();
      this.engine.setHintsEnabled(next);
      this.showToast(next ? '已開啟導航提示' : '已關閉導航提示（記憶找路模式）');
    });
    this.root.querySelector('#btn-auto')!.addEventListener('click', () => {
      this.handleToggleAutoWalk();
    });
    this.root.querySelector('#btn-steps')!.addEventListener('click', () => {
      const showing = !this.infoCardEl.classList.contains('hidden') && this.infoCardEl.querySelector('.route-steps');
      if (showing) this.infoCardEl.classList.add('hidden');
      else this.showSteps();
    });
    this.root.querySelector('#btn-clear-nav')!.addEventListener('click', () => {
      this.engine.setTarget(null);
      this.showToast('已取消導航');
    });
    this.searchInput.addEventListener('keydown', (e) => e.stopPropagation());
    this.searchInput.addEventListener('keyup', (e) => e.stopPropagation());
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

    // 教室與處室排前，但名稱「完全相同」的地點（如弘道 2F「圖書館」）永遠排第一，避免被「汪楊豐圖書館」蓋掉
    const here = this.engine.getSnapshotPublic().player;
    const rooms = searchRooms(query, 12, here);
    if (isToiletQuery(query)) matched.length = 0;
    const merged = [
      ...matched.map((item) => ({ ...item, pri: item.dest.name.toLowerCase() === q ? 0 : item.dest.kind === 'building' ? 2 : 3 })),
      ...rooms.map((dest) => ({ dest, matchedFloors: [] as Array<[string, string]>, hits: true, pri: dest.name.toLowerCase() === q ? 0 : dest.name.toLowerCase().startsWith(q) ? 1 : 2 })),
    ];
    if (q) merged.sort((a, b) => a.pri - b.pri);
    matched.length = 0;
    matched.push(...merged);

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

  /** 防連按切換「帶我走／停止」，並給予明確狀態提示 */
  private handleToggleAutoWalk(fromCard = false) {
    if (this.autoBusy) return;
    this.autoBusy = true;
    window.setTimeout(() => {
      this.autoBusy = false;
    }, 260);
    const wasWalking = this.engine.getSnapshotPublic().autoWalking;
    const ok = this.engine.toggleAutoWalk();
    if (ok) {
      if (!wasWalking) {
        this.closeOverlays();
        this.showToast('開始帶路，移動搖桿或按方向鍵可隨時停止');
      } else {
        this.showToast('已停止帶路');
      }
    } else if (!wasWalking) {
      this.showToast('目前無法自動帶路，請先確認目的地');
    } else if (fromCard) {
      this.infoCardEl.classList.add('hidden');
    }
  }

  public showInfoCard(dest: DestinationItem, arrived = false) {
    if (this.latestPlaytest?.active) {
      this.showToast(`已抵達「${dest.name}」`);
      return;
    }
    this.closeOverlays('info');
    const interior = resolveRoomInterior(dest.name, dest.floorsLabel ?? '');
    const floorsHtml = dest.floorDirectory
      ? Object.entries(dest.floorDirectory)
          .map(([f, desc]) => `<div><strong>${f}</strong>：${desc}</div>`)
          .join('')
      : '';
    this.infoCardEl.innerHTML = `
      <div class="info-header">
        <h3>${arrived ? '已抵達：' : ''}${dest.name}</h3>
        <span class="grade-pill grade-${dest.dataGrade}">外觀資料 ${dest.dataGrade}</span>
      </div>
      <div style="font-size:12px;line-height:1.45">${dest.summary}</div>
      ${floorsHtml ? `<div class="info-floors">${floorsHtml}</div>` : ''}
      ${dest.appearanceNotes && !arrived ? `<div class="info-meta">外觀：${dest.appearanceNotes}</div>` : ''}
      <div class="info-actions">
        <button type="button" class="hud-btn" id="info-close">關閉</button>
        ${interior ? `<button type="button" class="hud-btn" id="info-interior">室內示意</button>` : ''}
        ${
          arrived
            ? `<button type="button" class="hud-btn primary" id="info-next">${ico('search', 14)}<span>找下一個地方</span></button>`
            : `<button type="button" class="hud-btn" id="info-tp">${dest.kind === 'room' ? '從這裡出發' : '傳送至此'}</button>
        <button type="button" class="hud-btn primary" id="info-auto">${ico('play', 14)}<span>帶我走</span></button>`
        }
      </div>
    `;
    this.infoCardEl.classList.toggle('arrived', arrived);
    this.infoCardEl.classList.remove('hidden');
    this.syncOverlayState();
    this.infoCardEl.querySelector('#info-interior')?.addEventListener('click', () => {
      if (!interior) return;
      const snap = this.engine.getSnapshotPublic();
      const canPlayHere = !!interior.minigame && this.isAtMiniGameSpot(snap, interior.minigame);
      this.roomPreview.open(interior, canPlayHere, () => {
        this.engine.setTarget(dest.id);
        this.infoCardEl.classList.add('hidden');
        this.syncOverlayState();
        if (!this.engine.getSnapshotPublic().autoWalking) this.handleToggleAutoWalk(true);
      });
    });
    this.infoCardEl.querySelector('#info-close')!.addEventListener('click', () => {
      this.infoCardEl.classList.add('hidden');
      this.syncOverlayState();
    });
    this.infoCardEl.querySelector('#info-next')?.addEventListener('click', () => {
      this.engine.setTarget(null);
      this.infoCardEl.classList.add('hidden');
      this.root.querySelector<HTMLElement>('#btn-search')?.click();
    });
    this.infoCardEl.querySelector('#info-auto')?.addEventListener('click', () => {
      this.engine.setTarget(dest.id);
      this.infoCardEl.classList.add('hidden'); // 收起卡片，才不會蓋住手機搖桿
      if (!this.engine.getSnapshotPublic().autoWalking) {
        this.handleToggleAutoWalk(true);
      }
    });
    this.infoCardEl.querySelector('#info-tp')?.addEventListener('click', () => {
      this.engine.teleportTo(dest.id);
      if (dest.kind === 'room') {
        this.engine.setTarget(null);
        this.infoCardEl.classList.add('hidden');
        this.showToast(`你在 ${dest.name}（${dest.floorsLabel}）。再搜尋要去的地方，就會從這裡帶路`);
        return;
      }
      this.infoCardEl.classList.add('hidden');
      this.showToast(`已傳送至 ${dest.name}`);
    });
  }

  /** 從目前位置到目的地的文字步驟，方便先記路線或念給別人聽 */
  private showSteps() {
    const steps = this.engine.getRouteSteps();
    if (!steps.length) return;
    this.closeOverlays('info');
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
      playBtn.innerHTML = `${ico('flask', 16)}<span>${state.active ? '結束驗收' : '試玩驗收'}</span>`;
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
            ? `<div class="pt-hint">${ico('bulb', 13)} 提示（已紀錄使用提示）：${cur.hint}</div>`
            : ''
        }
        <div class="pt-sub">每題從第一校門出發 · 僅存本機（不含姓名）</div>
        <div class="pt-actions">
          <button class="hud-btn primary pt-btn" id="pt-arrived" ${state.awaitingNext ? 'disabled' : ''}>${ico('pin', 14)}<span>我到了</span></button>
          <button class="hud-btn pt-btn" id="pt-hint" ${cur?.hintRevealed || state.awaitingNext ? 'disabled' : ''}>${ico('bulb', 14)}<span>提示</span></button>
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
          <button class="hud-btn primary" id="pt-download">${ico('download', 14)}<span>下載紀錄 JSON</span></button>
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
    this.showToast('已下載匿名試玩紀錄（僅存本機）');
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

  /** 走進新的一棟／換樓層時出現約 4 秒再收成小標籤，點開看各樓或詳情 */
  private updateNearTip(snap: EngineSnapshot) {
    const tip = this.root.querySelector<HTMLElement>('#near-tip')!;
    const testing = this.latestPlaytest?.active || !!this.root.querySelector('.playtest-result:not(.hidden)');
    const covered = [this.infoCardEl, this.drawerEl, this.menuEl].some((e) => !e.classList.contains('hidden')) || this.questOpen;
    const b = testing || covered ? null : this.engine.detectNearestBuilding(12);
    tip.classList.toggle('hidden', !b);
    if (!b) {
      this.nearKey = '';
      this.nearExpanded = false;
      tip.classList.remove('expanded');
      window.clearTimeout(this.nearTimer);
      return;
    }
    const floor = floorAt(b.id, snap.player.y);
    const key = `${b.id}/${floor}`;
    if (key === this.nearKey) return;
    this.nearKey = key;
    const names = roomDirectory(b.id)[floor];
    tip.innerHTML = `<div class="near-head"><strong>${b.name}</strong><span>${floor}</span><span class="near-caret">›</span></div><div class="near-body"><span class="near-rooms">${names ? shortenNames(names.split('、')) : '這一層沒有標示教室'}</span><span class="near-more">點一下看各樓</span></div>`;
    this.nearExpanded = true;
    tip.classList.add('expanded');
    window.clearTimeout(this.nearTimer);
    this.nearTimer = window.setTimeout(() => {
      this.nearExpanded = false;
      tip.classList.remove('expanded');
    }, 4000);
    tip.onclick = () => {
      if (!this.nearExpanded) {
        this.closeOverlays('near');
        this.nearExpanded = true;
        tip.classList.add('expanded');
        window.clearTimeout(this.nearTimer);
        this.nearTimer = window.setTimeout(() => {
          this.nearExpanded = false;
          tip.classList.remove('expanded');
        }, 5000);
        return;
      }
      const dest = this.destinations.find((d) => d.id === b.id);
      if (dest) this.showInfoCard(dest);
    };
  }

  /** 嚴格確認玩家目前是否真的站在該小遊戲對應的實際地點與樓層 */
  private isAtMiniGameSpot(snap: EngineSnapshot, game: MiniGameId): boolean {
    const { x, y, z } = snap.player;
    if (game === 'basketball') {
      const onOutdoorCourt = layout.ground.courts.some(
        (c) => c.type.startsWith('bas') && Math.hypot(x - c.center[0], z - c.center[1]) < Math.max(c.lengthM, c.widthM) * 0.52 && y < 2.2,
      );
      const inMinglunCourt = x > 92 && x < 138 && z > 95 && z < 132 && y < 2.2;
      return onOutdoorCourt || inMinglunCourt;
    }
    const b = this.engine.detectNearestBuilding(8);
    if (!b) return false;
    const fl = floorAt(b.id, y);
    const dirText = roomDirectory(b.id)[fl] ?? '';
    if (game === 'lab') return /實驗室|BioLab|地科專業/.test(dirText);
    return /圖書館|閱覽/.test(dirText);
  }

  /** 偵測玩家是否靠近籃球場、實驗室或圖書館，只有真的到達現場才會顯示小遊戲按鈕 */
  private updateActivityPrompt(snap: EngineSnapshot) {
    const blocked =
      this.challenge.active ||
      this.latestPlaytest?.active ||
      this.miniGames.active ||
      [this.infoCardEl, this.drawerEl, this.menuEl].some((e) => !e.classList.contains('hidden'));
    if (blocked) {
      this.activityBtn.classList.add('hidden');
      this.activeMiniGame = null;
      return;
    }
    let game: MiniGameId | null = null;
    let label = '';

    if (this.isAtMiniGameSpot(snap, 'basketball')) {
      game = 'basketball';
      label = '投籃小遊戲';
    } else if (this.isAtMiniGameSpot(snap, 'lab')) {
      game = 'lab';
      label = '實驗室小遊戲';
    } else if (this.isAtMiniGameSpot(snap, 'library')) {
      game = 'library';
      label = '索書小遊戲';
    }

    if (game === this.activeMiniGame && !this.activityBtn.classList.contains('hidden')) return;
    this.activeMiniGame = game;
    this.activityBtn.classList.toggle('hidden', !game);
    if (game) this.activityBtn.innerHTML = `${ico(game === 'basketball' ? 'compass' : game === 'lab' ? 'flask' : 'list', 15)}<span>${label}</span>`;
  }

  public update(snap: EngineSnapshot) {
    this.challenge.update(snap);
    this.updateNearTip(snap);
    this.updateActivityPrompt(snap);
    this.syncOverlayState();
    const coord = this.root.querySelector('#coord-readout')!;
    coord.textContent = `${Math.round(snap.player.x)}, ${Math.round(snap.player.z)}`;

    const hintsBtn = this.root.querySelector('#btn-hints') as HTMLButtonElement;
    hintsBtn.innerHTML = `${ico(snap.hintsEnabled ? 'eyeOff' : 'eye', 16)}<span>${snap.hintsEnabled ? '關閉提示' : '開啟提示'}</span>`;
    hintsBtn.classList.toggle('muted', !snap.hintsEnabled);

    const guideOff = this.latestPlaytest?.active || !snap.hintsEnabled || !snap.target || snap.target.routeDistance < 1.5;
    for (const id of ['#btn-steps', '#btn-auto']) this.root.querySelector<HTMLElement>(id)!.style.display = guideOff ? 'none' : '';
    const autoBtn = this.root.querySelector<HTMLButtonElement>('#btn-auto')!;
    autoBtn.innerHTML = `${ico(snap.autoWalking ? 'pause' : 'play', 14)}<span>${snap.autoWalking ? '停止' : '帶我走'}</span>`;
    autoBtn.setAttribute('aria-pressed', snap.autoWalking ? 'true' : 'false');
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
      this.navBannerEl.querySelector('.nav-label')!.textContent = here ? '已抵達：' : '前往：';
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

    // 打卡清單：預設收成一行進度，點開才展開
    const activeQuestIds = QUEST_ORDER.filter((id) => this.destinations.some((x) => x.id === id));
    const doneCount = activeQuestIds.filter((id) => snap.questCompletedIds.includes(id)).length;
    const canTp = !this.latestPlaytest?.active && !this.challenge.active;
    const html = `
      <button type="button" class="quest-title" id="quest-toggle" aria-expanded="${this.questOpen ? 'true' : 'false'}">
        <span class="quest-label">${ico('flag', 13)} 打卡 ${doneCount}/${activeQuestIds.length}</span>
        <span class="quest-caret">${this.questOpen ? '▾' : '▸'}</span>
      </button>
      <div class="quest-list">
      ${activeQuestIds
        .map((id) => {
          const d = this.destinations.find((x) => x.id === id)!;
          const done = snap.questCompletedIds.includes(id);
          return `<div class="quest-item ${done ? 'done' : ''}" data-qid="${id}"><span class="quest-name">${done ? '✓' : '·'} ${d.name}</span>${canTp && snap.unlockedWaypointIds.includes(id) ? `<button class="quest-tp" data-tp="${id}" title="傳送到${d.name}">傳送</button>` : ''}</div>`;
        })
        .join('')}
      </div>
    `;
    this.drawMinimap(snap);
    if (html === this.questHtml) return; // 內容沒變就不重建，按鈕才不會在按下的瞬間被換掉
    this.questHtml = html;
    this.questEl.innerHTML = html;
    this.questEl.classList.toggle('expanded', this.questOpen);
    this.questEl.querySelector('#quest-toggle')?.addEventListener('click', () => {
      const willOpen = !this.questOpen;
      this.closeOverlays(willOpen ? 'quest' : undefined);
      this.questOpen = willOpen;
      this.questEl.classList.toggle('expanded', willOpen);
      this.questEl.querySelector('#quest-toggle')?.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    this.questEl.querySelectorAll<HTMLElement>('.quest-tp').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closeOverlays();
        this.warpTo(el.dataset.tp!);
      });
    });
    this.questEl.querySelectorAll('.quest-item').forEach((el) => {
      el.addEventListener('click', () => {
        this.closeOverlays();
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
      if (this.engine.teleportToWaypoint(id) && d) this.showToast(`已傳送到${d.name}`);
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
