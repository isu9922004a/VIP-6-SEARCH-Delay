import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parse,callbackCommand,keyboardFor,response} from './core.mjs';
import {loadEntryBoard} from '../entry-board.mjs';
import {entryReply} from './entry-menu.mjs';
const read=p=>readFile(p,'utf8');
test('open simulation accepts only valid codes and finite positive prices; buttons stay local',()=>{
  assert.deepEqual(parse('/entry@mybot 2385 100.50'),{type:'entry',code:'2385',open:100.5});
  assert.equal(parse('隔日防追高').type,'entry');
  assert.equal(parse('/entry 2385 -90').type,'entry_usage');
  assert.equal(parse('/entry 2385 0').type,'entry_usage');
  assert.equal(callbackCommand('/entry ../../x'),null);
  assert.equal(callbackCommand('/entry 2385'),'/entry 2385');
  assert.equal(callbackCommand('/breadth'),'/breadth');
  assert.ok(keyboardFor(parse('/stock 2385')).inline_keyboard.flat().find(x=>x.callback_data==='/entry 2385'));
});
test('price board cannot substitute stale dates or use malformed data',async()=>{
  const result=await entryReply(parse('/entry 2385 100'),read,new Date('2100-01-01'));
  assert.match(result,/尚未核驗/);
  assert.doesNotMatch(result,/開高達|前高|元/);
  assert.match(await response(parse('/breadth'),async()=>new Response('{}')),/尚未核驗/);
});
test('Telegram and website use the same covered stocks, dates and risk thresholds',async()=>{
  const market=JSON.parse(await read('data/market/latest.json')),now=new Date(market.tradeDateIso+'T10:00Z');
  const check=JSON.parse(await read('data/price-check/latest.json'));
  const reply=cmd=>entryReply(parse(cmd),read,now);
  if(market.contentSha256!==check.snapshotHash)return assert.match(await reply('/entry'),/尚未核驗/);
  const board=await reply('/breadth');
  assert.match(board,/產業突破分布/);assert.ok(board.includes(check.date));
  const e=Object.entries(check.records).find(([,r])=>r.entryGuard&&r.sameVolume&&r.entryGuard.breakout);
  if(!e)return;
  const [code,{entryGuard:g}]=e;
  assert.match(await reply('/entry '+code+' '+Number((g.close*1.03).toFixed(5))),/開高達 3%/);
  assert.match(await reply('/entry '+code+' '+Number((g.priorHigh*.99).toFixed(5))),/失守前高/);
});

test('size with a code uses optional verified ATR and falls back to the same arithmetic on missing data',async()=>{
 const cmd=parse('/size@mybot 2385 97 95.1 10000');
 assert.deepEqual(cmd,{type:'size',code:'2385',entry:97,stop:95.1,riskBudget:10000});
 const plain=await entryReply(cmd,async()=>{throw Error('offline');});
 assert.match(plain,/最多約 5,263 股（5 張 263 股）/);
 assert.doesNotMatch(plain,/ATR|洗出/);
});
test('entry and size share the price release, keeping legacy stocks and skipping ex-rights ATR',async t=>{
 const {contentSha256,...release}=JSON.parse(await read('data/price-check/latest.json'));
 const now=new Date(release.date+'T10:00Z');
 const market=JSON.parse(await read('data/market/latest.json'));
 if(release.snapshotHash!==market.contentSha256)return t.skip('price release is being updated');
 const {rows}=await loadEntryBoard(read,now);
 const code=rows.find(r=>r.code==='2385'&&r.guard)?.code??rows.find(r=>r.guard)?.code;
 const record=release.records[code],g=record?.entryGuard;
 if(!g)return t.skip('no covered stock');
 const reply=async cmd=>{
  const hash=createHash('sha256').update(JSON.stringify(release)).digest('hex');
  const text=JSON.stringify({...release,contentSha256:hash});
  return entryReply(parse(cmd),p=>p==='data/price-check/latest.json'?text:read(p),now);
 };
 const entry='/entry '+code+' '+g.close,size='/size '+code+' 97 95.1 10000';
 delete record.atr14;
 delete g.atr14;
 const old=await reply(entry);
 assert.match(old,/假設開盤/);
 assert.doesNotMatch(old,/ATR/);
 assert.doesNotMatch(await reply(size),/ATR/);
 record.atr14=g.atr14=3.0098;
 const withAtr=await reply(entry);
 assert.equal(withAtr.replace(/平常一天大約震盪[^\n]+\n/,''),old);
 assert.match(withAtr,/平常一天大約震盪 3\.01 元/);
 if(code==='2385'&&g.close===97)assert.match(withAtr,/3\.1%・適中）.*等於約 90\.98 元/);
 assert.match(await reply(size),/最多約 5,263 股[\s\S]*0\.6 倍 ATR.*洗出/);
 delete record.entryGuard;
 assert.match(await reply(size),/0\.6 倍 ATR.*洗出/);
 record.entryGuard=g;
 record.state='EX_RIGHTS';
 assert.doesNotMatch(await reply(entry),/ATR/);
 assert.doesNotMatch(await reply(size),/ATR/);
});

test('beginner entry report retains exact verified 2385 metrics, risk and unrounded open threshold',async t=>{
 const market=JSON.parse(await read('data/market/latest.json'));
 const release=JSON.parse(await read('data/price-check/latest.json'));
 if(market.tradeDateIso!=='2026-12-24'||release.snapshotHash!==market.contentSha256)return t.skip('official fixture has rolled forward');
 const now=new Date(release.date+'T10:00Z'),reply=cmd=>entryReply(parse(cmd),read,now);
 const noOpen=await reply('/entry 2385');
 assert.match(noOpen,/收盤 97 元/);
 assert.match(noOpen,/前 5 日高 97\.9 元｜量比 1\.03 倍（比前 5 日平均多約 3%）/);
 assert.match(noOpen,/收盤位置 41%（收在當日高低價範圍的下半部）｜上影 59%/);
 assert.match(noOpen,/現在先不要買/);
 assert.match(noOpen,/盤中碰到或超過前高 97\.9 元，但收盤沒站上/);
 assert.match(noOpen,/等收盤站上前高 97\.9 元，再核對量能與原風控；盤中碰到不算/);
 assert.match(noOpen,/先前突破曾失守/);
 assert.match(noOpen,/平常一天大約震盪 3\.01 元（近 14 日 ATR\(14\)，相當於收盤價 3\.1%・適中）/);
 assert.match(noOpen,/只量波動，不猜明天漲跌/);
 assert.match(noOpen,/2 倍波動約 6\.02 元：收盤 97 元減去約 6\.02 元，等於約 90\.98 元.*不是買點、原防守價或建議停損/);
 assert.match(noOpen,/輸入 \/entry 2385 97/);
 assert.match(noOpen,/開高達 3%（本檔門檻 99\.91 元，約 100 元）/);
 assert.match(noOpen,/手動試算，非即時報價，並非買賣訊號。除權息或價格調整日不適用/);
 const scenario=async open=>(await reply('/entry 2385 '+open)).split('\n').find(l=>l.startsWith('試算結果｜'));
 assert.doesNotMatch(await scenario(97),/開高達 3%/);
 assert.doesNotMatch(await scenario(99.90999),/開高達 3%/);
 assert.match(await scenario(99.91),/開高達 3%，等拉回/);
 assert.match(await scenario(100),/開高達 3%，等拉回/);
 assert.match(await reply('/entry 2385 100'),/假設開盤 100 元（\+3\.09%）/);
 const invalid=await reply('/entry 2385 0');
 assert.match(invalid,/請輸入四位股票代號與正數開盤價/);
 assert.doesNotMatch(invalid,/前 5 日高|實際買點/);
 const excluded=await reply('/entry 1437 30.25');
 assert.match(excluded,/暫不試算/);
 assert.doesNotMatch(excluded,/ATR|假設開盤|量比/);
});

test('beginner wording distinguishes actual close-breakout and not-yet-touched prior high',async t=>{
 const market=JSON.parse(await read('data/market/latest.json')),now=new Date(market.tradeDateIso+'T10:00Z');
 const release=JSON.parse(await read('data/price-check/latest.json'));
 if(market.tradeDateIso!=='2026-12-24'||release.snapshotHash!==market.contentSha256)return t.skip('official fixture has rolled forward');
 const reply=cmd=>entryReply(parse(cmd),read,now);
 const breakout=await reply('/entry 5388 109.5');
 assert.match(breakout,/短線過熱/);
 assert.match(breakout,/接下來等回測前高 102\.5 元並守穩，再核對原風控/);
 assert.doesNotMatch(breakout,/盤中碰到或超過前高 102\.5 元，但收盤沒站上/);
 assert.match(breakout,/平常一天大約震盪 4\.66 元/);
 const board=await loadEntryBoard(read,now),untouched=board.rows.find(r=>r.guard&&!r.guard.breakout&&r.guard.high<r.guard.priorHigh);
 assert.ok(untouched);
 const text=await reply('/entry '+untouched.code+' '+untouched.close);
 assert.match(text,/尚未收盤突破前高/);
 assert.doesNotMatch(text,/盤中碰到或超過前高/);
});

test('entry explains official ex-rights date and calendar count without changing guard or other commands',async t=>{
 const market=JSON.parse(await read('data/market/latest.json'));
 const release=JSON.parse(await read('data/price-check/latest.json'));
 if(market.tradeDateIso!=='2026-12-24'||release.snapshotHash!==market.contentSha256)return t.skip('official fixture has rolled forward');
 const now=new Date(release.date+'T10:00Z'),reply=cmd=>entryReply(parse(cmd),read,now);
 for(const cmd of ['/entry 2330','/entry 2330 2120']){
  const text=await reply(cmd);
  assert.match(text,/收盤 2120 元/);
  assert.match(text,/暫不試算｜近期曾除權息，價格基準不同/);
  assert.match(text,/12\/10 曾除權息，之後已過 10 個交易日（系統需核對最近 26 個交易日價格基準一致）/);
  assert.match(text,/成交量門檻已通過。不是查不到今日行情/);
  assert.doesNotMatch(text,/假設開盤|ATR|已核對 10 根/);
 }
 const plain=await loadEntryBoard(read,now),diagnostic=await loadEntryBoard(read,now,{diagnosticCode:'2330'});
 const target=diagnostic.rows.find(r=>r.code==='2330');
 assert.equal(target.reason,'價格或成交股數待核對');
 assert.equal(target.guard,null);assert.ok(target.priceDiagnostic);
 delete target.priceDiagnostic;
 assert.deepEqual(diagnostic,plain);
 for(const code of ['2345','2474','3701']){
  const e=release.records[code];
  if(e?.state!=='EX_RIGHTS')continue;
  const latest=release.sources[e.market].flatMap(r=>r.rows).filter(([,c])=>c===code).map(([d])=>d).sort().at(-1);
  const expected=release.dates.filter(d=>d>latest).length;
  assert.ok((await reply('/entry '+code)).includes(latest.slice(5).replace('-','/')+' 曾除權息，之後已過 '+expected+' 個交易日'));
 }
 assert.match(await reply('/entry 1437'),/當日成交量未達 1,000 張/);
 assert.doesNotMatch(await reply('/entry 1437'),/曾除權息/);
 assert.match(await reply('/entry 9999'),/找不到此代號/);
 assert.doesNotMatch(await reply('/size 2330 2120 2100 10000'),/近期曾除權息|已過 10/);
 assert.doesNotMatch(await reply('/breadth'),/近期曾除權息|已過 10/);
});

test('entry missing or conflicting evidence keeps generic fallback and diagnoses only verified states',async t=>{
 const market=JSON.parse(await read('data/market/latest.json')),release=JSON.parse(await read('data/price-check/latest.json'));
 const now=new Date(release.date+'T10:00Z');
 if(market.tradeDateIso!=='2026-12-24'||release.snapshotHash!==market.contentSha256)return t.skip('official fixture has rolled forward');
 const official=release.records['2385'];
 assert.equal(official.state,'ALIGNED');
 const {contentSha256,...body}=release;
 const reply=async (record,cmd='/entry 2385 100')=>{
  const records={...body.records};
  if(record)records['2385']=record;else delete records['2385'];
  const payload={...body,records},hash=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return entryReply(parse(cmd),p=>p==='data/price-check/latest.json'?JSON.stringify({...payload,contentSha256:hash}):read(p),now);
 };
 for(const [state,why] of Object.entries({
  HISTORY:'最近 26 個交易日的連續價格資料不足',
  REFERENCE:'官方交易參考價資料不足',
  RESET:'官方交易參考價與前一交易日收盤不同',
  QUOTE:'逐日行情尚未與官方資料核對一致',
  EX_PENDING:'官方除權息紀錄尚待核對'
 })){
  const text=await reply({...official,state});
  assert.ok(text.includes('暫不試算｜'+why));assert.doesNotMatch(text,/假設開盤|ATR/);
 }
 assert.match(await reply({...official,sameVolume:false}),/暫不試算｜近期成交股數尚未核對一致/);
 assert.match(await reply({...official,entryGuard:null}),/暫不試算｜原試算所需的價格、成交量或風控資料仍待核對/);
 for(const record of [null,{...official,state:'EX_RIGHTS'},{...official,state:'RESET',sha256:'0'.repeat(64)},{...official,state:'QUOTE',market:'TPEX'}]){
  const text=await reply(record);
  assert.match(text,/暫不試算｜價格或成交股數待核對/);
  assert.doesNotMatch(text,/曾除權息|假設開盤|ATR/);
 }
});

test('standalone opening card uses exact stock callback, name query, and existing verified forecast',async t=>{
 assert.deepEqual(parse('/opening 2049'),{type:'opening',code:'2049'});
 assert.deepEqual(parse('/opening 上銀'),{type:'opening',name:'上銀'});
 assert.deepEqual(parse('明日開盤作戰卡 上銀'),{type:'opening',name:'上銀'});
 assert.equal(callbackCommand('/opening 2049'),'/opening 2049');
 assert.equal(callbackCommand('/opening ../2049'),null);
 assert.equal(parse('/opening').type,'opening_usage');
 assert.match(await response(parse('/opening'),()=>{throw Error('unexpected read');}),/\/opening 上銀/);
 const manifest=JSON.parse(await read('data/opening-forecast/manifest.json'));
 if(manifest.asOf!=='2026-12-24')return t.skip('historical snapshot has rolled forward');
 const now=new Date(Date.parse(manifest.generatedAt)+60000);
 const cmd=parse('/opening 上銀'),out=await entryReply(cmd,read,now);
 assert.match(out,/2049 上銀｜明日開盤作戰卡/);
 assert.match(out,/AI 預估開盤約 395 元；可能範圍 384\.22～406\.93 元/);
 assert.match(out,/AI 尚未優於簡單基準/);
 assert.doesNotMatch(out,/隔日防追高｜|三 AI 走勢預測/);
 assert.equal(out,await entryReply(parse('/opening 2049'),read,now));
 assert.ok(keyboardFor(cmd).inline_keyboard.flat().some(b=>b.callback_data==='/stock 2049'));
 const withheld=await entryReply(parse('/opening 2330'),read,now);
 assert.match(withheld,/暫不列價/);
 assert.doesNotMatch(withheld,/AI 預估開盤約/);
 const stale=await entryReply(parse('/opening 2049'),read,new Date('2100-01-01'));
 assert.match(stale,/暫不列價/);
});
