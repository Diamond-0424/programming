# 截游體交接紀錄

## 接手摘要（2026-11-05 更新）

目前完成 Three.js 實驗版與量測工具；下一步是實際瀏覽器驗證和三組效能比較。尚無瀏覽器 FPS 數據，正式入口仍為 p5.js。

### 接手順序與完成條件

1. 在 `m2-species` 執行 `git branch --show-current`、`git status --short`，確認分支及未提交內容。此工作樹同時含先前 Rust/Wasm 更新與本次繪圖實驗；保留兩批變更，提交、合併或推送前另向使用者確認。
2. 切換到 `drifter-4d`，執行 `node serve.cjs`。若 8080 已被占用，先確認既有服務是否正提供此目錄；前次啟動的服務不保證跨工作階段仍存活。
3. 開啟 `http://127.0.0.1:8080/three.html`，與 `index.html` 對照。確認畫面能載入且無 shader／模組錯誤，再檢查巡游、追捕合籠、碎裂、真正截面、旋轉、縮放、暫停、重設及非空白截圖。記錄實際觀察；Node 測試替身不能作為此步通過證據。
4. 開啟 `http://127.0.0.1:8080/performance.html`，同一分頁依序跑原版 p5、低特效 p5、低特效 Three。每組三輪，每輪暖機 5 秒、記錄 30 秒；下載三份含逐幀資料的 JSON。保留瀏覽器、運算後端與顯示設定，確認各組可比較。
5. 分開評估畫質調降和引擎更換的收益。低特效 p5 → Three 的 P95 幀時間降低至少 20% 才算達本次門檻；若受螢幕更新率限制，報告提交時間與卡頓比例。將實際數據、畫面差異及採用與否補進 README／notes／本交接；未達標也保留實驗結果。

### 修改位置

| 檔案 | 接手用途 |
| --- | --- |
| `sketch.js` | 共用生態更新、繪圖流程與 p5 入口；保留 JS 備援 |
| `three-main.js`、`three-renderer.js` | Three 啟動、控制、批次線段、節點 shader、截圖與釋放 |
| `experiment-config.js`、`benchmark.js` | 品質選項、固定亂數、暖機、量測與 JSON 匯出 |
| `performance.html`、`performance-report.js` | 三組測試入口與結果比較 |
| `vendor/three/` | 固定版本原始依賴、MIT 授權及雜湊清單 |
| `README.md` 的 Three.js 實驗章節 | 完整使用方法、研究來源、已知差異及 AI 揭露 |

### 驗證指令

以下指令從 `drifter-4d` 執行：

```powershell
node tests/render-paths.cjs
node tests/benchmark.cjs
node tests/rust-parity.cjs
node tests/rust-core.cjs
node --check sketch.js
Get-Content -Raw three-main.js | node --input-type=module --check
Get-Content -Raw three-renderer.js | node --input-type=module --check
git diff --check
```

前次實作的通過證據見下方實驗紀錄；本次僅整理交接文件，沒有重新執行程式測試。修改生態或特效後，再執行相關 `tests/*.cjs` 回歸。

### 尚待解決的限制

前次 Windows Computer Use 因無法可靠辨識目前瀏覽器 URL 而停止。接手時先確認工具是否恢復；若仍不可用，請使用者在實際瀏覽器完成觀察與下載量測結果，並如實保留未驗證狀態。

固定亂數但使用實際幀間隔，效能不同可能導致軌跡差異；Three 圓環、透明交疊與拖曳手感也尚待目視核對。這些都是比較結果需交代的限制。

以下保留歷史紀錄；目前工作範圍以本摘要為準。

## 2026-11-05 GitHub 同步準備

- 本次整理 2026-10-22 留下的更新：Rust/Wasm 批次物理與幾何運算、單一截游體、18 隻小生物及 6 種形體；出芽已移除。
- Rust 原始碼、bridge.js 與 drifter_core.wasm 必須一起保存；JS 備援仍保留。
- 本次執行 sketch.js 語法檢查、git diff --check 與 tests/*.cjs 全部成功，包含 1,200 步 JS/Wasm 狀態比對。
- 效能基準本次為 JS 約 394 ms、Rust 約 112 ms；僅為 Node CPU 計算，不代表瀏覽器 FPS。
- 尚需作者在瀏覽器確認追捕、合籠、碎片與暫停的實際視覺效果。
- 使用者已要求將這批更新提交並推送至 origin/main。

## 2026-11-05 Three.js 流暢度實驗

- 目前分支 `experiment/three-render-performance`；保留原有未提交變更，本次未 commit／merge／push。上節同步授權屬先前工作，本次以不自動提交為準。
- 原入口 `index.html` 保留 p5；`three.html` 為低特效 Three；`performance.html` 為三組比較導覽。執行 `node serve.cjs`，8080 本機 HTTP。
- `sketch.js` 抽出 updateSimulation / renderSimulation；ThreeRenderer 只讀繪圖狀態，renderCreature 轉交實例節點，特殊效果沿用共用幾何。Rust 原始碼／bridge／Wasm 未因本次繪圖實驗更動。
- Three 0.180.0 固定本機，附 MIT LICENSE、下載 URL 與 SHA-256。線段按線寬批次、GPU 節點圓環、擴容及離頁資源釋放、截圖即時繪製。
- 原有所有測試通過；新增 render-paths.cjs：真實 Three 幾何模組、GPU 替身，JS/Wasm 各 420 幀入口狀態一致；benchmark.cjs：三輪 5+30 秒與暫停／隱藏排除通過。Node 計算一次 JS 395 ms / Wasm 116 ms，不能當 FPS。
- 量測入口固定 900×600，等待後端就緒、重設種子與相機；兩引擎 rAF 排程（p5 量測目標 1000，避免預設 60 上限混淆）。原始逐幀 JSON 可下載，結果暫存在同一分頁 sessionStorage。三次統計取中位數，低特效 p5→Three P95 降低 20% 為門檻。
- **尚未完成**：真實瀏覽器 WebGL 執行／目視、三組 30 秒×3 效能數據、非空白截圖。Computer Use 因無法可靠辨識 Windows 瀏覽器目前 URL 而停止，不再操作或繞過限制。不能聲稱達標或正式採用。
- 後續先在使用者實際瀏覽器跑比較頁，逐組下載 JSON；檢查巡游、合籠、碎裂、截面、方向、遮擋、縮放、暫停、重設及截圖。留意 shader 圓環抗鋸齒、透明疊加和拖曳手感。特殊效果圓環仍在 CPU 計算，若未達標再依量測找瓶頸。

## 最新補充：2026-11-05 養殖箱環境分支

目前分支 experiment/tank-environment，承接上方 Three.js 實驗與原有未提交修改；沒有新增 commit／push。sketch.js 新增 TankEnvironment、TANK 參數及共用更新／繪圖掛點，tests/environment.cjs 驗證獨立環境生命週期。正式與 Three 入口均顯示淡角框、微流和捕食擾動；低特效繪製半量粒子。沒有修改生物物理或 Rust。

environment、interaction、ecosystem（三組種子各五分鐘）、render-paths（JS/Wasm）、rust-parity（1200 步）、語法與 diff 檢查通過。瀏覽器視覺及 FPS 未驗證，下一步請確認兩入口亮度／遮擋及捕食擾動，再重新量測；先前效能結果不能當本版結果。環境可用 TANK.enabled 關閉繪製。完整說明與 AI 揭露見 README 最新章節。

### 2026-11-05 後續回報

使用者回報粒子太淡且卡頓。已提高粒子亮度／線寬／短線長度，移除逐粒子 stroke 切換，加入兩入口的環境更新／繪圖開關（基準量測時鎖定）。瀏覽器存取 host 不可用，卡頓未重現或定因，不能聲稱效能修復；下一步先確認使用者入口與環境開／關對照。README 有本次 AI 揭露與驗證限制。

### 2026-11-05 環境流暢版後續修正

已找到並修正 Three 繪圖批次隨動態線寬不斷累積：固定 420 幀由 153 組降至 6 組，額外 10,000 次變化仍最多 16 組。three-renderer.js 將線寬量化為 .25～4、間距 .25；tests/render-paths.cjs 有回歸驗證。three.html 標為環境流暢版，index.html 新增入口連結。環境、互動及 JS/Wasm 繪圖狀態比對通過；尚無實際瀏覽器 FPS，不能將批次減少比例當成加速比例。使用 HTTP 入口，勿直接雙擊 three.html。

### 2026-11-12 小生物行為與空間放大

見 README 最新章節。重點：`SPACE=1.5`（sketch.js 與 three-renderer.js 的鏡頭各一處）、小生物 27 隻、`prey_step` 已改且 wasm 已重編（改 Rust 後需 `node rust-core/build.cjs`）。bridge 傳「alive」到槽 14 以對齊 JS 的鄰居判斷。測試全過；瀏覽器畫面、FPS、群聚手感待使用者目視確認，參數集中在 `FLOCK`／`STROKE`／`BODY`。

### 2026-11-12 螺旋搜尋、等斜旋轉鎖定、吃東西成長（AI 協作紀錄）

- 螺旋搜尋：不追（獵物超過 `SEARCH.sense`、飽足或冷卻）時，目標點沿對數螺旋 r=a·e^(bθ) 前進，身體追著它；長到 `maxRadius` 就換新中心與新平面。身後留漸淡發光軌跡（`CREATURE_LOOK.spiral*`）。
- 等斜旋轉鎖定：追捕與開合籠時，骨架／內核／環面結做 (x1,x2)、(x3,x4) 同角度旋轉，節點沿 Hopf 纖維流動並拖出彗尾（`lock*`、`streak*`）。只改繪圖層，碰撞仍用原 section，Rust 未動。
- 成長：每捕一隻 `GROW.meal`，慢慢消化 `GROW.decay`；體型 ×1～1.55，碰撞半徑跟著變。狀態列顯示體型倍率。
- 新增 `tests/search-lock.cjs`；全部既有測試通過。瀏覽器目視、FPS 未驗證；成長五分鐘內就接近上限，若太快請調 `GROW`。`SEARCH.sense` 若過小（實測 120×SPACE）會讓捕捉次數大減，現用 200×SPACE。

## 暫存交接整併（2026-12-09）

以下原本寫在 `%TEMP%`，2026-12-09 逐字併入（只調整標題層級），最新的在前。內容是**當時的狀態**，開工時用 `git status`、`git log` 查證。文中 `%TEMP%` 的交接路徑已失效，原文在 `C:/Users/USER/.agents/backup-20261209-handoff/temp/`。

### 交接：截游體 Three.js 版發佈到 GitHub Pages

更新日期：2026-12-06
Repo：`C:\Users\USER\OneDrive\Desktop\GitHub\programming`（遠端 https://github.com/Diamond-0424/programming，公開）

#### 使用者背景
- 科技藝術大二，零程式基礎，正在修「物件導向程式設計」。
- 一律用繁體中文（台灣）回答，逐段解釋。
- 課堂 AI 公約、交付規則和 AI 揭露規則都在 `AGENTS.md`，開工前先讀。

#### 目標
讓其他人透過 github.io 打開 m4 的截游體 Three.js 版（`m4-population/drifter-4d/three.html`，含聲音 `audio.js`）。

#### 已完成
- 使用者同意後，把 `m4-population/drifter-4d/` 和根目錄的 `.nojekyll` 提交到 `main` 並推送，提交是 `72fab33`。
- 使用者在 Settings → Pages 開啟了 Pages（來源設成 main / root）。
- 2026-12-06 檢查：API 回報 `has_pages: true`。下面兩個網址都回 HTTP 200：
  - https://diamond-0424.github.io/programming/m4-population/drifter-4d/three.html
  - …/m4-population/drifter-4d/rust-core/drifter_core.wasm
- 一開始使用者回報 404，原因是當時 Pages 還沒開啟。開啟後就正常了。

#### 尚未完成／待確認
1. **還沒在瀏覽器實際看過線上版**：HTTP 200 只代表檔案拿得到，請使用者打開網址確認。要檢查畫面有沒有載入、能不能旋轉和縮放、截面模式、聲音、截圖；有錯誤就看 F12 Console。
2. **「回到 p5 原版」連結會 404**：`three.html` 裡的連結指向 `index.html`，但 m4 和 m3 的 drifter-4d 資料夾都沒有這個檔案（本機原本就有這個問題）。已經問使用者要不要拿掉或改掉，還沒得到回覆。
3. **AI 揭露**：提醒使用者在 `m4-population/README.md` 補一筆：Claude Code／2026-12-05／協助發佈到 GitHub Pages。
4. **git 狀態**：目前在 `main` 分支（原本在 `experiment/tank-environment`）。工作區有一些沒提交的變更，都是刻意沒動的，提交或刪除前要先問使用者：
   - 修改：`m3-creature/drifter-4d/HANDOFF.md`、`sketch.js`
   - 刪除：`m2-species/m2-簡報.pdf`
   - 未追蹤：`m3-creature/114590016/`、`m3-creature/drifter-4d/presentation/`、`tests/search-lock.cjs`、`m3-creature/m3-簡報.pdf`
5. 這台電腦沒有裝 GitHub 的命令列工具 `gh`。GitHub 網頁上的設定只能請使用者自己操作；公開資訊可以用 `curl` 呼叫 api.github.com 查。

#### 相關檔案
- 專案交接：`m4-population/drifter-4d/HANDOFF.md`（效能實驗的後續步驟）
- 專案說明：`m4-population/drifter-4d/README.md`
- 本機預覽：在 `m4-population/drifter-4d` 執行 `node serve.cjs`，再開 http://127.0.0.1:8080/three.html

#### 建議呼叫的 Skills
- `collaboration-learning`：依全域 CLAUDE.md，延續專案工作時要載入。
- `run`：需要實際啟動並在瀏覽器檢查頁面時使用。
- `claude-in-chrome` 或 `anthropic-skills:built-in-browser`：需要代替使用者打開線上網址、看 Console 時使用（要先徵得使用者同意）。
- `diagnosing-bugs`：線上版載入失敗或出錯時使用。

---

### 交接：drifter-4d 配音「去電玩感」（2026-12-03）

接續前一份交接 `C:\Users\USER\AppData\Local\Temp\drifter-4d-audio-handoff.md`（2026-12-02 配音首次實作）。專案位置、分支、架構重點、尚未追蹤的 git 狀態都以那份為準，這裡不重複。

回應語言：繁體中文（台灣）。使用者是零程式基礎的科技藝術大二生，解釋要逐段、白話。反思與設計理由要由使用者自己寫（`AGENTS.md` 課堂公約）。

#### 這次做了什麼
使用者回饋：「感覺現在聲音有點太像電子遊戲了」。
- 修改了 `audio.js` 的合成方式：拿掉方波和鋸齒波，加上總低通與殘響，並重新設計每個事件的聲音。事件偵測（`detect`/`snapshot`）和觸發時機沒有改。
- `sketch.js` 的 `AUDIO` 新增 `tint`、`reverb`、`reverbSeconds`；`absorbGap` 從 1/30 改成 `.05`
- `tests/audio.cjs` 的假 AudioContext 補上 `createConvolver`
- 逐項修改內容與 AI 揭露：`README.md` 最後一節「2026-12-03 配音去電玩感」
- 修改前的備份：`C:\Users\USER\AppData\Local\Temp\claude\591f5c67867d34e9\b33bc72c-2116-4816-ac7c-fc425e8e0191\scratchpad\audio.before.js`（scratchpad 可能被清掉）

#### 狀態
- 全部 `tests/*.cjs` 都通過
- **未驗證實際聽感**，使用者還沒戴耳機聽過新版本。不要宣稱已經聽過或驗證過。
- 沒有 commit 或 push

#### 下一步
1. 等使用者聽新版的回饋。如果是針對某個事件，就只改 `audio.js` 的 `play()` 裡對應的 `case`；如果是整體太悶、太乾或太濕，先調 `AUDIO.tint`／`reverb`／`reverbSeconds`；音量平衡調 `AUDIO.levels`
2. 每次修改後執行 `node tests/audio.cjs`，並在 README 補上 AI 揭露
3. 不要替使用者寫聽感評語或設計理由（`notes.md` 的「我的設計理由」「聽完的感受」）
4. 前一份交接裡還沒解決的事項依然有效：缺少 `index.html` 的連結問題、要提交前先詢問使用者

#### 建議載入的 Skills
- `collaboration-learning`：延續專案工作時，依全域 CLAUDE.md 規定先載入
- `run`：需要啟動 `three.html` 確認畫面或主控台錯誤時
- `diagnosing-bugs`：使用者回報沒聲音、爆音或卡頓時
- `grilling`：如果要重新討論整體聲音的方向時（例如要偏有機的生物聲，還是偏科學儀器聲）

---

### 交接：截游體觀測站配音（Web Audio）

日期：2026-12-02　回應語言：繁體中文（台灣），使用者是零程式基礎的科技藝術大二生，解釋要逐段、白話。

#### 位置與狀態

- 專案：`C:\Users\USER\OneDrive\Desktop\GitHub\programming\m4-population\drifter-4d`
- 分支：`experiment/tank-environment`。**沒有 commit、沒有 push**（使用者要求不自動提交）。`m4-population/drifter-4d/` 整個資料夾還沒被 git 追蹤（是從 m3 複製過來的）。工作樹裡還有其他人留下的未提交修改（m2/m3），不要動。
- m4 的 `drifter-4d` 只有 `three.html`，沒有 `index.html`（p5 原版）；頁面上「回到 p5 原版」的連結會失效。使用者沒有回答這是否刻意，可以再確認。
- M4 截止：2026-12-03 15:30。使用者說配音「先不管」是否算進 M4 交付。

#### 已完成（細節見檔案，不在此重複）

- 設計共識（16 題問答的結論）、選型研究與來源、聽覺驗收清單：`notes.md` 最上方「2026-12-02 觀測站配音」章節
- 實作說明、驗證範圍、AI 揭露：`README.md` 最後一節
- 程式：`audio.js`（新）、`sketch.js`（`AUDIO` 參數約第 1060 行；`updateSimulation` 結尾掛點；`resetSimulation` 呼叫 reset）、`three.html`（聲音勾選框 `#sound`、音量滑桿 `#volume`、載入 `audio.js`）
- 測試：`tests/audio.cjs`（假的 AudioContext）。16 個 `tests/*.cjs` 全部通過（2026-12-02）

#### 尚未完成／下一步

1. **使用者實際聽**：執行 `node serve.cjs` → 開 `http://127.0.0.1:8080/three.html` → 勾選「聲音」→ 照 `notes.md` 的清單逐項確認。目前沒有任何聽感、音量平衡或 CPU 負擔的驗證，不要宣稱已經聽過或驗證過。
2. 依使用者的回饋調整：音量比例改 `sketch.js` 的 `AUDIO.levels`；音色改 `audio.js` 的 `play()` 各個 case；持續音層改 `updateLayers()`。改完後重跑 `node tests/audio.cjs` 和其他相關測試。
3. 使用者自己要寫 `notes.md` 裡的「我的設計理由」與「聽完的感受」。課堂公約規定：反思、設計理由只能由作者自己寫，AI 只能幫忙調整結構和文句。
4. 若要提交，先問使用者，並一併處理 m4 資料夾還沒被 git 追蹤的問題。

#### 架構重點（修改前先知道）

- `audio.js` 的 `detect(prev,cur)` 是純函式，只比較兩幀的快照產生事件；`play(e)` 負責合成；`observe()` 把兩者串起來。只讀生態狀態，有聲音和沒聲音時生態結果一致（測試有檢查）。
- `AUDIO`、`TANK`、`LIFE`、`PARAMS` 是 classic script 的全域 `const`，`audio.js` 直接引用。`three.html` 使用打包檔 `three-bundle.js`，所以這次刻意沒有改 `three-main.js`（改了就要重新打包）。
- 效能量測模式（`?bench`）無法開啟聲音；暫停時只保留底噪；切到其他分頁時 `ctx.suspend()`。

#### 建議使用的 Skills

- `collaboration-learning`：開工時依使用者的全域 CLAUDE.md 規定載入（memory MCP 搜尋 `collaboration-profile` 時目前沒有結果）
- `diagnosing-bugs`：使用者回報聲音不對、爆音或卡頓時使用
- `run`：需要啟動頁面確認時使用（之前的交接紀錄顯示瀏覽器自動化工具可能不可用，要如實說明）
- `grilling`：如果要重新討論聲音設計方向時使用

---

### Handoff：m4-population / drifter-4d：減少食物數量

日期：2026-12-02　分支：`experiment/tank-environment`（尚未 commit）

#### 使用者與規則
- 科技藝術系大二學生，沒有程式基礎。一律用繁體中文（台灣）回答，解釋要逐段講。
- 課堂 AI 公約寫在 repo 根目錄的 `AGENTS.md`：反思和設計理由要由使用者自己寫，每次 AI 協作都要記進當站 `README.md` 的 AI 揭露欄。
- 專案背景請先讀 `m4-population/drifter-4d/HANDOFF.md`、`README.md` 和 `notes.md`。這份交接沒有重複寫那些檔案的內容。

#### 這次對話完成的事
- 使用者要求「稍微減少旁邊食物的數量」。
- `m4-population/drifter-4d/sketch.js`（約第 288–289 行）：小型食物的迴圈從 `i<21` 改成 `i<12`，旁邊加了註解。食物總數從 27 隻變成 18 隻（6 隻大的不變，小的 12 隻），6 種形狀都還在。
- `m4-population/drifter-4d/tests/population.cjs`：測試規定的總數從 27 改成 18。
- `tests/` 裡的所有 `*.cjs` 都跑過並通過，包括 `rust-parity.cjs`（約需 2 分鐘以上）和 `ecosystem.cjs`。
- Rust 核心（`rust-core/`）的食物數量是跟著 JS 傳進去的，所以這次不用改。

#### 待辦
1. 等使用者在瀏覽器確認新的數量是否合適（GPU 畫面測試驗證不到）。如果要再調整，改 `sketch.js` 的迴圈上限，並同步改 `population.cjs` 的總數（6 + N）。
2. 提醒使用者把這次修改寫進 m4 `README.md` 的 AI 揭露欄（Claude Code／2026-12-02／減少食物數量）。內容要由使用者自己決定，不要代寫反思。
3. 使用者還沒有要求 commit，不要主動 commit。

#### 測試指令
```bash
cd m4-population/drifter-4d/tests && for f in *.cjs; do echo "== $f"; node "$f" | tail -3; done
```
（全部跑完會超過 2 分鐘，記得設長一點的 timeout，或放到背景執行。）

#### Suggested skills
- `collaboration-learning`：延續專案前，依全域 CLAUDE.md 載入（`C:/Users/USER/.agents/skills/collaboration-learning/SKILL.md`）。
- `run`：需要開啟頁面截圖、確認畫面時使用（`serve.cjs` 開在 127.0.0.1:8080，頁面是 `three.html`）。
- `tdd`：如果接著要改生態行為的參數，先調整測試再改程式。
