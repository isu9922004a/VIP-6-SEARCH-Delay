import {verifyLiquidityArtifact,filterRankLiquidity} from './strategy-liquidity-v957.mjs';
import {mountRankingImages} from './strategy-ranking-image-v943.mjs';
import {archiveVersionForUi,readVerifiedWebRank,webStrategyArchiveDigest,independentWebRankDigest,partialDisplayDigest,partialDisplayCoverage,partialDisplayStrategies,webStrategyRowText} from './web-strategy-rank-archive-v932.mjs';
import {buildRiskSnapshot,riskDisplayRows} from './market-risk-snapshot-v934.mjs';
import {postcloseVolume,paintVolumeCard,mountVolumeCard} from './volume-card-v938.mjs?v=V9.38-RISK1';
import {mountRiskNav} from './risk-nav-v938.mjs?v=V9.38-RISK1';
import {loadNextDayRank} from './nextday-daytrade-rank-v932.mjs?v=V9.51-MOBILE2';
import * as marketArchiveModule from './strategy-low-base-lifecycle-v929.js';
import {renderSelectionFunnel} from './stock-selection-funnel-v940.mjs';
import {createStockDetailLink} from './stock-jump-v940.mjs';
const marketArchiveChecks=new WeakMap();
function verifyPartialMarket(market,date) {
 if(!marketArchiveChecks.has(market)){
  const engine=marketArchiveModule.default||globalThis.ShitouLowBaseLifecycleV929;
  marketArchiveChecks.set(market,engine.verifyArchive(market,date).catch(()=>null));
 }
 return marketArchiveChecks.get(market);
}

const hashPattern=/^[a-f0-9]{64}$/;
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
const money=new Intl.NumberFormat('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
const num=x=>money.format(x);
const signed=x=>(x>0?'+':'')+num(x);
const point=x=>Number.isFinite(x)?num(x)+' 點':'尚未核驗';
const finite=x=>Number.isFinite(x)&&x>=0;
const ntd=x=>num(x/1e8)+' 億元';
export const selectors=['.momentum-shortcut','.daytrade-shortcut','#strongStockShortcut','#mainForceLifelinePanel','#lowBasePanel','#macdPlusShortcut'];
const nativeSources={4:['data/main-force-lifeline/latest.json','MAIN_FORCE_LIFELINE_RANK_ARCHIVE_V1'],5:['data/low-base-breakout/latest.json','LOW_BASE_BREAKOUT_ARCHIVE_V1']};

export async function digest(value){
 return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function marketSummary(history,checked,life,trident){
 if(!checked?.ok||!Array.isArray(checked.bars)||checked.bars.length<6||checked.timing?.expectedDate!==history?.closeDate||!datePattern.test(history.closeDate))return null;
 const rows=checked.bars,latest=rows.at(-1),previous=rows.at(-2);
 if(latest.date!==history.closeDate||latest.close!==history.close||!Number.isFinite(previous.close)||previous.close<=0)return null;
 const validVolume=history.volumeUnit==='shares'&&history.dailySeriesMeta?.volumeSource==='TWSE Official FMTQIK'&&rows.slice(-6).every(r=>finite(r.volume)&&r.volume>0)&&!life?.sourceVolumeAudit?.uncertain;
 const volumeAverage=validVolume?rows.slice(-6,-1).reduce((t,r)=>t+r.volume,0)/5:null;
 return {date:latest.date,close:latest.close,change:latest.close-previous.close,pct:(latest.close/previous.close-1)*100,
   volume:validVolume?latest.volume:null,volumeRatio:volumeAverage?latest.volume/volumeAverage:null,
   life:life?.sourceVerified===true&&life.referenceOnly!==true&&life.event?.lifeLinePrice>0?life.event.lifeLinePrice:null,
   pressure:trident?.pressure?.value,support:trident?.support?.value,preparatory:trident?.preparatory?.value};
}
export function marketFacts(facts,history,summary){
 if(facts?.schema!=='TELEGRAM_TWSE_MARKET_FACTS_V1'||facts.date!==summary.date||facts.scope!=='TWSE_STOCKS'||
    facts.close!==summary.close||facts.indexReceiptSha256!==history.sourceReceipt?.sha256||
    !hashPattern.test(facts.fmtqikSha256||'')||!hashPattern.test(facts.miIndexSha256||''))return null;
 const b=facts.breadth;
 if(!b||![b.up,b.down,b.flat].every(x=>Number.isSafeInteger(x)&&x>=0)||b.up+b.down+b.flat<800||!Number.isSafeInteger(facts.turnover)||facts.turnover<=0)return null;
 return {turnover:facts.turnover,up:b.up,down:b.down,flat:b.flat};
}
export function rankState(rank,display){
 if(rank?.complete===true&&rank.unavailable===0&&Number.isSafeInteger(rank.formal)&&rank.formal>=0&&Array.isArray(rank.top8))
   return {key:rank.formal?'verified':'empty',label:rank.formal?'已核驗｜'+rank.formal+' 檔候選':'已核驗｜當日零檔',archive:rank,rows:rank.top8,candidateCodes:(rank.rows||rank.top8).map(r=>String(r.code)),date:rank.date,generatedAt:rank.generatedAt};
 if(display){
   const integer=n=>n.toLocaleString('zh-TW');
   const label='初篩母體 '+integer(display.universe)+' 檔｜深入已核驗 '+integer(display.deep)+' 檔｜略過 '+integer(display.skipped)+' 檔資料未齊';
   return {key:'partial-verified',label,archive:rank,display,date:rank.date,generatedAt:rank.generatedAt,rows:rank.top8,
     candidateCodes:rank.rows.map(r=>String(r.code))};
 }
 if(rank?.complete===false&&Number.isSafeInteger(rank.unavailable)&&rank.unavailable>0)return {key:'partial',label:'資料不足｜'+rank.unavailable+' 檔待核對，完整榜單未發布',archive:rank?.coverage?rank:null,date:rank.date};
 return {key:'pending',label:'同日完整榜單尚未核驗'};
}
export function evidenceLines(row,strategy){
 const core={
  1:['列入主升段封存候選。','回到原策略看結構、量價與突破條件。'],
  2:['通過原隔日當沖條件。','查看原榜單的觸發、不追價上限與失效價。'],
  3:['列入強勢飆股封存候選。','回到原策略核對個股強勢條件；封存未提供逐檔觸發價。'],
  4:['距主力生命線 '+num(row.distancePct)+'%；'+row.grade+' 級 '+num(row.score)+' 分。','觀察能否續守原報告生命線。'],
  5:['收盤越過 20 日均線；量比 '+num(row.volumeRatioPrev)+' 倍、成交 '+ntd(row.tradeValue)+'。','觀察完成日 K 能否續守當日重算的 20 日均線。'],
  6:['原策略分數 '+num(row.score)+' 分。','查看原策略或個股報告的後續條件；分數不是實際勝率。']
 }[strategy];
 const detail=strategy===5?'後續完成日 K 跌回當日 20 日均線下，不能再視為仍守在突破關卡。':
   strategy===4?'完成日 K 失守原報告生命線，這項支撐觀察不再成立。':'此封存未提供逐檔失效價，不用收盤價或分數代替。';
 return [['為何入選',core[0]],['等待確認',core[1]],['何時失效',detail]];
}
export async function readDatedRank({strategy,market,date,version,readText,hash=digest,allowPartial=false,enforceLiquidity=false}){
 if(!datePattern.test(date)||market?.tradeDateIso!==date||market.marketCoverageReady!==true||
    !hashPattern.test(market.contentSha256||'')||!Array.isArray(market.rows)||!market.rows.length)return rankState(null);
 let liquidity=null;
 if(enforceLiquidity){
  try{
   const [text,history]=await Promise.all([readText('data/strategy-liquidity/latest.json'),readText('data/research/manifest.json')]);
   liquidity=await verifyLiquidityArtifact(JSON.parse(text),{market,date,historyManifestHash:await hash(history)});
   if(!liquidity)return rankState(null);
  }catch{return rankState(null);}
 }
 const view=rank=>enforceLiquidity?filterRankLiquidity(rank,liquidity,{daytrade:strategy===2,strategy}):rank;
 if(strategy===2){
   try{
     const readResult=typeof document==='undefined'?undefined:(await import('./nextday-daytrade-browser-cache.mjs')).readBrowserDayTrade;
     return rankState(view(await loadNextDayRank(date,readText,{includeFunnel:allowPartial,readResult})));
   }catch{/* A dated website archive can still exist. */}
 }
 const dir='data/web-strategy-ranks/'+date+'/';
 let diagnostic=null,best=null;
 const consider=async (rank,history,identity)=>{
   const filtered=view(rank);if(!filtered)return null;
   if(filtered.complete)return rankState(filtered);
   const verifiedHistory=history?.schema==='OFFICIAL_RESEARCH_MANIFEST_V1'&&history.verified===true&&history.date===date;
   const display=allowPartial&&verifiedHistory&&partialDisplayStrategies.includes(strategy)&&await verifyPartialMarket(market,date)&&
      partialDisplayCoverage(rank,identity,market.rows);
   if(display&&(!best||display.skipped<best.display.skipped))best=rankState(filtered,{...display,skipped:display.skipped+(filtered.liquidityV957?.pending??0),qualified:filtered.formal});
   diagnostic??=rankState(filtered);
   return null;
 };
 try{
   const [manifestText,historyText]=await Promise.all([readText(dir+'manifest.json'),readText('data/research/manifest.json')]);
   const history=JSON.parse(historyText),manifest=JSON.parse(manifestText);
   if(history.snapshotContentSha256!==market.contentSha256||history.universe!==market.rows.length)throw Error('history scope');
   const acceptedVersion=archiveVersionForUi(version,manifest.version);
   if(!acceptedVersion)throw Error('archive release');
   const identity={strategy,date,version:acceptedVersion,snapshotHash:market.contentSha256,historyManifestHash:await hash(historyText),universe:market.rows.length};
   const receipt=webStrategyArchiveDigest(manifest,identity);
   if(receipt){
     const {rank}=await readVerifiedWebRank({identity,receipt,digest:hash,readRaw:()=>readText(dir+'strategy-'+strategy+'.json')});
     const complete=await consider(rank,history,identity);
     if(complete)return complete;
     if(!allowPartial)return diagnostic;
   }
 }catch{/* Missing or mismatched receipts are not zero candidates. */}
 const choices=(strategy===1||strategy===3||(allowPartial&&strategy===4))?['manual']:[];
 if(allowPartial&&partialDisplayStrategies.includes(strategy))choices.push('display');
 for(const mode of choices){
   try{
     if(mode==='display'&&!(await verifyPartialMarket(market,date)))continue;
     const stem=dir+mode+'-strategy-'+strategy;
     const [receiptText,historyText]=await Promise.all([readText(stem+'.receipt.json'),readText('data/research/manifest.json')]);
     const history=JSON.parse(historyText),proof=JSON.parse(receiptText);
     if(history.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||history.verified!==true||history.date!==date||
       history.snapshotContentSha256!==market.contentSha256||history.universe!==market.rows.length)throw Error('history scope');
     const acceptedVersion=archiveVersionForUi(version,proof.version);
     if(!acceptedVersion)throw Error('archive release');
     const identity={strategy,date,version:acceptedVersion,snapshotHash:market.contentSha256,historyManifestHash:await hash(historyText),universe:market.rows.length};
     const receipt=(mode==='display'?partialDisplayDigest:independentWebRankDigest)(proof,identity);
     if(receipt){
       const {rank}=await readVerifiedWebRank({identity,receipt,digest:hash,readRaw:()=>readText(stem+'.json'),
         displayMarketRows:mode==='display'?market.rows:undefined});
       const complete=await consider(rank,history,identity);
       if(complete)return complete;
       if(!allowPartial)return diagnostic;
     }
   }catch{/* Do not substitute an older or unverified receipt. */}
 }
 if(best||diagnostic)return best||diagnostic;

 try{
   const src=nativeSources[strategy];
   if(!src)return rankState(null);
   const r=JSON.parse(await readText(src[0]));
   if(r.schema===src[1]&&r.date===date&&r.snapshotHash===market.contentSha256&&r.total===market.rows.length&&r.unavailable<=r.total&&r.complete===false)return rankState(r);
 }catch{/* No same-date diagnostic. */}
 return rankState(null);
}

function mount(document,window){
 if(document.getElementById('postclose-dashboard-style933'))return;
 const style=document.createElement('link');style.id='postclose-dashboard-style933';style.rel='stylesheet';
 style.href=new URL('./postclose-dashboard-v933.css?v=2',document.baseURI).href;document.head.append(style);
 const element=(tag,content,cls)=>{const e=document.createElement(tag);if(content)e.textContent=content;if(cls)e.className=cls;return e;};
 const readText=async path=>{
  const response=await window.fetch(new URL('./'+path,document.baseURI),{cache:'no-cache',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('讀取資料失敗');return response.text();
 };
 const shared=new Map();
 const read=path=>{
  if(!shared.has(path))shared.set(path,readText(path).catch(error=>{shared.delete(path);throw error;}));
  return shared.get(path);
 };
 const readJSON=async path=>JSON.parse(await read(path));
 const indexPath='data/index/TAIEX.json';
 async function mountRisk(host){
  const panel=element('details',null,'postclose-brief933 postclose-risk-panel934');
  panel.id='market-risk-v934';
  const title=element('summary','🌡️ 情緒波動｜台股多空情緒與波動率風險監控');
  const status=element('p','展開後核對最近完成交易日。','postclose-status933');
  status.setAttribute('role','status');
  panel.append(title,status);host.after(panel);
  let job;
  panel.addEventListener('toggle',()=>{
   if(!panel.open||job)return;
   status.textContent='核對同日行情與官方法人資料…';
   job=(async()=>{
    const index=await readJSON(indexPath);
    const day=index?.closeDate;
    if(!datePattern.test(day||''))throw Error('交易日未核驗');
    const [market,institutionalFacts]=await Promise.all([
     readJSON('data/market/latest.json').catch(()=>null),
     readJSON('data/market-risk-institutional/'+day+'.json').catch(async()=>{
      const response=await window.fetch('https://raw.githubusercontent.com/isu9922004a/VIP-6-SEARCH-Delay/main/data/market-risk-institutional/'+day+'.json',{signal:AbortSignal.timeout(10000)});
      return response.ok?response.json():null;
     }).catch(()=>null)
    ]);
    let verifiedMarketHash;
    try{
     const verified=await window.ShitouLowBaseLifecycleV929?.verifyArchive(market,day);
     verifiedMarketHash=verified?.fingerprint;
    }catch{/* Keep the verified index facts, not a partial market breadth. */}
    const snapshot=buildRiskSnapshot({index,market,verifiedMarketHash,institutionalFacts});
    if(!snapshot)throw Error('最近完成交易日尚未核驗');
    status.textContent=snapshot.date+' 盤後｜與 Telegram /risk 使用相同資料口徑';
    const grid=element('dl',null,'postclose-grid933 postclose-risk-grid934');
    for(const [label,value] of riskDisplayRows(snapshot)){
     const cell=element('div');cell.append(element('dt',label),element('dd',value));grid.append(cell);
    }
    panel.append(grid,element('small','黃燈為 HV20 ≥30% 的歷史波動警戒。不是勝率、交易建議或個人部位設定。','postclose-status933'));
   })().catch(()=>{
    status.textContent='最近完成交易日的資料尚未核驗，不使用昨天的數值。';
    job=null;
   });
  });
 }

 const host=document.getElementById('marketOutlookNative');
 const archiveSources=['TWSE集中市場成交股數（FMTQIK）','上市股票廣度（不含上櫃）'];
 const section=element('section',null,'postclose-brief933');
 section.setAttribute('aria-labelledby','postclose-brief-title933');
 const title=element('h2','盤後大盤摘要');title.id='postclose-brief-title933';
 const marketStatus=element('p','核對最近完成交易日…','postclose-status933');marketStatus.setAttribute('role','status');
 section.append(title,marketStatus);
 host?.querySelector('.mo-intro')?.after(section);
 let summaryGeneration=0;
 async function refreshMarket(){
  const generation=++summaryGeneration;
  const paint=(summary,facts,risk)=>{
   if(generation!==summaryGeneration)return;
   section.replaceChildren(title,marketStatus);
   marketStatus.textContent=summary.date+' 盤後｜臺灣加權指數';
   const grid=element('dl',null,'postclose-grid933');
   const cell=(label,value,emphasis='')=>{
    const d=element('div');d.append(element('dt',label),element('dd',value,emphasis));grid.append(d);
   };
   cell('收盤／漲跌',num(summary.close)+' 點｜'+signed(summary.change)+'（'+signed(summary.pct)+'%）',summary.change>0?'postclose-up933':summary.change<0?'postclose-down933':'');
   cell('集中市場成交股數',finite(summary.volume)?num(summary.volume/1e8)+' 億股｜前 5 日均量 '+num(summary.volumeRatio)+' 倍':'尚未核驗');
   cell('集中市場成交金額',facts?ntd(facts.turnover):'同日資料尚未核驗');
   cell('上市股票廣度',facts?facts.up+' 漲／'+facts.down+' 跌／'+facts.flat+' 平':'同日資料尚未核驗');
   cell('生命線',point(summary.life));
   cell('🔱 三叉戟｜壓／撐／預',[summary.pressure,summary.support,summary.preparatory].map(point).join('／'));
   section.append(grid,element('p',risk||'盤後觀察：等完成日 K 確認支撐或壓力，不把盤中觸價當成確認。','postclose-risk933'),
    element('small',archiveSources.join('｜')+'。預備線僅供觀察。','postclose-status933'));
  };
  try{
    const history=await readJSON(indexPath),adapter=window.ShitouMarketLife96,checked=adapter?.validate(history);
    if(!checked?.ok)throw Error('最近完成日尚未核驗');
    const life=adapter.evaluate(history);
    const levels=history.dailySeriesMeta?.readyForTrident===true&&!life?.sourceVolumeAudit?.uncertain?
      window.tridentEngineV361?.({close:history.close,dailySeries:checked.bars}):null;
    const summary=marketSummary(history,checked,life,levels);
    if(!summary)throw Error('盤後資料未對齊');
    if(generation===summaryGeneration)paintVolumeCard(document,postcloseVolume({index:history,checked,life}));
    const risk=life?.sourceVerified&&life?.currentTrend?.state?
      adapter.fields(life)?.overview?.trendSummary:null;
    paint(summary,null,risk);
    const facts=await readJSON('data/postmarket-brief/'+summary.date+'.json').catch(()=>null);
    paint(summary,marketFacts(facts,history,summary),risk);
  }catch{
    if(generation!==summaryGeneration)return;
    section.replaceChildren(title,marketStatus);
    marketStatus.textContent='最近完成交易日的大盤資料尚未核驗。原有研究與圖片入口仍可使用。';
    paintVolumeCard(document,null);
  }
 }
 const v940=['V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(window.ShitouReleaseV50?.displayCode);
 if(host){
  refreshMarket();
  if(['V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(window.ShitouReleaseV50?.displayCode)){mountRiskNav(document);mountVolumeCard(document);}else mountRisk(section);
  document.getElementById('market-refresh')?.addEventListener('click',()=>{shared.delete(indexPath);refreshMarket();});
 }

 const opened=new WeakSet();
 const paintRank=async panel=>{
  if(opened.has(panel))return;opened.add(panel);
  const strategy=Number(panel.dataset.strategy);
  const status=panel.querySelector('[role=status]');
  let result,quotes;
  try{
    const [index,market]=await Promise.all([readJSON(indexPath),readJSON('data/market/latest.json')]);
    const date=window.ShitouMainForceLife97?.latestSession(index.tradingCalendar,new Date());
    quotes=market.rows;
    result=await readDatedRank({strategy,market,date,version:window.ShitouReleaseV50?.webRankArchiveVersion??window.ShitouReleaseV50?.displayCode,readText:read,allowPartial:v940,enforceLiquidity:true});
  }catch{result=rankState(null);}
  panel.dataset.state=result.key;
  status.textContent=(result.date?result.date+' 盤後｜':'')+result.label;
  if(result.generatedAt&&Number.isFinite(Date.parse(result.generatedAt)))panel.append(element('small','封存時間：'+new Date(result.generatedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})));
  if(v940){
    const archive=result.archive, coverage=result.display;
    const scan=coverage&&[1,3].includes(strategy)&&!archive?.funnelStats?{...archive,
      funnelStats:{universe:coverage.universe,initial:coverage.initial,deep:coverage.deep,qualified:coverage.qualified}}:archive;
    renderSelectionFunnel(panel,{strategy,scan,source:'archive'});
  }
  if(result.key==='partial-verified'){
    panel.append(element('small',result.rows.length?'僅列已核對範圍，非全市場排名；可使用「強制重掃」補核。':
     '已核對範圍暫無候選；不代表全市場沒有符合標的。可使用「強制重掃」補核。'));
  }
  if(['verified','partial-verified','empty'].includes(result.key)){
    mountRankingImages(panel,strategy,{...result.archive,date:result.date,rows:result.archive?.rows??result.rows??[],
     complete:result.key!=='partial-verified'},{archive:true});
  }
  if(!['verified','partial-verified'].includes(result.key)||!result.rows.length)return;
  if(v940||window.ShitouReleaseV50?.displayCode==='V9.39'){
    panel.dataset.stockSignalDate=result.date;
    panel.dataset.stockSignalCodes=result.candidateCodes.join(',');
    document.dispatchEvent(new Event('shitou:loaded-rank-v939'));
  }
  const details=element('details');
  details.append(element('summary',(result.key==='partial-verified'?'查看已核驗範圍':'直接查看已核驗榜單')+' · 前 '+result.rows.length+' 檔'));
  const list=element('ol',null,'postclose-candidates933');
  for(const row of result.rows){
    const li=element('li'),card=element('details');
    card.append(element('summary',webStrategyRowText(row,strategy)));
    const note=element('p','本業：暫未核對');
    for(const [label,value] of evidenceLines(row,strategy)){
      card.append(element('p',label+'：'+value));
      if(label==='為何入選')card.append(note);
    }
    // Only supplement a verified candidate when its details are opened.
    card.addEventListener('toggle',async()=>{
      if(!card.open)return;
      const code=String(row.code),market=quotes?.find(q=>String(q.code)===code)?.market;
      if(!market||row.market&&row.market!==market)return;
      try{
        const {rankingNote}=await import('./fundamental-card-v953.mjs');
        note.textContent=await rankingNote({code,market,date:result.date});
      }catch{} // A missing optional asset must not affect the original ranking.
    });
    if(v940)card.append(createStockDetailLink(document,row.code));
    li.append(card);list.append(li);
  }
  details.append(list);panel.append(details);
 };
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);paintRank(entry.target);}});
 for(const [index,selector] of selectors.entries()){
    const target=document.querySelector(selector);
    if(!target)continue;
    const panel=element('aside',null,'postclose-rank933');panel.dataset.strategy=String(index+1);
    const status=element('p','盤後榜單｜開啟本區後核對','postclose-status933');status.setAttribute('role','status');
    panel.append(status);
    if(v940)renderSelectionFunnel(panel,{strategy:index+1,scan:null,source:'archive'});
    const lead=target.querySelector(':scope > h2,:scope > h3,:scope > .section-title,:scope > .momentum-hero,:scope > .daytrade-hero');
    if(lead)lead.after(panel);else target.prepend(panel);
    observer.observe(panel);
 }
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>mount(document,window),{once:true});
 else mount(document,window);
}
