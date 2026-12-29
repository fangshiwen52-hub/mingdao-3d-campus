# 明道中學 3D 開放世界校園導覽遊戲 (`mingdao-3d-campus`)

以**臺中市烏日區 私立明道高級中學（Mingdao High School）**為主題的 Web 3D 開放世界校園導覽遊戲（類似《原神》的自由探索與指引體驗），幫助新生認識校園架構、建築位置與教室動線。

> 技術方向：**Web 3D（Three.js / React Three Fiber）**為主遊戲外殼，局部重點地標可搭配 **Blender / 圖生 3D（`.glb`）**提升外觀精緻度。

## 目錄結構（按資料與功能分區）

```text
mingdao-3d-campus/
├── docs/                       # 專案規劃文件
│   ├── SPEC.md                 # 統一規格書（給所有 AI 共用）
│   └── AI_ROLES.md             # Claude / ChatGPT / Gemini 分工與搜尋指令
├── refs/                       # 外部參考資料（依區域分類）
│   ├── README.md               # 資料放置說明
│   ├── maps/                   # 官方校園平面圖、衛星圖截圖
│   ├── videos/                 # 空拍機 / 校園導覽影片連結與截圖
│   └── buildings/              # 各棟建築外觀照片（依區域分夾）
│       ├── 01-main-gate/       # 校門與中山路入口
│       ├── 02-mingdao-building/# 明道樓
│       ├── 03-hongdao-building/# 弘道大樓（圖書館 / 藝文中心）
│       ├── 04-classroom-buildings/ # 其他教學大樓群（核實名稱後細分）
│       ├── 05-gym-and-field/   # 明倫堂（體育館）、操場、球場
│       └── 06-landscape-and-paths/ # 青雲路、文學步道、藍星棲地等
├── data/                       # 結構化校園資料
│   └── campus.template.json    # 建築、外觀特徵、導覽節點模板
├── assets/                     # 遊戲使用的正式資源
│   ├── models/                 # .glb / .gltf 3D 模型
│   └── textures/               # 牆面貼圖、招牌、圖示、天空圖
├── src/                        # 網頁 3D 主程式（待階段 1 啟動）
└── tests/                      # 驗收清單與自動遊玩測試
    └── ACCEPTANCE.md           # 人類 + AI 完整遊玩驗收標準
```

## 開發階段

- [x] **階段 0**：建立 GitHub 專案、資料分區與 AI 分工規範
- [ ] **階段 1**：蒐集平面圖、空拍影片、各棟建築照片，並填入 `data/campus.json`
- [ ] **階段 2**：MVP 白模跑圖（出生校門、第三人稱移動、鏡頭、碰撞）
- [ ] **階段 3**：核心導覽（小地圖、教室/建築搜尋、A* 尋路光帶、到達彈窗）
- [ ] **階段 4**：外觀精緻化（貼圖、屋頂/窗戶/走廊細節、樹木、傳送錨點、任務）
- [ ] **階段 5**：使用者 + AI 完整遊玩驗收與手機適配發布
