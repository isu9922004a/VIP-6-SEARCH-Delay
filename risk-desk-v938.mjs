import {buildRiskSeries,institutionalFive,moodBands,riskExposure,riskSentiment} from './risk-desk-v938-model.mjs';

const SVGNS='http://www.w3.org/2000/svg';
const number=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const percent=new Intl.NumberFormat('zh-TW',{minimumFractionDigits:1,maximumFractionDigits:1});
const signed=(n,f=percent)=>(n>0?'+':'')+f.format(n);
const flow=n=>signed(n/1e8,number)+' 億元';
const none='尚未核驗';
const W=640,H=264;
const actual=x=>Number.isFinite(x);

function make(doc,tag,value,cls){
 const node=doc.createElement(tag);
 if(value!==null&&value!==undefined)node.textContent=value;
 if(cls)node.className=cls;
 return node;
}
function svgNode(doc,tag,attributes={},value){
 const node=doc.createElementNS(SVGNS,tag);
 for(const [key,v] of Object.entries(attributes))node.setAttribute(key,v);
 if(value!==undefined)node.textContent=value;
 return node;
}
function summaryCard(doc,title,value,detail){
 const card=make(doc,'div',null,'risk938-card');
 card.append(make(doc,'dt',title),make(doc,'dd',value,'risk938-value'));
 if(detail)card.append(make(doc,'dd',detail,'risk938-caption'));
 return card;
}
function gauge(doc,mood){
 const frame=make(doc,'figure',null,'risk938-gauge');
 const svg=svgNode(doc,'svg',{viewBox:'0 0 320 158','aria-hidden':'true'});
 const coord=angle=>[160+117*Math.cos(angle*Math.PI/180),136+117*Math.sin(angle*Math.PI/180)];
 for(const [i,b] of moodBands.entries()){
  const p=coord(180+i*36+1),q=coord(180+(i+1)*36-1);
  svg.append(svgNode(doc,'path',{d:'M'+p.join(' ')+' A117 117 0 0 1 '+q.join(' '),stroke:b.color,'stroke-width':18,fill:'none','stroke-opacity':mood?1:.45}));
 }
 if(mood){
  const [x,y]=coord(180+mood.score*1.8),dx=x-160,dy=y-136;
  svg.append(svgNode(doc,'line',{x1:160+dx*.77,y1:136+dy*.77,x2:160+dx*1.12,y2:136+dy*1.12,stroke:'#5b392b','stroke-width':4,'stroke-linecap':'round'}));
 }
 svg.append(svgNode(doc,'text',{x:160,y:108,'text-anchor':'middle',class:'risk938-score'},mood?mood.score:'—'));
 svg.append(svgNode(doc,'text',{x:160,y:130,'text-anchor':'middle',class:'risk938-axis'},mood?'滿分 100':'資料不足'));
 const bandList=make(doc,'ul',null,'risk938-segments');
 for(const [i,b] of moodBands.entries()){
  const li=make(doc,'li',b.name);
  li.style.setProperty('--band',b.color);
  if(mood?.band===i)li.setAttribute('aria-current','true');
  bandList.append(li);
 }
 const caption=make(doc,'figcaption',mood?mood.label:'盤後行情或上市櫃廣度尚未核驗', 'risk938-gauge-status');
 if(mood)caption.prepend(make(doc,'span',mood.score+' 分，','risk938-sr'));
 frame.append(svg,caption,bandList);
 return frame;
}
function makeChart(doc,series){
 const block=make(doc,'section',null,'risk938-chart');
 block.append(make(doc,'h3','近 32 日｜加權指數與 HV20'));
 if(!series.length){
  block.append(make(doc,'p','連續交易日尚未核驗。', 'risk938-caption'));return block;
 }
 block.dataset.sessionCount=String(series.length);
 const field=make(doc,'fieldset',null,'risk938-controls');
 field.append(make(doc,'legend','圖層選項','risk938-sr'));
 const layers={bands:true,thresholds:true,signals:false};
 const host=make(doc,'div',null,'risk938-plot');
 const report=make(doc,'p',null,'risk938-chart-readout');
 const legend=make(doc,'p','■ 加權指數（左軸）　■ HV20（右軸）', 'risk938-chart-key');
 legend.replaceChildren(make(doc,'span','■ 加權指數（左軸）','risk938-index-key'), make(doc,'span','■ HV20（右軸）','risk938-hv-key'));
 const tracker=make(doc,'input');
 tracker.type='range';tracker.min='0';tracker.max=String(series.length-1);tracker.value=tracker.max;
 const track=make(doc,'label','逐日讀值','risk938-tracker');track.append(tracker);
 function showRow(){
  const p=series[Number(tracker.value)];
  report.textContent=p.date+'｜加權 '+number.format(p.close)+' 點｜HV20 '+percent.format(p.hv)+'%'+(p.signal&&layers.signals?'｜'+p.signal:'');
  tracker.setAttribute('aria-valuetext',report.textContent);
 }
 function draw(){
  const svg=svgNode(doc,'svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'加權指數與 20 日年化波動率，使用相同交易日、分開刻度'});
  const box={left:75,right:578,top:20,bottom:226};
  const maxP=Math.max(...series.map(p=>p.close)),minP=Math.min(...series.map(p=>p.close));
  const ppad=Math.max(40,(maxP-minP)*.1);
  const pyMin=minP-ppad,pyMax=maxP+ppad;
  const visible=series.flatMap(p=>layers.bands&&p.bands?[p.hv,p.bands.upper,p.bands.lower]:[p.hv]);
  if(layers.thresholds)visible.push(15,20,30);
  const vyMin=Math.max(0,Math.min(...visible)-2),vyMax=Math.max(...visible)+2;
  const x=i=>box.left+(box.right-box.left)*i/(series.length-1);
  const y=(v,min,max)=>box.bottom-(box.bottom-box.top)*(v-min)/(max-min);
  const pv=v=>y(v,pyMin,pyMax),hv=v=>y(v,vyMin,vyMax);
  const p=(row,i)=>x(i).toFixed(2)+','+pv(row.close).toFixed(2);
  const v=(row,i)=>x(i).toFixed(2)+','+hv(row.hv).toFixed(2);
  for(let i=0;i<=4;i++){
   const index=pyMin+(pyMax-pyMin)*i/4,vol=vyMin+(vyMax-vyMin)*i/4,axisY=pv(index);
   svg.append(svgNode(doc,'line',{x1:box.left,y1:axisY,x2:box.right,y2:axisY,class:'risk938-grid-line'}),
    svgNode(doc,'text',{x:box.left-8,y:axisY+4,'text-anchor':'end',class:'risk938-axis'},number.format(Math.round(index))),
    svgNode(doc,'text',{x:box.right+8,y:axisY+4,class:'risk938-axis'},percent.format(vol)+'%'));
  }
  for(const i of [0,8,16,24,31]){
   svg.append(svgNode(doc,'text',{x:x(i),y:252,'text-anchor':'middle',class:'risk938-axis'},series[i].date.slice(5).replace('-','/')));
  }
  if(layers.bands){
   const pts=series.map((p,i)=>({p,i})).filter(x=>x.p.bands);
   if(pts.length>1){
    const curve=(key,points=pts)=>points.map(({p,i})=>x(i)+','+hv(Math.max(0,p.bands[key]))).join(' ');
    svg.append(svgNode(doc,'polygon',{points:curve('upper')+' '+curve('lower',[...pts].reverse()),class:'risk938-band-area','data-layer':'bands'}),
     svgNode(doc,'polyline',{points:curve('average'),class:'risk938-band-avg'}));
   }
  }
  if(layers.thresholds){
   for(const t of [15,20,30]){
    const yy=hv(t);
    svg.append(svgNode(doc,'line',{x1:box.left,x2:box.right,y1:yy,y2:yy,class:'risk938-warning-line','data-layer':'thresholds'}),
     svgNode(doc,'text',{x:box.left+9,y:yy-5,class:'risk938-threshold-label'},t+'%'));
   }
  }
  svg.append(svgNode(doc,'polyline',{points:series.map(p).join(' '),class:'risk938-price-line'}),
   svgNode(doc,'polyline',{points:series.map(v).join(' '),class:'risk938-vol-line'}));
  if(layers.signals){
   const group=svgNode(doc,'g',{'data-layer':'signals','aria-label':'波動率升破 30% 或降破 20%'});
   for(const {row,i} of series.map((row,i)=>({row,i})).filter(({row})=>row.signal).slice(-6)){
    const mark=svgNode(doc,'circle',{cx:x(i),cy:hv(row.hv),r:5,class:'risk938-signal'});
    mark.append(svgNode(doc,'title',{},row.date+'｜'+row.signal));group.append(mark);
   }
   svg.append(group);
  }
  svg.addEventListener('click',e=>{
   const rect=svg.getBoundingClientRect();
   if(!rect.width)return;
   const u=((e.clientX-rect.left)*W/rect.width-box.left)/(box.right-box.left);
   tracker.value=String(Math.min(series.length-1,Math.max(0,Math.round(u*(series.length-1)))));
   showRow();
  });
  host.replaceChildren(svg);showRow();
 }
 for(const [key,label] of [
  ['bands','波動率布林通道（20 日 MA ±1.85 SD）'],
  ['thresholds','水平警戒線（15／20／30）'],
  ['signals','關鍵轉折訊號標記']
 ]){
  const box=make(doc,'input');box.type='checkbox';box.name=key;box.checked=layers[key];
  const name=make(doc,'label');name.append(box,doc.createTextNode(label));field.append(name);
  box.addEventListener('change',()=>{layers[key]=box.checked;draw();});
 }
 tracker.addEventListener('input',showRow);
 block.append(legend,field,host,track,report);draw();return block;
}

export function renderRiskDesk(doc,{snapshot,index,institutionalHistory=[]}={}){
 const desk=make(doc,'section',null,'risk938');
 desk.setAttribute('aria-label','情緒波動風險儀表板');
 const header=make(doc,'header',null,'risk938-header');
 const headings=make(doc,'div');
 headings.append(make(doc,'h2','情緒波動'),make(doc,'p','QUANT RISK DESK','risk938-brief'));
 header.append(headings,make(doc,'p',snapshot?.date?snapshot.date+' 盤後':'盤後資料尚未核驗','risk938-date'));desk.append(header);
 if(!snapshot){
  const warning=make(doc,'p','最近完成交易日尚未核驗，不沿用舊日數值。','risk938-caption');warning.setAttribute('role','status');desk.append(warning);
 }
 const mood=riskSentiment(snapshot);
 const hero=make(doc,'section',null,'risk938-hero');
 hero.append(make(doc,'h3','多空情緒綜合指數'),gauge(doc,mood));
 const method=make(doc,'details',null,'risk938-method');
 method.append(make(doc,'summary','分數怎麼算'),
  make(doc,'p','指數對 20 日均線的乖離與上市櫃漲跌廣度各占一半。20MA 乖離每增減 1 個百分點，趨勢分數由 50 增減 5；廣度採上漲減下跌家數占封存股票數，換算至 0–100。廣度可比較樣本不足九成不評分。分數不是漲跌機率。'));
 hero.append(method);desk.append(hero);
 const {breadth:b,institutional:i,hv20Pct:hv,close,ma20DeviationPct:d}=snapshot||{};
 const week=institutionalFive(index,snapshot?.date,institutionalHistory);
 const daily=actual(hv)?hv/Math.sqrt(252):null;
 const kpis=make(doc,'dl',null,'risk938-kpis');
 kpis.append(summaryCard(doc,'加權收盤',actual(close)?number.format(close)+' 點':none,
  actual(d)?'距 20MA '+signed(d)+'%':null),
 summaryCard(doc,'HV20 年化波動率',actual(hv)?percent.format(hv)+'%':none,
  actual(daily)?'單日估計震盪 ±'+percent.format(daily)+'%（歷史標準差）':null),
 summaryCard(doc,'全市場漲跌平盤',b?b.up+' 漲／'+b.down+' 跌／'+b.flat+' 平':none,
  b?b.scope+' '+number.format(b.denominator)+' 檔'+(b.unmatched?'｜未能比較 '+b.unmatched+' 檔':''):null),
 summaryCard(doc,'三大法人現貨',i?i.scope+' 當日 '+flow(i.total):'當日 '+none,
  (i?'外資 '+flow(i.foreign)+'｜投信 '+flow(i.trust)+'｜自營 '+flow(i.dealer)+'。':'')+
  (week?'近 5 日（'+week.scope+'） '+flow(week.total)+'｜外資 '+flow(week.foreign)+'｜投信 '+flow(week.trust)+'｜自營 '+flow(week.dealer):'近 5 日同範圍資料尚未核驗。')));
 desk.append(kpis,makeChart(doc,buildRiskSeries(index,snapshot)));
 const execution=make(doc,'section',null,'risk938-execution');
 const plan=riskExposure(hv,mood);
 const range=a=>a.join('–')+'%';
 execution.append(make(doc,'h3','盤後執行清單'));
 if(plan){
  const amounts=make(doc,'div',null,'risk938-allocation');
  amounts.append(make(doc,'p','模型參考持股 '+range(plan.holding)),make(doc,'p','現金預留 '+range(plan.cash)),
   make(doc,'p','目標部位分三批 '+plan.tranches.map(n=>n+'%').join('／')));
  execution.append(amounts);
 }else execution.append(make(doc,'p','情緒或波動資料不足，暫不列持股比例。','risk938-caption'));
 const list=make(doc,'ol');
 for(const rule of plan?.checklist||[
  '只看已確認的收盤資料，日期不符就等更新。',
  '沒有足夠資料，不用舊日數值補判讀。',
  '先寫下失效條件，再決定要不要分批。'
 ])list.append(make(doc,'li',rule));
 execution.append(list,make(doc,'small','區間是盤後風險模型，不是個人持股或買賣建議；不以盤中資料判定。','risk938-caption'));
 desk.append(execution);return desk;
}

export function mountRiskDesk(container,payload={}){
 if(!container?.ownerDocument)return null;
 const doc=container.ownerDocument;
 if(!doc.querySelector('link[href*="risk-desk-v938.css"]')){
  const link=make(doc,'link');link.rel='stylesheet';link.id='risk-desk-style-v938';
  link.href=new URL('./risk-desk-v938.css?v=V9.38-RISK1',import.meta.url).href;
  doc.head.append(link);
 }
 const next=renderRiskDesk(doc,payload);
 container.replaceChildren(next);return next;
}
