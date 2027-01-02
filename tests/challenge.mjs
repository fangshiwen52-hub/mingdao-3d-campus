// 找路挑戰：自動玩一輪，核對星星、換題、結算與「再走一次」。
// 用法：npm run build && npm run preview -- --port 4179，另開終端機執行 node tests/challenge.mjs [網址]
// 環境變數：LEVEL=office|class|all、PHONE=1 用手機尺寸、SHOTS=資料夾 會存截圖
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:4179/';
const { LEVEL = 'office', PHONE, SHOTS } = process.env;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(PHONE ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1040, height: 585 }, deviceScaleFactor: SHOTS ? 1 : 0.5 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route(/googleapis|gstatic/, (r) => r.abort());
await page.goto(`${url}?test=1`, { timeout: 180000 });
await page.waitForFunction('window.__MINGDAO_TEST__', null, { timeout: 90000 });
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${PHONE ? 'p' : 'd'}-${LEVEL}-${name}.png` });
const act = (name) => page.click(`.challenge-card [data-act="${name}"]`);
const walk = async () => {
  const id = await page.getAttribute('.challenge-card', 'data-goal');
  assert.ok(await page.evaluate((id) => window.__MINGDAO_TEST__.walkRoute(id, 500).arrived, id), `走不到 ${id}`);
  await page.waitForSelector('[data-act="next"]', { timeout: 20000 });
};

await page.click('#btn-menu');
await page.click('#btn-challenge');
await shot('menu');
await page.click(`[data-level="${LEVEL}"]`);
const asked = [];
for (const [i, hints] of [0, 1, 2, -1, 0].entries()) {
  asked.push(await page.getAttribute('.challenge-card', 'data-goal'));
  if (i === 0) await shot('q');
  for (let h = 0; h < hints; h++) await act('hint');
  if (hints === 1) await shot('hint1');
  if (hints === 2) {
    await page.waitForTimeout(600);
    await shot('hint2');
    assert.equal(await page.locator('.challenge-card [data-act="hint"]').count(), 0, '提示最多兩次');
  }
  const visible = await page.evaluate(() => window.__MINGDAO_DEBUG__.getState().hintsEnabled);
  assert.equal(visible, hints === 2, '只有看了第二個提示才顯示路線');
  if (i === 0) {
    await page.keyboard.down('w');
    await page.waitForTimeout(2500);
    await page.keyboard.up('w');
  }
  if (hints < 0) await act('skip');
  else await walk();
  if (i === 0) {
    assert.match(await page.textContent('.challenge-card .challenge-note'), /走了 [1-9]\d* 公尺/, '有累計走的距離');
    await shot('found');
  }
  await act('next');
}
assert.equal(new Set(asked).size, 5, '五題不重複');
await page.waitForSelector('.challenge-list');
await shot('end');
assert.match(await page.textContent('#challenge-title'), /^9／15/);
await page.click('.challenge-modal [data-act="again"]');
assert.match(await page.textContent('.challenge-top'), /1／3/, '只重走沒滿星的三題');
await act('quit');
const after = await page.evaluate(() => window.__MINGDAO_DEBUG__.getState());
assert.ok(after.hintsEnabled && !after.target, '結束後恢復提示、清掉目標');
assert.deepEqual(errors, []);
await browser.close();
console.log(`${LEVEL}${PHONE ? '（手機）' : ''} 通過`);
