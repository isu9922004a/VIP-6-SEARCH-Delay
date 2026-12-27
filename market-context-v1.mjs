// Independent daily research; never changes an entry, score, verdict or strategy.
import {latestRiskSession} from './market-risk-snapshot-v934.mjs';
import {digestText,hex,iso} from './daily-changes-v1.mjs';
export const SCHEMA='MARKET_CONTEXT_RESEARCH_V1', ROOT='data/market-context/';
export const TDCC_URL='https://opendata.tdcc.com.tw/getOD.ashx?id=1-5';
const positive=x=>Number.isFinite(x)&&x>0;
const finite=Number.isFinite;
const codeOk=c=>typeof c==='string'&&/^\d{4}$/.test(c);
const markets=['TWSE','TPEX'];
const fmt=(n,d=2)=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:d});
const sign=n=>(n>0?'+':'')+fmt(n);
const sectorKey=r=>r.market+':'+r.industryCode;
export const researchNote='只看盤後觀察，不是買進訊號。原策略、假突破、停損及開高不追規則不變。';
export function breakoutContext(proof,quote){
 const g=proof?.entryGuard,a=proof?.atr14;
 if(proof?.state!=='ALIGNED'||proof.market!==quote?.market||proof.sameVolume!==true||!g||!positive(a)||g.close!==quote.close||g.high!==quote.high||!positive(g.priorHigh)||!finite(g.volumeRatio)||g.volumeRatio<0||!Array.isArray(g.reasons)||g.breakout!==(g.close>g.priorHigh))return null;
 return {priorHigh:g.priorHigh,close:g.close,atr:a,clearance:Number(((g.close-g.priorHigh)/a).toFixed(4)),volumeRatio:g.volumeRatio,breakout:g.breakout,failedDefense:g.failedDefense===true,watch:g.watch===true,hot:g.hot===true,reasons:g.reasons.filter(x=>typeof x==='string').slice(0,8)};
}
function comparable(r,date){return markets.includes(r?.market)&&codeOk(r.code)&&r.quoteDate===date.replaceAll('-','')&&positive(r.close)&&finite(r.pct)&&positive(r.officialTradeValue)&&r.tradeValueSource==='OFFICIAL_REPORTED'&&typeof r.industryCode==='string'&&/^\d{2}$/.test(r.industryCode)&&typeof r.industryName==='string'&&r.industryName.length>0;}
function groupStats(rows){
 const val=rows.reduce((s,r)=>s+r.officialTradeValue,0),w=rows.reduce((s,r)=>s+Math.sqrt(r.officialTradeValue),0);
 return {count:rows.length,up:rows.filter(r=>r.pct>0).length,down:rows.filter(r=>r.pct<0).length,flat:rows.filter(r=>r.pct===0).length,turnover:val,weightedPct:Number((rows.reduce((s,r)=>s+r.pct*Math.sqrt(r.officialTradeValue),0)/w).toFixed(4))};
}
function groups(rows){const g=new Map();for(const r of rows){const key=sectorKey(r);if(!g.has(key))g.set(key,[]);g.get(key).push(r)}return g}
function rankGroups(rows){const a=[...groups(rows)].filter(([,r])=>r.length>=8).map(([id,r])=>({id,market:r[0].market,name:r[0].industryName,...groupStats(r)}));const result=[];for(const m of markets){const list=a.filter(x=>x.market===m).sort((a,b)=>b.turnover-a.turnover||a.id.localeCompare(b.id));result.push(...list.map((x,i)=>({...x,rank:i+1,rankTotal:list.length})));}return result;}
export function sectorContext(current,prior){
 const currentRows=current.rows.filter(r=>comparable(r,current.tradeDateIso)), priorRows=prior?.rows?.filter(r=>comparable(r,prior.tradeDateIso))??[];
 const before=new Map(priorRows.map(r=>[r.code,r]));
 const common=currentRows.filter(r=>{const p=before.get(r.code);return p&&sectorKey(p)===sectorKey(r)&&p.industryName===r.industryName});
 const oldCommon=common.map(r=>before.get(r.code)), nowRank=rankGroups(common), oldRank=new Map(rankGroups(oldCommon).map(r=>[r.id,r]));
 const commonRank=new Map(nowRank.map(r=>[r.id,r]));
 const rows=rankGroups(currentRows).map(r=>{const n=commonRank.get(r.id),p=oldRank.get(r.id);return {...r,comparison:n&&p?{count:n.count,rank:n.rank,previousRank:p.rank,rankTotal:n.rankTotal,previousDate:prior.tradeDateIso,turnoverChangePct:Number(((n.turnover/p.turnover-1)*100).toFixed(2))}:null};});
 return {coverage:currentRows.length,universe:current.rows.length,common:common.length,rows};
}
export function marketWind(breadth,snapshotHash,date){
 if(breadth?.schema!=='OFFICIAL_POSTMARKET_BREADTH_V1'||breadth.date!==date||breadth.snapshotHash!==snapshotHash)return {};
 const out={};
 for(const market of markets){const b=breadth.markets?.[market],c=b?.counts;
  if(!Array.isArray(b?.sources)||!b.sources.some(x=>x.market===market&&x.dataset==='quotes'&&x.date===date&&x.status===200&&hex(x.sha256))||!c||![c.up,c.down,c.flat,b.coverage?.eligible,b.coverage?.quote].every(x=>Number.isSafeInteger(x)&&x>=0))continue;
  const total=c.up+c.down+c.flat;if(!total||total!==b.coverage.quote||b.coverage.eligible<total||total/b.coverage.eligible<.9)continue;
  const side=c.up/total>=.6?'TAILWIND':c.down/total>=.6?'HEADWIND':'MIXED';
  out[market]={up:c.up,down:c.down,flat:c.flat,total,eligible:b.coverage.eligible,side};
 }return out;
}
const week=d=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()-((x.getUTCDay()+6)%7));return x.toISOString().slice(0,10)};
const minusDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')-n*864e5).toISOString().slice(0,10);
export function holderContext(code,archives,asOf){
 const today=archives.filter(a=>iso(a?.date)&&a.date<=asOf&&a.date>=minusDays(asOf,10)).sort((a,b)=>b.date.localeCompare(a.date))[0];
 if(!today?.rows?.[code])return null;const r=today.rows[code];
 const prior=n=>archives.filter(a=>iso(a?.date)&&a.date<today.date&&week(a.date)===minusDays(week(today.date),n*7)&&a.rows?.[code]).sort((a,b)=>b.date.localeCompare(a.date))[0];
 const compare=n=>{const p=prior(n);if(!p)return null;const old=p.rows[code];return {date:p.date,changePP:Number((r.pct-old.pct).toFixed(2)),holdersChange:r.totalHolders-old.totalHolders,baseChanged:r.totalShares!==old.totalShares};};
 return {date:today.date,pct:r.pct,largeHolders:r.largeHolders,totalHolders:r.totalHolders,oneWeek:compare(1),fourWeek:compare(4)};
}
export async function checkedPayload(text,entry,manifest){
 if(typeof text!=='string'||text.length>250000||!hex(entry?.sha256)||await digestText(text)!==entry.sha256)return null;
 const d=JSON.parse(text);return d.schema===SCHEMA&&d.date===manifest.date&&d.snapshotHash===manifest.snapshotHash?d:null;
}
export async function loadMarketContext(readText,{now=new Date(),code,name}={}){
 try{
  const [idx,calendar,manifest]=await Promise.all(['data/index/TAIEX.json','data/market/research-calendar.json',ROOT+'manifest.json'].map(async p=>JSON.parse(await readText(p))));
  const date=latestRiskSession(idx.tradingCalendar,now);
  if(!date||idx.symbol!=='TAIEX'||idx.market!=='TWSE_INDEX'||idx.completed!==true||idx.closeDate!==date||idx.tradingCalendar?.verified!==true||idx.priceAdjustment?.verified!==true||idx.priceAdjustment?.basis!=='OFFICIAL_INDEX_LEVEL'||idx.dailySeries?.at(-1)?.date!==date||idx.dailySeries.at(-1).close!==idx.close||calendar.schema!=='TW_RESEARCH_SESSIONS_V1'||calendar.verified!==true||calendar.sourceSnapshotDate!==date||calendar.dates?.at(-1)!==date||!hex(calendar.sourceSnapshotHash)||manifest.schema!==SCHEMA||manifest.date!==date||manifest.snapshotHash!==calendar.sourceSnapshotHash||!Array.isArray(manifest.identities)||manifest.identities.length>2500)return null;
  const m=manifest.market;if(m?.path!=='market.json')return null;
  const board=await checkedPayload(await readText(ROOT+m.path),m,manifest);if(!board)return null;
  let stock=null;
  if(code||name){
   const matches=manifest.identities.filter(r=>code?r.code===code:r.name===name);
   if(matches.length!==1)return {board,notFound:true,matches:matches.map(r=>r.code)};
   const id=matches[0];if(!codeOk(id.code))return null;
   const prefix=id.code[0],entry=manifest.shards?.[prefix];
   if(entry?.path!==prefix+'.json')return null;
   const shard=await checkedPayload(await readText(ROOT+entry.path),entry,manifest);
   stock=shard?.rows?.[id.code];if(stock?.code!==id.code||stock?.market!==id.market||stock?.name!==id.name)return null;
  }return {board,stock};
 }catch{return null;}
}
const boardName=m=>m==='TWSE'?'上市':'上櫃';
function windText(w,m){if(!w)return boardName(m)+'：同日漲跌家數待核對。';const label={TAILWIND:'市場多數上漲，盤後偏順風',HEADWIND:'市場多數下跌，盤後偏逆風',MIXED:'漲跌分歧，尚未明顯同向'}[w.side];return boardName(m)+'：'+label+'（漲 '+w.up+'／跌 '+w.down+'／平 '+w.flat+'，已核對 '+w.total+'/'+w.eligible+' 檔）。';}
function breakText(g){
 if(!g)return '突破幅度待核對（原價量資料未通過）；先不把碰到前高當買點。';
 const result=!g.breakout?'還沒收盤站過前高 '+fmt(g.priorHigh)+' 元，現在不能算突破。':g.failedDefense?'近期突破曾失守，原計畫不能直接恢復。':g.clearance<.15?'雖收盤站過前高，但超過的距離很小，容易回到原區間。':g.volumeRatio<1.3?'收盤站過前高，但成交量尚未達研究門檻，先等確認。':'收盤站過前高，幅度和成交量都達研究條件；仍需下一交易日守穩。';
 return (g.watch?'先不要追價，原風險優先。':'')+result+(g.breakout?'':' 等收盤站上前高、成交量也跟上，再看原策略；盤中碰到不算。')+' 收盤距前高 '+sign(g.close-g.priorHigh)+' 元（'+sign(g.clearance)+' 倍日常波動），成交量為前5日平均 '+fmt(g.volumeRatio)+' 倍。'+(g.reasons.length?' 原風險：'+g.reasons.join('、')+'。':'')+' 研究門檻：突破距離至少0.15倍日常波動、成交量至少前5日均量1.3倍；尚未獨立證實提高勝率。';
}
function holderText(h){
 if(!h)return '集保資料待核對，不能當成沒有大戶。';
 const cmp=(x,label)=>x?label+' '+sign(x.changePP)+' 個百分點'+(x.baseChanged?'（集保股數基準改變，不判斷集中／分散）':'')+'；':' '+label+'：尚無可比資料，持續每週累積；';
 return '截至 '+h.date+'，持有超過1,000張的集保戶共 '+fmt(h.largeHolders,0)+' 戶，占集保股數 '+fmt(h.pct)+'%。'+cmp(h.oneWeek,'比前一週')+cmp(h.fourWeek,'比四週前')+'持股比例變化不代表大戶一定有買賣，不能單靠這項決定是否買進。';
}
function sectorText(s){
 if(!s)return '同產業足夠樣本或成交金額待核對，不強行排名。';
 let text=s.name+'：'+boardName(s.market)+'成交金額第 '+s.rank+'/'+s.rankTotal+'（'+fmt(s.turnover/1e8,1)+' 億元）；'+s.up+'/'+s.count+' 檔上漲，'+s.down+' 檔下跌；產業綜合漲跌 '+sign(s.weightedPct)+'%（成交較活躍的股票影響較大）。';
 if(s.comparison){const c=s.comparison;text+=' 同一批 '+c.count+' 檔比較：'+c.previousDate+' 第 '+c.previousRank+' → 今日第 '+c.rank+'；成交金額 '+sign(c.turnoverChangePct)+'%。';}else text+=' 暫無同口徑前日排名。';
 return text+' 成交金額是交易熱度，不代表淨流入。';
}
export function contextText(view){
 if(!view)return '盤後四項觀察｜最新交易日資料待核對，先不使用舊資料。';
 const {board,stock}=view;if(view.notFound)return '找不到唯一股票名稱或代號，請輸入4位股票代號。';
 if(stock){const s=board.sectors.rows.find(x=>x.id===stock.sector);return ['🔎 '+stock.code+' '+stock.name+'｜'+board.date+' 盤後四項觀察','① 防假突破：'+breakText(stock.breakout),'② 大戶籌碼：'+holderText(stock.holders),'③ 大盤順逆風：'+windText(board.wind[stock.market],stock.market),'④ 產業熱度：'+sectorText(s),researchNote].join('\n\n');}
 const list=markets.flatMap(m=>board.sectors.rows.filter(s=>s.market===m).slice(0,3).map(sectorText));
 return ['📊 '+board.date+' 盤後四項觀察',...markets.map(m=>windText(board.wind[m],m)),'產業成交熱度前3名（分上市、上櫃）｜已核對 '+board.sectors.coverage+'/'+board.sectors.universe+' 檔',...list,'大戶及突破幅度：輸入個股名稱或代號查詢。',researchNote].join('\n\n');
}
