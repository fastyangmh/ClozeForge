# GitHub Issues

ClozeForge 的議題和規格都存放在 `fastyangmh/ClozeForge`，使用 `gh` 操作。
每次工作階段首次建立議題前，執行 `gh repo view --json nameWithOwner`。
若目標與上述專案不符，先向使用者確認，避免誤發到上游或技能來源專案。

## 議題操作

- 發布規格或工單時，用 `gh issue create --title "..." --body "..."`。多行內容可用 heredoc 搭配 `--body-file -`。
- 讀取工單時，用 `gh issue view <n> --json number,title,body,labels,comments`。
- 用 `gh issue list --state open --json number,title,body,labels,comments` 列出議題，依需要調整 `--state` 和 `--label`。
- 用 `gh issue edit <n> --add-label "..."` 加上標籤，用 `--remove-label` 移除。
- 關閉前先用 `gh issue comment <n> --body "..."` 說明原因，再執行 `gh issue close <n>`。

## 子議題與相依關係

以下的 `<n>`、`<parent>`、`<child>` 是議題編號。用 `gh api repos/{owner}/{repo}/issues/<n> --jq .id` 取得資料庫 ID。

- 建立子議題關係時，執行 `gh api --method POST repos/{owner}/{repo}/issues/<parent>/sub_issues -F sub_issue_id=<子議題資料庫ID>`。若無法使用子議題，在子議題本文開頭寫 `Part of #<parent>`。
- 設定前置議題時，執行 `gh api --method POST repos/{owner}/{repo}/issues/<child>/dependencies/blocked_by -F issue_id=<前置議題資料庫ID>`。若無法使用相依關係，在本文開頭寫 `Blocked by: #<n>, #<n>`。
- 用 `gh api repos/{owner}/{repo}/issues/<n> --jq .issue_dependencies_summary.blocked_by` 查詢尚未關閉的前置議題數。若採文字記錄，逐一查核。所有前置議題關閉後才能開始。

## Pull requests as a triage surface

**PRs as a request surface: no.**

預設不把外部 PR 納入議題分類。若日後改為 `yes`，沿用相同狀態和標籤，用 `gh pr list`、`gh pr view`、`gh pr diff`、`gh pr comment`、`gh pr edit` 和 `gh pr close` 操作。
議題與 PR 共用編號。只有編號時，先用 `gh pr view <n>` 查詢，若查無 PR，再用 `gh issue view <n>`。

## Wayfinding operations

- `/wayfinder` 用一張標有 `wayfinder:map` 的議題記錄 Notes、Decisions so far 和 Fog。
- 每張工單都是地圖的子議題，依類型加上 `wayfinder:research`、`wayfinder:prototype`、`wayfinder:grilling` 或 `wayfinder:task`。若無法使用子議題，在地圖的任務清單列出工單，並在工單開頭註明 `Part of #<map>`。
- 用 `gh api --paginate repos/{owner}/{repo}/issues/<map>/sub_issues` 或地圖的任務清單，依序選出第一張尚未關閉、無人認領且所有前置議題都已關閉的工單。
- 認領時先執行 `gh issue edit <n> --add-assignee @me`。完成後留言記錄答案、關閉工單，並在地圖的 `## Decisions so far` 補上摘要和連結。
