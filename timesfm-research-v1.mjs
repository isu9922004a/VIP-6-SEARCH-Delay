// Optional post-close close-price research only. No trading decisions or eligibility effects.
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const positive=x=>Number.isFinite(x)&&x>0;
const pending=reason=>({state:'PENDING',reason,researchOnly:true,performanceValidated:false,tradeAllowed:false});
const MODEL='google/timesfm-2.5-200m-pytorch',REVISION='1d952420fba87f3c6dee4f240de0f1a0fbc790e3',WEIGHTS='2f776efe6245e42b24bc4153ffdf61810140210e4bd3b01fb21f7aa779ab6ce8';
const KRONOS_REVISION='901c26c1332695a2a8f243eb2f37243a37bea320';
const reasonText={LIQUIDITY_NOT_VERIFIED_PASS:'流動性尚未通過核對',EX_RIGHTS:'期間曾除權息，不能混用價格',REFERENCE_RESET:'價格基準曾改變',COMPARABLE_HISTORY_BELOW_60:'可比較歷史未達60個交易日',QUOTE_PENDING:'官方行情待核對',REPORT_PENDING:'官方歷史待核對',ACTION_PENDING:'除權息資料待核對',ARCHIVE_NOT_READY:'官方歷史尚未完成',ARCHIVE_HASH_MISMATCH:'官方日線指紋不符',ARCHIVE_IDENTITY_MISMATCH:'官方日線身分不符',LONG_HISTORY_RECORD_PENDING:'長歷史資料待核對',COMPARABLE_BARS_PENDING:'連續可比較日線待核對',INDEX_DATA_PENDING:'大盤資料待核對',INDEX_CALENDAR_PENDING:'大盤交易日曆待核對',NOT_IN_BOUNDED_PILOT:'本次模型試行尚未涵蓋'};
const horizons=[1,3,5,20];
export async function sha256(text){return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,'0')).join('');}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function validDates(dates,date){return Array.isArray(dates)&&dates.length===20&&dates.every((d,i)=>iso(d)&&d>(i?dates[i-1]:date));}
function validRows(rows,dates){return Array.isArray(rows)&&rows.length===4&&rows.every((r,i)=>r?.horizon===horizons[i]&&r.date===dates[r.horizon-1]&&[r.p10,r.median,r.p90].every(positive)&&r.p10<=r.median&&r.median<=r.p90);}
// Independent same-window Kronos research: never modify the original dated TimesFM/Kronos ledgers.
const KRONOS_TOKENIZER_REVISION='0e0117387f39004a9016484a186a908917e22426',KRONOS_CODE_COMMIT='67b630e67f6a18c9e9be918d9b4337c960db1e9a';
const KRONOS_WEIGHTS='b082dfcbd8e8c142a725c8bbb99781802f38fec81210e13479effb32b3c3e020',TOKENIZER_WEIGHTS='59d85f6af76a2c3b8240ea06cb21db4213b4eeca053f246b23e29cf832fc6bee';
async function loadAlignedKronos(readText,f,parentReceipt,identity){
 try{
  if(f.lookback<63||f.lookback>160||!/^[a-f0-9]{8}$/.test(f.historySignature))return null;
  const symbol=f.symbol,expectedPath='data/timesfm-kronos/'+(symbol==='TAIEX'?'TAIEX.json':'stocks/'+symbol+'.json');
  const r=JSON.parse(await readText('data/timesfm-kronos/receipts/'+symbol+'.json'));
  if(r?.schema!=='shitou-timesfm-kronos-receipt-v1'||r.state!=='READY'||!identity(r)||r.timesfmSha256!==parentReceipt.sha256||r.path!==expectedPath||!hex(r.sha256))return null;
  const body=await readText(expectedPath);
  if(typeof body!=='string'||body.length>150000||await sha256(body)!==r.sha256)return null;
  const k=JSON.parse(body),e=k.execution;
  const cutoff=Date.parse(f.asOf+'T13:30:00+08:00'),beforeTarget=Date.parse(f.targetDates[0]+'T08:30:00+08:00');
  if(k.schema!=='shitou-timesfm-kronos-aligned-v1'||k.state!=='READY'||!identity(k)||
     k.timesfmSha256!==parentReceipt.sha256||k.historySignature!==f.historySignature||
     k.lookback!==f.lookback||k.inputStart!==f.inputStart||k.inputEnd!==f.inputEnd||k.sameWindow!==true||
     !same(k.targetDates,f.targetDates)||!validRows(k.horizons,f.targetDates)||
     k.model!=='NeoQuasar/Kronos-small'||k.revision!==KRONOS_REVISION||k.tokenizerRevision!==KRONOS_TOKENIZER_REVISION||k.codeCommit!==KRONOS_CODE_COMMIT||
     k.researchOnly!==true||k.performanceValidated!==false||k.tradeAllowed!==false||
     e?.backend!=='PYTORCH_KRONOS'||e.simulation!==false||e.completed!==true||e.sampleCount!==150||e.validSampleCount!==150||e.validCloseSampleCount!==undefined&&e.validCloseSampleCount!==150||
     e.distributionPolicy!=='ALL_ORIGINAL_POSITIVE_CLOSE_SAMPLES'||!Number.isInteger(e.validCandlePaths)||e.validCandlePaths<0||e.validCandlePaths>150||e.validCandlePathCount!==undefined&&e.validCandlePathCount!==e.validCandlePaths||!Number.isInteger(e.invalidOhlcCount)||e.invalidOhlcCount<0||e.invalidOhlcCount>3000||e.validCandlePaths<150-e.invalidOhlcCount||e.invalidOhlcCount>(150-e.validCandlePaths)*20||!positive(e.runtimeSeconds)||
     !hex(e.inputTensorSHA256)||!hex(e.rawSamplesSHA256)||e.modelWeightsSHA256!==KRONOS_WEIGHTS||e.tokenizerWeightsSHA256!==TOKENIZER_WEIGHTS||
     e.inputCutoff!==f.asOf+'T13:30:00+08:00'||!Number.isFinite(Date.parse(e.generatedAt))||Date.parse(e.generatedAt)<cutoff||Date.parse(e.generatedAt)>=beforeTarget)return null;
  return {...k,sha256:r.sha256,source:'ALIGNED_KRONOS_SUPPLEMENT'};
 }catch{return null;}
}
export async function loadTimesfmResearch(readText,context={}){
 try{
  const {symbol,market,asOf,close,snapshotHash,historyManifestHash,archiveSha256,targetDates}=context;
  if(typeof readText!=='function'||!iso(asOf)||!positive(close)||!(symbol==='TAIEX'&&market==='TWSE_INDEX'||/^\d{4}$/.test(symbol)&&['TWSE','TPEX'].includes(market))||![snapshotHash,historyManifestHash,archiveSha256].every(hex)||!validDates(targetDates,asOf))return pending('官方行情、日期或歷史資料尚未核對，暫不顯示第二模型。');
  const identity=x=>x?.symbol===symbol&&x.market===market&&x.asOf===asOf&&x.snapshotHash===snapshotHash&&x.historyManifestHash===historyManifestHash&&x.archiveSha256===archiveSha256;
  const receipt=JSON.parse(await readText(`data/timesfm/receipts/${symbol}.json`));
  if(receipt?.schema!=='shitou-timesfm-receipt-v1'||!identity(receipt))return pending('第二模型與本次官方行情證據不符，先不使用。');
  if(receipt.state!=='READY')return pending('第二模型暫不顯示：'+(reasonText[receipt.reason]||'本次未完成核對或歷史資料不足')+'。');
  const path=symbol==='TAIEX'?'TAIEX.json':`stocks/${symbol}.json`;
  if(![path,'data/timesfm/'+path].includes(receipt.path)||!hex(receipt.sha256))return pending('第二模型檔案證據不完整。');
  const body=await readText('data/timesfm/'+path);
  if(typeof body!=='string'||body.length>150000||await sha256(body)!==receipt.sha256)return pending('第二模型檔案尚未完整同步。');
  const f=JSON.parse(body),e=f.execution,m=f.model;
  if(f.schema!=='shitou-timesfm-research-v1'||f.state!=='READY'||!identity(f)||f.researchOnly!==true||f.performanceValidated!==false||f.tradeAllowed!==false||!Number.isInteger(f.lookback)||f.lookback<60||f.lookback>252||!iso(f.inputStart)||f.inputStart>=asOf||f.inputEnd!==asOf||f.close!==close||!validDates(f.targetDates,asOf)||!same(f.targetDates,targetDates)||!validRows(f.horizons,f.targetDates)||m?.id!==MODEL||m.revision!==REVISION||m.weightsSHA256!==WEIGHTS||m.packageVersion!=='2.0.2'||e?.schema!=='timesfm-execution-v1'||e.backend!=='PYTORCH_TIMESFM_2_5'||e.simulation!==false||e.completed!==true||!hex(e.inputSHA256)||!hex(e.outputSHA256)||e.modelWeightsSHA256!==m.weightsSHA256||!Number.isFinite(Date.parse(e.generatedAt)))return pending('第二模型版本、執行證據、視窗或預測數值未通過核對。');
  const k=f.kronos;const checkedKronos=k?.model==='NeoQuasar/Kronos-small'&&k.revision===KRONOS_REVISION&&/^[a-f0-9]{8}$/.test(f.historySignature)&&k.historySignature===f.historySignature&&hex(k.sha256)&&k.sameWindow===true&&k.lookback===f.lookback&&k.inputStart===f.inputStart&&k.inputEnd===f.inputEnd&&validRows(k.horizons,f.targetDates)?k:null;
  const aligned=checkedKronos??await loadAlignedKronos(readText,f,receipt,identity);
  return {...f,kronos:aligned,currentClose:close,artifactSha256:receipt.sha256};
 }catch{return pending('尚無同日第二模型資料，先看原本的走勢研究。');}
}
const direction=(value,close)=>value>close*1.003?'UP':value<close*.997?'DOWN':'FLAT';
export function compareTimesfm(timesfm,kronos){
 if(timesfm?.state!=='READY')return {state:'PENDING',reason:timesfm?.reason||'第二模型待核對',rows:[]};
 const exact=timesfm.kronos?.sameWindow===true;
 const independent=kronos?.state==='READY'&&kronos.code===timesfm.symbol&&kronos.date===timesfm.asOf&&validRows(kronos.rows,timesfm.targetDates);
 const rows=timesfm.horizons.map((r,i)=>{const km=exact?timesfm.kronos.horizons[i].median:independent?kronos.rows[i].median:null;let label=null;if(exact){const a=direction(r.median,timesfm.currentClose),b=direction(km,timesfm.currentClose);label=a!==b?'方向不一致':a==='UP'?'同向偏多':a==='DOWN'?'同向偏弱':'同向近持平';}return {...r,kronosMedian:km,direction:label};});
 return {state:exact?'COMPARABLE':'INDEPENDENT',reason:exact?'兩模型使用同一段已核對交易日，可比較收盤價估計；一致也不是勝率。':independent?'原模型與第二模型使用的歷史區間不同或尚未核對相同；分開看估計，不判定多空一致。':'原模型尚未核對相同歷史區間；只顯示第二模型，不判定多空一致。',rows,researchOnly:true,performanceValidated:false,tradeAllowed:false};
}
