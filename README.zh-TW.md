# ClozeForge

[English](README.md) · [產品規格](https://github.com/fastyangmh/ClozeForge/issues/1) · [領域詞彙](GLOSSARY.md) · [架構決策](docs/adr/) · [MIT 授權](LICENSE)

**把 Markdown 筆記變成主動回憶練習。** ClozeForge 是一款規劃中的本機優先網頁應用程式，適合習慣用 Markdown 整理技術筆記的人。你可以直接在原文中作答，卡住時逐步取得提示，再集中複習想不起來的內容。

> **專案進度 — 已完成產品設計，尚待實作。** 目前提供產品規格與架構決策。首個可執行版本、安裝步驟和 Docker 映像檔都還在規劃中。第一張工單是[建立應用程式開發與驗證環境](https://github.com/fastyangmh/ClozeForge/issues/2)。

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

## 開發路線

[核心 MVP 規格與子議題](https://github.com/fastyangmh/ClozeForge/issues/1) 記錄驗收條件及前置工作。以下版本均為規劃目標。

| 階段 | 預計交付 | 起始議題 |
|---|---|---|
| M0～M1 · 0.1 alpha | 應用程式骨架與第一份單詞練習 | [#2](https://github.com/fastyangmh/ClozeForge/issues/2) |
| M2 · 0.2 alpha | 提示、自我評分、報告與重試 | [#10](https://github.com/fastyangmh/ClozeForge/issues/10) |
| M3 · 0.3 alpha | 本機文件庫、恢復進度與初版備份 | [#14](https://github.com/fastyangmh/ClozeForge/issues/14) |
| M4 · 0.4 alpha | 句子、自訂挖空、正規表示式與背景分析 | [#18](https://github.com/fastyangmh/ClozeForge/issues/18) |
| M5 · 0.5 alpha | 顯示弱點判定依據並針對弱點複習 | [#24](https://github.com/fastyangmh/ClozeForge/issues/24) |
| M6 · 0.6 beta | 文件版本、還原與資料完整性 | [#27](https://github.com/fastyangmh/ClozeForge/issues/27) |
| M7 · 0.7 beta | 離線、無障礙、隱私及部署驗證 | [#33](https://github.com/fastyangmh/ClozeForge/issues/33) |
| 1.0 發布前驗證 | 核對發布條件並完成 14 天個人試用 | [#38](https://github.com/fastyangmh/ClozeForge/issues/38) |

MVP 後續規劃包含可重複使用的練習設定檔、跨文件複習與間隔重複。各階段範圍請參閱產品規格中的 P1～P3。

## 開發與部署規劃

前端將使用 React、嚴格模式 TypeScript、Vite 與 pnpm，搭配 Tailwind CSS、shadcn/ui、Lucide 和 Zustand。獨立於前端框架的核心模組會使用 unified/remark 與 `Intl.Segmenter`，透過 Web Worker 隔離耗時分析與正規表示式運算，並由 Dexie 管理 IndexedDB。測試工具包含 Vitest、Testing Library、Playwright 及 GitHub Actions。

M0 將加入本機開發指令。M7 將說明如何在本機、靜態網站主機或 Docker Compose 上部署同一份建置結果。要支援離線啟動，需透過 HTTPS 或 localhost 完成初次快取。容器只提供應用程式檔案，各自的文件庫保存在瀏覽器。

參與開發前，請先閱讀[領域詞彙](GLOSSARY.md)與[相關架構決策](docs/adr/)，再選擇前置工單均已關閉的議題。依據議題中的情境撰寫行為測試，測試資料與公開報告請勿包含私人筆記。

## 授權

[MIT](LICENSE) © 2026 fastyangmh。專案內附的 [Matt Pocock 技能](.agents/skills/LICENSE.mattpocock-skills)與 [Frontend Slides](.agents/skills/frontend-slides/LICENSE) 各自保留原授權聲明。
