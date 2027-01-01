import { LEVELS, drawRound, type Level, type LevelId, type Question } from '../data/challenge';
import { MISSION_START_ID } from '../data/missions';
import type { CampusEngine, EngineSnapshot } from '../game/engine';

interface Result {
  question: Question;
  stars: number;
  seconds: number;
  walkedM: number;
  shortestM: number;
}

interface Save {
  best: Partial<Record<LevelId, number>>;
  weak: string[];
}

const SAVE_KEY = 'mingdao-challenge-v1';
const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * 找路挑戰：每輪 5 題，自己走到門口就過關，下一題從所在位置接著出發。
 * 沒看提示 3 顆星；看棟別樓層或方向少一顆，看路線再少一顆；跳過是 0 顆。時間只顯示，不扣分。
 */
export class WayfindingChallenge {
  private card: HTMLElement;
  private modal: HTMLElement;
  private level: Level | null = null;
  private queue: Question[] = [];
  private index = 0;
  private results: Result[] = [];
  private hints = 0;
  private hintText = '';
  private walking = false;
  private startedAt = 0;
  private walkedM = 0;
  private shortestM = 0;
  private last: { x: number; z: number } | null = null;
  private latest: EngineSnapshot | null = null;
  private hintsBefore = true;
  private save: Save = { best: {}, weak: [] };

  constructor(
    private root: HTMLElement,
    private engine: CampusEngine,
    private toast: (msg: string) => void,
  ) {
    this.card = document.createElement('div');
    this.card.className = 'hud-card challenge-card hidden';
    this.modal = document.createElement('div');
    this.modal.className = 'welcome challenge-modal hidden';
    root.append(this.card, this.modal);
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
      if (raw && typeof raw.best === 'object' && Array.isArray(raw.weak)) this.save = raw;
    } catch {
      // 無痕模式或被擋住時就不記錄
    }
  }

  get active(): boolean {
    return this.level !== null;
  }

  public openMenu() {
    if (this.active) return;
    this.showModal(`
      <h1 id="challenge-title">找路挑戰</h1>
      <p>一次 5 題，自己走到門口就過關。下一題從你所在的地方接著出發，跟換教室上課一樣。</p>
      <div class="challenge-levels">
        ${LEVELS.map((l) => {
          const best = this.save.best[l.id];
          return `<button data-level="${l.id}"><strong>${l.name}</strong><span>${l.about}</span><em>${best === undefined ? '還沒玩過' : `最高 ${best}／15 顆星`}</em></button>`;
        }).join('')}
      </div>
      <button class="welcome-free" data-act="close">先不玩</button>
      <p class="welcome-help">沒看提示得 3 顆星，每看一次提示少一顆，最少 1 顆。時間不扣分，慢慢走沒關係。</p>`);
    this.modal.querySelectorAll<HTMLElement>('[data-level]').forEach((b) =>
      b.addEventListener('click', () => this.start(b.dataset.level as LevelId)),
    );
    this.on('close', () => this.modal.classList.add('hidden'));
  }

  private start(levelId: LevelId, only?: Question[]) {
    this.level = LEVELS.find((l) => l.id === levelId)!;
    this.queue = only ?? drawRound(levelId, this.save.weak);
    this.index = 0;
    this.results = [];
    this.hintsBefore = this.engine.isHintsEnabled();
    this.root.classList.add('in-challenge');
    this.modal.classList.add('hidden');
    this.engine.teleportTo(MISSION_START_ID);
    this.ask();
  }

  private ask() {
    const q = this.queue[this.index];
    this.hints = 0;
    this.hintText = '';
    this.walkedM = 0;
    this.last = null;
    // 先設目標再關提示，路線距離才會算好
    this.engine.setHintsEnabled(false);
    this.engine.setTarget(q.id);
    this.latest = this.engine.getSnapshotPublic();
    this.shortestM = this.latest.target?.routeDistance ?? 0;
    this.startedAt = performance.now();
    this.walking = true;
    this.renderQuestion();
  }

  private renderQuestion() {
    const q = this.queue[this.index];
    const level = this.level!;
    const nextHint = this.hints >= 2 ? '' : this.hints === 1 ? '💡 顯示路線' : level.showWhere ? '💡 往哪個方向' : '💡 在哪一棟';
    this.card.dataset.goal = q.id;
    this.card.innerHTML = `
      <div class="challenge-top"><span>${level.name}　第 ${this.index + 1}／${this.queue.length} 題</span><span class="challenge-stars">${starText(3 - this.hints)}</span></div>
      <div class="challenge-goal">走到「${q.name}」</div>
      ${level.showWhere ? `<div class="challenge-where">${q.where}</div>` : ''}
      ${q.scenario ? `<div class="challenge-note">${q.scenario}</div>` : ''}
      ${this.hintText ? `<div class="challenge-hint" role="status">${this.hintText}</div>` : ''}
      <div class="challenge-actions">
        <span class="challenge-time">0:00</span>
        ${nextHint ? `<button data-act="hint">${nextHint}</button>` : ''}
        <button data-act="skip">跳過</button>
        <button data-act="quit">結束</button>
      </div>`;
    this.card.classList.remove('hidden');
    this.on('hint', () => this.useHint(), this.card);
    this.on('skip', () => this.finishQuestion(0), this.card);
    this.on('quit', () => (this.results.length ? this.showSummary() : this.quit()), this.card);
    this.tick();
  }

  private useHint() {
    const q = this.queue[this.index];
    this.hints++;
    if (this.hints === 1) {
      const way = this.directionText();
      this.hintText = this.level!.showWhere ? way : `在${q.where}。${way}`;
    } else {
      this.engine.setHintsEnabled(true);
      const steps = this.engine.getRouteSteps();
      this.hintText = `跟著黃色光點走。${steps[0] ?? ''}`;
    }
    this.renderQuestion();
  }

  /** 以人物面向為準的方向，加上要上下幾樓 */
  private directionText(): string {
    const s = this.engine.getSnapshotPublic();
    const goal = this.engine.getTargetPoint();
    if (!goal) return '';
    const dx = goal.x - s.player.x;
    const dz = goal.z - s.player.z;
    const compass = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
    const dir = compass[Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) / 45) % 8];
    const metres = Math.round(Math.hypot(dx, dz) / 10) * 10;
    const up = Math.round((goal.y - s.player.y) / 3.6);
    const floors = up > 0 ? `，要往上 ${up} 層` : up < 0 ? `，要往下 ${-up} 層` : '，在同一層';
    return metres < 10 ? `就在附近${floors}。` : `在你的${dir}邊，直線約 ${metres} 公尺${floors}。小地圖上方是北。`;
  }

  /** 引擎回報抵達；回傳 true 代表由挑戰處理，不必再跳出地點卡片 */
  public handleArrive(id: string): boolean {
    if (!this.active) return false;
    if (this.walking && id === this.queue[this.index].id) this.finishQuestion(3 - this.hints);
    return true;
  }

  private finishQuestion(stars: number) {
    if (!this.walking) return;
    this.walking = false;
    const question = this.queue[this.index];
    this.results.push({
      question,
      stars,
      seconds: (performance.now() - this.startedAt) / 1000,
      walkedM: this.walkedM,
      shortestM: this.shortestM,
    });
    const r = this.results[this.results.length - 1];
    const lastOne = this.index === this.queue.length - 1;
    // 跳過時把正確路線亮出來，還是學得到怎麼走
    this.engine.setHintsEnabled(stars === 0);
    this.card.innerHTML = `
      <div class="challenge-top"><span>${stars ? '找到了' : '先跳過'}</span><span class="challenge-stars">${starText(stars)}</span></div>
      <div class="challenge-goal">${question.name}在${question.where}</div>
      <div class="challenge-note">${
        stars
          ? `走了 ${Math.round(r.walkedM)} 公尺，最短約 ${Math.round(r.shortestM)} 公尺，花了 ${clock(r.seconds)}。`
          : '黃色光點是正確路線，可以先走一次再看下一題。'
      }</div>
      <div class="challenge-actions"><button class="challenge-main" data-act="next">${lastOne ? '看成績' : '下一題'}</button></div>`;
    this.on(
      'next',
      () => {
        if (lastOne) this.showSummary();
        else {
          this.index++;
          this.ask();
        }
      },
      this.card,
    );
  }

  private showSummary() {
    const level = this.level!;
    const total = this.results.reduce((a, r) => a + r.stars, 0);
    const weak = this.results.filter((r) => r.stars < 3).map((r) => r.question);
    const solid = this.results.filter((r) => r.stars === 3).map((r) => r.question.id);
    const full = this.results.length === 5;
    const record = full && total > (this.save.best[level.id] ?? -1);
    if (record) this.save.best[level.id] = total;
    this.save.weak = [...new Set([...this.save.weak.filter((id) => !solid.includes(id)), ...weak.map((q) => q.id)])].slice(-30);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch {
      // 存不了就只留在這次
    }
    const levelId = level.id;
    this.quit();
    this.showModal(`
      <h1 id="challenge-title">${total}／${this.results.length * 3} 顆星${record && total > 0 ? '，新紀錄' : ''}</h1>
      <p>${weak.length ? '下面沒有滿星的地方，再走一次就會記得。' : '全部不用提示就找到，這幾個地方你已經會走了。'}</p>
      <ul class="challenge-list">
        ${this.results
          .map((r) => `<li><span><strong>${r.question.name}</strong>${r.question.where}</span><span class="challenge-stars" aria-label="${r.stars} 顆星">${starText(r.stars)}</span></li>`)
          .join('')}
      </ul>
      <div class="challenge-buttons">
        ${weak.length ? `<button class="challenge-main" data-act="again">再走一次這 ${weak.length} 題</button>` : ''}
        <button data-act="menu">再玩一輪</button>
        <button data-act="close">回到校園</button>
      </div>`);
    this.on('again', () => this.start(levelId, weak));
    this.on('menu', () => this.openMenu());
    this.on('close', () => this.modal.classList.add('hidden'));
  }

  private quit() {
    this.level = null;
    this.walking = false;
    this.card.classList.add('hidden');
    this.card.replaceChildren();
    delete this.card.dataset.goal;
    this.root.classList.remove('in-challenge');
    this.engine.setTarget(null);
    this.engine.setHintsEnabled(this.hintsBefore);
    this.toast('已回到自由逛校園');
  }

  /** 每次引擎更新時累計走的距離與時間 */
  public update(snap: EngineSnapshot) {
    this.latest = snap;
    if (!this.walking) return;
    const { x, z } = snap.player;
    if (this.last) {
      const d = Math.hypot(x - this.last.x, z - this.last.z);
      // 回校門是瞬間移動，不算走路
      if (d < 12) this.walkedM += d;
    }
    this.last = { x, z };
    this.tick();
  }

  private tick() {
    const el = this.card.querySelector('.challenge-time');
    if (el) el.textContent = clock((performance.now() - this.startedAt) / 1000);
  }

  private showModal(html: string) {
    this.modal.innerHTML = `<div class="welcome-card" role="dialog" aria-modal="true" aria-labelledby="challenge-title">${html}</div>`;
    this.modal.classList.remove('hidden');
    this.modal.querySelector<HTMLElement>('button')?.focus();
  }

  private on(act: string, fn: () => void, scope: HTMLElement = this.modal) {
    scope.querySelector(`[data-act="${act}"]`)?.addEventListener('click', fn);
  }
}
