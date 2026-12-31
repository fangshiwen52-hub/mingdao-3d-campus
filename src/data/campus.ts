export type DataGrade = 'A' | 'B' | 'C';

export type BuildingStyle =
  | 'mingdao'
  | 'hongdao'
  | 'mingyuan'
  | 'mingjin'
  | 'minglun'
  | 'standard'
  | 'lihai'
  | 'shuzhi';

export interface BuildingDef {
  id: string;
  name: string;
  shortName: string;
  dataGrade: DataGrade;
  floorsAbove: number;
  floorsBelow: number;
  style: BuildingStyle;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  primaryColor: string;
  accentColor: string;
  signColor: string;
  entranceNodeId: string;
  entranceSide: 'north' | 'south' | 'east' | 'west';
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

export interface NavEdge {
  from: string;
  to: string;
  covered?: boolean;
}

export const CAMPUS_META = {
  name: '臺中市私立明道高級中學',
  address: '414 臺中市烏日區中山路一段497號',
  layoutVerified: false,
  layoutNote: '目前為原型示意佈局與縮尺（建築清單與外觀特徵已核實，精確座標與跑道比例待 2025 校園導覽圖 PDF 與空拍圖校正）',
  bounds: { minX: -134.5, maxX: 134.5, minZ: -114.5, maxZ: 103.2 },
  spawn: { x: 0, z: 95, facingRad: 0 }, // facing -Z (north)
};

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'mingdao-building',
    name: '明道樓',
    shortName: '明道樓',
    dataGrade: 'A',
    floorsAbove: 5,
    floorsBelow: 0,
    style: 'mingdao',
    x: -32,
    z: 67,
    width: 38,
    depth: 24,
    height: 20,
    primaryColor: '#f2f0ea',
    accentColor: '#3c5369',
    signColor: '#b9342c',
    entranceNodeId: 'ent-mingdao',
    entranceSide: 'east',
    summary: '校園核心行政與高中部大樓，特色為白色曲線陽台、開放底層與屋頂星象館。',
    keywords: ['行政', '校長室', '教務處', '學務處', '總務處', 'TED', '講堂', '星象館', '好客廳', '校友會館', '生物科技'],
    floorDirectory: {
      '1F': '教務處、教室、好客廳',
      '2F': '學務及資訊相關空間',
      '3F': '行政及生物科技教育',
      '4F': 'TED 講堂、行政空間',
      '5F': '校務行政、校友會館',
      'RF': '星象館',
    },
    appearanceNotes: '白色曲線陽台、深色大面積玻璃、圓柱開放底層；外牆含 45×95mm 馬賽克磁磚、抿石子、鋁格柵與不鏽鋼欄杆。',
    missingAngles: ['完整背面', '屋頂俯視與星象館外觀', '側翼細部'],
    rooftopFeature: '星象館',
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
    style: 'hongdao',
    x: 32,
    z: 67,
    width: 36,
    depth: 22,
    height: 19,
    primaryColor: '#e9e7e0',
    accentColor: '#4e5d6c',
    signColor: '#b9342c',
    entranceNodeId: 'ent-hongdao',
    entranceSide: 'west',
    summary: '圖書館與藝文中心大樓，含明道藝廊、現代文學館與明志廳。',
    keywords: ['圖書館', '藝廊', '明道藝廊', '現代文學館', '明志廳', '國學', '文創', '閱讀', '閱覽室'],
    floorDirectory: {
      'B1': '明道藝廊、閱覽空間',
      '1F': '文化創意相關空間',
      '2F': '圖書館',
      '3F': '現代文學館',
      '4F': '明志廳',
      '5F': '國學及文化教育空間',
    },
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
    floorsAbove: 11,
    floorsBelow: 1,
    style: 'mingyuan',
    x: -85,
    z: -52,
    width: 24,
    depth: 32,
    height: 38,
    primaryColor: '#ebeff2',
    accentColor: '#2d6fa3',
    signColor: '#1f5785',
    entranceNodeId: 'ent-mingyuan',
    entranceSide: 'east',
    summary: '全校最高地標大樓（約 11 層），主要為國際部教學區、實驗室、圖書館與游泳池。',
    keywords: ['國際部', 'IB', '實驗室', '游泳池', '圖書館', '鐵梅廳', '福來廳', '高樓'],
    floorDirectory: {
      '概況': '國際部、實驗室、圖書館、游泳池（各樓層待 2025 平面圖細化）',
    },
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
    floorsAbove: 6,
    floorsBelow: 1,
    style: 'mingjin',
    x: -85,
    z: 12,
    width: 22,
    depth: 32,
    height: 22,
    primaryColor: '#eceae2',
    accentColor: '#5c7c8a',
    signColor: '#2e6b5e',
    entranceNodeId: 'ent-mingjin',
    entranceSide: 'east',
    summary: '約 6–7 層教學大樓，設有學生餐廳與 ESL 中心。',
    keywords: ['學生餐廳', '餐廳', 'ESL', '英文', '吃飯', '教學'],
    floorDirectory: {
      '概況': '教學教室、學生餐廳、ESL 中心（樓層數 6–7 層待現場確認）',
    },
    appearanceNotes: '長條水平窗帶、開放式走廊、欄杆、局部大型玻璃與彩色玻璃裝飾。',
    missingAngles: ['日間正面', '外牆實色', '背面', '現行樓層數'],
  },
  {
    id: 'mingcheng-building',
    name: '明誠樓',
    shortName: '明誠樓',
    dataGrade: 'B',
    floorsAbove: 5,
    floorsBelow: 0,
    style: 'standard',
    x: 85,
    z: 67,
    width: 22,
    depth: 28,
    height: 18,
    primaryColor: '#e9e6df',
    accentColor: '#6d7782',
    signColor: '#8d3b32',
    entranceNodeId: 'ent-mingcheng',
    entranceSide: 'west',
    summary: '地上 5 層教學大樓（已有教甄樓層平面圖，外牆照片待補充）。',
    keywords: ['教室', '教學', '國中部'],
    floorDirectory: {
      '概況': '1F–5F 教學教室（細部配置待匯入平面圖）',
    },
    appearanceNotes: '暫以簡潔 5 層教學樓量體呈現，待補拍全部外牆與屋頂。',
    missingAngles: ['全部外牆', '窗戶形式', '屋頂'],
  },
  {
    id: 'mingren-building',
    name: '明仁樓',
    shortName: '明仁樓',
    dataGrade: 'C',
    floorsAbove: 5,
    floorsBelow: 0,
    style: 'standard',
    x: -85,
    z: 67,
    width: 22,
    depth: 28,
    height: 18,
    primaryColor: '#e7e5de',
    accentColor: '#677a78',
    signColor: '#486a5e',
    entranceNodeId: 'ent-mingren',
    entranceSide: 'east',
    summary: '教學與聯合服務中心大樓，設有健康中心與學部行政空間。',
    keywords: ['健康中心', '保健室', '聯合服務中心', '行政', '教學'],
    floorDirectory: {
      '概況': '教學、聯合服務中心、健康中心、學部行政',
    },
    appearanceNotes: '資料級別 C：外觀尚未核實，暫採統一簡潔教學樓示意造型。',
    missingAngles: ['正面', '側面', '背面', '材質', '屋頂'],
  },
  {
    id: 'shuzhi-building',
    name: '輸智樓',
    shortName: '輸智樓',
    dataGrade: 'C',
    floorsAbove: 5,
    floorsBelow: 1,
    style: 'shuzhi',
    x: -33,
    z: 21,
    width: 34,
    depth: 16,
    height: 19,
    primaryColor: '#e4e7ea',
    accentColor: '#4a647a',
    signColor: '#365578',
    entranceNodeId: 'ent-shuzhi',
    entranceSide: 'south',
    summary: '技職教育與實作大樓，設有 Fab Lab 與便利商店。',
    keywords: ['Fab Lab', '便利商店', '超商', '技職', '實作', '創客'],
    floorDirectory: {
      '概況': '技職教育、Fab Lab、便利商店',
    },
    appearanceNotes: '資料級別 C：外觀尚未核實，暫採現代實作教學樓示意造型。',
    missingAngles: ['全部立面', '屋頂'],
  },
  {
    id: 'mingzhi-building',
    name: '明智樓',
    shortName: '明智樓',
    dataGrade: 'C',
    floorsAbove: 5,
    floorsBelow: 0,
    style: 'standard',
    x: -33,
    z: -2,
    width: 34,
    depth: 14,
    height: 18,
    primaryColor: '#ebe7de',
    accentColor: '#6f7368',
    signColor: '#5e5b4e',
    entranceNodeId: 'ent-mingzhi',
    entranceSide: 'north',
    summary: '約 5 層教學大樓，設有書庫與器材庫。',
    keywords: ['書庫', '器材庫', '教學', '教室'],
    floorDirectory: {
      '概況': '教學教室、書庫、器材庫',
    },
    appearanceNotes: '資料級別 C：外觀尚未核實，暫採統一簡潔教學樓示意造型。',
    missingAngles: ['全部立面', '屋頂'],
  },
  {
    id: 'lihai-building',
    name: '蠡海樓',
    shortName: '蠡海樓',
    dataGrade: 'B',
    floorsAbove: 5,
    floorsBelow: 1,
    style: 'lihai',
    x: 33,
    z: 20,
    width: 34,
    depth: 16,
    height: 18,
    primaryColor: '#efe9dc',
    accentColor: '#a36841',
    signColor: '#a14f2b',
    entranceNodeId: 'ent-lihai',
    entranceSide: 'south',
    summary: '商店街、餐飲教學與 Future Lab 所在大樓，含露天休憩空間。',
    keywords: ['商店街', '餐飲', 'Future Lab', '食物', '休息', '吃'],
    floorDirectory: {
      '概況': '商店街、餐飲教學、Future Lab',
    },
    appearanceNotes: '底層設計為暖色遮棚商店街示意，完整立面待補拍日間照片。',
    missingAngles: ['日間各立面', '商店街現況', '屋頂'],
  },
  {
    id: 'mingjiao-building',
    name: '明教樓',
    shortName: '明教樓',
    dataGrade: 'C',
    floorsAbove: 4,
    floorsBelow: 0,
    style: 'standard',
    x: 33,
    z: -1,
    width: 30,
    depth: 14,
    height: 15,
    primaryColor: '#e8e8e2',
    accentColor: '#697882',
    signColor: '#4e6270',
    entranceNodeId: 'ent-mingjiao',
    entranceSide: 'north',
    summary: '約 4 層校園教學及活動空間。',
    keywords: ['教學', '活動', '教室'],
    floorDirectory: {
      '概況': '校園教學及活動空間',
    },
    appearanceNotes: '資料級別 C：外觀尚未核實，暫採簡潔 4 層教學樓示意造型。',
    missingAngles: ['全部立面', '屋頂'],
  },
  {
    id: 'mingheng-building',
    name: '明衡樓',
    shortName: '明衡樓',
    dataGrade: 'C',
    floorsAbove: 5,
    floorsBelow: 0,
    style: 'standard',
    x: 85,
    z: 12,
    width: 22,
    depth: 32,
    height: 19,
    primaryColor: '#e7e4de',
    accentColor: '#5c6b78',
    signColor: '#495b6b',
    entranceNodeId: 'ent-mingheng',
    entranceSide: 'west',
    summary: '約 5 層大樓，結合自然理化實驗室與學生住宿空間。',
    keywords: ['理化', '實驗室', '住宿', '宿舍'],
    floorDirectory: {
      '概況': '理化實驗室、學生住宿',
    },
    appearanceNotes: '資料級別 C：外觀尚未核實，暫採統一簡潔教學樓示意造型。',
    missingAngles: ['全部立面', '屋頂'],
  },
  {
    id: 'minglun-hall',
    name: '明倫堂',
    shortName: '明倫堂',
    dataGrade: 'B',
    floorsAbove: 3,
    floorsBelow: 1,
    style: 'minglun',
    x: 85,
    z: -52,
    width: 26,
    depth: 34,
    height: 16,
    primaryColor: '#ebe6dc',
    accentColor: '#6f4c3e',
    signColor: '#8d3b32',
    entranceNodeId: 'ent-minglun',
    entranceSide: 'west',
    summary: '大型集會與藝文表演大禮堂（非單純體育館）。',
    keywords: ['大禮堂', '禮堂', '集會', '表演', '音樂會', '體育館'],
    floorDirectory: {
      '概況': '大禮堂、集會、表演活動空間',
    },
    appearanceNotes: '目前找到照片以室內為主，外觀暫採挑高弧頂禮堂示意造型。',
    missingAngles: ['正門', '外牆', '屋頂形狀'],
  },
];

export const LANDMARKS: LandmarkDef[] = [
  {
    id: 'main-gate',
    name: '中山路正門',
    dataGrade: 'A',
    x: 0,
    z: 100,
    entranceNodeId: 'n-0-92',
    summary: '臺中市烏日區中山路一段497號主要入口，白灰色大型門面配紅色校名招牌。',
    keywords: ['正門', '校門', '入口', '中山路', '出生點', '捷運'],
    isSpawn: true,
    isQuestStop: true,
    questHint: '從中山路正門出發！',
  },
  {
    id: 'blue-run',
    name: 'Blue Run 藍色跑道操場',
    dataGrade: 'B',
    x: 0,
    z: -52,
    entranceNodeId: 'n-0-m18',
    summary: '標準 400 公尺藍色跑道與中央運動場，周邊鄰接中正台、藍星棲地與戶外球場。',
    keywords: ['操場', '藍跑道', 'Blue Run', '跑道', '運動場', '中正台', '體育', '足球場'],
    isQuestStop: true,
    questHint: '沿青雲路往北走，抵達標誌性的 Blue Run 藍色跑道',
  },
];

export const NAV_NODES: NavNode[] = [
  // Main central spine (青雲路)
  { id: 'n-0-92', x: 0, z: 92, label: '正門廣場' },
  { id: 'n-0-67', x: 0, z: 67, label: '青雲路南段' },
  { id: 'n-0-42', x: 0, z: 42, label: '中央十字口' },
  { id: 'n-0-10', x: 0, z: 10, label: '青雲路中段' },
  { id: 'n-0-m18', x: 0, z: -18, label: '操場南入口' },
  { id: 'n-0-m84', x: 0, z: -84, label: '操場北步道' },

  // West spine (x = -62)
  { id: 'n-m62-92', x: -62, z: 92 },
  { id: 'n-m62-67', x: -62, z: 67 },
  { id: 'n-m62-42', x: -62, z: 42 },
  { id: 'n-m62-12', x: -62, z: 12 },
  { id: 'n-m62-m18', x: -62, z: -18 },
  { id: 'n-m62-m52', x: -62, z: -52 },
  { id: 'n-m62-m84', x: -62, z: -84 },

  // East spine (x = +62)
  { id: 'n-62-92', x: 62, z: 92 },
  { id: 'n-62-67', x: 62, z: 67 },
  { id: 'n-62-42', x: 62, z: 42 },
  { id: 'n-62-12', x: 62, z: 12 },
  { id: 'n-62-m18', x: 62, z: -18 },
  { id: 'n-62-m52', x: 62, z: -52 },
  { id: 'n-62-m84', x: 62, z: -84 },

  // Mid cross connectors (z = +42 and z = -18)
  { id: 'n-m33-42', x: -33, z: 42 },
  { id: 'n-33-42', x: 33, z: 42 },
  { id: 'n-m33-m18', x: -33, z: -18 },
  { id: 'n-33-m18', x: 33, z: -18 },

  // Building entrances
  { id: 'ent-mingdao', x: -10, z: 67, label: '明道樓東入口' },
  { id: 'ent-hongdao', x: 11, z: 67, label: '弘道大樓西入口' },
  { id: 'ent-mingren', x: -71, z: 67, label: '明仁樓入口' },
  { id: 'ent-mingcheng', x: 71, z: 67, label: '明誠樓入口' },
  { id: 'ent-shuzhi', x: -33, z: 32, label: '輸智樓南入口' },
  { id: 'ent-lihai', x: 33, z: 31, label: '蠡海樓南入口' },
  { id: 'ent-mingzhi', x: -33, z: -12, label: '明智樓北入口' },
  { id: 'ent-mingjiao', x: 33, z: -11, label: '明教樓北入口' },
  { id: 'ent-mingjin', x: -71, z: 12, label: '明謹樓入口' },
  { id: 'ent-mingheng', x: 71, z: 12, label: '明衡樓入口' },
  { id: 'ent-mingyuan', x: -70, z: -52, label: '明遠樓入口' },
  { id: 'ent-minglun', x: 69, z: -52, label: '明倫堂入口' },
];

export const NAV_EDGES: NavEdge[] = [
  // Central spine
  { from: 'n-0-92', to: 'n-0-67' },
  { from: 'n-0-67', to: 'n-0-42' },
  { from: 'n-0-42', to: 'n-0-10' },
  { from: 'n-0-10', to: 'n-0-m18' },
  // Walk north around track edges instead of straight across midfield (or across gently)
  { from: 'n-0-m18', to: 'n-m33-m18' },
  { from: 'n-0-m18', to: 'n-33-m18' },

  // West spine
  { from: 'n-m62-92', to: 'n-m62-67' },
  { from: 'n-m62-67', to: 'n-m62-42' },
  { from: 'n-m62-42', to: 'n-m62-12' },
  { from: 'n-m62-12', to: 'n-m62-m18' },
  { from: 'n-m62-m18', to: 'n-m62-m52' },
  { from: 'n-m62-m52', to: 'n-m62-m84' },

  // East spine
  { from: 'n-62-92', to: 'n-62-67' },
  { from: 'n-62-67', to: 'n-62-42' },
  { from: 'n-62-42', to: 'n-62-12' },
  { from: 'n-62-12', to: 'n-62-m18' },
  { from: 'n-62-m18', to: 'n-62-m52' },
  { from: 'n-62-m52', to: 'n-62-m84' },

  // East-West cross avenues
  { from: 'n-m62-92', to: 'n-0-92' },
  { from: 'n-0-92', to: 'n-62-92' },
  { from: 'n-m62-42', to: 'n-m33-42', covered: true },
  { from: 'n-m33-42', to: 'n-0-42', covered: true },
  { from: 'n-0-42', to: 'n-33-42', covered: true },
  { from: 'n-33-42', to: 'n-62-42', covered: true },
  { from: 'n-m62-m18', to: 'n-m33-m18' },
  { from: 'n-33-m18', to: 'n-62-m18' },
  { from: 'n-m62-m84', to: 'n-0-m84' },
  { from: 'n-0-m84', to: 'n-62-m84' },

  // Entrances connected to nearest spine/avenue
  { from: 'ent-mingdao', to: 'n-0-67', covered: true },
  { from: 'ent-hongdao', to: 'n-0-67', covered: true },
  { from: 'ent-mingren', to: 'n-m62-67' },
  { from: 'ent-mingcheng', to: 'n-62-67' },
  { from: 'ent-shuzhi', to: 'n-m33-42' },
  { from: 'ent-lihai', to: 'n-33-42' },
  { from: 'ent-mingzhi', to: 'n-m33-m18' },
  { from: 'ent-mingjiao', to: 'n-33-m18' },
  { from: 'ent-mingjin', to: 'n-m62-12' },
  { from: 'ent-mingheng', to: 'n-62-12' },
  { from: 'ent-mingyuan', to: 'n-m62-m52' },
  { from: 'ent-minglun', to: 'n-62-m52' },
];

export interface DestinationItem {
  id: string;
  name: string;
  kind: 'building' | 'landmark';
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

  return [...landmarkItems, ...buildingItems];
}

export const QUEST_ORDER = ['main-gate', 'mingdao-building', 'hongdao-building', 'mingyuan-building', 'blue-run'];
