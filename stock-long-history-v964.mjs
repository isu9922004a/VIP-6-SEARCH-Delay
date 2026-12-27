// V9.64: independently verified daily price context; never a ranking or buy signal.
const PATH='data/long-history/latest.json',hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const dateOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const positive=n=>Number.isFinite(n)&&n>0;
const finite=Number.isFinite, verified=new WeakSet();
const BASE='https://www.twse.com.tw/exchangeReport/FMTQIK';
const dayUrl=(m,d)=>m==='TWSE'?'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date='+d.replaceAll('-','')+'&type=ALLBUT0999':
 'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+d.replaceAll('-','/')+'&type=EW&response=json';
const roc=d=>Number(d.slice(0,4))-1911+d.slice(4).replaceAll('-','/');
const exUrl=(m,a,b)=>m==='TWSE'?'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate='+a.replaceAll('-','')+'&endDate='+b.replaceAll('-','')+'&response=json':
 'https://www.tpex.org.tw/web/stock/exright/dailyquo/exDailyQ_result.php?l=zh-tw&o=json&d='+roc(a)+'&ed='+roc(b);
const checkedCalendar=(receipts,dates)=>receipts.every(r=>r?.status==='OK'&&/^\d{4}-\d{2}$/.test(r.month)&&hex(r.sha256)&&
 r.source===BASE+'?response=json&date='+r.month.replace('-','')+'01'&&Array.isArray(r.dates)&&r.dates.length&&
 r.dates.every((d,i)=>dateOk(d)&&d.startsWith(r.month+'-')&&(!i||d>r.dates[i-1])))&&
 ((available)=>dates.every((d,i)=>d===available[i]))(receipts.flatMap(r=>r.dates).filter(d=>d<=dates.at(-1)).slice(-dates.length));
const digest=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(n=>n.toString(16).padStart(2,'0')).join('');
const identity=(raw,proof,snapshotHash)=>raw?.completed===true&&raw.isComplete===true&&!raw.suspended&&
 dateOk(raw.closeDate)&&/^\d{4}$/.test(raw.stock)&&['TWSE','TPEX'].includes(raw.market)&&positive(raw.close)&&
 proof?.date===raw.closeDate&&proof.market===raw.market&&proof.code===raw.stock&&hex(proof.sha256)&&hex(snapshotHash);
const macdOk=m=>m&&['dif','signal','hist','prevHist'].every(k=>finite(m[k]));
const rsOk=r=>r&&finite(r.returnPct)&&finite(r.percentile)&&r.percentile>=0&&r.percentile<=100&&
 Number.isInteger(r.cohort)&&r.cohort>=2&&Number.isInteger(r.universe)&&r.universe>=r.cohort;
const sectorOk=s=>s&&/^\d{2}$/.test(s.industryCode)&&typeof s.name==='string'&&s.name&&
 Number.isInteger(s.cohort)&&s.cohort>0&&Number.isInteger(s.advancing)&&s.advancing>=0&&s.advancing<=s.cohort&&
 finite(s.breadthPct)&&Math.abs(s.breadthPct-100*s.advancing/s.cohort)<0.011&&
 (s.rs60Pct===null||finite(s.rs60Pct))&&Number.isInteger(s.rs60Cohort)&&s.rs60Cohort>=0&&s.rs60Cohort<=s.cohort&&
 (s.rankCohort===undefined||(Number.isInteger(s.rankCohort)&&s.rankCohort>=0&&
   (s.rankCohort===0?s.rank20===null&&s.rank60===null&&s.rs20Pct===null:
   finite(s.rs20Pct)&&finite(s.rs60Pct)&&s.rs60Cohort>=8&&[s.rank20,s.rank60].every(n=>Number.isInteger(n)&&n>=1&&n<=s.rankCohort))));
export async function loadLongHistory(readText,{raw,proof,snapshotHash,historyManifestHash,preferShard=false}={}){
 try{
  if(typeof readText!=='function'||!identity(raw,proof,snapshotHash))return null;
  const prefix=raw.stock[0],path=preferShard?'data/long-history/shards/'+raw.market+'-'+prefix+'.json':PATH;
  const {contentSha256,...p}=JSON.parse(await readText(path));
  if(preferShard&&(p.schema!=='LONG_HISTORY_SHARD_V1'||p.shard?.market!==raw.market||p.shard?.prefix!==prefix||
     !hex(p.rootContentSha256)||!p.records||Object.entries(p.records).some(([code,r])=>!/^\d{4}$/.test(code)||code[0]!==prefix||r.market!==raw.market)||
     !Array.isArray(p.dailyHashes)||p.dailyHashes.some(r=>r.market!==raw.market)||Object.keys(p.sources??{}).some(k=>k!==raw.market)))return null;
  if(p.schema!==(preferShard?'LONG_HISTORY_SHARD_V1':'LONG_HISTORY_V1')||p.date!==raw.closeDate||p.snapshotHash!==snapshotHash||
     !hex(p.historyManifestHash)||historyManifestHash!==undefined&&historyManifestHash!==p.historyManifestHash||
     !hex(contentSha256)||await digest(JSON.stringify(p))!==contentSha256||
     !Array.isArray(p.dates)||!p.dates.length||p.dates.length>252||p.dates.at(-1)!==p.date||
     !p.dates.every((d,i)=>dateOk(d)&&(!i||d>p.dates[i-1]))||
     !Array.isArray(p.calendarReceipts)||!p.calendarReceipts.length||!checkedCalendar(p.calendarReceipts,p.dates)||
     !Array.isArray(p.dailyHashes)||!Array.isArray(p.sources?.[raw.market]))return null;
  const record=p.records?.[raw.stock],n=record?.verifiedSessions;
  if(record?.market!==raw.market||record.sha256!==proof.sha256||record.close!==raw.close||
     !Number.isInteger(n)||n<0||n>p.dates.length||!['ALIGNED','PENDING'].includes(record.state)||
     (n>=60)!==(record.state==='ALIGNED'))return null;
  if((n>=60)!==(positive(record.ma60)&&macdOk(record.macd))||
     n<60&&(record.ma60!==null||record.macd!==null)||
     (n===252)!==(positive(record.high252)&&finite(record.distanceHighPct)&&record.distanceHighPct>=0)||
     n<252&&(record.high252!==null||record.distanceHighPct!==null)||
     (record.high252!==null&&(record.high252<raw.close||Math.abs(record.distanceHighPct-(1-raw.close/record.high252)*100)>.011)))return null;
  if(n>0){
   const dates=p.dates.slice(-n),calendar=raw.tradingCalendar;
   // The report's current-year calendar may not reach the first long-history
   // date. Validate every overlapping session; prior months have independent receipts.
   if(!calendar?.verified||!Array.isArray(calendar.dates)||calendar.dates.at(-1)!==p.date||
      !((tail)=>dates.slice(-tail.length).every((d,i)=>d===tail[i]))(calendar.dates.slice(-Math.min(n,calendar.dates.length)))||
      record.firstDate!==dates[0])return null;
   // Every counted session must have exactly one dated reference receipt and
   // exactly one verified action ledger for this market. No missing-day fallback.
   const byDate=new Map();
   for(const r of p.dailyHashes.filter(r=>r.market===raw.market)){
    if(!dateOk(r.date)||!hex(r.sha256)||r.url!==dayUrl(raw.market,r.date)||byDate.has(r.date))return null;
    byDate.set(r.date,r);
   }
   if(dates.some(d=>!byDate.has(d)))return null;
   const ledgers=p.sources[raw.market];
   if(ledgers.some(r=>r.market!==raw.market||r.schema!=='V935_EXCHANGE_EX_RIGHTS_RESULTS_1'||!hex(r.sha256)||
     !dateOk(r.start)||!dateOk(r.end)||r.start>r.end||r.url!==exUrl(raw.market,r.start,r.end)||!Array.isArray(r.rows)||r.count!==r.rows.length||r.rows.some(z=>!Array.isArray(z)||z.length!==2||!dateOk(z[0])||z[0]<r.start||z[0]>r.end||!/^[A-Z0-9]{4,8}$/.test(z[1])))||
     dates.some(d=>ledgers.filter(r=>r.start<=d&&d<=r.end).length!==1)||
     ledgers.some(r=>r.rows.some(([d,c])=>c===raw.stock&&d>=dates[0]&&d<=p.date))||
     raw.corporateActions?.some(e=>!dateOk(e?.date)||e.date>=dates[0]&&e.date<=p.date))return null;
  }
  for(const period of [20,60,120]){
   const rs=record['rs'+period];if(rs!==null&&(!rsOk(rs)||n<period+1))return null;
  }
  if(record.sector!==null&&!sectorOk(record.sector))return null;
  const result={date:p.date,code:raw.stock,market:raw.market,snapshotHash,historyManifestHash:p.historyManifestHash,
   proofSha256:proof.sha256,record:Object.freeze(record)};
  verified.add(result);return Object.freeze(result);
 }catch{return null;}
}
export function verifiedLongHistoryRecord(context,{raw,proof,snapshotHash}={}){
 return context&&verified.has(context)&&identity(raw,proof,snapshotHash)&&context.date===raw.closeDate&&
 context.code===raw.stock&&context.market===raw.market&&context.snapshotHash===snapshotHash&&context.proofSha256===proof.sha256?context.record:null;
}
const fmt=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
const pct=n=>n.toFixed(1)+'%';
const rsText=(r,period)=>period+'日價格報酬 '+(r.returnPct>0?'+':'')+pct(r.returnPct)+'，同市場已核對 '+r.cohort+'/'+r.universe+' 檔中的相對強度百分位 '+Math.round(r.percentile)+'（不是 RSI、也不是勝率）';
const highPending=(r,compact=false)=>r.stopReason==='EX_RIGHTS'?
 '一年高點暫不判讀（期間曾除權息'+(compact?'':'，未還原價不能直接比較')+'）':
 r.stopReason==='REFERENCE_RESET'?'一年高點暫不判讀（價格基準曾改變）':
 '一年高點待核對'+(compact?'':'（完整一年可比資料尚未核對）');
const bestRank=r=>r?.rs60?[r.rs60,60]:r?.rs20?[r.rs20,20]:r?.rs120?[r.rs120,120]:null;
export function longHistoryLines(context){
 const r=context&&verified.has(context)?context.record:null;
 if(!r)return ['長期歷史資料待核對，不把未核對資料當成今天的指標。'];
 const rank=bestRank(r),s=r.sector;
 const high=r.high252!==null?'近252個交易日（約52週）最高 '+fmt(r.high252)+' 元，收盤距高點 '+pct(r.distanceHighPct)+'。'+
  (r.distanceHighPct<=5?'在一年高點5%內（符合收盤距離5%條件）':r.distanceHighPct<=10?'在一年高點10%內（符合較寬鬆的10%條件）':'離一年高點超過10%')+'；接近高點不等於有效突破，仍要看收盤是否守穩。':
  highPending(r)+'：目前連續可比 '+r.verifiedSessions+'/252 個交易日，不用短期高點冒充一年高點。';
 const lines=['歷史核對｜目前連續可比較 '+r.verifiedSessions+' 個交易日；MACD、60日均價'+
  (r.verifiedSessions>=60?'已核對（MACD採最近 '+Math.min(120,r.verifiedSessions)+' 個可比較交易日）。':'待核對，不硬算。'),
  '一年高點｜'+high,
  '相對強度｜'+(rank?[20,60,120].filter(k=>r['rs'+k]).map(k=>rsText(r['rs'+k],k)).join('；')+'。':'可比價格或同市場樣本不足，待核對。'),
  '同產業｜'+(s?s.name+'（同市場）今日 '+s.advancing+'/'+s.cohort+' 檔上漲，'+pct(s.breadthPct)+'；'+
    (s.cohort>=8?(s.breadthPct>=60?'多數同類股上漲。':s.breadthPct<=40?'同類股上漲家數偏少。':'同類股方向分歧。'):'樣本偏少，不判斷產業強弱。')+
    (s.rs60Pct!==null?' 近60日可比 '+s.rs60Cohort+' 檔的報酬中位數 '+(s.rs60Pct>0?'+':'')+pct(s.rs60Pct)+'。':'')+
    (s.rankCohort>=2?' 同一批可比較股票中，本產業20日報酬中位數在同市場產業排名 '+s.rank20+'/'+s.rankCohort+'，60日排名 '+s.rank60+'/'+s.rankCohort+'（1為最強）；不同週期排名只是觀察，不認定已發生輪動。':'')+' 同漲不代表主力資金流入。':'官方同產業資料待核對。')];
 lines.push('以上為選股條件診斷，不改原14套策略、評分、候選資格或風險警示；不表示建議追價。');
 return lines;
}
export function longHistoryCompact(context){
 const r=context&&verified.has(context)?context.record:null;if(!r)return '';
 const rank=bestRank(r),s=r.sector,a=[];
 if(r.high252!==null)a.push('距一年高點 '+pct(r.distanceHighPct));else a.push(highPending(r,true));
 if(rank)a.push(rank[1]+'日相對強度百分位 '+Math.round(rank[0].percentile)+'（'+rank[0].cohort+'檔）');
 if(s)a.push('同產業 '+s.advancing+'/'+s.cohort+' 檔上漲');
 return a.join('｜')+'；非買賣訊號。';
}
