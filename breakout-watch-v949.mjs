// Called only after the dated, completed OHLCV series passes the pattern checks.
// Freeze each reference on the breakout day. Never use next-day bars in that day's assessment.
export function breakoutWatch(bars){
 const last=bars.length-1,events=[];
 if(last<23)return undefined;
 for(let i=last-3;i<=last;i++){
  const bar=bars[i],prior=bars.slice(i-20,i);
  const high=n=>Math.max(...prior.slice(-n).map(x=>x.high));
  const h20=high(20),h5=high(5);
  const period=bar.close>h20?20:5;
  const line=period===20?h20:h5;
  if(bar.close<=line)continue;
  const base=prior.slice(-5).reduce((sum,x)=>sum+x.volume,0)/5;
  const event={date:bar.date,age:last-i,period,line,volume:bar.volume>=1.25*base,
   streak:1,retest:null,failed:null};
  for(const day of bars.slice(i+1)){
   if(day.close<line){event.failed=day.date;break;}
   event.streak=day.close>line?event.streak+1:0;
   if(day.low<=line*1.01)event.retest=day.volume<bar.volume;
  }
  events.push(event);
 }
 // Keep failures visible even after a rebound. Consecutive new highs do not
 // restart the first still-active three-session watch.
 const failed=events.findLast(x=>x.failed);
 if(failed)return failed;
 const t=bars[last],high5=Math.max(...bars.slice(last-5,last).map(x=>x.high));
 if(t.high>high5&&t.close<high5)return {date:t.date,period:5,line:high5,rejected:true};
 return events.find(x=>x.period===20)??events[0]??null;
}

export function watchSummary(p){
 const w=p?.watch;
 if(w===null)return {level:'none',brief:'近 4 日無收盤突破，暫不評級',detail:'近 4 個交易日未收在前高之上，沒有可追蹤的防守價。'};
 if(!w||!Number.isFinite(w.line)||w.line<=0||![5,20].includes(w.period)||!/^\d{4}-\d{2}-\d{2}$/.test(w.date))
  return {level:'pending',brief:'風險待核驗',detail:'突破資料尚未核驗，暫不判定風險。'};
 const price=Number(w.line.toFixed(2))+' 元';
 if(w.rejected)return {level:'high',brief:'高｜盤中突破未守住｜'+price,
  detail:'高風險。盤中越過前 5 天高點 '+price+'，收盤跌回下方，未形成收盤突破。'};
 if(!Number.isInteger(w.age)||w.age<0||w.age>3||!Number.isInteger(w.streak)||w.streak<0||w.streak>w.age+1||
    typeof w.volume!=='boolean'||![null,true,false].includes(w.retest)||!(w.failed===null||/^\d{4}-\d{2}-\d{2}$/.test(w.failed)))
  return {level:'pending',brief:'風險待核驗',detail:'追蹤資料不完整，暫不判定風險。'};
 const start=w.date.slice(5).replace('-','/')+' 突破前 '+w.period+' 天高點，防守價 '+price+'。';
 if(w.failed)return {level:'high',brief:'高｜突破失敗｜防守 '+price,detail:'高風險。'+start+
  w.failed.slice(5).replace('-','/')+' 收盤跌破，這次突破失敗。'+(p.close>w.line?'目前已重新站上。':'')};
 const held=w.streak>=2;
 const low=held&&w.volume&&w.retest===true&&!p.hot&&!p.wick&&!p.weakening;
 const state=!w.age&&!w.volume?'首日量不足':!w.age?'首日待確認':!held?'未連兩日站穩':!w.volume?'站穩但量不足':
  w.retest===true?'站穩且拉回量縮':w.retest===false?'拉回未量縮':'站穩待拉回';
 const label=low?'低':'中';
 const volume=w.volume?'突破有量':'突破量不足';
 const pullback=w.retest===null?'尚未拉回到防守價附近':w.retest?'拉回量縮':'拉回未量縮';
 const caution=p.wick?'放量後回落。':p.hot?'短線過熱。':p.weakening?'力道減弱。':'';
 return {level:low?'low':'medium',brief:label+'｜'+state+'｜防守 '+price,
  detail:label+'風險。'+start+volume+'，'+(held?'已連兩日收在上方':'尚未連兩日收在上方')+'，'+pullback+'。'+
   (w.age===3?'已追蹤滿 3 個交易日。':'突破後追蹤 '+w.age+'/3 日。')+caution};
}
