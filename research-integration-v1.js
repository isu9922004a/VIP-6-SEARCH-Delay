/* Read-only sidecar: old return values, candidate arrays and prices are never rewritten. */
(function(root){'use strict';
const C=root.ShitouFourModels,U=root.ShitouResearchCommon,R=root.ShitouResearchReport,Entry=root.ShitouEntryDirection;
if(!C||!U||!R)return;
let identity=null,date=null,revision=0,scheduled=false,activeKind='STRONG',latestStockQuery=null,stockQuerySerial=0,previewSerial=0;const sourceRecords=new Map(),records=new Map(),baselines=new Map(),cache=new Map(),seen=new Map();
const entryModes=new Map();
let flags=U.flags();try{const saved=JSON.parse(localStorage.getItem('shitou-research-flags-v1')||'null');if(saved)flags=U.flags(saved);}catch(_){}
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;},by=id=>document.getElementById(id),LABEL={MAIN:'① 主升段',DAYTRADE:'② 當沖盤前',STRONG:'③ 強勢飆股',TOWER:'④ 寶塔點金',RESTAURANT:'⑤ 餐廳量價',STRUCTURE_A:'⑥ 結構A',STRUCTURE_B:'⑥ 結構B',STOCK_QUERY:'⑦ 個股查詢｜專屬研究'};
function safely(fn){try{return fn();}catch(e){console.warn('研究附層暫停：'+e.message);return null;}}
function briefLine(a,label){const line=R.lines(a).find(x=>x.startsWith('【'+label+'】'));return line?line.slice(label.length+2):'—';}
// An individual lookup is NOT an additional scanner candidate or a formal rank.
// Preserve only the latest successfully completed user search, independent of scan snapshots.
const stockNum=value=>{if(typeof value==='number')return Number.isFinite(value)?value:null;
 if(typeof value==='string'&&value.trim()!==''&&Number.isFinite(Number(value)))return Number(value);return null;};
const stockFmt=value=>{const n=stockNum(value);return n===null?'—':n.toFixed(2);};
function stockMetrics(report,analysis){
 const raw=report||{},rawRsi=analysis?.limitedHistory?.priceBreak?null:stockNum(raw.rsiSourceAudit?.value??raw.dailyRsi??raw.dailyRsi5),rsi=stockNum(analysis?.features?.rsi5)??rawRsi,close=stockNum(raw.close);
 const v=analysis?.features||{},ma20=stockNum(v.ma?.[20]?.value??analysis?.limitedHistory?.ma20);
 return Object.freeze({close,ma20,rsi5:rsi!==null&&rsi>=0&&rsi<=100?rsi:null,rawRsi5:rawRsi,rsiSource:analysis?.features?.rsi5!=null?'VALIDATED_CANONICAL_DAILY':'UPSTREAM_UNVERIFIED',
  marketDate:String(raw.closeDate||raw.marketDate||raw.dataDate||analysis?.date||'日期待核對'),
  source:String(raw.source||analysis?.dataSource||'資料來源未標示'),
  researchStatus:analysis?.state||'INSUFFICIENT_DATA',
  verifiedDailyResearch:analysis?.state!=='INSUFFICIENT_DATA'&&!!analysis?.models?.A,
  priceBasisNote:'有有效完成日K時，RSI5與MA20使用同一日K計算；原報告RSI另存rawRsi5供核對。'});
}
function stockQueryIntro(stock){
 const box=el('div');box.className='research-stock-intro';
 const heading=el('h4',`${stock.analysis.name}（${stock.analysis.code}）｜個股專屬研究`);
 const row=el('div');row.className='research-stock-metrics';
 for(const [name,value] of [['收盤價',stockFmt(stock.metrics.close)],['日RSI5',stockFmt(stock.metrics.rsi5)],['日MA20',stockFmt(stock.metrics.ma20)]]){
  const cell=el('div');cell.className='research-stock-metric';cell.append(el('span',name),el('strong',value));row.append(cell);
 }
 const meta=el('p',`行情 ${stock.metrics.marketDate}｜${stock.analysis?.limitedHistory?'官方行情已核驗，僅供觀察':stock.metrics.verifiedDailyResearch?'完成日K研究':'研究資料尚未完整'}｜非原濾網排名`);
 meta.className='research-stock-meta';
 box.append(heading,row,meta);return box;
}
function captureStockQuery(input,{activate=false}={}){
 const raw=input?.report||input||{};
 const analysis=forReport(input),code=String(analysis.code||raw.code||raw.stock||'').trim();
 if(!/^\d{4,6}$/.test(code))return null;
 root.ShitouDraxPriceReminder?.clear();
 latestStockQuery={analysis,metrics:stockMetrics(raw,analysis),source:U.freeze(structuredClone(source(input)))};
 if(activate)activeKind='STOCK_QUERY';
 const selector=by('researchKind');if(selector)selector.value=activeKind;
 render();
 mountStockEngulfRange();
 if(['V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53'].includes(root.ShitouReleaseV50?.displayCode))document.dispatchEvent(new Event('shitou:stock-research-v939'));
 return latestStockQuery;
}
// Keep the report reachable in the new workbench without reviving the old
// standalone research card or affecting strategy records.
function mountStockEngulfRange(){
 const host=by('result'),a=latestStockQuery?.analysis,previous=by('stockEngulfRange');
 if(!host||!a||latestStockQuery.source?.etfResearchOnly===true||!root.ShitouEngulfRangeReport){previous?.remove();return;}
 const next=el('section');next.id='stockEngulfRange';
 next.append(root.ShitouEngulfRangeReport.mount(document,a));
 if(previous?.parentNode===host)previous.replaceWith(next);
 else{const legacy=by('shitoAssistantV47');host.insertBefore(next,legacy?.parentNode===host?legacy:host.firstChild);}
}
function clearStockQuery(){by('stockEngulfRange')?.remove();root.ShitouDraxPriceReminder?.clear();previewSerial++;latestStockQuery=null;root.closeInfographicPreviewV3328?.();root.ShitouImageShareV1?.clear();by('researchStock')?.remove();if(activeKind==='STOCK_QUERY')render();}
function researchCard(a,number,prefix='研究',expanded=false){
 const details=el('details');details.className='research-stock-card';details.open=expanded;
 details.dataset.code=String(a.code||'');details.dataset.researchState=String(a.state||'');
 const summary=el('summary');summary.className='research-card-summary';
 const heading=el('span');heading.className='research-card-heading';
 const title=el('span',prefix==='個股'?`個股｜${a.name||'名稱待核對'}`:`${prefix} #${number} ${a.name||'名稱待核對'}`);title.className='research-card-name';
 const code=el('span',`（${a.code||'—'}）`);code.className='research-card-code';
 heading.append(title,code);
 const stage=el('span',a.entryDirection?.direction?.label||R.stageLabel(a));
 stage.className='research-card-stage '+(['AVOID','DATA'].includes(a.entryDirection?.entry)||['OVEREXTENDED','BREAKOUT_FAILURE','INSUFFICIENT_DATA'].includes(a.state)||a.state==='OBSERVATION'&&['短線偏弱','短線回檔','均線下方整理','反彈仍遇中期壓力','MA20下方整理'].includes(R.stageLabel(a))?'research-card-stage-warn':'research-card-stage-neutral');
 const report=R.view(a);
 const glance=el('span',report.summary[0]?.value.split('\n')[0]||R.stageLabel(a));
 glance.className='research-card-glance';
 summary.append(heading,stage,glance);details.append(summary);
 const body=el('div');body.className='research-card-body';
 details.dataset.reportSchema=report.schemaVersion;
 const guide=root.ShitouResearchActionGuide.mount(document,report.actionGuide);
 function field(item,guideIndex){
  const row=el('div');row.className='research-card-field'+(guideIndex!==undefined?' research-guide-field research-guide-section-'+guideIndex:'');
  const key=el('span',item.title);key.className='research-card-label';
  const value=el('span',item.value);value.className='research-card-value';
  if(guideIndex===0){value.textContent='';const parts=item.value.split('\n');value.append(el('strong',parts.shift()),document.createTextNode('\n'),el('span',parts.join('\n')));}
  row.append(key,value);return row;
 }
 body.append(guide);if(root.ShitouEngulfRangeReport)body.append(root.ShitouEngulfRangeReport.mount(document,a));if(root.ShitouElliottVisual)body.append(root.ShitouElliottVisual.mount(document,a));
 const evidence=el('details');evidence.className='research-guide-evidence';evidence.append(el('summary','查看完整研究與資料驗證'));
 for(const item of report.details)evidence.append(field(item));body.append(evidence);
 if(a.openingPlan){
  const calc=el('details');calc.className='research-guide-evidence research-opening-calculator';calc.append(el('summary','計畫交易日開盤後，輸入實際開盤價試算'));
  const label=el('label','計畫交易日實際開盤價（元）'),input=el('input');input.type='number';input.min='0.01';input.step='0.01';input.inputMode='decimal';input.setAttribute('aria-label','計畫交易日實際開盤價');input.style.cssText='max-width:100%;box-sizing:border-box;padding:10px;font-size:18px;margin:10px 0';
  label.append(input);const output=el('p','開盤前先看計畫；開盤後再輸入券商顯示的實際價格。本頁沒有即時5分鐘行情。');output.setAttribute('role','status');input.addEventListener('input',()=>{output.textContent=root.ShitouOpeningPlan.atOpen(a.openingPlan,input.value).text;});calc.append(label,output);body.append(calc);
 }
 const actions=el('div');actions.className='research-card-actions';
 const button=el('button','查看摘要圖片');button.type='button';button.onclick=()=>preview([a]);actions.append(button);
 const fullButton=el('button','查看完整研究圖片');fullButton.type='button';fullButton.onclick=()=>preview([a],{stockMode:prefix==='個股',detail:true});actions.append(fullButton);
 if(a.unifiedResearch?.chart||a.nContinuation?.chart){const chartButton=el('button','查看結構證據圖');chartButton.type='button';chartButton.onclick=()=>preview([a],{stockMode:prefix==='個股',chartOnly:true});actions.append(chartButton);}
 if(a.foundation?.alertPlan)actions.append(alertControls(a));
 body.append(actions);details.append(body);
 // Refresh every displayed field after the model request settles, including an
 // unavailable model. A false result must not leave a connected card loading.
 root.ShitouKronosData?.ensure(a).then(()=>{
  if(!details.isConnected)return;
  const latest=R.view(a),fresh=root.ShitouResearchActionGuide.mount(document,latest.actionGuide);
  guide.replaceChildren(...fresh.childNodes);
  const summary=evidence.querySelector('summary');
  evidence.replaceChildren(summary,...latest.details.map(item=>field(item)));
 }).catch(()=>{});return details;
}

function bind(snapshot){if(snapshot?.identity!==identity){identity=snapshot?.identity||null;date=snapshot?.date||null;records.clear();sourceRecords.clear();baselines.clear();seen.clear();cache.clear();revision++;schedule();}}
function isOfficialFinancial(q){return String(q?.industryCode||'').padStart(2,'0')==='17'||/金融|銀行|保險|證券|金控/.test(String(q?.industryName||''));}
function verifiedFinancialDaily(report,q,code,date){
 const archive=root.ShitouOfficialResearchHistory,bar=report?.dailySeries?.at(-1);
 if(!archive?.proof?.(report)||!isOfficialFinancial(q)||!q||!bar||!date||root.ShitouSelectionDataV2?.getSnapshot()?.date!==date)return false;
 if(String(report.stock)!==code||report.closeDate!==date||report.marketDate!==date||report.market!==q.market||
    String(q.code)!==code||String(q.quoteDate||'').replaceAll('-','')!==date.replaceAll('-','')||
    report.completed!==true||report.isComplete!==true||report.suspended===true||report.corporateActionUnresolved===true||report.priceAdjustmentConsistent===false||report.volumeUnit!=='shares'||
    report.priceAdjustment?.verified!==true||report.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC'||
    report.dataContract?.sourceMode!=='DAILY_ONLY'||bar.date!==date)return false;
 return ['open','high','low','close'].every(k=>Number.isFinite(q[k])&&Number.isFinite(bar[k])&&Math.abs(q[k]-bar[k])<=.011)&&
   Number.isFinite(report.close)&&Math.abs(report.close-bar.close)<=.011;
}
function source(input){const raw=U.normalizeInput(input),r={...raw};
 if(r.etfResearchOnly===true&&r.securityType==='ETF')return r;
 const D=root.ShitouSelectionDataV2,code=String(r.stock||r.code||''),sourceDate=r.marketDate||r.closeDate||r.dataDate;
 // Only the verified canonical cache may supply history. A same ticker in an old
 // scan is insufficient evidence: apply also checks date, market, close and completion.
 const trustedObservation=r.officialObservationOnly===true&&safely(()=>root.ShitouOfficialResearchHistory?.availability(r,{quote:D.context(code).q}));
 const trustedFinancialDaily=r.financialOfficialDailyOnly===true&&D?.getSnapshot()?.date===sourceDate&&
   safely(()=>verifiedFinancialDaily(r,D.context(code).q,code,sourceDate));
 if(r.financialOfficialDailyOnly===true&&!trustedFinancialDaily){const reason='金融股官方日K與目前同日市場快照未能重新核對，暫停技術研究';return {...r,completed:false,researchAcquisitionError:reason,researchInputErrors:[...new Set([...(r.researchInputErrors||[]),reason])]};}
 if(!trustedObservation&&!trustedFinancialDaily&&D?.get(code)&&D.getSnapshot()?.date===sourceDate){
  const canonical=D.get(code);
  // A failed canonical acquisition belongs to the shared snapshot, regardless
  // of whether the caller came through the async stock lookup or a scan adapter.
  // Re-validating FULL here used to produce a second, different generic error.
  if(canonical.error){
   r.researchInputErrors=[...new Set([...(r.researchInputErrors||[]),canonical.error])];
   r.researchAcquisitionError=canonical.error;
  }else try{Object.assign(r,D.apply(r,code));}catch(e){r.researchInputErrors=[...new Set([...(r.researchInputErrors||[]),e.message])];}
 }
 r.quoteEvidence=D?.quoteEvidence?.(code,sourceDate)||r.quoteEvidence;
 if(U.num(r.originalB)===null){const state=safely(()=>root.stockInfographicStateV3328?.(raw));if(state?.B>0){r.originalB=state.B;r.originalBSource='stockInfographicStateV3328(report).B';}}
 // Candidate levels.invalidation is a research/strategy-specific field, not proof
 // of the original strategy's invalidation. Keep it out of originalInvalidation.
 // Tick rules are limited to independently identified ordinary TWSE/TPEx shares.
 if(['COMMON','COMMON_STOCK','ORDINARY'].includes(String(r.securityType||input?.qualification?.securityType||'').toUpperCase()))r.tickRuleVerified=true;
 return r;
}
const stockPreparationJobs=new WeakMap();
function prepareStockQuery(input){
 if(!input||typeof input!=='object')return prepareStockQueryUncached(input);
 const current=root.ShitouSelectionDataV2?.getSnapshot?.()?.identity,receipt=root.ShitouSelectionDataV2?.get?.(String(input.stock||input.code||''))?.historyIdentity,old=stockPreparationJobs.get(input);
 if(old&&(old.pending||old.snapshot===current&&old.receipt===receipt))return old.promise;
 const entry={snapshot:current,pending:true,promise:null};
 entry.promise=prepareStockQueryUncached(input).then(result=>{entry.pending=false;entry.snapshot=root.ShitouSelectionDataV2?.getSnapshot?.()?.identity;entry.receipt=root.ShitouSelectionDataV2?.get?.(String(input.stock||input.code||''))?.historyIdentity;if(result.researchAcquisitionError||result.researchInputErrors?.length||result.priceAdjustment?.verified!==true)stockPreparationJobs.delete(input);return result;},error=>{entry.pending=false;stockPreparationJobs.delete(input);throw error;});
 stockPreparationJobs.set(input,entry);return entry.promise;
}
async function prepareStockQueryUncached(input){
 const raw=U.normalizeInput(input),D=root.ShitouSelectionDataV2,code=String(raw.stock||''),date=raw.marketDate||raw.closeDate||raw.dataDate;
 if(!D||!/^\d{4,6}$/.test(code))return raw;
 // Explicitly unfinished or suspended input cannot be upgraded by cached history.
 if(raw.completed===false||raw.isComplete===false||raw.suspended)return raw;
 try{
  if(!D.getSnapshot()||D.getSnapshot().date!==date){
   if(typeof root.loadMarketBundleFromWorkerV3766!=='function')throw Error('共用市場快照載入器未載入');
   await root.loadMarketBundleFromWorkerV3766('?market=ALL_STOCKS',{researchOnly:true});
  }
  if(D.getSnapshot()?.date!==date)throw Error(`查詢日期 ${date||'未知'} 與共用快照 ${D.getSnapshot()?.date||'未知'} 不同，不跨日補值`);
  await D.prepareResearchEvidence?.();
  const q=D.context(code).q;
  if(raw.market&&raw.market!==q.market)throw Error('查詢與共用快照市場別不符');
  return await D.prepareResearchSource(raw,code);
 }catch(e){
  // ensure() adds an aggregate error prefix. Prefer the same bound per-stock
  // failure used by every scan adapter, preserving independent input errors.
  const reason=D.getSnapshot()?.date===date&&D.get(code)?.error||String(e.message||e);
  // Retain strictly verified official facts when the trading pipeline rejects
  // a short history or a volume-scope conflict. No scanner cache is upgraded.
  const archive=root.ShitouOfficialResearchHistory;let q=null;try{q=D.context(code).q;}catch(_){}
  if(D.getSnapshot()?.date!==date||!q||(raw.market&&raw.market!==q.market))return {...raw,researchAcquisitionError:reason,researchInputErrors:[...new Set([...(raw.researchInputErrors||[]),reason])]};
  let official=archive?.get(code,date)||null;
  // Do not confuse an uncached verified archive with missing market data.
  // A manual financial lookup may load it; the scanner and its error cache are unchanged.
  if(!official&&q&&isOfficialFinancial(q)&&D.getSnapshot()?.date===date){
   try{official=await archive?.load(code,{date,market:q.market});}catch(e){console.warn('金融股官方日線備援無法核驗：'+String(e.message||e));}
  }
  if(D.getSnapshot()?.date!==date||D.context(code).q!==q)return {...raw,researchAcquisitionError:'市場快照已更新，請重新查詢',researchInputErrors:[...new Set([...(raw.researchInputErrors||[]),'市場快照已更新，請重新查詢'])]};
  if(official&&q&&archive?.availability(official,{quote:q}))return {...official,code,officialObservationOnly:true,quoteEvidence:D.quoteEvidence?.(code,date),officialObservationReason:reason};
  if(official&&verifiedFinancialDaily(official,q,code,date))return {...official,code,financialOfficialDailyOnly:true,
   officialMonthlyUnavailable:true,officialMonthlyUnavailableReason:'僅有已驗證官方日K，月K與策略資格不判讀',
   monthlyStatus:'UNAVAILABLE',monthlyPass:null,entry:null,startMonthConfirmed:false,
   quoteEvidence:D.quoteEvidence?.(code,date),officialObservationReason:reason};
  return {...raw,quoteEvidence:D.quoteEvidence?.(code,date)||raw.quoteEvidence,researchAcquisitionError:reason,researchInputErrors:[...new Set([...(raw.researchInputErrors||[]),reason])]};
 }
}
function forReport(input){const r=source(input),key=U.hash([root.ShitouUnifiedAnalysis.VERSION,r,flags]);if(!cache.has(key)){if(cache.size>=512)cache.delete(cache.keys().next().value);const result=C.evaluate(r,{flags});cache.set(key,result);if(result.unifiedResearch?.code)try{root.ShitouResearchHistory?.append(localStorage,result.unifiedResearch);}catch(e){console.warn('歷史研究快照未保存：'+e.message);}}return cache.get(key);}
function capture({snapshot,items,results}){if(!snapshot?.identity)return;bind(snapshot);for(const item of items){const code=String(item.code),matches=results.filter(x=>String(x.code||x.data?.stock||x.data?.code||'')===code),x=matches.length===1?matches[0]:null;let a;if(x?.ok&&x.data){sourceRecords.set(code,structuredClone(x.data));a=safely(()=>forReport(x.data));}else sourceRecords.delete(code);if(!a)a=C.evaluate({stock:code,name:item.name||code,closeDate:date,completed:false});records.set(code,a);}revision++;schedule();}
function baseline(kind,scan,rows){
 if(!scan||!Array.isArray(rows))return;const d=U.T.date(scan.dataDate||scan.date||scan.marketBundleMeta?.targetTradeDate||scan.marketBundleMeta?.completedTradeDate);if(!d||date&&d!==date)return;
 const entries=rows.map((c,i)=>({code:String(c.code||c.stock||c.report?.stock||c.report?.code||''),rank:i+1,score:structuredClone(c.score??null),eligible:c.eligible??c.formalLaunchEligible??null}));
 const host=by(({MAIN:'momentumResult',DAYTRADE:'dayTradeResult',STRONG:'strongStockResult',TOWER:'towerGoldPanel',RESTAURANT:'restaurantResult',STRUCTURE_A:'structureResult',STRUCTURE_B:'structureResult'})[kind]);
 const signature=U.hash([d,entries,scan.id||scan.snapshotId||null,revision,flags]),unchanged=seen.get(kind)===signature;
 // Legacy renderers replace their result DOM again after broker enrichment or
 // mode changes. The same data signature does not prove our section survived.
 const attached=by('researchInline'+kind);
 if(unchanged&&(!host||attached&&host.contains(attached)))return;
 const analyses=unchanged&&baselines.has(kind)?baselines.get(kind).analyses:rows.map(c=>safely(()=>forReport(c))).filter(Boolean);
 seen.set(kind,signature);baselines.set(kind,U.freeze({date:d,entries,analyses,scope:'僅目前已查詢／該策略輸出，非全市場認證'}));
 if(host){let section=by('researchInline'+kind);if(!section){section=el('details');section.id='researchInline'+kind;section.className='research-inline';host.appendChild(section);}const summary=el('summary',LABEL[kind]+'｜研究摘要'),p=el('p','原榜保留，詳細資料點選卡片查看。'),list=el('div');list.className='research-card-grid';section.replaceChildren(summary,p,list);
  const draw=()=>{list.replaceChildren();const selected=Entry.select(analyses,entryMode(kind));for(const {analysis,index} of selected)list.append(researchCard(analysis,index+1,'原榜'));if(!selected.length)list.append(el('p','目前沒有符合這項進場檢查的股票；可切換「全部」查看每檔等待或風險原因。'));};
  p.textContent='原榜分數不等於現在能買。下方是多方進場二次篩選；先確認資料、價格與風險。';
  section.insertBefore(entryControls(analyses,kind,()=>{draw();render();}),list);draw();
 }
 schedule();
}
function sync(){
 const main=typeof lastMomentumScanDataV3762!=='undefined'?lastMomentumScanDataV3762:null,day=typeof lastDayTradeScanDataV1!=='undefined'?lastDayTradeScanDataV1:null;
 safely(()=>baseline('MAIN',main,main?.candidates));safely(()=>baseline('DAYTRADE',day,day?.candidates));
 for(const [kind,provider] of [['STRONG',root.STRONG_STOCK_TEST_API_V47],['TOWER',root.ShitouTowerIntegration],['RESTAURANT',root.ShitouRestaurantUI]]){const s=provider?.getLast?.();safely(()=>baseline(kind,s,s?.candidates));}
 const s=root.ShitouStructureUI?.getLast?.();for(const mode of ['A','B'])safely(()=>baseline('STRUCTURE_'+mode,s,s?.modeResults?.[mode]?.ranked));
}
function ranking(){const base=baselines.get(activeKind),kind=activeKind.startsWith('STRUCTURE')?'STRUCTURE':activeKind,all=new Map(records);for(const a of base?.analyses||[])all.set(a.code,a);return C.rank([...all.values()].filter(a=>!date||a.date===date),{kind,baselineCodes:base?.entries.map(x=>x.code)||[]});}
function entryMode(kind=activeKind){return flags.entryDirectionEnabled===false?'ALL':entryModes.get(kind)||'EVALUATE';}
function researchPool(){return baselines.get(activeKind)?.analyses||[...records.values()].filter(a=>!date||a.date===date);}
function selectedRows(){return Entry.select(researchPool(),entryMode()).map(x=>({analysis:x.analysis,rank:x.index+1}));}
function entryControls(analyses,kind,onChange){const box=el('div');box.className='research-tools';const label=el('label','多方進場二次篩選：'),select=el('select');select.setAttribute('aria-label','多方進場二次篩選');select.className='research-entry-selector';select.style.maxWidth='100%';
 for(const mode of ['EVALUATE','WAIT','AVOID','DATA','BULL','BEAR','ALL']){const option=el('option',Entry.LABELS[mode]);option.value=mode;select.append(option);}select.value=entryMode(kind);select.disabled=flags.entryDirectionEnabled===false;select.onchange=()=>{entryModes.set(kind,select.value);onChange();};label.append(select);box.append(label);
 const c=Entry.counts(analyses);box.append(el('p',`可評估 ${c.EVALUATE}｜先等 ${c.WAIT}｜不宜新買 ${c.AVOID}｜行情未確認 ${c.DATA}。只檢查本次已取得的股票，不是全市場買進名單。`));return box;}
function schedule(){if(scheduled)return;scheduled=true;setTimeout(()=>{scheduled=false;safely(sync);safely(render);},100);}
function save(blob,name){const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
function exportChineseResearchCsv(){
 const studies=activeKind==='STOCK_QUERY'?(latestStockQuery?[latestStockQuery.analysis]:[]):selectedRows().map(x=>x.analysis);
 const titles=[...new Set(studies.flatMap(a=>{const report=R.view(a);return [...report.summary,...report.details].map(f=>f.title);}))];
 const headers=['股票代碼','股票名稱','行情日期',...titles];
 const safeSheetCell=x=>{const s=String(x??'');return /^[\s]*[=+\-@]/.test(s)?"'"+s:s;};
 const quote=x=>'"'+safeSheetCell(x).replaceAll('"','""')+'"';
 const rows=[headers,...studies.map(a=>{const report=R.view(a),found=new Map([...report.summary,...report.details].map(f=>[f.title,f.value]));return [a.code,a.name,a.date,...headers.slice(3).map(h=>found.get(h)||'資料不足，暫無法判斷')];})];
 const csv='\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n');
 save(new Blob([csv],{type:'text/csv;charset=utf-8'}),`石頭少爺_${root.ShitouReleaseV50.displayCode}_${activeKind==='STOCK_QUERY'?'個股':'濾網'}_繁體中文研究表.csv`);
 return {records:studies.length,format:'中文研究表'};
}
function exportData(type='json'){
 if(type==='csv-zh')return exportChineseResearchCsv();
 if(activeKind==='STOCK_QUERY'){
  if(!latestStockQuery)return null;
  const {analysis:a,metrics:m}=latestStockQuery;
  const data={version:root.ShitouReleaseV50.code,mode:'SINGLE_STOCK_RESEARCH',analysis:a,report:R.view(a),metrics:m,formalRank:null,performance:'NOT_VALIDATED'};
  if(type==='json')save(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),`石頭少爺_${root.ShitouReleaseV50.displayCode}_${a.code}_個股研究.json`);
  else if(type==='csv'){const p=a.foundation?.alertPlan,esc=x=>'"'+String(x??'').replaceAll('"','""')+'"';const rows=[['code','date','priceAbove','priceBelow','dayGainPercent','dayLossPercent','status'],[a.code,a.date,p?.priceAbove?.input,p?.priceBelow?.input,p?.dayGainPercentInput,p?.dayLossPercentInput,'MANUAL_ONLY']];save(new Blob(['\uFEFF'+rows.map(r=>r.map(esc).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),`石頭少爺_${root.ShitouReleaseV50.displayCode}_${a.code}_到價提醒.csv`);}
  else save(new Blob([`個股專屬研究｜${a.name}（${a.code}）\n行情 ${m.marketDate}｜收盤 ${stockFmt(m.close)}｜日RSI5 ${stockFmt(m.rsi5)}｜日MA20 ${stockFmt(m.ma20)}\n${R.text(a)}\n僅當次個股查詢，不參與原榜排名。`],{type:'text/plain;charset=utf-8'}),`石頭少爺_${root.ShitouReleaseV50.displayCode}_${a.code}_個股研究.txt`);
  return data;
 }
 const rank=ranking(),data={version:root.ShitouReleaseV50.code,identity,date,flags,baseline:[...baselines].map(([kind,b])=>({kind,...b})),experimental:rank,entryFilter:{mode:entryMode(),counts:Entry.counts(researchPool()),selectedCodes:selectedRows().map(x=>x.analysis.code)},queried:[...records.values()],performance:'NOT_VALIDATED'};
 if(type==='json')save(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),`石頭少爺_${root.ShitouReleaseV50.displayCode}_研究比較.json`);
 else if(type==='csv'){const quote=s=>'"'+String(s??'').replaceAll('"','""')+'"',rows=[['code','date','priceAbove','priceBelow','dayGainPercent','dayLossPercent','nextTradingDate','status'],...[...records.values()].map(a=>{const p=a.foundation?.alertPlan;return [a.code,a.date,p?.priceAbove.input,p?.priceBelow.input,p?.dayGainPercentInput,p?.dayLossPercentInput,p?.nextTradingDate,'MANUAL_ONLY'];})];save(new Blob(['\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),`石頭少爺_${root.ShitouReleaseV50.displayCode}_DRAX.csv`);}
 else save(new Blob([[root.ShitouReleaseV50.release,'多方進場二次篩選：'+Entry.LABELS[entryMode()],...selectedRows().map(x=>R.text(x.analysis))].join('\n\n')],{type:'text/plain;charset=utf-8'}),`石頭少爺_${root.ShitouReleaseV50.displayCode}_研究戰報.txt`);
 return data;
}
async function copy(value,button){try{await navigator.clipboard.writeText(String(value));button.textContent='已複製';}catch(_){const box=el('textarea',String(value));box.readOnly=true;button.after(box);box.select();button.textContent='請長按選取複製';}}
function alertControls(a){const plan=a.foundation.alertPlan,box=el('div');box.className='research-alerts';for(const [label,value] of [['價格高於',plan.priceAbove.input],['價格低於',plan.priceBelow.input],['單日漲幅超過',plan.dayGainPercentInput],['單日跌幅超過',plan.dayLossPercentInput]]){const button=el('button',label+'：'+(value===null?'尚無有效價位':label.startsWith('價格')?R.fmt(value):String(value)));button.type='button';button.disabled=value===null;button.onclick=()=>copy(label.startsWith("價格")?R.fmt(value):value,button);box.appendChild(button);}const all=el('button','複製四欄'),link=el('a','開啟 DRAX');all.type='button';all.onclick=()=>copy([`股票 ${a.code}｜${a.date}`,`價格高於 ${R.fmt(plan.priceAbove.input)}`,`價格低於 ${R.fmt(plan.priceBelow.input)}`,`單日漲幅超過 ${plan.dayGainPercentInput??'未知'}`,`單日跌幅超過 ${plan.dayLossPercentInput??'未知'}`,'平台語意待確認；待手動設定'].join('\n'),all);link.href='https://drax.tw/';link.target='_blank';link.rel='noopener noreferrer';box.append(all,link);return box;}
async function preview(analyses,{stockMode=false,detail=false,chartOnly=false,watermark=false}={}){if(!analyses.length)return;const token=++previewSerial,query=stockQuerySerial;root.ShitouImageShareV1?.clear();await Promise.all(analyses.map(a=>root.ShitouKronosData?.ensure(a)));if(document.fonts?.ready)await document.fonts.ready;if(token!==previewSerial||query!==stockQuerySerial)return null;
 const pages=analyses.flatMap(a=>{const metrics=stockMode&&latestStockQuery?.analysis===a?latestStockQuery.metrics:null;
 if(chartOnly){const c=R.candlePage(a,{displayCode:root.ShitouReleaseV50.displayCode,watermark});return c?[c]:[];}
 return R.pages(a,{displayCode:root.ShitouReleaseV50.displayCode,stockMetrics:metrics,stockMode,detail,watermark});});
 return root.strongStockShowPagesV47(pages,{title:chartOnly?'四策略研究｜結構證據圖':'四策略研究｜白話行動指南',prefix:root.ShitouReleaseV50.displayCode+(stockMode?'_個股研究':'_研究')+(chartOnly?'_結構圖':''),date:analyses[0].date,kind:'v8-research',note:stockMode?'個股研究不列入濾網排名｜非買進訊號':'精簡摘要僅供研究觀察；原榜資格與排序保留。'});}
function mountStock(){by('researchStock')?.remove();}
function setFlags(next){flags=U.flags({...flags,...next});cache.clear();seen.clear();records.clear();revision++;try{localStorage.setItem('shitou-research-flags-v1',JSON.stringify(flags));}catch(_){}const snapshot=root.ShitouSelectionDataV2?.getSnapshot?.();if(snapshot){const results=[...sourceRecords].map(([code,data])=>({ok:true,code,data}));capture({snapshot,items:results.map(x=>({code:x.code})),results});}if(etf912Mode){if(etf912Report){captureStockQuery(etf912Report);mountStock(etf912Report);}}else if(typeof lastReportData!=='undefined'&&lastReportData){captureStockQuery(lastReportData);mountStock(lastReportData);}schedule();return {...flags};}
function render(){by('researchPanel')?.remove();}
function mount(){by('researchPanel')?.remove();}
for(const name of ['buildReportText','buildReportTextV32','buildLegacyReportText']){const old=root[name];if(typeof old==='function')root[name]=function(input,...args){const out=old.call(this,input,...args);if(!flags.fourModelsEnabled&&!flags.threeDayStructureEnabled&&!flags.granvilleContextEnabled&&!flags.candlePatternEnabled&&!flags.dualScanEnabled&&!flags.alertPlanEnabled)return out;return typeof out==='string'&&!out.includes('【V8研究附錄】')?out+'\n\n【V8研究附錄】\n'+R.text(forReport(input)):out;};}
// V9.12 ETF manual-only adapter: isolated official ETF catalog, never a scanner candidate.
const ETF912_CODES=Object.freeze({'0050':'元大台灣50','0056':'元大高股息','006208':'富邦台50','00878':'國泰永續高股息','00919':'群益台灣精選高息'});
let etf912Report=null,etf912OriginalGetter=null,etf912GetterInstalled=false,etf912Mode=false;
const etf912Hidden=new Map();
const etf912Base=()=>new URL('./data/etf/',globalThis.location.href).href;
async function etf912JSON(url){
 const r=await fetch(url,{cache:'no-store',headers:{Accept:'application/json'}});
 if(!r.ok||!/json/i.test(r.headers.get('content-type')||''))throw Error('ETF 官方研究資料無法讀取（HTTP '+r.status+'）。尚未發布就不使用舊價格。');
 return r.text();
}
function etf912Valid(report,entry,date,code){
 const bars=report.dailySeries;
 if(report.schema!=='SHITOU_ETF_DAILY_RESEARCH_V912'||report.etfResearchOnly!==true||report.securityType!=='ETF'||report.stock!==code||
 report.market!=='TWSE'||report.closeDate!==date||report.marketDate!==date||report.completed!==true||report.isComplete!==true||
 report.volumeUnit!=='shares'||report.dailySeriesMeta?.volumeUnit!=='shares'||report.dailySeriesMeta?.source!=='TWSE_STOCK_DAY_OFFICIAL_ETF'||
 report.dailySeriesMeta?.onlyCompletedBars!==true||report.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC'||
 report.priceAdjustment?.verified!==true||report.monthlyPass!==null||report.entry!==null||!Array.isArray(bars)||bars.length!==entry.bars||
 report.etfSourceAudit?.type!=='TWSE_OFFICIAL_ETF'||report.etfSourceAudit.asOf!==date||
 report.etfSourceAudit.noSyntheticPrices!==true||!Array.isArray(report.etfSourceAudit.sourceMonths)||!report.etfSourceAudit.sourceMonths.length||
 report.etfSourceAudit.sourceMonths.some(x=>!/^https:\/\/www\.twse\.com\.tw\/rwd\/zh\/afterTrading\/STOCK_DAY\?/.test(x.source)||!/^[a-f0-9]{64}$/.test(x.sourceSha256)))
 throw Error('ETF 的代號、交易日、單位、價格來源或基金身分驗證失敗');
 if(!bars.every((b,i)=>b&&/^\d{4}-\d{2}-\d{2}$/.test(b.date)&&b.date<=date&&(!i||bars[i-1].date<b.date)&&
 ['open','high','low','close'].every(k=>Number.isFinite(b[k])&&b[k]>0)&&Number.isInteger(b.volume)&&b.volume>0&&
 b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)))throw Error('ETF 日 K 資料缺漏或成交單位異常');
 if(bars.at(-1)?.date!==date||bars.at(-1).close!==report.close||report.close!==entry.close)throw Error('ETF 最新收盤日或收盤價與研究清單不一致');
 return report;
}
async function etf912Load(code){
 const base=etf912Base(),manifest=JSON.parse(await etf912JSON(base+'manifest.json?fresh='+Date.now()));
 if(manifest.schema!=='SHITOU_ETF_MANIFEST_V912'||manifest.verified!==true||manifest.securityType!=='ETF'||manifest.selectionEligible!==false||
 manifest.scannerUniverseModified!==false||! /^\d{4}-\d{2}-\d{2}$/.test(manifest.date))throw Error('ETF 官方資料清單未通過核驗');
 const entry=manifest.instruments?.[code];
 if(!entry||entry.ready!==true||entry.bars<63||entry.type!=='ETF'||entry.market!=='TWSE'||entry.path!==manifest.date+'/'+code+'.json'||entry.name!==ETF912_CODES[code]||!/^[a-f0-9]{64}$/.test(entry.sha256))throw Error('ETF '+code+' 尚未加入官方行情研究檔；不使用普通股資料替代');
 const market=JSON.parse(await etf912JSON(new URL('./data/market/latest.json?fresh='+Date.now(),root.location.href).href));
 if(market.tradeDateIso!==manifest.date)throw Error('ETF 官方封存尚未同步最近市場完成日（'+market.tradeDateIso+'），不使用舊價');
 const snapshot=root.ShitouSelectionDataV2?.getSnapshot?.();
 if(snapshot?.date&&snapshot.date!==manifest.date)throw Error('ETF '+code+' 與一般股票行情日期不同，暫停混用，等待盤後同步');
 const content=await etf912JSON(base+entry.path+'?revision='+entry.sha256);
 const bytes=new TextEncoder().encode(content),digest=await crypto.subtle.digest('SHA-256',bytes);
 const hash=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
 if(hash!==entry.sha256)throw Error('ETF 官方研究檔 SHA256 驗證失敗');
 return etf912Valid(JSON.parse(content),entry,manifest.date,code);
}
function etf912HideOldResult(hide){
 const result=by('result');if(!result)return;
 for(const child of [...result.children]){
  if(child.id==='researchStock'||child.id==='etf912Notice'||child.id==='stockReportActionsPanel')continue;
  if(hide&&!child.hasAttribute('data-etf912-old-hidden')){child.setAttribute('data-etf912-old-hidden',child.hidden?'true':'false');child.hidden=true;}
  if(!hide&&child.hasAttribute('data-etf912-old-hidden')){child.hidden=child.getAttribute('data-etf912-old-hidden')==='true';child.removeAttribute('data-etf912-old-hidden');}
 }
}
function etf912Actions(hide){
 const panel=by('stockReportActionsPanel');if(!panel)return;
 const safe=new Set(['stockLifeReportButton','stockMagicKlineReportButton']);
 for(const node of panel.querySelectorAll('button'))if(!safe.has(node.id)){
  if(hide&&!etf912Hidden.has(node)){etf912Hidden.set(node,node.hidden);node.hidden=true;}
 }
 if(!hide){for(const [node,hidden] of etf912Hidden)node.hidden=hidden;etf912Hidden.clear();}
}
function etf912InstallGetter(){
 if(!etf912GetterInstalled){etf912OriginalGetter=root.shitouGetLastReportV82;root.shitouGetLastReportV82=()=>etf912Mode?etf912Report:etf912OriginalGetter?.();etf912GetterInstalled=true;}
}
function etf912Attach(report){
 const result=by('result');if(!result)throw Error('查詢結果區尚未建立');
 etf912Report=report;
 etf912InstallGetter();etf912Actions(true);
 root.ShitouWorkspaceV831?.closeReport();
 result.style.display='block';
 etf912HideOldResult(true);
 by('etf912Notice')?.remove();
 const n=el('p','ETF 盤後技術研究｜'+report.name+'（'+report.stock+'）｜完成交易日 '+report.closeDate+'｜此處生命線是價格型態參考，不是主力成本；不含淨值、折溢價、收益分配、營收籌碼或策略入選資格。');
 n.id='etf912Notice';n.setAttribute('role','status');n.style.cssText='padding:12px;border:1px solid #71CFFF;border-radius:10px;line-height:1.7;';
 result.prepend(n);
 captureStockQuery(report,{activate:true});mountStock(report);
 root.ShitouWorkspaceV831?.select('stock');root.ShitouWorkspaceV831?.renderSummary();
}
const oldAnalyze=root.analyzeStock;if(typeof oldAnalyze==='function')root.analyzeStock=async function(...args){
 if(by('searchButton')?.disabled)return;
 const requested=String(by('stockInput')?.value||'').trim();
 if(/^00\d{2,4}$/.test(requested)){
  const serial=++stockQuerySerial;etf912Mode=true;etf912Report=null;etf912InstallGetter();clearStockQuery();etf912HideOldResult(true);etf912Actions(true);by('etf912Notice')?.remove();
  const result=by('result');if(result)result.style.display='none';root.ShitouWorkspaceV831?.renderSummary();
  try{
   const report=await root.ShitouQueryRuntime.deadline(()=>etf912Load(requested),25000,'ETF 官方研究資料讀取超時');
   if(serial!==stockQuerySerial||String(by('stockInput')?.value||'').trim()!==requested)return null;
   etf912Attach(report);return report;
  }catch(e){
   if(serial!==stockQuerySerial||String(by('stockInput')?.value||'').trim()!==requested)return null;
   etf912Report=null;clearStockQuery();
   if(result){result.style.display='block';const n=el('p','ETF '+requested+'：'+e.message+'。未使用模擬價格，亦未修改策略濾網。');n.id='etf912Notice';n.setAttribute('role','alert');result.prepend(n);}
   root.ShitouWorkspaceV831?.renderSummary();return null;
  }
 }
 etf912Mode=false;etf912Report=null;etf912HideOldResult(false);etf912Actions(false);by('etf912Notice')?.remove();
 const seq=++stockQuerySerial;
 const stockInput=by('stockInput'),hasSearch=!!(stockInput?.value?.trim()||!stockInput);
 const previous=typeof lastReportData!=='undefined'?lastReportData:null;
 clearStockQuery();
 try{
  const result=await oldAnalyze.apply(this,args);
  const newest=typeof lastReportData!=='undefined'?lastReportData:null;
  // The original UI can return before resetting lastReportData on empty input.
  // Never re-use an older query after a failed or empty search.
  if(seq===stockQuerySerial&&hasSearch&&newest&&newest!==previous&&by('result')?.style.display==='block'){
   let prepared;
   try{prepared=await root.ShitouQueryRuntime.deadline(()=>prepareStockQuery(newest),22000,'研究補充資料超時，主結果仍可閱讀；可稍後重新分析。');}
   catch(e){prepared={...newest,researchAcquisitionError:e.message,researchInputErrors:[...(newest.researchInputErrors||[]),e.message]};}
   if(seq===stockQuerySerial)safely(()=>{captureStockQuery(prepared,{activate:true});mountStock(prepared);});
  }
  return result;
 }catch(e){if(seq===stockQuerySerial)clearStockQuery();throw e;}
};
function active(){return flags.fourModelsEnabled||flags.threeDayStructureEnabled||flags.granvilleContextEnabled||flags.candlePatternEnabled||flags.dualScanEnabled||flags.alertPlanEnabled;}
function appendScanText(kind,scan,out,rows=scan?.candidates||[]){if(!active()||typeof out!=='string'||out.includes('【V8研究附錄】'))return out;const list=rows.map(c=>safely(()=>forReport(c))).filter(Boolean);return out+'\n\n【V8研究附錄】\n'+list.map(R.text).join('\n\n');}
function pagesForScan(kind,scan,options={}){if(!active())return [];const rows=options.rows||scan?.candidates||[],limit=options.limit===undefined?rows.length:options.limit;return rows.slice(0,limit).flatMap(c=>{const a=safely(()=>forReport(c));return a?R.pages(a,{displayCode:root.ShitouReleaseV50.displayCode,watermark:options.watermark}):[];});}
root.ShitouResearchIntegration=Object.freeze({isSourceRetained:code=>String(latestStockQuery?.analysis?.code||'')===String(code)||[...baselines.values()].some(b=>b.entries.some(x=>x.code===String(code))),appendScanText,pagesForScan,bind,capture,forReport,prepareStockQuery,mountStock,baseline,ranking,selectedRows,exportData,preview,captureStockQuery,clearStockQuery,getCurrentStock:()=>latestStockQuery&&({analysis:latestStockQuery.analysis,metrics:latestStockQuery.metrics,source:latestStockQuery.source}),setFlags,getFlags:()=>({...flags}),getState:()=>({identity,date,records:[...records.values()],baselines:[...baselines],cacheSize:cache.size}),sync,render});
mount();const snapshot=root.ShitouSelectionDataV2?.getSnapshot?.();if(snapshot)bind(snapshot);
for(const id of ['momentumResult','dayTradeResult','strongStockResult','towerGoldPanel','restaurantResult','structureResult']){const host=by(id);if(host)new MutationObserver(changes=>{if(changes.some(c=>!c.target.closest?.('.research-inline')))schedule();}).observe(host,{childList:true,subtree:true});}
render();
})(globalThis);

