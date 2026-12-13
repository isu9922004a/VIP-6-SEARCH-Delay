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
 for(const line of base.split('\n').filter(Boolean))assert.ok(reply.split('\n').includes(line),line);
 assert.match(reply,/🧭.*🎯 N 字結構.*📖 日線觀察.*📊 盤後量價補充.*⚠️ 風險提醒.*📋 下一個交易日觀察.*🏦 三大法人/s);
 assert.match(reply,/原相 3227.*型態 34 分（D 級）.*182\.5 元（\+0\.27%）.*179\.5 元（-1\.37%）/s);
 assert.match(reply,/上櫃｜半導體業｜成交金額 1\.88 億元/);
 assert.match(reply,/走勢階段：箱型整理｜等收盤確認/);
 assert.match(reply,/MA60 183\.43/);
 assert.match(reply,/20 日量比 0\.92 倍.*RSI5 34\.8/);
 assert.match(reply,/B 195｜回檔參考 C 182\.5｜結構防守 A 157/);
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
 assert.match(lines,/外資（連 7 日買）\n  ├ \+265\.054 張/);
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
 assert.match(lines,/合計（連 1 日買）\n  ├ \+159\.872 張.*\n  └ 近 5 日 \+648\.342 張/);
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

test('2308 negative gap: mobile cards, one next-session list, tree rows, HTML and length',async()=>{
 const {htmlChunks,escapeHtml}=await import('./transport-v930.mjs');
 const {saraChunks}=await import('./sara-v949.mjs');
 const id='2308',archive=date+'/'+id+'.json',path='data/research/'+archive;
 const stock=await obj(path);
 const chips=await obj('data/chips/archive/2026-12-11/0b1a94969eb28787dad8.json');
 const entry={code:id,ready:true,name:stock.name,market:stock.market,path:archive,sha256:await sha(await file(path))};
 const manifest={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[id]:entry},
  snapshotContentSha256:market.contentSha256,researchSessions:stock.tradingCalendar.dates};
 const msg=await getStock(id,date,async url=>{
  const p=new URL(url).pathname.replace('/VIP-6-SEARCH-Delay/','');
  if(p==='data/research/manifest.json')return Response.json(manifest);
  if(p==='data/market/latest.json')return Response.json(market);
  if(p==='data/chips/manifest.json')return Response.json(chips);
  if(p===path||p==='data/chips/'+chips.files.stocks.path)return new Response(await file(p));
  throw Error(p);
 });
 assert.doesNotMatch(msg,/沙拉|追高|　|NaN|undefined/);
 assert.equal(msg.match(/下一個交易日/g).length,1);
 const cards=msg.split('\n\n━━━━━━━━━━━━━━\n\n');
 assert.deepEqual(cards.map(s=>s.split(' ')[0]),['📌','🧭','📖','⚠️','🏦','📝']);
 assert.match(cards[0],/台達電 2308｜2026-12-11 盤後\n• 收盤 955 元；漲跌 -90 元（-8.61%）\n• 5 天均價（MA5）1,039｜20 天均價（MA20）1,079.75\n🏆 總評：莎拉老師型態 30 分（D 級）/);
 assert.match(cards[1],/生命線：1,085\.00 元.*三叉戟支撐線：864\.00 元.*🎯 N 字結構：尚無有效/s);
 assert.match(cards[2],/今天怎麼走：\n  12\/11.*量和力道：\n  單日總成交量 17,516\.079 張.*均線怎麼看：\n  假設.*📊 盤後量價補充.*167\.38 億元.*RSI5 21\.9/s);
 assert.match(cards[3],/突破狀態（尚未突破）：\n  近 4.*要小心續弱：\n  收盤已跌破生命線 1,085 元，且低於 20 天平均價 11\.55%，力道比昨天弱，留意續跌與回測風險。.*📋 下一個交易日觀察\n▸ 🔎 短線站回：.*轉強：.*回檔觀察：.*上檔：.*下檔：.*※ 僅供盤後研究/s);
 assert.equal(cards[4].match(/^▸ (外資|投信|自營商|合計)（連 \d+ 日賣）\n  ├ .* 張｜估 .* 億元\n  └ 近 5 日 .* 張｜5 日估 .* 億元/gm).length,4);
 assert.match(cards[4],/合計（連 4 日賣）\n  ├ -3,437\.768 張｜估 -32\.8307 億元\n  └ 近 5 日 -5,745\.624 張｜5 日估 -57\.0481 億元\n\n※ 當日與近 5 日合計都賣超.*\n※ 金額為各日收盤價估算/);
 assert.match(cards[5],/分數不代表勝率.*歷史均價未還原.*\n🔗 https:/);
 const special=msg.replace('台達電','台達電 & <b>"特殊"');
 const parts=saraChunks(special,htmlChunks);
 assert.deepEqual(parts,[escapeHtml(special)]);
 assert.ok(parts[0].length<4096);
});
