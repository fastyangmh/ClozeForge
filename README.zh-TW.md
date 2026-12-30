# ClozeForge

[English](README.md) · [產品規格](https://github.com/fastyangmh/ClozeForge/issues/1) · [領域詞彙](GLOSSARY.md) · [架構決策](docs/adr/) · [MIT 授權](LICENSE)

**把 Markdown 筆記變成主動回憶練習。** ClozeForge 是一款規劃中的本機優先網頁應用程式，適合習慣用 Markdown 整理技術筆記的人。你可以直接在原文中作答，卡住時逐步取得提示，再集中複習想不起來的內容。

> **專案進度 — 應用程式基礎。** 已提供靜態應用程式骨架與本機驗證流程。下列學習功能仍在規劃中。

## 一次練習會如何進行

假設你直接匯入這份筆記。

```markdown
## Redis

Redis 預設使用連接埠 6379。
本機範例也使用連接埠 6379。
```

如果設定規則只練習連接埠號碼，兩處 `6379` 都會隱藏，答對一次即可同步填入。取得提示後，畫面可能顯示 `6___`，你仍需輸入完整答案。公布答案後，該項目預設記為「遺忘」，你也可以改為「自評正確」。練習報告只提供「遺忘」項目重試。重試成功會留下紀錄，第一次遺忘也會保留。

- **快速開始。** 貼上文字或匯入單一 Markdown 檔案。預設採隨機模式，排除中英文常見停用詞後，從符合條件的不重複單詞中抽取約 20%。也可改練完整句子、用 `{{答案}}` 標記考點、依照 Markdown 結構篩選，或透過正規表示式擷取內容。
- **在原文中作答。** 用鍵盤移動至不同空格，逐步取得提示。預設採正規化比對，也可切換為嚴格比對。
- **根據紀錄複習。** 分開檢視獨立回憶率、提示使用情況與遺忘次數。新一輪弱點複習預設以 70% 弱點搭配 30% 其他內容。
- **持續更新筆記。** 中斷的練習可以從當時的文件版本繼續。重新匯入更新內容時，配對成功的項目會延續原有學習紀錄。

## 資料保存與移轉

規劃中的應用程式會在瀏覽器內執行，將匯入的筆記副本與練習歷程保存在 IndexedDB。使用者無須註冊帳號。應用程式不收集使用分析資料，也不上傳筆記與學習結果。每張遠端圖片都需經你同意才會載入。首次完成應用程式資源快取後，就能離線練習。

**更換瀏覽器、使用者設定檔、裝置或部署網址前，請先備份。** 通訊協定、主機名稱或連接埠變更時，可能會開啟另一個文件庫。清除網站資料也可能移除本機紀錄。MVP 將提供完整 JSON 備份及單份 Markdown 原文匯出。備份是可直接閱讀的明文，請妥善保管。確認還原後，備份會取代目的端文件庫。自動同步與加密匯出將在後續階段評估或實作。

### 私人筆記中的連結和圖片

ClozeForge 將原始 HTML 顯示為文字。練習時會顯示目的主機，確認前請檢查完整網址，
網址本身也可能含有敏感內容。開啟外部連結或要求單張圖片時，對方會收到網址並得知你的 IP 位址。
新分頁會使用瀏覽器原有的網站權限及 Cookie。

圖片授權僅適用於目前畫面中該處的圖片。請求不附帶憑證及來源頁網址，也不跟隨重新導向。
若對方禁止跨來源存取、檔案格式不支援或目前離線，仍可閱讀替代文字。
應用程式快取不收錄筆記圖片。只有未內含帳密的完整 HTTP、HTTPS 網址可以開啟，相對路徑會保留為文字。
請另外檢查瀏覽器擴充套件與輸入法設定。

## 離線練習

請用 HTTPS 或 localhost 提供完整正式建置檔。在本機可先執行 `pnpm build`，再執行 `pnpm preview`。
首次請連線開啟，等文件庫或設定顯示「可離線使用」，之後以相同瀏覽器、使用者設定檔及網址重新開啟。
支援安裝的瀏覽器可透過設定中的安裝按鈕或瀏覽器選單的「安裝」、「加入主畫面」操作。
部分平台會隔離安裝版的儲存空間，斷網前請先確認文件庫。

Service Worker 驗證並快取靜態資源，包含字型和背景工作程式。文件庫另外保存在 IndexedDB。
區域網路的 HTTP 網址、開發模式或受限的瀏覽器權限可能無法使用離線功能，仍可連線練習。
快取遭清除時請重新連線並重載，也請保留外部備份以防瀏覽器清除網站資料。

收到更新提示時，請先暫停或結束練習、儲存變更、在設定中備份並關閉其他 ClozeForge 分頁。
選擇「套用更新」會重載頁面。關閉所有分頁後，等候中的版本也可自動接手。
更新會替換應用程式快取並保留本機文件庫。

## 開發路線

[核心 MVP 規格與子議題](https://github.com/fastyangmh/ClozeForge/issues/1) 記錄驗收條件及前置工作。以下版本均為規劃目標。

| 階段               | 預計交付                             | 起始議題                                                  |
| ------------------ | ------------------------------------ | --------------------------------------------------------- |
| M0～M1 · 0.1 alpha | 應用程式骨架與第一份單詞練習         | [#2](https://github.com/fastyangmh/ClozeForge/issues/2)   |
| M2 · 0.2 alpha     | 提示、自我評分、報告與重試           | [#10](https://github.com/fastyangmh/ClozeForge/issues/10) |
| M3 · 0.3 alpha     | 本機文件庫、恢復進度與初版備份       | [#14](https://github.com/fastyangmh/ClozeForge/issues/14) |
| M4 · 0.4 alpha     | 句子、自訂挖空、正規表示式與背景分析 | [#18](https://github.com/fastyangmh/ClozeForge/issues/18) |
| M5 · 0.5 alpha     | 顯示弱點判定依據並針對弱點複習       | [#24](https://github.com/fastyangmh/ClozeForge/issues/24) |
| M6 · 0.6 beta      | 文件版本、還原與資料完整性           | [#27](https://github.com/fastyangmh/ClozeForge/issues/27) |
| M7 · 0.7 beta      | 離線、無障礙、隱私及部署驗證         | [#33](https://github.com/fastyangmh/ClozeForge/issues/33) |
| 1.0 發布前驗證     | 核對發布條件並完成 14 天個人試用     | [#38](https://github.com/fastyangmh/ClozeForge/issues/38) |

MVP 後續規劃包含可重複使用的練習設定檔、跨文件複習與間隔重複。各階段範圍請參閱產品規格中的 P1～P3。

## 本機開發

使用 Node.js 24 LTS（見 `.nvmrc`）與 pnpm 10.34.10（`npm install --global pnpm@10.34.10`）。
首次設定或升級 Playwright 時，安裝專案套件後執行
`pnpm exec playwright install --with-deps chromium firefox webkit`，安裝 Chromium、Firefox、WebKit 及對應的系統函式庫。
若已有系統函式庫，只需執行 `pnpm exec playwright install chromium firefox webkit`。

使用 WSL 時，建議將專案放在 Linux 檔案系統，避免從掛載的 Windows 磁碟載入套件時發生測試程序啟動逾時。

備妥上述環境後，在乾淨的工作目錄執行以下指令。

```sh
pnpm install --frozen-lockfile
pnpm check
```

所有檢查均在本機執行，任一步驟失敗即以非零狀態碼結束。可分別執行
`pnpm lint`、`pnpm format:check`、`pnpm typecheck` 與 `pnpm test:coverage`。
Vitest 執行單元與整合測試，行、陳述式、函式及分支覆蓋率各需達 80%。
使用 `pnpm test` 可快速執行測試，`pnpm format` 可套用格式。

執行 `pnpm dev` 啟動開發伺服器。`pnpm build` 將靜態應用程式輸出至 `dist/`。
建置後可執行 `pnpm preview` 預覽，或使用 `pnpm test:e2e` 自動啟動獨立預覽，
執行 Chromium 桌面與行動版完整測試，以及 Firefox 和 WebKit 跨引擎無障礙檢查。
詳見[瀏覽器驗證範圍與待測項目](docs/testing/browsers.md)。測試時請保留 4173 連接埠。
`pnpm check` 會先建置再執行瀏覽器測試。

瀏覽器測試完成後，`pnpm check` 會以單一 Chromium 測試程序執行[效能檢查](docs/testing/performance.md)。
若只要重測效能，先執行 `pnpm build`，再執行 `pnpm test:performance`。

專案採單一套件，`src/app` 組裝 React 應用程式，`src/features` 放置使用者操作流程，
`src/domain` 存放獨立於框架的領域規則，`src/infrastructure` 負責串接瀏覽器功能。

參與開發前，請先閱讀[領域詞彙](GLOSSARY.md)與[相關架構決策](docs/adr/)，再選擇前置工單均已關閉的議題。依據議題中的情境撰寫行為測試，測試資料與公開報告請勿包含私人筆記。

## 授權

[MIT](LICENSE) © 2026 fastyangmh。專案內附的 [Matt Pocock 技能](.agents/skills/LICENSE.mattpocock-skills)與 [Frontend Slides](.agents/skills/frontend-slides/LICENSE) 各自保留原授權聲明。
