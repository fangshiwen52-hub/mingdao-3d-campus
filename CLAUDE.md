# CLAUDE.md — 明道中學 3D 校園導覽遊戲

> 這個專案的「共同記憶」就是本倉庫中的檔案（不會跨 App 隱式共享聊天紀錄）。開始任何任務前，請先讀以下檔案：

1. `docs/SPEC.md` — 專案目標、技術架構與建模優先順序
2. `docs/SYNC_BOARD.md` — 最新進度、各 AI 已完成項目與待辦交接
3. `data/campus.buildings.json` — 已核實的 12 棟主建築與地標資料
4. `refs/chatgpt_research.md` — 外觀特徵、材質、官方平面圖與照片來源

## 開發規範

- **學校確認**：臺中市烏日區 私立明道高級中學（中山路一段497號），切勿混淆為明道大學。
- **誠實標註**：尚未從 2025 官方導覽地圖 PDF 或衛星圖精確量測的座標，必須標註為示意佈局（`layoutVerified: false`），不得假稱為實測竣工座標。
- **技術棧**：Vite + TypeScript + Three.js（純 Web 3D，免下載即可在電腦與手機瀏覽器開啟）。
- **自動化驗收介面**：請維持 `window.__MINGDAO_DEBUG__` 只讀除錯介面（座標、朝向、目標、距離、是否卡住、建築清單），方便人類與 AI 自動遊玩測試。
- **完成任務後**：執行 `npm run build` 確認零錯誤，更新 `docs/SYNC_BOARD.md`，再由使用者或主控確認後推送 GitHub。
