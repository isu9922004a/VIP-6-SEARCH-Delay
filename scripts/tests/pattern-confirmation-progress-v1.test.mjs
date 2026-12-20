import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPatternConfirmationProgress as build, breakoutEvidence, sameVerifiedVolumeScope} from '../../pattern-confirmation-progress-v1.mjs';

const full='TWSE_REGULAR_ODD_AFTER_HOURS_WITH_BLOCK';
const fixture={
 volumeScopes:Array(6).fill(full),retestVolumeScopes:[full,full],
 date:'2026-12-18',dataVerified:true,close:25.90,previousClose:25.10,dayVolume:31_716,
 previousFiveVolumes:[31_164,19_005,17_105,151_053,16_163],
 hook:{priorLow:24.5,priorMa10:24.8,priorHigh:25.2,peakHigh:26,period:10,priorDate:'2026-12-17',peakDate:'2026-12-16'}
};
test('6887 display separates prior close-through from the higher swing line and does not claim a volume breakout',()=>{
 const before=structuredClone(fixture);
 const result=build(fixture);
 assert.equal(result.status,'hook-above-prior-high');
 assert.equal(result.lines.length,3);
 assert.match(result.lines[0],/收 25\.90 元，已越過前一個交易日高點 25\.20 元，但還沒站上這一波前高 26 元/);
 assert.match(result.lines[1],/比前一個交易日多，是前 5 個交易日均量的 0\.68 倍/);
 assert.doesNotMatch(result.lines.join('\n'),/買進|買點|放量突破/);
 assert.deepEqual(result.levels.map(({id,label,price,date})=>[id,label,price,date]),[
  ['prior-low','回踩觀察',24.5,'2026-12-17'],['prior-ma','前一交易日 10 天均價',24.8,'2026-12-17'],
  ['prior-high','前一交易日高點',25.2,'2026-12-17'],['swing-high','這一波前高',26,'2026-12-16']
 ]);
 assert.deepEqual(fixture,before);
});
test('equality is only a touch; even a lost former breakout can be reclaimed or touched without rewriting original status',()=>{
 const touchOne=build({...fixture,close:25.2});
 const touchTwo=build({...fixture,close:26});
 assert.equal(touchOne.status,'hook-touch-prior-high');
 assert.equal(touchTwo.status,'hook-touch-peak');
 for(const x of [touchOne,touchTwo])assert.match(x.lines[0],/碰到.*還不算站上/);
 assert.equal(build({...fixture,close:26.05}).status,'hook-above-peak');
 const makeLost=close=>build({...fixture,close,hook:null,breakout:{level:25.2,status:'lost',date:'2026-12-17'}});
 assert.match(makeLost(25.19).lines[0],/跌破原突破關卡/);
 assert.match(makeLost(25.2).lines[0],/碰到.*還沒站回/);
 assert.match(makeLost(25.21).lines[0],/前次突破失守，目前收盤已站回/);
 assert.equal(makeLost(25.21).status,'lost');
});
test('remaining #9 view states repeat verified facts without recalculating breakout requirements',()=>{
 const draw=(status,close,old='2026-12-17')=>build({...fixture,close,hook:null,breakout:{status,level:25.2,date:old}});
 assert.match(draw('held',25.3).lines[0],/已站上核驗關卡/);
 assert.match(draw('held',25.2).lines[0],/還不算站上/);
 assert.match(draw('intraday-rejected',25.1).lines[0],/盤中越過.*收盤沒站上/);
 assert.match(draw('waiting',25.3).lines[0],/突破狀態待核對/);
 assert.deepEqual(draw('intraday-rejected',25.3).levels,[]);
 assert.deepEqual(draw('held',25.1).levels,[]);
 assert.equal(draw('held',25.3,'<x>').levels[0].date,undefined);
});
test('former low and prior-day MA are descriptive, not invented risk or buy conditions',()=>{
 const shown=build({...fixture,close:24.49,hook:{...fixture.hook,period:10}});
 assert.match(shown.lines[2],/收盤低於 24\.50 元（前一交易日低點，僅供觀察）.*低於前一交易日 10 天均價 24\.80 元/);
 assert.doesNotMatch(shown.lines.join('\n'),/停損|失效|已失守|買進/);
 assert.match(build({...fixture,close:24.8}).lines[2],/等於前一交易日 10 天均價/);
});
test('unverified or invalid dates, levels and volume fail closed; no HTML or untrusted fields escape',()=>{
 for(const given of [{...fixture,dataVerified:1},{...fixture,dataVerified:false},{...fixture,date:'2026-02-31'},{...fixture,close:NaN}]){
  assert.deepEqual(build(given),{status:'unverified',lines:['型態：盤後資料待核對。'],levels:[]});
 }
 const malformed=build({...fixture,hook:{...fixture.hook,priorMa10:'<b>00</b>'},breakout:{level:25,status:'<script>'}});
 assert.match(malformed.lines[0],/暫無核驗關卡/);
 assert.deepEqual(malformed.levels,[]);
 for(const volume of [[1,2,3,4],Array(5),[1,2,3,4,-1],[0,0,0,0,0],[1,2,3,4,Infinity],[1,2,3,4,5,6]]){
  assert.match(build({...fixture,previousFiveVolumes:volume}).lines[1],/待核對/);
 }
 const zero=build({...fixture,dayVolume:0,hook:{...fixture.hook,priorDate:'<b>',peakDate:'2026-12-24'}});
 assert.match(zero.lines[1],/0\.00 倍/);
 assert.doesNotMatch(JSON.stringify(zero),/[<>&]/);
 assert.equal(zero.levels[0].date,undefined);
 assert.equal(zero.levels[3].date,undefined);
});

test('verified observation distinguishes touch, first close, held, retest, and loss without changing strategy',()=>{
 const date='2026-12-18', prior='2026-12-17';
 const today={date,high:30,close:29,priorHigh:30};
 for(const [watch,status,copy] of [
  [null,'intraday-touch',/盤中碰到/],
  [{date,line:28,age:0},'first-close',/首次收盤站上/],
  [{date:prior,line:28,age:1,streak:2},'confirmed-held',/連續至少兩個交易日/],
  [{date:prior,line:28,age:1,streak:2,retest:true},'retest-held',/拉回到.*量比突破日少/],
  [{date:prior,line:30,age:1,failed:date},'lost',/跌破原突破關卡/],
 ]){
  const breakout=breakoutEvidence(watch,today);
  const result=build({...fixture,date,close:today.close,hook:null,breakout});
  assert.equal(result.status,status);
  assert.match(result.lines[0],copy);
  assert.doesNotMatch(result.lines.join(' '),/直接買進/);
 }
 assert.equal(breakoutEvidence({date:'2026-12-21',line:28},today),null);
 const noBreakout=breakoutEvidence(null,{...today,high:29.5});
 assert.equal(noBreakout.status,'below-prior-high');
 assert.match(build({...fixture,date,close:today.close,hook:null,breakout:noBreakout}).lines[0],/目前沒有突破需要追蹤/);
 assert.equal(breakoutEvidence(null,{...today,high:28}),null);
});

test('2330 real 12/18 scope uncertainty retains price evidence and suppresses mixed volume',()=>{
 const f={dataVerified:true,date:'2026-12-18',close:2125,previousClose:2090,dayVolume:54350348,
  previousFiveVolumes:[37730879,28001867,35102506,41136712,32037689],
  breakout:{date:'2026-12-18',status:'first-close',level:2105}};
 for (const volumeScopes of [undefined,Array(6).fill('OFFICIAL_REPORTED_SCOPE_UNVERIFIED'),
   [full,full,full,full,full,'TWSE_REGULAR_ODD_AFTER_HOURS_WITHOUT_BLOCK']]) {
  const result=build({...f,volumeScopes});
  assert.match(result.lines[0],/首次收盤站上 2,105 元/);
  assert.equal(result.lines[1],'量能：成交量統計口徑待核對。收盤比前一個交易日高。');
  assert.doesNotMatch(result.lines.join(' '),/1\.56|比前一個交易日多/);
 }
 assert.equal(sameVerifiedVolumeScope(Array(6).fill(full),6),true);
 assert.equal(sameVerifiedVolumeScope(new Array(6),6),false);
 const retest=build({...f,breakout:{date:'2026-12-17',status:'retest-held',level:2105}});
 assert.doesNotMatch(retest.lines[0],/量比突破日少/);
});
