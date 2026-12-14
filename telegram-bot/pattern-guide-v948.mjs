import {formatRankTrees} from './rank-tree-v953.mjs';
import {loadFundamentalCheck,appendDailyFundamentals} from './fundamental-check.mjs';
import {addRankReason} from './rank-reasons-v952.mjs';
import {dailyVolume} from '../daily-volume-v949.mjs';
import {loadDailyIndustries,labelStrategyRow} from './daily-industry.mjs';
// Only annotate already verified, same-session reports. The optional supplement
// cannot admit a stock, change rank, or make an unavailable report look complete.
import {appendSara,loadSara,saraText} from './sara-v949.mjs';
export {isSaraCommand,saraChunks,loadSara,saraText,appendSara} from './sara-v949.mjs';
export {partialStockReply} from './partial-stock-v949.mjs';
export {stockLesson} from './stock-reply-v949.mjs';
import {describe,validPattern} from '../pattern-guide-v948.mjs';

const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const price=x=>Number(x.toFixed(2))+' 元';
const validDate=/^\d{4}-\d{2}-\d{2}$/;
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
 const [data,industries,fundamental]=await Promise.all([supplement(date,fetcher),loadDailyIndustries(date,fetcher),loadFundamentalCheck(date,fetcher)]);
 return saraText(await loadSara(date,fetcher,data),date,false,industries,fundamental);
}
export async function guideReport(text,date,fetcher,{daily=false,strategy=0}={}){
 if(typeof text!=='string'||!validDate.test(date)||!text.includes(date)||(!daily&&!/^\d+\. \d{4,6} /m.test(text)))return text;
 const [data,industries,fundamental]=await Promise.all([supplement(date,fetcher),daily?loadDailyIndustries(date,fetcher):null,daily?loadFundamentalCheck(date,fetcher):null]);
 const output=[];
 let section=strategy,watch=false,annotated=0;
 for(const line of text.split('\n')){
  const heading=line.match(/^([1-8])｜[^｜]+｜(\d{4}-\d{2}-\d{2})/);
  if(heading){section=heading[2]===date?Number(heading[1]):0;watch=false;}
  if(line.startsWith('觀察名單'))watch=true;
  if(section&&(/^\d+\. /.test(line)||daily&&/^\d{4,6} /.test(line))){
   const rich=note(line,data,watch);
   if(!watch&&rich!==line)annotated++;
   const labeled=daily?labelStrategyRow(rich,industries):rich;
   const reasoned=watch?labeled:addRankReason(labeled,section);
   output.push(daily&&!watch?appendDailyFundamentals(line,reasoned,industries,fundamental):reasoned);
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
 return daily?appendSara(formatRankTrees(result,date),await loadSara(date,fetcher,data),date,false,industries,fundamental):result;
}
