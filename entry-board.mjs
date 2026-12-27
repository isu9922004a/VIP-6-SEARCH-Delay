import {verifiedPriceRelease} from './price-window.mjs';
import {loadVerifiedLiquidity} from './strategy-liquidity-v957.mjs';
import {latestRiskSession} from './market-risk-snapshot-v934.mjs';

// Both clients bind the market, official calendar and admission file to the same close.
export async function loadEntryBoard(readText,now=new Date(),{diagnosticCode}={}){
  const [indexText,marketText]=await Promise.all(['data/index/TAIEX.json','data/market/latest.json'].map(readText));
  const index=JSON.parse(indexText),market=JSON.parse(marketText);
  const date=latestRiskSession(index.tradingCalendar,now);
  const {generatedAt,contentSha256,note,exclusionStatus,...core}=market;
  if(!date || index.symbol!=='TAIEX'||index.completed!==true||index.tradingCalendar?.verified!==true||
     index.closeDate!==date||market.tradeDateIso!==date) throw Error('SESSION');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(core)));
  if([...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('')!==contentSha256) throw Error('MARKET');
  const admission=await loadVerifiedLiquidity({market,date,readText});
  if(!admission)throw Error('LIQUIDITY');
  const release=await verifiedPriceRelease(readText,{date,snapshotHash:contentSha256,historyManifestHash:admission.historyManifestHash});
  if(!release)throw Error('GUARD');
  return {...buildEntryBoard(market,admission,release,{diagnosticCode}),snapshotHash:contentSha256,historyManifestHash:admission.historyManifestHash};
}

// Display-only explanation for one requested Bot stock. Both artifacts must
// already be verified by loadEntryBoard; never infer an event from state alone.
function priceDiagnostic(q,r,e,release,admission){
  if(!r.swing.pass)return null; // retain the exact existing liquidity reason
  if(!e||r.code!==q.code||r.market!==q.market||e.market!==q.market||
     !/^[a-f0-9]{64}$/.test(r.historySha256??'')||e.sha256!==r.historySha256||
     release.date!==admission.date||release.snapshotHash!==admission.snapshotHash||
     release.historyManifestHash!==admission.historyManifestHash)return null;
  if(e.state==='EX_RIGHTS'){
    const days=release.dates;
    if(!Array.isArray(days)||days.length!==26||days.at(-1)!==release.date)return null;
    const event=release.sources?.[q.market]?.flatMap(x=>x.rows)
      .filter(([d,c])=>c===q.code&&days.includes(d)).map(([d])=>d).sort().at(-1);
    if(!event)return null;
    const elapsed=days.filter(d=>d>event).length;
    return {reason:'近期曾除權息，價格基準不同',
      note:event.slice(5).replace('-','/')+' 曾除權息，之後已過 '+elapsed+' 個交易日（系統需核對最近 26 個交易日價格基準一致）。成交量門檻已通過。不是查不到今日行情，而是不能直接比較除權息前後的價格。'};
  }
  const reasons={
    HISTORY:'最近 26 個交易日的連續價格資料不足',
    REFERENCE:'官方交易參考價資料不足，還不能確認前後價格基準一致',
    RESET:'官方交易參考價與前一交易日收盤不同，價格基準仍待核對',
    QUOTE:'逐日行情尚未與官方資料核對一致',
    EX_PENDING:'官方除權息紀錄尚待核對，還不能確認價格基準一致'
  };
  const reason=reasons[e.state]??(e.state==='ALIGNED'&&e.sameVolume!==true?'近期成交股數尚未核對一致':
    e.state==='ALIGNED'?'原試算所需的價格、成交量或風控資料仍待核對':null);
  return reason?{reason}:null;
}

export function buildEntryBoard(market,admission,release,{diagnosticCode}={}){
  const sectors=new Map(), totals={checked:0,breakout:0,clean:0,watch:0,rejected:0};
  const exRights=new Set();
  for(const [board,receipts] of Object.entries(release.sources||{}))
    for(const receipt of receipts)for(const [,code] of receipt.rows)exRights.add(board+':'+code);
  const rows=market.rows.map(q=>{
    const r=admission.records[q.code], e=release.records[q.code];
    const g=e?.market===q.market&&e.state==='ALIGNED'&&e.sha256===r.historySha256&&e.sameVolume===true?e.entryGuard:null;
    const sector=q.industryName||q.industry||'未分類';
    const item={code:q.code,name:q.name,close:q.close,pct:q.pct,sector,market:q.market,
      turnover:q.officialTradeValue,archiveSha256:r.historySha256??null,guard:null,reason:r.swing.reasons.join('、')||'價格或成交股數待核對'};
    // Some liquidity records have no individual history hash. Both releases
    // are already tied to the same manifest; reject any conflicting evidence.
    const atr=e?.atr14??e?.entryGuard?.atr14;
    if(e?.state==='ALIGNED'&&e.market===q.market&&(!r.historySha256||e.sha256===r.historySha256)&&
       !exRights.has(q.market+':'+q.code)&&Number.isFinite(atr)&&atr>0&&
       (e.entryGuard?.atr14==null||atr===e.entryGuard.atr14))item.atr14=atr;
    if(!r.swing.pass||!g||g.close!==q.close||g.high!==q.high||!(g.priorHigh>0)||
       g.breakout!==(q.close>g.priorHigh)||typeof g.watch!=='boolean'||!Array.isArray(g.reasons)||
       g.watch!==(g.reasons.length>0)||![g.wick,g.position,g.volumeRatio].every(Number.isFinite)){
      if(q.code===diagnosticCode){
        const diagnostic=priceDiagnostic(q,r,e,release,admission);
        if(diagnostic)item.priceDiagnostic=diagnostic;
      }
      return item;
    }
    const {atr14,atrPct,...guard}=g;
    item.guard=guard;
    if(item.atr14){
      guard.atr14=item.atr14;
      guard.atrPct=Number.isFinite(atrPct)&&atrPct>0?atrPct:Math.round(item.atr14/q.close*1e6)/1e4;
    }
    item.rejected=!g.breakout && q.high>=g.priorHigh;
    item.clean=g.breakout&&!g.watch;
    item.reason=g.reasons.join('、')||(g.breakout?'收盤突破，等回測':'尚未突破前高');
    totals.checked++;
    if(g.breakout)totals.breakout++;
    if(g.watch)totals.watch++;
    if(item.rejected)totals.rejected++;
    if(item.clean)totals.clean++;
    const s=sectors.get(sector)??{sector,checked:0,clean:0,watch:0,breakout:0};
    s.checked++;if(item.clean)s.clean++;if(g.watch)s.watch++;if(g.breakout)s.breakout++;
    sectors.set(sector,s);
    return item;
  }).sort((a,b)=>(b.turnover||0)-(a.turnover||0)||a.code.localeCompare(b.code));
  const groups=[...sectors.values()].sort((a,b)=>b.clean-a.clean||b.breakout-a.breakout||b.checked-a.checked||a.sector.localeCompare(b.sector));
  return {date:admission.date,rows,groups,totals,restrictionReady:market.exclusionStatus?.ready===true && market.exclusionStatus.date===admission.date};
}
export const price=n=>Number.isFinite(n)?Number(n.toFixed(2)).toString():'—';
export const gapLabel=n=>(n>0?'+':'')+n.toFixed(2)+'%';
