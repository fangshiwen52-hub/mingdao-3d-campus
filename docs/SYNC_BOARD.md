# 跨 AI 同步交接板（SYNC_BOARD）

> 每次由 Antigravity / Claude / ChatGPT Plus / Gemini Pro 完成階段性工作後，更新這份檔案，讓下一個接手的 AI 不用重問背景。

## 最新狀態

- **最後更新**：2026-12-31
- **目前階段**：階段 2 → 3 交接（`main` 已是 `f2a2339`，PR #1–#3 已合併）
- **資料真實度**：
  - 12 棟主建築配置已依 2026-10-01 官方校園地圖向量圖重建（比例與 OpenStreetMap 輪廓核對差約 0.7%，`layoutVerified: false`）。
  - 明謹樓 7 層、「體育館」導向明衡樓 3F 已於 PR #3 更正。

## 分工邊界提醒

- **Claude**：`data/`、`src/data/`、`src/game/campusBuilder.ts`、`src/game/textures.ts`、`src/game/pathfinding.ts`、`tests/`
- **Antigravity**：`src/main.ts`、`src/game/engine.ts`、`src/game/character.ts`、`src/ui/`
- **ChatGPT Plus**：`docs/content/`
- **Gemini Pro**：`refs/`

## 已完成紀錄

| 日期 | 執行者 | 完成內容 | 相關檔案 / 提交 |
| :--- | :--- | :--- | :--- |
| 2026-12-29 | Antigravity | 建立 Public GitHub 倉庫 `mingdao-3d-campus`、區域分夾結構與模板 | `b84f053` |
| 2026-12-29 | ChatGPT Pro + Antigravity | 導入 12 棟主建築調查報告與 15 個 `refs/buildings/` 分區夾 | `e8217ea` |
| 2026-12-31 | Antigravity + Claude Code | 建立 Web 3D MVP 原型並完成首輪審查修復 | `59feee6` |
| 2026-12-31 | Antigravity | PR #2：解除寫死版面座標、新增關閉提示模式、搜尋結果顯示棟別與樓層 | `553e761` |
| 2026-12-31 | Claude | PR #3：依 2026-10-01 官方地圖重建校園與 12 棟建築、更新明謹樓 7 層與體育館位置 | `f2a2339` |
| 2026-12-31 | **Antigravity** | **新分支 `feat/playtest-acceptance-mode`（僅動負責檔案）**：① 實走新版官方地圖並完成小地圖/出生點/鏡頭檢查；② 修復靠近光柱邊緣會將畫面切半的顯示問題（依鏡頭距離平滑淡出）；③ 新增「試玩驗收模式」（強制關閉提示、從 `src/data/` 動態抽 5 題、紀錄抵達/跳過/耗時/步跡座標、結束顯示結果卡並支援下載匿名 JSON，不含姓名個資）；④ 完成桌面 `1280×720`、手機直向 `390×844`、手機橫向 `844×390` 三尺寸實測並補齊橫向 CSS。 | 本分支 PR |

## 實測發現問題（交給 Claude，Antigravity 未修改 Claude 負責檔案）

1. **第一校門出生點正對中柱**：從出生點 `(-2.4, -24.7)` 按 `W` 直走會直接撞上第一校門拱門內約 `(-2, -10)` 的中柱，需左右繞開才能進廣場（上方拱頂未穿鏡）。建議調整 `CAMPUS_META.spawn.x` 偏移到車道/通道中央，或確認校門中柱位置。
2. **明遠樓傳送/抵達節點壓在藍色跑道外緣**：東南角 `明遠樓` 入口 `(84, 238)` 位於 Blue Run 跑道外緣與磚地交界處，傳送時人物會站在跑道邊線/路緣上。
3. **明倫堂傳送距離過近，直牌頂端裁切**：傳送至 `(80, 108)` 時，因面向高聳紅磚西牆太近，`明倫堂` 直式樓名最上方「明」字略超出 `1280×720` 視口上緣（退後或拉遠即可看全）。
4. **小地圖與跑道比例驗證通過**：新版 `f2a2339` 小地圖完整包納斜向中山路、12 棟建築與 Blue Run 橢圓跑道，比例自然、無裁邊；從第一校門往南看的出生朝向與官方地圖一致。
5. **待接資料（Stages 3–4）**：`startPlaytest()` 目前從 `src/data/campus.ts` 的 `getAllDestinations()` 動態抽題（不含寫死 ID）；待 Claude 接入 63 個編號地點與 ChatGPT 完成 10 個找路任務後，可直接傳入任務清單替換隨機抽題。
