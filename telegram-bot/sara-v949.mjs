import {chunkRankTrees} from './rank-tree-v953.mjs';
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
const saraDivide='━━━━━━━━━━━━━━';
const saraPrefix='📌 ';
const saraHeading='9｜沙拉型態｜';
const noSaraCut=/\n\n(?=(?:📌 )?9｜沙拉型態｜)/;

function saraCard(raw){
 const [first,...detail]=raw.split('\n');
 const row=first.match(/^(.*?)｜([^｜]+ 元)｜(單日總成交量 [^｜]+)(?:｜(入選：.*))?$/u);
 if(!row)return raw;
 const children=['💰 '+row[2]+'｜'+row[3]];
 if(row[4])children.push('✅ '+row[4]);
 for(const line of detail){
  if(line.startsWith('　🏢 本業：')){
   const metrics=line.slice('　🏢 本業：'.length).split('｜');
   if(metrics.length===3&&metrics[0].startsWith('近 3 月營收年增 ')&&metrics[2].startsWith('核對 '))
    children.push('🏢 本業：'+metrics[0]+'\n  │   '+metrics.slice(1).join('｜'));
   else children.push(line.slice(1));
  }else if(line.startsWith('　假突破風險 '))children.push('⚠️ 假突破風險：'+line.slice('　假突破風險 '.length));
  else children.push(line.replace(/^　/u,''));
 }
 return [row[1],...children.map((x,i)=>(i===children.length-1?'  └ ':'  ├ ')+x)].join('\n');
}

export function saraText(board,date,status=false,industries=null,fundamental=null){
 const title=saraHeading+date;
 if(!board)return title+'\n同日資料尚未核驗，暫不列榜。';
 if(status)return title+'｜'+coverage(board);
 const lines=[saraPrefix+title+' 盤後','• '+coverage(board)+'。各級最多 20 檔。'];
 for(const g of board.groups){
  lines.push('',saraDivide,'','🏆 '+gradeTitle(g));
  if(!g.rows.length)lines.push('已評分範圍內無符合個股。');
  for(const [i,r] of g.rows.entries()){
   const line=(i+1)+'. '+r.code+' '+r.name+'｜'+r.points+' 分｜'+r.close+' 元｜單日總成交量 '+dailyVolume(r.p.volumeShares)+'\n　假突破風險 '+watchSummary(r.p).brief;
   const reasoned=addRankReason(industries?labelStrategyRow(line,industries):line,9,r.p);
   lines.push('',saraCard(appendDailyFundamentals(line,reasoned,industries,fundamental)));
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
 const cut=typeof text==='string'?text.search(noSaraCut):-1;
 if(cut<0&&!text?.startsWith?.(saraHeading)&&!text?.startsWith?.(saraPrefix+saraHeading))return chunkRankTrees(text,chunk);
 const base=[];
 if(cut>=0&&/^📌 [1-8]｜/m.test(text.slice(0,cut)))base.push(...chunkRankTrees(text.slice(0,cut),chunk));
 else if(cut>=0){
  let current='';
  for(const block of text.slice(0,cut).split(/\n(?=(?:[1-8]｜|\d+\. \d{4,6} ))/)){
   const combined=current?current+'\n'+block:block;
   if(current&&chunk(combined).length>1){base.push(...chunk(current));current=block;}
   else current=combined;
  }
  if(current)base.push(...chunk(current));
 }
 const list=cut<0?text:text.slice(cut+2);
 if(list.startsWith(saraPrefix+saraHeading)){
  const one=plain=>{
   const parts=chunk(plain,4095);
   return parts.length===1&&parts[0].length<4096?parts[0]:null;
  };
  const whole=one(list);
  if(whole!==null)return [...base,whole];
  const [intro,...sections]=list.split('\n\n'+saraDivide+'\n\n');
  for(const section of sections){
   const [title,...blocks]=section.split('\n\n');
   const heading=intro+'\n\n'+saraDivide+'\n\n'+title;
   let current=heading;
   for(const block of blocks){
    const next=current+'\n\n'+block;
    if(one(next)!==null){current=next;continue;}
    if(current!==heading)base.push(one(current));
    current=heading+'\n\n'+block;
    if(one(current)===null){
     const only=one(block);
     if(only===null)throw new RangeError('Telegram strategy card exceeds a single message');
     base.push(only);
     current=heading;
    }
   }
   if(current!==heading||blocks.length===0){
    const end=one(current);
    if(end===null)throw new RangeError('Telegram strategy header exceeds a single message');
    base.push(end);
   }
  }
  return base;
 }
 const parts=chunk(list);
 if(parts.length===1)return [...base,...parts];
 // Prefer grade boundaries for a long 60-stock list, even after HTML escaping.
 const [intro,...groups]=list.split(/\n\n(?=[SAB] 級｜)/);
 return groups.length===3?[...base,...groups.flatMap(g=>chunk(intro+'\n\n'+g))]:[...base,...parts];
}
