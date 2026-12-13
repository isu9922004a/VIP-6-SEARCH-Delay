import {dailyVolume,volumeFromHistory} from '../daily-volume-v949.mjs';
// Only annotate already verified, same-session reports. The optional supplement
// cannot admit a stock, change rank, or make an unavailable report look complete.
import {appendSara,loadSara,saraText} from './sara-v949.mjs';
export {isSaraCommand,saraChunks,loadSara,saraText,appendSara} from './sara-v949.mjs';
import {pattern} from '../scripts/pattern-v948.mjs';
import {describe,validPattern} from '../pattern-guide-v948.mjs';

const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const price=x=>Number(x.toFixed(2))+' 元';
const validDate=/^\d{4}-\d{2}-\d{2}$/;
function explanation(p){
 if(p.newHigh)return '收盤突破 '+price(p.high20)+'（前 20 天高點）。突破品質 '+p.parts[6]+'/15 分，目標價仍難估。';
 if(p.failed)return '盤中碰到前五天高點 '+price(p.high)+'，收盤卻掉回來。買盤還沒守住這個價位。';
 if(p.through)return '收盤站上前五天高點 '+price(p.high)+'。'+(p.expands?'原本靠攏的均線開始往上分開。':'接下來要看能不能守住。');
 if(p.heldBreak)return '回到先前突破的價位附近，收盤仍在上方。先看這一帶能不能繼續撐住。';
 if(p.retest)return '今天回到 5 天平均價附近，收盤又站回上方。';
 if(p.expands)return '原本靠攏的均線開始往上分開，但收盤還沒超過前五天高點 '+price(p.high)+'。';
 if(p.tight)return '昨天三條均線靠得很近，今天收盤還沒超過前五天高點 '+price(p.high)+'。';
 return '近 10 天有 '+p.held+' 天收在 5 天平均價或以上。前五天高點是 '+price(p.high)+'。';
}
const force=['下跌力道減弱，剛轉強','上漲力道比昨天強','上漲力道沒有繼續變強','下跌力道連兩天減弱','下跌力道比昨天弱','下跌力道還沒減弱'];
export function stockLesson(raw,date){
 try{
  if(raw?.closeDate!==date||raw?.completed!==true||raw?.isComplete!==true||
    raw?.dailySeriesMeta?.onlyCompletedBars!==true||raw?.officialArchiveEvidence?.date!==date||
    raw.officialArchiveEvidence.stock!==raw.stock||raw.volumeUnit!=='shares'||raw.priceAdjustment?.verified!==true||raw.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC')return '';
  const p=pattern(raw.canonicalBars,date);
  if(!p||p.close!==raw.close)return '';
  const g=describe('stock',p);
  const next=p.newHigh?g.next+'。跌回去要留意突破沒站穩。':p.through?'看收盤能否守住 '+price(p.high)+'。跌回去就要小心，這次突破可能沒站穩。':
   p.failed?'看能否收回 '+price(p.high)+' 上方。盤中碰到一次還不夠。':g.next+'。';
  const deduction=p.cross?'如果下個交易日收平，5 天均價會超過 10 天均價。':
   p.favorable.length?'假設下個交易日收平，'+p.favorable.join('、')+' 天均價會上升。':'假設下個交易日收平，5、10、20 天均價都不會上升。';
  return [
   '📖 日線觀察｜參考莎拉型態學',
   '今天怎麼走　'+explanation(p),
   '單日總成交量　'+dailyVolume(volumeFromHistory(raw,date),true),
   '量和力道　成交量是前五天平均的 '+p.ratio+' 倍，'+force[p.momentum]+'。',
   '均線怎麼看　'+deduction,
   '🛡️ 假突破風險　'+g.watch.detail,
   '⚠️ 要小心　'+(p.hot?'收盤比 20 天均價'+(p.gap>=0?'高 ':'低 ')+Math.abs(p.gap)+'%。':'')+g.risk+'。',
   '🔎 下一個交易日　'+next,
   '石頭少爺型態 '+p.score+' 分（'+g.grade+' 級）'+(g.grade==='S'?'｜優先觀察，非即時買點':'')+'｜分數不代表勝率，開盤後請自行確認。'
  ].join('\n');
 }catch{return '';}
}
function valid(p,close){
 return validPattern(p,close)&&[p.low,p.ma5].every(x=>Number.isFinite(x)&&x>0)&&p.high>=p.low&&
  Number.isFinite(p.ratio)&&p.ratio>=0&&Number.isFinite(p.gap)&&p.favorable.every(x=>[5,10,20].includes(x));
}
export async function supplement(date,fetcher){
 try{
  if(!validDate.test(date))return null;
  const res=await fetcher(site+'data/pattern-v948.json',{redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(!res.ok)return null;
  const data=await res.json();
  return data?.version===948&&data.revision===2&&data.date===date&&data.rows&&typeof data.rows==='object'?data:null;
 }catch{return null;}
}
export function note(line,data,observation=false){
 const match=line.match(/^(?:\d+\. )?(\d{4,6})\s+[^｜\n]+?[｜ ]([0-9,]+(?:\.\d+)?)\s*元(?:｜|$)/);
 if(!match)return line;
 const p=data?.rows?.[match[1]];
 if(!valid(p,Number(match[2].replaceAll(',',''))))return line;
 const volume='單日總成交量 '+dailyVolume(p.volumeShares);
 const row=/｜[\d,.]+ 張(?=｜|$)/.test(line)?line.replace(/｜[\d,.]+ 張(?=｜|$)/,'｜'+volume):line+'｜'+volume;
 if(observation)return row;
 const g=describe('stock',p);
 const detail=p.newHigh?'收盤突破 '+price(p.high20)+'（20 天新高）':p.failed?'收盤沒守住前高 '+price(p.high):p.through?'收盤突破 '+price(p.high):g.title;
 const risk=p.failed?(p.wick?'成交放大，收盤從高點回落':'盤中衝高後又回落'):g.risk;
 return row+'\n　型態 '+g.score+' 分 '+g.grade+' 級'+(g.grade==='S'?' 優先觀察':'')+'｜'+detail+'｜'+risk+(p.watch?'\n　假突破風險 '+g.watch.brief:'')+'\n　下個交易日，'+g.next+'。';
}
export async function saraQuery(date,fetcher){
 const data=await supplement(date,fetcher);
 return saraText(await loadSara(date,fetcher,data),date);
}
export async function guideReport(text,date,fetcher,{daily=false,strategy=0}={}){
 if(typeof text!=='string'||!validDate.test(date)||!text.includes(date)||(!daily&&!/^\d+\. \d{4,6} /m.test(text)))return text;
 const data=await supplement(date,fetcher);
 const output=[];
 let section=strategy,watch=false,annotated=0;
 for(const line of text.split('\n')){
  const heading=line.match(/^([1-8])｜[^｜]+｜(\d{4}-\d{2}-\d{2})/);
  if(heading){section=heading[2]===date?Number(heading[1]):0;watch=false;}
  if(line.startsWith('觀察名單'))watch=true;
  if(section&&/^\d+\. /.test(line)){
   const rich=note(line,data,watch);
   if(!watch&&rich!==line)annotated++;
   output.push(rich);
  }else output.push(line);
 }
 if(daily){
  const full=output.filter(t=>t.startsWith('完整市場核驗')).length;
  if(output.filter(t=>/^[1-8]｜/.test(t)).length===8){
   for(let i=0;i<output.length;i++)if(output[i].startsWith('同日正式榜單'))output[i]=output[i].replace(/全市場完整：\d+\/6 套/,'全市場完整：'+full+'/8 套');
  }
  // Trim only explicitly separated, numbered observation lists with a
  // supported full-list command. Never clip formal rows or partial notices.
  for(let i=0,n=0;i<output.length;i++){
   const head=output[i].match(/^([1-6])｜[^｜]+｜(\d{4}-\d{2}-\d{2})/);
   if(head)n=head[2]===date?Number(head[1]):0;
   if(!n||output[i]!=='觀察名單（不列正式候選）')continue;
   let size=0;
   while(output[i+1+size]?.startsWith((size+1)+'. '))size++;
   if(size>3){
    output[i]='觀察名單（不列正式候選）共 '+size+' 檔，先列 3 檔';
    output.splice(i+4,size-3,'輸入 /s'+n+' 查看完整名單。');
   }
  }
 }
 if(annotated)output.push('','📖 石頭少爺依收盤日線評分，參考莎拉型態學。S 級只供優先觀察，分數不代表勝率。輸入股票代號看詳情。');
 const result=output.join('\n');
 return daily?appendSara(result,await loadSara(date,fetcher,data),date):result;
}
