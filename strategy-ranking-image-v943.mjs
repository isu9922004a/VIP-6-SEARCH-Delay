import {mountGuide,describe,enrich,watchText,scoreText} from './pattern-guide-v948.mjs?v=VOLUME1';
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

const marked=new WeakMap();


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
  const watch=key===2&&complete?(scan.watchlist||scan.observations||[]).filter(x=>/^\d{4,6}$/.test(x.code)&&x.reason==='無符合成本及停損條件的近端計畫').map(({code,name})=>({code,name})):[];
  const reasons=key===2?scan.funnelStats?.reasons||scan.auditRows?.reduce((out,r)=>{
   if(r.status!=='CANDIDATE')out[r.reason]=(out[r.reason]||0)+1;
   return out;
  },Object.create(null)):null;
  return [{key,label,date,watch,reasons,complete:actualComplete===true,source,rows,total,checked,pending,scope:clean(scan.rankingNotice)||(key===6&&scan.totalQualified>rows.length?'原榜符合 '+n(scan.totalQualified)+' 檔，本圖涵蓋目前可查閱的 '+n(rows.length)+' 檔。':'')}];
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
 const canvas=doc.createElement('canvas');canvas.width=1284;canvas.height=2778;canvas.dataset.iphoneFullScreen='1284x2778';canvas.dataset.kachiNative='1';canvas.dataset.reportTheme='light';
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('無法建立圖片');
 const subset=list.slice(offset,offset+8),ink='#142f45',teal='#00685f',white='#fff',muted='#465e70',amber='#93460d';
 const fill=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
 const label=(t,x,y,w,s,color=ink,align='left',weight=650)=>draw(ctx,t,x,y,w,s,color,align,weight);
 const scope=model.key==='ai'?'觀察名單，非正式策略榜':model.complete?'完整市場排名':'部分驗證｜非全市場完整排名';
 fill('#f1f6f8',0,0,1284,2778);fill(white,0,0,1284,236);fill(teal,0,0,1284,14);
 label('石頭少爺   /   盤後看股     V9.51',48,72,660,34,teal);
 label(model.date+'     '+(page+1)+' / '+pages,1236,72,550,35,muted,'right');
 label(model.label,48,152,720,55);
 label(scope,1236,148,492,31,muted,'right');
 const evidence=[['共',model.total],['已檢查',model.checked],['待確認',model.pending]].filter(([,v])=>Number.isFinite(v)).map(([k,v])=>k+' '+n(v)+' 檔');
 label(model.single?'原榜第 '+model.rank+' 名  ·  '+model.source:[...evidence,'入選 '+n(model.rows.length)+' 檔'].join('    /    '),48,207,1188,32,muted);
 function wrap(text,x,y,width,size,color,limit){
  ctx.font='600 '+size+'px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
  let line='',count=1;
  for(const ch of text){
   if(ctx.measureText(line+ch).width>width&&count<limit){
    label(line,x,y,width,size,color,'left',600);line='';count++;y+=size*1.42;
   }
   line+=ch;
  }
  label(line,x,y,width,size,color,'left',600);
 }
 if(model.single&&subset.length){
  const r=subset[0],g=r.guide||describe(model.key,null,r);
  fill(white,36,272,1212,380);
  label(r.name+'  '+r.code,76,386,700,80);
  label('收盤 '+closeFmt.format(r.close)+' 元',1208,382,440,49,ink,'right');
  label(g.title,76,507,1120,59,teal);
  label(scoreText(g)||'盤後觀察',76,604,600,44,muted);
  label(Number.isFinite(r.score)?'原策略 '+n(r.score)+' 分':'',1206,604,490,40,muted,'right');
  for(const [i,[title,text,color,bg]] of [
   ['01    為什麼入選',g.why,teal,white],['02    要小心什麼',g.watch?'假突破風險 '+g.watch.brief+'。'+g.risk:g.risk,amber,'#fff5e9'],['03    明天看哪裡',g.next,teal,white]
  ].entries()){
   const y=682+i*308;
   fill(bg,36,y,1212,284);label(title,80,y+73,1090,42,color);
   wrap(text,80,y+161,1112,i===1&&g.watch?43:53,ink,2);
  }
  fill(white,36,1606,1212,940);label('數字怎麼看',80,1699,1000,52);
  for(const [i,line] of (g.lines.length?g.lines:['同一天的完整日線還沒核對好，暫時不給型態分數。']).entries()){
   const y=1780+i*132;
   fill('#dce8ed',80,y-48,1124,2);
   wrap(line,80,y+10,1118,38,muted,2);
  }
 }else for(const [i,r] of subset.entries()){
  const y=258+i*289,g=r.guide||describe(model.key,null,r);
  fill(white,30,y,1224,274);fill(teal,30,y,7,274);
  label((model.complete?'#':'暫列 #')+(offset+i+1)+'  '+r.name+'  '+r.code,62,y+55,648,43);
  label('收盤 '+closeFmt.format(r.close)+' 元',1215,y+55,472,39,ink,'right');
  label([scoreText(g),g.volumeText&&'單日總成交量 '+g.volumeText,model.key!=='custom-sara'&&g.title,Number.isFinite(r.score)&&'原策略 '+n(r.score)+' 分'].filter(Boolean).join('  ｜  '),62,y+106,1160,34,teal);
  label('入選    '+g.why,62,y+155,1160,33);
  label(model.key==='custom-sara'&&g.watch?'假突破風險    '+g.watch.brief:'小心    '+g.risk,62,y+203,1160,33,amber);
  label('明天    '+g.next,62,y+250,1160,33);
 }
 if(!subset.length){
  fill(white,36,288,1212,344);
  label(model.complete?'本交易日無符合條件的候選。':model.checked>0?'已核對範圍暫無命中。':'本交易日尚無可核對的股票。',80,407,1090,54);
  label(model.complete?'沒有入選股票時，不必為了湊名單而降低標準。':'有些資料還沒到齊，不能說全市場都沒有。',80,509,1090,42,muted);
  if(model.watch?.length){
   label('只供觀察  ·  沒有通過最後一關',62,747,1140,48,amber);
   for(const [i,r] of model.watch.slice(0,8).entries()){
    const y=806+i*211;fill(white,36,y,1212,188);
    label(r.code+'  '+r.name,74,y+74,1110,46);
    label(watchText(r),74,y+145,1110,40,amber);
   }
   if(model.watch.length>8)label('此處列出前 8 筆，完整原因請見網站。',60,2544,1150,32,muted);
  }
  if(model.reasons&&(model.watch?.length||0)<=3){
   const counts=model.reasons;
   const groups=[
    ['成交量或成交金額不夠', (counts['流動性不足']||0)+(counts['流動性或量比不足']||0)],
    ['當沖資格或交易限制', (counts['當沖資格或交易限制']||0)+(counts['存託憑證']||0)],
    ['波動太大、太小，或走勢不合條件',counts['波動、短線方向或過熱風險']],
    ['連續交易資料不到 21 天',counts['已核驗的連續有效日K少於21根']],
    ['最後的價格與風險檢查沒通過',counts['無符合成本及停損條件的近端計畫']]
   ].filter(([,v])=>Number.isSafeInteger(v)&&v>0);
   const y=model.watch?.length?900+model.watch.length*211:806;
   label('哪些原因讓股票沒入選？',70,y+60,1120,49);
   for(const [i,[reason,count]] of groups.entries()){
    const top=y+117+i*165;
    label(reason,70,top+54,900,41);label(n(count)+' 檔',1204,top+54,240,46,teal,'right');
    fill('#d8e5e6',70,top+94,1134,18);
    fill(teal,70,top+94,Math.max(4,1134*count/Math.max(count,model.total||count)),18);
   }
  }else if(!model.watch?.length){
   label('下次怎麼看',72,805,1100,52,teal);
   label('01    先確認報告日期和資料是否齊全。',72,947,1120,45);
   label('02    看股票入選的原因，再看有哪些風險。',72,1077,1120,45);
   label('03    隔天開盤後，再確認股價有沒有守住。',72,1207,1120,45);
  }
 }
 fill('#12394a',0,2580,1284,198);
 label(model.scope?.replace('非買進保證；待核對資料不列入排名。','資料還沒確認的股票不列入排名。')||'只用收盤後的資料，隔天開盤仍要自己確認。',48,2654,1188,36,white);
 label('型態分數用來比較走勢，不代表勝率。這份觀察不保證獲利。',48,2726,1188,33,'#d4ecea');
 canvas.dataset.rankingAudit=JSON.stringify({date:model.date,page:page+1,pages,codes:subset.map(r=>r.code),scope});
 return canvas;
}
const make=(d,tag,value)=>{const node=d.createElement(tag);if(value)node.textContent=value;return node;};
const png=canvas=>new Promise((yes,no)=>canvas.toBlob(blob=>blob?yes(blob):no(Error('無法編碼 PNG')),'image/png'));

// Lazy page rendering bounds mobile memory even for hundreds of results.
export async function openPreview(doc,model,topOnly,stillCurrent,watermark){
 const win=doc.defaultView,old=doc.querySelector('dialog[data-strategy-image-preview]');if(old)old.close();
 const dialog=make(doc,'dialog');dialog.dataset.strategyImagePreview='';dialog.setAttribute('aria-label','策略排名圖片預覽');
 dialog.style.cssText='box-sizing:border-box;width:min(660px,96vw);max-height:94dvh;padding:12px;border:1px solid #587384;border-radius:12px;background:#f1f6f8;color:#153449;color-scheme:light;';
 const img=make(doc,'img');img.alt='策略排名 PNG 預覽';img.style.cssText='display:block;width:100%;height:auto;border-radius:8px;';
 const tools=make(doc,'div');tools.style.cssText='display:flex;gap:8px;flex-wrap:wrap;position:sticky;top:0;background:#f1f6f8;padding:6px 0 10px;z-index:1;';
 // The preview stays light even when the host uses a dark theme.
 const styles=make(doc,'style',`
  dialog[data-strategy-image-preview] .ranking-preview-action {
   box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
   flex:1 1 auto;min-height:44px;padding:8px 12px;border:1px solid #8599ae;border-radius:9px;
   background:#fff;color:#18334d;-webkit-text-fill-color:currentColor;
   font:inherit;font-weight:700;line-height:1.3;text-align:center;text-decoration:none;cursor:pointer;
  }
  dialog[data-strategy-image-preview] a.ranking-preview-action[href] {
   background:#174f8a;color:#fff;border-color:#174f8a;
  }
  dialog[data-strategy-image-preview] .ranking-preview-action:is(:disabled,a:not([href])) {
   background:#e2e8f0;color:#475569;border-color:#9caabd;opacity:1;cursor:default;
  }
  dialog[data-strategy-image-preview] .ranking-preview-action:focus-visible {
   outline:2px solid #174f8a;outline-offset:2px;
  }
 `);
 const button=(name,fn)=>{const b=make(doc,'button',name);b.type='button';b.className='ranking-preview-action';b.addEventListener('click',fn);return b;};
 const status=make(doc,'p');status.setAttribute('role','status');
 let url='',file=null,index=0,epoch=0;
 const last=Math.max(0,Math.ceil((topOnly?Math.min(8,model.rows.length):model.rows.length)/8)-1);
 const download=make(doc,'a','儲存 PNG');download.className='ranking-preview-action';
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
 tools.append(prev,next,download,share,close);dialog.append(styles,tools,status,img);doc.body.append(dialog);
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
   if(model.key!=='custom-sara')await enrich(model);
   if(doc.fonts?.ready)await doc.fonts.ready;
   if(!dialog.open||token!==epoch)return;
   canvas=renderRankingPage(doc,model,index,topOnly);
   if(watermark)win.applyAntiTheftWatermarkV3761(canvas,'all');
   const image=await png(canvas);
   if(!dialog.open||token!==epoch)return;
   if(url)win.URL.revokeObjectURL(url);
   url=win.URL.createObjectURL(image);img.src=url;
   const filename='石頭少爺_'+(model.single?model.rows[0].code+'_白話圖卡_':'')+model.label+'_'+model.date+'_第'+(index+1)+'頁'+(watermark?'_浮水印':'')+'.png';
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
 let tools=wrap;
 if(doc.documentElement.dataset.viewportMode==='mobile'){
  tools=make(doc,'details');
  tools.className='ranking-tools';
  tools.append(make(doc,'summary','排名圖片與分享'),wrap);
 }
 const group=make(doc,'div');
 group.append(tools);
 mountGuide(group,models,select,m=>void openPreview(doc,m,false,()=>wrap.isConnected,wm.checked));
 marked.set(host,group);host.prepend(group);
}
