# 正式版 Telegram 選單維護

正式 Worker 另有 AI、大盤圖片、情緒風險與 14 套策略。請保留正式入口和排程，避免用下方歷史候選版覆蓋。

1. 下載目前正式版本的所有模組到獨立目錄，保留入口名稱 `worker.js`。在專案根目錄執行 `node scripts/extend-telegram-worker.mjs <模組目錄>`。舊入口首次套用需符合已審核的雜湊值。現行選單版本為 `quant-4-price-window`。
2. 執行 `node --test telegram-bot/*.test.mjs scripts/tests/v935-telegram-published-dry-run.test.mjs`。另以模擬 Telegram 傳輸測試完整正式模組的按鈕、指令及權限。
3. 透過 Cloudflare Versions 上傳所有模組，核對綁定、密鑰名稱與執行環境，再切換流量並逐檔比對。保留排程和 webhook。不要提交匯出的正式程式或帳戶資料。

`/start` 更新聊天室選單。手動查詢提供 14 套策略，`/daily` 和 `/status` 的榜單涵蓋第 1～9 套。`/stock 2385` 顯示個股結論，`/entry 2385 100` 假設開盤價為 100 元，`/breadth` 顯示產業分布。

網站和 Bot 共用最近 26 個交易日的價格核驗。比對兩市場除權息結果、每日開高低收與依漲跌價差回推的參考價。參考價不連續或資料缺漏就暫停判讀。此檢查不涵蓋歷年所有減資、分割及面額變更公告。支撐另核對近 11 日成交股數，上櫃補件須對應同日快照與個股封存的官方回應。補件不會改寫原流動性門檻或策略排名。

## 個股摘要與分頁

輸入股票代號、完整名稱或 `/stock 2385`，先看趨勢、短線前高、量比與下一個交易日的觀察條件。技術分析、法人籌碼、進場與停損、假突破檢查會按按鈕上的股票代號重新查詢最新完成交易日。每頁標明日期。隔日試算使用假設開盤價，開高 3% 的觀察價向上取到台股普通股有效跳動單位。調整價格日不適用。

`telegram-bot/stock-brief.mjs` 僅處理手動查詢。價格無法比較時顯示資料不足。仍低於失守的突破防線，或收盤低於 5 日及 20 日均價，優先顯示轉弱警戒。近期突破失敗、當日觸高未守、突破複核未過或流動性限制均可阻止綠燈。只有原波段計畫已確認、限制名單與流動性已核實，且無追價警示時，才能顯示條件符合。燈號不更改 14 套公式、榜單或日報推播。

以下是歷史候選版說明。

# V9.28 Telegram Bot 候選
獨立 Cloudflare Worker；既有 V9.27 Pages、行情 Worker、六策略公式、資料契約均不改。未部署、未綁定 webhook、未實際傳送。Bot 不下單、不要求券商帳密。
- /market 與 /stock 使用既有已核對的盤後資料；Kronos 沿用原 forecast-engine 的輸入/執行收據檢查，未核驗不顯示。
- /strategy 6 讀取原第六套官方 Top8，核對日期與封存快照 hash；1–5 目前明確顯示尚無正式排名封存，禁止重造公式。下一步以原掃描器的同日全市場實際輸出建立正式封存及一致性驗收。
- 私聊白名單、Webhook secret、Durable Object 逐 chat 去重；每天盤後僅在當日完整資料可用時推播，週末/未更新不推；部分推播預設關閉 ALLOW_PARTIAL_PUSH=0。未完成六策略接線不能宣稱全功能上線。
- 發送前先寫去重記錄，故不確定傳送成功時不重送，以避免重複；需增加營運告警與人工確認流程。候選無持久投遞重試。
- 管理員須在自己的 Cloudflare 帳戶配置 TELEGRAM_BOT_TOKEN、TELEGRAM_WEBHOOK_SECRET、TELEGRAM_CHAT_IDS（私人 chat ID，逗號分隔）。勿將 token 置於 GitHub、Pages 或聊天。使用 wrangler deploy --config telegram-bot/wrangler.toml，之後在 Cloudflare 安全輸入 secrets，再使用 Telegram setWebhook 設定獨立 Worker 的 /telegram/webhook 與相同 secret_token。不得將 token 寫入命令紀錄或 CI log。
- 驗收：測試通過後用真實正式資料核對模型與股票結果、未授權/重複更新、休市日、過期/缺漏資料與實際 Telegram 傳送；全六套同日排名與網站一致後方開啟完整推播。正式網站版號維持 V9.27 直至 V9.28 正式驗收。

## V9.29 整合
本分支選擇性接入 V9.28 Telegram 四個原始檔與測試，不引入舊2560專屬策略修改。/s5 及 /strategy 5 讀取 data/low-base-breakout/latest.json；須通過同日交易日曆、歷史清單原始 SHA256、母體數、排名及完整性核對。部分資料不足可手動查詢但明確標示非完整市場，不推斷零入選。/daily 增加⑤，既有白名單、私聊與 webhook secret 不變。自動推播仍預設關閉；可選試行仍限大盤及⑥；其餘策略未接線前不可宣稱全六套完成。Cloudflare Worker 原名保留以免破壞既有綁定；部署及真實 Telegram 驗收待完成。

## V9.35 單日私人推播驗收（候選）
只有正式 Worker 的維護者可操作。全量推播保持 `ALLOW_FULL_PUSH=0`。在已比對正式 Worker 版號、保留現有 webhook、白名單及 Durable Object 後，以 Cloudflare 私有環境設定 `OWNER_TEST_PUSH=1`、`OWNER_TEST_PUSH_CHAT_ID`（一個已驗證且在既有白名單內的私人聊天室）、`OWNER_TEST_PUSH_DATE`（指定一個已確認的台灣交易日，YYYY-MM-DD）。不得將聊天室 ID 或 Token 提交 GitHub。未登記 `/subscribe` 的私人聊天室不會發送。日期不符、盤後未滿 18:00、六套同日榜單未核驗、白名單不符或全量開關未保持關閉時不發送。完整日報仍沿用既有分段和同日已確認訊息的去重機制。
驗收以 Cloudflare 真實 Cron 運行、Telegram 成功回覆及指定私人聊天室的實收為準。GitHub 測試和 `/health` 的設定狀態不代表已送達。測試完成後移除本次私人日期或關閉單日模式；不得因測試開啟全量推播。
