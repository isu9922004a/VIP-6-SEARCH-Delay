import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {getStock,getStockByName,summarize} from '../../telegram-bot/core.mjs';
import {keyLevels,stockLesson,averageRisk} from '../../telegram-bot/stock-reply-v949.mjs';
import {escapeHtml,htmlChunks} from '../../telegram-bot/transport-v930.mjs';
import {saraChunks} from '../../telegram-bot/sara-v949.mjs';

const date='2026-12-11',code='6161',path=date+'/'+code+'.json';
const bytes=readFileSync(new URL('../../data/research/'+path,import.meta.url)),raw=JSON.parse(bytes);
const entry={code,path,ready:true,market:raw.market,name:raw.name,sha256:createHash('sha256').update(bytes).digest('hex')};
const fetcher=async url=>{
 if(url.endsWith('/price-check/latest.json'))return new Response(null,{status:404});
 if(url.endsWith('/research/manifest.json'))return Response.json({
  schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[code]:entry}
 });
 assert.ok(url.endsWith('/research/'+path));
 return new Response(bytes);
};

test('verified stock, by name or code, keeps all five sections and combined defense',async()=>{
 const msg=await getStock(code,date,fetcher);
 assert.equal(msg,await getStockByName(raw.name,date,fetcher));
 assert.equal(msg,`📌 6161 捷波（產業未核驗）｜2026-12-11 盤後
• 收盤 50.60 元；漲跌 +1.60 元（3.27%）
• 5 天均價（MA5）46.60 元｜20 天均價（MA20）44.51 元
🏆 總評：莎拉老師型態 83 分（A 級）｜生命線目前偏強｜🟡 已突破，等待站穩

🎯 買進與停損參考
▸ 突破｜觀察價：49.19 元｜失效參考：41.50 元
  ・狀態：只是觀察價：從觸發價到停損參考價太遠，不宜當成買點。
  ・執行判斷：風險或條件未通過，先不買。
  ・觀察條件（不等於進場）：收盤高於 49.19 元、收盤靠近當日高點（上影線不能太長），且成交量達近 5 天均量的 1.2 倍以上。
  ・失效定義：若收盤跌破 41.50 元，原本看好的理由就不成立（此為停損參考，非成交保證）。
▸ 回測｜目前暫無（還沒有可用的前次突破，暫時無法規劃回測）；尚未達條件，先不買。
※ 盤後研究參考。碰到價位不等於可以買賣；跳空時，停損不一定成交在參考價。

🏢 本業確認卡
・本業資料待核對

━━━━━━━━━━━━━━

🧭 關鍵價位怎麼看（由高到低）
▸ 🔱 三叉戟壓力線：50.90 元（往上靠近較容易遇到賣壓）
▸ 📍 最新收盤價：50.60 元（比生命線高 1.50 元）
▸ 🔱 三叉戟支撐線：50.50 元（往下回檔的第一道支撐）
▸ 🔱 三叉戟預備防線：50.40 元（支撐失守時的預備防線）
▸ 🛡️ 生命線／防守價：49.10 元（2026-11-18 基準 K 棒 K3；前 20 天高點，已收盤突破，仍待確認站穩）

📐 波段目標測算（N 字結構）：目前還沒形成完整波段（A／B／C），暫不預估目標價。

━━━━━━━━━━━━━━

📖 日線觀察｜參考莎拉型態學
▸ 今天怎麼走：
  12/11 收盤衝過 49.10 元（前 20 天最高價）。這次突破品質 10/15 分，目標價目前仍難估算。
▸ 量和力道：
  單日總成交量 1,054.349 張（1,054,349 股），是前五天平均的 9.96 倍，代表買氣放大、上漲力道比昨天強。
▸ 均線怎麼看：
  假設下個交易日收平盤，5 天均價（MA5）、10 天均價（MA10）、20 天均價（MA20）都會往上走。

🧭 走勢品質（僅供觀察）
SNR 0.46／TNR 0.45（未還原價格試算；歷史除權息待核對，暫不作趨勢品質判斷。）
支撐壓力／箱型：歷史除權息待核對，不列確認價。

━━━━━━━━━━━━━━

⚠️ 風險提醒
📌 個股盤後結論｜2026-12-11
▸ 歷史價格待核對，暫不判斷支撐、缺口與回吐。

▸ 假突破風險（中風險）：
  ・結果：這個交易日收盤站上前 20 天高點，防守價 49.10 元。
  ・細節：突破有成交量，但還沒連續兩天收在 49.10 元上方，也還沒拉回到防守價（49.10 元）附近測試；突破後觀察進度 0/3 天，短線偏熱。
▸ 要小心追高：
  收盤比 20 天均價（MA20）高出 13.68%，短線漲得快，追高容易遇到回落。

📋 下一個交易日觀察
▸ 🔎 短線觀察：看收盤能不能守住前 20 天高點 49.10 元；如果跌回去，就要留意突破沒站穩。
▸ 下檔：先守 50.50 元（-0.20%，三叉戟支撐）；若收盤跌破，再留意 50.40 元預備防線。

※ 僅供盤後研究與風險參考，不是即時買賣指令。

━━━━━━━━━━━━━━

🏦 三大法人：同日資料尚未核驗。

━━━━━━━━━━━━━━

📝 備註：分數不代表勝率，開盤後請自行確認。歷史均價未還原，除權息可能影響數值比較。
※ SNR：看 K 線走得順不順。
※ TNR：看收盤價方向是否一致。
※ 越接近 1 越順暢，上漲、下跌皆可能，不是買進訊號。
🔗 https://isu9922004a.github.io/VIP-6-SEARCH-Delay/`);
});

test('close above the supplied pressure, below life line, and at a tied level',()=>{
 const levels={pressure:90,support:70,preparatory:60};
 const life={line:95,k3:date,state:'突破後仍守住'};
 const high=keyLevels(100,levels,life);
 assert.match(high,/^▸ 📍 最新收盤價：100 元（比生命線高 5 元）.*生命線：95 元.*壓力線：90 元.*支撐線：70 元.*預備防線：60 元/s);
 const low=keyLevels(80,levels,{...life,state:'突破後失守'});
 assert.match(low,/生命線：95 元.*壓力線：90 元.*最新收盤價：80 元（比生命線低 15 元）.*支撐線：70 元/s);
 assert.match(keyLevels(95,{...levels,pressure:95},life),/^▸ 📍 最新收盤價：95 元（與生命線同價）/);
});

test('unavailable or invalid prices do not get a row, a zero or a placeholder',()=>{
 for(const missing of [undefined,null,NaN,-1,Infinity,0]){
  const result=keyLevels(50,{pressure:missing,support:49,preparatory:missing},{line:missing});
  assert.equal(result,'▸ 📍 最新收盤價：50 元（當日收盤）\n▸ 🔱 三叉戟支撐線：49 元（往下回檔的第一道支撐）');
 }
});

test('HTML send path escapes once, keeps punctuation and fits one Telegram message',()=>{
 const name='新手 & <b>測試</b> "A" +-.()｜　甲';
 const msg=stockLesson(raw,date,{report:summarize(raw,date,code),name,site:'https://example.org/?q=a&b=2'});
 const parts=saraChunks(msg,htmlChunks);
 assert.equal(parts.length,1);
 const [html]=parts;
 assert.equal(html,escapeHtml(msg));
 assert.match(html,/新手 &amp; &lt;b&gt;測試&lt;\/b&gt; &quot;A&quot; \+-\.\(\)｜ 甲/);
 assert.match(html,/漲跌 \+1\.60 元（3\.27%）/);
 assert.match(html,/q=a&amp;b=2$/);
 assert.doesNotMatch(html,/　|&amp;amp;|<|>/);
 assert.ok(html.length<4096);
});

test('MA20 notices use unrounded direction and never duplicate a chase warning',()=>{
 const p={close:100,gap:0,momentum:2,weakening:true};
 const g={risk:'力道比昨天弱，留意回落'};
 const equal=averageRisk(p,g,100);
 assert.match(equal,/均價位置提醒：\n  收盤與 20 天平均價相同/);
 assert.doesNotMatch(equal,/追高|續弱/);
 const above=averageRisk({...p,gap:1.01},g,99);
 assert.match(above,/要小心追高：\n  收盤比 20 天平均價高出 1.01%/);
 assert.equal(above.match(/留意回落/g).length,1);
 assert.equal(above.match(/追高要留意回落/g).length,1);
 assert.match(averageRisk(p,g,99.9999),/要小心追高/);
 assert.match(averageRisk(p,g,100.0001),/要小心續弱/);
 const below=averageRisk({...p,gap:-9.09},{risk:'追高容易遇到回落'},110);
 assert.match(below,/要小心續弱：\n  收盤比 20 天平均價低了 9.09%，力道比昨天弱，留意續跌與回測風險。/);
 assert.doesNotMatch(below,/追高/);
});

test('real 1229 keeps breakout and retest below the summary, once and only in the first card',async()=>{
 const stock='1229',base=date+'/'+stock+'.json';
 const archive=readFileSync(new URL('../../data/research/'+base,import.meta.url));
 const item=JSON.parse(archive);
 const fetcher=async url=>{
  if(url.endsWith('/research/manifest.json')) return Response.json({
   schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[stock]:{
    code:stock,path:base,ready:true,market:item.market,name:item.name,sha256:createHash('sha256').update(archive).digest('hex')
   }}
  });
  assert.ok(url.endsWith('/research/'+base));
  return new Response(archive);
 };
 const text=await getStock(stock,date,fetcher);
 const cards=text.split('\n\n━━━━━━━━━━━━━━\n\n');
 assert.equal(cards.length,6);
 assert.match(cards[0],/🏆 總評：[^\n]*\n\n🎯 買進與停損參考/);
 assert.match(cards[0],/突破買點｜目前暫無（盤中雖衝過關卡，但收盤沒站穩，先不列入）/);
 assert.match(cards[0],/回測｜觀察價：41\.20 元｜失效參考：40\.90 元/);
 assert.match(cards[0],/  ・狀態：.*不宜當成買點。\n  ・執行判斷：風險或條件未通過，先不買。\n  ・觀察條件（不等於進場）：.*\n  ・失效定義：/);
 assert.doesNotMatch(text,/） /);
 assert.doesNotMatch(cards.slice(1).join('\n'),/買進與停損參考|只是觀察價|賣出停損參考價：/);
 assert.equal(saraChunks(text,htmlChunks).length,1);
});


test('verified individual quote displays point-in-time fundamentals in the first card',async()=>{
 const custom=async url=>url.endsWith('/fundamental-check/latest.json')?Response.json({
  schema:'FUNDAMENTAL_CHECK_V953',asOf:date,rows:{[code]:{market:raw.market,
   revenueMonth:'2026-11',revenue3mYoYPct:11.3,quarter:'2026-Q3',quarterBasis:'YTD',operatingMarginPct:17,operatingMarginYoyPp:2}}
 }):fetcher(url);
 const stock=await getStock(code,date,custom), [first,...other]=stock.split('━━━━━━━━━━━━━━');
 assert.match(first,/注意|買進與停損參考/);
 assert.match(first,/🏢 本業確認卡\n・近 3 月營收年增 \+11\.30%/);
 assert.match(first,/2026 Q3 累計營益率 17\.00%，年變動 \+2\.00 個百分點/);
 assert.doesNotMatch(other.join(''),/本業確認卡/);
 assert.equal(saraChunks(stock,htmlChunks).length,1);
});
