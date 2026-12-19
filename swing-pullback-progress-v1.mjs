// Read-only price/volume observation. Never changes a plan, entry/stop,
// eligibility, score or ranking. Caller supplies verified completed daily bars.
export function describeSwingPullbackProgress({date,bars}={}){
 const notice='只看價量，未確認長期籌碼，不是買進訊號。';
 const show=(state,title,detail)=>({state,title,detail,notice});
 const unknown=()=>show('unknown','資料待核對','同日完整日線或成交量不足，暫不判讀。');
 const finite=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
 const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
 if(!validDate(date)||!Array.isArray(bars)||bars.length<6)return unknown();
 const window=bars.slice(-6), t=window[5], prev=window.slice(0,5), p=prev[4];
 if(t?.date!==date||window.some((b,i)=>!validDate(b?.date)||(i>0&&b.date<=window[i-1].date)||
    ![b.open,b.high,b.low,b.close,b.volume].every(finite)||b.high<Math.max(b.open,b.close)||
    b.low>Math.min(b.open,b.close)||b.low>b.high))return unknown();
 const floor=Math.min(...prev.map(b=>b.low)), ceiling=Math.max(...prev.map(b=>b.high));
 const avg=prev.reduce((sum,b)=>sum+b.volume,0)/5;
 if(!finite(avg))return unknown();
 const hadPullback=prev.some((b,i)=>i>0&&b.close<prev[i-1].close);
 if(t.close<floor||(t.low<floor&&t.close<p.close)){
  return show('weak','仍在走弱','價格跌破前 5 天低點，還不能把量縮當作止穩。');
 }
 if(hadPullback&&t.close>ceiling&&t.volume>avg){
  return show('firm','價格已轉強','收盤站上前 5 天高點，成交量高於前 5 天平均。');
 }
 if(hadPullback&&t.low>=floor&&t.close>=p.close&&t.volume<avg){
  return show('stabilizing','初步止穩，待轉強','成交量低於前 5 天平均，低點沒破，收盤也沒比昨天低。');
 }
 return show('watch','仍在觀察','還沒同時看到量縮守穩，或帶量收過前高。');
}
