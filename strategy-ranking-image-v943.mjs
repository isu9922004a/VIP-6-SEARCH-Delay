// Shared PNG layout based on the strong-stock ranking report. Read-only inputs.
const names={1:'主動式主升',2:'隔日做多現股當沖',3:'強勢飆股濾網',4:'主力生命線成本',5:'帶量突破20日均線',6:'強化 MACD+',short:'隔日當沖空',ai:'AI 篩選','custom-breakout-ma':'突破月季線','custom-tangled-ma':'糾結突破'};
const isCustom=key=>key==='custom-breakout-ma'||key==='custom-tangled-ma';
const dateRe=/^\d{4}-\d{2}-\d{2}$/;
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const closeFmt=new Intl.NumberFormat('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
const clean=x=>typeof x==='string'?x.replace(/\s+/g,' ').trim():'';
const n=x=>Number.isFinite(x)?fmt.format(x):'—';
const unit=(x,u)=>Number.isFinite(x)?n(x)+u:'—';
const first=(...nums)=>nums.find(Number.isFinite);
const value=x=>typeof x==='number'?n(x):clean(x)||'—';
const marked=new WeakMap();
const grades={S:'#1f7a4f',A:'#24628a',B:'#a66e1e',C:'#52647b'};

function record(key,r,date){
 const src=r.report||{}, f=r.features||{}, k=r.plan||r.selectedPlan||{};
 const code=String(r.code??r.stock??src.code??src.stock??'');
 const name=clean(r.name||src.name);
 const close=first(r.close,f.close,src.close);
 if(!/^\d{4,6}$/.test(code)||!name||!(close>0)||(dateRe.test(r.date||'')&&r.date!==date))return null;
 const score=first(r.totalScore,r.score), grade=clean(r.status==='S'||r.status==='A'||r.status==='B'?r.status:r.grade);
 const vol=first(r.volumeRatio,r.volRatio5,r.volumeRatioPrev,f.volumeRatioPrev,r.wave?.threePanVolumeRatio);
 const scoreCell=['原策略分數',Number.isFinite(score)?n(score)+(Number.isFinite(r.scoreMax)?'/'+n(r.scoreMax):' 分'):'—'];
 const vr=['量比',unit(vol,' 倍')];
 const price=(label,...nums)=>[label,unit(first(...nums),' 元')];
 let cells, points='', rationale=clean(r.reason||r.summary||r.conclusion), topic=clean(r.label||r.signal||r.phaseLabel||r.stage?.label);
 switch(String(key)){
  case '1': cells=[scoreCell,['發動分',n(r.launchScore)],['強度分',n(r.strengthScore)],['近端空間',unit(r.upsidePct,'%')]];points=[price('突破',r.trigger,r.trigger?.value,r.breakout?.value),price('防守',r.support?.value,r.support),price('目標',r.strategicTarget?.value)].filter(x=>x[1]!=='—').map(x=>x.join(' ')).join('｜');break;
  case '2': cells=[vr,price('觸發價',r.trigger,r.entry,k.entry,k.trigger),price('不追價上限',r.noChase,k.noChase),price('失效價',r.invalidation,r.stop,k.stop,k.invalidation)];break;
  case '3': cells=[['條件覆蓋',Number.isFinite(r.courseSuitabilityScore)?n(r.courseSuitabilityScore)+'/100':'—'],vr,['距 21 日線',unit(first(r.ma21GapPct,r.ma20GapPct),'%')],['量潮方向',r.wave?.teacher?.tideRising===true?'三線上':clean(r.courseV52?.threePan?.label)||'—']];points=[price('突破／觀察',r.trigger),price('防守',r.support),price('前兩根高點',r.referenceHigh)].filter(x=>x[1]!=='—').map(x=>x.join(' ')).join('｜');break;
  case '4': cells=[scoreCell,['研究等級',grade||'—'],['距生命線',unit(r.distancePct,'%')],price('K3 生命線',r.lifeLinePrice)];break;
  case '5': cells=[vr,price('20 日均線',r.ma20,f.ma20),price('昨日 20 日均線',r.ma20Prev,f.ma20Prev),['已核驗成交值',unit((first(r.amount,r.tradeValue,f.amount)??NaN)/1e8,' 億')]];break;
  case '6': cells=[scoreCell,vr,['股本',unit(first(r.paidInCapitalYi,(r.capital??NaN)/1e8),' 億')],['MACD OSC',n(r.macd?.osc)]];break;
  case 'short': cells=[vr,price('MA5',r.ma5),price('MA10',r.ma10),['上影占振幅',unit(r.upperPct,'%')]];break;
  case 'custom-breakout-ma':
  case 'custom-tangled-ma': {
   const ratio=Number.isFinite(r.volumeLots)&&r.volMa5>0?r.volumeLots/r.volMa5:undefined;
   cells=[['漲跌幅',unit(r.changePct,'%')],['今日量／前 5 日均量',unit(ratio,' 倍')],
    price('20 日均線',r.ma20),price('60 日均線',r.ma60)];
   points=[price('前 5 日最高價',r.high5dPrev),price('前一日收盤',r.prevClose),['成交量',unit(r.volumeLots,' 張')]]
    .filter(x=>x[1]!=='—').map(x=>x.join(' ')).join('｜');
   rationale=Array.isArray(r.signals)?r.signals.filter(x=>typeof x==='string').slice(-3).join('｜'):rationale;
   topic=key==='custom-breakout-ma'?'盤後站上季線':'盤後均線糾結突破';
   break;
  }
  case 'ai': cells=['結構','量能','價位','籌碼'].map((label,i)=>[label,Array.isArray(r.sub)?unit(r.sub[i],' / '+[30,25,25,20][i]):'—']);topic=(r.track==='base'?'蓄勢':r.track==='early'?'強勢初動':clean(r.track))+'｜'+n(score)+' 分';rationale=r.flags?.map(x=>clean(x.label)).filter(Boolean).join('｜')||rationale;break;
 }
 return {code,name,close,score,grade,cells,points,rationale,topic};
}
export function rankingModels(key,scan,{archive=false}={}){
 if(!names[key]||!scan)return [];
 const date=scan.date??scan.dataDate??scan.tradeDate??scan.marketDate??scan.marketBundleMeta?.completedTradeDate??scan.market?.date;
 if(!dateRe.test(date||''))return [];
 if(!archive&&((key===6&&scan.complete!==true)||(key===4&&(!scan.completed||scan.stopped))))return [];
 const complete=key==='ai'?false:(archive?scan.complete===true:key===1?(scan.fullMarketCertified===true||scan.completed===true&&scan.qualityPass===true&&scan.countsBalanced===true&&scan.pending===0&&scan.failed===0&&scan.dataSkippedCount===0&&scan.deferred===0&&scan.snapshotDropped===0&&scan.marketWide):key===2||key===6?scan.complete===true:key==='short'?scan.skippedPendingCount===0:scan.fullMarketCertified===true);
 const groups=archive?[[names[key],scan.rows??scan.candidates??scan.top8]]:key===1?[
  ['主升發動榜',scan.launchCandidates??scan.candidates],['主升強度榜',scan.strengthCandidates],['安全起漲榜',scan.safeCandidates]
 ]:[[names[key],key===6?(scan.all??scan.qualified??scan.top):key===4?(scan.records?((scan.candidates??[]).filter(r=>r.formalCandidate)):scan.candidates):scan.candidates]];
 return groups.flatMap(([label,raw],index)=>{
  if(!Array.isArray(raw))return [];
  const custom=isCustom(key);
  if(custom&&(!archive||!Number.isSafeInteger(scan.total)||scan.total<1||!Number.isSafeInteger(scan.verified)||
    !Number.isSafeInteger(scan.unavailable)||scan.verified<0||scan.unavailable<0||scan.verified+scan.unavailable!==scan.total||
    raw.length>scan.verified||complete!==(scan.unavailable===0)))return [];
  if(!raw.length&&(!complete||index>0)&&!custom)return [];
  // The native fourth strategy publishes TOP 8 in this order and computes the same comparator for remaining formal candidates.
  if(!archive&&key===4)raw=[...raw].sort((a,b)=>b.score-a.score||a.distancePct-b.distancePct||String(a.code).localeCompare(String(b.code)));
  const rows=raw.map(r=>record(key,r,date));
  if(rows.some(r=>!r)||new Set(rows.map(r=>r.code)).size!==rows.length)return [];
  const total=first(scan.total,scan.totalUniverse,scan.counts?.total,scan.marketTotal,scan.funnelStats?.universe,scan.universeCount,scan.funnel?.[0]);
  const checked=first(scan.verified,scan.done,scan.processed,scan.scanned,scan.deepScanned,scan.counts?.parsed,scan.funnelStats?.deep,scan.funnel?.[2]);
  const pending=first(scan.unavailable,scan.skippedPendingCount,scan.dataSkippedCount,scan.counts?.insufficient,scan.errors,
   key==='ai'&&scan.reasons?scan.reasons.trade+scan.reasons.ohlcv+scan.reasons.chips:undefined);
  const actualComplete=key===1&&index===2?(complete&&globalThis.momentumSafeRankingReadyV37777?.(scan)===true):complete;
  const source=key==='ai'?'盤後觀察名單':archive?'同日封存榜單':'本次盤後掃描';
  return [{key,label,date,complete:actualComplete===true,source,rows,total,checked,pending,scope:clean(scan.rankingNotice)||(key===6&&scan.totalQualified>rows.length?'原榜符合 '+n(scan.totalQualified)+' 檔，本圖涵蓋目前可查閱的 '+n(rows.length)+' 檔。':'')}];
 });
}
function draw(ctx,raw,x,y,w,size,color,align='left',weight=800){
 const text=String(raw??'');ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='alphabetic';
 const font=(s)=>weight+' '+s+'px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
 ctx.font=font(size);
 while(ctx.measureText(text).width>w&&size>15)ctx.font=font(--size);
 if(ctx.measureText(text).width<=w){ctx.fillText(text,x,y);return;}
 let out='';for(const c of text){if(ctx.measureText(out+c+'…').width>w)break;out+=c;}
 ctx.fillText(out+'…',x,y);
}
export function renderRankingPage(doc,model,page=0,topOnly=false){
 const list=topOnly?model.rows.slice(0,8):model.rows, pages=Math.max(1,Math.ceil(list.length/8)), offset=page*8;
 if(page<0||page>=pages)throw Error('圖片頁碼無效');
 if(model.originalStrong){
  const {render,scan}=model.originalStrong;
  const codes=list.slice(offset,offset+8).map(r=>r.code),records=new Map(scan.candidates.map(row=>[String(row.code),row]));
  if(codes.length&&codes.every(code=>records.has(code)))return render(scan,codes.map(code=>records.get(code)),page+1,pages,offset);
 }
 const canvas=doc.createElement('canvas');canvas.width=1284;canvas.height=2778;canvas.dataset.iphoneFullScreen='1284x2778';canvas.dataset.kachiNative='1';canvas.dataset.reportTheme='original';
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('無法建立圖片');
 const subset=list.slice(offset,offset+8),navy='#123a5a',ink='#18334d',white='#fff',gold='#fff3c2';
 const fill=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
 fill('#eef3f8',0,0,1284,2778);fill(navy,0,0,1284,210);fill(navy,0,2578,1284,200);
 const scope=model.complete?'完整市場排名':model.key==='ai'?'觀察名單，非正式策略榜':'部分驗證｜非全市場完整排名';
 draw(ctx,model.label+'｜'+scope,30,58,1224,38,white);
 draw(ctx,model.date+'｜石頭少爺 AGENT｜'+model.source+'｜第 '+(page+1)+'/'+pages+' 頁',30,101,1224,20,'#e5f4ff');
 const evidence=[['母體',model.total],['已處理',model.checked],['資料待核對',model.pending]].filter(([,v])=>Number.isFinite(v)).map(([k,v])=>k+' '+n(v)+' 檔');
 draw(ctx,[...evidence,'本榜候選 '+n(model.rows.length)+' 檔'].join('｜'),30,137,1224,20,gold);
 draw(ctx,model.scope||'提醒：排名只代表原策略條件與盤後資料，不是買進保證。',30,176,1224,20,white);
 for(const [i,r] of subset.entries()){
  const x=24,y=218+i*294,w=1236,col=grades[r.grade]||'#1f7a4f';
  fill(white,x,y,w,286);fill(col,x,y,8,286);
  draw(ctx,(model.complete?'#':'暫列 #')+(offset+i+1)+' '+r.name+'（'+r.code+'）',x+24,y+39,735,34,ink);
  draw(ctx,'收盤 '+closeFmt.format(r.close)+' 元',x+w-24,y+39,395,30,'#b52a34','right');
  draw(ctx,[r.grade&&'等級 '+r.grade,r.topic,Number.isFinite(r.score)&&'原策略 '+n(r.score)+' 分'].filter(Boolean).join('｜')||'通過本榜已核對條件',x+25,y+75,1165,21,col);
  for(const [[key,v],j] of r.cells.map((v,i)=>[v,i])){
   const left=x+24+j*298;fill('#f1f5f8',left,y+87,282,63);
   draw(ctx,key,left+10,y+109,262,17,'#52647b');draw(ctx,value(v),left+10,y+140,262,25,col);
  }
  draw(ctx,r.points||'關鍵價位以原策略或個股報告為準。',x+25,y+178,1160,20,ink);
  draw(ctx,r.rationale||'本份圖片沿用原策略已驗證名單與排序。',x+25,y+213,1160,18,col);
  draw(ctx,'盤後資料 '+model.date+'｜'+(model.complete?'完整市場核對':'僅就已核驗範圍列示'),x+25,y+244,1160,18,ink);
  draw(ctx,'風險提醒：不把分數當成勝率，隔日仍須確認價格與風險。',x+25,y+275,1160,17,'#765d1e');
 }
 if(!subset.length){
  if(isCustom(model.key)){
   fill(white,24,218,1236,224);fill('#24628a',24,218,8,224);
   draw(ctx,model.complete?'本交易日無符合條件的候選。':model.checked>0?'已核對範圍暫無命中。':'本交易日尚無可核對的股票。',48,282,1180,38,ink);
   draw(ctx,'已核對 '+n(model.checked)+' 檔｜資料待核對 '+n(model.pending)+' 檔',48,342,1180,27,'#24628a');
   draw(ctx,model.complete?'本日已完整核對。':'不是全市場零命中；未核對的資料不視為淘汰。',48,394,1180,23,'#765d1e');
  }else draw(ctx,'本交易日無符合條件的候選。',38,336,1190,32,ink);
 }
 draw(ctx,'本頁 '+subset.length+' 檔｜本榜 '+model.rows.length+' 檔｜'+scope,28,2622,1230,20,white);
 draw(ctx,'未核對的資料不視為淘汰；不同策略的分數不可互相比較。',28,2660,1230,20,'#e9f5ff');
 draw(ctx,'石頭少爺 AGENT｜盤後技術研究，非買賣建議。',28,2700,1230,19,gold);
 canvas.dataset.rankingAudit=JSON.stringify({date:model.date,page:page+1,pages,codes:subset.map(r=>r.code),scope});
 return canvas;
}
const make=(d,tag,value)=>{const node=d.createElement(tag);if(value)node.textContent=value;return node;};
const png=canvas=>new Promise((yes,no)=>canvas.toBlob(blob=>blob?yes(blob):no(Error('無法編碼 PNG')),'image/png'));

// Lazy page rendering bounds mobile memory even for hundreds of results.
async function openPreview(doc,model,topOnly,stillCurrent,watermark){
 const win=doc.defaultView,old=doc.querySelector('dialog[data-strategy-image-preview]');if(old)old.close();
 const dialog=make(doc,'dialog');dialog.dataset.strategyImagePreview='';dialog.setAttribute('aria-label','策略排名圖片預覽');
 dialog.style.cssText='box-sizing:border-box;width:min(660px,96vw);max-height:94dvh;padding:12px;border:1px solid #587384;border-radius:12px;background:#111927;color:#f1f5f9;';
 const img=make(doc,'img');img.alt='策略排名 PNG 預覽';img.style.cssText='display:block;width:100%;height:auto;border-radius:8px;';
 const tools=make(doc,'div');tools.style.cssText='display:flex;gap:8px;flex-wrap:wrap;position:sticky;top:0;background:#111927;padding:6px 0 10px;z-index:1;';
 const button=(name,fn)=>{const b=make(doc,'button',name);b.type='button';b.className='copy-btn';b.addEventListener('click',fn);return b;};
 const status=make(doc,'p');status.setAttribute('role','status');
 let url='',file=null,index=0,epoch=0;
 const last=Math.max(0,Math.ceil((topOnly?Math.min(8,model.rows.length):model.rows.length)/8)-1);
 const download=make(doc,'a','儲存 PNG');download.className='copy-btn';
 const share=button('分享到 LINE',async()=>{
  const payload=file&&{files:[file],title:model.label+'｜'+model.date};
  try{
   if(!stillCurrent()){dialog.close();return;}
   if(!payload||!win.navigator.share||!win.navigator.canShare?.(payload)){status.textContent='這裡無法直接分享圖片，請先儲存 PNG，再到 LINE 傳送。';return;}
   await win.navigator.share(payload);status.textContent='已開啟系統分享。';
  }catch(e){status.textContent=e?.name==='AbortError'?'已取消分享。':'分享未完成，可先儲存 PNG 再到 LINE 傳送。';}
 });
 const prev=button('上一頁',()=>void go(index-1)),next=button('下一頁',()=>void go(index+1));
 const close=button('關閉',()=>dialog.close());
 tools.append(prev,next,download,share,close);dialog.append(tools,status,img);doc.body.append(dialog);
 function clear(){epoch++;if(url)win.URL.revokeObjectURL(url);url='';file=null;dialog.remove();}
 dialog.addEventListener('close',clear,{once:true});
 if(!stillCurrent()){clear();return;}
 dialog.showModal();
 async function go(wanted){
  if(wanted<0||wanted>last||!dialog.open)return;
  if(!stillCurrent()){dialog.close();return;}
  const token=++epoch;index=wanted;prev.disabled=true;next.disabled=true;share.disabled=true;download.removeAttribute('href');
  status.textContent='正在產生第 '+(index+1)+'/'+(last+1)+' 頁…';
  let canvas;
  try{
   if(doc.fonts?.ready)await doc.fonts.ready;
   if(!dialog.open||token!==epoch)return;
   canvas=renderRankingPage(doc,model,index,topOnly);
   if(watermark)win.applyAntiTheftWatermarkV3761(canvas,'all');
   const image=await png(canvas);
   if(!dialog.open||token!==epoch)return;
   if(url)win.URL.revokeObjectURL(url);
   url=win.URL.createObjectURL(image);img.src=url;
   const filename='石頭少爺_'+model.label+'_'+model.date+'_第'+(index+1)+'頁'+(watermark?'_浮水印':'')+'.png';
   file=new win.File([image],filename,{type:'image/png'});
   download.href=url;download.download=filename;share.disabled=false;
   status.textContent='第 '+(index+1)+'/'+(last+1)+' 頁｜在 iPhone 分享選單選 LINE。';
  }catch(e){if(dialog.open&&token===epoch)status.textContent='圖片尚未完成：'+e.message;}
  finally{if(canvas)canvas.width=0;if(dialog.open&&token===epoch){prev.disabled=index===0;next.disabled=index===last;}}
 }
 await go(0);
}
export function mountRankingImages(host,key,scan,options={}){
 if(!host)return;
 marked.get(host)?.remove();marked.delete(host);
 const models=rankingModels(key,scan,options);
 if(!models.length)return;
 const original=host.ownerDocument.defaultView?.STRONG_STOCK_TEST_API_V47;
 if(key===3&&!options.archive&&typeof original?.renderPage==='function')for(const m of models)m.originalStrong={render:original.renderPage,scan};
 const doc=host.ownerDocument,wrap=make(doc,'div');wrap.dataset.strategyRankingImage=key;
 wrap.style.cssText='display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0;';
 const select=make(doc,'select');select.setAttribute('aria-label','排名圖片榜別');
 for(const [i,m] of models.entries()){const o=make(doc,'option',m.label);o.value=i;select.append(o);}
 if(models.length>1)wrap.append(select);
 const wm=make(doc,'input');wm.type='checkbox';
 if(typeof doc.defaultView.applyAntiTheftWatermarkV3761==='function'){const label=make(doc,'label','防盜浮水印 ');label.append(wm);wrap.append(label);}
 for(const [text,top] of [['前 8 檔排名圖片',true],['全部候選排名圖片',false]]){
  const button=make(doc,'button',text);button.type='button';button.className='copy-btn';
  button.addEventListener('click',()=>void openPreview(doc,models[Number(select.value)||0],top,()=>wrap.isConnected,wm.checked));
  wrap.append(button);
 }
 marked.set(host,wrap);host.prepend(wrap);
}
