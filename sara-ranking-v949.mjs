import {reviewEntry} from './strategy-breakout-review-v958.mjs';
import {LIQUIDITY_V957} from './strategy-liquidity-v957.mjs';
// One snapshot and one order for the mobile list, its PNGs and both Telegram paths.
import {gradePattern,validPattern} from './pattern-guide-v948.mjs';
export const levels=['S','A','B'];
export function saraRanking(data,market,date,admission=null){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||data?.version!==948||data.revision!==2||data.date!==date||data.liquidityPolicy!==LIQUIDITY_V957.version||
    market?.tradeDateIso!==date||market.marketCoverageReady!==true||
    !/^[a-f0-9]{64}$/.test(data.snapshotHash)||market.contentSha256!==data.snapshotHash||
    !Array.isArray(market.rows)||!market.rows.length||market.rows.length!==market.counts?.totalRows||
    !data.rows||Array.isArray(data.rows)||typeof data.rows!=='object')return null;
 const prices=new Map(market.rows.map(q=>[q.code,q]));
 const keys=Object.keys(data.rows);
 if(prices.size!==market.rows.length||!keys.length)return null;
 const groups=levels.map(grade=>({grade,rows:[]}));
 let liquidityExcluded=0,liquidityPending=0;const waiting=[];let reviewPending=0;
 for(const code of keys){
  const q=prices.get(code),p=data.rows[code];
  if(!/^\d{4,6}$/.test(code)||typeof q?.name!=='string'||!q.name.trim()||
     !validPattern(p,q.close)||!Number.isFinite(p.ma5)||!Number.isFinite(p.gap)||!Number.isFinite(p.ratio))return null;
  const liq=p.liquidityV957,m=liq?.metrics;
  if(liq?.status==='FAIL'&&liq.pass===false){liquidityExcluded++;continue;}
  if(liq?.status!=='PASS'||liq.pass!==true||liq.policy!==LIQUIDITY_V957.version||
     q.volumeUnit!=='shares'||!Number.isSafeInteger(q.volume)||q.volume<LIQUIDITY_V957.minTodayShares||
     m?.todayLots!==q.volume/1000||!Number.isFinite(m?.prior5AverageLots)||
     m.prior5AverageLots<LIQUIDITY_V957.minPrior5AverageShares/1000){liquidityPending++;continue;}
  const {grade}=gradePattern(p),group=groups.find(g=>g.grade===grade);
  if(group){const row={code,name:q.name.trim(),close:q.close,points:p.score,p};const risk=admission?reviewEntry(admission,code,9):{status:'CLEAR'};
   if(risk.status==='CLEAR')group.rows.push(admission?{...row,breakoutReviewV958:risk}:row);else {waiting.push({...row,grade,risk});if(risk.status==='DATA')reviewPending++;}}
 }
 for(const g of groups){
  g.total=g.rows.length;
  g.rows.sort((a,b)=>b.points-a.points||a.code.localeCompare(b.code));
  g.rows=g.rows.slice(0,20);
 }
 return {date,total:prices.size,checked:keys.length,complete:keys.length===prices.size&&liquidityPending===0&&reviewPending===0,liquidityExcluded,liquidityPending,waiting,reviewPending,groups};
}
export const coverage=b=>'已評分 '+b.checked.toLocaleString('zh-TW')+'／'+b.total.toLocaleString('zh-TW')+' 檔'+(b.liquidityExcluded?'｜流動性不足排除 '+b.liquidityExcluded+' 檔':'')+(b.liquidityPending?'｜流動性待核 '+b.liquidityPending+' 檔':'')+(b.waiting?.length?'｜等待確認 '+b.waiting.length+' 檔':'')+(b.reviewPending?'｜風險待核 '+b.reviewPending+' 檔':'')+(b.complete?'':'，未評分或待核的不列入');
export const gradeTitle=g=>g.grade+' 級｜'+(g.total>20?'前 20 檔（共 '+g.total+' 檔）':g.total+' 檔');
