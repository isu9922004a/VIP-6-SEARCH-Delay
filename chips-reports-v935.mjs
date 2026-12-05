import {validateCreditAsset} from './chips-margin-v935.mjs';
import {summarizeWarRoom} from './chips-war-room-v935.mjs';
import {periodPoints} from './chips-periodic-v935.mjs';
import {makeHeatmap,heatmapTone} from './chips-heatmap-v935.mjs';
import {verifyNextWatchlist,watchGroups} from './chips-watchlist-v935.mjs';
import {verifyRisk,riskRules} from './chips-risk-v935.mjs';
export const officialSite='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
export const reportKinds={overview:'市場籌碼資金總覽',bubble:'板塊泡泡圖分析',heat:'20 日資金輪動熱力圖',stock:'個股籌碼品質及風險',watch:'下一交易日籌碼觀察名單'};
const num=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const signed=(x,suffix='')=>(x>0?'+':'')+num.format(x)+suffix;
export function reportEvidence(health,sector){
 if(!health?.latest||!health.chipsDate||sector?.tradeDate!==health.chipsDate||sector.productionReady!==true||
    !['complete','partial','updating'].includes(health.status)||!Number.isSafeInteger(health.universe)||health.universe<=0||
    !Number.isSafeInteger(health.matched)||health.matched<=0||health.matched>health.universe||
    !Number.isSafeInteger(health.commonCohort)||health.commonCohort<=0||health.commonCohort>health.matched)return null;
 const coverage='當日已核對 '+health.matched+'／'+health.universe+' 檔（'+num.format(health.matched/health.universe*100)+'%）；近 20 日共同樣本 '+health.commonCohort+' 檔。';
 const warnings=[];
 if(sector.tradeDate!==health.latest)warnings.push('歷史資料，非最新交易日；最新確認交易日 '+health.latest+'。');
 if(health.commonCohort!==health.universe)warnings.push('部分市場核驗，不能視為完整市場排名；缺資料不補零。');
 return {date:sector.tradeDate,coverage,warnings,source:'資料來源：臺灣證券交易所（TWSE）、櫃買中心（TPEx）；估算法人淨額並非實際成交金額。'};
}
export function buildReportModel(kind,{health,sector,periods,institution,quality,math}){
 const base=reportEvidence(health,sector);
 if(!base||!Object.hasOwn(reportKinds,kind))return null;
 const r={...base,title:reportKinds[kind],sections:[],chart:null};
 const push=(title,lines)=>r.sections.push({title,lines});
 if(kind==='overview'){
   const d=summarizeWarRoom(health,sector);if(!d)return null;
   push('市場概況',['法人估算淨額 '+signed(d.netYi,' 億元')+'，買超 '+d.buyCount+'／'+d.cohort+' 檔。','單一產業買超不代表整體市場偏多；看資金是否擴散到更多個股。']);
   for(const [title,rows,key,unit] of [['估算淨買超',d.buy,'net1dYi',' 億'],['估算淨賣超',d.sell,'net1dYi',' 億'],['資金加速度',d.acceleration,'accelYiPerDay',' 億／日']]){
     push(title,rows.slice(0,5).map(x=>x.name+'｜'+signed(x[key],unit)));
   }
   r.chart={type:'bars',items:[...d.buy.slice(0,4),...d.sell.slice(0,4)].map(x=>({name:x.name,value:x.net1dYi}))};
 }else if(kind==='bubble'||kind==='heat'){
   if(periods?.date!==base.date||periods.cohort!==health.commonCohort)return null;
   if(kind==='heat'){
     const d=makeHeatmap(periods);
     r.chart={type:'heat',model:d};
     push('白話解讀',['紅色代表估算買超，綠色代表估算賣超；灰格＋※ 代表資料不足。深淺表示淨額大小，不是股價漲跌。','比較同一產業的資金是否連續同向；一日轉正不能直接判定反轉。']);
   }else{
     const d=periodPoints(periods,5,math);
     r.chart={type:'bubble',points:d.points};
     push('座標與白話解讀',['近 5 個交易日｜X：累計估算淨額（億）；Y：5 日日均減 20 日日均（億／日），兩軸採對稱對數刻度。','圈越大代表共同樣本越多。右上是估算買超且動能較強；不代表股價一定上漲。']);
     push('近 5 日淨額前 8',d.points.filter(x=>x.net>0).sort((a,b)=>b.net-a.net).slice(0,8).map(x=>x.name+'｜'+signed(x.net,' 億')+'｜動能 '+signed(x.accel,' 億／日')));
   }
 }else if(kind==='stock'){
   if(quality?.date!==base.date||quality.experimental!==true||!Array.isArray(quality.components)||quality.components.length!==6)return null;
   r.chart={type:'radar',components:quality.components};
   const verified=verifyRisk(institution,health),stock=verified?.stocks.find(x=>x.code===quality.code);
   r.warnings.push('實驗性評分，尚未完成歷史回測；不是上漲機率。');
   const credit=validateCreditAsset(institution,health),creditAlert=credit?.data.alerts.some(a=>a.code===quality.code);
   r.warnings.push(credit?'假突破缺同日資料核對，未納入預警。':'融資過熱、假突破缺同日資料核對，未納入預警。');
   push('個股評分',[quality.code+' '+quality.name+'｜'+quality.sector+'｜'+quality.score+'／100，'+quality.grade+' 級。',
      ...quality.components.map(x=>x.label+'｜'+num.format(x.score)+'／'+x.max+' 分')]);
   push('白話解讀與風險',[!verified?'盤後風險資料未核驗。':stock?'已觸發：'+stock.hits.map(k=>riskRules[k][0]).join('、')+'。':'已核驗的規則未觸發「個股」警示，不等於沒有風險。',
     creditAlert?'另觸發融資過熱警示。':credit?.rows.get(quality.code)?.[4]!=null?'這一檔的融資條件已核對，未觸發融資過熱。':'此檔融資區間未核驗，不能判定是否過熱。',
     '分數只整理已觀察到的資金與價格。下一個交易日可再看成交量及籌碼是否同方向，也要留意未還原收盤受除權息影響。']);
 }else{
   const w=verifyNextWatchlist(institution,health);if(!w)return null;
   r.warnings.push('實驗性觀察名單，不取代六套策略，不代表買賣建議。');
   r.chart={type:'bars',items:Object.entries(w.groups).map(([k,rows])=>({name:watchGroups[k][0].slice(3),value:rows.length})),unit:' 檔'};
   for(const [k,rows] of Object.entries(w.groups)){
     const [title,why,later]=watchGroups[k];
     push(title.slice(3),[why,...(rows.length?rows.slice(0,8).map(x=>x.code+' '+x.name+'｜'+signed(x.raw.net,' 億')+'｜乖離 '+signed(x.raw.gap,'%')):['目前無符合條件股票。']),later]);
   }
 }
 return r;
}
export function lineReportText(r){
 return ['石頭少爺 AGENT V9.35｜'+r.title,'資料日期：'+r.date,r.coverage,...r.warnings,r.source,
   '僅供盤後研究與風險控管。',officialSite].join('\n');
}
const cy=188,cx=602,rad=130;
function drawChart(ctx,chart,y,width){
 const top=y+20,line=33;
 ctx.font='27px "Noto Sans TC",sans-serif';ctx.textBaseline='middle';ctx.fillStyle='#eff4fd';
 if(chart.type==='bars'){
   const max=Math.max(1,...chart.items.map(x=>Math.abs(x.value)));
   for(const [i,p] of chart.items.entries()){
     const row=top+i*line;ctx.fillStyle='#f0f4fc';ctx.fillText(p.name,54,row);
     ctx.fillStyle=p.value<0?'#78cfa2':'#eb827a';ctx.fillRect(340,row-10,Math.abs(p.value)/max*660,20);
     ctx.fillStyle='#e6edf5';ctx.fillText(signed(p.value,chart.unit??' 億'),1030,row);
   }
   return chart.items.length*line+30;
 }
 if(chart.type==='heat'){
   const tones={missing:'#394755',neutral:'#263c51',in:'#df908d','in-strong':'#a53f4a',out:'#89cc9c','out-strong':'#287457'};
   const {dates,rows,strong}=chart.model,x0=247,cell=48,height=32;
   ctx.font='14px sans-serif';ctx.fillStyle='#e6edf5';
   for(const [i,date] of dates.entries())ctx.fillText(date.slice(5),x0+i*cell,top);
   for(const [j,row] of rows.entries()){
     const lineY=top+30+j*height;ctx.font='21px "Noto Sans TC",sans-serif';ctx.fillStyle='#eff4fd';ctx.fillText(row.name,54,lineY);
     for(const [i,v] of row.cells.entries()){
       const tone=heatmapTone(v,strong);ctx.fillStyle=tones[tone];ctx.fillRect(x0+i*cell,lineY-14,cell-2,height-2);
       ctx.fillStyle='#fff';ctx.font='15px sans-serif';const t=v===null?'※':signed(v);
       // Very large labels still fit inside each cell.
       ctx.fillText(t,x0+i*cell+2,lineY,cell-5);
     }
   }
   return rows.length*height+72;
 }
 if(chart.type==='bubble'){
   const f=n=>Math.sign(n)*Math.log1p(Math.abs(n)),x0=620,topY=top+169;
   const mx=Math.max(1,...chart.points.map(p=>Math.abs(f(p.net)))),my=Math.max(1,...chart.points.map(p=>Math.abs(f(p.accel))));
   ctx.strokeStyle='#788a9c';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(70,topY);ctx.lineTo(width-70,topY);ctx.moveTo(x0,topY-152);ctx.lineTo(x0,topY+152);ctx.stroke();
   for(const p of chart.points){
     ctx.fillStyle=p.net>0?'#d97377':p.net<0?'#67bd9d':'#9caeb8';
     ctx.beginPath();ctx.arc(x0+530*f(p.net)/mx,topY-147*f(p.accel)/my,Math.min(18,5+Math.sqrt(p.members)),0,2*Math.PI);ctx.fill();
   }
   return 355;
 }
 const poly=(radius)=>{ctx.beginPath();for(let i=0;i<6;i++){const a=(i/6-.25)*2*Math.PI,r=radius(i);const x=cx+rad*r*Math.cos(a),p=top+cy+r*rad*Math.sin(a);if(i)ctx.lineTo(x,p);else ctx.moveTo(x,p);}ctx.closePath();};
 ctx.strokeStyle='#8796aa';ctx.lineWidth=2;for(const r of [.25,.5,.75,1]){poly(()=>r);ctx.stroke();}
 poly(i=>chart.components[i].score/chart.components[i].max);ctx.fillStyle='#e6bf6680';ctx.fill();ctx.strokeStyle='#f0cc72';ctx.stroke();
 for(const [i,c] of chart.components.entries()){
   const a=(i/6-.25)*2*Math.PI;
   ctx.fillStyle='#f0e4bc';ctx.fillText(c.label,cx+(rad+50)*Math.cos(a)-58,top+cy+(rad+44)*Math.sin(a));
 }
 return 385;
}
export async function renderReport(d,r,createMarked){
 if(!r||!d?.createElement)throw Error('報告資料未核驗');
 if(d.fonts?.ready)await d.fonts.ready;
 const c=d.createElement('canvas');c.width=1284;
 const temp=c.getContext('2d');const font='27px "Microsoft JhengHei","Noto Sans TC",sans-serif';
 const paragraphs=[{content:['盤後日期 '+r.date,r.coverage,...r.warnings,r.source],tone:'#f2d58e'}];
 for(const x of r.sections)paragraphs.push({heading:x.title,content:x.lines,tone:'#e9eff9'});
 paragraphs.push({content:['僅供盤後研究及風險控管參考。',officialSite],tone:'#cee0ef'});
 function wrap(ctx,t){
   ctx.font=font;const out=[];let s='';
   for(const c of Array.from(t)){if(s&&ctx.measureText(s+c).width>1164){out.push(s);s=c;}else s+=c;}
   if(s)out.push(s);return out;
 }
 for(const p of paragraphs)p.lines=p.content.flatMap(t=>wrap(temp,t));
 // Derive the raster height from the exact wraps and the chart, not from an assumed number of glyphs.
 const chartHeight=!r.chart?0:r.chart.type==='bars'?r.chart.items.length*33+30:
   r.chart.type==='heat'?r.chart.model.rows.length*32+72:r.chart.type==='bubble'?355:385;
 c.height=135+chartHeight+paragraphs.reduce((n,p)=>n+(p.heading?47:0)+p.lines.length*36+22,0)+76;
 const ctx=c.getContext('2d');ctx.fillStyle='#0c2032';ctx.fillRect(0,0,c.width,c.height);
 ctx.strokeStyle='#b28b4f';ctx.lineWidth=4;ctx.strokeRect(15,15,c.width-30,c.height-30);
 ctx.textBaseline='middle';ctx.fillStyle='#ffe28a';ctx.font='bold 43px "Microsoft JhengHei","Noto Sans TC",sans-serif';
 ctx.fillText('石頭少爺 AGENT V9.35',54,64);ctx.font='bold 34px "Noto Sans TC",sans-serif';ctx.fillText(r.title,54,110);
 let y=146;
 for(const [i,p] of paragraphs.entries()){
   if(p.heading){ctx.fillStyle='#f4d691';ctx.font='bold 30px "Noto Sans TC",sans-serif';ctx.fillText(p.heading,54,y);y+=47;}
   ctx.fillStyle=p.tone;ctx.font=font;
   for(const t of p.lines){ctx.fillText(t,54,y);y+=36;}
   y+=22;
   if(i===0&&r.chart)y+=drawChart(ctx,r.chart,y,c.width);
 }
 c.dataset.reportMode='chips935';c.dataset.reportDate=r.date;
 if(createMarked){if(!globalThis.ShitouReportWatermark?.apply)throw Error('浮水印功能尚未載入');globalThis.ShitouReportWatermark.apply(c,'market');}
 return c;
}
export function mountChipsReports(host,{health,sector,loadPeriods,loadInstitution,getQuality,math,isCurrent}){
 const d=host.ownerDocument;
 const add=(parent,tag,t)=>{const x=d.createElement(tag);if(t!==undefined)x.textContent=t;parent.append(x);return x;};
 add(host,'summary','13｜圖片報告及 LINE 分享');
 const list=add(host,'select');list.setAttribute('aria-label','籌碼報告類型');
 for(const [k,title] of Object.entries(reportKinds))add(list,'option',title).value=k;
 const mark=add(add(host,'label',' 防盜浮水印 '),'input');mark.type='checkbox';mark.checked=true;
 const view=add(host,'button','產生 PNG 報告');view.type='button';view.className='mini-btn';
 const status=add(host,'p','個股報告須先在籌碼品質雷達選定個股。');status.setAttribute('role','status');
 const line=add(host,'a','開啟 LINE 分享文字（含核驗狀態）');line.target='_blank';line.rel='noopener noreferrer';line.hidden=true;
 function invalidate(){line.hidden=true;line.removeAttribute('href');}
 list.addEventListener('change',invalidate);mark.addEventListener('change',invalidate);
 view.addEventListener('click',async()=>{
   view.disabled=true;invalidate();const kind=list.value,watermark=mark.checked,quality=getQuality?.();
   status.textContent='正在核對報告證據及繪製圖片。';
   try{
     const [periods,institution]=await Promise.all([
       ['bubble','heat'].includes(kind)?loadPeriods():null,['watch','stock'].includes(kind)?loadInstitution():null
     ]);
     const r=buildReportModel(kind,{health,sector,periods,institution,quality,math});
     if(!r)throw Error('同日資料不完整，或尚未選定並核驗個股。');
     const canvas=await renderReport(d,r,watermark);
     if(!host.isConnected||!isCurrent()||list.value!==kind||mark.checked!==watermark||(kind==='stock'&&quality!==getQuality?.()))throw Error('報告選擇或資料已更新，請再產生一次。');
     const modal=d.getElementById('imagePreviewModal');if(modal)modal.dataset.chipsReport930='true';
     if(typeof globalThis.showInfographicPreviewV3328!=='function')throw Error('圖片預覽尚未載入');
     const result=await globalThis.showInfographicPreviewV3328(canvas,'石頭少爺V9.35_'+r.title+'_'+r.date+(watermark?'_浮水印':'')+'.png',r.title);
     if(result===false)throw Error('預覽已被其他報告取代，請重新產生。');
     line.href='https://line.me/R/share?text='+encodeURIComponent(lineReportText(r));line.hidden=false;
     status.textContent='PNG 已生成。可儲存、透過系統分享圖片，或分享含資料警示的 LINE 文字。';
   }catch(e){status.textContent=e?.message??'無法產生報告。';}
   finally{view.disabled=false;}
 });
}
