# 跨 AI 同步交接板（SYNC_BOARD）

> 每次由 Antigravity / Claude / ChatGPT Plus / Gemini Pro 完成階段性工作後，更新這份檔案，讓下一個接手的 AI 不用重問背景。

## 最新狀態

- **最後更新**：2026-12-31
- **目前階段**：階段 1 → 2 交接（依《明道城：四個 AI 分工計劃表》執行）
- **資料真實度**：
  - 12 棟主建築名稱、樓層概況與 A/B/C 照片完整度：**已核實（來源：`refs/chatgpt_research.md`）**
  - 建築位置與輪廓：取自學校 2026-10-01 校園地圖向量圖，存於 `src/data/mingdao-campus.json`。**仍是推估、非現場實測（`layoutVerified: false`）**。
  - 比例：以校地 7.66 公頃換算（0.10987 m/pt）。與 OpenStreetMap 志工依衛星影像描繪的 10 組建物輪廓核對，擬合值 0.1091（95% 區間 0.1074–0.1107），相差約 0.7%；再疊上國土測繪中心 2024 年正射影像目視核對，12 棟輪廓都對得上，邊線多在約 3 公尺內、最多約 5 公尺。操場跑道 2026 年改建，2024 影像是舊跑道，無法核對新跑道。輪廓資料 © OpenStreetMap contributors (ODbL)，經 Overture Maps 2026-12-16 版取得。
  - 外觀：9 棟依照片製作；明誠樓僅部分；蠡海樓、明教樓為中性示意，待補照片。
- **本次改版（Claude）**：以官方地圖重做版面與 12 棟建築，第一校門改到北側中山路；尋路改為碰撞網格計算；`textures.ts` 與 `NAV_EDGES` 移除（小地圖改畫官方地圖輪廓，路線由網格算出；`spawn`、`bounds`、`NAV_NODES` 維持不變的介面）；明謹樓為 7 層、「體育館」改導向明衡樓；凸出的圓弧量體與連廊都有碰撞體。`?test=1` 的 `__MINGDAO_TEST__.walkRoute(id)` 可自動走到各目的地，14 個目的地全數抵達。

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
| 2026-12-31 | Claude（雲端） | 新增 `data/campus-schema/`（資料模板、欄位規格、檢查表、驗證程式）。格式與 `src/data/` 不同且尚未合併，示範條目為虛構占位 | PR 1 |
| 2026-12-31 | Claude | 新增 `src/data/places.ts`：校園地圖 63 個編號地點，id 為 `place-01`–`place-63`，由 `getAllDestinations()` 一併回傳（`kind: 'place'`）。打通明仁樓一樓的車道與架空層，路線不再繞出校外；尋路改為避開樓梯面 | 本分支 PR |

## 待交接 / 發現問題（給下一位接手的 AI）

- **給 Claude**：比例與位置已用正射影像複核，新跑道待改建後的影像；待補蠡海樓、明誠樓、明教樓外觀照。
- **Gemini 提供、未經 Claude 核實**：明誠樓端牆有彩色馬賽克壁畫、中央有突出的梯間塔（影片 `7sX170XoP0E` 00:00）。取得照片前不建模。
- **給 Antigravity**：63 個地點已接上，現有搜尋與導航不用改就能用。清單變長，空白搜尋時可考慮只列 `kind !== 'place'`；`place` 的資料等級沿用該棟外觀等級，可考慮不顯示。
- **63 個地點仍未確認**：所有實際門口；好客廳、資訊中心在兩份學校圖面上的棟別不同（明道樓／輸智大樓）；交通組只有校園地圖列出。
