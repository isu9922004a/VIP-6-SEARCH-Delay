(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ShitouLifelineStructure936=api;
})(globalThis,function(){
'use strict';
const VERSION='LIFELINE_STRUCTURE_V936_1';
const RULES=Object.freeze({pivotRadius:2,visibleSessions:30,volumeWindow:20,retestTolerance:.0075,falseBreakWindow:3,breakConfirmCloses:2});
const positive=n=>Number.isFinite(n)&&n>0;
const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const distance=(current,level)=>positive(current)&&positive(level)?100*(current-level)/level:null;
const eventText=Object.freeze({
  breakWatch:'突破觀察',breakConfirmed:'突破確認',supportLost:'支撐失守',retestWatch:'回測觀察',
  retestHeld:'回測守穩',falseBreak:'假突破警戒'
});
const turnText=Object.freeze({bull:'高點與低點逐步墊高，多方結構較強。',bear:'高點與低點逐步降低，空方結構較強。',
  mixed:'高點與低點互相交錯，目前方向不明。',insufficient:'已確認的高低點不足，先不判斷方向。'});
function normalize(bars,asOf,completed){
  // The integration must first bind asOf to an authenticated completed session.
  if(completed!==true||!day(asOf)||!Array.isArray(bars)||!bars.length)return null;
  const result=[];
  for(const b of bars){
    if(!day(b?.date))return null;
    if(b.date>asOf)continue;
    if(b.completed===false||(result.length&&result.at(-1).date>=b.date)||
      ![b.open,b.high,b.low,b.close].every(positive)||
      b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close))return null;
    result.push({date:b.date,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume});
  }
  return result.at(-1)?.date===asOf?result:null;
}
function pivotsAt(bars,confirmation,span){
  const p=confirmation-span;
  if(p<span)return [];
  const b=bars[p],neighbors=bars.slice(p-span,confirmation+1).filter((_,i)=>i!==span);
  const create=(kind,price)=>({kind,price,occurredAt:b.date,confirmedAt:bars[confirmation].date,
    index:p,confirmedIndex:confirmation});
  const high=neighbors.every(x=>b.high>x.high),low=neighbors.every(x=>b.low<x.low);
  return [...(high?[create('head',b.high)]:[]),...(low?[create('bottom',b.low)]:[])];
}
function reducePivots(raw){
  const reduced=[],counts=new Map();
  for(const p of raw)counts.set(p.index,(counts.get(p.index)??0)+1);
  for(const p of raw){
    const last=reduced.at(-1);
    // An outside bar may qualify as both. Keep both in raw; without minute
    // data we cannot infer which was first, so do not draw a vertical swing.
    if(counts.get(p.index)!==1)continue;
    if(last?.kind!==p.kind)reduced.push(p);
    else if(p.kind==='head'?p.price>last.price:p.price<last.price)reduced[reduced.length-1]=p;
  }
  return reduced;
}
function volumeAnchor(bars,volume,n){
  if(!volume||volume.verified!==true||volume.unit!=='shares'||typeof volume.source!=='string'||
     !volume.source.trim()||volume.tradeDate!==bars.at(-1).date)return {status:'unverified'};
  if(bars.length<n)return {status:'insufficient'};
  const rows=bars.slice(-n);
  if(rows.some(x=>!Number.isSafeInteger(x.volume)||x.volume<=0))return {status:'unverified'};
  // When volumes tie, use the latest occurrence. Never substitute turnover.
  const b=rows.reduce((a,r)=>r.volume>=a.volume?r:a);
  const close=bars.at(-1).close;
  return {status:'verified',price:b.close,occurredAt:b.date,shares:b.volume,label:close>b.close?'大量支撐':
    close<b.close?'大量壓力':'大量關鍵價',description:'最大量日收盤是參考價，不是主力成本。'};
}
function analyze({bars,asOf,completed,volume,lifeLine}={}){
  const rows=normalize(bars,asOf,completed);
  if(!rows)return null;
  const raw=[],events=[],heads=[],bottoms=[];
  const {pivotRadius,volumeWindow,retestTolerance,falseBreakWindow,breakConfirmCloses}=RULES;
  const add=(kind,i,x)=>events.push({kind,label:eventText[kind],date:rows[i].date,index:i,price:x.p.price,
    pivotOccurredAt:x.p.occurredAt,pivotConfirmedAt:x.p.confirmedAt});
  for(let i=0;i<rows.length;i++){
    const q=rows[i],prev=rows[i-1];
    if(prev){
      // Only levels confirmed as of a preceding close participate in crossing logic.
      const available=heads.findLast(x=>x.state==='resistance'&&prev.close<=x.p.price&&q.close>x.p.price);
      for(const x of heads){
        if(x.state==='resistance')continue;
        if(x.state==='lost')continue;
        if(q.close<x.p.price){
          if(i-x.crossed<=falseBreakWindow){add('falseBreak',i,x);x.state='resistance';}
          else x.state='lost';
          continue;
        }
        if(x.state==='crossing'){
          x.above=q.close>x.p.price?x.above+1:0;
          if(x.above>=breakConfirmCloses){x.state='potential';add('breakConfirmed',i,x);}
        }else if(x.state==='potential'&&q.low>=x.p.price*(1-retestTolerance)&&
          q.low<=x.p.price*(1+retestTolerance)&&q.close>=x.p.price){
          x.state='retesting';x.retest=i;add('retestWatch',i,x);
        }else if(x.state==='retesting'&&i>x.retest&&q.close>x.p.price&&q.close>prev.close){
          x.state='held';add('retestHeld',i,x);
        }
      }
      if(available&&available.state==='resistance'){
        // In a close that crosses several old highs report only the most recent
        // confirmed level; mark the other crossed levels so they cannot reappear as fresh resistance.
        for(const x of heads)if(x!==available&&x.state==='resistance'&&prev.close<=x.p.price&&q.close>x.p.price)x.state='lost';
        available.state='crossing';available.crossed=i;available.above=1;add('breakWatch',i,available);
      }
      const support=bottoms.findLast(x=>x.state==='support'&&prev.close>=x.p.price&&q.close<x.p.price);
      for(const x of bottoms)if(x.state==='potentialResistance'&&q.close>x.p.price)x.state='lost';
      if(support){
        for(const x of bottoms)if(x.state==='support'&&prev.close>=x.p.price&&q.close<x.p.price)x.state='potentialResistance';
        add('supportLost',i,support);
      }
    }
    for(const p of pivotsAt(rows,i,pivotRadius)){
      raw.push(p);
      if(p.kind==='head')heads.push({p,state:'resistance'});
      else bottoms.push({p,state:'support'});
    }
  }
  const close=rows.at(-1).close,reduced=reducePivots(raw);
  const previousHigh=raw.findLast(p=>p.kind==='head')??null,previousLow=raw.findLast(p=>p.kind==='bottom')??null;
  const resistance=heads.findLast(x=>x.state==='resistance'&&x.p.price>close)?.p??null;
  const support=bottoms.findLast(x=>x.state==='support'&&x.p.price<close)?.p??null;
  const potentialSupport=[...heads].reverse().find(x=>['crossing','potential','retesting','held'].includes(x.state));
  const potentialResistance=bottoms.findLast(x=>x.state==='potentialResistance');
  const h=reduced.filter(x=>x.kind==='head').slice(-2),l=reduced.filter(x=>x.kind==='bottom').slice(-2);
  const structure=h.length<2||l.length<2?'insufficient':h[1].price>h[0].price&&l[1].price>l[0].price?'bull':
    h[1].price<h[0].price&&l[1].price<l[0].price?'bear':'mixed';
  const originalLife=positive(lifeLine)?lifeLine:null;
  const lifeStatus=originalLife===null?'unverified':close<originalLife?'lost':close===originalLife?'at':'held';
  const currentEvents=events.filter(x=>x.date===asOf),volumeLevel=volumeAnchor(rows,volume,volumeWindow);
  return {version:VERSION,asOf,close,rows:rows.slice(-RULES.visibleSessions),
    rawPivots:raw,zigzag:reduced,events,currentEvents,resistance,support,previousHigh,previousLow,
    potentialSupport:potentialSupport?{...potentialSupport.p,confirmedRetest:potentialSupport.state==='held'}:null,
    potentialResistance:potentialResistance?{...potentialResistance.p,confirmedRetest:false}:null,
    volumeLevel,lifeLine:originalLife,lifeStatus,structure,structureText:turnText[structure],distancePct:{
      resistance:distance(close,resistance?.price),support:distance(close,support?.price),lifeLine:distance(close,originalLife)}};
}
return Object.freeze({VERSION,RULES,analyze,distance});
});
