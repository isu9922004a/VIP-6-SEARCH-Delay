import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {copyModel,input,output} from '../scripts/build-telegram-stock-site-model.mjs';
import {getStock,summarize,stockTrident} from './core.mjs';
import {stockLesson} from './stock-reply-v949.mjs';
import {officialQuote,stockPostclose,institutionalLines} from './stock-postclose.mjs';
const sha=async bytes=>createHash('sha256').update(bytes instanceof ArrayBuffer?new Uint8Array(bytes):bytes).digest('hex');
const file=path=>readFile(new URL('../'+path,import.meta.url));
const obj=async p=>JSON.parse(await file(p));
const date='2026-12-11',code='3227',path='data/research/'+date+'/'+code+'.json';
const raw=await obj(path),market=await obj('data/market/archive/'+date+'.json');
const liveManifest=await obj('data/research/manifest.json');
const releaseManifest=await obj('data/chips/archive/2026-12-08/e6c41620377af59bb438.json');
const report=summarize(raw,date,code);
const trg=stockTrident(report.rows,report.close);

test('Telegram model is an exact generated copy of the site functions',async()=>{
 assert.equal(await readFile(output,'utf8'),copyModel(await readFile(input,'utf8')));
});

test('original stock query preserves score, grade and risk, then adds audited quote, RSI5 and original N-pattern',async()=>{
 const entry={...liveManifest.stocks[code],ready:true,code,name:raw.name,market:raw.market,path:date+'/'+code+'.json',sha256:await sha(await file(path))};
 const m={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[code]:entry},
  snapshotContentSha256:market.contentSha256,researchSessions:raw.tradingCalendar.dates};
 const reply=await getStock(code,date,async u=>{
  const p=new URL(u).pathname.replace('/VIP-6-SEARCH-Delay/','');
  return p==='data/research/manifest.json'?Response.json(m):p==='data/market/latest.json'?Response.json(market):
   p===path?new Response(await file(path)):new Response(null,{status:404});
 });
 const base=stockLesson(raw,date,{report,name:raw.name,site:'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/',trident:trg});
 // The verified A/B/C section supersedes only the unsupplemented fallback.
 const fallback='📐 波段目標測算（N 字結構）：目前還沒形成完整波段（A／B／C），暫不預估目標價。';
 assert.ok(base.includes(fallback));
 assert.ok(!reply.includes(fallback));
 assert.match(reply,/^📌 3227 原相（電子-半導體）｜2026-12-11 盤後/);
 for(const line of base.split('\n').filter(line=>line&&line!==fallback&&!line.startsWith('📌')))assert.ok(reply.split('\n').includes(line),line);
 assert.match(reply,/🧭.*📐 波段目標測算（N 字結構）.*📖 日線觀察.*📊 盤後量價補充.*⚠️ 風險提醒.*📋 下一個交易日觀察.*🏦 三大法人/s);
 assert.match(reply,/3227 原相（電子-半導體）.*型態 34 分（D 級）.*182\.50 元（\+0\.27%）.*179\.50 元（-1\.37%，三叉戟支撐）；若收盤跌破，再留意 179 元預備防線。/s);
 assert.match(reply,/上櫃｜半導體業｜成交金額 1\.88 億元/);
 assert.match(reply,/走勢階段：箱型整理｜等收盤確認/);
 assert.match(reply,/60 天均價（MA60）183\.43/);
 assert.match(reply,/20 日量比 0\.92 倍.*RSI5 34\.8/);
 assert.match(reply,/▸ 關鍵三點：突破起點 B 195 元｜回檔低點 C 182\.50 元｜底線防守 A 157 元/);
 assert.match(reply,/原回檔點 C 已失守/);
 assert.match(reply,/三大法人：同日資料尚未核驗/);
});
test('refuses mismatched market snapshot and never substitutes estimated turnover',async()=>{
 assert.equal(await officialQuote(raw,date,market,'0'.repeat(64),sha),null);
 assert.equal(await officialQuote({...raw,market:'TWSE'},date,market,market.contentSha256,sha),null);
 const q=await officialQuote(raw,date,market,market.contentSha256,sha);
 assert.match(stockPostclose(raw,date,{...q,tradeValueSource:'ESTIMATED'},null,trg).market,/成交金額 待核驗/);
});
test('checks institutional release digest and distinctly marks December 8 as historical',async()=>{
 const sessions=[...releaseManifest.historyDates,'2026-12-09','2026-12-10',date];
 const read=async p=>{if(p==='data/chips/manifest.json')return {data:releaseManifest};
  const bytes=await file(p);return {data:JSON.parse(bytes),bytes};};
 const lines=await institutionalLines(raw,date,sessions,read,sha);
 assert.match(lines,/同日資料尚未核驗/);
 assert.match(lines,/2026-12-08（歷史參考，不代表基準日）/);
 assert.match(lines,/外資（連 7 日買）\n  ├ \+265 張/);
 assert.match(lines,/連 7 日買/);
 const check=await institutionalLines(raw,date,sessions,read,async()=> '0'.repeat(64));
 assert.doesNotMatch(check,/2026-12-08|265/);
});

test('only a same-session matching release permits a directional chips summary',async()=>{
 const sessions=releaseManifest.historyDates;
 const read=async p=>{
  if(p==='data/chips/manifest.json')return {data:releaseManifest};
  const bytes=await file(p);return {data:JSON.parse(bytes),bytes};
 };
 const d=releaseManifest.tradeDate;
 const lines=await institutionalLines(raw,d,sessions,read,sha,releaseManifest.sourceSnapshotHash);
 assert.match(lines,/合計（連 1 日買）\n  ├ \+160 張.*\n  └ 近 5 日 \+648 張/);
 assert.match(lines,/合計都買超.*不影響評分/);
 assert.doesNotMatch(lines,/歷史參考/);
 const wrong=await institutionalLines(raw,d,sessions,read,sha,'0'.repeat(64));
 assert.doesNotMatch(wrong,/買超|265/);
});

test('independently verified institutional data is visible even before 63 bars, with no score',async()=>{
 const id='2249',archive=date+'/'+id+'.json',p='data/research/'+archive;
 const record=await obj(p);
 const entry={code:id,ready:false,name:record.name,market:record.market,bars:record.dailySeries.length,
  zero:0,missing:0,path:archive,sha256:await sha(await file(p))};
 const m={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[id]:entry},
  snapshotContentSha256:market.contentSha256,researchSessions:record.tradingCalendar.dates};
 const reply=await getStock(id,date,async u=>{
  const url=new URL(u).pathname.replace('/VIP-6-SEARCH-Delay/','');
  if(url==='data/research/manifest.json')return Response.json(m);
  if(url==='data/market/latest.json')return Response.json(market);
  if(url==='data/chips/manifest.json')return Response.json(releaseManifest);
  if(url===p||url==='data/chips/'+releaseManifest.files.stocks.path)return new Response(await file(url));
  throw Error(url);
 });
 assert.match(reply,/基本行情.*連續 35 個交易日.*2026-12-08（歷史參考.*外資（連 4 日買）\n  ├ \+20 張.*合計（連 2 日買）\n  ├ \+17 張/s);
 assert.doesNotMatch(reply,/🏆|型態 \d+ 分|合計都買超/);
});

async function archivedReply(id){
 const archive=date+'/'+id+'.json',path='data/research/'+archive;
 const stock=await obj(path);
 const chips=await obj('data/chips/archive/2026-12-11/0b1a94969eb28787dad8.json');
 const entry={code:id,ready:true,name:stock.name,market:stock.market,path:archive,sha256:await sha(await file(path))};
 const manifest={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[id]:entry},
  snapshotContentSha256:market.contentSha256,researchSessions:stock.tradingCalendar.dates};
 return getStock(id,date,async url=>{
  const p=new URL(url).pathname.replace('/VIP-6-SEARCH-Delay/','');
  if(p==='data/research/manifest.json')return Response.json(manifest);
  if(p==='data/market/latest.json')return Response.json(market);
  if(p==='data/chips/manifest.json')return Response.json(chips);
  if(p===path||p==='data/chips/'+chips.files.stocks.path)return new Response(await file(p));
  throw Error(p);
 });
}

test('2308 negative gap: mobile cards, one next-session list, tree rows, HTML and length',async()=>{
 const {htmlChunks,escapeHtml}=await import('./transport-v930.mjs');
 const {saraChunks}=await import('./sara-v949.mjs');
 const msg=await archivedReply('2308');
 assert.doesNotMatch(msg,/沙拉|追高|　|NaN|undefined/);
 assert.equal(msg.match(/下一個交易日/g).length,1);
 const cards=msg.split('\n\n━━━━━━━━━━━━━━\n\n');
 assert.deepEqual(cards.map(s=>s.split(' ')[0]),['📌','🧭','📖','⚠️','🏦','📝']);
 assert.match(cards[0],/2308 台達電（電子-零組件）｜2026-12-11 盤後\n• 收盤 955 元；漲跌 -90 元（-8.61%）\n• 5 天均價（MA5）1,039 元｜20 天均價（MA20）1,079\.75 元\n🏆 總評：莎拉老師型態 30 分（D 級）/);
 assert.match(cards[1],/生命線：1,085 元.*三叉戟支撐線：864 元.*📐 波段目標測算（N 字結構）：目前還沒形成完整波段（A／B／C），暫不預估目標價。/s);
 assert.match(cards[2],/今天怎麼走：\n  12\/11.*量和力道：\n  單日總成交量 17,516\.079 張.*均線怎麼看：\n  假設.*📊 盤後量價補充.*167\.38 億元.*RSI5 21\.9/s);
 assert.match(cards[3],/突破狀態（尚未突破）：\n  近 4.*要小心續弱：\n  收盤已跌破生命線 1,085 元，且低於 20 天均價（MA20）11\.55%，力道比昨天弱，留意續跌與回測風險。.*📋 下一個交易日觀察\n▸ 🔎 短線站回：.*轉強：.*回檔觀察：.*上檔：.*下檔：.*※ 僅供盤後研究/s);
 assert.equal(cards[4].match(/^▸ (外資|投信|自營商|合計)（連 \d+ 日賣）\n  ├ .* 張｜估 .* 億元\n  └ 近 5 日 .* 張｜5 日估 .* 億元/gm).length,4);
 assert.match(cards[4],/合計（連 4 日賣）\n  ├ -3,438 張｜估 -32\.83 億元\n  └ 近 5 日 -5,746 張｜5 日估 -57\.05 億元\n\n※ 當日與近 5 日合計都賣超.*\n※ 金額為各日收盤價估算/);
 assert.match(cards[5],/分數不代表勝率.*歷史均價未還原.*\n※ SNR：看 K 線走得順不順。\n※ TNR：看收盤價方向是否一致。\n※ 越接近 1 越順暢，上漲、下跌皆可能，不是買進訊號。\n🔗 https:/);
 const special=msg.replace('台達電','台達電 & <b>"特殊"');
 const parts=saraChunks(special,htmlChunks);
 assert.deepEqual(parts,[escapeHtml(special)]);
 assert.ok(parts[0].length<4096);
});

test('3008 sell-off retains original grade, risk, historical levels, references and one HTML message',async()=>{
 const {htmlChunks,escapeHtml}=await import('./transport-v930.mjs');
 const {saraChunks}=await import('./sara-v949.mjs');
 const msg=await archivedReply('3008');
 assert.match(msg,/3008 大立光（電子-光電）｜2026-12-11 盤後.*收盤 3,895 元；漲跌 -380 元（-8\.89%）.*型態 24 分（D 級）.*(?:⚠️|🟠) 尚未突破，留意續跌/s);
 assert.match(msg,/生命線：3,990 元.*三叉戟支撐線：3,880 元.*三叉戟預備防線：3,795 元/s);
 assert.match(msg,/買盤力道偏弱，目前尚未看到止跌轉強跡象/);
 assert.match(msg,/60 天均價（MA60）5,425\.58 元/);
 assert.match(msg,/20 日量比 0\.51 倍（量能明顯縮減，對比前 20 個交易日）.*短線動能 RSI5 29\.4（偏弱／接近超賣）/);
 assert.match(msg,/▸ 下檔：先守 3,880 元（-0\.39%，三叉戟支撐）；若收盤跌破，再留意 3,795 元預備防線。/);
 assert.doesNotMatch(msg,/🔴|下檔防守|上漲力道沒有繼續變強|\.00 元|元 +\p{Script=Han}/u);
 assert.match(msg,/🏦 三大法人｜2026-12-11.*※ 金額為各日收盤價估算，非實際成交金額。/s);
 assert.deepEqual(saraChunks(msg,htmlChunks),[escapeHtml(msg)]);
 assert.ok(escapeHtml(msg).length<4096);
});

test('1229: risk-blocked retest, failed breakout, MA20 defense, verified chips and beginner labels',async()=>{
 const {htmlChunks,escapeHtml}=await import('./transport-v930.mjs');
 const {saraChunks}=await import('./sara-v949.mjs');
 const msg=await archivedReply('1229');
 const cards=msg.split('\n\n━━━━━━━━━━━━━━\n\n');
 assert.deepEqual(cards.map(c=>c.split(' ')[0]),['📌','🧭','📖','⚠️','🏦','📝']);
 assert.match(cards[0],/1229 聯華（食品工業）｜2026-12-11 盤後.*收盤 41\.05 元；漲跌 -1\.20 元（-2\.84%）.*5 天均價（MA5）41\.34 元｜20 天均價（MA20）40\.21 元.*型態 45 分（D 級）.*突破失守，假突破高風險/s);
 assert.doesNotMatch(msg,/） |[+-]0\.00 億元|🎯 波段目標|NaN|undefined/);
 assert.ok(cards[0].includes([
  '🎯 買進與停損參考',
  '▸ 突破買點｜目前暫無（盤中雖衝過關卡，但收盤沒站穩，先不列入）；原計畫取消，不沿用舊進場價。',
  '▸ 回測｜觀察價：41.20 元｜失效參考：40.90 元',
  '  ・狀態：只是觀察價：風險條件沒過關，不宜當成買點。',
  '  ・執行判斷：風險或條件未通過，先不買。',
  '  ・觀察條件（不等於進場）：拉回守住前高關卡、收盤比前一日高且高於 41.20 元、收盤靠近當日高點（上影線不能太長），且成交量達近 5 天均量的 1.2 倍以上。',
  '  ・失效定義：若收盤跌破 40.90 元，原本看好的理由就不成立（此為原計畫失效線，非成交保證）。'
 ].join('\n')),cards[0]);
 assert.ok(cards[0].includes('※ 盤後研究參考。碰到價位不等於可以買賣；跳空時，停損不一定成交在參考價。'));
 assert.match(cards[1],/▸ ❌ 原突破防守價：41\.55 元.*生命線：41 元（2026-10-19 基準 K 棒 K3；/s);
 assert.ok(cards[1].includes([
  '📐 波段目標測算（N 字結構）',
  '▸ 關鍵三點：突破起點 B 40.40 元｜回檔低點 C 38.30 元｜底線防守 A 37.10 元',
  '▸ 進度狀態：已完成 N 字突破，第一段主要目標（1.618 倍延伸）還沒達標。',
  '▸ 延伸參考價：43.64 元（依既有模型估算）。'
 ].join('\n')),cards[1]);
 assert.match(cards[2],/60 天均價（MA60）39\.91 元/);
 assert.match(cards[3],/▸ 假突破風險（高風險）：\n  ・結果：[^\n]+12\/11[^\n]+\n  ・細節：[^\n]+1\/3 天/);
 assert.match(cards[3],/▸ 留意上方壓力：\n  [^\n]*2\.1%[^\n]*0\.24%[^\n]*接近前高壓力，反彈容易遇壓回落。/);
 assert.doesNotMatch(cards[3],/要小心追高|▸ 轉強：/);
 assert.ok(cards[3].includes('▸ 中期防守：看收盤能不能守住 20 天均價（MA20）40.21 元。'));
 assert.match(cards[4],/外資（連 8 日買）\n  ├ \+1,462 張｜估 \+0\.60 億元/);
 assert.match(cards[4],/投信（連 1 日買）\n  ├ \+6 張｜估 \+25 萬元\n  └ 近 5 日 \+8 張｜5 日估 \+33 萬元/);
 assert.match(cards[4],/※ 金額為各日收盤價估算，非實際成交金額。/);
 assert.match(cards[5],/分數不代表勝率.*歷史均價未還原/);
 assert.deepEqual(saraChunks(msg,htmlChunks),[escapeHtml(msg)]);
 assert.ok(escapeHtml(msg).length<4096);
});
