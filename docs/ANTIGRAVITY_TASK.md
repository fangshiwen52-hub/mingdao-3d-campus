# Antigravity 任務：讓樓和人物更真實（PR 18 之後分 7 批）

【明道城：擬真任務補充指揮，2027-01-01 下午 3 點 40 分版】
我先前給你的 12 項擬真技術照做，這一份補充起點、順序、限制和驗收。兩邊不一致時以這份為準，更早的指令作廢。你直接改程式，Claude 負責規劃和檢查你的 PR。

一、每次開工前先做
1. 執行 git fetch，重讀 origin/claude/project-thread-p7x1r7 的這份任務檔，以及 origin/claude/new-character 的 docs/SYNC_BOARD.md。Claude 的檢查意見寫在那裡，不會寫在 PR 留言。
2. 把最新的 origin/claude/new-character 合併進你還沒合併的分支，由 PR 18 開始依序往後併，並推上 GitHub。目前最新是 5b1b434（如意舞台、明仁樓北側門廳、明誠樓中段通道與兩側樓梯、校歌牆、樓梯寬度）。有衝突時保留對方的舞台、護欄、校歌牆、樓梯、動線、碰撞和資料，只接上你的外觀改動。不要強制推送，也不要整檔覆蓋。
3. 先修檢查紀錄和下面「待修」列出的問題，再做下一批。
4. 不要直接推 main。

待修
- PR 18：EffectComposer 的畫布沒有多重取樣，電腦版邊緣有鋸齒，路面白線變成虛線。請改成：
  new EffectComposer(renderer, new WebGLRenderTarget(w, h, { type: HalfFloatType, samples: 4 }))
  w、h 用實際繪圖尺寸，視窗改變大小時也要跟著更新。修好後依序併到 PR 19 和之後的分支。

二、分 7 批慢慢加，每批一個 PR
使用者試玩後說：臉型和身體不自然，建築細節看不出變好。所以先做最看得出來的。

### 第 1 批：環境光遮蔽（Ambient occlusion）、程序化噪點（Procedural noise）

- 樑下、柱腳、窗框內側、走廊天花與牆交界要看得到暗邊。電腦用 GTAOPass 自己的法線與深度，並可關閉。地面材質不寫深度，直接讀主畫面深度會失敗。排除天空、樹葉卡片和透明物。
- 白牆要有大範圍的深淺不均、窗台和女兒牆下的雨痕、牆腳的髒污，用世界座標打散重複。environment.ts 已用 onBeforeCompile 做樹葉擺動，不要蓋掉。

### 第 2 批：人物的臉和身體（自成一個 PR，不混入其他改動）

- 照「給 Antigravity：人物」的 10 項對照表逐項改，包含皮膚的簡化透光（Subsurface scattering）。
- 附正面、45 度、全身、走路四張近照，改前改後並排；手機簡化版附全身一張。

### 第 3 批：粗糙度貼圖（Roughness map）、天空環境光（HDRI sky）

- 玻璃要反射天空和對面的樓，深淺隨角度變；同一排窗有開有關，簾子高低不同。補牆面、地面和金屬的粗糙度。四種天氣都要對。

### 第 4 批：建築逐棟細節，補足法線貼圖（Normal maps）和調色（Color grade）

- 照「給 Antigravity：建築細節」的逐棟表做，對照使用者附上的「照片與遊戲對照圖.pdf」，每頁左邊是真實照片。
- 可以在 world.js 加立面外觀零件，例如橫樑、窗框、格柵和浪板，但不可以影響碰撞。
- 調色後牆要維持白色，招牌紅和跑道藍不可偏色。

### 第 5 批：柔和陰影（Soft shadows）、樹葉透光（Subsurface scattering）

- 陰影維持每 3 格重畫一次。樹葉背光透亮即可，陰天和雨天關掉。

### 第 6 批：粒子（Particles）、平面反射（Planar reflection）

- 落葉和飄塵少量即可。反射只用在水池和雨天積水，並限制範圍與解析度。

### 第 7 批：體積光（Volumetric light）、動態模糊（Motion blur）

- 體積光用樹間的淡光束模擬。動態模糊預設關閉，只放在選項裡，因為轉鏡頭時會看不清招牌。

每批做完、測試全過、PR 發出後，從這一批的分支接著做下一批，不用等我。開始下一批前，先讀檢查紀錄，有新意見就先修。測試沒過就停在這一批，告訴我卡在哪裡。

三、手機不能變卡（pointer: coarse）
- 手機不開：即時環境光遮蔽、法線貼圖、平面反射、體積光、動態模糊。粒子減量。
- 同一地點最多 45 萬個三角面、370 次繪製。
- 保留 environment.ts 的自動降畫質，降級時先關新效果。

四、檔案範圍
- 可以改：src/game/ 的 bodyMesh.ts、character.ts、students.ts、environment.ts、engine.ts 的繪圖設定，src/game/world/kit.js 的材質，src/game/world/world.js 的樹、材質與立面外觀零件。
- 不要改：gen.py、src/data/、world.js 裡的藍天舞台、如意舞台、校歌牆、樓梯和 trackRail、campusBuilder.ts、pathfinding.ts、directions.ts、房間與地點資料、tests/、world.js 的 solid()、surface()、slabs 碰撞與樓板、__MINGDAO_DEBUG__ 和 __MINGDAO_TEST__。
- 招牌、門牌和路線光點不可以被任何效果遮住。

五、素材規則
- 學校照片只能比對，不可當貼圖，也不可放進儲存庫或 PR。素材要自製或 CC0，來源寫進 assets/CREDITS.md。
- 蠡海、明誠、明教三棟沒有清楚照片，不要猜外觀。不做真人的長相。

六、每個 PR 都要通過並附上結果
- npm run build 零錯誤。
- 執行 npm run preview -- --port 4179，另開終端機跑 node tests/walk.mjs，以及 node tests/challenge.mjs（電腦一次，設定環境變數 PHONE=1 再一次）。
- 手機尺寸下搖桿能走。
- 人眼高度（1.7 公尺）、同一地點、同一天氣的改前改後並排截圖。看不出差別，就不算完成。
- 真顯示卡的平均與最低幀數。真手機沒測就寫「未測」。
- 第 1 批和第 7 批另外連玩找路挑戰 20 分鐘，記錄有沒有重新載入和 Console 訊息。
- 沒做完或沒測到的直接寫明。

7 批都做完後，回報每批的 PR 連結。