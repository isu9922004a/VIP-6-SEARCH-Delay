// Optional Chronos third-model research; no ranking or trade decisions.
import {sha256,compareTimesfm} from './timesfm-research-v1.mjs';
const MODEL='amazon/chronos-3-mini',REVISION='beab35ff4ac40b6a0c1c814cc2911c87af64cc2f',WEIGHTS='dc42c2b3f18cfac3838af76fc325a54a88ddf44b170268a80f719b133504ca4c',PACKAGE='3.0.0';
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),positive=x=>Number.isFinite(x)&&x>0,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const pending=reason=>({state:'PENDING',reason,researchOnly:true,performanceValidated:false,tradeAllowed:false});
const validRows=(rows,dates)=>Array.isArray(rows)&&rows.length===4&&rows.every((r,i)=>r?.horizon===[1,3,5,20][i]&&r.date===dates[r.horizon-1]&&[r.p10,r.median,r.p90].every(positive)&&r.p10<=r.median&&r.median<=r.p90);
const sameWindow=(x,t)=>x?.historySignature===t.historySignature&&/^[a-f0-9]{8}$/.test(x.historySignature)&&x.lookback===t.lookback&&x.inputStart===t.inputStart&&x.inputEnd===t.inputEnd&&x.sameWindow===true&&same(x.targetDates,t.targetDates);
export async function loadChronosResearch(readText,context={},t){
 try{
  const {symbol,market,asOf,close,snapshotHash,historyManifestHash,archiveSha256,targetDates}=context;
  const identity=x=>x?.symbol===symbol&&x.market===market&&x.asOf===asOf&&x.snapshotHash===snapshotHash&&x.historyManifestHash===historyManifestHash&&x.archiveSha256===archiveSha256;
  if(typeof readText!=='function'||t?.state!=='READY'||!identity(t)||t.currentClose!==close||!positive(close)||!hex(t.artifactSha256)||!same(t.targetDates,targetDates)||!Array.isArray(targetDates)||targetDates.length!==20)return pending('第三模型尚未取得同日核對的歷史資料。');
  const r=JSON.parse(await readText(`data/chronos/receipts/${symbol}.json`));
  if(r?.schema!=='shitou-chronos-receipt-v1'||!identity(r)||r.timesfmSha256!==t.artifactSha256)return pending('第三模型與本次官方行情證據不符，先不使用。');
  if(r.state!=='READY')return pending('第三模型本次未完成核對，先看其他已核對模型。');
  const path='data/chronos/'+(symbol==='TAIEX'?'TAIEX.json':`stocks/${symbol}.json`);
  if(r.path!==path||!hex(r.sha256))return pending('第三模型檔案證據不完整。');
  const body=await readText(path);if(typeof body!=='string'||body.length>150000||await sha256(body)!==r.sha256)return pending('第三模型檔案尚未完整同步。');
  const f=JSON.parse(body),e=f.execution,m=f.model,ts=Date.parse(e?.generatedAt),cutoff=Date.parse(asOf+'T13:30:00+08:00'),before=Date.parse(targetDates[0]+'T00:00:00+08:00');
  if(f.schema!=='shitou-chronos-research-v1'||f.state!=='READY'||!identity(f)||f.timesfmSha256!==t.artifactSha256||f.close!==close||!sameWindow(f,t)||!validRows(f.horizons,targetDates)||f.researchOnly!==true||f.performanceValidated!==false||f.tradeAllowed!==false||m?.id!==MODEL||m.revision!==REVISION||m.weightsSHA256!==WEIGHTS||m.packageVersion!==PACKAGE||e?.backend!=='PYTORCH_CHRONOS_3'||e.quantileMethod!=='DIRECT_MODEL_HEAD'||e.crossLearning!==false||e.covariates!==false||e.textConditioning!==false||!positive(e.runtimeSeconds)||e.simulation!==false||e.completed!==true||!hex(e.inputSHA256)||e.inputSHA256!==t.execution?.inputSHA256||!hex(e.outputSHA256)||e.modelWeightsSHA256!==WEIGHTS||e.inputCutoff!==asOf+'T13:30:00+08:00'||!Number.isFinite(ts)||ts<cutoff||ts>=before)return pending('第三模型版本、執行證據、歷史區間或數值尚未通過核對。');
  return {...f,artifactSha256:r.sha256,currentClose:close};
 }catch{return pending('尚無同日第三模型資料，先看其他已核對模型。');}
}
const direction=(value,close)=>value>close*1.003?'偏多':value<close*.997?'偏弱':'近持平';
const delta=(v,c)=>positive(v)?(v/c-1)*100:null;
export function compareForecastModels(t,chronos,kronos){
 const dual=compareTimesfm(t,kronos);if(t?.state!=='READY')return {...dual,modelCount:0,comparableCount:0,thirdReady:false,chronosReason:chronos?.reason};
 const third=chronos?.state==='READY'&&chronos.timesfmSha256===t.artifactSha256&&sameWindow(chronos,t)&&validRows(chronos.horizons,t.targetDates),paired=t.kronos?.sameWindow===true,original=dual.rows.some(r=>positive(r.kronosMedian)),comparableCount=1+Number(third)+Number(paired),modelCount=1+Number(third)+Number(original),close=t.currentClose;
 const rows=dual.rows.map((r,i)=>{const c=third?chronos.horizons[i]:null,k=paired?t.kronos.horizons[i]:original?kronos?.rows[i]:null;const dirs=[direction(r.median,close),...(paired?[direction(r.kronosMedian,close)]:[]),...(c?[direction(c.median,close)]:[])];const label=dirs.length===1?null:dirs.every(d=>d===dirs[0])?'同向'+dirs[0]:'方向不一致';return {...r,kronosP10:k?.p10??null,kronosP90:k?.p90??null,chronosMedian:c?.median??null,chronosP10:c?.p10??null,chronosP90:c?.p90??null,timesfmDelta:delta(r.median,close),kronosDelta:delta(r.kronosMedian,close),chronosDelta:delta(c?.median,close),direction:label};});
 const reason=comparableCount===3?'三套模型使用同一段已核對交易日，可比較收盤價估計；一致也不代表較準或實際勝率。':comparableCount===2?'兩套已核對模型使用同一段交易日，可比較收盤價估計；未確認三套一致，也不是勝率。':dual.reason;
 return {...dual,state:comparableCount>=2?'COMPARABLE':'INDEPENDENT',rows,reason,modelCount,comparableCount,thirdReady:third,kronosComparable:paired,chronosReason:third?null:chronos?.reason??'第三模型尚未核對',researchOnly:true,performanceValidated:false,tradeAllowed:false};
}
