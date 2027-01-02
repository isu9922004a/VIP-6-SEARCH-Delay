import {calendarCovers} from '../calendar-coverage.mjs';
import {indexRebound,reboundLine} from '../rebound-v966.mjs';
import {loadDataStatus,statusLines} from '../postclose-status-v965.mjs';
import {parseObserve,observeButton,observeCommand,observeHelp,observeCallback,observeKeyboard,observeReply} from './market-context-menu.mjs';
import {parseBacktest,backtestButton,backtestCommand,backtestHelp,backtestCallback,backtestKeyboard,backtestReply} from './backtest-menu.mjs';
import {parseChanges,changesButton,changesHelp,changesCommand,changesReply,changesCallback,changesKeyboard} from './changes-menu.mjs';
import {parseForecast,forecastButton,forecastHelp,forecastReply} from './timesfm-menu.mjs';
import {parseDetail,stockKeyboard,stockBrief,partialNotice} from './stock-brief.mjs';
import {entryButtonRows,entryHelp,parseEntry,entryReply,entryCallback,entryKeyboard,stockRiskReply} from './entry-menu.mjs';
import {reviewEntry} from '../strategy-breakout-review-v958.mjs';
import {menuCommand,menuReply,navButtons,quantButtons,withNavigation} from './quant-menu.mjs';
import {loadVerifiedLiquidity,liquidityEntry,verifyQuantBoard,partitionQuantWatchlist,verifyShortPerformance} from '../strategy-liquidity-v957.mjs';
import {currentCompletedDate,longDailyContext,longPlanDetails} from '../stock-long-context-v956.mjs';
import {readNextDayResult} from '../nextday-daytrade-result-v1.mjs';
import {verifyCurrentArchive} from '../verified-current-daytrade-market.mjs';
import {describePostCloseDaytrade} from '../postclose-pricecard-v1.mjs';
import {snrHelp} from './snr-guide-v955.mjs';
import {loadFundamentalCheck,fundamentalCheckLines} from './fundamental-check.mjs';
import {officialQuote,institutionalLines,stockPostclose} from './stock-postclose.mjs';
import {stockLesson,partialStockReply,guideReport,isSaraCommand,saraQuery} from './pattern-guide-v948.mjs';
import {parseArchivedTwseMarketFacts} from './archived-market-facts.mjs';
import {pickChineseCompanyName} from './transport-v930.mjs';
import {validateWebStrategyRank,webStrategyArchiveDigest,independentWebRankDigest,webStrategyNames,webStrategyRowText} from '../web-strategy-rank-archive-v932.mjs';
import {loadNextDayRank} from '../nextday-daytrade-rank-v932.mjs';
import release from '../version-v50.js';
import lowBaseArchive from '../strategy-low-base-archive-v929.js';
import forecastEngine from '../research-v83/forecast-engine.js';
import futureForecast from '../kronos-future-core-v1.js';
import postmarketTrend from '../postmarket-trend-v926.js';
const SITE='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const fmt=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2});
const dateRx=/^\d{4}-\d{2}-\d{2}$/;
const codeRx=/^\d{4,6}$/;
const positive=n=>Number.isFinite(n)&&n>0;
export const taipei=now=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);const o=Object.fromEntries(p.map(x=>[x.type,x.value]));return {date:o.year+'-'+o.month+'-'+o.day,minute:Number(o.hour)*60+Number(o.minute)};};
export function allowed(raw,id){return /^\d+$/.test(String(id))&&String(raw||'').split(',').map(x=>x.trim()).includes(String(id));}
const aliases={momentum:1,daytrade:2,strong:3,mainforce:4,macd:6,lowbase:5};
export function parse(text){const extra=parseObserve(text)??parseChanges(text)??parseBacktest(text)??parseForecast(text)??parseDetail(text)??parseEntry(text)??menuCommand(text);if(extra)return extra;if(isSaraCommand(text))return {type:'strategy',number:9};const s=String(text||'').trim().normalize('NFKC');const refresh=s.match(/^\/refresh (\d{4,6})$/);if(refresh)return {type:'stock',code:refresh[1],bypassCache:true};const code=s.match(/^\/?(\d{4,6})(?:@[a-zA-Z0-9_]+)?$/);if(code)return {type:'stock',code:code[1]};const chinese={'大盤':'/market','盤後日報':'/daily','主升':'/momentum','當沖':'/daytrade','飆股':'/strong','主力生命線':'/mainforce','強化MACD+':'/macd','帶量突破20日均線':'/lowbase','訂閱':'/subscribe','退訂':'/unsubscribe'};if(chinese[s])return parse(chinese[s]);if(/^(?=.{2,24}$)[\p{Script=Han}A-Za-z0-9-]+$/u.test(s)&&/\p{Script=Han}/u.test(s))return {type:'stock_name',name:s};const m=s.match(/^\/(start|help|market|stock|strategy|status|daily|subscribe|unsubscribe|myid|s[1-6]|momentum|daytrade|strong|mainforce|macd|lowbase)(?:@[a-zA-Z0-9_]+)?(?:\s+(\S+))?$/i);if(!m)return {type:'help'};const type=m[1].toLowerCase();if(Object.hasOwn(aliases,type))return m[2]?{type:'help'}:{type:'strategy',number:aliases[type]};if(/^s[1-6]$/.test(type))return m[2]?{type:'help'}:{type:'strategy',number:Number(type.slice(1))};if(type==='stock')return codeRx.test(m[2]||'')?{type,code:m[2]}:{type:'help'};if(type==='strategy'&&!m[2])return {type:'strategy_menu'};if(type==='strategy')return /^[1-6]$/.test(m[2]||'')?{type,number:Number(m[2])}:{type:'help'};return m[2]?{type:'help'}:{type};}
export const help='石頭少爺選股神器｜'+release.displayCode+'\n'+entryHelp+'\n'+forecastHelp+'\n'+changesHelp+'\n'+backtestHelp+'\n'+observeHelp+'\n請點選下方按鈕，或輸入股票代號／完整名稱。\n/market 大盤盤後與模型\n/daily 盤後日報（大盤＋六套同日榜單）\n/consensus 🤝 多套同時看中（含官方紅燈檢查）\n/bb 11｜橫盤蓄勢（多-起漲）（起漲前安靜暖身股）\n/flag 12｜強勢休息（多）（漲多量縮沒破 5 日線）\n/perf 🏆 歷史成績單（1週／2週／1個月）\n/filters 回檔再轉強（多）／爆量三日未創高（空）\n/strategy 選股策略｜/s9 沙拉型態\n/subscribe 訂閱／/unsubscribe 取消\n/status 資料日期｜/myid 我的 ID\n僅使用完成交易日，不下單；新手學習與研究參考，非買賣建議。\n流動性防線：正式候選當日及前五日均量皆須達1,000張；當沖另須當日官方成交金額5,000萬元，原較嚴門檻保留。資料不足不列入正式候選。'+snrHelp;
export const commands=[['start','主選單'],['market','大盤判讀'],['forecast','三 AI 走勢預測'],['opening','明日開盤作戰卡'],['daily','盤後日報'],[changesCommand.command,changesCommand.description],[backtestCommand.command,backtestCommand.description],[observeCommand.command,observeCommand.description],['green','🟢 今日符合進場條件'],['near','🟡 接近綠燈與未過條件'],['entry','隔日防追高'],['breadth','產業突破分布'],['size','部位試算'],['consensus','多套同時看中'],['momentum','主升段（多）'],['daytrade','隔日做多現股當沖（多）'],['strong','強勢飆股（多）'],['mainforce','主力生命線成本（多）'],['lowbase','帶量突破20日均線（多-起漲）'],['macd','強化 MACD+（多）'],['s9','沙拉型態（多）'],['bb','11｜橫盤蓄勢（多-起漲）'],['flag','12｜強勢休息（多）'],['perf','歷史成績單'],['filters','教材多空研究濾網'],['strategy','選股策略'],['stock','個股查詢：輸入代號'],['status','資料狀態'],['subscribe','登記每日推播'],['unsubscribe','取消訂閱'],['myid','我的 Chat ID'],['help','使用說明']].map(([command,description])=>({command,description}));
const btn=(text,callback_data)=>({text,callback_data});
const rows=[
 [btn('📈 大盤判讀','/market'),btn('📰 盤後日報','/daily')],
 ...entryButtonRows,
 quantButtons[0],
 [forecastButton],
 [changesButton],
 [backtestButton],
 [observeButton],
 [btn('🚀 主升段（多）','/s1'),btn('⚡ 隔日做多現股當沖（多）','/s2')],
 [btn('🔥 強勢飆股（多）','/s3'),btn('💎 主力生命線成本（多）','/s4')],
 [btn('🎯 帶量突破20日均線（多-起漲）','/s5'),btn('📊 強化 MACD+（多）','/s6')],
 quantButtons[1],
 [btn('🔎 教材多空濾網','/filters')],
 [btn('沙拉型態（多）','/s9')],
 [btn('🔔 登記推播','/subscribe'),btn('🔕 取消訂閱','/unsubscribe')],
 [navButtons[1],btn('📅 資料狀態','/status')],
 [{text:'🌐 開啟完整網頁版',url:SITE}]
];
export const mainKeyboard={inline_keyboard:rows};
export function callbackCommand(value){if(observeCallback(value)||changesCallback(value)||backtestCallback(value)||parseDetail(value)||entryCallback(value)||typeof value==='string'&&/^\/forecast \d{4}$/.test(value))return value;return typeof value==='string'&&(navButtons.some(b=>b.callback_data===value)||rows.some(row=>row.some(b=>b.callback_data===value))||/^\/stock \d{4,6}$/.test(value)||/^\/refresh \d{4,6}$/.test(value))?value:null;}
export function keyboardFor(cmd){return backtestKeyboard(cmd,observeKeyboard(cmd,changesKeyboard(cmd,stockKeyboard(cmd,entryKeyboard(cmd,baseKeyboard(cmd))))));}
function baseKeyboard(cmd){
 if (['start','help','strategy_menu'].includes(cmd.type)) return mainKeyboard;
 if (cmd.type==='stock' && codeRx.test(cmd.code)) return withNavigation({inline_keyboard:[
  [btn('🔄 重查該股','/refresh '+cmd.code),btn('📈 看大盤','/market')],
  [{text:'🌐 開啟網頁版完整圖表',url:SITE+'?stock='+cmd.code}]
 ]});
 return withNavigation();
}
// Explicit runtime invocation; do not pass unbound native fetch or URL objects to workerd.
const runtimeFetch=(url,opts)=>globalThis.fetch(String(url),opts);
class DataError extends Error{constructor(code){super(code);this.code=code;}}
const fail=code=>{throw new DataError(code);};
export async function read(path,fetcher=runtimeFetch){let res;try{res=await fetcher(new URL(path,SITE).href,{redirect:'manual',headers:{'Accept':'application/json','Cache-Control':'no-cache'},signal:AbortSignal.timeout(12000)});}catch(e){fail('FETCH_'+(e?.name==='TimeoutError'||e?.name==='AbortError'?'TIMEOUT':e?.name==='TypeError'?'TYPE_ERROR':'FAILED')+':'+path);}if(res.status>=300&&res.status<400)fail('REDIRECT_REJECTED_'+res.status+':'+path);if(!res.ok)fail('HTTP_'+res.status+':'+path);try{const bytes=await res.arrayBuffer();return {data:JSON.parse(new TextDecoder().decode(bytes)),bytes};}catch{fail('JSON_INVALID:'+path);}}

export async function sha256(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
export function expectedSession(index,now){const t=taipei(now),c=index?.tradingCalendar;if(!calendarCovers(c,t.date)||!Array.isArray(c.dates)||!c.dates.every(d=>dateRx.test(d)))fail('CALENDAR_INVALID');const date=c.dates.filter(d=>d<t.date||(d===t.date&&t.minute>=15*60)).sort().at(-1);if(!date)fail('CALENDAR_NO_SESSION');return date;}
export function summarize(obj,date,identity){const rows=obj?.dailySeries;if(obj?.completed!==true||obj.closeDate!==date||obj.dailySeriesMeta?.onlyCompletedBars!==true||!Array.isArray(rows)||rows.length<20||!rows.every((r,i)=>dateRx.test(r.date)&&(!i||r.date>rows[i-1].date)&&r.date<=date&&['open','high','low','close'].every(k=>positive(r[k]))&&r.high>=Math.max(r.open,r.close)&&r.low<=Math.min(r.open,r.close)&&r.low<=r.high)||rows.at(-1).date!==date||rows.at(-1).close!==obj.close||(identity!=='TAIEX'&&obj.stock!==identity))fail('OHLC_OR_DATE_MISMATCH');const last=rows.at(-1),prev=rows.at(-2),ma=n=>rows.slice(-n).reduce((a,b)=>a+b.close,0)/n;return {date,close:last.close,change:last.close-prev.close,pct:(last.close/prev.close-1)*100,ma5:ma(5),ma20:ma(20),rows};}
export function forecastText(index,f,date){try{const F=forecastEngine;const r=F.evaluate({symbol:'TAIEX',market:'TWSE_INDEX',asOf:date,bars:F.inputWindow(index.dailySeries).bars},f);if(r.state!=='MODEL_SAMPLE'||!r.executionVerified)return 'Kronos：模型日期、輸入或執行收據未核驗，暫不提供推演。';return 'Kronos '+r.dates[0]+'：'+r.label+'\n模擬收盤中位 '+fmt(r.closing.median)+'；取樣 '+r.sampleCount+' 條\n上漲／下跌／持平 '+[r.bullish,r.bearish,r.flat].map(x=>(x*100).toFixed(1)+'%').join(' / ')+'（非實際勝率）';}catch{return 'Kronos：暫無已核驗推演。';}}
export const facts=(name,r)=>name+'｜'+r.date+' 盤後\n收盤 '+fmt(r.close)+'；漲跌 '+(r.change>=0?'+':'')+fmt(r.change)+'（'+r.pct.toFixed(2)+'%）\nMA5 '+fmt(r.ma5)+'｜MA20 '+fmt(r.ma20);
async function marketBreadthText(index,date,now,snapshotHash,fetcher){
 const archive=await read('data/postmarket-breadth/latest.json',fetcher).then(r=>r.data).catch(()=>null);
 const breadth=snapshotHash&&archive?.snapshotHash===snapshotHash
  ? postmarketTrend.marketBreadth({analysisDate:date,bars:index.dailySeries,instrument:{market:'TAIEX'},dataAsOf:now.toISOString()},archive)
  : null;
 const lines=[];
 const listed=breadth?.markets?.TWSE;
 if(listed?.proportions){
  const {up,down,flat}=listed.counts;
  lines.push(`上市 上漲 ${up}／下跌 ${down}／持平 ${flat}`);
 }else{
  const receipt=await read('data/postmarket-brief/'+date+'.json',fetcher).then(r=>parseArchivedTwseMarketFacts(r.data,index,date,now)).catch(()=>null);
  if(receipt){
   const {up,down,flat}=receipt.breadth;
   lines.push(`上市股票（證交所）上漲 ${up}／下跌 ${down}／持平 ${flat}`);
  }
 }
 const otc=breadth?.markets?.TPEX;
 if(otc?.proportions){
  const {up,down,flat}=otc.counts;
  lines.push(`上櫃 上漲 ${up}／下跌 ${down}／持平 ${flat}`);
 }else if(lines.length)lines.push('上櫃待核驗');
 return '市場廣度：'+(lines.length?lines.join('｜'):'當日完整資料尚未核驗。');
}
async function marketChipsText(date,snapshotHash,fetcher){
 const {data:m}=await read('data/chips/manifest.json',fetcher);
 const entry=m.files?.sector;
 if(!snapshotHash||m.schema!=='V930_CHIPS_MANIFEST_V1'||m.verified!==true||m.productionReady!==true||m.releaseApproved!==true||m.tradeDate!==date||m.sourceSnapshotHash!==snapshotHash||
  !/^releases\/[a-f0-9]{20}\/sector-flow\.json$/.test(entry?.path||''))return '三大法人與板塊：當日資料尚未核驗。';
 const {data:d,bytes}=await read('data/chips/'+entry.path,fetcher);
 if(bytes.byteLength!==entry.bytes||await sha256(bytes)!==entry.sha256||d.schema!=='V930_CHIPS_SECTOR_V1'||d.productionReady!==true||d.tradeDate!==date||d.releaseId!==m.releaseId||d.sourceSnapshotHash!==snapshotHash)return '三大法人與板塊：當日資料尚未核驗。';
 const latest=d.marketSummary?.latest;
 if(latest?.date!==date||!['foreignYi','trustYi','dealerYi','totalYi'].every(k=>Number.isFinite(latest[k])))return '三大法人與板塊：當日資料尚未核驗。';
 const sectors=(d.sectors||[]).filter(x=>typeof x.name==='string'&&x.name.trim()&&Number.isFinite(x.net1dYi)).sort((a,b)=>b.net1dYi-a.net1dYi);
 const cash=v=>(v>0?'+':'')+fmt(v)+' 億';
 const lines=[`三大法人（板塊觀察母體估算）：外資 ${cash(latest.foreignYi)}｜投信 ${cash(latest.trustYi)}｜自營商 ${cash(latest.dealerYi)}｜合計 ${cash(latest.totalYi)}`];
 if(sectors[0]?.net1dYi>0)lines.push('板塊淨流入領先：'+sectors.slice(0,3).filter(x=>x.net1dYi>0).map(x=>x.name+' '+cash(x.net1dYi)).join('｜'));
 return lines.join('\n');
}
async function marketFutureText(index,date,now,fetcher){
 const {data:catalog}=await read('data/kronos-future/manifest.json',fetcher);
 const entry=catalog.instruments?.TAIEX;
 if(catalog.schema!=='shitou-kronos-future-catalog-v1'||catalog.asOf!==date||entry?.asOf!==date||entry.path!=='TAIEX.json')return 'Kronos 20交易日：當日模型尚未核驗。';
 const {data:model,bytes}=await read('data/kronos-future/TAIEX.json',fetcher);
 if(await sha256(bytes)!==entry.sha256||!futureForecast.isFresh(model,now))return 'Kronos 20交易日：當日模型尚未核驗。';
 const result=futureForecast.evaluate(index,model);
 if(result.state!=='READY'||result.executionVerified!==true)return 'Kronos 20交易日：當日模型尚未核驗。';
 const last=result.bands.at(-1);
 return `Kronos 20交易日（${last.date}）：模擬收盤中位 ${fmt(last.median)}｜中間八成 ${fmt(last.p10)}～${fmt(last.p90)}｜${result.sampleCount} 條路徑`;
}
export async function getMarket(fetcher=runtimeFetch,now=new Date(),{includeDailyContext=false,includeRebound=includeDailyContext}={}){
 const {data:index}=await read('data/index/TAIEX.json',fetcher);
 const date=expectedSession(index,now);
 if(index.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.priceAdjustment?.basis!=='OFFICIAL_INDEX_LEVEL'||index.priceAdjustment?.verified!==true)fail('INDEX_IDENTITY_INVALID');
 if(index.closeDate!==date)fail('INDEX_DATE_MISMATCH:expected='+date+';actual='+(dateRx.test(index.closeDate)?index.closeDate:'INVALID'));
 const r=summarize(index,date,'TAIEX');
 const forecast=await read('data/kronos/TAIEX.json',fetcher).then(({data})=>data).catch(()=>null);
 const lines=[facts('臺灣加權指數',r),forecastText(index,forecast,date)];
 if(includeRebound){
  const rebound=indexRebound(index,date);
  lines.push('真假反彈｜'+reboundLine(rebound),...(rebound.details.length?[rebound.details[0]]:[]));
 }
 if(includeDailyContext){
  const calendar=await read('data/market/research-calendar.json',fetcher).then(({data})=>data).catch(()=>null);
  const hash=calendar?.verified===true&&calendar.sourceSnapshotDate===date&&calendar.dates?.at(-1)===date&&/^[a-f0-9]{64}$/.test(calendar.sourceSnapshotHash)?calendar.sourceSnapshotHash:null;
  const position=r.ma20>0?(r.close/r.ma20-1)*100:0;
  lines.push(`20日均線位階：${position===0?'貼近':position>0?'高於':'低於'} ${fmt(Math.abs(position))}%`);
  const context=await Promise.all([
   marketBreadthText(index,date,now,hash,fetcher).catch(()=> '市場廣度：當日完整資料尚未核驗。'),
   marketChipsText(date,hash,fetcher).catch(()=> '三大法人與板塊：當日資料尚未核驗。'),
   marketFutureText(index,date,now,fetcher).catch(()=> 'Kronos 20交易日：當日模型尚未核驗。')
  ]);
  lines.push(...context);
 }
 return {date,text:[...lines,SITE+'market-outlook.html'].join('\n')};
}
// Match the website chart's tridentEngineV361 on the same verified OHLCV.
// This affects manual stock replies only; it does not change signals or ranking.
export function stockTrident(rows,close){
 const empty={pressure:null,support:null,preparatory:null};
 if(!Array.isArray(rows)||!positive(close))return empty;
 const bars=rows.slice(-120);
 if(bars.length<2||bars.some(r=>!['open','high','low','close'].every(k=>positive(r?.[k]))||!Number.isFinite(r?.volume)||r.volume<0))return empty;
 const levels=[];
 for(let i=1;i<bars.length;i++){
  const b=bars[i];
  if(b.volume>bars[i-1].volume && b.close!==b.open)levels.push({value:b.close>b.open?b.low:b.high,index:i});
 }
 const above=levels.filter(x=>x.value>close).sort((a,b)=>a.value-b.value||b.index-a.index);
 const below=levels.filter(x=>x.value<close).sort((a,b)=>b.value-a.value||b.index-a.index);
 const support=below[0]?.value??null;
 return {pressure:above[0]?.value??null,support,preparatory:support===null?null:below.find(x=>x.value<support-Math.max(Math.abs(support),1)*0.001)?.value??null};
}
export function stockTridentText(report){
 const levels=stockTrident(report.rows,report.close),line=value=>value===null?'尚未建立':value.toFixed(2)+' 元';
 if(Object.values(levels).every(x=>x===null))return '🔱 三叉戟：同日量價不足或無有效價位，暫不列價。';
 return ['🔱 三叉戟防線','壓力線：'+line(levels.pressure),'支撐線：'+line(levels.support),'預備防線：'+line(levels.preparatory)].join('\n');
}

export async function getStock(code,date,fetcher=runtimeFetch,cmd){
 if(!codeRx.test(code))throw Error('股票代號錯誤');
 const {data:m}=await read('data/research/manifest.json',fetcher);
 const e=m.stocks?.[code];
 if(m.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||m.verified!==true||m.date!==date||
    typeof e?.ready!=='boolean'||e.code!==code||e.path!==date+'/'+code+'.json'||!/^[a-f0-9]{64}$/.test(e.sha256))
  fail('STOCK_MANIFEST_OR_DATE_INVALID:'+code);
 const {data,bytes}=await read('data/research/'+e.path,fetcher);
 if(await sha256(bytes)!==e.sha256||data.market!==e.market||data.name!==e.name||
    data.officialArchiveEvidence?.date!==date||data.officialArchiveEvidence?.stock!==code||data.isComplete!==true)
  fail('STOCK_ARCHIVE_MISMATCH:'+code);
 const name=pickChineseCompanyName(e.name,data.name,data.companyName);
 // Optional data may arrive independently. Never block the base quote on a chips outage.
 const supplement=async task=>{
  let timer;
  try{return await Promise.race([task,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),6000);})]);}
  finally{clearTimeout(timer);}
 };
 const fundamental=loadFundamentalCheck(date,fetcher).then(s=>fundamentalCheckLines(s,code,data.market));
 const chips=async()=>await supplement(institutionalLines(data,date,Array.isArray(m.researchSessions)?m.researchSessions:[],
  path=>read(path,fetcher),sha256,m.snapshotContentSha256,cmd?.tab==='chips'))||'🏦 三大法人：同日資料尚未核驗。';
 if(!e.ready){
  const {data:market}=await read('data/market/latest.json',fetcher);
  const reply=await partialStockReply({raw:data,entry:e,manifest:m,market,date,sha256,name,site:SITE,loadChips:chips,loadFundamental:()=>fundamental});
  if(!reply)fail('STOCK_PARTIAL_UNVERIFIED:'+code);
  if(cmd)return stockBrief({cmd,raw:data,proof:{...e,date},body:reply,fundamental:await fundamental});
  return reply;
 }
 if(!Array.isArray(data.dailySeries)||data.dailySeries.length<63)fail('STOCK_ARCHIVE_MISMATCH:'+code);
 const report=summarize(data,date,code);
 const trident=stockTrident(report.rows,report.close);
 let extra={},snapshot;
 if(/^[a-f0-9]{64}$/.test(m.snapshotContentSha256)){
  const [market,institution]=await Promise.all([
   supplement(read('data/market/latest.json',fetcher).then(x=>x.data).catch(()=>null)),chips()
  ]);
  snapshot=market;
  const quote=await officialQuote(data,date,market,m.snapshotContentSha256,sha256).catch(()=>null);
  try{extra=stockPostclose(data,date,quote,institution,trident);}
  catch{extra={institution,industry:quote?.industryName??quote?.industryCode};} // Optional technical context cannot suppress a verified quote.
  if(quote){
   const fresh=await supplement(read('data/index/TAIEX.json',fetcher).then(x=>currentCompletedDate(x.data)===date).catch(()=>false));
   if(fresh){
    extra.longContext=longDailyContext(data,{date,quote});
    extra.longPlan=await supplement((async()=>{
     const readText=async path=>new TextDecoder().decode((await read(path,fetcher)).bytes);
     const release=JSON.parse(await readText('data/nextday-daytrade/latest.json'));
     const scan=await readNextDayResult({market,release,verifyMarket:(s,d)=>verifyCurrentArchive(s,d,{readText}),readText});
     const row=scan.candidates.find(x=>x.code===code&&x.name===data.name&&x.date===date);
     if(!row){
      const audited=scan.auditRows.find(x=>x.code===code&&x.name===data.name&&x.date===date);
      if(!audited||!['FAIL','EXCLUDED'].includes(audited.status))return null;
      const view=describePostCloseDaytrade({side:'long',state:'not-listed'});
      view.detail='不列進場與止損價。尚未符合本策略，先不買。';
      return view;
     }
     const view=describePostCloseDaytrade({side:'long',state:'candidate',candidate:row});
     const plan=longPlanDetails(row);
     return view.entry!==null&&plan?{...view,plan}:null;
    })().catch(()=>null));
   }
  }
 }
 let rating;
 const reply=stockLesson(data,date,{report,name,site:SITE,trident,extra:{...extra,fundamental:await fundamental,onRating:r=>{rating=r;}}});
 if(cmd){
  const readText=async path=>new TextDecoder().decode((await read(path,fetcher)).bytes);
  const gate=await loadVerifiedLiquidity({market:snapshot,date,readText});
  return stockBrief({cmd,raw:data,proof:{...e,date},body:reply,report,trident,extra,rating,dayCards:[extra.longPlan],readText,gate,
   limits:snapshot?.exclusionStatus,fundamental:await fundamental,snapshotHash:m.snapshotContentSha256});
 }
 return stockRiskReply(reply,data,{...e,date},async path=>new TextDecoder().decode((await read(path,fetcher)).bytes),m.snapshotContentSha256);
}
export async function getStockByName(name,date,fetcher=runtimeFetch,cmd){const {data:m}=await read('data/research/manifest.json',fetcher);if(m.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||m.verified!==true||m.date!==date)fail('STOCK_NAME_MANIFEST_INVALID');const matches=Object.entries(m.stocks||{}).filter(([code,e])=>codeRx.test(code)&&e?.code===code&&e.name===name);if(matches.length!==1)return '無法唯一確認此股票名稱，請輸入股票代號。';return getStock(matches[0][0],date,fetcher,cmd);}

async function sameSessionRankSources(date,fetcher){
 const {data:cal}=await read('data/market/research-calendar.json',fetcher);
 if(cal?.verified!==true||cal.sourceSnapshotDate!==date||cal.dates?.at(-1)!==date||!/^[a-f0-9]{64}$/.test(cal.sourceSnapshotHash||''))fail('RANK_CALENDAR_INVALID');
 const {data:manifest,bytes}=await read('data/research/manifest.json',fetcher);
 if(manifest.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||manifest.verified!==true||manifest.date!==date||manifest.snapshotContentSha256!==cal.sourceSnapshotHash)fail('RANK_MANIFEST_INVALID');
 return {universe:manifest.universe,snapshotHash:cal.sourceSnapshotHash,historyManifestHash:await sha256(bytes)};
}

export async function getLowBase(date,fetcher=runtimeFetch){
 try{
  const {universe,snapshotHash,historyManifestHash}=await sameSessionRankSources(date,fetcher);
  const {data:archive}=await read('data/low-base-breakout/latest.json',fetcher);
  const context={date,snapshotHash,historyManifestHash};
  if(archive.fundamentalsConnected===true){
   const {data:fundamental,bytes:fundBytes}=await read('data/low-base-breakout/fundamentals/'+date+'.json',fetcher);
   if(fundamental.schema!=='V929_FUNDAMENTAL_EVIDENCE_V1'||fundamental.date!==date||fundamental.snapshotHash!==snapshotHash)fail('LOW_BASE_FUNDAMENTAL_MISMATCH');
   context.fundamentalEvidenceHash=await sha256(fundBytes);
  }
  const result=lowBaseArchive.text(archive,context);
  if(result.ready&&archive.total!==universe)fail('LOW_BASE_UNIVERSE_MISMATCH');
  const dailyRank=result.ready?{strategy:5,date,verified:true,name:'帶量突破20日均線',complete:archive.complete,formal:archive.counts.PASS,unavailable:archive.unavailable,rows:archive.candidates.map(x=>x.code+' '+x.name+' '+fmt(x.close)+'元｜'+fmt(x.volumeRatioPrev)+'倍｜成交金額 '+fmt(x.amount/1e8)+'億｜今日／昨日20MA '+fmt(x.ma20)+'／'+fmt(x.ma20Prev)),observations:[]}:null;
  return {...result,dailyRank,liquiditySnapshotHash:snapshotHash,text:result.text+'\n'+SITE};
 }catch(e){return {ready:false,complete:false,text:'⑤ 帶量突破20日均線：'+date+' 盤後榜單尚未核驗；不使用舊資料，也不宣稱全市場零入選。\n'+SITE};}
}

export async function getMainForce(date,fetcher=runtimeFetch){
 try{
  const {universe,snapshotHash,historyManifestHash}=await sameSessionRankSources(date,fetcher);
  const {data:rank}=await read('data/main-force-lifeline/latest.json',fetcher);
  const counter=n=>Number.isSafeInteger(n)&&n>=0&&n<=universe;
  if(rank.schema!=='MAIN_FORCE_LIFELINE_RANK_ARCHIVE_V1'||rank.strategy!=='MAIN_FORCE_LIFELINE_COST_V1'||rank.date!==date||
     rank.snapshotHash!==snapshotHash||rank.historyManifestHash!==historyManifestHash||rank.total!==universe||
     !Number.isSafeInteger(universe)||universe<=0||!counter(rank.unavailable)||!counter(rank.formal)||
     rank.formal+rank.unavailable>universe||rank.complete!==(rank.unavailable===0)||
     !Array.isArray(rank.top8)||rank.top8.length!==Math.min(rank.formal,8))fail('MAIN_FORCE_RANK_INVALID');
  const order=(a,b)=>b.score-a.score||a.distancePct-b.distancePct||a.code.localeCompare(b.code);
  const unique=new Set();
  for(const [i,x] of rank.top8.entries()){
   if(typeof x?.code!=='string'||!codeRx.test(x.code)||unique.has(x.code)||typeof x.name!=='string'||!x.name.trim()||!positive(x.close)||
      !['A','B'].includes(x.grade)||!Number.isFinite(x.score)||x.score<0||x.score>100||
      !Number.isFinite(x.distancePct)||x.distancePct<0||x.distancePct>6||i>0&&order(rank.top8[i-1],x)>0)fail('MAIN_FORCE_TOP8_INVALID');
   unique.add(x.code);
  }
  const lines=['④ 主力生命線成本｜'+date+' 盤後','已檢查 '+rank.total+' 檔｜正式候選 '+rank.formal+'｜資料待核對 '+rank.unavailable,
   rank.complete?'全市場已核對':'部分資料不足；非完整市場排名',
   ...rank.top8.map((x,i)=>(i+1)+'. '+x.code+' '+x.name+' '+fmt(x.close)+' 元｜'+x.grade+' 級 '+fmt(x.score)+' 分｜距生命線 '+fmt(x.distancePct)+'%')];
  if(!rank.top8.length)lines.push(rank.complete?'已核對全市場，本日無符合條件股票。':'已核對範圍未見符合條件股票，仍有資料待核對。');
  // Older V1 archives may only contain top8. Accept those for full delivery
  // only when every candidate is present; otherwise require the full list.
  const fullRows=rank.candidates===undefined?(rank.formal===rank.top8.length?rank.top8:null):rank.candidates;
  let fullValid=Array.isArray(fullRows)&&fullRows.length===rank.formal;
  if(fullValid){
   const ids=new Set();
   fullValid=fullRows.every((x,i)=>{
    if(typeof x?.code!=='string'||!codeRx.test(x.code)||ids.has(x.code)||typeof x.name!=='string'||!x.name.trim()||!positive(x.close)||!['A','B'].includes(x.grade)||!Number.isFinite(x.score)||x.score<0||x.score>100||!Number.isFinite(x.distancePct)||x.distancePct<0||x.distancePct>6||(i>0&&order(fullRows[i-1],x)>0))return false;
    ids.add(x.code);return true;
   })&&rank.top8.every((x,i)=>['code','name','close','score','grade','distancePct'].every(k=>x[k]===fullRows[i][k]));
  }
  const dailyRank=fullValid?{strategy:4,date,verified:true,name:'主力生命線成本',complete:rank.complete,formal:rank.formal,unavailable:rank.unavailable,rows:fullRows.map(x=>x.code+' '+x.name+' '+fmt(x.close)+' 元｜'+x.grade+' 級 '+fmt(x.score)+' 分｜距生命線 '+fmt(x.distancePct)+'%'),observations:[]}:null;
  return {ready:true,complete:rank.complete,dailyRank,liquiditySnapshotHash:snapshotHash,text:lines.concat(SITE).join('\n')};
 }catch{
  return {ready:false,complete:false,text:'④ 主力生命線成本：'+date+' 盤後榜單尚未核驗。\n'+SITE};
 }
}

export async function getWebStrategyRank(n,date,fetcher=runtimeFetch,{requireManifest=false,independent=false}={}){
 const name=webStrategyNames[n],unavailableText=()=>({ready:false,complete:false,text:(name||'策略 '+n)+'：尚未取得與網站相同的正式排名封存，請至原網站執行。\n'+SITE});
 if(!name||!dateRx.test(date))return unavailableText();
 try{
  if (n === 2 && requireManifest) {
   const scan = await loadNextDayRank(date, async path => new TextDecoder().decode((await read(path,fetcher)).bytes));
   const rows = scan.rows.map(row => webStrategyRowText(row,n));
   const dailyRank = {strategy:n,date,verified:true,name,complete:true,formal:rows.length,unavailable:0,rows,observations:[]};
   // This section is shown only on manual lookups. The verified daily rank
   // payload remains unchanged, so watchlist entries never enter scheduled pushes.
   const watch = scan.watchlist;
   const watchLines = watch.length ? [
     '', '觀察名單 '+watch.length+' 檔（不列正式候選）',
     ...watch.slice(0,8).map(row=>row.code+' '+row.name+'｜'+row.reason),
     ...(watch.length>8 ? ['其餘 '+(watch.length-8)+' 檔請見網站。'] : []),
   ] : [];
   const text = [name+'｜'+date+' 盤後','全市場已核對 '+scan.scanned+' 檔｜正式候選 '+rows.length+' 檔',
     ...(rows.length ? rows.map((row,i)=>(i+1)+'. '+row) : ['本日無符合條件股票。']),...watchLines,SITE].join('\n');
   return {ready:true,complete:true,dailyRank,liquiditySnapshotHash:scan.snapshotHash,manualWatch:watch,text};
  }
  const {universe,snapshotHash,historyManifestHash}=await sameSessionRankSources(date,fetcher);
  const path='data/web-strategy-ranks/'+date+'/';
  if(independent&&(!requireManifest||![1,3,4].includes(n)))return unavailableText();
  const stem=(independent?'manual-':'')+'strategy-'+n;
  const {data:r,bytes}=await read(path+stem+'.json',fetcher);
  const identity={strategy:n,date,universe,snapshotHash,historyManifestHash,version:requireManifest?(release.webRankArchiveVersion??release.displayCode):undefined};
  if(!validateWebStrategyRank(r,identity))fail('WEB_RANK_INVALID');
  if(requireManifest){
   const {data}=await read(path+(independent?stem+'.receipt.json':'manifest.json'),fetcher);
   const receipt=independent?independentWebRankDigest(data,identity):webStrategyArchiveDigest(data,identity);
   if(receipt!==await sha256(bytes))fail('WEB_RANK_DIGEST_INVALID');
  }
  const rowText=x=>webStrategyRowText(x,n);
  const dailyRank={strategy:n,date,verified:true,name,complete:r.complete,formal:r.formal,unavailable:r.unavailable,rows:r.rows.map(rowText),observations:r.observations.map(rowText)};
  const lines=[name+'｜'+date+' 盤後','策略母體 '+r.total+' 檔｜深入核對 '+r.scanned+' 檔｜正式候選 '+r.formal+' 檔｜資料待核對 '+r.unavailable+' 檔',r.complete?'完整市場核驗':'部分市場核驗，非完整市場排名',...dailyRank.rows.map((x,i)=>(i+1)+'. '+x)];
  if(!r.formal)lines.push(r.complete?'本日無符合條件股票。':'已核對範圍無候選，不代表全市場零入選。');
  if(r.observations.length)lines.push('觀察名單（不列正式候選）',...dailyRank.observations);
  return {ready:true,complete:r.complete,dailyRank,liquiditySnapshotHash:snapshotHash,text:lines.concat(SITE).join('\n')};
 }catch(_){return unavailableText();}
}
export async function getAvailableRank(n,date,fetcher=runtimeFetch){
 const published=await getWebStrategyRank(n,date,fetcher,{requireManifest:true});
 if(published.ready)return published;
 if(n===4){
  const single=await getWebStrategyRank(n,date,fetcher,{requireManifest:true,independent:true});
  if(single.ready&&single.complete)return single;
  const native=await getMainForce(date,fetcher);
  if(single.ready&&(!native.dailyRank||single.dailyRank.unavailable<native.dailyRank.unavailable))return single;
  return native.dailyRank?native:single;
 }
 if(n===1||n===3)return getWebStrategyRank(n,date,fetcher,{requireManifest:true,independent:true});
 if(n<4||n>6)return published;
 // Use each strategy's independently verified same-session archive while the combined archive is pending.
 try {
  let native=await getStrategy(n,date,fetcher).catch(()=>null);
  // Same archive, independent of GitHub Pages publication lag. The exact-date
  // rank reader still verifies the market fingerprint and all existing gates.
  if(!native?.ready&&(n===5||n===6)){
   const archive=n===5?'data/low-base-breakout/latest.json':'data/enhanced-macd/latest.json';
   native=await getStrategy(n,date,(url,options)=>new URL(url).pathname==='/VIP-6-SEARCH-Delay/'+archive
    ? fetch('https://raw.githubusercontent.com/isu9922004a/VIP-6-SEARCH-Delay/main/'+archive,{
       redirect:'manual',headers:{Accept:'application/json','Cache-Control':'no-cache'},signal:AbortSignal.timeout(5000)})
    : fetcher(url,options));
  }
  if(native?.ready && native.dailyRank?.verified && native.dailyRank.date===date)
   return {...native,complete:native.dailyRank.complete};
 } catch {}
 return published;
}
// V9.57 formal presentation/dispatch layer; raw archived ranks stay immutable.
const liquidityReads=new WeakMap();
function telegramLiquidity(date,fetcher){
 let byDate=liquidityReads.get(fetcher);if(!byDate){byDate=new Map();liquidityReads.set(fetcher,byDate);}
 const cached=byDate.get(date);if(cached&&Date.now()-cached.at<30000)return cached.task;
 const readText=async path=>new TextDecoder().decode((await read(path,fetcher)).bytes);
 const task=loadVerifiedLiquidity({date,readText});
 byDate.set(date,{task,at:Date.now()});
 // Never retain a rolling same-day snapshot across unrelated invocations.

 return task;
}
export function admitTelegramRank(raw,artifact){
 const r=raw?.dailyRank;
 if(!artifact||raw?.liquiditySnapshotHash!==artifact.snapshotHash||!r||r.verified!==true||r.date!==artifact.date||
    !Number.isSafeInteger(r.formal)||!Array.isArray(r.rows)||r.rows.length!==r.formal||!Array.isArray(r.observations))return null;
 const code=row=>typeof row==='string'?row.match(/^(\d{4,6})\s/)?.[1]:null;
 if([...r.rows,...r.observations].some(x=>!code(x))||new Set(r.rows.map(code)).size!==r.rows.length)return null;
 let excluded=0,pending=0;const reviewWaiting=[];
 const rows=r.rows.filter(row=>{const g=liquidityEntry(artifact,code(row),r.strategy===2);
  if(g.status==='FAIL')excluded++;else if(!g.pass)pending++;if(!g.pass)return false;
  if(artifact.breakoutReviewPolicy){const review=reviewEntry(artifact,code(row),r.strategy);if(review.status!=='CLEAR'){reviewWaiting.push(row+'｜'+review.reasons.join('；'));if(review.status==='DATA')pending++;return false;}}return true;});
 const observations=r.observations.filter(row=>liquidityEntry(artifact,code(row),r.strategy===2).pass);
 const dailyRank={...r,rows,observations,formal:rows.length,unavailable:r.unavailable+pending,complete:r.complete===true&&pending===0,
  liquidityV957:{excluded,pending}};
 const lines=[r.name+'｜'+r.date+' 盤後','正式候選 '+rows.length+' 檔｜流動性排除 '+excluded+' 檔｜資料待核對 '+dailyRank.unavailable+' 檔',
  dailyRank.complete?'完整市場核驗':'部分市場核驗，非完整市場排名',
  ...(rows.length?rows.map((row,i)=>(i+1)+'. '+row):[dailyRank.complete?'本日無符合條件股票。':'已核對範圍無候選，不代表全市場零入選。'])];
 if(observations.length)lines.push('觀察名單（不列正式候選）',...observations);
 if(reviewWaiting.length)lines.push('等待確認（不列正式候選）',...reviewWaiting);
 const watch=(raw.manualWatch||[]).filter(row=>liquidityEntry(artifact,row.code,true).pass);
 if(watch.length)lines.push('', '觀察名單 '+watch.length+' 檔（不列正式候選）',...watch.slice(0,8).map(row=>row.code+' '+row.name+'｜'+row.reason));
 return {...raw,ready:true,complete:dailyRank.complete,dailyRank,text:lines.concat(SITE).join('\n')};
}
export async function getLiquidityRank(n,date,fetcher=runtimeFetch,loader=getAvailableRank){
 const raw=await loader(n,date,fetcher);
 if(!raw?.ready)return raw;
 const gated=admitTelegramRank(raw,await telegramLiquidity(date,fetcher));
 return gated||{ready:false,complete:false,text:(webStrategyNames[n]||'策略 '+n)+'｜'+date+'：同日交易流動性資料尚未核驗，暫不列正式候選。\n'+SITE};
}
export async function getPrimaryRank(n,date,fetcher=runtimeFetch){
 return getWebStrategyRank(n>=1&&n<=3?n:0,date,fetcher);
}
export async function getStrategy(n,date,fetcher=runtimeFetch){if(n===4)return getMainForce(date,fetcher);if(n===5)return getLowBase(date,fetcher);if(n!==6)return getPrimaryRank(n,date,fetcher);const {data:m}=await read('data/enhanced-macd/latest.json',fetcher);const {data:cal}=await read('data/market/research-calendar.json',fetcher);const r=m.result;if(m.schema!=='ENHANCED_MACD_SCAN_V2'||m.version!=='V9.23'||m.date!==date||r?.date!==date||r.complete!==true||cal.verified!==true||cal.sourceSnapshotDate!==date||m.snapshotHash!==cal.sourceSnapshotHash||!Array.isArray(r.top8)||r.top8.length>8||!Array.isArray(r.qualified)||r.top8.length!==Math.min(8,r.qualified.length)||r.top8.some(x=>x.date!==date||!codeRx.test(x.code)||!positive(x.close)||!r.qualified.some(q=>q.code===x.code&&q.score?.total===x.score?.total)))throw Error('第六套正式排名尚未核驗');const ids=new Set();const fullValid=r.qualified.every(x=>{if(x.date!==date||typeof x.code!=='string'||!codeRx.test(x.code)||ids.has(x.code)||typeof x.name!=='string'||!x.name.trim()||!positive(x.close)||!Number.isFinite(x.score?.total)||x.status!=='QUALIFIED')return false;ids.add(x.code);return true;})&&r.top8.every((x,i)=>x.code===r.qualified[i].code&&x.score.total===r.qualified[i].score.total)&&Array.isArray(r.errors)&&r.errors.length===0&&Array.isArray(r.incomplete)&&r.incomplete.length===0&&Number.isSafeInteger(r.total)&&r.total>=r.qualified.length;
const dailyRank=fullValid?{strategy:6,date,verified:true,name:'強化 MACD+',complete:true,formal:r.qualified.length,unavailable:0,rows:r.qualified.map(x=>x.code+' '+x.name+'｜'+fmt(x.close)+'元｜'+fmt(x.score.total)+'分'+(Number.isFinite(x.volumeRatio)?'｜量比 '+fmt(x.volumeRatio)+'倍':'')+(positive(x.capital)?'｜股本 '+fmt(x.capital/1e8)+'億':'')),observations:[]}:null;return {ready:true,dailyRank,liquiditySnapshotHash:m.snapshotHash,text:'⑥ 強化 MACD+｜'+date+'｜Top '+r.top8.length+'（依原排名）\n'+(r.top8.map((x,i)=>(i+1)+'. '+x.code+' '+x.name+' '+fmt(x.close)).join('\n')||'無符合標的')+'\n'+SITE};}
export const strategyMenu='/s9 沙拉型態（多）（S、A、B 各前 20 檔）\n選股策略｜點選指令查詢\n/consensus 🤝 多套同時看中（共振＋紅燈檢查）\n/s1 主升段（多）（正式封存核驗）\n/s2 隔日做多現股當沖（多）（正式封存核驗）\n/s3 強勢飆股（多）（正式封存核驗）\n/s4 主力生命線成本（多）（同日封存）\n/s5 帶量突破20日均線（多-起漲）（同日封存）\n/s6 強化 MACD+（多）（已接線）\n/bb 11｜橫盤蓄勢（多-起漲）（起漲前安靜暖身股）\n/flag 12｜強勢休息（多）（漲多量縮沒破 5 日線）\n/perf 🏆 歷史成績單（1週／2週／1個月）\n/filters 教材多空濾網（研究觀察）\n仍可使用 /strategy 加空格及編號。';
const menuReaders={read,expectedSession,quantRisk:{verifyQuantBoard,partitionQuantWatchlist,verifyShortPerformance,load:({date,market,read,fetcher})=>loadVerifiedLiquidity({date,market,readText:async p=>new TextDecoder().decode((await read(p,fetcher)).bytes)})}};
export const getConsensus=(fetcher=runtimeFetch,now=new Date())=>menuReply({type:'consensus'},fetcher,now,menuReaders);
export const getQuantStrategy=(number,fetcher=runtimeFetch,now=new Date())=>menuReply({type:'strategy',number},fetcher,now,menuReaders);
export const getPerf5d=(fetcher=runtimeFetch,now=new Date())=>menuReply({type:'perf'},fetcher,now,menuReaders);
// Manual daily/status must use the same verified same-date rank objects as
// automated delivery. Missing or partial archives stay explicitly labeled.
export async function manualDailyRanks(date,fetcher=runtimeFetch){
 // The six readers verify against the same calendar and history manifest.
 // Fetch each once per report, including when the Worker cache is bypassed.
 const shared=new Map();
 const rankFetch=async(url,options)=>{
  if(!url.endsWith('/research-calendar.json')&&!url.endsWith('/research/manifest.json'))return fetcher(url,options);
  if(!shared.has(url)){
   const res=await fetcher(url,options);
   if(!res.ok)return res;
   shared.set(url,await res.arrayBuffer());
  }
  return new Response(shared.get(url));
 };
 const names=webStrategyNames;
 const ranks=[];
 for(let n=1;n<=6;n++){
  let r=null;
  try{r=await getLiquidityRank(n,date,rankFetch);}catch(_){}
  const rank=r?.dailyRank;
  const ready=r?.ready===true&&rank?.verified===true&&rank.strategy===n&&rank.date===date&&typeof rank.complete==='boolean'&&Array.isArray(rank.rows)&&rank.rows.length===rank.formal&&Array.isArray(rank.observations);
  const heading=n+'｜'+names[n]+'｜'+date;
  const lines=[heading];
  if(ready){
   lines.push('正式候選 '+rank.formal+' 檔｜資料不足 '+rank.unavailable+' 檔',rank.complete?'完整市場核驗':'部分市場核驗，非完整市場排名',...rank.rows.map((x,i)=>(i+1)+'. '+x));
   if(!rank.formal)lines.push(rank.complete?'本日無符合條件股票。':'已核對範圍無候選，不代表全市場零入選。');
   if(rank.observations.length)lines.push('觀察名單（不列正式候選）',...rank.observations.map((x,i)=>(i+1)+'. '+x));
  }else lines.push('正式榜單尚未核驗，不使用舊資料。');
  ranks.push({strategy:n,name:names[n],ready,complete:ready&&rank.complete,text:lines.join('\n')});
 }
 return ranks;
}
export async function response(cmd,fetcher=runtimeFetch,now=new Date(),retryFetch){
 if(cmd.type==='help'||cmd.type==='start')return help;
 if(cmd.type==='strategy_menu')return strategyMenu;
 // Prefer fresh public data rather than an older Worker binding/cache for the status report.
 if(cmd.type==='status'){
  const overview=await loadDataStatus(async path=>new TextDecoder().decode((await read(path,retryFetch||fetcher)).bytes),now);
  return [...statusLines(overview),SITE+'data-status-v965.html'].join('\n');
 }
 if(cmd.type==='observe'||cmd.type==='observe_help')return observeReply(cmd,{readText:async path=>new TextDecoder().decode((await read(path,retryFetch||fetcher)).bytes),now});
 if(cmd.type==='backtest'||cmd.type==='backtest_help')return backtestReply(cmd,{readText:async path=>new TextDecoder().decode((await read(path,retryFetch||fetcher)).bytes),now});
 if(cmd.type==='changes'||cmd.type==='changes_help')return changesReply(cmd,{readText:async path=>new TextDecoder().decode((await read(path,retryFetch||fetcher)).bytes),now});
 if(cmd.type==='forecast'||cmd.type==='forecast_help')return forecastReply(cmd,{read:path=>read(path,retryFetch||fetcher),sha256,expectedSession,now});
 const daily=cmd.type==='daily';
 const reportFetch=(daily&&retryFetch)||fetcher;
 try{
  const entry=await entryReply(cmd,async path=>new TextDecoder().decode((await read(path,retryFetch||fetcher)).bytes),now);
  if(entry!==null)return entry;
  const reply=await menuReply(cmd,retryFetch||fetcher,now,menuReaders);
  if(reply!==null)return reply;
  const market=await getMarket(reportFetch,now,{includeDailyContext:cmd.type==='daily',includeRebound:cmd.type==='market'||cmd.type==='daily'});
  if(cmd.type==='strategy'&&cmd.number===9)return saraQuery(market.date,retryFetch||fetcher);
  if(cmd.type==='market')return market.text;
  if(daily){
   const ranks=await manualDailyRanks(market.date,reportFetch);
   const count=ranks.filter(x=>x.ready).length;
   const complete=ranks.filter(x=>x.complete).length;
   const status='盤後日期：'+market.date+'\n同日正式榜單：'+count+'/6 套已核驗（完整 '+complete+'、部分 '+(count-complete)+'）';
   return guideReport(['盤後日報｜'+status,market.text,...ranks.map(x=>x.text)].join('\n\n'),market.date,reportFetch,{daily:true});
  }
  if(cmd.type==='stock')return await getStock(cmd.code,market.date,fetcher,cmd);
  if(cmd.type==='stock_name')return await getStockByName(cmd.name,market.date,fetcher,cmd);
  if(cmd.type==='strategy'){
   const rank=await getLiquidityRank(cmd.number,market.date,fetcher);
   // A missing or mismatched archive returns a value, not an exception.
   // Retry the entire dated query against the fresh external source.
   if(!rank.ready && retryFetch)return response(cmd,retryFetch,now);
   return guideReport(rank.text,market.date,fetcher,{strategy:cmd.number});
  }
 }catch(e){
  if(retryFetch && e instanceof DataError) return response(cmd,daily?fetcher:retryFetch,now);
  const notice=partialNotice(cmd,e);if(notice)return notice;
  return '盤後資料尚未核驗或服務暫不可用；不以舊資料代替最新交易日。\n診斷：'+(e instanceof DataError?e.code:'VALIDATION_FAILED')+'\n'+SITE;
 }
 return help;
}
