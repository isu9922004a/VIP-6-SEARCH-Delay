import {appendDailyFundamentals} from './fundamental-check.mjs';
import {addRankReason} from './rank-reasons-v952.mjs';
import {dailyVolume} from '../daily-volume-v949.mjs';
import {labelStrategyRow} from './daily-industry.mjs';
import {watchSummary} from '../breakout-watch-v949.mjs';
import {saraRanking,gradeTitle,coverage} from '../sara-ranking-v949.mjs';
const marketURL='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/data/market/latest.json';
export function isSaraCommand(text){
 return /^(?:[沙莎]拉型態|\/(?:s9|sara)(?:@[a-z0-9_]+)?|\/strategy(?:@[a-z0-9_]+)?\s+9)$/i.test(String(text??'').trim().normalize('NFKC'));
}
export async function loadSara(date,fetcher,data){
 if(!data||data.date!==date||!data.snapshotHash)return null;
 try{
  const res=await fetcher(marketURL,{redirect:'manual',signal:AbortSignal.timeout(7000)});
  return res.ok?saraRanking(data,await res.json(),date):null;
 }catch{return null;}
}
export function saraText(board,date,status=false,industries=null,fundamental=null){
 const title='9｜沙拉型態｜'+date;
 if(!board)return title+'\n同日資料尚未核驗，暫不列榜。';
 if(status)return title+'｜'+coverage(board);
 const lines=[title+' 盤後',coverage(board)+'。各級最多 20 檔。'];
 for(const g of board.groups){
  lines.push('',gradeTitle(g));
  if(!g.rows.length)lines.push('已評分範圍內無符合個股。');
  for(const [i,r] of g.rows.entries()){
   const line=(i+1)+'. '+r.code+' '+r.name+'｜'+r.points+' 分｜'+r.close+' 元｜單日總成交量 '+dailyVolume(r.p.volumeShares)+'\n　假突破風險 '+watchSummary(r.p).brief;
   const reasoned=addRankReason(industries?labelStrategyRow(line,industries):line,9,r.p);
   lines.push(appendDailyFundamentals(line,reasoned,industries,fundamental));
  }
 }
 lines.push('','同分按代號排序。S 級優先觀察，分數不代表勝率。輸入代號看個股。');
 return lines.join('\n');
}
export function appendSara(text,board,date,status=false,industries=null,fundamental=null){
 if(!text||text.includes('9｜沙拉型態｜'+date))return text;
 // Update totals only for the eight-strategy production dashboard, not legacy six-rank receipts.
 const header=text.replace(/(同日正式榜單[：:]\s*)([0-8])\/8(\s*套已核驗)/,(_,a,n,b)=>a+(Number(n)+Number(!!board))+'/9'+b)
  .replace(/全市場完整：([0-8])\/8 套/,(_,n)=>'全市場完整：'+(Number(n)+Number(!!board?.complete))+'/9 套')
  .replace(/（完整 (\d+)、部分 (\d+)）/, (all,c,p)=>!board||!text.includes('/8 套已核驗')?all:
    '（完整 '+(+c+Number(board.complete))+'、部分 '+(+p+Number(!board.complete))+'）');
 return header+(status?'\n':'\n\n')+saraText(board,date,status,industries,fundamental);
}
// Keep the entire watchlist together, including when the first report nearly fills a message.
export function saraChunks(text,chunk){
 const cut=typeof text==='string'?text.indexOf('\n\n9｜沙拉型態｜'):-1;
 const heading='9｜沙拉型態｜';
 if(cut<0&&!text?.startsWith?.(heading))return chunk(text);
 const base=[];
 if(cut>=0){
  let current='';
  for(const block of text.slice(0,cut).split(/\n(?=(?:[1-8]｜|\d+\. \d{4,6} ))/)){
   const combined=current?current+'\n'+block:block;
   if(current&&chunk(combined).length>1){base.push(...chunk(current));current=block;}
   else current=combined;
  }
  if(current)base.push(...chunk(current));
 }
 const list=cut<0?text:text.slice(cut+2);
 const parts=chunk(list);
 if(parts.length===1)return [...base,...parts];
 // Prefer grade boundaries for a long 60-stock list, even after HTML escaping.
 const [intro,...groups]=list.split(/\n\n(?=[SAB] 級｜)/);
 return groups.length===3?[...base,...groups.flatMap(g=>chunk(intro+'\n\n'+g))]:[...base,...parts];
}
