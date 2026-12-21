// Display-only. Call for formal, same-session candidates after the existing rank checks.
import release from '../version-v50.js';
export const telegramRelease=release.displayCode;
const n='[0-9,]+(?:\\.[0-9]+)?';
const field=(line,label,unit)=>line.match(new RegExp('(?:^|｜)'+label+' *('+n+') *'+unit+'(?=｜|$)'))?.[1];
const short=(line)=>line.split('\n',1)[0];
export function rankReason(line,strategy,pattern){
 const row=short(line),score=field(row,'(?:[AB] 級 *)?','分');
 const ratio=field(row,'量比','倍')??field(row,'','倍');
 const amount=field(row,'成交金額','億(?:元)?');
 const dist=field(row,'距生命線','%');
 if(strategy===4&&dist&&score)return '距生命線 '+dist+'%・策略 '+score+' 分';
 if(strategy===5)return ['收盤站回 20 天均價',ratio&&'為前一日量 '+ratio+' 倍',amount&&'成交 '+amount+' 億元'].filter(Boolean).join('・');
 if(strategy===6&&score)return ['MACD+ '+score+' 分',ratio&&'量比 '+ratio+' 倍'].filter(Boolean).join('・');
 if(strategy===7)return '收盤上穿 60 天均價・5 日新高・放量';
 if(strategy===8)return '均線靠攏後放量突破・5 日新高';
 if(strategy===9&&Array.isArray(pattern?.parts)&&pattern.parts.length===7){
  const keys=['趨勢','均線靠攏','均線方向','K 棒','量能','MACD 動能','上方空間'];
  const caps=[20,15,15,15,10,10,15];
  const strong=pattern.parts.flatMap((v,i)=>Number.isFinite(v)&&v>0&&v<=caps[i]?[[v,i]]:[])
   .sort((a,b)=>b[0]-a[0]||a[1]-b[1]).slice(0,2).map(([v,i])=>keys[i]+' '+v+'/'+caps[i]+' 分');
  if(strong.length)return strong.join('・');
 }
 return '通過本策略篩選（榜單未附逐項數值）';
}
export function addRankReason(line,strategy,pattern){
 if(typeof line!=='string'||!Number.isInteger(strategy)||strategy<1||strategy>9||
    !/^(?:\d+\. )?\d{4,6} +[^\s｜]/u.test(line)||short(line).includes('｜入選：'))return line;
 const at=line.indexOf('\n'), mark='｜入選：'+rankReason(line,strategy,pattern);
 return at<0?line+mark:line.slice(0,at)+mark+line.slice(at);
}
