// Descriptive next-session OHLC proxies only. Use only same-day archived ranks,
// never substitute a newer history for the signal day. Run from the repo root.
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {pattern} from './pattern-v948.mjs';
const read=path=>JSON.parse(readFileSync(path));
const days=read('data/research/manifest.json').researchSessions;
const ranks='data/web-strategy-ranks',groups=new Map();
const byCode=m=>new Map(m.rows.map(x=>[x.code,x]));
const openClose=q=>100*(q.close*(1-.001425-.0015-.0005)/(q.open*(1+.001425+.0005))-1);
for(const day of readdirSync(ranks).sort()){
 const i=days.indexOf(day),next=days[i+1];
 if(i<10||!next||![day,next].every(d=>existsSync('data/market/archive/'+d+'.json')))continue;
 const [today,tomorrow]=[day,next].map(d=>read('data/market/archive/'+d+'.json'));
 if(today.tradeDateIso!==day||tomorrow.tradeDateIso!==next||!today.marketCoverageReady||!tomorrow.marketCoverageReady)continue;
 const q0=byCode(today),q1=byCode(tomorrow);
 // Today's breadth, known at the close, sets the regime. Never group by tomorrow's return.
 const changes=today.rows.filter(q=>Number.isFinite(q.change));
 const regime=changes.filter(q=>q.change>0).length>changes.length/2?'多數上漲':'上漲未過半';
 for(let strategy=1;strategy<=6;strategy++){
  const path=ranks+'/'+day+'/strategy-'+strategy+'.json';
  if(!existsSync(path))continue;
  const r=read(path);
  if(r.date!==day||r.snapshotHash!==today.contentSha256||!['complete','partial'].includes(r.verificationStatus))continue;
  const rows=[];
  for(const row of r.rows){
   const file='data/research/'+day+'/'+row.code+'.json';
   if(!existsSync(file)||row.close!==q0.get(row.code)?.close)continue;
   const h=read(file);
   if(h.stock!==row.code||!h.isComplete||!h.completed||h.closeDate!==day||!h.dailySeriesMeta?.onlyCompletedBars)continue;
   const p=pattern(h.canonicalBars,day);
   if(p&&p.close===row.close)rows.push({p,code:row.code});
  }
  // Fix both portfolios before looking at the next session. Omit an entire pair
  // on missing quotes so the comparison never changes either side's membership.
  if(rows.length<2||rows.length!==r.rows.length)continue;
  const sets=[rows.slice(0,3),[...rows].sort((a,b)=>b.p.score-a.p.score).slice(0,3)];
  if(sets.flat().some(x=>!['open','high','low','close'].every(k=>q1.get(x.code)?.[k]>0)))continue;
  for(const [j,set] of sets.entries()){
   const key=[strategy,r.verificationStatus,regime,['原榜','型態'][j]].join(' / ');
   const g=groups.get(key)||{sessions:0,count:0,net:0,up:0,down:0,breakouts:0,failed:0};
   g.sessions++;
   for(const x of set){
    const q=q1.get(x.code);
    g.count++;g.net+=openClose(q);g.up+=100*(q.high/q.open-1);g.down+=100*(q.low/q.open-1);
    if(x.p.through){g.breakouts++;if(q.close<=x.p.high)g.failed++;}
   }
   groups.set(key,g);
  }
 }
}
console.table([...groups].map(([group,g])=>({group,days:g.sessions,rows:g.count,
 'net%':(g.net/g.count).toFixed(2),'high%':(g.up/g.count).toFixed(2),'low%':(g.down/g.count).toFixed(2),
 'lostBreakout%':g.breakouts?(100*g.failed/g.breakouts).toFixed(1):null})));
