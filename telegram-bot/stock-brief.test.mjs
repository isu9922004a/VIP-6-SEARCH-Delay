import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parse,keyboardFor,response,callbackCommand} from './core.mjs';
import {atrSummary} from '../atr-risk.mjs';
import {gapThreshold,conditionDiagnostic} from './stock-brief.mjs';
import {formatSummary,levelZone,disclaimer} from './stock-summary.mjs';
import {htmlChunks} from './transport-v930.mjs';

const bullish={
 code:'1234',name:'樣本',industry:'28',date:'2026-12-24',verified:true,ready:true,
 close:101,high:102,low:99,ma5:99,ma20:98,ma60:97,priorHigh:100,volume:1234500,ratio:1.4,
 grade:'A',score:85,rating:{risk:'low'},stage:'BULL_CONTINUE',supports:[99,99.1],
 levels:[{id:'BREAKOUT',actionState:'CLOSE_CONDITIONS_MET',triggerPrice:100,stopPrice:95,
  confirmationText:'成交量至少是前 5 個交易日平均的 1.2 倍。'}]
};
test('B: only an existing confirmed setup can be green. Show trigger, stop and percentage',()=>{
 const msg=formatSummary(bullish);
 assert.match(msg,/🟢 條件符合｜85 分（A 級）/);
 assert.match(msg,/波段突破已達標.*收盤高於 100\.00.*1\.2 倍.*停損 95\.00.*-5%/);
 assert.match(msg,/1,235 張/);
 assert.doesNotMatch(msg,/皆觀望/);
 for(const [patch,color] of [
  [{lifeBroken:true},'🔴 轉弱警戒'],[{stage:'BEAR'},'🔴 轉弱警戒'],
  [{rating:{risk:'high'}},'🟠 暫不追價'],[{grade:'D'},'🟠 暫不追價'],
  [{blocked:true},'🟠 暫不追價'],[{rejected:true},'🟠 暫不追價'],
  [{hot:true},'🟡 等待確認'],[{levels:[]},'🟡 等待確認'],
  [{ready:false},'⚪ 資料不足'],[{verified:false},'⚪ 資料不足']
 ])assert.ok(formatSummary({...bullish,...patch}).split('\n')[2].startsWith(color),JSON.stringify(patch));
});
test('intraday and retest pass through their own statuses, no fabricated stop',()=>{
 const card={title:'當沖做多',status:'待盤中確認',entry:104,stop:100};
 const msg=formatSummary({...bullish,dayCards:[card],levels:[]});
 assert.match(msg,/當沖做多候選.*104\.00.*停損 100\.00.*-3\.8%/);
 assert.doesNotMatch(msg,/🟢 條件符合/);
 const retest=formatSummary({...bullish,levels:[{...bullish.levels[0],id:'RETEST'}]});
 assert.match(retest,/波段回測已達標.*拉回守穩/);
 const short=formatSummary({...bullish,levels:[],dayCards:[{title:'當沖做空',status:'已列入候選，待盤中確認'}]});
 assert.match(short,/當沖做空候選，等盤中確認/);
 assert.doesNotMatch(short,/停損|已達標/);
});
test('C: incomplete facts are omitted and escaped once in the real HTML transport',()=>{
 for(const m of [null,{}, {...bullish,verified:false},{...bullish,ma20:null,volume:undefined,rating:null}]){
  const msg=formatSummary(m);
  assert.match(msg,/⚪ 資料不足/);
  assert.doesNotMatch(msg,/暫不作判斷|待核對|尚未核驗|undefined|NaN|Infinity|SNR|波段突破已達標/);
  assert.ok(msg.endsWith(disclaimer));
 }
 const msg=formatSummary({...bullish,name:'甲<&"乙>_*[x]（測試）',chips:null,fundamental:null});
 const chunks=htmlChunks(msg);
 assert.equal(chunks.length,1);assert.ok(chunks[0].length<1200);
 assert.match(chunks[0],/甲&lt;&amp;&quot;乙&gt;_\*\[x\]/);
 assert.doesNotMatch(chunks[0],/[<>]|&amp;lt;/);
});
test('D: +3% uses the tick at the target, including moves across a tick band',()=>{
 for(const [c,o] of [[5.01,5.17],[9.99,10.3],[24.25,25],[48.55,50.1],[50,51.5],
  [67.8,69.9],[97,100],[99.9,103],[100,103],[101,104.5],[495,510],[500,515],
  [601,620],[999,1030],[1005,1040],[0,null],[NaN,null]])assert.equal(gapThreshold(c),o,String(c));
});
test('support and resistance merge strictly below 0.5%, with no chaining across the boundary',()=>{
 assert.equal(levelZone(96.5,[96.4,96.3],97),'96.30～96.50（-0.7%～-0.5%）');
 assert.equal(levelZone(100,[100.5],99),'100.00（+1.0%）');
 assert.equal(levelZone(100,[100.3,100.6],99),'100.00～100.30（+1.0%～+1.3%）');
 assert.equal(levelZone(100,[100.4],100.2),'100.00（-0.2%）');
});
test('detail callback paths are explicit and confined to the requested stock',()=>{
 for(const tab of ['tech','chips','plan','risk']){
  const action='/detail 2385 '+tab;
  assert.equal(callbackCommand(action),action);
  assert.deepEqual(parse(action),{type:'stock',code:'2385',tab});
 }
 for(const invalid of ['/detail 2385 bogus','/detail ../2 risk','/detail 2385 plan xyz','/detail 2385 risk\n/subscribe'])assert.equal(callbackCommand(invalid),null);
});
test('A: 2385 stock and name summaries share keyboard and refuse missing price evidence',async t=>{
 const read=path=>readFile('data/'+path);
 const m=JSON.parse(await read('market/latest.json'));
 const fixture=JSON.parse(await read('price-check/latest.json'));
 if(m.tradeDateIso!=='2026-12-24'||fixture.snapshotHash!==m.contentSha256)return t.skip('historical snapshot has rolled forward');
 const query=async(text,receipt)=>{
  const cmd=parse(text),fetcher=async u=>{
   const key=new URL(u).pathname.split('/data/')[1];
   if(!key||key.startsWith('long-history/')||receipt===null&&key==='price-check/latest.json')return new Response(null,{status:404});
   if(receipt&&key==='price-check/latest.json')return new Response(receipt);
   try{return new Response(await read(key));}catch{return new Response(null,{status:404});}
  };
  const out=await response(cmd,fetcher,new Date(m.tradeDateIso+'T12:00Z'));
  return {out,buttons:keyboardFor(cmd).inline_keyboard.flat()};
 };
 const a=await query('群光');
 assert.equal(a.out,(await query('2385')).out);
 assert.ok(a.out.length<1050);assert.equal(htmlChunks(a.out).length,1);
 assert.match(a.out,/2385 群光（電子-零組件）/);
 assert.match(a.out,/收盤 97\.00 元（\+1\.15%）｜量約 2,133 張（5 日均量 1\.03 倍）/);
 assert.match(a.out,/🟠 暫不追價｜50 分（D 級）｜前次突破失守/);
 assert.match(a.out,/動能｜初步觀察：RSI5.*RSI14.*MACD.*待核對/);
 assert.match(a.out,/12\/23.*96\.40.*站回.*假突破高風險/);
 assert.match(a.out,/當沖／波段／回測皆觀望.*101\.50.*90\.30.*-11% 太遠/);
 assert.match(a.out,/97\.90（\+0\.9%）.*100\.00 以上（\+3%/);
 assert.match(a.out,/96\.30～96\.50（-0\.7%～-0\.5%）.*月線 95\.10（-2\.0%）/);
 assert.match(a.out,/籌碼｜偏買：三大法人合計：今日 \+325\.792 張、近5日 \+2,350\.489 張、近10日 \+3,790\.267 張/);
 assert.match(a.out,/營收年減 23\.57%，Q3 營益率 6\.36%（年減 3\.15 個百分點），基本面偏弱/);
 assert.match(a.out,/隔日試算 \/entry 2385 97\n🔗 .*\?stock=2385/);
 assert.ok(a.out.endsWith(disclaimer));
 assert.doesNotMatch(a.out,/119\.21|延伸參考價|N 字|暫不作判斷|NaN|undefined/);
 for(const label of ['🔎 現況重點','動能｜','趨勢｜','籌碼｜','合併觀察｜','風險：','策略：','還沒買｜','已持有｜','📊 本業','96.40','97.90','※'])
  assert.equal(a.out.split(label).length,2,label);
 const tech=await query('/detail 2385 tech');
 assert.match(tech.out,/三叉戟壓力線[\s\S]*基準 K 棒 K3[\s\S]*突破起點 B .*回檔低點 C .*底線防守 A[\s\S]*119\.21[\s\S]*SNR 0\.43／TNR 0\.40/);
 const chips=await query('/detail 2385 chips');
 assert.match(chips.out,/5 日估 \+2\.26 億元｜10 日估 \+3\.62 億元/);
 assert.ok(htmlChunks(tech.out).length===1&&htmlChunks(chips.out).length===1);
 for(const tab of ['tech','chips','plan','risk'])assert.ok(a.buttons.some(b=>b.callback_data==='/detail 2385 '+tab));
 assert.ok(a.buttons.some(b=>b.callback_data==='/opening 2385'&&b.text.includes('明日開盤作戰卡')));
 const r=await query('/detail 2385 risk');
 assert.match(r.out,/近 10 日缺口｜沒有/);
 assert.ok(r.buttons.some(b=>b.callback_data==='/stock 2385'));
 const pending=await query('2385',null);
 assert.match(pending.out,/⚪ 資料不足/);
 assert.doesNotMatch(pending.out,/97\.90|開高|條件符合|日均波動/);

 // Re-seal an in-memory release only. No checked-in market or strategy data is changed.
 const raw=JSON.parse(await read('research/'+fixture.date+'/2385.json'));
 const {contentSha256,...release}=fixture;
 const receipt=release.records['2385'];
 const sealed=()=>JSON.stringify({...release,contentSha256:createHash('sha256').update(JSON.stringify(release)).digest('hex')});
 delete receipt.atr14;
 delete receipt.entryGuard.atr14;
 const legacy=(await query('2385',sealed())).out;
 assert.ok(legacy.length<1050);
 assert.doesNotMatch(legacy,/日均波動|洗出/);
 const atr=atrSummary(raw.canonicalBars.slice(-26));
 receipt.entryGuard.atr14=Number(atr.atr14.toFixed(4));
 const verified=sealed();
 const summary=(await query('2385',verified)).out;
 assert.ok(summary.length<1050);
 assert.equal(htmlChunks(summary).length,1);
 assert.equal(summary.split('\n').length,legacy.split('\n').length);
 assert.equal(summary.split('\n')[2],legacy.split('\n')[2]);
 assert.match(summary,/• 趨勢｜.*日均波動 3\.01 元（適中）/);
 assert.match(summary,/已持有｜短線先守 96\.30～96\.50.*小於 1 日正常波幅.*務必看收盤.*月線 95\.10/);
 assert.doesNotMatch(summary,/×ATR|延伸參考價|\/size/);
 const advanced=(await query('/detail 2385 tech',verified)).out;
 assert.match(advanced,/ATR\(14\) 日均波動：3\.01 元（3\.1%・適中），只量波動，不猜漲跌/);
 const plan=(await query('/detail 2385 plan',verified)).out;
 assert.match(plan,/買進時機確認卡｜盤後參考/);
 assert.match(plan,/現在：先不要買/);
 assert.match(plan,/不追高：若開在 100\.00 元以上/);
 assert.match(plan,/ATR\(14\) 約 3\.01 元｜2×ATR 波段參考 90\.98 元｜3×ATR 寬鬆波動參考（非移動線） 87\.97 元.*不取代原結構防守/);
 assert.match(htmlChunks(plan)[0],/\/size 2385 97 &lt;停損價&gt; &lt;願賠金額&gt;/);
 receipt.entryGuard.atr14+=1;
 assert.equal((await query('2385',sealed())).out,legacy);
 receipt.entryGuard.atr14=Number(atr.atr14.toFixed(4));
 receipt.state='EX_RIGHTS';
 const adjusted=sealed();
 for(const action of ['2385','/detail 2385 tech','/detail 2385 plan']){
  const {out}=await query(action,adjusted);
  assert.match(out,/近 26 日有除權息/);
  assert.doesNotMatch(out,/ATR|日均波動|洗出/);
 }
});

test('unverified partial reports stop at a plain notice and simulations return to the stock',async()=>{
 const {partialNotice}=await import('./stock-brief.mjs');
 const text=partialNotice(parse('3158'),{code:'STOCK_PARTIAL_UNVERIFIED:3158'});
 assert.match(text,/3158.*⚪ 資料不足/);
 assert.doesNotMatch(text,/STOCK_|條件符合/);
 assert.equal(partialNotice(parse('/daily'),{code:'STOCK_PARTIAL_UNVERIFIED:3158'}),null);
 assert.ok(keyboardFor(parse('/entry 2385 100')).inline_keyboard.flat().some(b=>b.callback_data==='/stock 2385'));
});

// Kept independent of the rolling archive so the 2385 example still runs on later trading days.
test('A: a recovered defense never becomes a new success, and targets stay off the summary',()=>{
 const report=formatSummary({...bullish,code:'2385',name:'群光',score:50,grade:'D',rating:{risk:'high'},
  previous:{line:96.4,failed:'2026-12-23'},close:97,low:95.8,high:98.7,priorHigh:97.9,
  ma5:96.1,ma20:95.1,ma60:96.53,rsi5:71.5,hot:true,volume:2132805,ratio:1.0314,
  supports:[96.5,96.4,96.3],structure:'N 字延伸參考價 119.21',
  levels:[{id:'BREAKOUT',actionState:'NO_ENTRY',triggerPrice:101.5,stopPrice:90.3,statusText:'只是觀察價：從觸發價到停損參考價太遠，不宜當成買點。'}]});
 for(const text of ['🟠 暫不追價','50 分（D 級）','2,133 張','原突破仍失效','96.30～96.50','100.00 以上','月線 95.10（-2.0%）','-11% 太遠'])
  assert.equal(report.split(text).length,2,text);
 assert.doesNotMatch(report,/119\.21|延伸參考價|🟢 條件符合/);
});

test('separate wave confirmation from stop risk without changing the light or admitting blocked setups',()=>{
 const level={id:'BREAKOUT',actionState:'NO_ENTRY',triggerPrice:100,stopPrice:90,
  maxStopPct:8,stopTooFar:true,statusText:'僅供觀察'};
 for(const [signalStatus,reason,close] of [
  ['WAIT_TRIGGER','波段突破未觸發',99],
  ['PENDING_CONFIRMATION','波段突破待確認',101],
  ['CONFIRMED','波段突破已確認，停損過遠',101]
 ]){
  const m={...bullish,close,levels:[{...level,signalStatus}]};
  const text=formatSummary(m);
  assert.equal(text.split('\n')[2],'🟠 暫不追價｜85 分（A 級）｜'+reason);
  assert.match(text,/突破觀察價 100\.00 到停損 90\.00 約 -10% 太遠，超過 8% 上限/);
  assert.doesNotMatch(text,/🟢 條件符合|波段突破已達標/);
  assert.match(formatSummary({...m,lifeBroken:true}),/🔴 轉弱警戒.*跌破生命線/);
  assert.match(formatSummary({...m,previous:{failed:'2026-12-23',line:98}}),/🟠 暫不追價.*前次突破失守/);
 }
 const retest={...level,id:'RETEST',signalStatus:'PENDING_CONFIRMATION'};
 assert.match(formatSummary({...bullish,levels:[retest]}),/波段回測待確認/);
 assert.match(formatSummary({...bullish,levels:[retest,...bullish.levels]}),/🟢 條件符合/);
 const legacy={...level,stopTooFar:undefined,statusText:'停損太遠'};
 assert.match(formatSummary({...bullish,levels:[legacy]}),/🟠 暫不追價.*停損距離過遠/);
});

test('V9.63 direction agreement never changes an existing red or orange verdict',()=>{
 const direction={lines:['動能｜偏多','趨勢｜偏多','籌碼｜偏買','合併觀察｜三項方向一致偏多']};
 for(const patch of [{grade:'D',rating:{risk:'high'}},{lifeBroken:true},{rejected:true},{blocked:true}]){
  const before=formatSummary({...bullish,...patch}),after=formatSummary({...bullish,...patch,direction});
  assert.equal(after.split('\n')[2],before.split('\n')[2]);
  assert.match(after,/三項方向一致偏多/);
  assert.doesNotMatch(after,/🟢 條件符合/);
 }
});

test('V9.64 long context never admits candidates or invents an unavailable price direction',()=>{
 const level={id:'BREAKOUT',actionState:'NO_ENTRY',signalStatus:'CONFIRMED',triggerPrice:100,stopPrice:95,stopTooFar:false};
 const base={...bullish,levels:[level],rating:{risk:'medium'},hot:true};
 const legacy=formatSummary(base);
 const msg=formatSummary({...base,longContext:'距一年高點 4%；同市場相對強度前10%，不是買點。'});
 assert.equal(msg.split('\n')[2],legacy.split('\n')[2]);
 assert.match(msg,/長期觀察｜距一年高點 4%/);
 assert.doesNotMatch(msg,/🟢 條件符合|波段突破已達標/);
 assert.match(msg,/突破後能否站穩仍待確認/);
 assert.match(msg,/突破條件已達，不代表風險通過/);
 assert.doesNotMatch(formatSummary({...base,verified:false,longContext:'錯誤資料'}),/錯誤資料|長期觀察/);
 assert.doesNotMatch(formatSummary({...base,longContext:null}),/長期觀察/);
 assert.equal(htmlChunks(msg).length,1);
});

test('V9.64 condition diagnosis uses existing evidence and labels pending separately',()=>{
 assert.match(conditionDiagnostic(),/前高待核對；流動性待核對；官方限制名單待核對；防追高待核對/);
 const x=conditionDiagnostic({breakout:false,rejected:true,swing:{pass:false,status:'FAIL'},restrictions:true,restricted:true,guardOK:true,g:{watch:true}});
 assert.match(x,/盤中碰到前高、收盤未過；波段流動性未通過；列在官方限制名單；防追高仍待確認/);
 const ok=conditionDiagnostic({breakout:true,swing:{pass:true},restrictions:true,restricted:false,guardOK:true,g:{watch:false},review:{status:'CLEAR'}});
 assert.match(ok,/收盤已過前5日高點；波段流動性通過；未見官方限制名單；原防追高條件通過/);
 assert.match(ok,/並非新增買點/);
});

test('V9.64 verified long-history release changes only context in actual stock queries',async t=>{
 const read=path=>readFile('data/'+path);
 const history=await read('long-history/latest.json').catch(()=>null);
 if(!history)return t.skip('optional long-history release not present');
 const m=JSON.parse(await read('market/latest.json')),p=JSON.parse(history);
 if(m.tradeDateIso!=='2026-12-24'||p.date!==m.tradeDateIso||p.snapshotHash!==m.contentSha256)return t.skip('official fixture has rolled forward');
 const query=async(text,mode='ready',seen=[])=>{
  const cmd=parse(text),fetcher=async u=>{
   const key=new URL(u).pathname.split('/data/')[1];
   if(!key)return new Response(null,{status:404});
   seen.push(key);
   if(key.startsWith('long-history/')&&mode==='missing')return new Response(null,{status:404});
   try{
    const bytes=await read(key);
    if(key.startsWith('long-history/')&&mode==='tampered'){
     const altered=JSON.parse(bytes);altered.records[cmd.code].ma60+=1;
     return new Response(JSON.stringify(altered));
    }
    return new Response(bytes);
   }catch{return new Response(null,{status:404});}
  };
  return response(cmd,fetcher,new Date(m.tradeDateIso+'T12:00Z'));
 };
 for(const code of ['5388','3042']){
  const seen=[];const old=await query(code,'missing'),enhanced=await query(code,'ready',seen),record=p.records[code];
  assert.deepEqual(seen.filter(x=>x.startsWith('long-history/')),['long-history/shards/'+record.market+'-'+code[0]+'.json'],'only one market/prefix shard');
  assert.ok(!seen.includes('long-history/latest.json'),'never read full long-history file on Bot');
  assert.ok(record.verifiedSessions>=60,code+' has actual official comparable history');
  assert.equal(enhanced.split('\n')[2],old.split('\n')[2]);
  for(const prefix of ['• 風險：','• 策略：','• 還沒買｜','• 已持有｜'])
   assert.equal(enhanced.split('\n').find(x=>x.startsWith(prefix)),old.split('\n').find(x=>x.startsWith(prefix)));
  assert.match(enhanced,/MACD柱/);
  assert.match(enhanced,/長期觀察｜/);
  assert.match(enhanced,/相對強度百分位/);
  assert.ok(enhanced.length<1050&&htmlChunks(enhanced).length===1);
  const tech=await query('/detail '+code+' tech');
  assert.match(tech,/歷史核對｜目前連續可比較/);
  assert.match(tech,/原條件檢查｜/);
  if(record.high252===null)assert.match(tech,record.stopReason==='EX_RIGHTS'?/一年高點暫不判讀（期間曾除權息/:record.stopReason==='REFERENCE_RESET'?/一年高點暫不判讀（價格基準曾改變）/:/一年高點待核對/);
  else assert.match(tech,/近252個交易日/);
  // Changing a metric without resealing the shard must fail its content hash.
  assert.equal(await query(code,'tampered'),old);
 }
 const seen=[];const adjusted=await query('1437','ready',seen);
 assert.ok(!seen.some(x=>x.startsWith('long-history/')),'no long-history fetch on EX_RIGHTS');
 assert.match(adjusted,/近 26 日有除權息/);
 assert.doesNotMatch(adjusted,/MACD柱|60日均價|日均波動|長期觀察/);
});

test('V9.64 novice entry guidance preserves original verdict, exact prices and conditional language',()=>{
 const cases=[
  [{...bullish,hot:true},'🟡 等待確認','現在先不要買（短線漲太快）','等回測 100.00（-1.0%）、收盤守穩再觀察','收盤未守穩先不買'],
  [{...bullish,close:98,grade:'D'},'🟠 暫不追價','現在先不要買（原風險條件未過）','等帶量「收盤」過 100.00（+2.0%）再觀察','收盤未過前高先不買'],
  [{...bullish,lifeBroken:true},'🔴 轉弱警戒','現在先不要買（走勢已轉弱）','等回測 100.00（-1.0%）','收盤未守穩先不買'],
 ];
 for(const [m,verdict,current,price,invalid] of cases){
  const msg=formatSummary(m),line=msg.split('\n').find(x=>x.startsWith('• 還沒買｜'));
  assert.ok(msg.split('\n')[2].startsWith(verdict));
  assert.ok(line.includes(current),line);
  assert.ok(line.includes(price),line);
  assert.ok(line.includes(invalid),line);
  assert.match(line,/開高 [\d.]+ 以上（\+3% 警戒）先等拉回/);
  assert.match(line,/仍須原風險條件通過/);
 }
});

test('life-line statements are additive, date-bound, and agree with the website in actual stock queries',async t=>{
 const {checkedLifePriceView,lifeLineSignal,loadLifeLineSignal}=await import('../stock-lifeline-signal-v1.mjs');
 const {stockLifeModel}=await import('./stock-lifeline-v934.mjs');
 const {stockLifeProjection}=await import('./stock-brief.mjs');
 const {verifiedPriceRelease}=await import('../price-window.mjs');
 const market=JSON.parse(await readFile('data/market/latest.json'));
 const date=market.tradeDateIso;
 if(date!=='2026-12-24')return t.skip('historical snapshot has rolled forward');
 const text=async path=>(await readFile(path)).toString();
 const release=await verifiedPriceRelease(text,{date,snapshotHash:market.contentSha256});
 assert.ok(release);
 // The generated web receipt is absent from the checked-in data tree. Seal
 // a no-green fixture on the original verified release, never modify candidates.
 const base={schema:'TG_LIGHTS_V1',date,snapshotHash:market.contentSha256,
  historyManifestHash:release.historyManifestHash,
  priceHash:createHash('sha256').update(JSON.stringify(release)).digest('hex'),
  liquidityHash:'a'.repeat(64),restrictionHash:'b'.repeat(64),green:[],near:[]};
 const noGreen=JSON.stringify({...base,contentSha256:createHash('sha256').update(JSON.stringify(base)).digest('hex')});
 const run=async(code,receipt)=>{
  const reads=[];
  const fetcher=async u=>{
   const key=new URL(u).pathname.split('/data/')[1];
   if(key==='telegram-lights.json'){
    reads.push(key);return receipt==null?new Response(null,{status:404}):new Response(receipt);
   }
   if(!key||key.startsWith('long-history/'))return new Response(null,{status:404});
   try{return new Response(await readFile('data/'+key));}catch{return new Response(null,{status:404});}
  };
  const out=await response(parse(code),fetcher,new Date(date+'T12:00Z'));
  const raw=JSON.parse(await text('data/research/'+date+'/'+code+'.json'));
  const life=stockLifeModel(raw),projection=stockLifeProjection(life);
  const args={raw,proof:{code,date,market:raw.market,sha256:release.records[code].sha256,ready:true},
   release,life,snapshotHash:market.contentSha256};
  assert.deepEqual(lifeLineSignal({...args,life:projection}),lifeLineSignal(args));
  const view=checkedLifePriceView(raw,args.proof,release);
  assert.deepEqual(lifeLineSignal({...args,life:projection,view}),lifeLineSignal(args));
  assert.equal(lifeLineSignal({...args,view,proof:{...args.proof,date:'2026-12-23'}}).state,'PENDING');
  assert.equal(lifeLineSignal({...args,view,raw:{...raw,closeDate:'2026-12-23'}}).state,'PENDING');
  assert.equal(lifeLineSignal({...args,view:{...view},release:{...release,date:'2026-12-23'}}).state,'PENDING');
  if(projection){
   assert.equal(projection.bars?.length,26);
   assert.equal('originalStudy' in projection,false);
   assert.ok(JSON.stringify(projection).length<JSON.stringify(life).length);
  }
  if(release.records[code].state!=='ALIGNED')
   assert.equal(lifeLineSignal({raw:{stock:raw.stock,market:raw.market,closeDate:raw.closeDate,close:raw.close}}).reason,lifeLineSignal(args).reason);
  const signal=await loadLifeLineSignal(async path=>path==='data/telegram-lights.json'?receipt:text(path),args);
  // The only change in the report is a single compact explanatory line.
  assert.equal(out.split('\n').filter(x=>x.startsWith('• 生命線｜')).length,1);
  const line=out.split('\n').find(x=>x.startsWith('• 生命線｜'));
  assert.ok(line.endsWith(signal.label+'：'+signal.reason));
  assert.equal(htmlChunks(out).length,1);
  return {out,signal,reads,line};
 };
 const examples=[
  ['2385','WAIT','🟠 暫不追價｜50 分（D 級）｜前次突破失守',0],
  ['3042','WAIT','🟠 暫不追價｜40 分（D 級）｜波段突破未觸發',0],
  ['5388','PENDING','🟡 等待確認｜78 分（B 級）｜短線偏熱',0],
  ['2330','PENDING','⚪ 資料不足｜先觀察',0],
  ['6199','NONE','🟠 暫不追價｜74 分（B 級）｜波段突破待確認',0],
  ['1416','SHORT','🔴 轉弱警戒｜25 分（D 級）｜跌破生命線',0],
  ['1101','WAIT','🟠 暫不追價｜68 分（C 級）｜波段突破未觸發',0]
 ];
 for(const [code,state,verdict,reads] of examples){
  const r=await run(code,noGreen);
  assert.equal(r.signal.state,state,code);
  assert.equal(r.out.split('\n')[2],verdict,code);
  assert.equal(r.reads.length,reads,code);
  assert.doesNotMatch(r.line,/做多確認/);
  if(state==='SHORT')assert.match(r.line,/🟢 轉空警戒.*13\.55.*不是放空指令/);
 }
 const missing=await run('1101',null);
 const present=await run('1101',noGreen);
 assert.equal(missing.signal.requiresLight,true);
 assert.equal(present.signal.requiresLight,false);
 assert.equal(missing.line,present.line);
 assert.match(missing.line,/原策略進場條件尚未確認，先不買/);
 assert.equal(missing.reads.length,0);
 const {stockLifeSummarySignal}=await import('./stock-brief.mjs');
 const raw=JSON.parse(await text('data/research/'+date+'/1101.json'));

 const args={raw,proof:{code:'1101',date,market:raw.market,sha256:release.records['1101'].sha256,ready:true},
  release,life:stockLifeModel(raw),snapshotHash:market.contentSha256};
 // The genuine raw/guard evidence could warrant an extra check, but a
 // synthetic local-green model is insufficient without the sealed receipt.
 // A genuine cached view is not a license to reuse changed evidence.
 const altered=structuredClone(raw),proofCopy={...args.proof},itemCopy={...release.records['1101']};
 const releaseCopy={...release,records:{...release.records,'1101':itemCopy}};
 const cached=checkedLifePriceView(altered,proofCopy,releaseCopy);
 const cachedArgs={...args,raw:altered,proof:proofCopy,release:releaseCopy,view:cached};
 assert.equal(lifeLineSignal(cachedArgs).state,'WAIT');
 proofCopy.date='2026-12-23';
 assert.equal(lifeLineSignal(cachedArgs).state,'PENDING');
 proofCopy.date=date;
 itemCopy.state='EX_RIGHTS';
 assert.equal(lifeLineSignal(cachedArgs).state,'PENDING');
 itemCopy.state='ALIGNED';
 const oldActions=altered.corporateActions;
 altered.corporateActions=[...(oldActions||[]),{date}];
 assert.equal(lifeLineSignal(cachedArgs).state,'PENDING');
 altered.corporateActions=oldActions;
 altered.canonicalBars.at(-2).high+=1;
 assert.equal(lifeLineSignal(cachedArgs).state,'PENDING');
 let reads=0;
 const localGreen=await stockLifeSummarySignal(async()=>{reads++;return noGreen;},args,bullish);
 assert.equal(reads,1); assert.equal(localGreen.state,'WAIT');
 const localBlocked=await stockLifeSummarySignal(async()=>{reads++;return noGreen;},args,{...bullish,blocked:true});
 assert.equal(reads,1); assert.equal(localBlocked.state,'WAIT');
 const fakeGreen={...base,green:[{code:'1101',plans:[{id:'BREAKOUT',triggerPrice:23.8,stopPrice:23}]}]};
 const greenText=JSON.stringify({...fakeGreen,contentSha256:createHash('sha256').update(JSON.stringify(fakeGreen)).digest('hex')});
 const bothGreen=await stockLifeSummarySignal(async()=>{reads++;return greenText;},args,bullish);
 assert.equal(reads,2);assert.equal(bothGreen.state,'LONG');
 const stillBlocked=await stockLifeSummarySignal(async()=>{reads++;return greenText;},args,{...bullish,blocked:true});
 assert.equal(reads,2);assert.equal(stillBlocked.state,'WAIT');
});

test('renderer displays only matching life-line explanation without altering the original verdict or entry plan',()=>{
 const cases=[
  ['LONG','做多確認','收盤確認，隔日仍須核對。','🔴'],
  ['WAIT','等待確認','收盤未守穩，先不買。','🟡'],
  ['SHORT','轉空警戒','支撐失守；不是放空指令。','🟢'],
  ['NONE','尚無新的收盤轉折','沒有新事件。','⚪'],
  ['PENDING','資料待核對','未核對，暫不判定。','⚪']
 ];
 const original=formatSummary(bullish);
 for(const [state,label,reason,color] of cases){
  const lifeSignal={state,label,reason,code:bullish.code,date:bullish.date,close:bullish.close};
  const line='• 生命線｜'+color+' '+label+'：'+reason;
  const text=formatSummary({...bullish,lifeSignal});
  assert.ok(text.includes(line));
  assert.equal(text.replace(line+'\n',''),original);
  for(const bad of [{code:'9999'},{date:'2026-12-23'},{close:100}]){
   assert.equal(formatSummary({...bullish,lifeSignal:{...lifeSignal,...bad}}),original);
  }
 }
});
