// Presentation-only: all counts come from the existing verified scan or its receipt.
const labels=['全市場普通股','流動性／基礎初篩','深度指標核對','最終符合'];
const formatter=new Intl.NumberFormat('zh-TW');
const integer=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const tally=(rows,accept,reasons)=>{
 const map=new Map();
 for(const item of rows||[]) if(accept(item)){
  for(const reason of new Set(reasons(item)||[])) if(typeof reason==='string'&&reason.trim()){
   const label=reason.trim().slice(0,180);
   map.set(label,(map.get(label)||0)+1);
  }
 }
 return [...map];
};
const objEntries=x=>x&&typeof x==='object'&&!Array.isArray(x)?Object.entries(x):[];
const pair=(label,value)=>[label,value];
// V1 long archives carry reviewed per-code audit reason codes as exact text.
 // Count only outcomes whose stage is proven, and withhold ambiguous counts.
const dayBaseFail=new Set(['當沖資格或交易限制','流動性不足','資格或行情日期未核驗','交易資格未知','官方量額不足']);
const dayDeepPass=new Set(['當沖偏多候選','隔日人工確認，非進場指令','波動、短線方向或過熱風險','流動性或量比不足','無符合成本及停損條件的近端計畫']);
export function longArchiveFunnel(s){
 const rows=Array.isArray(s?.auditRows)?s.auditRows:null;
 if(!rows||rows.length!==s.total)return {};
 let initial=0,deep=0,unknown=false;
 for(const row of rows){
  if(dayDeepPass.has(row.reason)||row.status==='CANDIDATE'){initial++;deep++;}
  else if(row.status==='INSUFFICIENT_HISTORY')initial++;
  else if(row.reason==='存託憑證')continue;
  else if(!dayBaseFail.has(row.reason))unknown=true;
 }
 return unknown?{}:{initial,deep};
}
const scanReasons=scan=>[
 pair('資料待核對',scan.coverage?.data??scan.unavailable),pair('服務失敗',scan.coverage?.failed),
 pair('未處理',scan.coverage?.pending),pair('未深入核對',scan.coverage?.deferred),
 pair('行情未能解析',scan.coverage?.unparsed)
];
function native(strategy,s){
 const has=(id,r)=>r?.checks?.some(x=>x.key===id&&x.pass===true)===true;
 switch(strategy){
 case 1:return {
  universe:s.phase1QuoteCount,initial:s.phase1Eligible,deep:s.successCount,
  qualified:s.formalLaunchCandidates?.length,
  reasons:[pair('排除金融',s.financialSkipped),pair('排除生技醫療',s.biotechSkipped),pair('等待 C 點',s.waitingC),pair('硬條件不符',s.hardGateSkipped),pair('分數不足',s.scoreSkipped),pair('資料待核對',s.dataSkippedCount),pair('服務失敗',s.failed),pair('尚未完成',s.pending)]
 };
 case 2:return {
  universe:s.total,qualified:s.candidates?.length,...longArchiveFunnel(s),
  reasons:tally(s.auditRows,r=>r.status!=='CANDIDATE',r=>[r.reason])
 };
 case 3:return {
  universe:s.universe,initial:s.quick,deep:s.verified,qualified:s.candidates?.length,
  reasons:[pair('排除金融',s.audit?.financial),pair('排除生技',s.audit?.biotech),pair('排除營建',s.audit?.construction),pair('交易狀態待核對',s.audit?.statusUnknown),pair('未符合',s.rejected),pair('資料待核對',s.data),pair('服務失敗',s.failed),pair('尚未完成',s.pending)]
 };
 case 4:{
  const rows=Array.isArray(s.records)?s.records:null;
  return {universe:s.counts?.total,initial:s.counts?.industryQualified,
   deep:rows?.filter(r=>r.industryQualified&&['NEWBORN','NO_SIGNAL'].includes(r.kind)&&!r.missing?.length).length,
   qualified:s.counts?.formal,
   reasons:rows?tally(rows,r=>!r.formalCandidate,r=>[...(r.missing||[]),...(r.excluded||[]),...(r.risks||[]),r.reason]):[]};
 }
 case 5:{
  const rows=Array.isArray(s.results)?s.results:null;
  const qualified=rows?.filter(r=>has('VOLUME_PREV',r)&&has('TRADE_VALUE',r));
  return {universe:s.marketTotal,initial:qualified?.length,
   deep:qualified?.filter(r=>r.checks.some(c=>c.key==='CROSS20'&&typeof c.pass==='boolean')).length,
   qualified:s.candidates?.length,
   reasons:rows?tally(rows,r=>r.status!=='PASS',r=>r.reasons?.length?r.reasons:[r.reason]):[]};
 }
 case 6:return {universe:s.ordinaryUniverse,initial:s.preFiltered,deep:s.deepScanned,
  qualified:s.totalQualified,reasons:objEntries(s.rejectCounts)};
 default:return {};
 }
}
export function selectionFunnelModel(strategy,scan,source='archive'){
 const s=scan&&typeof scan==='object'?scan:{};
 const base=source==='native'?native(strategy,s):{universe:s.ordinaryUniverse??(strategy===6?null:s.total),deep:s.coverage?.verified,qualified:s.formal,reasons:scanReasons(s)};
 const supplement=s.funnelStats&&typeof s.funnelStats==='object'?s.funnelStats:{};
 const merged={...base,...Object.fromEntries(Object.entries(supplement).filter(([k,v])=>['universe','initial','deep','qualified'].includes(k)&&integer(v)!==null))};
 const counts=['universe','initial','deep','qualified'].map(k=>integer(merged[k]));
 for(let i=1;i<counts.length;i++) if(counts[i]!==null&&counts.slice(0,i).some(p=>p!==null&&counts[i]>p)){
   // Historical counters sometimes count attempted requests rather than deep
   // eligible stocks. Never relabel a non-comparable upstream value.
   if(i===counts.length-1){for(let j=0;j<i;j++)if(counts[j]!==null&&counts[j]<counts[i])counts[j]=null;}
   else counts[i]=null;
 }
 const reasons=new Map();
 const direct=Array.isArray(supplement.reasons)?supplement.reasons:objEntries(supplement.reasons);
 for(const item of [...(base.reasons||[]),...direct]) if(Array.isArray(item)){
   const [label,value]=item;
   if(typeof label==='string'&&label.trim()&&integer(value)>0)reasons.set(label.trim().slice(0,180),value);
 }
 return {counts,reasons:[...reasons].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'zh-TW'))};
}
export function renderSelectionFunnel(host,{strategy,scan,source='archive'}={}){
 if(!host?.ownerDocument||!Number.isInteger(strategy)||strategy<1||strategy>6)return null;
 const doc=host.ownerDocument;
 if(!doc.getElementById('selectionFunnelStyleV940')){
  const css=doc.createElement('link'); css.id='selectionFunnelStyleV940';css.rel='stylesheet';
  css.href=new URL('./stock-selection-funnel-v940.css',import.meta.url);doc.head?.append(css);
 }
 const el=(tag,content)=>{const n=doc.createElement(tag);if(content!==undefined)n.textContent=content;return n;};
 const model=selectionFunnelModel(strategy,scan,source);
 const ordinaryKnown=strategy===6||scan?.funnelStats?.universeScope==='ordinary'||Number.isSafeInteger(scan?.ordinaryUniverse);
 const old=host.querySelector(':scope > .selection-funnel940[data-source="'+source+'"]');
 const panel=el('section');panel.className='selection-funnel940';panel.dataset.source=source;
 panel.dataset.strategy=String(strategy);panel.setAttribute('aria-label','四階段篩選漏斗');
 const row=el('ol');
 model.counts.forEach((count,i)=>{
  const box=el('li');box.append(el('span',i===0&&!ordinaryKnown&&count!==null?'全市場行情母體':labels[i]),el('strong',count===null?'—':formatter.format(count)+' 檔'));
  if(count===null)box.title='原資料未分開統計此階段';
  else if(i===0&&!ordinaryKnown)box.title='官方行情快照筆數，普通股等資格由各策略再核對';
  row.append(box);
 });
 const extra=el('details');extra.open=old?.querySelector('details')?.open===true;
 extra.append(el('summary','淘汰與資料待核對原因'));
 if(!model.reasons.length)extra.append(el('p','未提供逐項原因統計。'));
 else {
  const list=el('ul');
  for(const [label,count] of model.reasons)list.append(el('li',label+'：'+formatter.format(count)+' 檔'));
  extra.append(list,el('small','原因可能重疊，資料待核對不等同淘汰。'));
 }
 panel.append(row,extra);
 if(old)old.replaceWith(panel);else if(source==='archive')host.querySelector('[role=status]')?.after(panel);
 if(!panel.parentElement)host.prepend(panel);
 return panel;
}
export function installSelectionFunnel(window=globalThis){
 if(window.ShitouSelectionFunnelV940)return window.ShitouSelectionFunnelV940;
 const native=(strategy,host,scan)=>renderSelectionFunnel(host,{strategy,scan,source:'native'});
 window.document?.addEventListener('shitou:selection-funnel-v940',event=>{
  const d=event.detail;if(d)native(d.strategy,d.host,d.scan);
 });
 window.ShitouSelectionFunnelV940=Object.freeze({native});
 return window.ShitouSelectionFunnelV940;
}
