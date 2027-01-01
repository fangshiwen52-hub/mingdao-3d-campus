# Antigravity 任務：分 6 批加入 12 項擬真技術

【明道城：擬真任務補充指揮，2027-01-01 下午 3 點 10 分版】
我先前給你的 12 項擬真技術照做，這一份補充起點、順序、限制和驗收。兩邊不一致時以這份為準，更早的指令作廢。你直接改程式，Claude 負責規劃和檢查你的 PR。

一、先接好 PR 18，不用另開重做
1. 執行 git fetch，讀 origin/claude/new-character 的 docs/SYNC_BOARD.md 兩節：「Claude 檢查紀錄：PR 18」和「擬真優化交接給 Antigravity」。
2. 在 feat/threejs-visual-upgrade 執行 git merge origin/claude/new-character，把新人物併進來。有衝突時保留對方的人物、動線、碰撞和資料，只接上你的外觀改動。不要強制推送，也不要整檔覆蓋。
3. 依檢查紀錄修好 PR 18：法線貼圖、樹葉透光、調色和光束要改，天空接縫可以保留。推到同一個 PR。
4. PR 18 修好後，從它的分支接著做第 1 批。PR 18 已經做過的項目，輪到該批時只補不足的部分，不用重做。
5. 每次開工前都重讀檢查紀錄。Claude 的意見寫在那裡，不會寫在 PR 留言。
6. 不要直接推 main。

二、分 6 批慢慢加，每批一個 PR

### 第 1 批：環境光遮蔽（Ambient occlusion）、調色（Color grade）

- 電腦用 GTAOPass 自己的法線與深度，並可關閉。地面材質不寫深度，直接讀主畫面深度會失敗。排除天空、樹葉卡片和透明物。
- 調色後牆要維持白色，招牌紅和跑道藍不可偏色。

### 第 2 批：程序化噪點（Procedural noise）、法線貼圖（Normal maps）

- 牆面、地面加入雨痕、髒污和深淺變化，用世界座標打散重複。environment.ts 已用 onBeforeCompile 做樹葉擺動，不要蓋掉。

### 第 3 批：粗糙度貼圖（Roughness map）、天空環境光（HDRI sky）

- 補牆面、地面和金屬的粗糙度，讓玻璃反射得到天空和建築輪廓。四種天氣都要對。

### 第 4 批：柔和陰影（Soft shadows）、次表面散射（Subsurface scattering）

- 陰影維持每 3 格重畫一次。樹葉背光透亮、皮膚邊緣偏暖即可，用簡化做法。同時改善人物偏僵的表情和衣襬皺褶。

### 第 5 批：粒子（Particles）、平面反射（Planar reflection）

- 落葉和飄塵少量即可。反射只用在水池和雨天積水，並限制範圍與解析度。

### 第 6 批：體積光（Volumetric light）、動態模糊（Motion blur）

- 體積光用樹間的淡光束模擬。動態模糊預設關閉，只放在選項裡，因為轉鏡頭時會看不清招牌。

每批做完、測試全過、PR 發出後，從這一批的分支接著做下一批，不用等我。開始下一批前，先讀檢查紀錄，有新意見就先修。測試沒過就停在這一批，告訴我卡在哪裡。

三、手機不能變卡（pointer: coarse）
- 手機不開：即時環境光遮蔽、法線貼圖、平面反射、體積光、動態模糊。粒子減量。
- 同一地點最多 45 萬個三角面、370 次繪製。
- 保留 environment.ts 的自動降畫質，降級時先關新效果。

四、檔案範圍
- 可以改：src/game/ 的 bodyMesh.ts、character.ts、students.ts、environment.ts、engine.ts 的繪圖設定，src/game/world/kit.js 的材質，src/game/world/world.js 的樹與材質。
- 不要改：src/data/、campusBuilder.ts、pathfinding.ts、directions.ts、房間與地點資料、tests/、world.js 的 solid()、surface()、slabs 碰撞與樓板、__MINGDAO_DEBUG__ 和 __MINGDAO_TEST__。
- 招牌、門牌和路線光點不可以被任何效果遮住。

五、素材規則
- 學校照片只能比對，不可當貼圖，也不可上傳。素材要自製或 CC0，來源寫進 assets/CREDITS.md。
- 蠡海、明誠、明教三棟沒有清楚照片，不要猜外觀。不做真人的長相。

六、每個 PR 都要通過並附上結果
- npm run build 零錯誤。
- 執行 npm run preview -- --port 4179，另開終端機跑 node tests/walk.mjs，以及 node tests/challenge.mjs（電腦一次，設定環境變數 PHONE=1 再一次）。
- 手機尺寸下搖桿能走。
- 同一地點、同一天氣的改前改後截圖。晴天看不出差別，就不算完成。
- 真顯示卡的平均與最低幀數。真手機沒測就寫「未測」。
- 第 1 批和第 6 批另外連玩找路挑戰 20 分鐘，記錄有沒有重新載入和 Console 訊息。
- 沒做完或沒測到的直接寫明。

6 批都做完後，回報每批的 PR 連結。