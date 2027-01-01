import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateSqueezeLaunch,replaySqueezeObservation,verifySqueezeLaunchBoard} from '../../squeeze-launch-v1.mjs';
function fixture(){
  const bars = Array.from({length:86},(_,i)=>{
    const date = new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10);
    const close=i<64 ? 98+(i%2?4:-4) : 100+(i-64)*.01;
    return {date,open:close,high:close+.1,low:close-.1,close,volume:i<78?4e6:1.2e6};
  });
  Object.assign(bars[84],{open:100.5,high:104.6,low:100.3,close:104.5,volume:4e6});
  const changes=new Map(bars.slice(1).map((b,i)=>[b.date,b.close-bars[i].close]));
  return {date:bars[84].date,code:'1234',bars,sessions:bars.map(b=>b.date),
    liquidity:{status:'PASS',pass:true},review:{status:'CLEAR'},officialRiskClear:true,referenceChanges:changes};
}
test('strict two-stage launch uses prior sessions, current close, and existing risk guards',()=>{
  const f=fixture(), out=evaluateSqueezeLaunch(f);
  assert.equal(out.status,'CONFIRMED');assert.equal(out.observationDate,f.bars[83].date);
  assert.ok(Math.abs(out.prior5High-100.29)<1e-9);assert.equal(out.defensePrice,out.prior5High);
  assert.equal(out.noChasePrice,107.635);assert.equal(out.researchOnly,true);assert.equal(out.tradeAllowed,false);
});
test('future bar never contributes, same result when missing or altered',()=>{
  const a=fixture(), b=fixture();
  b.bars[85]={date:b.bars[85].date,open:9999,high:9999,low:9999,close:9999,volume:9};
  assert.deepEqual(evaluateSqueezeLaunch(b),evaluateSqueezeLaunch(a));
  a.bars.pop();a.sessions.pop();
  assert.deepEqual(evaluateSqueezeLaunch(b),evaluateSqueezeLaunch(a));
});
test('price reference missing, reset, official-calendar gap fail closed',()=>{
  const a=fixture(); a.referenceChanges.delete(a.bars[5].date);
  assert.equal(evaluateSqueezeLaunch(a).status,'DATA');
  const b=fixture(); b.referenceChanges.set(b.bars[82].date,999);
  assert.equal(evaluateSqueezeLaunch(b).status,'DATA');
  const c=fixture();c.bars.splice(70,1);
  assert.equal(evaluateSqueezeLaunch(c).status,'DATA');
});
test('price continuity callback must return true for every pair',()=>{
  const f=fixture();delete f.referenceChanges;
  f.isContiguous=(prev,next)=>next.date!==f.bars[5].date;
  assert.equal(evaluateSqueezeLaunch(f).status,'DATA');
  f.isContiguous=()=>true;assert.equal(evaluateSqueezeLaunch(f).status,'CONFIRMED');
});
test('risk and liquidity cannot be overridden; missing proof is DATA',()=>{
  const f=fixture();
  assert.equal(evaluateSqueezeLaunch({...f,liquidity:{pass:false,status:'FAIL'}}).status,'WAIT');
  assert.equal(evaluateSqueezeLaunch({...f,review:{status:'WAIT'}}).status,'WAIT');
  assert.equal(evaluateSqueezeLaunch({...f,officialRiskClear:false}).status,'WAIT');
  assert.equal(evaluateSqueezeLaunch({...f,officialRiskClear:undefined}).status,'DATA');
});
test('intraday-only touch, long wick, low volume fail confirmation',()=>{
  for (const bar of [{high:105,close:100.4},{high:110},{volume:1e6}]){
    const f=fixture();Object.assign(f.bars[84],bar);
    f.referenceChanges.set(f.date,f.bars[84].close-f.bars[83].close);
    assert.equal(evaluateSqueezeLaunch(f).status,'NONE');
  }
});
test('insufficient data does not produce candidates or performance claims',()=>{
  const f=fixture();f.bars.shift();
  assert.equal(evaluateSqueezeLaunch(f).status,'DATA');
  assert.equal(replaySqueezeObservation(f.bars.slice(0,79)),null);
});

test('board extension rejects stale source hashes or unverified current risk',()=>{
  const f=fixture(), r=evaluateSqueezeLaunch(f), q={...f.bars[84],code:f.code,name:'測試股',market:'TWSE',quoteDate:f.date,volumeUnit:'shares'};
  const h='a'.repeat(64), ref='b'.repeat(64), sessions=f.sessions.slice(0,85);
  const market={tradeDateIso:f.date,marketCoverageReady:true,contentSha256:h,rows:[q],exclusionStatus:{ready:true}};
  const liquidity={date:f.date,snapshotHash:h,records:{'1234':{code:'1234',market:'TWSE',swing:f.liquidity,
    breakoutReviewV958:{status:'CLEAR',metrics:{prior5High:r.prior5High,volumeRatio:r.volumeRatio}}}}};
  const board={schema:'SQUEEZE_LAUNCH_RESEARCH_V1',asOf:f.date,marketSha256:h,referenceSha256:ref,researchOnly:true,
    candidates:[{...r,name:q.name,market:q.market}],pending:0,evaluated:1};
  const args={board,market,liquidity,referenceSha256:ref,sessions};
  assert.equal(verifySqueezeLaunchBoard(args),board);
  assert.equal(verifySqueezeLaunchBoard({...args,referenceSha256:h}),null);
  assert.equal(verifySqueezeLaunchBoard({...args,board:undefined}),null);
  assert.equal(verifySqueezeLaunchBoard({...args,board:{...board,asOf:f.bars[83].date}}),null);
  liquidity.records['1234'].breakoutReviewV958.status='WAIT';
  assert.equal(verifySqueezeLaunchBoard(args),null);
});
test('prior observation cannot be manufactured from current launch or future bars',()=>{
  const f=fixture();
  for(const b of f.bars.slice(0,84))b.volume=4e6;
  f.bars[84].volume=8e6;
  assert.equal(evaluateSqueezeLaunch(f).status,'NONE');
});
