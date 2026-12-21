import {filterNativeRankLiquidity} from './strategy-liquidity-v957.mjs';
// Presentation only: use the published fourth-strategy archive, never rescore.
import {mountRankingImages} from './strategy-ranking-image-v943.mjs';
import {createStockDetailLink,validStockCode} from './stock-jump-v940.mjs';
const hex=/^[0-9a-f]{64}$/;
const fields=['code','name','close','score','grade','distancePct'];
const count=n=>Number.isSafeInteger(n)&&n>=0;
const numeric=n=>typeof n==='number'&&Number.isFinite(n);
export function verifyMainForceQuick(rank,bundle){
 const m=bundle?.meta,n=bundle?.snapshotRows;
 if(m?.source!=='VERIFIED_OFFICIAL_ARCHIVE'||m.marketCoverageReady!==true||m.quoteSourcesReady?.twse!==true||m.quoteSourcesReady?.tpex!==true||
    !hex.test(m.snapshotContentSha256||'')||!hex.test(m.historyManifestFingerprint||'')||!count(n)||n===0||bundle.map?.size!==n||
    rank?.schema!=='MAIN_FORCE_LIFELINE_RANK_ARCHIVE_V1'||rank.strategy!=='MAIN_FORCE_LIFELINE_COST_V1'||
    !/^\d{4}-\d{2}-\d{2}$/.test(rank.date||'')||rank.date!==m.completedTradeDate||rank.snapshotHash!==m.snapshotContentSha256||
    rank.historyManifestHash!==m.historyManifestFingerprint||rank.total!==n||!count(rank.formal)||!count(rank.unavailable)||
    rank.formal+rank.unavailable>n||rank.complete!==(rank.unavailable===0)||!Array.isArray(rank.candidates)||
    rank.candidates.length!==rank.formal||!Array.isArray(rank.top8)||rank.top8.length!==Math.min(8,rank.formal))return null;
 const seen=new Set();
 for(const [i,row] of rank.candidates.entries()){
  if(!validStockCode(row?.code)||seen.has(row.code)||typeof row.name!=='string'||!row.name.trim()||!numeric(row.close)||row.close<=0||
     !numeric(row.score)||row.score<0||row.score>100||!['A','B'].includes(row.grade)||!numeric(row.distancePct))return null;
  const q=bundle.map.get(row.code);
  if(q?.quoteDate!==rank.date||q.close!==row.close||(i<rank.top8.length&&!fields.every(key=>rank.top8[i]?.[key]===row[key])))return null;
  seen.add(row.code);
 }
 return rank;
}
export async function loadMainForceQuick({base,loadBundle,signal,fetcher=fetch}){
 const [bundle,res]=await Promise.all([loadBundle({verifiedScan:true,bind:false,signal}),
  fetcher(new URL('data/main-force-lifeline/latest.json',base),{cache:'no-store',signal})]);
 return res.ok?filterNativeRankLiquidity(verifyMainForceQuick(await res.json(),bundle),bundle.liquidityV957):null;
}
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
export function paintMainForceQuick(doc,host,rank){
 const el=(tag,value)=>{const n=doc.createElement(tag);if(value)n.textContent=value;return n;};
 const section=el('section');section.dataset.mainForceQuick=rank.complete?'full':'partial';
 section.append(el('h3','主力生命線成本｜盤後快速榜單'),el('p',
  (rank.complete?'完整市場已核驗':'非完整市場排名')+'｜已核驗 '+fmt.format(rank.total-rank.unavailable)+' 檔｜資料待核對 '+fmt.format(rank.unavailable)+' 檔｜符合 '+fmt.format(rank.formal)+' 檔'));
 const list=rows=>{
  const ol=el('ol');
  for(const row of rows){
   const li=el('li');li.append(el('strong',row.code+' '+row.name+' '),el('span',fmt.format(row.close)+' 元｜'+row.grade+' 級 '+fmt.format(row.score)+' 分｜距生命線 '+fmt.format(row.distancePct)+'% '),createStockDetailLink(doc,row.code));ol.append(li);
  }
  return ol;
 };
 if(rank.top8.length){
  section.append(el('h4','TOP 8'),list(rank.top8));
  if(rank.candidates.length>rank.top8.length){const more=el('details');more.append(el('summary','全部已核驗候選（'+rank.formal+' 檔）'),list(rank.candidates));section.append(more);}
 }else section.append(el('p',rank.complete?'全市場已核驗，沒有符合條件的股票。':'已核驗範圍沒找到候選，不代表全市場零入選。'));
 section.append(el('p','要逐檔補核或產生完整研究圖片，請使用「強制重掃」。'));
 host.replaceChildren(section);
 mountRankingImages(section,4,rank,{archive:true});
}
