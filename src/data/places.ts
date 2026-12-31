/**
 * 學校 2026-10-01 校園地圖上的 63 個編號地點。
 * 棟別、樓層與中英文名稱抄自地圖圖例，再與「115 學年度教室與空間位置圖」逐項比對（check）。
 * 兩份圖都沒有標出門口，所以抵達點一律是推估，不是實際門口。
 */
export type PlaceCheck =
  /** 兩份圖的棟別與樓層一致 */
  | 'match'
  /** 位置圖用不同名稱，或只列出其中一部分 */
  | 'partial'
  /** 位置圖沒有列出 */
  | 'map-only'
  /** 兩份圖的棟別不同 */
  | 'conflict';

export interface PlaceDef {
  no: number;
  name: string;
  english: string;
  /** campus.ts 的建築 id；中正台不是 12 棟之一，用 'stage' */
  buildingId: string;
  floors: string;
  check: PlaceCheck;
  note?: string;
  keywords?: string[];
  /** 沒填就走到該棟的抵達點 */
  nodeId?: string;
  /**
   * true：不列為導航終點，也不會被試玩抽到。
   * 兩份圖棟別不同的地點與宿舍都屬於這類；改由 campus.ts 的 floorDirectory 顯示說明，搜尋仍找得到。
   */
  infoOnly?: boolean;
}

type Extra = Partial<Pick<PlaceDef, 'check' | 'note' | 'keywords' | 'nodeId' | 'infoOnly'>>;
type Row = [no: number, name: string, english: string, floors: string, extra?: Extra];

const of = (buildingId: string, rows: Row[]): PlaceDef[] =>
  rows.map(([no, name, english, floors, extra]) => ({ no, name, english, buildingId, floors, check: 'match', ...extra }));

export const PLACES: PlaceDef[] = [
  ...of('mingdao-building', [
    [1, '校安中心', 'School Safety Office', '1F'],
    [2, '教務處', 'Academic Affairs Office', '1F'],
    [3, '好客廳', 'Welcome Lounge', '1F', { check: 'conflict', infoOnly: true, note: '平面圖把它畫在輸智大樓、第一校門旁' }],
    [4, '學務處', 'Student Affairs Office', '2F'],
    [5, '資訊中心', 'IT Center', '2F', { check: 'conflict', infoOnly: true, note: '平面圖把它畫在輸智大樓、第一校門旁' }],
    [6, '總務處', 'General Affairs Office', '3F'],
    [7, '承正廳', 'Cheng Zheng Hall', '3F'],
    [8, '生物科技中心', 'Bio Lab', '3F', { keywords: ['BioLab', '生科中心'] }],
    [9, 'TED 講堂', 'TED Hall', '4F', { keywords: ['TED講堂'] }],
    [10, '會計室', 'Accounting Office', '4F'],
    [11, '稽核室', 'Auditing Office', '4F'],
    [12, '董事長室', "Chairman's Office", '5F'],
    [13, '校長室', "Principal's Office", '5F'],
    [14, '人力資源發展處', 'Human Resources Office', '5F', { keywords: ['人資', '人資處'] }],
    [15, '校友會館', 'Alumni Hall', '5F', { keywords: ['校友會'] }],
    [16, '星象館', 'Planetarium', '6F'],
  ]),
  ...of('shuzhi-building', [
    [17, '技職教育中心', 'Vocational Education Center', 'B1', { keywords: ['技職中心'] }],
    [18, '便利商店（輸智樓）', 'Convenient Store', 'B1', { keywords: ['7-11', '超商', '便利商店', '二店', '7-11 二店'] }],
    [19, '創客自造中心', 'Fab Lab 1 & 2', '1F', { keywords: ['FabLab', 'Fab Lab', 'FabLab2'] }],
    [20, '技高部辦公室', 'Vocational High Department Office', '3F', { keywords: ['技術高中部'] }],
  ]),
  ...of('mingzhi-building', [
    [21, '書庫', 'Book Warehouse', '1F', { nodeId: 'ent-mingzhi-southwest' }],
    [22, '器材庫', 'Material Warehouse', '1F', { nodeId: 'ent-mingzhi-southwest' }],
  ]),
  ...of('mingren-building', [
    [23, '聯合服務中心', 'Joint Service Center', '1F', { nodeId: 'ent-mingren-service', keywords: ['聯服中心'] }],
    [24, '健康中心', 'Health Center', '1F', { nodeId: 'ent-mingren-health', keywords: ['保健室'] }],
    [25, '交通組', 'School Bus Office', '1F', { check: 'map-only', keywords: ['校車'] }],
    [26, '輔導處', "Counselors' Office", '2F'],
    [27, '晦光堂', 'Hui Guang Meeting Room', '2F'],
    [28, '國中部辦公室', "Junior High Department & Homeroom Teacher's Office", '2F', { check: 'partial', keywords: ['鐸韻齋', '國中部導師辦公室'], note: '平面圖標示為鐸韻齋（國中部導師辦公室）' }],
    [29, '高中部辦公室', 'Senior High Department Office', '3F'],
  ]),
  ...of('hongdao-building', [
    [30, '明道藝廊', 'Mingdao Gallery', 'B1'],
    [31, '志學齋／閱覽室', 'Study Room', 'B1–4F', { check: 'partial', note: '平面圖列出 B1 志學齋與 1F、2F、4F 閱覽室，3F 未列' }],
    [32, '文化創意處', 'Cultural & Innovative Affairs Division', '1F', { keywords: ['文創處'] }],
    [33, '家長會館', "Parents' Hall", '1F'],
    [34, '明道文教基金會', 'Mingdao Foundation', '1F'],
    [35, '圖書館', 'Library', '2F', { check: 'partial', keywords: ['圖書室'], note: '平面圖在 2F 標示書庫與開架閱覽室' }],
    [36, '現代文學館', 'Modern Literature Hall', '3F'],
    [37, '明志廳', 'Ming-Zhi Hall', '4F'],
    [38, '國學講壇', 'Chinese Literature Hall', '5F'],
    [39, '蘭亭雅集', 'Fine Dining Room', '5F'],
  ]),
  ...of('lihai-building', [
    [40, '未來科技製造所', 'Future Lab', 'B1', { keywords: ['FutureLab', '未來科技製作所'] }],
    [41, '商店街', 'Food Court & Convenient Store', '1F', { keywords: ['美食街', '7-11', '超商', '便利商店', '一店', '福利社'] }],
    [42, '同心沙龍／退休同仁聯誼會', 'Tong Xin Salon', '1F', { check: 'partial', nodeId: 'ent-lihai-east', note: '平面圖只標示同心沙龍（教職員休閒中心），沒有列出退休同仁聯誼會' }],
    [43, '寧固軒／西雅居', 'Creative Romantic Gourmet', '2F'],
    [44, '巧心坊', 'Cocoa Heaven', '3F'],
  ]),
  ...of('mingjiao-building', [[45, '掃具室', 'Cleaning Tool Warehouse', '2F']]),
  ...of('mingjin-building', [
    [46, '學生餐廳', 'Mingdao Cafeteria', 'B1', { keywords: ['學生用餐區', '餐廳', '吃飯'] }],
    [47, '國一導師辦公室', "Junior High Grade 7 Homeroom Teacher's Office", '2F', { keywords: ['國一導師室'] }],
    [48, '外語中心', 'ESL Center', '6F–7F', { check: 'partial', keywords: ['ESL', 'ESL中心'], note: '平面圖在 6F 標示 ESL 外師辦公室，6F 與 7F 是以外國城市命名的教室' }],
  ]),
  ...of('mingyuan-building', [
    [49, '室內溫水游泳池', 'Indoor Swimming Pool', 'B1', { keywords: ['泳池'] }],
    [50, '鐵梅廳', 'Tie-Mei Hall', '1F', { keywords: ['音樂廳'] }],
    [51, '福來廳', 'Fu-Lai Hall', '2F', { keywords: ['集會廳'] }],
    [52, '音樂教室', 'Music Classroom', '3F'],
    [53, '生物實驗室', 'Biology Laboratories', '4F', { check: 'partial', note: '平面圖標示為達爾文、林奈、孟德爾實驗室' }],
    [54, '美術教室／生物化學實驗室', 'Art / Bio-Chem Laboratories', '5F', { keywords: ['生化實驗室'] }],
    [55, '創客中心／表演藝術教室', 'Maker Studio / Performing Art Classroom', '6F', { check: 'partial', note: '平面圖只列出表演藝術教室，沒有創客中心' }],
    [56, '國際部辦公室', 'International Department Office', '9F'],
    [57, '汪楊豐圖書館', 'Pavilion Library', '10F', { keywords: ['國際部圖書館'] }],
  ]),
  ...of('stage', [[58, '體育器材室', 'Sports Equipment Room', '1F', { nodeId: 'ent-stage' }]]),
  ...of('mingheng-building', [
    [59, '物理化學實驗室', 'Physics & Chemistry Laboratories', '1F–2F', { keywords: ['理化實驗室'] }],
    [60, '體育科辦公室', 'PE Office', '3F', { keywords: ['體育教師辦公室', '體育老師辦公室'] }],
    [61, 'Mingdao Gym', 'Mingdao Gym', '3F', { keywords: ['體育館', '明道體育館', '健身房'] }],
    [62, 'Challenge Base', 'Challenge Base', '3F'],
    [63, '學生宿舍', 'Student Dormitories', '4F–5F', { check: 'partial', infoOnly: true, keywords: ['住宿'], note: '平面圖在 3F 側翼也標示學生宿舍' }],
  ]),
];

export const PLACE_CHECK_TEXT: Record<PlaceCheck, string> = {
  match: '兩份學校圖面一致。',
  partial: '',
  'map-only': '只有校園地圖列出，平面圖沒有，樓層未能交叉確認。',
  conflict: '兩份學校圖面的棟別不同，未確認。',
};
