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
// First-page presentation only.  All prices and dates come from the existing model.
const compactFormat=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const priceText=n=>finite(n)?compactFormat.format(n):'資料不足';
const concise={resistance:'前高壓',support:'前低撐',bullSupport:'多方撐',bearResistance:'空方壓',k3:'生命線',
 high10:'10日高',low10:'10日低',volumeSupport:'大量撐',volumePressure:'大量壓',volumeKey:'大量價'};
const closeBadge=Object.freeze({background:'#FFF1C2',foreground:'#624100',outline:'#94670B'});
const priority={latest:100,k3:90,resistance:80,bearResistance:79,support:75,bullSupport:70,volumeSupport:65,volumePressure:65,volumeKey:65,low10:60,high10:59};
const eventText={breakWatch:'破觀',breakConfirmed:'突破',supportLost:'失守',retestWatch:'回測',retestHeld:'守穩',falseBreak:'假破'};
const overlaps=(a,b,m=3)=>a.x<b.x+b.w+m&&a.x+a.w+m>b.x&&a.y<b.y+b.h+m&&a.y+a.h+m>b.y;
function compactPlan(result,{bars,chart,xAt,yAt,settings={},mode='professional',additionalLevels=[],markers=[],ticks=[]}){
 const {x,y,w,h}=chart,right=x+w,bottom=y+h;
 const byDate=new Map(bars.map((b,i)=>[b.date,i]));
 const swings=(result?.zigzag||[]).filter(s=>byDate.has(s.occurredAt));
 const line=present(settings,'swingLine')?swings.map(s=>({x:xAt(byDate.get(s.occurredAt)),y:yAt(s.price)})):[];
 const bounds=bars.map((b,i)=>({x:xAt(i)-Math.max(3,w/bars.length*.275),y:yAt(b.high),w:Math.max(6,w/bars.length*.55),h:Math.max(2,yAt(b.low)-yAt(b.high))}));
 const rows=[],gap=Math.max(34,Math.ceil(h*.028));
 const all=[...additionalLevels,...levelsFor(result||{},settings)]
  .filter(l=>finite(l.price)&&finite(yAt(l.price))&&(l.key==='latest'||concise[l.key]))
  .sort((a,b)=>(priority[b.key]||0)-(priority[a.key]||0));
 for(const l of all){
  const anchor=yAt(l.price),goal=pos(anchor,y+14,bottom-14);
  const labelY=[goal,y+14,bottom-14,...rows.flatMap(r=>[r.labelY-gap,r.labelY+gap])]
   .filter(v=>v>=y+14&&v<=bottom-14&&rows.every(r=>Math.abs(v-r.labelY)>=gap-.001))
   .sort((a,b)=>Math.abs(a-goal)-Math.abs(b-goal))[0];
  if(finite(labelY))rows.push({...l,anchor,labelY,text:l.key==='latest'?priceText(l.price):concise[l.key],
   color:l.key==='latest'?closeBadge.outline:l.key==='k3'?'#075985':l.color??colors[l.key]??'#31445B'});
 }
 const used=[], extrema=[];
 const extreme=(key,kind,color)=>{
  const value=(kind==='high'?Math.max:Math.min)(...bars.map(b=>b[key]));
  const index=bars.findLastIndex(b=>b[key]===value),cx=xAt(index),cy=yAt(value);
  const width=Math.max(60,priceText(value).length*14+19),tryLeft=cx>x+w*.7;
  const dir=kind==='high'?-1:1;
  for(const dy of [0,dir*16,dir*31,dir*47,-dir*15,-dir*29,dir*62]){
   for(const side of (tryLeft?[-1,1]:[1,-1])){
    for(const space of [13,21,30,43]){
    const rect={x:side<0?cx-width-space:cx+space,y:cy-11+dy,w:width,h:23};
    if(rect.x<x||rect.x+width>right||rect.y<y-29||rect.y+23>bottom+4||used.some(b=>overlaps(rect,b))||bounds.some(b=>overlaps(rect,b,0)))continue;
    extrema.push({...rect,color,text:side<0?priceText(value)+'→':'←'+priceText(value)});used.push(rect);return;
    }
   }
  }
 };
 const add=(kind,text,index,sides,color)=>{
  const cx=xAt(index),b=bars[index],width=kind==='head'||kind==='bottom'?29:37,height=25;
  for(let lane=0;lane<30;lane+=1)for(const side of sides){
   const anchor=yAt(side==='above'?b.high:b.low),markerX=pos(cx-width/2,x,right-width);
   const markerY=side==='above'?anchor-32-lane*28:anchor+7+lane*28;
   // Reserve the pointer itself as well as the pill.
   const box={x:markerX,y:markerY-(side==='below'?6:0),w:width,h:height+6};
   if(box.y<y-32||box.y+box.h>bottom+5||used.some(v=>overlaps(box,v))||
      bounds.some((v,i)=>i!==index&&overlaps(box,v,0)))continue;
   used.push(box);return {kind,text,index,cx,x:markerX,y:markerY,w:width,h:height,side,color,pointer:lane===0};
  }
  return null;
 };
 const candles=[];
 if(present(settings,'pivots'))for(const kind of ['head','bottom']){
  for(const s of swings.filter(s=>s.kind===kind).slice(-(mode==='full'?3:2)).reverse()){
   const tag=add(kind,kind==='head'?'頭':'底',byDate.get(s.occurredAt),[kind==='head'?'above':'below'],colors[kind]);
   if(tag)candles.push(tag);
  }
 }
 if(present(settings,'lifelines'))for(const k of markers){
  const index=byDate.get(k.date),short=String(k.label).match(/K[0-3]/)?.[0];
  if(index===undefined||!short)continue;
  const here=candles.find(v=>v.index===index),sides=here?.side==='above'?['below','above']:['above','below'];
  const tag=add('life',short,index,sides,'#574124');if(tag)candles.push(tag);
 }
 extreme("high","high","#AA2030");extreme("low","low","#137443");
 const events=[];
 const allowed=e=>['breakWatch','breakConfirmed','supportLost'].includes(e.kind)?present(settings,'breaks'):present(settings,'retests');
 for(const e of (result?.events||[]).filter(e=>eventText[e.kind]&&allowed(e)&&byDate.has(e.date)).slice(-(mode==='full'?3:1)).reverse()){
  const cx=xAt(byDate.get(e.date)),left=pos(cx-31,x,right-62);
  for(let lane=0;lane<3;lane++){
   const box={x:left,y:bottom+10+lane*24,w:62,h:23};
   if(events.some(t=>overlaps(box,t,1)))continue;
   events.push({...box,cx,text:eventText[e.kind],color:colors[e.kind]});break;
  }
 }
 return {chart,line,candles,events,extrema,levels:rows,ticks:ticks.filter(t=>finite(t.price))};
}
function paintCompact(ctx,layout,{legendY,legendLeft=35,legendWidth=1210,axisX,fillText,setFont}){
 const {chart,line,candles,events,extrema,levels,ticks}=layout,right=chart.x+chart.w;
 const segment=(x1,y1,x2,y2)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();};
 const text=(value,x,y,width,color)=>fillText(value,x,y,width,22,color,800,18);
 const triangle=(x,y,dir,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.lineTo(x,y+dir*6);ctx.closePath();ctx.fill();};
 ctx.save();
 if(line.length>=2){
  ctx.strokeStyle='#89929B';ctx.lineWidth=1.3;ctx.beginPath();
  line.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();
 }
 const labels=levels.filter(l=>l.key!=='latest').map(l=>({...l,label:l.text+' '+priceText(l.price)}));
 const legend=[],legendSize=27,legendLeading=32;
 let xx=legendLeft,row=0;
 for(const l of labels){
  setFont(legendSize,800);
  const width=Math.ceil(ctx.measureText(l.label).width)+2;
  if(xx!==legendLeft&&xx+width>legendLeft+legendWidth){row++;xx=legendLeft;}
  const yy=legendY+row*legendLeading;
  fillText(l.label,xx,yy,width,legendSize,l.color,800,legendSize);
  legend.push({text:l.label,x:xx,y:yy,w:width,fontSize:legendSize});xx+=width+28;
 }
 const railW=137,railX=right+12,railTextWidth=railW-12;
 let latestWidth=null;
 for(const t of ticks)text(priceText(t.price),axisX,t.y-11,119,'#596674');
 for(const l of levels.slice().reverse()){
  ctx.strokeStyle=l.color;ctx.lineWidth=l.key==='k3'?2.4:1.35;ctx.setLineDash([6,5]);
  segment(chart.x,l.anchor,right,l.anchor);ctx.setLineDash([]);
  // Matching colors tie badges to short horizontal ticks; no crossing leaders.
  segment(right,l.anchor,right+7,l.anchor);
  const quote=l.key==='latest';
  ctx.fillStyle=quote?closeBadge.background:l.color;ctx.fillRect(railX,l.labelY-15,railW,30);
  if(quote){ctx.strokeStyle=closeBadge.outline;ctx.lineWidth=1.5;ctx.strokeRect(railX+.75,l.labelY-14.25,railW-1.5,28.5);}
  // Reserve full space for the only numeric badge. Right-align it without
  // ellipsis, preserving precision independently of other label widths.
  let size=l.key==='latest'?28:25;setFont(size,800);
  while(size>22&&ctx.measureText(l.text).width>railTextWidth)setFont(--size,800);
  const actual=Math.ceil(ctx.measureText(l.text).width);
  fillText(l.text,railX+6+(l.key==='latest'?Math.max(0,railTextWidth-actual):0),l.labelY-14,Math.max(actual+1,railTextWidth),size,quote?closeBadge.foreground:'#FFFFFF',800,size);
  if(l.key==='latest')latestWidth={required:actual,available:railTextWidth,fontSize:size};
 }
 for(const a of extrema)text(a.text,a.x,a.y,a.w,a.color);
 for(const a of candles){
  ctx.fillStyle=a.color;ctx.beginPath();ctx.roundRect(a.x,a.y,a.w,a.h,a.kind==='life'?5:2);ctx.fill();
  const tipX=pos(a.cx,a.x+6,a.x+a.w-6);
  if(a.pointer)triangle(tipX,a.side==='above'?a.y+a.h:a.y,a.side==='above'?1:-1,a.color);
  fillText(a.text,a.x+2,a.y+1,a.w-4,23,'#FFFFFF',800,22);
 }
 for(const e of events){
  triangle(e.cx,e.y+3,-1,e.color);text(e.text,e.x+7,e.y+5,53,e.color);
 }
 ctx.restore();
 return {legend,railRight:railX+railW,latestWidth,closeBadge};
}

return Object.freeze({plan,paint,colors,priceText,compactPlan,paintCompact});
});
