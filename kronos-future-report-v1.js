/* One-click 20-session PNGs. Independent of one-day forecasts and wave/entry decisions. */
(function(root,factory){const node=typeof module==='object'&&module.exports,api=factory(root,node?require('./kronos-future-core-v1'):root.ShitouKronosFutureCore,node?require('./elliott-wave-visual-v1'):root.ShitouElliottVisual,node?require('./kronos-future-shares-v873'):root.ShitouFutureShares);if(node)module.exports=api;else root.ShitouKronosFutureReport=api;})(globalThis,function(root,C,V,S){
'use strict';
const Copy=typeof module==='object'&&module.exports?require('./report-beginner-copy-v88.js'):globalThis.ShitouReportCopyV88;
const explain=value=>Copy?Copy.line(value):String(value??'');
const VERSION='KRONOS_FUTURE_REPORT_V88_1',W=1284,H=2778,P=V.PHONE_PALETTE,models=new Map();let opening=false,revision=0,active=null;
const money=x=>Number.isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'未取得';
function render(source,forecast,{document:doc=root.document,watermarked=false}={}){
 const m=C.evaluate(source,forecast);if(m.state!=='READY')throw Error(m.reason);const shares=S.evaluate(source,forecast);if(shares.state==='UNSUPPORTED')throw Error(shares.reason);const market=shares.instrument.type==='index',canvas=doc.createElement('canvas');canvas.width=W;canvas.height=H;const x=canvas.getContext('2d'),boxes=[],texts=[],logicalTexts=[];
 const font=(size,bold)=>{x.font=`${bold?750:500} ${size}px "Noto Sans CJK TC","Noto Sans TC","Microsoft JhengHei",sans-serif`;x.textBaseline='top';x.textAlign='left';};
 const wrap=(s,width,size,bold=false)=>{font(size,bold);const lines=[];for(const paragraph of explain(s).split('\n')){let row='';for(const token of paragraph.match(/\d{4}-\d{2}-\d{2}|\d+(?:,\d{3})*(?:\.\d+)?|[A-Za-z]+|[\s\S]/g)||[]){if(row&&x.measureText(row+token).width>width){lines.push(row);row=token;}else row+=token;}lines.push(row);}return lines;};
 const text=(s,left,top,width,size=36,color=P.ink,bold=false)=>{logicalTexts.push(explain(s));const rows=wrap(s,width,size,bold),step=size+12;font(size,bold);x.fillStyle=color;rows.forEach((row,i)=>{x.fillText(row,left,top+i*step);texts.push({text:row,left,right:left+x.measureText(row).width,top:top+i*step,bottom:top+i*step+size,size,color,bold});});return top+rows.length*step;};
 const card=(name,top,height,fill='#fff')=>{x.fillStyle=fill;x.strokeStyle=P.border;x.lineWidth=2;x.beginPath();x.roundRect(40,top,1204,height,24);x.fill();x.stroke();boxes.push({name,top,bottom:top+height});};
 const heading=(s,top,color=P.teal)=>{for(const size of [43,41,39,37])if(wrap(s,1136,size,true).length===1)return text(s,74,top,1136,size,color,true);throw Error('預測圖片標題超出手機範圍');};
 const body=(lines,top,bottom)=>{for(const size of [40,38,36]){if(top+lines.reduce((n,s)=>n+wrap(s,1136,size).length*(size+12)+3,0)>bottom)continue;for(const s of lines)top=text(s,74,top,1136,size)+3;return top;}throw Error('預測圖片說明超出手機範圍');};
 x.fillStyle=P.canvas;x.fillRect(0,0,W,H);text('石頭少爺・未來K棒走勢預測',44,35,1196,36,P.teal,true);text(root.ShitouReleaseV50?.displayCode||'V8.8',1030,87,210,29,P.teal,true);
 const name=(source.name||(market?'臺灣加權股價指數':m.code))+'（'+m.code+'）';let titleSize=58;while(titleSize>40&&wrap(name,1196,titleSize,true).length>1)titleSize-=2;text(name,44,122,1196,titleSize,P.ink,true);
 text('盤後基準 '+m.date+'｜收盤 '+money(m.close)+(market?' 點':' 元'),44,196,1196,36);
 card('summary',268,177,'#f7fbff');heading('未來20日：模型目前怎麼看？',288);body([m.summary],352,431);
 card('chart',465,1125);heading('歷史K棒＋未來20個交易日模擬',488,P.ink);text(m.candlePath?'實心＝歷史｜框線＝一條模擬走法｜藍線＝多種走法的中間位置':'實心＝歷史K棒｜藍線＝多種收盤走法的中間位置',74,552,1136,28,P.muted);text('深色帶＝中間一半走法；淺色帶＝中間八成走法，不是實際勝率。',74,586,1136,28,P.muted);
 const history=m.history.slice(-45),all=history.flatMap(b=>[b.high,b.low]).concat(m.closePaths.flat(),m.candlePath?m.candlePath.bars.flatMap(b=>[b.high,b.low]):[]),lo=Math.min(...all),hi=Math.max(...all),pad=Math.max((hi-lo)*.08,hi*.005),min=lo-pad,max=hi+pad,left=140,top=654,pw=1050,ph=630,step=pw/(history.length+20),xp=i=>left+(i+.5)*step,yp=v=>top+ph-(v-min)/(max-min)*ph,cut=left+history.length*step;
 x.fillStyle='#fff8ec';x.fillRect(cut,top,1195-cut,ph);text('真實歷史',190,617,390,30,P.teal,true);text('未來：模型模擬',cut+9,617,350,30,P.amber,true);
 for(let i=0;i<5;i++){const yy=top+i*ph/4;x.strokeStyle=P.grid;x.lineWidth=1;x.beginPath();x.moveTo(left,yy);x.lineTo(1195,yy);x.stroke();text(money(max-(max-min)*i/4),44,yy-12,92,21,P.muted);}
 const line=(points,color,width=2)=>{x.strokeStyle=color;x.lineWidth=width;x.beginPath();points.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.stroke();};
 const candle=(b,i,hollow=false)=>{const xx=xp(i),color=b.close>=b.open?P.candleBull:P.candleBear;line([[xx,yp(b.high)],[xx,yp(b.low)]],color,2);x.strokeStyle=color;x.lineWidth=2;x.fillStyle=hollow?'#fff8ec':color;const y=yp(Math.max(b.open,b.close)),height=Math.max(2,Math.abs(yp(b.open)-yp(b.close)));x.fillRect(xx-4.5,y,9,height);if(hollow)x.strokeRect(xx-4.5,y,9,height);};
 x.save();x.beginPath();x.rect(left,top,pw,ph);x.clip();history.forEach((b,i)=>candle(b,i));
 for(const[lower,upper,color]of [['p10','p90','#dbe8fb'],['p25','p75','#adc9ee']]){x.fillStyle=color;x.beginPath();x.moveTo(xp(history.length-1),yp(m.close));m.bands.forEach((b,i)=>x.lineTo(xp(history.length+i),yp(b[upper])));[...m.bands].reverse().forEach((b,i)=>x.lineTo(xp(history.length+19-i),yp(b[lower])));x.closePath();x.fill();}
 for(const path of m.closePaths)line([[xp(history.length-1),yp(m.close)],...path.map((v,i)=>[xp(history.length+i),yp(v)])],'rgba(35,85,155,.14)',1);
 if(m.candlePath)m.candlePath.bars.forEach((b,i)=>candle(b,history.length+i,true));
 line([[xp(history.length-1),yp(m.close)],...m.bands.map((b,i)=>[xp(history.length+i),yp(b.median)])],P.blue,5);x.restore();
 x.setLineDash([8,7]);line([[cut,top-6],[cut,1410]],P.amber,2);x.setLineDash([]);
 const vmax=Math.max(...history.map(b=>b.volume),1);history.forEach((b,i)=>{x.fillStyle=b.close>=b.open?P.candleBull:P.candleBear;x.fillRect(xp(i)-4.5,1396-b.volume/vmax*85,9,b.volume/vmax*85);});text('歷史成交量',75,1315,250,24,P.muted);text(history[0].date,left,1413,280,25,P.muted);text(m.date,cut-150,1451,280,25,P.muted);text(m.targetDates.at(-1),995,1413,220,25,P.muted);
 const horizonDistributions=C.horizonDistributions(source,forecast);horizonDistributions.rows.filter(r=>r.horizon!==20).forEach((r,i)=>text('第'+r.horizon+'交易日收盤中間八成：'+money(r.p10)+'～'+money(r.p90)+(market?'點':'元')+'（非盤中高低）',74,1488+i*32,1136,28,P.muted));
 text('Kronos模型：'+m.sampleCount+' 種模擬走法｜'+m.targetDates[0]+'～'+m.targetDates.at(-1),44,1590,1196,31,P.teal,true);
 const last=m.bands.at(-1),metricStrings=[],metrics=[['第20日中間價格',[last.median]],['中間一半走法',[last.p25,last.p75]],['中間八成走法',[last.p10,last.p90]]];
 boxes.push({name:'metrics',top:1628,bottom:1774});metrics.forEach(([label,values],i)=>{const xx=40+i*408;x.fillStyle='#fff';x.strokeStyle=P.border;x.lineWidth=2;x.beginPath();x.roundRect(xx,1628,388,146,22);x.fill();x.stroke();text(label,xx+20,1639,348,28,P.muted,true);if(values.length===1){const value=money(values[0]);metricStrings.push(value);text(value,xx+20,1692,348,44,P.blue,true);}else{const lower=money(values[0])+'～',upper=money(values[1]);metricStrings.push(lower,upper);text(lower,xx+20,1677,348,40,P.blue,true);text(upper,xx+20,1722,348,40,P.blue,true);}});
 text('以上是第20日的模擬收盤分布，不是買價、停損或保證目標。',44,1787,1196,28,P.muted);
 card('shares',1826,594);heading('模型模擬占比｜三排百分比，告訴你模擬分歧有多大',1842);
 if(shares.state==='READY'){
  const bandNumber=v=>market?money(v):v.toFixed(2),lower=bandNumber(shares.band.lower),upper=bandNumber(shares.band.upper),unit=shares.instrument.unit;
  text('三排都比較指定日收盤，範圍 '+lower+'～'+upper+' '+unit,74,1898,1136,36,P.ink,true);
  text('模擬收盤高於'+upper+unit+'，列為「偏多」。',74,1946,1136,36,P.bull,true);
  text('收盤在'+lower+'～'+upper+unit+'（含邊界），列為「盤整」。',74,1994,1136,36,P.ink,true);
  text('模擬收盤低於'+lower+unit+'，列為「偏空」。',74,2042,1136,36,P.bear,true);
  text('下個交易日收盤：'+shares.rows[0].denominator+'種模擬中，有'+shares.rows[0].counts[1]+'種在範圍內；三排共用此範圍。',74,2090,1136,28,P.muted);
  const columns=[74,370,650,930],widths=[260,240,240,240],labels=['時間（交易日）','偏多占比','盤整占比','偏空占比'],colors=[P.muted,P.bull,P.muted,P.bear];labels.forEach((label,i)=>text(label,columns[i],2132,widths[i],30,colors[i],true));
  shares.rows.forEach((row,i)=>{const y=2174+i*52;text(row.horizon===1?'下一交易日':'第'+row.horizon+'交易日',columns[0],y+4,widths[0],36,P.ink,true);row.displayPercent.forEach((p,j)=>text(p,columns[j+1],y,widths[j+1],44,colors[j+1],true));});
  text('分類非買價／停損／目標價；占比非實際勝率或市場保證。',74,2340,1136,28,P.muted);
  text('只比收盤位置，中途仍可能大漲大跌，不是低買高賣的獲利區間。',74,2380,1136,28,P.muted);
 }else{
  body(['新增占比尚未完成：'+shares.reason,'本次不填入百分比，原有模型走法與價位保持原樣。','請先核對資料，再重新產生統計。'],1920,2400);
 }
 card('planning',2432,240,'#f7fbff');heading('第20日怎麼看？接著怎麼做？',2448);
 const interpretation=shares.state==='READY'?shares.rows.at(-1).line:'新增占比仍待核對，先看原報告條件。';
 body(market?[interpretation,'還沒買：先看大盤，再核對個股自己的條件。','已持有：依個股原停損與部位計畫處理。']:[interpretation,'還沒買：核對原買進條件；模擬價不是買價。','已持有：原停損與部位計畫優先，模型僅作輔助。'],2507,2672);
 text('1284×2778｜'+(root.ShitouReleaseV50?.displayCode||'V8.8')+'｜Kronos真實20日取樣',44,2686,1196,28,P.muted);
 text(market?'大盤占比不等於每一檔股票的漲跌機率；取樣未證實能預測漲跌。':'歷史未還原價，公司行動未完整核對；模型僅供研究。',44,2730,1196,28,P.amber,true);
 const noClipping=texts.every(t=>t.left>=0&&t.right<=W&&t.top>=0&&t.bottom<=H),noOverlap=boxes.every((b,i)=>!i||b.top>=boxes[i-1].bottom),noCardOverflow=boxes.every(b=>texts.filter(t=>t.top>=b.top&&t.top<b.bottom).every(t=>t.bottom<=b.bottom));if(!noClipping||!noOverlap||!noCardOverflow)throw Error('未來K棒圖片超出手機安全範圍');
 if(watermarked)(root.ShitouReportWatermark||(typeof require==='function'?require('./report-watermark-v84'):null)).apply(canvas,market?'market':'stock');
 const baseline={raw:{date:m.date,close:m.close,median:last.median,p25:last.p25,p75:last.p75,p10:last.p10,p90:last.p90,sampleCount:m.sampleCount,targetDates:m.targetDates,historySignature:forecast.historySignature,displaySignature:forecast.execution.displaySignature},display:{header:texts.find(t=>t.top===196)?.text,prices:metricStrings,axes:texts.filter(t=>t.left===44&&t.size===21).map(t=>t.text),dates:texts.filter(t=>[1413,1451].includes(t.top)&&/^\d{4}-\d{2}-\d{2}$/.test(t.text)).map(t=>t.text)}};
 const outside=texts.filter(t=>t.top<465||t.top>=1540),noTextOverlap=outside.every((a,i)=>outside.slice(i+1).every(b=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top));if(!noTextOverlap)throw Error('新版說明文字互相重疊');
 const audit={wordingVersion:Copy?.VERSION,version:VERSION,release:root.ShitouReleaseV50?.displayCode||'V8.8',horizonDistributions,shares,baseline,logicalTexts,noTextOverlap,kind:market?'market':'stock',code:m.code,date:m.date,close:m.close,width:W,height:H,watermarked,modelRun:true,executionVerified:true,identity:m.identity,model:m,sourceHistorySignature:forecast.historySignature,execution:forecast.execution,boxes,textBoxes:texts,noClipping,noOverlap,noCardOverflow};canvas.dataset.futureReportAudit=JSON.stringify(audit);canvas.dataset.researchAudit=JSON.stringify(audit);canvas.dataset.fullBleed='true';canvas.dataset.iphoneFullScreen='1284x2778';canvas.dataset.shareAsSingleImage='true';return canvas;
}
const MIRROR_BASE='https://liu060703-dev.github.io/VIP-6-SEARCH-Delay/';
async function read(path,baseOverride=null){const base=baseOverride||root.document?.baseURI||'https://future.invalid/',url=new URL('./'+path,base);url.searchParams.set('future',Date.now());const r=await(root.ShitouMarketFreshness?.getJSON?root.ShitouMarketFreshness.getJSON(url.href,{attempts:2,timeout:15000}):root.fetch(url.href,{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('資料載入失敗 HTTP '+r.status);return r.json();}));return r;}
async function artifact(entry,code,baseOverride=null){if(entry.path!==(code==='TAIEX'?'TAIEX.json':'stocks/'+code+'.json'))throw Error('模型資料路徑與股票不符');const url=new URL('./data/kronos-future/'+entry.path,baseOverride||root.document.baseURI);url.searchParams.set('future',Date.now());const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);try{const r=await root.fetch(url.href,{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('20日模型尚未完整更新，請稍後再試。');const body=await r.text(),digest=[...new Uint8Array(await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(body)))].map(v=>v.toString(16).padStart(2,'0')).join('');if(digest!==entry.sha256)throw Error('模型檔案尚未完整同步，請稍後重新產生。');return JSON.parse(body);}finally{clearTimeout(timer);}}
function stockPayload(){const original=root.shitouGetLastReportV82?.();if(!original)throw Error('請先完成個股查詢，再產生未來K棒圖片。');if(root.ShitouSimpleStockReport?.matchesCurrentStockInput&&!root.ShitouSimpleStockReport.matchesCurrentStockInput(root.document.getElementById('stockInput')?.value,original))throw Error('股票輸入已變更，請先查詢這檔股票。');const current=root.ShitouResearchIntegration?.getCurrentStock?.(),s=current?.source,same=s&&String(s.stock||s.code)===String(original.stock||original.code)&&s.closeDate===original.closeDate&&s.close===original.close;return {original,source:same?s:original};}
function stockSelectionKey(){const p=stockPayload(),s=p.source;return [String(s.stock||s.code),s.market,s.closeDate,s.close].join('|');}
function stockIdentity(){const p=stockPayload(),s=p.source;return [String(s.stock||s.code),s.market,s.closeDate,s.close,root.ShitouForecastPreview.signature((s.canonicalBars||s.dailySeries||[]).slice(-160))].join('|');}
function updateMessage(sourceDate,catalog,update,now=Date.now()){
 const dates='行情 '+sourceDate+'；20日模型 '+(catalog?.asOf||'尚未取得')+'。';
 const stamp=Date.parse(update?.updatedAt),current=update?.schema==='shitou-kronos-future-update-v1'&&update.marketDate===sourceDate&&Number.isFinite(stamp)&&now>=stamp&&now-stamp<=6*60*60*1000;
 if(!current)return dates+'最新20日模型尚未同步，尚無可確認的更新進度；目前不使用舊模型產圖。';
 if(update.state==='RUNNING')return dates+(update.stage==='SOURCES'?'正在同步官方行情與歷史日K，完成同日核對後才計算20日模型。':'同日20日模型更新中，正在計算與核對，完成發布後才能產圖。');
 if(update.state==='FAILED')return dates+'本次20日模型更新失敗。'+(typeof update.reason==='string'?update.reason.slice(0,160):'')+'系統會依排程重試，目前不使用舊模型產圖。';
 return dates+'同日模型已完成核對，網站檔案仍待同步；請重新整理後再產圖。';
}
function status(kind,value){const e=root.document?.getElementById(kind==='market'?'futureMarketStatus':'futureStockStatus');if(e)e.textContent=value;}
async function open(kind='stock',watermarked=false){if(opening)return null;opening=true;const token=++revision,buttons=[...root.document.querySelectorAll('[data-future-export-button]')];buttons.forEach(b=>{b.disabled=true;b.setAttribute('aria-busy','true');});try{
 status(kind,'正在核對同日行情與20日模型，產生手機版圖片…');let source,selection=null;
 if(kind==='stock'){selection=stockSelectionKey();const p=stockPayload();source=root.ShitouResearchIntegration?.prepareStockQuery?await root.ShitouResearchIntegration.prepareStockQuery(p.source):p.source;if(stockSelectionKey()!==selection)throw Error('查詢已更新，請重新產生目前股票的圖片。');}
 else source=await read('data/index/TAIEX.json');
 if(root.ShitouMarketFreshness?.historyStatus(source).stale)throw Error('最新盤後行情尚未同步，請更新行情後再產生圖片。');
 const code=String(source.stock||source.code||source.instrumentType);
 let catalog=await read('data/kronos-future/manifest.json').catch(()=>null),artifactBase=null;
 const canMirror=!(root.document?.baseURI||'').startsWith(MIRROR_BASE);
 if((!catalog||catalog.schema!=='shitou-kronos-future-catalog-v1'||catalog.asOf!==source.closeDate)&&canMirror){
  const mirrorCatalog=await read('data/kronos-future/manifest.json',MIRROR_BASE).catch(()=>null);
  if(mirrorCatalog?.schema==='shitou-kronos-future-catalog-v1'&&mirrorCatalog.asOf===source.closeDate){catalog=mirrorCatalog;artifactBase=MIRROR_BASE;}
 }
 let forecast=null;
 if(catalog?.schema==='shitou-kronos-future-catalog-v1'&&catalog.asOf===source.closeDate){
  const entry=catalog.instruments?.[code];if(!entry)throw Error(catalog.unavailable?.[code]||'這檔股票的20日模型尚未完成更新。');
  forecast=models.get(entry.sha256);if(!forecast){forecast=await artifact(entry,code,artifactBase);models.set(entry.sha256,forecast);while(models.size>4)models.delete(models.keys().next().value);}
 }else if(kind==='market'&&code==='TAIEX'){
  let direct=await read('data/kronos-future/TAIEX.json').catch(()=>null);
  if((!direct||direct.asOf!==source.closeDate)&&canMirror)direct=await read('data/kronos-future/TAIEX.json',MIRROR_BASE).catch(()=>null);
  if(direct?.asOf===source.closeDate&&C.isFresh(direct)&&C.evaluate(source,direct).state==='READY')forecast=direct;
 }
 if(!forecast){const update=await read('data/kronos-future/update-status.json').catch(()=>null);throw Error(updateMessage(source.closeDate,catalog,update));}
 if(!C.isFresh(forecast))throw Error('這份模型已到更新時間，請等最新盤後模型完成後再產生圖片。');const validated=C.evaluate(source,forecast);if(validated.state!=='READY')throw Error(validated.reason);if(root.document.fonts?.ready)await root.document.fonts.ready;if(token!==revision||kind==='stock'&&stockSelectionKey()!==selection)throw Error('查詢已更新，請重新產生目前股票的圖片。');
 const c=render(source,forecast,{watermarked}),options={title:(kind==='market'?'大盤':'個股')+'未來K棒走勢預測',prefix:'石頭少爺_'+code+'_未來K棒走勢預測'+(watermarked?'_浮水印版':''),date:source.closeDate.replaceAll('-',''),kind:'future-'+kind,note:'真實20交易日模型取樣；1284×2778單張圖片，非買進通知。'};
 if(root.strongStockShowPagesV47)await root.strongStockShowPagesV47([c],options);else if(kind==='market'&&root.ShitouMarketSimpleReport){if(!await root.ShitouMarketSimpleReport.open(watermarked,c))throw Error('圖片預覽尚未完成，請重新產生。');}else throw Error('圖片預覽模組尚未載入。');
 if(kind==='stock'&&stockSelectionKey()!==selection){root.closeInfographicPreviewV3328?.();root.ShitouMarketSimpleReport?.close?.();throw Error('查詢已更新，請重新產生目前股票的圖片。');}
 const img=root.document.getElementById('imagePreviewImg')||root.document.querySelector('#simpleMarketReportDialog img');const filename=code+'_'+source.closeDate+'_新手版'+(watermarked?'_浮水印':'')+'.png';for(const link of root.document.querySelectorAll('#imageDownloadLink,#simpleMarketReportDialog a[download]'))link.download=filename;active={kind,selection,source,forecast,url:img?.src,identity:validated.identity,audit:JSON.parse(c.dataset.futureReportAudit)};status(kind,'已產生'+validated.sampleCount+'條真實路徑、未來20交易日圖片，可下載或分享。');return c;
 }catch(e){status(kind,e.message||'圖片暫時無法產生，請稍後再試。');return null;}finally{opening=false;buttons.forEach(b=>{b.disabled=false;b.removeAttribute('aria-busy');});}}
// Separate, on-demand research comparison; original forecast image stays unchanged.
function comparisonLayout(doc){
 if(doc.getElementById('timesfm-comparison-layout'))return;
 const css=doc.createElement('style');css.id='timesfm-comparison-layout';css.textContent=`
 [data-timesfm-compare],[data-timesfm-panel]{grid-column:1 / -1;min-width:0;max-width:100%;box-sizing:border-box}
 [data-timesfm-compare=market]{order:24}[data-timesfm-panel=market]{order:25}
 [data-timesfm-panel]{scroll-margin-top:140px}
 [data-timesfm-panel] [data-timesfm-cards]{display:none}
 [data-timesfm-panel] [data-timesfm-table]{display:table!important}
 @media(max-width:600px){
  [data-timesfm-panel=stock]{width:calc(100% + 58px);max-width:calc(100vw - 24px);justify-self:center}
  [data-timesfm-panel=market]{width:100%;justify-self:stretch}
  [data-timesfm-panel] [data-timesfm-table]{display:none!important}
  [data-timesfm-panel] [data-timesfm-cards]{display:grid;gap:10px}
 }
 `;doc.head.append(css);
}
const pct=v=>Number.isFinite(v)?(v>=0?'+':'')+v.toFixed(2)+'%':'—';
const medianDelta=(v,d)=>Number.isFinite(v)?money(v)+'（'+pct(d)+'）':'待核對';
const priceRange=(lo,hi)=>Number.isFinite(lo)&&Number.isFinite(hi)?money(lo)+'～'+money(hi):'待核對';
function comparisonFields(r){return [['Kronos 中間價',medianDelta(r.kronosMedian,r.kronosDelta)],['Kronos 可能範圍',priceRange(r.kronosP10,r.kronosP90)],['TimesFM 中間價',medianDelta(r.median,r.timesfmDelta)],['TimesFM 可能範圍',priceRange(r.p10,r.p90)],['Chronos-3 中間價',medianDelta(r.chronosMedian,r.chronosDelta)],['Chronos-3 可能範圍',priceRange(r.chronosP10,r.chronosP90)]];}
function comparisonCards(doc,rows){
 const container=doc.createElement('div');container.dataset.timesfmCards='true';
 for(const r of rows){const card=doc.createElement('section');card.dataset.timesfmCard=String(r.horizon);card.style.cssText='border:1px solid #a9b9ce;border-radius:9px;background:white;padding:10px;color:#18263b;min-width:0';container.append(card);
  const title=doc.createElement('strong');title.textContent=`第 ${r.horizon} 個交易日${r.direction?'｜'+r.direction:''}`;title.style.cssText='display:block;color:#17334f;margin-bottom:5px';card.append(title);
  const fields=comparisonFields(r);
  for(const [label,value] of fields){const row=doc.createElement('div');row.style.cssText='display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 10px;padding:5px 0;border-top:1px solid #dae2eb';const l=doc.createElement('span');l.textContent=label;l.style.cssText='font-size:14px;color:#33475f';const v=doc.createElement('b');v.textContent=value;v.dataset.timesfmValue='true';v.style.cssText='white-space:nowrap;font-variant-numeric:tabular-nums;font-size:15px;color:#18263b';row.append(l,v);card.append(row);}
 }
 return container;
}
function comparisonChart(doc,result,close){
 const rows=result.rows,paired=result.kronosComparable===true,third=result.thirdReady===true,figure=doc.createElement('figure');figure.style.cssText='margin:10px 0;padding:8px 4px;background:#fff;border:1px solid #bac8d8;border-radius:8px;min-width:0';
 const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 340 210');svg.setAttribute('role','img');svg.setAttribute('aria-label','未來四個交易日點位的收盤價估計比較，並非每日預測');svg.setAttribute('data-timesfm-chart',paired?'paired':'independent');svg.style.cssText='display:block;width:100%;height:auto;max-width:660px;margin:auto';figure.append(svg);
 const create=(tag,attrs,text)=>{const el=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,val] of Object.entries(attrs||{}))el.setAttribute(key,String(val));if(text!==undefined)el.textContent=text;svg.append(el);return el;};
 const values=[close,...rows.flatMap(r=>[r.p10,r.p90,...(paired?[r.kronosMedian]:[]),...(third?[r.chronosP10,r.chronosP90]:[])])],min=Math.min(...values),max=Math.max(...values),pad=Math.max((max-min)*.08,close*.002),low=min-pad,high=max+pad;
 const x=d=>54+d*13.7,y=v=>18+(high-v)/(high-low)*148,pt=(d,v)=>`${x(d).toFixed(2)},${y(v).toFixed(2)}`;
 const label=v=>v.toLocaleString('en-US',{maximumFractionDigits:close>=1000?0:2});
 for(let i=0;i<4;i++){const value=high-(high-low)*i/3,yy=y(value);create('line',{x1:x(0),y1:yy,x2:x(20),y2:yy,stroke:'#d8e1ec','stroke-width':1});create('text',{x:49,y:yy+4,'text-anchor':'end','font-size':10,fill:'#344764'},label(value));}
 create('polygon',{points:[pt(0,close),...rows.map(r=>pt(r.horizon,r.p90)),...rows.slice().reverse().map(r=>pt(r.horizon,r.p10))].join(' '),fill:'#c9e2f4','fill-opacity':.85,stroke:'#6096bc','stroke-width':.7,'data-timesfm-band':'p10-p90'});
 if(third)create('polygon',{points:[pt(0,close),...rows.map(r=>pt(r.horizon,r.chronosP90)),...rows.slice().reverse().map(r=>pt(r.horizon,r.chronosP10))].join(' '),fill:'#eadcf6','fill-opacity':.45,stroke:'#7e4b9e','stroke-width':.8,'stroke-dasharray':'2 2','data-chronos-band':'p10-p90'});
 create('line',{x1:x(0),y1:y(close),x2:x(20),y2:y(close),stroke:'#475569','stroke-dasharray':'2 4','stroke-width':1.5,'data-timesfm-baseline':'close'});
 create('polyline',{points:[pt(0,close),...rows.map(r=>pt(r.horizon,r.median))].join(' '),fill:'none',stroke:'#07558c','stroke-width':2.5,'stroke-linejoin':'round','data-timesfm-line':'timesfm'});
 if(paired)create('polyline',{points:[pt(0,close),...rows.map(r=>pt(r.horizon,r.kronosMedian))].join(' '),fill:'none',stroke:'#a65a08','stroke-width':2.3,'stroke-dasharray':'5 3','stroke-linejoin':'round','data-timesfm-line':'kronos'});
 if(third)create('polyline',{points:[pt(0,close),...rows.map(r=>pt(r.horizon,r.chronosMedian))].join(' '),fill:'none',stroke:'#713d92','stroke-width':2.5,'stroke-dasharray':'7 2 2 2','stroke-linejoin':'round','data-timesfm-line':'chronos'});
 create('circle',{cx:x(0),cy:y(close),r:3.2,fill:'#475569'});
 for(const r of rows){create('circle',{cx:x(r.horizon),cy:y(r.median),r:3.2,fill:'#07558c',stroke:'#fff','stroke-width':1,'data-timesfm-horizon':r.horizon});if(paired)create('rect',{x:x(r.horizon)-2.5,y:y(r.kronosMedian)-2.5,width:5,height:5,fill:'#a65a08',stroke:'#fff','stroke-width':.8,'data-kronos-horizon':r.horizon});if(third)create('circle',{cx:x(r.horizon),cy:y(r.chronosMedian),r:3.1,fill:'#713d92',stroke:'#fff','stroke-width':.8,'data-chronos-horizon':r.horizon});}
 for(const d of [0,1,3,5,20]){create('line',{x1:x(d),y1:166,x2:x(d),y2:171,stroke:'#60718a'});create('text',{x:x(d),y:d===1?194:181,'text-anchor':'middle','font-size':11,fill:'#24354b'},d===0?'今':String(d));}
 create('text',{x:195,y:207,'text-anchor':'middle','font-size':11,fill:'#24354b'},'交易日（點位間的連線僅供閱讀）');
 const legend=doc.createElement('figcaption');legend.style.cssText='font-size:13px;line-height:1.55;color:#18263b;padding:4px 7px';legend.textContent='藍線：TimesFM 中間價｜淺藍帶：TimesFM 可能範圍｜灰點線：今日收盤'+(paired?'｜棕虛線：Kronos 中間價（同歷史區間）':'')+(third?'｜紫虛線：Chronos-3 中間價｜淡紫帶：Chronos-3 可能範圍':'');figure.append(legend);
 const note=doc.createElement('p');note.style.cssText='font-size:13px;line-height:1.5;margin:4px 7px;color:#18263b';note.textContent='4個預測日期的連線，不代表中間每天結果；區間非實際保證。';figure.append(note);return figure;
}
async function comparison(kind,panel){
 const doc=root.document,token=Symbol('timesfm');comparisonLayout(doc);panel._comparisonToken=token;panel.replaceChildren();panel.hidden=false;
 const add=(tag,txt,parent=panel)=>{const e=doc.createElement(tag);e.textContent=txt;parent.append(e);return e;};
 add('strong','三套 AI 盤後走勢比較');const progress=add('p','正在核對同日官方行情與模型資料…');
 let selection=null;
 try{
  const mod=await import('./timesfm-research-v1.mjs?v=V9.65-CHRONOS1');const three=await import('./chronos-research-v1.mjs?v=V9.65-CHRONOS1');
  const text=async(path)=>{const r=await root.fetch(new URL('./'+path,doc.baseURI),{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('資料尚未同步');return r.text();};
  let source;
  if(kind==='stock'){selection=stockSelectionKey();panel._selection=selection;const p=stockPayload();source=root.ShitouResearchIntegration?.prepareStockQuery?await root.ShitouResearchIntegration.prepareStockQuery(p.source):p.source;}
  else source=JSON.parse(await text('data/index/TAIEX.json'));
  const code=String(source.stock||source.code||source.instrumentType),market=kind==='market'?'TWSE_INDEX':source.market,asOf=source.closeDate;
  if(source.completed!==true||source.isComplete===false||source.suspended||root.ShitouMarketFreshness?.historyStatus(source).stale)throw Error('最新盤後行情尚未核對。');
  const [mt,ht,ct]=await Promise.all(['data/market/latest.json','data/research/manifest.json','data/kronos/calendar.json'].map(text));
  const m=JSON.parse(mt),h=JSON.parse(ht),cal=JSON.parse(ct),entry=h.stocks?.[code];
  if(m.tradeDateIso!==asOf||m.marketCoverageReady!==true||h.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||h.verified!==true||h.date!==asOf||h.snapshotContentSha256!==m.contentSha256||cal.verified!==true||!Array.isArray(cal.dates)||cal.dates.some((d,i)=>i&&d<=cal.dates[i-1]))throw Error('行情清單或交易日曆待核對。');
  let archiveSha256;
  if(kind==='stock'){
   const q=m.rows?.find(r=>String(r.code)===code&&r.market===market);
   if(!q||q.close!==source.close||entry?.code!==code||entry.market!==market||entry.path!==asOf+'/'+code+'.json')throw Error('股票或收盤價未核對。');
   // The manifest identifies the exact archive used by the pipeline. Verify the
   // current archive bytes, independently of the TimesFM receipt.
   const raw=await text('data/research/'+entry.path);archiveSha256=await mod.sha256(raw);if(archiveSha256!==entry.sha256)throw Error('官方日線檔案尚未同步。');
  }else{const raw=await text('data/index/TAIEX.json');const idx=JSON.parse(raw);if(idx.closeDate!==asOf||idx.close!==source.close)throw Error('大盤行情尚未同步。');archiveSha256=await mod.sha256(raw);}
  const context={symbol:code,market,asOf,close:source.close,snapshotHash:m.contentSha256,historyManifestHash:await mod.sha256(ht),archiveSha256,targetDates:cal.dates.filter(d=>d>asOf).slice(0,20)};
  let openMod=null,opening=null;
  if(kind==='stock')try{openMod=await import('./opening-forecast-v1.mjs?v=OPEN1');opening=await openMod.loadOpeningForecast(text,context);}catch{/* optional opening module must not block the original closing report */}
  const t=await mod.loadTimesfmResearch(text,context);const ch=await three.loadChronosResearch(text,context,t);
  let k=null;
  if(t.state==='READY'&&!t.kronos)try{
   const catalog=await read('data/kronos-future/manifest.json'),e=catalog?.instruments?.[code];
   if(catalog?.schema==='shitou-kronos-future-catalog-v1'&&catalog.asOf===asOf&&e){const f=await artifact(e,code);if(C.isFresh(f)){const v=C.evaluate(source,f);if(v.state==='READY'){k=C.horizonDistributions(source,f);}}}
  }catch(_){/* optional original comparison, do not block independent estimate */}
  if(panel._comparisonToken!==token||kind==='stock'&&stockSelectionKey()!==selection){panel.hidden=true;return;}
  progress.remove();
  if(openMod){add('strong','明日開盤作戰卡（不等於收盤預測）');for(const line of openMod.openingForecastLines(opening))add('p',line);const a=add('a','查看進場條件、不追價及停損試算 ↗');a.href='./entry-check.html?code='+code;}
  if(t.state!=='READY'){add('p',t.reason);add('p',ch.reason);return;}
  const result=three.compareForecastModels(t,ch,k);
  add('p',`${code}｜${asOf} 盤後｜收盤 ${money(source.close)}｜核對歷史 ${t.lookback} 個交易日`);
  const direction=(p)=>p>source.close*1.003?'偏漲':p<source.close*.997?'偏跌':'接近持平';
  const plain=n=>{const row=result.rows.find(r=>r.horizon===n);if(!row)return '資料待核對';const d=[['TimesFM',row.median],...(result.kronosComparable?[['Kronos',row.kronosMedian]]:[]),...(result.thirdReady?[['Chronos-3',row.chronosMedian]]:[])];const labels=d.map(([name,v])=>[name,direction(v)]);return labels.length===1?'TimesFM 預估'+labels[0][1]+'，不判定多套同向':labels.every(x=>x[1]===labels[0][1])?labels.length+'套AI均預估'+labels[0][1]+'（同一歷史區間）':labels.map(x=>x.join(' ')).join('、')+'；模型方向不一致';};
  add('strong','AI 白話總結');
  add('p','下個交易日：'+plain(1)+'。20個交易日後：'+plain(20)+'。');
  add('p',result.reason);
  add('p',`模型已核對 ${result.modelCount}/3 套｜同一歷史區間 ${result.comparableCount}/3 套。${result.comparableCount<3?' 尚未確認三套一致。':''}`);if(!result.thirdReady)add('p',result.chronosReason);if(!result.kronosComparable)add('p','Kronos 尚未核對同一歷史區間，不列入一致判斷。');
  panel.append(comparisonChart(doc,result,source.close));
  const table=doc.createElement('table');table.style.cssText='width:100%;table-layout:fixed;border-collapse:collapse;font-size:14px';table.setAttribute('aria-label','三模型未來收盤估計');table.dataset.timesfmTable='true';panel.append(table);
  const head=doc.createElement('thead'),hr=doc.createElement('tr');head.append(hr);table.append(head);
  for(const title of ['交易日','Kronos','TimesFM 2.5','Chronos-3 Mini']){const th=add('th',title,hr);th.scope='col';th.style.cssText='overflow-wrap:anywhere;text-align:left;padding:7px 3px;border-bottom:1px solid #b8c6d9';}
  const body=doc.createElement('tbody');table.append(body);
  for(const r of result.rows){const row=doc.createElement('tr');body.append(row);add('td',`第${r.horizon}日`,row);const fields=comparisonFields(r);for(let i=0;i<fields.length;i+=2){const td=doc.createElement('td');td.style.cssText='overflow-wrap:anywhere;vertical-align:top;padding:7px 3px;border-bottom:1px solid #b8c6d9';add('div',fields[i][1],td);add('small','可能範圍 '+fields[i+1][1],td);row.append(td);}if(r.direction){const note=doc.createElement('tr');const cell=add('td',r.direction+'（研究觀察）',note);cell.colSpan=4;cell.style.cssText='padding:4px 3px 8px;font-weight:700;border-bottom:1px solid #b8c6d9';body.append(note);}}
  panel.append(comparisonCards(doc,result.rows));
  add('p','新手怎麼看：中間價只是模型估計的未來收盤位置；可能範圍越寬，代表模型估計越不確定，不是實際80%勝率或保證會落在範圍內。收盤估計不是K棒、不提供買賣價；原本風控與選股不變。');
  panel.scrollIntoView({block:'start',behavior:'instant'});
 }catch(_){if(panel._comparisonToken===token){if(kind==='stock'&&selection!==null){try{if(stockSelectionKey()!==selection){panel.hidden=true;return;}}catch{panel.hidden=true;return;}}progress.textContent='模型比較資料尚未核對完成，先看原本報告；不使用舊預測。';}}
}
function mount(){if(!root.document)return;comparisonLayout(root.document);const previous=root.document.querySelector('[data-timesfm-panel=stock]');if(previous&&!previous.hidden&&previous._selection){try{if(stockSelectionKey()!==previous._selection){previous._comparisonToken=null;previous.hidden=true;}}catch{previous._comparisonToken=null;previous.hidden=true;}}const add=(host,kind)=>{if(!host||host.querySelector('[data-future-export-kind="'+kind+'"]'))return;const group=root.document.createElement('section');group.dataset.futureExportKind=kind;group.style.cssText='display:grid;gap:10px;grid-column:1 / -1;min-width:0;padding:14px 0';const label=root.document.createElement('strong');label.textContent=(kind==='market'?'大盤':'個股')+'未來K棒走勢預測｜20交易日';group.append(label);for(const marked of [false]){const b=root.document.createElement('button');b.type='button';b.id='future'+(kind==='market'?'Market':'Stock')+(marked?'Marked':'Clean')+'Button';b.dataset.futureExportButton='true';b.className='copy-btn '+(marked?'watermark-image-btn':'image-btn');b.style.cssText='min-height:48px;font-size:16px;white-space:normal;max-width:100%';b.textContent='📈 未來K棒走勢預測';b.onclick=()=>open(kind,marked);group.append(b);}const message=root.document.createElement('p');message.id=kind==='market'?'futureMarketStatus':'futureStockStatus';message.setAttribute('role','status');message.style.cssText='font-size:15px;line-height:1.6;margin:0;overflow-wrap:anywhere';message.textContent='一鍵產生獨立圖片；只有同日模型核對通過才顯示預測。';group.append(message);const compareButton=root.document.createElement('button');compareButton.type='button';compareButton.className='copy-btn';compareButton.style.cssText='min-height:48px;white-space:normal;font-size:16px;grid-column:1 / -1;background:#1b2334;color:#f6e2af;border:1px solid #b8a476;border-radius:8px';compareButton.textContent='三套AI走勢比較（盤後研究）';compareButton.dataset.timesfmCompare=kind;const panel=root.document.createElement('section');panel.hidden=true;panel.dataset.timesfmPanel=kind;panel.setAttribute('aria-live','polite');panel.style.cssText='padding:12px;border:1px solid #bccadd;border-radius:10px;background:#f7f9fc;color:#18263b;font-size:15px;line-height:1.55;overflow-wrap:anywhere';compareButton.onclick=()=>{if(!panel.hidden){panel._comparisonToken=null;panel.hidden=true;return;}comparison(kind,panel);};group.append(compareButton,panel);host.append(group);};add(root.document.getElementById('stockReportActionsPanel'),'stock');add(root.document.getElementById('marketReportActionsPanel')||root.document.querySelector('section.controls')||root.document.getElementById('generateMarketImageButton')?.parentElement,'market');}
function init(){mount();let queued=false;new root.MutationObserver(()=>{if(!queued){queued=true;queueMicrotask(()=>{queued=false;mount();});}}).observe(root.document.body,{childList:true,subtree:true});root.document.addEventListener('click',event=>{const button=event.target.closest?.('#imageDownloadLink,#imageShareButton,#lineShareSave,#r45PreviewZip,#simpleMarketReportDialog a[download],#simpleMarketLineShareButton');if(!button||!active)return;const img=root.document.getElementById('imagePreviewImg')||root.document.querySelector('#simpleMarketReportDialog img');if(img?.src!==active.url)return;try{if(C.isFresh(active.forecast)&&!root.ShitouMarketFreshness?.historyStatus(active.source).stale&&(active.kind==='stock'&&stockSelectionKey()===active.selection||active.kind==='market'))return;}catch(_){}event.preventDefault();event.stopImmediatePropagation();status(active.kind,'行情或查詢已更新，請重新產生未來K棒圖片。');},true);}
if(root.document){if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',init,{once:true});else init();}
return Object.freeze({VERSION,W,H,render,open,mount,updateMessage,getState:()=>active?{kind:active.kind,identity:active.identity,audit:JSON.parse(JSON.stringify(active.audit))}:null});
});
