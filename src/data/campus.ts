import layout from './mingdao-campus.json';
import { PLACES, PLACE_CHECK_TEXT } from './places';
import { ROOMS, getRoom, getRoomSpot, roomDirectory } from './rooms';

export type DataGrade = 'A' | 'B' | 'C';

export interface BuildingDef {
  id: string;
  name: string;
  shortName: string;
  /** 對應 mingdao-campus.json 的 buildings[].id */
  layoutId: string;
  dataGrade: DataGrade;
  floorsAbove: number;
  floorsBelow: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  primaryColor: string;
  accentColor: string;
  signColor: string;
  entranceNodeId: string;
  summary: string;
  keywords: string[];
  floorDirectory: Record<string, string>;
  appearanceNotes: string;
  missingAngles: string[];
  rooftopFeature?: string;
  isQuestStop?: boolean;
  questHint?: string;
}

export interface LandmarkDef {
  id: string;
  name: string;
  dataGrade: DataGrade;
  x: number;
  z: number;
  entranceNodeId: string;
  summary: string;
  keywords: string[];
  isSpawn?: boolean;
  isQuestStop?: boolean;
  questHint?: string;
}

export interface NavNode {
  id: string;
  x: number;
  z: number;
  label?: string;
}

export const CAMPUS_META = {
  name: '臺中市私立明道高級中學',
  address: '414 臺中市烏日區中山路一段497號',
  layoutVerified: false,
  layoutNote:
    '建築位置由學校 2026-10-01 校園地圖向量圖推估，比例以校地 7.66 公頃換算、並與 OpenStreetMap 衛星描繪輪廓核對（相差約 0.7%），不是現場實測；樓層依 115 學年度教室與空間位置圖。',
  bounds: { minX: -246, maxX: 209, minZ: -65, maxZ: 303 },
  // 第一校門在校園北側的中山路，面向南方（+Z）走進校園
  spawn: { x: 0.6, z: -24.7, facingRad: Math.PI },
};

/** 位置與尺寸一律取自 mingdao-campus.json，這裡只放導覽文字。 */
function placement(layoutId: string) {
  const b = layout.buildings.find((x) => x.id === layoutId);
  if (!b) throw new Error(`mingdao-campus.json 找不到建築 ${layoutId}`);
  return {
    layoutId,
    x: b.geometry.center.x,
    z: b.geometry.center.z,
    width: b.geometry.widthM,
    depth: b.geometry.depthM,
    height: b.geometry.heightM,
  };
}

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'mingdao-building',
    name: '明道樓',
    shortName: '明道樓',
    dataGrade: 'A',
    floorsAbove: 6,
    floorsBelow: 1,
    ...placement('mingdao'),
    primaryColor: '#f2f0ea',
    accentColor: '#3c5369',
    signColor: '#b9342c',
    entranceNodeId: 'ent-mingdao',
    summary: '校園核心行政與高中部大樓，特色為白色曲線陽台、開放底層與屋頂星象館。',
    keywords: ['行政', '校長室', '教務處', '學務處', '總務處', 'TED', '講堂', '星象館', '好客廳', '校友會館', '生物科技', '機房', '校安中心', '世界之窗', '資訊中心', '領航教室', '承正廳', '生物科技中心', 'TED 講堂', '會計室', '稽核室', '董事長室', '人力資源發展處', '露臺'],
    floorDirectory: {
      ...roomDirectory('mingdao-building'),
      '未確認': '好客廳、資訊中心（校園地圖寫在明道樓 1F、2F，教室圖畫在輸智大樓，待學校確認）',
    },
    appearanceNotes: '白色曲線陽台、深色大面積玻璃、圓柱開放底層；外牆含 45×95mm 馬賽克磁磚、抿石子、鋁格柵與不鏽鋼欄杆。',
    missingAngles: ['完整背面', '屋頂俯視與星象館外觀', '側翼細部'],
    isQuestStop: true,
    questHint: '先到教務處所在的明道樓認識核心行政區',
  },
  {
    id: 'hongdao-building',
    name: '弘道大樓',
    shortName: '弘道大樓',
    dataGrade: 'A',
    floorsAbove: 5,
    floorsBelow: 1,
    ...placement('hongdao'),
    primaryColor: '#e9e7e0',
    accentColor: '#4e5d6c',
    signColor: '#b9342c',
    entranceNodeId: 'ent-hongdao',
    summary: '圖書館與藝文中心大樓，含明道藝廊、現代文學館與明志廳。',
    keywords: ['圖書館', '藝廊', '明道藝廊', '現代文學館', '明志廳', '國學', '文創', '閱讀', '閱覽室', '志學齋', '文化創意處', '家長會館', '明道文教基金會', '國學講壇', '蘭亭雅集'],
    floorDirectory: roomDirectory('hongdao-building'),
    appearanceNotes: '淺灰白立面、規律垂直柱列與橫向窗帶、紅色樓名招牌。',
    missingAngles: ['背面', '兩側窗戶', '屋頂'],
    isQuestStop: true,
    questHint: '前往圖書館與明道藝廊所在的弘道大樓',
  },
  {
    id: 'mingyuan-building',
    name: '明遠樓',
    shortName: '明遠樓',
    dataGrade: 'A',
    floorsAbove: 10,
    floorsBelow: 2,
    ...placement('mingyuan'),
    primaryColor: '#ebeff2',
    accentColor: '#2d6fa3',
    signColor: '#1f5785',
    entranceNodeId: 'ent-mingyuan',
    summary: '全校最高的十層大樓，主要為國際部、實驗室、頂樓圖書館與室內游泳池。',
    keywords: ['國際部', 'IB', '實驗室', '游泳池', '圖書館', '鐵梅廳', '福來廳', '高樓', '室內溫水游泳池', '音樂教室', '生物實驗室', '美術教室', '生物化學實驗室', '創客中心', '表演藝術教室', '國際部辦公室', '汪楊豐圖書館'],
    floorDirectory: roomDirectory('mingyuan-building'),
    appearanceNotes: '淺灰白色方格立面、藍色系玻璃窗、低樓層玻璃入口與平頂造型。',
    missingAngles: ['完整背面', '屋頂設備', '兩側立面'],
    isQuestStop: true,
    questHint: '去看看全校最高的藍色玻璃地標——明遠樓',
  },
  {
    id: 'mingjin-building',
    name: '明謹樓',
    shortName: '明謹樓',
    dataGrade: 'B',
    floorsAbove: 7,
    floorsBelow: 1,
    ...placement('mingjin'),
    primaryColor: '#eceae2',
    accentColor: '#5c7c8a',
    signColor: '#2e6b5e',
    entranceNodeId: 'ent-mingjin',
    summary: '七層教學大樓，國一教室、地下樓學生餐廳與 ESL 中心。',
    keywords: ['學生餐廳', '餐廳', 'ESL', '英文', '吃飯', '教學', '階梯教室', '國一導師辦公室', '外語中心'],
    floorDirectory: roomDirectory('mingjin-building'),
    appearanceNotes: '依照片製作：清水灰牆、大陽台、彩色玻璃梯間與金屬格柵。',
    missingAngles: ['日間正面', '外牆實色', '背面', '現行樓層數'],
  },
  {
    id: 'mingcheng-building',
    name: '明誠樓',
    shortName: '明誠樓',
    dataGrade: 'C',
    floorsAbove: 5,
    floorsBelow: 0,
    ...placement('mingcheng'),
    primaryColor: '#e9e6df',
    accentColor: '#6d7782',
    signColor: '#8d3b32',
    entranceNodeId: 'ent-mingcheng',
    summary: '地上 5 層教學大樓（已有教甄樓層平面圖，外牆照片待補充）。',
    keywords: ['教室', '教學', '國中部'],
    floorDirectory: roomDirectory('mingcheng-building'),
    appearanceNotes: '只有南側走廊局部照片，其餘立面為中性示意。',
    missingAngles: ['全部外牆', '窗戶形式', '屋頂'],
  },
  {
    id: 'mingren-building',
    name: '明仁樓',
    shortName: '明仁樓',
    dataGrade: 'B',
    floorsAbove: 5,
    floorsBelow: 0,
    ...placement('mingren'),
    primaryColor: '#e7e5de',
    accentColor: '#677a78',
    signColor: '#486a5e',
    entranceNodeId: 'ent-mingren',
    summary: '教學與聯合服務中心大樓，設有健康中心與學部行政空間。',
    keywords: ['健康中心', '保健室', '聯合服務中心', '行政', '教學', '交通組', '輔導處', '晦光堂', '國中部導師辦公室', '高中部辦公室'],
    floorDirectory: roomDirectory('mingren-building'),
    appearanceNotes: '依照片製作：面向集合場的白色橫帶走廊、中央校歌牆與升旗台。',
    missingAngles: ['正面', '側面', '背面', '材質', '屋頂'],
  },
  {
    id: 'shuzhi-building',
    name: '輸智樓',
    shortName: '輸智樓',
    dataGrade: 'B',
    floorsAbove: 5,
    floorsBelow: 1,
    ...placement('shuzhi'),
    primaryColor: '#e4e7ea',
    accentColor: '#4a647a',
    signColor: '#365578',
    entranceNodeId: 'ent-shuzhi',
    summary: '技職教育與實作大樓，設有 Fab Lab 與便利商店。',
    keywords: ['Fab Lab', '便利商店', '超商', '技職', '實作', '創客', '技職教育中心', '創客自造中心', 'Fab Lab 1', '技高部辦公室'],
    floorDirectory: {
      ...roomDirectory('shuzhi-building'),
      '未確認': '好客廳、資訊中心（教室圖畫在輸智大樓 1F、2F，校園地圖寫在明道樓，待學校確認）',
    },
    appearanceNotes: '依照片製作：白色橫帶走廊、深色屋簷，北翼跨越第一校門。',
    missingAngles: ['全部立面', '屋頂'],
  },
  {
    id: 'mingzhi-building',
    name: '明智樓',
    shortName: '明智樓',
    dataGrade: 'B',
    floorsAbove: 5,
    floorsBelow: 0,
    ...placement('mingzhi'),
    primaryColor: '#ebe7de',
    accentColor: '#6f7368',
    signColor: '#5e5b4e',
    entranceNodeId: 'ent-mingzhi',
    summary: '約 5 層教學大樓，設有書庫與器材庫。',
    keywords: ['書庫', '器材庫', '教學', '教室'],
    floorDirectory: roomDirectory('mingzhi-building'),
    appearanceNotes: '依照片製作：白色走廊立面與深色玻璃電梯塔。',
    missingAngles: ['全部立面', '屋頂'],
  },
  {
    id: 'lihai-building',
    name: '蠡海樓',
    shortName: '蠡海樓',
    dataGrade: 'C',
    floorsAbove: 5,
    floorsBelow: 1,
    ...placement('lihai'),
    primaryColor: '#efe9dc',
    accentColor: '#a36841',
    signColor: '#a14f2b',
    entranceNodeId: 'ent-lihai',
    summary: '商店街、餐飲教學與未來科技製造所所在的長條大樓。',
    keywords: ['商店街', '餐飲', 'Future Lab', '食物', '休息', '吃', '未來科技製造所', '同心沙龍', '退休同仁聯誼會', '寧固軒', '西雅居', '巧心坊'],
    floorDirectory: roomDirectory('lihai-building'),
    appearanceNotes: '缺清楚外觀照，立面為中性示意。',
    missingAngles: ['日間各立面', '商店街現況', '屋頂'],
  },
  {
    id: 'mingjiao-building',
    name: '明教樓',
    shortName: '明教樓',
    dataGrade: 'C',
    floorsAbove: 4,
    floorsBelow: 0,
    ...placement('mingjiao'),
    primaryColor: '#e8e8e2',
    accentColor: '#697882',
    signColor: '#4e6270',
    entranceNodeId: 'ent-mingjiao',
    summary: '約 4 層校園教學及活動空間。',
    keywords: ['教學', '活動', '教室', '掃具室'],
    floorDirectory: roomDirectory('mingjiao-building'),
    appearanceNotes: '缺清楚外觀照，立面為中性示意。',
    missingAngles: ['全部立面', '屋頂'],
  },
  {
    id: 'mingheng-building',
    name: '明衡樓',
    shortName: '明衡樓',
    dataGrade: 'B',
    floorsAbove: 5,
    floorsBelow: 1,
    ...placement('mingheng'),
    primaryColor: '#e7e4de',
    accentColor: '#5c6b78',
    signColor: '#495b6b',
    entranceNodeId: 'ent-mingheng',
    summary: '信義街對側的五層大樓，內有體育館、理化實驗室與學生宿舍。',
    keywords: ['體育館', '理化', '實驗室', '住宿', '宿舍', '物理化學實驗室', '體育科辦公室', 'Mingdao Gym', 'Challenge Base', '學生宿舍'],
    floorDirectory: {
      ...roomDirectory('mingheng-building'),
      '4F': '學生宿舍',
      '5F': '學生宿舍',
      '未確認': '教室圖在 3F 側翼也標示學生宿舍，樓層範圍待學校確認；宿舍不提供導航',
    },
    appearanceNotes: '依照片製作：灰色混凝土立面、藍綠色窗、樓頂圓塔。',
    missingAngles: ['全部立面', '屋頂'],
  },
  {
    id: 'minglun-hall',
    name: '明倫堂',
    shortName: '明倫堂',
    dataGrade: 'B',
    floorsAbove: 3,
    floorsBelow: 1,
    ...placement('minglun'),
    primaryColor: '#ebe6dc',
    accentColor: '#6f4c3e',
    signColor: '#8d3b32',
    entranceNodeId: 'ent-minglun',
    summary: '大型集會堂，西側正面朝向集合場。',
    keywords: ['大禮堂', '禮堂', '集會', '表演', '音樂會', '社團中心 1', '表演藝術教室'],
    floorDirectory: roomDirectory('minglun-hall'),
    appearanceNotes: '依照片製作：西側紅磚牆、白色拱線、彩色玻璃窗與金色樓名。',
    missingAngles: ['正門', '外牆', '屋頂形狀'],
  },
];

export const LANDMARKS: LandmarkDef[] = [
  {
    id: 'main-gate',
    name: '第一校門（中山路）',
    dataGrade: 'A',
    x: 0,
    z: 0,
    entranceNodeId: 'ent-main-gate',
    summary: '臺中市烏日區中山路一段497號主要入口，白灰色大型門面配紅色校名招牌。',
    keywords: ['正門', '校門', '入口', '中山路', '出生點', '捷運'],
    isSpawn: true,
    isQuestStop: true,
    questHint: '從第一校門出發！',
  },
  {
    id: 'blue-run',
    name: 'Blue Run 藍色跑道操場',
    dataGrade: 'B',
    x: 8,
    z: 201.5,
    entranceNodeId: 'ent-blue-run',
    summary: '標準 400 公尺藍色跑道與中央運動場，周邊鄰接中正台、藍星棲地與戶外球場。',
    keywords: ['操場', '藍跑道', 'Blue Run', '跑道', '運動場', '中正台', '體育', '足球場'],
    isQuestStop: true,
    questHint: '穿過集合場往南走，抵達標誌性的 Blue Run 藍色跑道',
  },
];

/** 目的地節點。路線由 pathfinding.ts 在碰撞網格上計算，不需要手動連線。 */
export const NAV_NODES: NavNode[] = [
  { id: 'ent-main-gate', x: CAMPUS_META.spawn.x, z: -18.8, label: '第一校門' },
  { id: 'ent-blue-run', x: -10.4, z: 159.8, label: '跑道北側' },
  ...BUILDINGS.map((b) => {
    const [x, z] = layout.buildings.find((l) => l.id === b.layoutId)!.approach.position;
    return { id: b.entranceNodeId, x, z, label: `${b.name}前` };
  }),
  // 以下由平面圖的左右順序換算到立面上，誤差可達一兩間教室，門口位置未確認
  { id: 'ent-mingzhi-southwest', x: -62, z: 95, label: '明智樓西南角' },
  { id: 'ent-mingren-service', x: 16, z: 96.3, label: '明仁樓聯合服務中心外' },
  { id: 'ent-mingren-health', x: -8.4, z: 96.3, label: '明仁樓健康中心外' },
  { id: 'ent-lihai-east', x: 149, z: 71.5, label: '蠡海樓東端' },
  { id: 'ent-stage', x: -3, z: 247.5, label: '中正台前' },
];

export interface DestinationItem {
  id: string;
  name: string;
  kind: 'building' | 'landmark' | 'place' | 'room';
  dataGrade: DataGrade;
  x: number;
  z: number;
  targetNodeId: string;
  summary: string;
  keywords: string[];
  floorsLabel?: string;
  floorDirectory?: Record<string, string>;
  appearanceNotes?: string;
  missingAngles?: string[];
  isQuestStop?: boolean;
  questHint?: string;
}

/** 地圖與教室圖用詞不同的地點，對應到教室圖上的名稱 */
const PLACE_ROOM: Record<number, string> = {
  18: '7-11二店',
  19: 'FabLab',
  20: '技術高中部行政辦公室',
  21: '書庫/器材庫',
  22: '書庫/器材庫',
  28: '鐸韻齋',
  35: '開架閱覽室',
  40: 'FutureLab未來科技製作所',
  41: '飽飽捲',
  42: '同心沙龍',
  43: '寧固軒',
  46: '學生用餐區',
  48: 'ESL外師辦公室',
  52: '大音音樂教室',
  54: '國際部美術教室',
  55: '表演藝術教室',
  56: '國際部行政辦公室',
  59: '伽利略實驗室',
  60: '體育教師辦公室',
  61: 'MingdaoGym',
  62: 'ChallengeBase',
};

export function getAllDestinations(): DestinationItem[] {
  const landmarkItems: DestinationItem[] = LANDMARKS.map((l) => ({
    id: l.id,
    name: l.name,
    kind: 'landmark',
    dataGrade: l.dataGrade,
    x: l.x,
    z: l.z,
    targetNodeId: l.entranceNodeId,
    summary: l.summary,
    keywords: l.keywords,
    isQuestStop: l.isQuestStop,
    questHint: l.questHint,
  }));

  const buildingItems: DestinationItem[] = BUILDINGS.map((b) => ({
    id: b.id,
    name: b.name,
    kind: 'building',
    dataGrade: b.dataGrade,
    x: b.x,
    z: b.z,
    targetNodeId: b.entranceNodeId,
    summary: b.summary,
    keywords: b.keywords,
    floorsLabel:
      b.floorsBelow > 0
        ? `B${b.floorsBelow}–${b.floorsAbove}F${b.rooftopFeature ? ` ＋ 屋頂${b.rooftopFeature}` : ''}`
        : `1–${b.floorsAbove}F${b.rooftopFeature ? ` ＋ 屋頂${b.rooftopFeature}` : ''}`,
    floorDirectory: b.floorDirectory,
    appearanceNotes: b.appearanceNotes,
    missingAngles: b.missingAngles,
    isQuestStop: b.isQuestStop,
    questHint: b.questHint,
  }));

  // 校園地圖的編號地點若在教室圖上找得到，就直接帶到樓上那一間前面
  const roomFor = (p: (typeof PLACES)[number]) => {
    const plain = (t: string) => t.replace(/[（(【].*$/, '').replace(/\s/g, '');
    const want = plain(PLACE_ROOM[p.no] ?? p.name);
    const usable = ROOMS.filter((r) => r.buildingId === p.buildingId && getRoomSpot(r.id));
    return usable.find((r) => plain(r.name) === want) ?? usable.find((r) => r.name.includes(want) && p.floors.includes(r.floor));
  };

  const placeItems: DestinationItem[] = PLACES.filter((p) => !p.infoOnly).map((p) => {
    const b = BUILDINGS.find((x) => x.id === p.buildingId);
    const at = b ? { x: b.x, z: b.z } : { x: -1, z: 256 };
    const where = b?.name ?? '中正台';
    const room = roomFor(p);
    return {
      id: `place-${String(p.no).padStart(2, '0')}`,
      name: p.name,
      kind: 'place',
      dataGrade: b?.dataGrade ?? 'C',
      ...at,
      targetNodeId: room?.id ?? p.nodeId ?? b!.entranceNodeId,
      summary: `${where} ${p.floors}，校園地圖第 ${p.no} 號。${p.note ? `${p.note}。` : ''}${PLACE_CHECK_TEXT[p.check]}${room ? `導航帶到 ${room.floor} 走廊，位置依教室圖推估。` : '導航只到樓外，實際門口未確認。'}`,
      keywords: [p.english, ...(p.keywords ?? [])],
      floorsLabel: `${where} ${p.floors}${p.check === 'map-only' ? '（未確認）' : ''}`,
    };
  });

  return [...landmarkItems, ...buildingItems, ...placeItems];
}

/**
 * 教室與處室的導航資料。數量多，不放進 getAllDestinations()；搜尋或設為目標時再查。
 * 有走廊位置的帶到該樓層走廊，其餘帶到大樓門口。
 */
export function getRoomDestination(id: string): DestinationItem | undefined {
  const r = getRoom(id);
  const b = r && BUILDINGS.find((x) => x.id === r.buildingId);
  if (!r || !b) return undefined;
  const spot = getRoomSpot(id);
  return {
    id,
    name: r.name,
    kind: 'room',
    dataGrade: b.dataGrade,
    x: b.x,
    z: b.z,
    targetNodeId: spot ? id : b.entranceNodeId,
    summary: spot
      ? `${b.name} ${r.floor}。導航帶到教室前的走廊，位置依 115 學年度教室圖推估。`
      : `${b.name} ${r.floor}。導航先帶到大樓門口，這棟裡面還沒做出來。`,
    keywords: [],
    floorsLabel: `${b.name} ${r.floor}`,
  };
}

/** 搜尋字是不是在找廁所；名稱上各棟寫法不同（廁所、男廁、學生廁所） */
export const isToiletQuery = (query: string) => /廁|洗手間|化妝室|toilet|restroom|wc/i.test(query);

/** 依名稱找教室，完全相同與開頭相同的排前面；找廁所時由近到遠，換一層樓多算 20 公尺 */
export function searchRooms(query: string, limit = 12, from?: { x: number; y: number; z: number }): DestinationItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  if (isToiletQuery(q)) {
    const far = (id: string) => {
      const s = getRoomSpot(id);
      return s && from ? Math.hypot(s.x - from.x, s.z - from.z) + (Math.abs(s.y - from.y) / 3.6) * 20 : 0;
    };
    const only = ['男廁', '女廁'].find((n) => q.includes(n));
    return ROOMS.filter((r) => r.name.includes('廁') && (!only || !/[男女]/.test(r.name) || r.name === only))
      .map((r) => ({ r, d: far(r.id) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, limit)
      .flatMap(({ r }) => getRoomDestination(r.id) ?? []);
  }
  const rank = (n: string) => (n === q ? 0 : n.startsWith(q) ? 1 : 2);
  return ROOMS.filter((r) => r.name.toLowerCase().includes(q))
    .sort((a, b) => rank(a.name.toLowerCase()) - rank(b.name.toLowerCase()))
    .slice(0, limit)
    .flatMap((r) => getRoomDestination(r.id) ?? []);
}

export const QUEST_ORDER = ['main-gate', 'mingdao-building', 'hongdao-building', 'mingyuan-building', 'blue-run'];
