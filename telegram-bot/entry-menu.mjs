import {openingCheck} from '../entry-guard.mjs';
import {loadEntryBoard,price,gapLabel} from '../entry-board.mjs';
import {readConclusion,pendingConclusion} from '../price-window.mjs';

const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/entry-check.html';
export const entryButtons=[
  {text:'隔日防追高',callback_data:'/entry'},
  {text:'產業突破分布',callback_data:'/breadth'}
];
export const entryHelp='/entry 2385 100 試算隔日開盤價（元）\n/breadth 產業突破分布';
export function parseEntry(text){
  const s=String(text??'').trim().normalize('NFKC');
  if(/^(?:\/breadth(?:@\w+)?|產業突破分布|產業突破)$/i.test(s))return {type:'breadth'};
  const m=s.match(/^(?:\/entry(?:@\w+)?|隔日防追高|防追高)(?:\s+(\d{4})(?:\s+(\d{1,6}(?:\.\d{1,5})?))?)?$/i);
  if(!m)return /^\/entry\b/i.test(s)?{type:'entry_usage'}:null;
  if(m[2]&&Number(m[2])<=0)return {type:'entry_usage'};
  return {type:'entry',code:m[1],open:m[2]?Number(m[2]):null};
}
export function entryKeyboard(cmd,original){
  const keyboard=original?.inline_keyboard;
  if(!Array.isArray(keyboard))return original;
  let extra;
  if(cmd.type==='stock'&&/^\d{4}$/.test(cmd.code))extra=[{text:'隔日防追高 '+cmd.code,callback_data:'/entry '+cmd.code}];
  if(cmd.type==='strategy'||cmd.type==='ai'||cmd.type==='nhook_ma10'||cmd.type==='course_filters'||cmd.type==='consensus')
    extra=entryButtons;
  if(!extra||keyboard.some(row=>row.some(x=>x.callback_data===extra[0].callback_data)))return original;
  return {inline_keyboard:[...keyboard.slice(0,-1),extra,...keyboard.slice(-1)]};
}
export const entryCallback=value=>typeof value==='string'&&/^\/(?:entry(?: \d{4})?|breadth)$/.test(value);

export async function entryReply(cmd,readText,now){
  if(cmd.type==='entry_usage')return '請輸入四位股票代號與正數開盤價。\n'+entryHelp;
  if(!['entry','breadth'].includes(cmd.type))return null;
  try{
    const {date,rows,groups,totals:t,restrictionReady}=await loadEntryBoard(readText,now);
    const lines=[(cmd.type==='breadth'?'產業突破分布':'隔日防追高')+'｜'+date+' 盤後'];
    if(!restrictionReady)lines.push('交易限制名單待核對。');
    if(cmd.code){
      const row=rows.find(r=>r.code===cmd.code);
      if(!row)return '當日普通股資料找不到此代號，請核對後重試。';
      const g=row.guard;
      lines.push(row.code+' '+row.name+'｜收盤 '+price(row.close)+' 元');
      if(!g)lines.push('暫不試算｜'+row.reason);
      else{
        lines.push('前 5 日高 '+price(g.priorHigh)+' 元｜量比 '+price(g.volumeRatio)+' 倍',
          '收盤位置 '+Math.round(g.position*100)+'%｜上影 '+Math.round(g.wick*100)+'%',
          (g.watch?'先觀察｜':'')+row.reason);
        if(cmd.open!==null){
          const answer=openingCheck(g,cmd.open);
          if(!answer)return '請核對試算價格。\n'+entryHelp;
          lines.push('假設開盤 '+cmd.open+' 元（'+gapLabel(answer.gapPct)+'）',
            [answer.label,...answer.reasons].join('｜'));
        }else lines.push('輸入 /entry '+row.code+' '+row.close+' 可自行更換開盤價試算。');
        lines.push('開高達 3% 先等拉回。突破後失守前高，等收盤站回。','手動試算，非即時報價。除權息或價格調整日不適用。');
      }
      lines.push(site+'?code='+row.code);
    }else{
      lines.push('核對 '+t.checked+'／'+rows.length+' 檔，收盤突破 '+t.breakout+' 檔',
        '突破待驗 '+t.clean+'｜突破轉觀察 '+(t.breakout-t.clean)+'｜觸高未守 '+t.rejected);
      if(cmd.type==='breadth'){
        lines.push('產業｜突破待驗／收盤突破／已核對');
        for(const g of groups.filter(g=>g.breakout))lines.push(g.sector+'｜'+g.clean+'／'+g.breakout+'／'+g.checked);
        if(!t.breakout)lines.push('已核驗範圍內無收盤突破。');
      }else{
        lines.push('突破待驗，依成交金額顯示前 10 檔');
        for(const row of rows.filter(r=>r.clean).slice(0,10))lines.push(row.code+' '+row.name+'｜收 '+price(row.close)+'｜前高 '+price(row.guard.priorHigh));
        if(!t.clean)lines.push('已核驗範圍內無符合股票。');
        lines.push(entryHelp);
      }
      lines.push('僅含價格與成交股數核驗、流動性通過者。開高達 3% 先等拉回。盤後觀察不等於買點。',site);
    }
    return lines.join('\n');
  }catch{return '最新交易日價格或量能資料尚未核驗，暫不試算。\n'+site;}
}

export async function stockRiskReply(reply,raw,proof,readText,snapshotHash){
  if(typeof reply!=='string'||!reply.trim()||reply.includes('個股盤後結論｜'))return reply;
  const view=await readConclusion(raw,proof,readText,snapshotHash).catch(()=>pendingConclusion());
  const block=['📌 個股盤後結論｜'+raw.closeDate,...view.lines.map(x=>'▸ '+x),
    ...(view.canSimulate?['隔日試算 /entry '+raw.stock+' '+raw.close]:[])].join('\n');
  const mark='⚠️ 風險提醒';
  if(reply.includes(mark))return reply.replace(mark,mark+'\n'+block+'\n');
  const pos=reply.lastIndexOf('\nhttps://');
  return pos>=0?reply.slice(0,pos)+'\n\n'+block+reply.slice(pos):reply+'\n\n'+block;
}
