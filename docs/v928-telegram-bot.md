# 正式版 Telegram 選單維護

正式 Worker 另有 AI、大盤圖片、情緒風險與 14 套策略。請保留正式入口和排程，避免用下方歷史候選版覆蓋。

1. 下載目前正式版本的所有模組到獨立目錄，保留入口名稱 `worker.js`。在專案根目錄執行 `node scripts/extend-telegram-worker.mjs <模組目錄>`。舊入口首次套用需符合已審核的雜湊值。現行選單版本為 `quant-5-atr-size`。
2. 執行 `node --test telegram-bot/*.test.mjs scripts/tests/v935-telegram-published-dry-run.test.mjs`。另以模擬 Telegram 傳輸測試完整正式模組的按鈕、指令及權限。
3. 透過 Cloudflare Versions 上傳所有模組，核對綁定、密鑰名稱與執行環境，再切換流量並逐檔比對。保留排程和 webhook。不要提交匯出的正式程式或帳戶資料。

`/start` 更新聊天室選單。手動查詢提供 14 套策略，`/daily` 和 `/status` 的榜單涵蓋第 1～9 套。`/stock 2385` 顯示個股結論，`/entry 2385 100` 假設開盤價為 100 元，`/breadth` 顯示產業分布。

網站和 Bot 共用最近 26 個交易日的價格核驗。比對兩市場除權息結果、每日開高低收與依漲跌價差回推的參考價。參考價不連續或資料缺漏就暫停判讀。此檢查不涵蓋歷年所有減資、分割及面額變更公告。支撐另核對近 11 日成交股數，上櫃補件須對應同日快照與個股封存的官方回應。補件不會改寫原流動性門檻或策略排名。

## 波動與部位試算

- `/size 100 94 10000` 用進場價、停損價和單筆願賠金額（元）直接試算。每股風險 6 元，最多 1,666 股。Bot 沒有設定本金上限，若要限制本金，請用網站的隔日試算頁。
- `/size 2385 97 95.1 10000` 可以多看停損距離是日均波動的幾倍。舊快照、除權息、價格不連續或核驗失敗時仍可手動估算股數。試算未計稅費與跳空滑價，實際虧損可能更大。
- ATR(14) 只量波動。網站與 Bot 從已核對的最近 26 個交易日重新起算。前 15 根日 K 產生首筆值，最多有 12 個線上觀測點。技術頁顯示波動百分比，進場與停損頁列收盤價減 2 或 3 倍 ATR 的距離參考。圖表上的移動防守線則用每日最高價扣掉所選倍數的 ATR，並保留沿途最高的防守價。兩者都不改變原策略的防守價、評分與候選資格。

## 個股盤後查詢（黃金平衡版）

個股摘要與進階分頁共用五種進場燈號。🟢 條件符合、🟡 等待確認、🟠 暫不追價、🔴 轉弱警戒、⚪ 資料不足。燈號旁會列出主要原因。

輸入股票代號、完整名稱或 `/stock 2385`。摘要直接使用同日型態分數、均線、RSI5、波段與當沖卡片。三個重點各寫一次。還沒買時看前高與開高警戒價，已持有時看短線防守區與月線。收盤價的百分比與觸發價到停損的距離分開標示。相近支撐或壓力的整組價差必須小於低端的 0.5%。開高 3% 取不低於門檻的台股普通股合法跳動價。

`stock-brief.mjs` 核對原交易日與憑證，`stock-summary.mjs` 負責摘要，`stock-brief-flow.mjs` 負責法人和本業。生命線跌破或原模型為空頭時顯示紅燈。假突破高風險、D 級、停損過遠或重大限制顯示橘燈。過熱、尚未確認時以黃燈觀察。綠燈需有已通過收盤條件的波段策略且各項檢查完成，單純列入當沖候選仍需盤中確認。資料不足時使用白燈。燈號不回寫評分或候選。

沿用 Telegram 的 `/detail 代號 tech|chips|plan|risk` 回呼。技術頁保留三叉戟、K3、N 字與 SNR/TNR。法人明細保留原始張數與資料提供的 5 日、10 日估算金額。進場與停損頁保留原策略規劃。假突破頁列出支撐、缺口與回吐。訊息由既有 HTML 傳送層統一跳脫。測試可執行 `node --test telegram-bot/stock-brief*.test.mjs`。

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
