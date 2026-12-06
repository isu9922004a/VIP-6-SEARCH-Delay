'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compactPlan,priceText}=require('../../lifeline-structure-draw-v936.js');
const chart={x:35,y:814,w:982,h:741};
const cases=[
 {base:2260,low:1970,high:2350,anchors:[2260,2345,2350,2210,2205,1970],events:[26,27,28,29]},
 {base:40963.46,low:35442.41,high:44525.24,anchors:[40963.46,42794.41,42794.40,40719.61,41930.03,35442.41],events:[11,12,13,14]}
];
const column=['latest','bearResistance','resistance','bullSupport','k3','low10'];
for(const c of cases)test('V9.37 compact layout '+c.base,()=>{
 const width=chart.w/30,xAt=i=>chart.x+width*(i+.5),p=.1*(c.high-c.low);
 const yAt=v=>chart.y+(c.high+p-v)/(c.high-c.low+2*p)*chart.h;
 const bars=Array.from({length:30},(_,i)=>({date:String(i),high:i===28?c.high:c.base+(c.high-c.base)*.25,
  low:i===9?c.low:c.base-(c.base-c.low)*.25}));
 const result={zigzag:[{kind:'bottom',occurredAt:'9',price:c.low},{kind:'head',occurredAt:'28',price:c.high}],
  events:[{kind:'breakWatch',date:'27'},{kind:'breakConfirmed',date:'28'},{kind:'supportLost',date:'29'}]};
 const additionalLevels=column.map((key,i)=>({key,price:c.anchors[i]}));
 const markers=c.events.map((i,k)=>({date:String(i),label:'K'+(3-k)}));
 const layout=compactPlan(result,{bars,chart,xAt,yAt,markers,additionalLevels,mode:'full'});
 const {levels,candles,events,extrema}=layout;
 assert.equal(levels.length,6);
 assert.equal(levels[0].text,priceText(c.base));
 assert.equal(levels[0].labelY,yAt(c.base));
 assert.equal(extrema.length,2);
 assert.equal(candles.length,6,JSON.stringify(candles));
 assert.equal(events.length,3);
 for(let i=0;i<levels.length;i++)for(let j=i+1;j<levels.length;j++)assert.ok(Math.abs(levels[i].labelY-levels[j].labelY)>=31-.001);
 for(let i=0;i<candles.length;i++)for(let j=i+1;j<candles.length;j++){
  const a=candles[i],b=candles[j];
  assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,'adjacent candle markers overlap');
 }
 const k=candles.find(t=>t.index===28&&t.kind==='life');
 if(k)assert.notEqual(k.side,candles.find(t=>t.index===28&&t.kind==='head').side);
 const hidden=compactPlan(result,{bars,chart,xAt,yAt,markers,settings:{lifelines:false,pivots:false,swingLine:false,breaks:false}});
 assert.deepEqual([hidden.candles,hidden.events,hidden.line],[[],[],[]]);
});
test('V9.37 formats full precision with separators, no trailing decimals or units',()=>{
 assert.equal(priceText(40963.46),'40,963.46');
 assert.equal(priceText(2260),'2,260');
 assert.equal(priceText(NaN),'資料不足');
});
