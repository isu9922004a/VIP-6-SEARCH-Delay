// Telegram presentation only. The caller supplies the verified, ordered report.
const rankSection=/^([1-8])｜[^｜\n]+｜(\d{4}-\d{2}-\d{2})(?=$|\s)/u;
const rankStock=/^(?:(\d+)\. )?(\d{4,6} +[^｜\n]+)(?:｜(.*))?$/u;
const rankDetail=/^(?:　|  [├│└] )/u;
const rankPrice=/^(?:收盤(?:價)? *)?[\d,]+(?:\.\d+)? *元(?:[（(].*[）)])?$/u;
const rankScore=/^(?:[SABCD] 級 *)?[\d,]+(?:\.\d+)? *分$/u;
const rankVolume=/^(?:單日總成交量 *)?[\d,]+(?:\.\d+)? *張$/u;
const rankDivider='━━━━━━━━━━━━━━';
const rankTreeHeader=/^📌 [1-8]｜[^｜\n]+｜\d{4}-\d{2}-\d{2}(?:$|\s)/mu;

function rankTreeCard(row,details,ordinal){
 let title=row[2];
 const fields=row[3]?.split('｜')??[];
 // Some native reports place the closing price after the stock name.
 const inlinePrice=title.match(/ +([\d,]+(?:\.\d+)? *元)$/u);
 if(inlinePrice){title=title.slice(0,inlinePrice.index);fields.unshift(inlinePrice[1]);}
 const prices=[],reasons=[],other=[],fund=[],risks=[];
 let score=false;
 for(let i=0;i<fields.length;i++){
  const x=fields[i];
  if(!score&&rankScore.test(x)){title+='｜'+x;score=true;}
  else if(rankPrice.test(x)||rankVolume.test(x))prices.push(x);
  else if(x.startsWith('入選：')){reasons.push('✅ '+[x,...fields.slice(i+1)].join('｜'));break;}
  else if(x)other.push(x);
 }
 for(const raw of details){
  const x=raw.replace(rankDetail,'');
  if(x.startsWith('🏢 本業：')){
   const bits=x.slice('🏢 本業：'.length).split('｜');
   fund.push(bits.length===3&&bits[0].startsWith('近 3 月營收年增 ')&&bits[2].startsWith('核對 ')
    ?'🏢 本業：'+bits[0]+'\n  │   '+bits.slice(1).join('｜'):x);
  }else if(/^假突破風險[ ：]/u.test(x))risks.push('⚠️ '+x.replace(/^假突破風險[ ：] */u,'假突破風險：'));
  else other.push(x);
 }
 const fieldsOut=[...(prices.length?['💰 '+prices.join('｜')]:[]),...reasons,...fund,
  ...other.filter(Boolean).map(x=>'📖 '+x),...risks];
 return [(row[1]??ordinal)+'. '+title,...fieldsOut.map((v,i)=>(i===fieldsOut.length-1?'  └ ':'  ├ ')+v)].join('\n');
}

export function formatRankTrees(text,date){
 if(typeof text!=='string'||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return text;
 const out=[],source=text.split('\n');
 let section=false,ordinal=0,watch=false,opened=false;
 const gap=()=>{if(out.at(-1)!=='')out.push('');};
 for(let i=0;i<source.length;i++){
  const line=source[i],head=line.match(rankSection);
  if(head){
   section=head[2]===date;ordinal=0;watch=false;opened=false;
   if(!section){out.push(line);continue;}
   if(out.length){gap();out.push(rankDivider,'');}
   out.push('📌 '+line+(line.endsWith('盤後')?'':' 盤後'));
   continue;
  }
  if(!section||/^📌 9｜沙拉型態｜|^9｜沙拉型態｜/u.test(line)){section=false;out.push(line);continue;}
  if(line.startsWith('觀察名單')){
   gap();watch=true;ordinal=0;out.push('👀 '+line);continue;
  }
  const row=line.match(rankStock);
  if(row){
   if(!opened&&!watch){gap();out.push('🏆 入選名單');opened=true;}
   const extra=[];
   while(i+1<source.length&&rankDetail.test(source[i+1]))extra.push(source[++i]);
   gap();out.push(rankTreeCard(row,extra,++ordinal));continue;
  }
  if(!opened&&!watch&&/^(?:策略母體|正式候選|全市場已核對|同日已核對|已核對 |完整市場核驗|部分市場核驗|非完整市場排名)/u.test(line))out.push('• '+line);
  else {if((opened||watch)&&line&&!rankDetail.test(line))gap();out.push(line);}
 }
 return out.join('\n');
}

// The existing HTML encoder is the only escaping layer. Split by full stock cards,
// not by lines, so the resulting Telegram message never loses its context.
export function chunkRankTrees(text,chunk){
 if(typeof text!=='string'||!rankTreeHeader.test(text))return chunk(text);
 const one=plain=>{const p=chunk(plain,4095);return p.length===1&&p[0].length<4096?p[0]:null;};
 const parts=[];let current='';
 for(const block of text.split(/\n(?=(?:📌 [1-8]｜|\d+\. \d{4,6} ))/u)){
  const next=current?current+'\n'+block:block;
  if(one(next)!==null){current=next;continue;}
  if(current)parts.push(one(current));
  if(one(block)===null){
   if(rankStock.test(block.split('\n',1)[0]))throw new RangeError('Telegram rank card exceeds a single message');
   // Non-card legacy text can still use the existing chunker.
   parts.push(...chunk(block,4095));current='';continue;
  }
  current=block;
 }
 if(current)parts.push(one(current));
 return parts;
}
