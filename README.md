# 明道中學 3D 開放世界校園導覽遊戲 (`mingdao-3d-campus`)

以**臺中市烏日區 私立明道高級中學（Mingdao High School）**為主題的 Web 3D 開放世界校園導覽遊戲（類似《原神》的自由探索與指引體驗），幫助新生認識校園架構、建築位置與教室動線。

> 技術方向：**Web 3D（Three.js / React Three Fiber）**為主遊戲外殼，局部重點地標可搭配 **Blender / 圖生 3D（`.glb`）**提升外觀精緻度。

## 目前資料進度（已核實 12 棟主要建築）

詳見 [`refs/chatgpt_research.md`](refs/chatgpt_research.md) 與 [`data/campus.buildings.json`](data/campus.buildings.json)：

- **A 級（外觀資料充足）**：中山路正門、明道樓、弘道大樓、明遠樓（另馬上封侯雕塑）
- **B 級（部分／歷史資料）**：明謹樓、明誠樓、蠡海樓、明倫堂（另 Blue Run 藍色跑道、星象館、童軍團部）
- **C 級（待補外觀照或空拍畫面）**：明仁樓、明智樓、輸智樓、明教樓、明衡樓

## 目錄結構（按資料與校園區域分區）

```text
mingdao-3d-campus/
├── docs/
│   ├── SPEC.md                 # 統一規格書（給所有 AI 共用）
│   └── AI_ROLES.md             # Claude / ChatGPT / Gemini 分工與搜尋規範
├── refs/
│   ├── README.md               # 資料放置與 15 個區域資料夾對照表
│   ├── chatgpt_research.md     # ChatGPT Pro 調查報告（含地圖、照片來源與缺失清單）
│   ├── maps/                   # 官方校園平面圖、2025 導覽 PDF、衛星圖
│   ├── videos/LINKS.md         # 空拍機 / 校園導覽影片連結與時間軸
│   └── buildings/              # 01 正門、02–13 十二棟主建築、14 運動場、15 景觀與公共藝術
├── data/
│   ├── campus.template.json    # 初始模板
│   └── campus.buildings.json   # 已核實 12 棟建築清冊（座標待從平面圖量測填入）
├── assets/
│   ├── models/                 # .glb / .gltf 3D 模型
│   └── textures/               # 牆面貼圖、招牌、圖示、天空圖
├── src/                        # 網頁 3D 主程式（待階段 2 啟動）
└── tests/
    └── ACCEPTANCE.md           # 人類 + AI 完整遊玩驗收標準
```

## 開發階段與建模優先順序

- [x] **階段 0**：建立 GitHub 專案、資料分區與 AI 分工規範
- [ ] **階段 1**：蒐集平面圖、空拍影片與缺漏照片（補齊 **C 級 5 棟**＋屋頂／背面角度），鎖定 2025 地圖座標填入 `data/campus.json`
- [ ] **階段 2**：MVP 校園基礎地形與建築配置（先做：**正門 → 明道樓 → 弘道大樓 → 明遠樓 → Blue Run 操場**）
- [ ] **階段 3**：核心導覽（小地圖、教室/建築搜尋、A* 尋路光帶、到達彈窗）
- [ ] **階段 4**：外觀精緻化（材質貼圖、曲線陽台／窗帶／屋頂、傳送錨點、新生任務、公共藝術）
- [ ] **階段 5**：使用者 + AI 完整遊玩驗收與手機適配發布
