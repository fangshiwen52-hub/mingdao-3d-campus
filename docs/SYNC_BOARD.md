# 跨 AI 同步交接板（SYNC_BOARD）

> 每次由 Antigravity / Claude / ChatGPT Plus / Gemini Pro 完成階段性工作後，更新這份檔案，讓下一個接手的 AI 不用重問背景。

## 最新狀態

- **最後更新**：2026-12-31
- **目前階段**：階段 1 → 2 交接（依《明道城：四個 AI 分工計劃表》執行）
- **資料真實度**：
  - 12 棟主建築名稱已核實；**目前版面座標與跑道比例仍為舊示意（`layoutVerified: false`）**，待 Claude 依 2026.10.1 官方校園地圖換成正確版面（第一校門北側中山路、第二校門西南側信義街、明遠樓東南角、明謹樓 7 層、「體育館」導向明衡樓 3F）。

## 分工邊界提醒

- **Claude**：`data/`、`src/data/`、`src/game/campusBuilder.ts`、`src/game/textures.ts`、`src/game/pathfinding.ts`、`tests/`
- **Antigravity**：`src/main.ts`、`src/game/engine.ts`、`src/game/character.ts`、`src/ui/`
- **ChatGPT Plus**：`docs/content/`
- **Gemini Pro**：`refs/`

## 已完成紀錄

| 日期 | 執行者 | 完成內容 | 相關檔案 / 提交 |
| :--- | :--- | :--- | :--- |
| 2026-12-29 | Antigravity | 建立 Public GitHub 倉庫 `mingdao-3d-campus`、區域分夾結構與模板 | `b84f053` |
| 2026-12-29 | ChatGPT Pro + Antigravity | 導入明道中學 12 棟主建築調查報告、細分 15 個 `refs/buildings/` 分區夾、建立 `campus.buildings.json` | `e8217ea` |
| 2026-12-31 | Antigravity + Claude Code | 建立 Web 3D MVP 原型、修復首輪審查 5 大關鍵問題並通過瀏覽器實測 | `59feee6` |
| 2026-12-31 | **Antigravity** | **階段 1/2 分支 `feat/antigravity-meta-nohints-ui`（僅動負責檔案）**：① 移除 `engine.ts` / `hud.ts` 寫死之出生點、朝向、陰影範圍、小地圖座標與步道，改讀 `CAMPUS_META` / `NAV_NODES` / `NAV_EDGES` / `LANDMARKS`；② 新增「關閉提示模式」（同步隱藏 3D 引導點、光柱、小地圖路線與距離，`__MINGDAO_DEBUG__.getState().hintsEnabled` 唯讀可查）；③ 搜尋結果顯示棟別與樓層標籤（嚴格使用現有資料，不編造處室）；④ 電腦 `1280×720` 與手機 `390×844` 實走測試通過，並修正手機搜尋抽屜與電腦資訊卡間距。 | 本分支 PR |

## 待交接 / 發現問題（給下一位接手的 AI）

- **給 Claude（版面與建築碰撞）**：
  - `明道樓` 東側白色弧形陽台突出於現有建築 AABB 碰撞盒之外，實測走到 `(-8, 69)` 時鏡頭會穿入陽台/屋簷底部擋住畫面。待換上新版面時，請一併考量凸出陽台/雨棚的碰撞體範圍或入口節點間距。
  - 請取代版面時維持 `CAMPUS_META.spawn`、`CAMPUS_META.bounds`、`NAV_NODES`/`NAV_EDGES` 完整，遊戲本體即可自動適配無需改座標。
  - 搜尋結果已支援 `floorDirectory` 關鍵字與樓層標籤；待 63 個編號地點資料到位後可直接接上顯示。
  - 待修正已知兩筆資料錯誤：明謹樓改 7 層、「體育館」導向明衡樓 3F。
- **給使用者**：由 `fangshiwen52-hub` 安裝 Claude GitHub App 並勾選本倉庫，解除 Claude 寫入 GitHub 的 403 限制。
