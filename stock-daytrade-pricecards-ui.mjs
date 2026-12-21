import {loadVerifiedLiquidity,liquidityEntry} from './strategy-liquidity-v957.mjs';
import {describePostCloseDaytrade} from './postclose-pricecard-v1.mjs?v=2';
import {currentCompletedDate,longDailyContext,longPlanDetails} from './stock-long-context-v956.mjs';
import {readNextDayResult} from './nextday-daytrade-result-v1.mjs';
import {readNextDayShort,verifiedShortAudit} from './nextday-short-v940.mjs?v=V9.53-PRICE2';
import {verifyCurrentArchive} from './verified-current-daytrade-market.mjs';

const sides=['long','short'];
const unknown=side=>describePostCloseDaytrade({side,state:'unverified'});
export const pendingDaytrade=()=>sides.map(unknown);

// Called after the two official readers validate date, market and archive bytes.
export function daytradeCardsForStock(raw,market,scans={},current=false,liquidity=undefined){
 const code=String(raw?.stock||raw?.code||''),date=raw?.closeDate;
 const quote=Array.isArray(market?.rows)?market.rows.find(row=>row?.code===code):null;
 if(!/^\d{4,6}$/.test(code)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||market?.tradeDateIso!==date||
    !quote||quote.market!==raw.market||quote.close!==raw.close||quote.quoteDate!==date.replaceAll('-','')||
    (raw.name&&quote.name!==raw.name))return pendingDaytrade();
 return sides.map(side=>{
  if(liquidity!==undefined){
   const gate=liquidityEntry(liquidity,code,true);
   if(gate.status==='DATA')return unknown(side);
   if(gate.status==='FAIL'){
    const view=describePostCloseDaytrade({side,state:'not-listed'});
    view.detail='流動性硬門檻未通過：'+gate.reasons.join('；')+'。不列入正式候選，不列進場價。';
    return view;
   }
  }
  const scan=scans[side];
  if(!scan||scan.date!==date)return unknown(side);
  const row=scan.candidates.find(row=>row.code===code);
  if(row){
   if(row.name!==quote.name||side==='short'&&(row.market!==quote.market||row.close!==quote.close)||
      side==='long'&&row.date!==date)return unknown(side);
   // The official short archive does not publish a valid pair. Never substitute
   // the candidate's close, averages, price range or a long plan.
   const candidate=side==='long'?{entry:row.entry,stop:row.stop,noChase:row.noChase}:null;
   const view=describePostCloseDaytrade({side,state:'candidate',candidate});
   if(side==='long'&&current&&view.entry!==null)view.plan=longPlanDetails(row);
   return view;
  }
  const audit=side==='long'?scan.auditRows.find(row=>row.code===code):verifiedShortAudit(scan,code);
  const known=audit&&['FAIL','EXCLUDED'].includes(audit.status)&&(side==='short'||audit.name===quote.name);
  if(!known)return unknown(side);
  const view=describePostCloseDaytrade({side,state:'not-listed'});
  if(audit?.reason==='無符合成本及停損條件的近端計畫')view.detail='扣掉成本或依止損條件評估，未找到合適計畫。不列價位。';
  if(['當沖資格或交易限制','未列官方當沖或先賣後買暫停'].includes(audit?.reason))view.detail='這個盤後榜單的當沖資格或交易限制未通過。不列價位。';
  if(side==='long'&&current)view.detail+=' 尚未符合本策略，先不買。';
  return view;
 });
}

const sessions=new WeakMap();
function readSession(app,date){
 if(typeof app?.fetch!=='function')return Promise.resolve(null);
 const cached=sessions.get(app);
 if(cached?.date===date&&Date.now()-cached.at<45_000)return cached.task;
 const readText=async path=>{
  const url=new URL('./'+path,import.meta.url);
  const result=await app.fetch(url,{cache:'no-cache',signal:AbortSignal.timeout(6500)});
  if(!result.ok)throw Error('同日榜單尚未發布');
  return result.text();
 };
 const json=async path=>JSON.parse(await readText(path));
 const task=(async()=>{
  const [market,index]=await Promise.all([json('data/market/latest.json'),json('data/index/TAIEX.json').catch(()=>null)]);
  if(market.tradeDateIso!==date)return null;
  let proof;
  const verifyMarket=()=>proof??=(verifyCurrentArchive(market,date,{readText}));
  const [long,short]=await Promise.all([
   json('data/nextday-daytrade/latest.json').then(release=>readNextDayResult({market,release,verifyMarket,readText})).catch(()=>null),
   json('data/nextday-short/latest.json').then(release=>readNextDayShort({market,release,date,verifyMarket,readText})).catch(()=>null)
  ]);
  const liquidity=await loadVerifiedLiquidity({date,market,readText});
  return {market,liquidity,scans:{long,short},current:currentCompletedDate(index)===date,proof:()=>verifyMarket()};
 })().catch(()=>null);
 sessions.set(app,{date,at:Date.now(),task});
 return task;
}

export async function readStockDaytradeCards(app,raw){
 const bundle=await readSession(app,raw?.closeDate);
 return bundle?daytradeCardsForStock(raw,bundle.market,bundle.scans,bundle.current,bundle.liquidity):pendingDaytrade();
}

export async function readStockLongContext(app,raw){
 const bundle=await readSession(app,raw?.closeDate);
 if(!bundle?.current)return null;
 const proof=await bundle.proof().catch(()=>null);
 if(!proof||proof.fingerprint!==bundle.market.contentSha256)return null;
 return longDailyContext(raw,{date:bundle.market.tradeDateIso,quote:proof.map.get(raw.stock)});
}

export function renderStockDaytradeCards(host,views,{loading=false,date}={}){
 const el=(tag,text)=>{const n=host.ownerDocument.createElement(tag);n.textContent=text;return n;};
 const title=el('h3','當沖價位｜下一個交易日');
 const note=el('p',date+' 盤後計畫｜需要盤中確認，碰到價位不等於已觸發。');
 const tracks=el('div','');tracks.className='entry-levels';
 host.replaceChildren(title,note,tracks);
 for(const [i,view] of (views??[]).entries()){
  const card=el('article','');card.className='research-inline';card.dataset.daytrade=sides[i];
  card.append(el('strong',view.title),el('p',view.status));
  if(view.priceLine)for(const field of view.priceLine.split('｜'))card.append(el('div',field));
  if(view.detail)card.append(el('p',view.detail));
  for(const line of view.plan?.lines??[])card.append(el('p',line));
  tracks.append(card);
 }
 if(!views)tracks.append(el('p',loading?'正在核對同日當沖榜單…':'同日資料尚未核驗，不沿用舊榜。'));
}
