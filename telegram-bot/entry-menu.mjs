import {openingContext,loadOpeningForecast,openingForecastLines,openingPlanLines} from '../opening-forecast-v1.mjs';
import {lightButtons,lightHelp,lightCallback,parseLights,lightReply,lightKeyboard} from './entry-lists.mjs';
import {atrFromValue,positionSize} from '../atr-risk.mjs';
import {openingCheck} from '../entry-guard.mjs';
import {loadEntryBoard,price,gapLabel} from '../entry-board.mjs';
import {readConclusion,pendingConclusion} from '../price-window.mjs';

const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/entry-check.html';
const tools=[
  {text:'隔日防追高',callback_data:'/entry'},
  {text:'產業突破分布',callback_data:'/breadth'},
  {text:'部位試算',callback_data:'/size'}
];
export const entryButtonRows=[lightButtons,tools];
// The dashboard registers commands from this flat list before building the keyboard.
export const entryButtons=entryButtonRows.flat();
const sizeHelp='/size [四位代號] 進場價 停損價 單筆最多賠幾元\n/size 100 94 10000 或 /size 2385 97 95.1 10000';
const openingHelp='🔮 明日開盤作戰卡：/opening 2049 或 /opening 上銀；也可從個股報告直接點選。';
export const entryHelp=openingHelp+'\n'+lightHelp+'\n/entry 2385 100 試算隔日開盤價（元）\n/breadth 產業突破分布\n'+sizeHelp;
export function parseEntry(text){
  const s=String(text??'').trim().normalize('NFKC');
  const opening=s.match(/^(?:\/opening(?:@\w+)?|明日開盤作戰卡|開盤預測)(?:\s+(.+))?$/i);
  if(opening){
    const q=opening[1]?.trim();
    if(/^\d{4}$/.test(q??''))return {type:'opening',code:q};
    if(q&&/^(?=.{2,24}$)[\p{Script=Han}A-Za-z0-9-]+$/u.test(q)&&/\p{Script=Han}/u.test(q))return {type:'opening',name:q};
    return {type:'opening_usage'};
  }
  const lights=parseLights(s);
  if(lights)return lights;
  if(/^(?:\/breadth(?:@\w+)?|產業突破分布|產業突破)$/i.test(s))return {type:'breadth'};
  if(/^(?:\/size(?:@\w+)?|部位試算)(?:\s|$)/i.test(s)){
    const args=s.split(/\s+/).slice(1);
    const code=args.length===4?args.shift():undefined;
    if((code&&!/^\d{4}$/.test(code))||args.length!==3||
       !args.every(v=>/^\d+(?:\.\d+)?$/.test(v)&&Number.isFinite(+v)&&+v>0))return {type:'size_usage'};
    const [entry,stop,riskBudget]=args.map(Number);
    if(stop>=entry)return {type:'size_usage'};
    return {type:'size',code,entry,stop,riskBudget};
  }
  const m=s.match(/^(?:\/entry(?:@\w+)?|隔日防追高|防追高)(?:\s+(\d{4})(?:\s+(\d{1,6}(?:\.\d{1,5})?))?)?$/i);
  if(!m)return /^\/entry\b/i.test(s)?{type:'entry_usage'}:null;
  if(m[2]&&Number(m[2])<=0)return {type:'entry_usage'};
  return {type:'entry',code:m[1],open:m[2]?Number(m[2]):null};
}
export function entryKeyboard(cmd,original){
  if(['green','near','lights_usage'].includes(cmd.type))return lightKeyboard(cmd);
  const keyboard=original?.inline_keyboard;
  if(!Array.isArray(keyboard))return original;
  if(keyboard.includes(entryButtons))
    return {inline_keyboard:keyboard.flatMap(row=>row===entryButtons?entryButtonRows:[row])};
  let extra;
  if(cmd.type==='stock'&&/^\d{4}$/.test(cmd.code))extra=[{text:'隔日防追高 '+cmd.code,callback_data:'/entry '+cmd.code}];
  if(cmd.type==='strategy'||cmd.type==='ai'||cmd.type==='nhook_ma10'||cmd.type==='course_filters'||cmd.type==='consensus')
    extra=entryButtons;
  if(!extra||keyboard.some(row=>row.some(x=>x.callback_data===extra[0].callback_data)))return original;
  return {inline_keyboard:[...keyboard.slice(0,-1),...(extra===entryButtons?entryButtonRows:[extra]),...keyboard.slice(-1)]};
}
export const entryCallback=value=>lightCallback(value)||(typeof value==='string'&&/^\/(?:entry(?: \d{4})?|opening(?: \d{4})?|breadth|size)$/.test(value));

const amount=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
async function sizeReply(cmd,readText,now){
  const {code,entry,stop,riskBudget}=cmd;
  let atr14;
  if(code){
    // Optional extra context. A stale or pre-ATR board cannot change the share count.
    try{
      const {rows}=await loadEntryBoard(readText,now);
      const row=rows.find(r=>r.code===code);
      atr14=row?.atr14??row?.guard?.atr14;
    }catch{/* The user supplied all three inputs needed for pure arithmetic. */}
  }
  const r=positionSize({entry,stop,riskBudget,atr14});
  if(!r.ok)return r.error+'\n'+sizeHelp;
  return ['🧮 部位試算'+(code?'｜'+code:''),
    '進場 '+entry+' 元｜停損 '+stop+' 元｜願賠 '+amount(riskBudget)+' 元',
    '最多約 '+amount(r.maxShares)+' 股（'+amount(r.lots)+' 張 '+r.oddShares+' 股）',
    '每股風險 '+r.riskPerShare.toFixed(2)+' 元（-'+r.riskPctOfEntry.toFixed(1)+'%）',
    r.atrHint?.replaceAll('×ATR',' 倍 ATR'),
    '預估投入 '+amount(r.estimatedCost)+' 元｜停損時預估虧損 '+amount(r.estimatedMaxLoss)+' 元',
    '※ 未限制本金，未計手續費、證交稅與跳空滑價。'
  ].filter(Boolean).join('\n');
}

async function openingCard(row,readText,now,{date,snapshotHash,historyManifestHash}){
  let prediction;
  try{const c=await openingContext(readText,{symbol:row.code,market:row.market,asOf:date,close:row.close,snapshotHash,historyManifestHash,archiveSha256:row.archiveSha256});prediction=c&&await loadOpeningForecast(readText,c,now);}catch{}
  return prediction;
}
export async function entryReply(cmd,readText,now){
  if(cmd.type==='opening_usage')return openingHelp;
  if(cmd.type==='opening'){
    try{
      const board=await loadEntryBoard(readText,now,{diagnosticCode:cmd.code});
      const matches=board.rows.filter(r=>cmd.code?r.code===cmd.code:r.name?.normalize('NFKC')===cmd.name);
      if(matches.length!==1)return '找不到唯一符合的股票，請核對完整股名或四位代號。\n'+openingHelp;
      const row=matches[0];cmd.code=row.code;
      return ['🔮 '+row.code+' '+row.name+'｜明日開盤作戰卡',...openingForecastLines(await openingCard(row,readText,now,board)),'仍須符合原風控；除權息或調整日不適用。停損請沿用個股報告原結構防守。','👉 進場條件及停損試算：/entry '+row.code,site+'?code='+row.code].join('\n');
    }catch{return '🔮 明日開盤作戰卡｜最新交易日資料尚未核驗，暫不列價。\n'+openingHelp;}
  }
  if(['green','near','lights_usage'].includes(cmd.type))return lightReply(cmd,readText,now);
  if(cmd.type==='size_usage')return '請輸入正數，停損價須低於進場價。\n'+sizeHelp;
  if(cmd.type==='size')return sizeReply(cmd,readText,now);
  if(cmd.type==='entry_usage')return '請輸入四位股票代號與正數開盤價。\n'+entryHelp;
  if(!['entry','breadth'].includes(cmd.type))return null;
  try{
    const {date,rows,groups,totals:t,restrictionReady,snapshotHash,historyManifestHash}=await loadEntryBoard(readText,now,{diagnosticCode:cmd.type==='entry'?cmd.code:undefined});
    const lines=[(cmd.type==='breadth'?'產業突破分布':'隔日防追高')+'｜'+date+' 盤後'];
    if(!restrictionReady)lines.push('交易限制名單待核對。');
    if(cmd.code){
      const row=rows.find(r=>r.code===cmd.code);
      if(!row)return '當日普通股資料找不到此代號，請核對後重試。';
      const g=row.guard;
      lines.push(row.code+' '+row.name+'｜收盤 '+price(row.close)+' 元');
      if(!g)lines.push('暫不試算｜'+(row.priceDiagnostic?.reason||row.reason),
        ...(row.priceDiagnostic?.note?[row.priceDiagnostic.note]:[]),'原條件或資料未通過，先不要把價位當買點。');
      else{
        // Display only: use the existing official guard and scenario decision; no new entry rules.
        const volDiff=Math.round(Math.abs(g.volumeRatio-1)*100);
        const volNote=volDiff===0?'與前 5 日平均接近':'比前 5 日平均'+(g.volumeRatio>1?'多':'少')+'約 '+volDiff+'%';
        const pos=Math.round(g.position*100),wick=Math.round(g.wick*100);
        const flat=g.high===g.close&&g.position===0;
        const posNote=flat?'今日高低價相同，不判讀位置':pos<50?'收在當日高低價範圍的下半部':pos>50?'收在當日高低價範圍的上半部':'收在當日高低價範圍的中間附近';
        const wickNote=wick===0?'幾乎沒有上影':'佔今日高低價差，盤中上摸的高點沒守住';
        lines.push('📌 目前：'+(g.watch?'先觀察，現在先不要買':g.breakout?'收盤突破，等回測守穩':'尚待型態確認，先觀察'),
          '原判斷｜'+row.reason,
          '📊 今天怎麼走',
          '前 5 日高 '+price(g.priorHigh)+' 元｜量比 '+price(g.volumeRatio)+' 倍（'+volNote+'）',
          '收盤位置 '+pos+'%（'+posNote+'）｜上影 '+wick+'%（'+wickNote+'）');
        const prior='前高 '+price(g.priorHigh)+' 元';
        lines.push(g.breakout?'接下來等回測'+prior+'並守穩，再核對原風控；不是直接買進。':
          (g.high>=g.priorHigh?'盤中碰到或超過'+prior+'，但收盤沒站上。':'尚未收盤突破'+prior+'。')+
          '等收盤站上'+prior+'，再核對量能與原風控；盤中碰到不算。');
        if(g.failedDefense)lines.push('先前突破曾失守，不能把一次反彈當成確認。');
        const atr=g.atr14>0?atrFromValue(row.close,g.atr14):null;
        if(atr)lines.push('平常一天大約震盪 '+atr.atr14.toFixed(2)+' 元（近 14 日 ATR(14)，相當於收盤價 '+atr.atrPct.toFixed(1)+'%・'+atr.label+'）。只量波動，不猜明天漲跌。'+
          (atr.stop2x?'2 倍波動約 '+(atr.atr14*2).toFixed(2)+' 元：收盤 '+price(row.close)+' 元減去約 '+(atr.atr14*2).toFixed(2)+' 元，等於約 '+atr.stop2x.toFixed(2)+' 元。只是波動距離參考，不是買點、原防守價或建議停損。':''));
        if(cmd.open!==null){
          const answer=openingCheck(g,cmd.open);
          if(!answer)return '請核對試算價格。\n'+entryHelp;
          lines.push('🧮 隔日假設開盤 '+cmd.open+' 元（'+gapLabel(answer.gapPct)+'）',
            '試算結果｜'+[answer.label,...answer.reasons].join('｜')+
            '。'+(answer.watch?'先不要買。':'仍需確認，不代表可以直接買。'));
        }else lines.push('輸入 /entry '+row.code+' '+row.close+' 可自行更換假設開盤價試算。');
        const gapPrice=Number((g.close*1.03).toFixed(5)),roundGap=Math.round(gapPrice);
        const approx=gapPrice>=10&&gapPrice!==roundGap&&Math.abs(gapPrice-roundGap)<.15?'，約 '+roundGap+' 元':'';
        lines.push('開高達 3%（本檔門檻 '+gapPrice+' 元'+approx+'）先等拉回。漲跌幅顯示四捨五入，門檻以實際價格判斷。突破後失守前高，等收盤站回。',
          '手動試算，非即時報價，並非買賣訊號。除權息或價格調整日不適用。');
      }
      lines.push('🔮 明日開盤作戰卡',...openingForecastLines(await openingCard(row,readText,now,{date,snapshotHash,historyManifestHash})),...openingPlanLines(row));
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
