# Antigravity 任務：讓樓和人物更真實（PR 18 之後分 7 批）

【明道城：擬真任務補充指揮，2027-01-01 下午 5 點版】
我先前給你的 12 項擬真技術照做，這一份補充起點、順序、限制和驗收。兩邊不一致時以這份為準，更早的指令作廢。你直接改程式，Claude 負責規劃和檢查你的 PR。

一、現在的起點
1. 第 1 到 5 批（PR 18 到 23）和 PR 24 都已合併進 main。基準是最新的 origin/main（目前 1b56355）。
2. 每次開工前執行 git fetch，重讀 origin/claude/project-thread-p7x1r7 的這份任務檔，以及 origin/main 的 docs/SYNC_BOARD.md。Claude 的檢查意見寫在交接板，不會寫在 PR 留言。
3. PR 27（claude/stairs-windows-camera）正在等使用者同意合併，含樓梯、教室窗戶、鏡頭和天空光遮蔽。等它進 main 後，再做第 6 批的併入；還沒合併前，不要先併它的分支。
   第 6 批（PR 26）：PR 27 合併後，把 origin/main 合併進 feat/batch6-particles-reflection，推送，並把 PR 的目標分支改成 main。衝突時，版面資料、舞台、護欄、校歌牆、樓梯、動線和碰撞以 main 為準。不要強制推送，也不要整檔覆蓋。
4. 第 7 批：PR 26 併入 main 的內容後，從它的分支開 feat/batch7-beams-motion-blur。如果 PR 26 已合併，就從最新的 main 開。
5. 不要直接推 main，也不要自己合併 PR。檢查和合併由 Claude 處理。

這些由 Claude 負責，請不要改
- 教室窗戶的透視效果：kit.js 的 seeThrough()。
- 所有樓梯。
- src/game/skylight.ts：新的天空光遮蔽，載入時計算，手機也有，不要另外再做一套。
- engine.ts 的 followStairs()，以及鏡頭的跟隨、角度和碰撞。動態模糊只能做成獨立的後製效果。
- 帶路功能：使用者決定「帶我走」和路線光點一定保留，「下一個地標」提示先不做。不要改帶路方式。

待補
1. 真顯示卡的型號、平均與最低幀數：第 1 到 5 批合併後（1b56355）和第 6 批各量一次。
2. 人物如果還有鼻子、嘴巴、眨眼白框、衣襬或膝蓋的問題，以交接板的最新意見為準，另開一個 PR，不要混進第 6、7 批。
3. PR 26 的反射和落葉不可遮住招牌與路線光點。自動降畫質時先關反射，再減少落葉。

第 1 到 5 批的說明留著供核對，不用重做。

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

- 不要再用平面光片或卡片做光束。使用者看到的是懸空的黃布，原有的光束已由 Claude 移除。
- 體積光改成傍晚時朝太陽方向的淡淡霧光，只在電腦開，整個畫面看不到任何邊緣或面片。做不到自然就跳過，在 PR 說明原因，不算缺件。
- 動態模糊預設關閉，只放在選項裡，因為轉鏡頭時會看不清招牌。

第 6 批推送後可以直接接著做第 7 批。第 7 批做完就停下來等檢查。測試沒過就停在那一批，說明卡在哪裡。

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