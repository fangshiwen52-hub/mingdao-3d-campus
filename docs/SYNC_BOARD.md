# 跨 AI 同步交接板（SYNC_BOARD）

> 每次由 Antigravity / Claude Code / Codex / Gemini Pro / ChatGPT Pro 完成階段性工作後，更新這份檔案，讓下一個接手的 AI 不用重問背景。

## 最新狀態

- **最後更新**：2026-12-31
- **目前階段**：階段 2 — **Web 3D MVP 原型已完成、經 Claude Code 審查並修復關鍵 Bug**
- **資料真實度**：
  - 12 棟主建築名稱、樓層概況與 A/B/C 照片完整度：**已核實（來源：`refs/chatgpt_research.md`）**
  - 建築座標與跑道縮尺：**示意原型佈局（`layoutVerified: false`）**，待取得 2025 官方導覽圖 PDF 與空拍圖後精確校正。

## 已完成紀錄

| 日期 | 執行者 | 完成內容 | 相關檔案 / 提交 |
| :--- | :--- | :--- | :--- |
| 2026-12-29 | Antigravity | 建立 Public GitHub 倉庫 `mingdao-3d-campus`、區域分夾結構與模板 | `b84f053` |
| 2026-12-29 | ChatGPT Pro + Antigravity | 導入明道中學 12 棟主建築調查報告、細分 15 個 `refs/buildings/` 分區夾、建立 `campus.buildings.json` | `e8217ea` |
| 2026-12-31 | Antigravity | 建立 `CLAUDE.md`、`AGENTS.md`、`docs/SYNC_BOARD.md` 共用記憶入口，並搭建 Vite + TypeScript + Three.js 完整 MVP 原型 | 進行中 |
| 2026-12-31 | Browser Playtest Verifier | 兩輪 `http://localhost:5173/` 實測全數通過：`ConsoleErrors=0`、即時載入、搜尋不遮擋紅標籤、明倫堂招牌清晰可見、明遠樓傳送朝向校園中央（待微調傳送偏移免踩在錨點上） | 本次提交 |
| 2026-12-31 | **Claude Code (`claude -p`)** | 實機唯讀審查核心源碼，抓出 5 大關鍵改善（尋路穿牆、圍牆碰撞、鏡頭穿牆/雙指幹擾、引導點 GPU 洩漏、明倫堂招牌埋入拱頂、弘道柱列、Debug API 只讀分離） | 本次提交 |
| 2026-12-31 | Antigravity | 修復上述 Claude Code 與實測回報的關鍵 Bug（防穿牆起點選節點、南圍牆/中正台/雕塑碰撞、`pointerId` 觸控隔離、鏡頭防遮擋、`InstancedMesh` 復用、明倫堂招牌與弘道四面柱列、只讀 Debug API + `?test=1` 測試勾點、搜尋欄位置與陰影平滑） | 本次提交 |
| 2026-12-31 | Claude（雲端） | 新增校園資料模板、欄位規格、建築資料檢查表與驗證程式。與 `src/data/campus.ts`、`data/campus.buildings.json` 格式不同，尚未合併；內含的示範條目是虛構占位。`node validate-campus.mjs` 通過 | `data/campus-schema/` |

## 下一步待辦（依優先順序）

- [ ] 下載 [2025 官方導覽地圖 PDF](https://www.mcvs.tp.edu.tw/static/webroot/G162882811768088/application/NN175517593621546.pdf#page=2) 與 Google Maps 衛星截圖放入 `refs/maps/`，校正各棟座標與 Blue Run 實際尺寸
- [ ] 由 Gemini Pro 搜尋並分析空拍機影片，補齊 C 級 5 棟（明仁、明智、輸智、明教、明衡）與各棟背面／屋頂外觀
- [ ] 視覺精修：明道樓連續曲線陽台與欄杆（`ExtrudeGeometry`）、依牆寬調整窗格比例、樹木/路燈 Instancing
- [ ] 建立自動化驗收腳本（Playwright 檢查導航邊不穿牆 + 鍵盤實走 5 個打卡點）
- [ ] 如方便，匯入先前在 Claude 網頁版製作的「明道中學建築外觀資料表」Artifact
