import {filterNativeRankLiquidity} from './strategy-liquidity-v957.mjs';
// Browse the same-day published fifth-strategy archive without re-running the
// historical per-stock scan. This never computes or changes strategy signals.
import {mountRankingImages} from './strategy-ranking-image-v943.mjs';
import * as contract from './strategy-low-base-archive-v929.js';
import {createStockDetailLink} from './stock-jump-v940.mjs';

export function validateLowBaseQuick(rank,bundle){
 const meta=bundle?.meta,date=meta?.completedTradeDate,history=meta?.historyManifestFingerprint;
 if(!meta?.marketCoverageReady||meta.source!=='VERIFIED_OFFICIAL_ARCHIVE'||!meta.quoteSourcesReady?.twse||!meta.quoteSourcesReady?.tpex||
    !/^[a-f0-9]{64}$/.test(history||'')||bundle.map?.size!==bundle.snapshotRows||rank?.total!==bundle.snapshotRows||rank.marketCoverageReady!==true)return null;
 const validator=contract.default||globalThis.ShitouLowBaseArchiveV929;
 if(!validator?.validate(rank,{date,snapshotHash:meta.snapshotContentSha256,historyManifestHash:history}).ok)return null;
 if(rank.candidates.some(c=>{
   const q=bundle.map.get(c.code);
   return !q||q.quoteDate!==date||q.close!==c.close||q.volume!==c.volume;
 }))return null;
 return rank;
}

export async function loadLowBaseQuick({base,loadBundle,signal,fetcher=fetch}){
 const [bundle,response]=await Promise.all([
   loadBundle({verifiedScan:true,bind:false,signal}),
   fetcher(new URL('data/low-base-breakout/latest.json',base),{cache:'no-store',signal})
 ]);
 if(!response.ok)return null;
 return filterNativeRankLiquidity(validateLowBaseQuick(await response.json(),bundle),bundle.liquidityV957);
}

const format=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
export function paintLowBaseQuick(document,host,rank){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const section=el('section');section.dataset.lowBaseQuick=rank.complete?'full':'partial';
 section.append(el('h3',rank.date+'｜盤後快速榜單'));
 const state=el('p',rank.complete?'完整市場已核驗｜符合 '+rank.counts.PASS+' 檔':
    '非完整市場排名｜已核驗 '+format.format(rank.total-rank.unavailable)+' 檔｜資料待核對 '+format.format(rank.unavailable)+' 檔｜符合 '+rank.counts.PASS+' 檔');
 state.setAttribute('role','status');section.append(state);
 if(!rank.candidates.length)section.append(el('p',rank.zeroConfirmed?'全市場核驗完成，沒有符合條件的股票。':'已核驗範圍沒有候選，不代表全市場零入選。'));
 const list=rows=>{
  const ol=el('ol');
  for(const row of rows){
   const item=el('li'),detail=el('details');
   detail.append(el('summary',row.code+' '+row.name+'｜'+format.format(row.close)+' 元｜'+format.format(row.volumeRatioPrev)+' 倍'),
    el('p','官方成交 '+format.format(row.amount/1e8)+' 億元｜今日／昨日 20MA：'+format.format(row.ma20)+'／'+format.format(row.ma20Prev)),
    createStockDetailLink(document,row.code));
   item.append(detail);ol.append(item);
  }
  return ol;
 };
 if(rank.candidates.length){
  section.append(el('h4','TOP 8'),list(rank.candidates.slice(0,rank.top8.length)));
  const all=el('details');
  all.append(el('summary','完整已核驗候選名單（'+rank.candidates.length+'）'),list(rank.candidates));section.append(all);
 }
 section.append(el('p','「強制重掃」可逐檔補核、匯出完整紀錄及產生圖片。'));
 host.replaceChildren(section);
 mountRankingImages(section,5,rank,{archive:true});
 return section;
}
