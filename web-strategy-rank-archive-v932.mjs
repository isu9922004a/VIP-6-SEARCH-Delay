import {createIndexedStrategyScanCache} from './strategy-scan-cache-v932.mjs';
import {RULE_VERSION} from './nextday-daytrade-v1.mjs';
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const hashPattern = /^[a-f0-9]{64}$/;
const codePattern = /^\d{4,6}$/;
const rowFields = ['code', 'name', 'close', 'date'];

export const webStrategyNames = Object.freeze({1:'主動式主升',2:'隔日做多現股當沖',3:'強勢飆股',4:'主力生命線成本',5:'帶量突破20日均線',6:'強化 MACD+'});
export const webStrategyRules = Object.freeze({1:'MAIN-V9.31',2:RULE_VERSION,3:'STRONG-V47',4:'MAIN_FORCE_LIFELINE_COST_V1',5:'V9.30-THREE-GATE',6:'V9.23'});

export function webStrategyArchiveDigest(manifest, {strategy,date,version,snapshotHash,historyManifestHash}) {
  if (manifest?.schema !== 'WEB_STRATEGY_RANK_MANIFEST_V1' || manifest.date !== date || manifest.version !== version ||
      manifest.snapshotHash !== snapshotHash || manifest.historyManifestHash !== historyManifestHash ||
      !Object.keys(webStrategyNames).every(id=>hashPattern.test(manifest.ranks?.[id]||''))) return null;
  return manifest.ranks[strategy]||null;
}

// Read-only receipt for a single independently replayed strategy. Never use it
// to certify a complete six-strategy archive or authorize scheduled delivery.
export function independentWebRankDigest(receipt, {strategy,date,version,snapshotHash,historyManifestHash}) {
  return (strategy === 1 || strategy === 3 || strategy === 4) &&
    receipt?.schema === 'WEB_STRATEGY_SINGLE_RECEIPT_V1' && receipt.strategy === strategy &&
    receipt.date === date && receipt.version === version &&
    receipt.snapshotHash === snapshotHash && receipt.historyManifestHash === historyManifestHash &&
    hashPattern.test(receipt.sha256||'') ? receipt.sha256 : null;
}

// A display-only receipt identifies one finished scan, not an all-strategy
// archive. Telegram never reads these paths or enables this validation mode.
export const partialDisplayStrategies = Object.freeze([1,3,4]);
export function partialDisplayDigest(receipt,{strategy,date,version,snapshotHash,historyManifestHash}) {
 return partialDisplayStrategies.includes(strategy)&&receipt?.schema==='WEB_STRATEGY_DISPLAY_RECEIPT_V1'&&
   receipt.strategy===strategy&&receipt.date===date&&receipt.version===version&&
   receipt.snapshotHash===snapshotHash&&receipt.historyManifestHash===historyManifestHash&&
   hashPattern.test(receipt.sha256||'')?receipt.sha256:null;
}

const number = (value) => value.toLocaleString('zh-TW',{maximumFractionDigits:2});
export function webStrategyRowText(row, strategy) {
  const label = row.code+' '+row.name+'｜'+number(row.close)+' 元';
  if (strategy === 4 && Number.isFinite(row.score) && Number.isFinite(row.distancePct)) return label+'｜'+row.grade+' 級 '+number(row.score)+' 分｜距生命線 '+number(row.distancePct)+'%';
  if (strategy === 5) return label+'｜量比 '+number(row.volumeRatioPrev)+' 倍｜成交金額 '+number(row.tradeValue/1e8)+' 億';
  if (strategy === 6) return label+'｜'+number(row.score)+' 分';
  return label;
}

const secondaryRules = {
  4: {
    accept: row => ['A','B'].includes(row.grade) && Number.isFinite(row.score) && row.score >= 0 && row.score <= 100 &&
      Number.isFinite(row.distancePct) && row.distancePct >= 0 && row.distancePct <= 6,
    order: (a,b) => b.score-a.score || a.distancePct-b.distancePct || a.code.localeCompare(b.code)
  },
  5: {
    accept: row => [row.volumeRatioPrev,row.tradeValue,row.ma20,row.ma20Prev,row.closePrev].every(Number.isFinite) &&
      row.volumeRatioPrev > 2 && row.tradeValue > 500000000 && row.close > row.ma20 && row.closePrev <= row.ma20Prev,
    order: (a,b) => b.volumeRatioPrev-a.volumeRatioPrev || b.tradeValue-a.tradeValue || a.code.localeCompare(b.code)
  },
  6: {
    accept: row => Number.isFinite(row.score),
    order: (a,b) => b.score-a.score || a.code.localeCompare(b.code,'en')
  }
};

export function validateWebStrategyRank(archive, {strategy, date, universe, snapshotHash, historyManifestHash, version} = {}, {displayOnly=false} = {}) {
  const r = archive;
  const coverage = r?.coverage;
  const nativeUniverse = strategy === 6 ? r?.total : universe;
  const count = (value) => Number.isSafeInteger(value) && value >= 0 && value <= nativeUniverse;
  if (!Number.isInteger(strategy) || !Object.hasOwn(webStrategyNames,strategy) || !datePattern.test(date || '') || !Number.isSafeInteger(universe) || universe <= 0 ||
      !hashPattern.test(snapshotHash || '') || !hashPattern.test(historyManifestHash || '') ||
      r?.schema !== 'WEB_STRATEGY_RANK_ARCHIVE_V1' || r.strategy !== strategy || r.date !== date ||
      (strategy === 6 ? !Number.isSafeInteger(nativeUniverse) || nativeUniverse < universe || r.officialUniverse !== universe : r.total !== universe) ||
      r.snapshotHash !== snapshotHash || r.historyManifestHash !== historyManifestHash || r.auditMode !== 'production' ||
      !/^V9\.\d+$/.test(r.testedVersion || '') || (version && r.testedVersion !== version) || typeof r.complete !== 'boolean' ||
      ![r.scanned,r.planned,r.deferred,r.unavailable,r.formal,coverage?.data,coverage?.failed,coverage?.pending,coverage?.deferred,coverage?.unparsed].every(count) ||
      r.scanned !== r.planned || r.deferred !== 0 || coverage.pending !== 0 || coverage.deferred !== r.deferred ||
      r.unavailable !== coverage.data + coverage.failed + coverage.pending + coverage.deferred || r.formal + r.unavailable > r.planned ||
      (r.complete && (r.unavailable !== 0 || coverage.unparsed !== 0)) ||
      !Array.isArray(r.rows) || r.rows.length !== r.formal || !Array.isArray(r.observations) ||
      r.rows.length + r.observations.length > r.planned || !Array.isArray(r.top8) || r.top8.length !== Math.min(8, r.formal)) return false;

  // The newer archives identify the rule and release. Keep the original
  // first three V1 readers compatible with existing official receipts.
  if ((strategy === 2 || strategy >= 4 || r.ruleVersion !== undefined) &&
      (r.ruleVersion !== webStrategyRules[strategy] || r.strategyName !== webStrategyNames[strategy] ||
       !Number.isFinite(Date.parse(r.generatedAt)))) return false;
  if (strategy >= 4 && (r.planned !== nativeUniverse || ((!displayOnly || strategy !== 4) && r.coverage.failed !== 0) || r.coverage.unparsed !== 0)) return false;

  const seen = new Set();
  for (const row of [...r.rows, ...r.observations]) {
    if (typeof row?.code !== 'string' || !codePattern.test(row.code) || seen.has(row.code) ||
        typeof row.name !== 'string' || !row.name.trim() || !Number.isFinite(row.close) || row.close <= 0 ||
        String(row.date || '').replaceAll('-', '') !== date.replaceAll('-', '')) return false;
    seen.add(row.code);
  }
  const rules = secondaryRules[strategy];
  if (rules && !r.rows.every((row,i)=>rules.accept(row) && (!i || rules.order(r.rows[i-1],row) <= 0))) return false;
  return r.top8.every((row, index) => {
    const original=r.rows[index];
    const fields=rules ? Object.keys(original) : rowFields;
    return fields.every(key=>row?.[key]===original[key]);
  });
}


// The broad universe completed its initial screen; deep verification counts
// only the planned queue. Cap unavailable rows in absolute and broad-universe
// terms, and also require a useful majority of the strategy's deep queue.
export function partialDisplayCoverage(rank,identity,marketRows){
 const c=rank?.coverage;
 if(!partialDisplayStrategies.includes(identity?.strategy)||rank?.complete!==false||
    !validateWebStrategyRank(rank,identity,{displayOnly:true})||
    rank.unavailable<1||rank.unavailable>20||rank.unavailable*100>rank.total*2||
    rank.unavailable*10>rank.planned||c.unparsed!==0||
    (rank.strategy===1&&c.countsBalanced!==true)||
    (rank.strategy===3&&c.verified!==rank.scanned-rank.unavailable)||
    !Array.isArray(marketRows)||marketRows.length!==identity.universe)return null;
 const quotes=new Map(marketRows.map(row=>[String(row?.code),row]));
 if(quotes.size!==identity.universe||quotes.has('undefined'))return null;
 // All candidates must be independently identifiable in this session's
 // official quotes before a partially covered ranking can be visible.
 for(const row of rank.rows){
   const quote=quotes.get(row.code);
   if(!quote||quote.close!==row.close||String(quote.quoteDate||'').replaceAll('-','')!==rank.date.replaceAll('-',''))return null;
 }
 return {universe:rank.total,initial:rank.planned,deep:rank.scanned-rank.unavailable,skipped:rank.unavailable,qualified:rank.formal};
}

// V9.34 changes only presentation. The unchanged engines can replay a matching
// V9.33 receipt while the producer starts stamping new archives V9.34.
export function archiveVersionForUi(ui,archive){
  return typeof archive==='string'&&(archive===ui||(ui==='V9.34'&&archive==='V9.33'))?archive:null;
}

const pendingReads=new Map();
export async function readVerifiedWebRank({identity,receipt,digest,readRaw,indexedDB=globalThis.indexedDB,displayMarketRows}){
  if(!hashPattern.test(receipt||''))throw Error('正式榜單指紋未核驗');
  const {date,strategy,version,snapshotHash,historyManifestHash}=identity;
  const key={date,strategy,ruleVersion:webStrategyRules[strategy],scope:displayMarketRows?'partial-display-archive':'published-archive',
    snapshotVersion:[version,snapshotHash,historyManifestHash,receipt].join(':'),params:{}};
  const handle=JSON.stringify(key);
  if(pendingReads.has(handle))return pendingReads.get(handle);
  const job=(async()=>{
    const cache=indexedDB?createIndexedStrategyScanCache(indexedDB):null;
    const saved=(await cache?.read(key))?.result?.raw;
    const verified=async raw=>{
      if(typeof raw!=='string'||await digest(raw)!==receipt)return null;
      try{const parsed=JSON.parse(raw);return (displayMarketRows?partialDisplayCoverage(parsed,identity,displayMarketRows):validateWebStrategyRank(parsed,identity))?parsed:null;}catch{return null;}
    };
    const cached=await verified(saved);
    if(cached)return {rank:cached,cacheHit:true};
    const raw=await readRaw(),rank=await verified(raw);
    if(!rank)throw Error('正式榜單指紋或資料合約不符');
    await cache?.write(key,{status:rank.complete?'complete':'partial-finalized',verified:true,result:{raw}});
    return {rank,cacheHit:false};
  })();
  pendingReads.set(handle,job);
  try{return await job;}finally{pendingReads.delete(handle);}
}
