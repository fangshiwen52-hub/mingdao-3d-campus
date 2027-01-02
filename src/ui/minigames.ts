// 校園定點小遊戲：籃球場投籃挑戰、實驗室酸鹼／沉澱調配、圖書館索書分類。
// 採純 Canvas 2D／DOM 互動（60 FPS、零額外 WebGL Draw Call、電腦與手機皆順暢可玩）。

export type MiniGameId = 'basketball' | 'lab' | 'library';

const BEST_BASKET_KEY = 'mingdao-basket-best-v1';
const BEST_LAB_KEY = 'mingdao-lab-best-v1';

interface LabTask {
  title: string;
  prompt: string;
  mode: 'ph' | 'precip';
  startPh?: number;
  targetMin?: number;
  targetMax?: number;
  indicator?: 'btb' | 'ph';
  answer?: string;
  options?: Array<{ id: string; label: string; color: string }>;
  explain: string;
}

const LAB_TASKS: LabTask[] = [
  {
    title: '實驗 1：BTB 酸鹼中和',
    prompt: '燒瓶內是偏黃色的稀鹽酸（pH 3.0）。請滴入 NaOH 將溶液精準調成綠色中性（pH 6.6–7.4）！',
    mode: 'ph',
    startPh: 3.0,
    targetMin: 6.6,
    targetMax: 7.4,
    indicator: 'btb',
    explain: 'HCl + NaOH → NaCl + H₂O；BTB 在 pH 6.6–7.4 呈現中性綠色。',
  },
  {
    title: '實驗 2：酚酞鹼性顯色',
    prompt: '無色溶液（pH 6.0）滴入了酚酞指示劑。請調至淡粉紅色弱鹼（pH 8.4–10.0）！',
    mode: 'ph',
    startPh: 6.0,
    targetMin: 8.4,
    targetMax: 10.0,
    indicator: 'ph',
    explain: '酚酞在酸性與中性無色，pH > 8.2 轉為淡粉紅，過鹼則深紅。',
  },
  {
    title: '實驗 3：硫酸銅沈澱反應',
    prompt: '燒瓶中裝有天藍色硫酸銅（CuSO₄）溶液，加入哪一種試劑會產生「藍色膠狀沈澱」？',
    mode: 'precip',
    options: [
      { id: 'naoh', label: '氫氧化鈉 NaOH', color: '#38bdf8' },
      { id: 'nacl', label: '氯化鈉 NaCl', color: '#94a3b8' },
      { id: 'sugar', label: '蔗糖水', color: '#cbd5e1' },
    ],
    answer: 'naoh',
    explain: 'Cu²⁺ + 2OH⁻ → Cu(OH)₂↓（天藍色膠狀氫氧化銅沉澱）。',
  },
  {
    title: '實驗 4：雨水分類檢測',
    prompt: '操場剛接到的雨水樣本滴入 BTB 後變成淺黃色（pH 4.8）。請問屬於哪一種？',
    mode: 'precip',
    options: [
      { id: 'acid', label: '偏酸性（酸雨）', color: '#eab308' },
      { id: 'neutral', label: '中性水', color: '#22c55e' },
      { id: 'base', label: '偏鹼性', color: '#3b82f6' },
    ],
    answer: 'acid',
    explain: '正常雨水因溶解 CO₂ 約 pH 5.6；pH < 5.0 屬酸雨，BTB 呈黃色。',
  },
];

const LIBRARY_BOOKS: Array<{ title: string; code: string; ans: string }> = [
  { title: '百科全書與圖書資訊導論', code: '000', ans: '000' },
  { title: '普通物理與天文觀測入門', code: '300', ans: '300' },
  { title: '臺灣教育與社會議題選讀', code: '500', ans: '500' },
  { title: '世界地理與古文明探索', code: '700', ans: '700' },
  { title: '現代散文與古典詩詞賞析', code: '800', ans: '800' },
];

const SHELVES = [
  ['000', '總類'],
  ['300', '科學'],
  ['500', '社會'],
  ['700', '史地'],
  ['800', '語文'],
];

function phColor(ph: number, ind: 'btb' | 'ph'): string {
  if (ind === 'btb') {
    if (ph < 6.2) return '#eab308';
    if (ph < 6.6) return '#a3e635';
    if (ph <= 7.4) return '#22c55e';
    if (ph <= 8.0) return '#06b6d4';
    return '#2563eb';
  }
  if (ph < 8.1) return 'rgba(226,232,240,0.55)';
  if (ph <= 10.0) return '#f472b6';
  return '#db2777';
}

export class CampusMiniGames {
  private modal: HTMLElement;
  private raf = 0;
  private cleanupFn: (() => void) | null = null;
  public active = false;

  constructor(root: HTMLElement, private toast: (msg: string) => void) {
    this.modal = document.createElement('div');
    this.modal.className = 'welcome minigame-modal hidden';
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });
    root.appendChild(this.modal);
  }

  public open(game: MiniGameId) {
    this.close();
    this.active = true;
    this.modal.classList.remove('hidden');
    if (game === 'basketball') this.mountBasketball();
    else if (game === 'lab') this.mountLab();
    else this.mountLibrary();
  }

  public close() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.cleanupFn?.();
    this.cleanupFn = null;
    this.active = false;
    this.modal.classList.add('hidden');
    this.modal.replaceChildren();
  }

  /** 🏀 籃球場投籃挑戰 */
  private mountBasketball() {
    let best = 0;
    try {
      best = Number(localStorage.getItem(BEST_BASKET_KEY) ?? '0') || 0;
    } catch {
      best = 0;
    }
    this.modal.innerHTML = `
      <div class="welcome-card mg-card" role="dialog" aria-modal="true" aria-label="籃球場投籃挑戰">
        <div class="rp-head">
          <div>
            <h2>籃球場投籃挑戰</h2>
            <div class="rp-sub">對準綠色甜區出手（點擊按鈕或按空白鍵）</div>
          </div>
          <button type="button" class="hud-btn rp-close" id="mg-close">離開</button>
        </div>
        <div class="mg-stats">
          <span>得分 <strong id="bk-score">0</strong></span>
          <span>連進 <strong id="bk-streak">0</strong></span>
          <span>時間 <strong id="bk-time">45</strong>s</span>
          <span>最高 <strong id="bk-best">${best}</strong></span>
        </div>
        <canvas class="mg-canvas" id="bk-canvas" width="560" height="320"></canvas>
        <div class="mg-foot">
          <span class="mg-feedback" id="bk-msg">準備出手！</span>
          <button type="button" class="hud-btn primary mg-shoot" id="bk-shoot">投籃</button>
        </div>
      </div>`;

    const canvas = this.modal.querySelector<HTMLCanvasElement>('#bk-canvas')!;
    const ctx = canvas.getContext('2d')!;
    const scoreEl = this.modal.querySelector('#bk-score')!;
    const streakEl = this.modal.querySelector('#bk-streak')!;
    const timeEl = this.modal.querySelector('#bk-time')!;
    const bestEl = this.modal.querySelector('#bk-best')!;
    const msgEl = this.modal.querySelector('#bk-msg')!;
    const shootBtn = this.modal.querySelector<HTMLButtonElement>('#bk-shoot')!;

    let score = 0;
    let streak = 0;
    let timeLeft = 45;
    let lastTs = performance.now();
    let meter = 0;
    let meterDir = 1;
    let state: 'aim' | 'fly' | 'done' = 'aim';
    let ball = { x: 112, y: 242, vx: 0, vy: 0, r: 16 };
    let scoredThisShot = false;
    let netSwing = 0;
    let pop = '';
    let popT = 0;
    const hoop = { x: 452, y: 126, rimL: 430, rimR: 474 };

    const resetBall = () => {
      ball = { x: 112, y: 242, vx: 0, vy: 0, r: 16 };
      scoredThisShot = false;
      state = 'aim';
    };

    const shoot = () => {
      if (state === 'done') {
        score = 0;
        streak = 0;
        timeLeft = 45;
        scoreEl.textContent = '0';
        streakEl.textContent = '0';
        msgEl.textContent = '重新開始，加油！';
        shootBtn.textContent = '投籃';
        resetBall();
        return;
      }
      if (state !== 'aim') return;
      state = 'fly';
      // 0.5 為完美空心區；偏左太短、偏右太遠打板
      const err = meter - 0.5;
      ball.vx = 355 + err * 240;
      ball.vy = -495 - err * 120;
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        shoot();
      }
    };
    window.addEventListener('keydown', onKey);
    this.modal.querySelector('#mg-close')!.addEventListener('click', () => this.close());
    shootBtn.addEventListener('click', shoot);
    canvas.addEventListener('click', shoot);
    this.cleanupFn = () => window.removeEventListener('keydown', onKey);

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (state !== 'done') {
        timeLeft = Math.max(0, timeLeft - dt);
        timeEl.textContent = String(Math.ceil(timeLeft));
        if (timeLeft <= 0 && state === 'aim') {
          state = 'done';
          shootBtn.textContent = '再玩一局';
          msgEl.textContent = `時間到！共得 ${score} 分`;
          if (score > best) {
            best = score;
            bestEl.textContent = String(best);
            try {
              localStorage.setItem(BEST_BASKET_KEY, String(best));
            } catch {
              // ignore
            }
            this.toast(`投籃新紀錄：${best} 分`);
          }
        }
      }

      if (state === 'aim') {
        meter += meterDir * dt * 1.15;
        if (meter >= 1) {
          meter = 1;
          meterDir = -1;
        } else if (meter <= 0) {
          meter = 0;
          meterDir = 1;
        }
      } else if (state === 'fly') {
        ball.vy += 680 * dt;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;

        // 籃板反彈
        if (ball.x + ball.r > 488 && ball.y > 72 && ball.y < 150 && ball.vx > 0) {
          ball.x = 488 - ball.r;
          ball.vx *= -0.52;
        }
        // 進球偵測：球心由上往下穿過籃框
        if (
          !scoredThisShot &&
          ball.vy > 0 &&
          ball.y >= hoop.y - 6 &&
          ball.y <= hoop.y + 18 &&
          ball.x > hoop.rimL + 4 &&
          ball.x < hoop.rimR - 4
        ) {
          scoredThisShot = true;
          streak++;
          const swish = Math.abs(meter - 0.5) < 0.08;
          const pts = (swish ? 3 : 2) + (streak >= 3 ? 1 : 0);
          score += pts;
          scoreEl.textContent = String(score);
          streakEl.textContent = String(streak);
          netSwing = 1;
          pop = swish ? `空心 +${pts}` : `命中 +${pts}`;
          popT = 1;
          msgEl.textContent = streak >= 3 ? `連進 ${streak} 球！手感超燙` : pop;
        }
        if (ball.y > 320 || ball.x > 580 || ball.x < -30) {
          if (!scoredThisShot) {
            streak = 0;
            streakEl.textContent = '0';
            msgEl.textContent = meter < 0.42 ? '力道偏小，再抓甜區！' : meter > 0.58 ? '力道偏大，稍早出手！' : '差一點！';
          }
          resetBall();
        }
      }
      netSwing = Math.max(0, netSwing - dt * 2.2);
      popT = Math.max(0, popT - dt * 1.1);

      // 繪製球場與籃框
      const sky = ctx.createLinearGradient(0, 0, 0, 260);
      sky.addColorStop(0, '#c7e2f8');
      sky.addColorStop(1, '#eaf3fb');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 560, 260);
      // 地板（明倫堂木地板暖調＋藍界線）
      ctx.fillStyle = '#d4a62f';
      ctx.fillRect(0, 256, 560, 64);
      ctx.fillStyle = '#1b50a8';
      ctx.fillRect(0, 256, 560, 8);
      // 籃球柱與籃板
      ctx.fillStyle = '#1f4e8c';
      ctx.fillRect(496, 112, 16, 148);
      ctx.fillRect(472, 118, 28, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(488, 70, 8, 76);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.strokeRect(484, 104, 4, 24);
      // 籃網
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 2;
      const sway = Math.sin(now / 70) * netSwing * 10;
      for (let i = 0; i <= 4; i++) {
        const tx = hoop.rimL + i * 11;
        ctx.beginPath();
        ctx.moveTo(tx, hoop.y + 3);
        ctx.lineTo(tx * 0.65 + hoop.x * 0.35 + sway, hoop.y + 36);
        ctx.stroke();
      }
      // 籃框
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(hoop.rimL, hoop.y);
      ctx.lineTo(hoop.rimR, hoop.y);
      ctx.stroke();
      // 預期拋物線虛線提示（只在瞄準時）
      if (state === 'aim') {
        const err = meter - 0.5;
        const pvx = 355 + err * 240;
        const pvy = -495 - err * 120;
        ctx.fillStyle = 'rgba(20, 36, 60, 0.25)';
        for (let k = 1; k <= 6; k++) {
          const tt = k * 0.085;
          ctx.beginPath();
          ctx.arc(ball.x + pvx * tt, ball.y + pvy * tt + 340 * tt * tt, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // 籃球
      ctx.fillStyle = '#e86c1c';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5a2606';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ball.x - ball.r, ball.y);
      ctx.lineTo(ball.x + ball.r, ball.y);
      ctx.stroke();
      // 力道甜區條
      const mx = 42;
      const my = 32;
      const mw = 210;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(mx - 4, my - 4, mw + 8, 22);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(mx, my, mw, 14);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(mx + mw * 0.41, my, mw * 0.18, 14);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(mx + mw * meter - 3, my - 3, 6, 20);
      // 得分浮字
      if (popT > 0) {
        ctx.fillStyle = `rgba(22, 163, 74, ${popT})`;
        ctx.font = 'bold 26px "Microsoft JhengHei", sans-serif';
        ctx.fillText(pop, 390, 92 - (1 - popT) * 28);
      }

      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** 🧪 實驗室酸鹼與沉澱調配 */
  private mountLab() {
    let idx = 0;
    let score = 0;
    let ph = 3.0;
    let feedback = '';
    let done = false;
    let best = 0;
    try {
      best = Number(localStorage.getItem(BEST_LAB_KEY) ?? '0') || 0;
    } catch {
      best = 0;
    }

    const render = () => {
      if (idx >= LAB_TASKS.length) {
        if (score > best) {
          best = score;
          try {
            localStorage.setItem(BEST_LAB_KEY, String(best));
          } catch {
            // ignore
          }
        }
        this.modal.innerHTML = `
          <div class="welcome-card mg-card" role="dialog" aria-modal="true" aria-label="實驗室小遊戲結果">
            <h2>實驗完成！</h2>
            <p class="mg-summary">本次得分 <strong>${score} / ${LAB_TASKS.length * 100}</strong>（最高 ${best}）</p>
            <div class="rp-actions">
              <button type="button" class="hud-btn primary" id="lb-retry">再做一次</button>
              <button type="button" class="hud-btn" id="mg-close">回到校園</button>
            </div>
          </div>`;
        this.modal.querySelector('#lb-retry')!.addEventListener('click', () => {
          idx = 0;
          score = 0;
          ph = LAB_TASKS[0].startPh ?? 7;
          feedback = '';
          done = false;
          render();
        });
        this.modal.querySelector('#mg-close')!.addEventListener('click', () => this.close());
        return;
      }

      const task = LAB_TASKS[idx];
      const liquid = task.mode === 'ph' ? phColor(ph, task.indicator!) : '#38bdf8';
      this.modal.innerHTML = `
        <div class="welcome-card mg-card" role="dialog" aria-modal="true" aria-label="${task.title}">
          <div class="rp-head">
            <div>
              <h2>${task.title}</h2>
              <div class="rp-sub">第 ${idx + 1}/${LAB_TASKS.length} 題 · 目前得分 ${score}</div>
            </div>
            <button type="button" class="hud-btn rp-close" id="mg-close">離開</button>
          </div>
          <p class="mg-prompt">${task.prompt}</p>
          <div class="lb-bench">
            <div class="lb-flask">
              <div class="lb-neck"></div>
              <div class="lb-body">
                <div class="lb-liquid" style="background:${liquid}"></div>
              </div>
              ${task.mode === 'ph' ? `<div class="lb-ph">pH ${ph.toFixed(1)}</div>` : ''}
            </div>
            <div class="lb-controls">
              ${
                task.mode === 'ph'
                  ? `
                  <button type="button" class="hud-btn" id="lb-acid" ${done ? 'disabled' : ''}>+ HCl 酸液 (-0.6)</button>
                  <button type="button" class="hud-btn" id="lb-base" ${done ? 'disabled' : ''}>+ NaOH 鹼液 (+0.6)</button>
                  <button type="button" class="hud-btn primary" id="lb-check" ${done ? 'disabled' : ''}>確認調配</button>`
                  : task.options!
                      .map(
                        (o) =>
                          `<button type="button" class="hud-btn lb-opt" data-opt="${o.id}" ${done ? 'disabled' : ''}>${o.label}</button>`,
                      )
                      .join('')
              }
            </div>
          </div>
          ${feedback ? `<div class="mg-box">${feedback}</div>` : ''}
          ${done ? `<div class="rp-actions"><button type="button" class="hud-btn primary" id="lb-next">${idx + 1 === LAB_TASKS.length ? '看成績' : '下一題'}</button></div>` : ''}
        </div>`;

      this.modal.querySelector('#mg-close')!.addEventListener('click', () => this.close());
      this.modal.querySelector('#lb-acid')?.addEventListener('click', () => {
        ph = Math.max(1.0, Math.round((ph - 0.6) * 10) / 10);
        render();
      });
      this.modal.querySelector('#lb-base')?.addEventListener('click', () => {
        ph = Math.min(13.0, Math.round((ph + 0.6) * 10) / 10);
        render();
      });
      this.modal.querySelector('#lb-check')?.addEventListener('click', () => {
        const ok = ph >= task.targetMin! && ph <= task.targetMax!;
        if (ok) {
          score += 100;
          feedback = `調配成功！${task.explain}`;
        } else {
          feedback = `目前 pH ${ph.toFixed(1)} 未落在目標區間（${task.targetMin}–${task.targetMax}）。${task.explain}`;
        }
        done = true;
        render();
      });
      this.modal.querySelectorAll<HTMLButtonElement>('.lb-opt').forEach((btn) =>
        btn.addEventListener('click', () => {
          const ok = btn.dataset.opt === task.answer;
          if (ok) {
            score += 100;
            feedback = `答對了！${task.explain}`;
          } else {
            feedback = `不太對喔。${task.explain}`;
          }
          done = true;
          render();
        }),
      );
      this.modal.querySelector('#lb-next')?.addEventListener('click', () => {
        idx++;
        done = false;
        feedback = '';
        ph = LAB_TASKS[idx]?.startPh ?? 7.0;
        render();
      });
    };
    render();
  }

  /** 📚 圖書館快速索書挑戰 */
  private mountLibrary() {
    let idx = 0;
    let score = 0;
    let msg = '';
    const render = () => {
      if (idx >= LIBRARY_BOOKS.length) {
        this.modal.innerHTML = `
          <div class="welcome-card mg-card" role="dialog" aria-modal="true" aria-label="圖書館索書結果">
            <h2>上架完成！</h2>
            <p class="mg-summary">成功歸位 <strong>${score} / ${LIBRARY_BOOKS.length}</strong> 本書</p>
            <div class="rp-actions">
              <button type="button" class="hud-btn primary" id="lib-retry">再玩一次</button>
              <button type="button" class="hud-btn" id="mg-close">回到校園</button>
            </div>
          </div>`;
        this.modal.querySelector('#lib-retry')!.addEventListener('click', () => {
          idx = 0;
          score = 0;
          msg = '';
          render();
        });
        this.modal.querySelector('#mg-close')!.addEventListener('click', () => this.close());
        return;
      }
      const b = LIBRARY_BOOKS[idx];
      this.modal.innerHTML = `
        <div class="welcome-card mg-card" role="dialog" aria-modal="true" aria-label="圖書館索書分類">
          <div class="rp-head">
            <div>
              <h2>圖書館索書分類</h2>
              <div class="rp-sub">第 ${idx + 1}/${LIBRARY_BOOKS.length} 本 · 中文圖書分類法示意</div>
            </div>
            <button type="button" class="hud-btn rp-close" id="mg-close">離開</button>
          </div>
          <div class="mg-box"><strong>《${b.title}》</strong><div class="rp-sub">請選正確的書架大類：</div></div>
          <div class="lib-shelves">
            ${SHELVES.map(([code, label]) => `<button type="button" class="hud-btn lib-btn" data-code="${code}">${code} ${label}</button>`).join('')}
          </div>
          ${msg ? `<div class="rp-sub">${msg}</div>` : ''}
        </div>`;
      this.modal.querySelector('#mg-close')!.addEventListener('click', () => this.close());
      this.modal.querySelectorAll<HTMLButtonElement>('.lib-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          if (btn.dataset.code === b.ans) {
            score++;
            msg = `正確！「${b.title}」屬於 ${b.code} 類。`;
          } else {
            msg = `這本應放在 ${b.code} 類喔。`;
          }
          idx++;
          render();
        }),
      );
    };
    render();
  }
}
