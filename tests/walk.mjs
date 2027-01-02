// 自動走訪：從第一校門走到每個目的地與每間教室，再隨機抽教室到教室，並在樓上走廊推擠檢查會不會掉下去。
// 用法：npm run build && npm run preview -- --port 4179，另開終端機執行 node tests/walk.mjs [網址]
// 需要 Playwright（本專案沒有列為相依套件）：npx playwright install chromium
import { createRequire } from 'node:module';

const require = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:4179/';
const JOBS = Number(process.env.WALK_JOBS ?? 3); // 分成幾份同時跑，每份開自己的瀏覽器

async function run(job) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/googleapis|gstatic/, (r) => r.abort());
  await page.goto(`${url}?test=1`, { timeout: 180000 });
  await page.waitForFunction('window.__MINGDAO_TEST__', null, { timeout: 90000 });
  const report = await page.evaluate(([job, jobs]) => {
    const T = window.__MINGDAO_TEST__;
    const D = window.__MINGDAO_DEBUG__;
    const mine = (_, i) => i % jobs === job;
    const fromGate = (id) => T.teleportTo('main-gate') && T.walkRoute(id, 400).arrived;
    const places = D.listDestinations().filter((d) => d.id !== 'main-gate').filter(mine);
    const all = T.listRooms().filter((r) => r.walkable);
    const rooms = all.filter(mine);
    const pairs = Array.from({ length: 60 }, (_, i) => [all[(i * 37) % all.length], all[(i * 91 + 50) % all.length]]).filter(mine);
    return {
      places: places.length,
      placesFailed: places.filter((d) => !fromGate(d.id)).map((d) => d.name),
      rooms: rooms.length,
      roomsFailed: rooms.filter((r) => !fromGate(r.id)).map((r) => `${r.name} ${r.floor}`),
      pairs: pairs.length,
      pairsFailed: pairs.filter(([a, b]) => !(T.teleportTo(a.id) && T.walkRoute(b.id, 500).arrived)).map(([a, b]) => `${a.name} → ${b.name}`),
      autoFailed: pairs.filter(([a, b]) => !(a.id === b.id || (T.teleportTo(a.id) && T.autoWalk(b.id)))).map(([a, b]) => `${a.name} → ${b.name}`),
      falls: rooms.map((r) => [r.name, T.wander(r.id, 1500)]).filter(([, h]) => h > 0.7).map(([n, h]) => `${n} ${h.toFixed(1)} m`),
    };
  }, [job, JOBS]);
  await browser.close();
  return { ...report, errors };
}

const parts = await Promise.all(Array.from({ length: JOBS }, (_, job) => run(job)));
const report = parts.reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, Array.isArray(a[k]) ? [...a[k], ...b[k]] : a[k] + b[k]])));
console.log(JSON.stringify(report, null, 2));
process.exit(Object.values(report).some((v) => Array.isArray(v) && v.length) ? 1 : 0);
