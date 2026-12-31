import { BUILDINGS } from './campus';
import { MISSIONS } from './missions';
import { ROOMS, getRoomSpot } from './rooms';

/** 找路挑戰的題庫：棟別與樓層來自教室圖與任務資料，沒有另外新增地點 */
export interface Question {
  id: string;
  name: string;
  /** 例如「明道樓 1F」 */
  where: string;
  scenario?: string;
}

export type LevelId = 'office' | 'class' | 'all';

export interface Level {
  id: LevelId;
  name: string;
  about: string;
  /** 題目直接寫出棟別與樓層 */
  showWhere: boolean;
}

export const QUESTIONS_PER_ROUND = 5;

export const LEVELS: Level[] = [
  { id: 'office', name: '常用處室', about: '教務處、健康中心這類新生最常去的地方，會告訴你在哪一棟、幾樓', showWhere: true },
  { id: 'class', name: '班級教室', about: '從一間教室走到另一間，會告訴你在哪一棟、幾樓', showWhere: true },
  { id: 'all', name: '全校高手', about: '全校教室與處室都可能出現，只給你名稱', showWhere: false },
];

const buildingName = (id: string) => BUILDINGS.find((b) => b.id === id)?.name ?? '';

export function getPool(level: LevelId): Question[] {
  if (level === 'office') {
    return MISSIONS.map((m) => ({
      id: m.placeId,
      name: m.name,
      where: `${buildingName(m.answer.buildingId)} ${m.answer.floor}`,
      scenario: m.scenario,
    }));
  }
  const count = new Map<string, number>();
  for (const r of ROOMS) count.set(r.name, (count.get(r.name) ?? 0) + 1);
  // 走不到的、同名的都不出題，答案才只有一個
  return ROOMS.filter((r) => getRoomSpot(r.id) && count.get(r.name) === 1 && buildingName(r.buildingId))
    .filter((r) => level === 'all' || /^[國高][一二三]\d+$/.test(r.name))
    .map((r) => ({ id: r.id, name: r.name, where: `${buildingName(r.buildingId)} ${r.floor}` }));
}

/** 抽一輪：上次沒把握的優先（最多兩題），其餘隨機，不重複 */
export function drawRound(level: LevelId, weak: string[], random: () => number = Math.random): Question[] {
  const shuffle = <T>(list: T[]) => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pool = getPool(level);
  const review = shuffle(pool.filter((q) => weak.includes(q.id))).slice(0, 2);
  const rest = shuffle(pool.filter((q) => !review.includes(q))).slice(0, QUESTIONS_PER_ROUND - review.length);
  return shuffle([...review, ...rest]);
}
