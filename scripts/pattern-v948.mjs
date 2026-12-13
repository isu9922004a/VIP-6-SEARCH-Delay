import {breakoutWatch} from '../breakout-watch-v949.mjs';
// Completed, unadjusted daily bars only. Experimental, long-side quality score.
// Each component has a fixed budget. The short watchlist uses separate labels only.
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const rounded=v=>Math.round(v*100)/100;
const ema=(a,n)=>a.reduce((out,v,i)=>{
 out.push(i?out[i-1]+2*(v-out[i-1])/(n+1):v);return out;
},[]);
export function pattern(b,day,indexReturn=null){
 if(!Array.isArray(b)||b.length<60||b.at(-1)?.date!==day||
    b.some((x,i)=>!x||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||(i&&x.date<=b[i-1].date)||
    ![x.open,x.high,x.low,x.close,x.volume].every(v=>Number.isFinite(v)&&v>0)||
    x.low>Math.min(x.open,x.close)||x.high<Math.max(x.open,x.close)))return null;
 const t=b.at(-1),p=b.at(-2),c=t.close,cl=b.map(x=>x.close);
 const ma=(n,i=0)=>mean(cl.slice(-n-i,i?-i:undefined));
 const periods=[5,10,20],av=periods.map(n=>ma(n));
 const spread=i=>{
  const a=periods.map(n=>ma(n,i));
  return Math.max(...a)/Math.min(...a)-1;
 };
 const highs=n=>Math.max(...b.slice(-n-1,-1).map(x=>x.high));
 const lows=n=>Math.min(...b.slice(-n-1,-1).map(x=>x.low));
 const high=highs(5),low=lows(5),prior=b.slice(-21,-1);
 const held=b.slice(-10).filter((x,i)=>x.close>=ma(5,9-i)).length;
 const up=['low','high'].filter(k=>mean(b.slice(-5).map(x=>x[k]))>mean(b.slice(-10,-5).map(x=>x[k]))).length;
 const trend=held+5*up;
 let days=0;
 while(days<5&&spread(days+2)>spread(days+1))days++;
 const tight=spread(1)<=.035,expands=tight&&spread(0)>spread(1)&&c>Math.max(...av)&&av[0]>ma(5,1);
 const squeeze=(tight?5:0)+Math.min(5,days*2)+(expands?5:0);
 // Both sides of the projected cross use the same flat-close scenario.
 const flat=periods.map((n,i)=>av[i]+(c-cl.at(-n))/n);
 const favorable=periods.filter((n,i)=>flat[i]>av[i]+1e-9);
 const cross=av[0]<=av[1]&&flat[0]>flat[1]+1e-9;
 const upper=(t.high-Math.max(t.open,c))/(t.high-t.low||1);
 const pos=(c-t.low)/(t.high-t.low||1);
 const through=c>high,failed=t.high>=high&&c<high;
 const earlier=Math.max(...b.slice(-7,-2).map(x=>x.high));
 const heldBreak=p.close>earlier&&t.low<=earlier*1.01&&c>earlier;
 const retest=heldBreak||(t.low<=av[0]*1.005&&c>av[0]&&c>t.open);
 const candle=failed?0:((through||retest)?8:c>av[0]?4:0)+(pos>=.7?4:0)+(upper<.25&&t.high>t.low?3:0);
 const ratio=t.volume/mean(b.slice(-6,-1).map(x=>x.volume));
 const volume=c>p.close&&ratio>=1.25?10:c<p.close&&ratio<1?6:ratio>=.8?4:0;
 const slow=ema(cl,26),dif=ema(cl,12).map((v,i)=>v-slow[i]),signal=ema(dif,9);
 const osc=dif.map((v,i)=>v-signal[i]),[a,d,e]=osc.slice(-3);
 const momentum=e>0&&d<=0?0:e>0&&e>d?1:e>0?2:e>d&&d>a?3:e>d?4:5;
 const ceiling=Math.min(...prior.map(x=>x.high).filter(v=>v>c));
 const room=Number.isFinite(ceiling)?rounded((ceiling/c-1)*100):null;
 // A tie is not price discovery. Keep room null instead of inventing a price target.
 const high20=highs(20),newHigh=c>high20;
 const band=i=>2*Math.sqrt(mean(cl.slice(-20-i,i?-i:undefined).map(x=>(x-ma(20,i))**2)));
 const wide=band(0)>0&&c>=av[2]+band(0)&&band(0)/av[2]>band(1)/ma(20,1);
 const gap=rounded(100*(c/av[2]-1)),hot=gap>=10||c/av[0]>=1.07||wide;
 const weakening=e<d,wick=upper>=.4&&ratio>=1.5;
 const nearLow=c>=low&&c/low<=1.02,pressure=t.high>=highs(10)*.98&&upper>=.4;
 // Replace the space budget only on a strict close above all 20 prior highs.
 // 5 for the close, 5 for a strong volume-backed finish, 5 for healthy follow-through.
 const confirmed=volume===10&&pos>=.7&&!wick;
 const breakoutPoints=5+(confirmed?5:0)+(confirmed&&momentum<=1&&!hot?5:0);
 const space=newHigh?breakoutPoints:room===null?0:room>=5?15:room>=3?10:room>=1?5:0;
 const parts=[trend,squeeze,favorable.length*5,candle,volume,[10,9,4,7,4,0][momentum],space];
 const penalty=hot&&(weakening||wick)?10:wick?5:0;
 const score=Math.max(0,parts.reduce((sum,n)=>sum+n,0)-penalty);
 const relative=Number.isFinite(indexReturn)?rounded((c/cl.at(-11)-1-indexReturn)*100):null;
 return {watch:breakoutWatch(b),close:c,high,high20,newHigh,low,held,up,days,tight,expands,favorable,cross,through,failed,retest,heldBreak,
  ratio:rounded(ratio),momentum,room,wide,gap,hot,wick,weakening,nearLow,pressure,relative,
  ma5:rounded(av[0]),parts,penalty,score};
}
