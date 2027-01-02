// 不靠導航，直線推著人物上下每一座樓梯間，確認每層都走得到：node tests/stairs.mjs http://localhost:4173/
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright');
const layout = JSON.parse(readFileSync(new URL('../src/data/mingdao-campus.json', import.meta.url)));
const wells = layout.landmarks.filter((l) => l.type === 'stairwell');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
await page.goto(`${process.argv[2] ?? 'http://localhost:4173/'}?test=1`, { timeout: 180000 });
await page.waitForFunction(() => window.__MINGDAO_TEST__, null, { timeout: 60000 });
const failed = await page.evaluate((wells) => {
  const T = window.__MINGDAO_TEST__;
  const bad = [];
  for (const l of wells) {
    const [x0, z0, x1, z1] = l.rect;
    const { o, u } = l.frame ?? { o: [0, 0], u: [1, 0] };
    const P = (x, z) => [o[0] + u[0] * x - u[1] * z, o[1] + u[1] * x + u[0] * z];
    const mid = (x0 + x1) / 2;
    const w = mid - x0 - 0.2;
    const up = mid + 0.12 + w / 2;
    const down = x0 + 0.08 + w / 2;
    const go = (from, to, a, b) => {
      const s = P(a, z1 + 0.5);
      T.look(s[0], from, s[1], 0);
      const q = T.push([P(a, z1 - 0.1), P(a, z0 + 0.8), P(b, z0 + 0.8), P(b, z1 + 0.5)]);
      if (Math.abs(q.y - to) > 0.15) bad.push(`${l.id} ${from.toFixed(1)} → ${to.toFixed(1)}，停在 ${q.y.toFixed(1)}`);
    };
    for (let k = l.base ?? 0; k < l.levels - 1; k++) {
      go(k * l.riseM, (k + 1) * l.riseM, up, down);
      go((k + 1) * l.riseM, k * l.riseM, down, up);
    }
  }
  return bad;
}, wells);
await browser.close();
console.log(failed.length ? failed.join('\n') : `${wells.length} 座樓梯間上下都走得通`);
process.exit(failed.length ? 1 : 0);
