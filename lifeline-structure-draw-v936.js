(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ShitouLifelineStructureDraw936=api;
})(globalThis,function(){
'use strict';
const colors=Object.freeze({head:'#952153',bottom:'#1D4ED8',resistance:'#B52A72',support:'#13643D',
 volumeSupport:'#238349',volumePressure:'#AD4912',volumeKey:'#7A5A08',
 breakWatch:'#B52033',breakConfirmed:'#B52033',supportLost:'#14633A',retestWatch:'#865300',retestHeld:'#865300',falseBreak:'#AD4912'});
const finite=Number.isFinite;
const number=new Intl.NumberFormat('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmt=(x,unit)=>number.format(x)+' '+unit;
const pos=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const present=(t,x)=>t?.[x]!==false;

function levelsFor(result,settings){
 const out=[];
 if(present(settings,'levels')){
  if(result.resistance)out.push({key:'resistance',text:'前高壓力',price:result.resistance.price});
  if(result.support)out.push({key:'support',text:'前低支撐',price:result.support.price});
 }
 if(present(settings,'volume')&&result.volumeLevel?.status==='verified'){
  const {price,label:text}=result.volumeLevel;
  out.push({key:({大量支撐:'volumeSupport',大量壓力:'volumePressure'})[text]??'volumeKey',text,price});
 }
 return out;
}

function packLane(points,min,max,gap){
 const sorted=points.slice().sort((a,b)=>a.x-b.x);
 if(max-min<gap*(sorted.length-1))return [];
 for(let i=0;i<sorted.length;i++)sorted[i].left=Math.max(i?sorted[i-1].left+gap:min,sorted[i].x-gap/2);
 if(sorted.length&&sorted.at(-1).left>max){
  sorted.at(-1).left=max;
  for(let i=sorted.length-2;i>=0;i--)sorted[i].left=Math.min(sorted[i].left,sorted[i+1].left-gap);
 }
 return sorted;
}

function plan(result,{bars,chart,xAt,yAt,settings={},mode='professional',reservedRows=[],unit='元',additionalLevels=[]}={}){
 if(!result||!Array.isArray(bars)||!bars.length||!chart||![chart.x,chart.y,chart.w,chart.h].every(finite)||
    chart.w<360||chart.h<150||typeof xAt!=='function'||typeof yAt!=='function')return null;
 const indexes=new Map(bars.map((b,i)=>[b.date,i]));
 const p=(row,date,price)=>{const i=indexes.get(date);if(i===undefined)return null;const x=xAt(i),y=yAt(price);return finite(x)&&finite(y)?{...row,x,y:pos(y,chart.y,chart.y+chart.h)}:null;};
 const line=present(settings,'swingLine')?result.zigzag.map(a=>p(a,a.occurredAt,a.price)).filter(Boolean):[];
 const maxTags=mode==='full'?3:2,width=122;
 const lanes={head:[],bottom:[]};
 if(present(settings,'pivots')){
  for(const k of ['head','bottom'])lanes[k]=result.zigzag.filter(a=>a.kind===k&&indexes.has(a.occurredAt)).slice(-maxTags)
    .map(a=>p({...a,text:(k==='head'?'頭 ':'底 ')+number.format(a.price)},a.occurredAt,a.price)).filter(Boolean);
 }
 const allowed={
   breakWatch:present(settings,'breaks'),breakConfirmed:present(settings,'breaks'),
   supportLost:present(settings,'breaks'),retestWatch:present(settings,'retests'),
   retestHeld:present(settings,'retests'),falseBreak:present(settings,'retests')
 };
 for(const e of result.events.filter(x=>allowed[x.kind]&&indexes.has(x.date)).slice(-(mode==='full'?3:1))){
   const point=p({kind:e.kind,text:e.label},e.date,e.price);
   if(point)lanes[e.kind==='supportLost'||e.kind==='falseBreak'?'bottom':'head'].push(point);
 }
 const levels=[];
 for(const l of [...additionalLevels,...levelsFor(result,settings)]){
  if(!Number.isFinite(l?.price)||!Number.isFinite(yAt(l.price))||!l.text)continue;
  const d=levels.find(x=>Math.abs(x.price-l.price)<.005);
  if(d){if(!d.labels.includes(l.text))d.labels.push(l.text);continue;}
  levels.push({...l,labels:[l.text],anchor:pos(yAt(l.price),chart.y+1,chart.y+chart.h-1)});
 }
 for(const l of levels){
  l.text=l.labels.slice(0,2).join('／')+' '+fmt(l.price,unit);
  if(l.labels.length>2)l.text+=' +'+(l.labels.length-2);
 }
 levels.sort((a,b)=>a.anchor-b.anchor);
 const taken=reservedRows.filter(finite).slice();
 for(const l of levels){
  const top=chart.y+11,bottom=chart.y+chart.h-11;
  const free=y=>y>=top&&y<=bottom&&taken.every(t=>Math.abs(t-y)>=29);
  for(let hop=0;hop<Math.ceil(chart.h/12)&&l.labelY===undefined;hop++){
   for(const y of [l.anchor+hop*12,l.anchor-hop*12])if(free(y)){l.labelY=y;taken.push(y);break;}
  }
 }
 return {chart,laneWidth:width,unit,line,head:packLane(lanes.head,chart.x,chart.x+chart.w-width,width+4),
   bottom:packLane(lanes.bottom,chart.x,chart.x+chart.w-width,width+4),levels:levels.filter(l=>finite(l.labelY))};
}

function paint(ctx,layout,{plotRight=layout?.chart?.x+layout?.chart?.w,headY=layout?.chart?.y-23,
 bottomY=layout?.chart?.y+layout?.chart?.h+9,railWidth=230}={}){
 if(!ctx||!layout)return;
 const {chart}=layout;
 ctx.save();
 const mark=(text,x,y,width,height,color)=>{
  ctx.fillStyle='#fff';ctx.strokeStyle=color;ctx.lineWidth=1.25;
  ctx.fillRect(x,y,width,height);ctx.strokeRect(x,y,width,height);
  ctx.font='700 19px "Microsoft JhengHei",sans-serif';ctx.fillStyle=color;ctx.textBaseline='middle';
  ctx.fillText(text,x+5,y+height/2,width-9);
 };
 const segment=(x1,y1,x2,y2)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();};
 const dash=pattern=>{if(typeof ctx.setLineDash==='function')ctx.setLineDash(pattern);};
 if(layout.line.length>=2){
  ctx.strokeStyle='#818d99';ctx.lineWidth=1.4;ctx.beginPath();
  for(const [i,a] of layout.line.entries())if(i)ctx.lineTo(a.x,a.y);else ctx.moveTo(a.x,a.y);
  ctx.stroke();
 }
 for(const l of layout.levels){
  const color=l.color??colors[l.key]??'#31445B',x=plotRight+10;
  ctx.strokeStyle=color;ctx.lineWidth=1.25;dash([4,6]);segment(chart.x,l.anchor,plotRight,l.anchor);dash([]);
  segment(plotRight,l.anchor,x,l.labelY);
  mark(l.text,x,l.labelY-12,railWidth,24,color);
 }
 for(const [lane,items,y] of [['head',layout.head,headY],['bottom',layout.bottom,bottomY]]){
  for(const a of items){
   const color=colors[a.kind];
   ctx.strokeStyle=color;ctx.lineWidth=1;dash([2,5]);
   segment(a.x,a.y,a.left+layout.laneWidth/2,lane==='head'?y+25:y);dash([]);
   mark(a.text,a.left,y,layout.laneWidth,25,color);
  }
 }
 ctx.restore();
}
return Object.freeze({plan,paint,colors});
});
