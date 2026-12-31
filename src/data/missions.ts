/**
 * 10 個找路任務，內容來自 docs/content/wayfinding_missions.md（ChatGPT），
 * 棟別與樓層已和 places.ts、學校兩份圖面核對。
 *
 * 規則：隨機抽 5 題，每題都從 MISSION_START_ID 重新出發；
 * 走到正確建築「而且」選對樓層才算完成，用過提示就不算獨立完成。
 * 任務進行中只能顯示 name、scenario，以及玩家要求時的 hint；
 * answer 與 completion 含棟別和樓層，結束該題後才能顯示。
 */
export interface MissionDef {
  id: string;
  /** getAllDestinations() 的 id，可直接給 setTarget() */
  placeId: string;
  name: string;
  scenario: string;
  hint: string;
  answer: { buildingId: string; floor: string };
  completion: string;
}

export const MISSION_START_ID = 'main-gate';
export const MISSIONS_PER_RUN = 5;

/** 每題都給同一組選項，避免從選項猜出是哪一棟 */
export const FLOOR_CHOICES = ['B2', 'B1', '1F', '2F', '3F', '4F', '5F', '6F', '7F', '8F', '9F', '10F'];

export const MISSIONS: MissionDef[] = [
  {
    id: 'M01',
    placeId: 'place-02',
    name: '教務處',
    scenario: '開學後想確認選課、課表或課程相關問題。',
    hint: '這個窗口處理課程與學習行政，不是負責日常校園活動的地方。',
    answer: { buildingId: 'mingdao-building', floor: '1F' },
    completion: '找到教務處！它位於明道樓1F，和樓上的學務處、總務處分開。',
  },
  {
    id: 'M02',
    placeId: 'place-04',
    name: '學務處',
    scenario: '班上準備參加校內活動，需要先了解申請相關事宜。',
    hint: '留意處理學生生活與活動的行政服務，而不是課程安排。',
    answer: { buildingId: 'mingdao-building', floor: '2F' },
    completion: '學務處在明道樓2F。請記住它與1樓教務處的樓層差別。',
  },
  {
    id: 'M03',
    placeId: 'place-06',
    name: '總務處',
    scenario: '你想反映教學空間的設備或總務相關問題。',
    hint: '尋找校務設施與行政支援的窗口，不是借書或輔導的地方。',
    answer: { buildingId: 'mingdao-building', floor: '3F' },
    completion: '總務處位於明道樓3F；涉及設備的實際通報仍依學校規定。',
  },
  {
    id: 'M04',
    placeId: 'place-24',
    name: '健康中心',
    scenario: '課間身體不舒服，想知道可以去哪裡求助。',
    hint: '尋找與健康照護有關的服務位置；不要把它和心理輔導混為一談。',
    answer: { buildingId: 'mingren-building', floor: '1F' },
    completion: '健康中心在明仁樓1F。真實身體不舒服時，告知老師並依校方指示求助。',
  },
  {
    id: 'M05',
    placeId: 'place-26',
    name: '輔導處',
    scenario: '最近學習壓力大，想知道校內哪裡可以尋求輔導資源。',
    hint: '找提供生涯、學習或情緒支持的相關服務據點，不是一般醫護服務。',
    answer: { buildingId: 'mingren-building', floor: '2F' },
    completion: '輔導處位於明仁樓2F。與1樓健康中心是不同的服務空間。',
  },
  {
    id: 'M06',
    placeId: 'place-35',
    name: '圖書館',
    scenario: '報告需要查資料，你想找一般校園圖書館。',
    hint: '先辨識具有一般圖書與閱覽服務的場所；別把它和國際部的另一座圖書館混淆。',
    answer: { buildingId: 'hongdao-building', floor: '2F' },
    completion: '一般圖書館為弘道樓2F；明遠樓10F另有汪楊豐圖書館，兩者不是同一地點。',
  },
  {
    id: 'M07',
    placeId: 'place-46',
    name: '學生餐廳',
    scenario: '午餐時間到了，你想認得學生用餐區的位置。',
    hint: '看清樓層標示，這個用餐空間不是商店街。',
    answer: { buildingId: 'mingjin-building', floor: 'B1' },
    completion: '學生餐廳位於明謹樓B1。注意B1代表地下一樓，蠡海樓的商店街是另一處。',
  },
  {
    id: 'M08',
    placeId: 'place-49',
    name: '室內溫水游泳池',
    scenario: '下一節是游泳相關課程，先在遊戲中確認設施所在位置。',
    hint: '這是一項室內水上運動設施，不是露天操場或一般球場。',
    answer: { buildingId: 'mingyuan-building', floor: 'B1' },
    completion: '室內溫水游泳池位於明遠樓B1。實際進入須遵守課程與場館規定。',
  },
  {
    id: 'M09',
    placeId: 'place-60',
    name: '體育科辦公室',
    scenario: '你想詢問體育課活動，練習辨識體育老師所在的辦公室。',
    hint: '辨認老師辦公室，不要只找到大禮堂或運動場。',
    answer: { buildingId: 'mingheng-building', floor: '3F' },
    completion: '體育科辦公室位於明衡樓3F，與同樓層Mingdao Gym不同空間，也不是明倫堂。',
  },
  {
    id: 'M10',
    placeId: 'place-20',
    name: '技高部辦公室',
    scenario: '你就讀技術高中部，想了解可以在哪個行政窗口詢問學部相關事宜。',
    hint: '留意專門服務技術高中學生的學部行政窗口，不是全校教務窗口。',
    answer: { buildingId: 'shuzhi-building', floor: '3F' },
    completion: '技高部辦公室在輸智樓3F，包含技術高中部的行政與導師辦公室。',
  },
];

/** 不重複抽題 */
export function drawMissions(count = MISSIONS_PER_RUN): MissionDef[] {
  const pool = [...MISSIONS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

export function isMissionCorrect(mission: MissionDef, buildingId: string, floor: string): boolean {
  return mission.answer.buildingId === buildingId && mission.answer.floor === floor;
}
