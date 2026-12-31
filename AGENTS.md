# AGENTS.md — 明道中學 3D 校園導覽遊戲

> 所有本地或雲端 AI Agent（Codex、Claude Code、Antigravity 等）共用入口。**共享記憶來自本倉庫檔案，而非各自工具的聊天紀錄。**

## 必讀順序

1. `docs/SPEC.md` — 專案目標、技術棧、12 棟建築優先順序
2. `docs/SYNC_BOARD.md` — 目前進度與交接事項
3. `data/campus.buildings.json` — 建築與導覽節點資料
4. `refs/chatgpt_research.md` — 建築外觀、材質、官方地圖與來源連結

## 硬性規則

- 對象限定為 **臺中市烏日區 私立明道高級中學**（排除彰化明道大學）。
- 嚴禁編造未核實的官方網址、竣工座標或建築外觀細節；暫時性的原型配置必須明確標註 `layoutVerified: false`。
- 修改程式碼後必須通過 `npm run build`。
- 保持 `window.__MINGDAO_DEBUG__` 只讀狀態，確保 AI 與自動化測試能準確驗證尋路、碰撞與到達觸發。
- 任務結束時更新 `docs/SYNC_BOARD.md`，簡述變更內容與驗證結果。
