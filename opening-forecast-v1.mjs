// Informational opening forecast only. No scoring, entry admission or order decisions.
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const pos=x=>Number.isFinite(x)&&x>0, code=x=>typeof x==='string'&&/^\d{4}$/.test(x);
const MODEL='amazon/chronos-3-mini', REV='beab35ff4ac40b6a0c1c814cc2911c87af64cc2f',WEIGHTS='dc42c2b3f18cfac3838af76fc325a54a88ddf44b170268a80f719b133504ca4c';
export const openingSha=async t=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(n=>n.toString(16).padStart(2,'0')).join('');
const validStats=v=>v&&Number.isInteger(v.examples)&&v.examples>0&&Number.isInteger(v.stocks)&&v.stocks>0&&Number.isInteger(v.dates)&&v.dates>0&&v.dates<=v.examples&&[v.maeGapPct,v.flatMaeGapPct,v.medianMaeGapPct].every(x=>Number.isFinite(x)&&x>=0)&&Number.isFinite(v.intervalHitRate)&&v.intervalHitRate>=0&&v.intervalHitRate<=1&&v.independentProspective===false;
const modelOk=m=>m?.id===MODEL&&m.revision===REV&&m.weightsSHA256===WEIGHTS&&m.target==='OPEN_GAP_PCT'&&m.simulation===false;
export function validOpeningRecord(r,c){
 return r?.symbol===c.symbol&&r.market===c.market&&r.close===c.close&&pos(c.close)&&r.archiveSha256===c.archiveSha256&&hex(r.archiveSha256)&&
 Number.isInteger(r.verifiedSessions)&&r.verifiedSessions>=60&&r.verifiedSessions<=160&&hex(r.inputHash)&&hex(r.outputHash)&&
 [r.p10,r.median,r.p90].every(pos)&&r.p10<=r.median&&r.median<=r.p90&&Number.isFinite(r.gapPct)&&Math.abs((r.median/r.close-1)*100-r.gapPct)<1e-6;
}
const pending=reason=>({state:'PENDING',reason});
export async function loadOpeningForecast(readText,c,now=new Date()){
 if(!code(c?.symbol))return pending('NOT_STOCK');
 try{
  const m=JSON.parse(await readText('data/opening-forecast/manifest.json'));
  if(m.schema!=='OPENING_FORECAST_MANIFEST_V1'||m.asOf!==c.asOf||!iso(m.asOf)||m.target!==c.targetDates?.[0]||!iso(m.target)||m.target<=m.asOf||
    m.snapshotHash!==c.snapshotHash||m.historyManifestHash!==c.historyManifestHash||!hex(m.snapshotHash)||!hex(m.historyManifestHash)||
    !modelOk(m.model)||!validStats(m.validation)||m.researchOnly!==true||m.tradeAllowed!==false||
    !Number.isFinite(Date.parse(m.generatedAt))||Date.parse(m.generatedAt)>=Date.parse(m.target+'T08:30:00+08:00')||
    Date.parse(m.generatedAt)<Date.parse(m.asOf+'T13:30:00+08:00')||Date.parse(m.generatedAt)>Number(now))return pending('SOURCE_PENDING');
  const ref=m.shards?.[c.symbol.slice(0,2)];
  if(!ref)return pending('HISTORY_OR_LIQUIDITY');
  if(!hex(ref.sha256)||ref.path!=='data/opening-forecast/shards/'+c.symbol.slice(0,2)+'.json')return pending('SOURCE_PENDING');
  const t=await readText(ref.path);if(await openingSha(t)!==ref.sha256)return pending('SOURCE_PENDING');
  const s=JSON.parse(t);
  if(s.schema!=='OPENING_FORECAST_SHARD_V1'||s.asOf!==m.asOf||s.target!==m.target||s.snapshotHash!==m.snapshotHash||s.historyManifestHash!==m.historyManifestHash)return pending('SOURCE_PENDING');
  const r=s.records?.[c.symbol];
  if(!r)return pending('HISTORY_OR_LIQUIDITY');
  if(!validOpeningRecord(r,c))return pending('SOURCE_PENDING');
  return {state:'READY',...r,asOf:m.asOf,target:m.target,validation:m.validation,
   expired:Number(now)>=Date.parse(m.target+'T08:30:00+08:00')};
 }catch{return pending('SOURCE_PENDING');}
}
// Bind the entry card to the same official calendar and sealed archive as the
// existing board. No new market data; the caller must have verified price/identity.
export async function openingContext(readText,{symbol,market,asOf,close,snapshotHash,historyManifestHash,archiveSha256}){
 const [ht,ct]=await Promise.all(['data/research/manifest.json','data/kronos/calendar.json'].map(readText));
 const h=JSON.parse(ht),cal=JSON.parse(ct),e=h.stocks?.[symbol];
 if(h.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||h.verified!==true||h.date!==asOf||h.snapshotContentSha256!==snapshotHash||
  await openingSha(ht)!==historyManifestHash||e?.code!==symbol||e.market!==market||e.ready!==true||e.sha256!==archiveSha256||
  cal.verified!==true||cal.historicalSnapshotHash!==snapshotHash||!hex(cal.sourceSha256)||!Array.isArray(cal.dates)||!cal.dates.includes(asOf)||cal.dates.some((d,i)=>!iso(d)||i&&d<=cal.dates[i-1]))return null;
 return {symbol,market,asOf,close,snapshotHash,historyManifestHash,archiveSha256,targetDates:cal.dates.filter(d=>d>asOf)};
}
const fmt=x=>Number(x.toFixed(2)).toLocaleString('zh-TW');
function ceilStockTick(v){const step=v<10?.01:v<50?.05:v<100?.1:v<500?.5:v<1000?1:5;return Math.ceil(v/step-1e-8)*step;}
export function openingForecastLines(v){
 if(v?.state!=='READY')return ['AI 預估開盤價：暫不列價，資料或模型核驗未完成（不沿用舊資料）。'];
 const s=v.validation,better=s.maeGapPct<s.flatMaeGapPct&&s.maeGapPct<s.medianMaeGapPct;
 return [
  (v.expired?'今天沒有可用的新開盤預測；以下僅為歷史估計，非即時行情，不作進場參考｜':'下一交易日｜')+v.target,
  'AI 預估開盤約 '+fmt(v.median)+' 元；可能範圍 '+fmt(v.p10)+'～'+fmt(v.p90)+' 元（不是收盤預測）。',
  '單純用前次收盤估計：'+fmt(v.close)+' 元。',
  '歷史測試 '+s.stocks+' 檔／'+s.dates+' 日／'+s.examples+' 筆：AI平均誤差 '+s.maeGapPct.toFixed(3)+'%，昨收基準 '+s.flatMaeGapPct.toFixed(3)+'%。'+(better?'這段歷史測試較低，仍未有長期獨立驗證。':'AI 尚未優於簡單基準，不可用預測價直接進場。'),
  '實際開盤仍可能超出區間；若次日除權息或價格基準調整，本預測不適用。'];
}
export function openingPlanLines(row){
 const g=row?.guard;
 if(!g||!pos(g.close)||!pos(g.priorHigh))return ['目前：原資料或風控待核對，先不買，不列進場或停損價。'];
 const lines=['目前：先別在開盤直接買。',g.breakout?'觀察：等回測 '+fmt(g.priorHigh)+' 元附近、收盤守穩，成交量及原風控也要符合。':'觀察：等收盤高於 '+fmt(g.priorHigh)+' 元，成交量也要跟上，再核對原風控；盤中碰到不算。',
  '不追價：開盤達 '+fmt(ceilStockTick(g.close*1.03))+' 元（原3%門檻 '+fmt(g.close*1.03)+' 元）先等拉回。'];
 if(g.breakout)lines.push('若開盤低於 '+fmt(g.priorHigh)+' 元，原突破失守警戒，先等重新站回。');
 if(g.failedDefense)lines.push('近期突破曾失守，不能用一次反彈確認轉強。');
 lines.push('停損：沿用個股報告原結構防守參考；此卡不另造停損價。');
 return lines;
}
