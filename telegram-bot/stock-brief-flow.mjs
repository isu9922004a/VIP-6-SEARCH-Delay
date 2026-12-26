// Display only. Read the validated institutionalLines and fundamentalCheckLines cards.
const asText=value=>Array.isArray(value)?value.join('\n'):typeof value==='string'?value:'';
const color=(a,b)=>a>0&&b>0?'🟢':a<0&&b<0?'🔴':a==null||b==null?'⚪':'🟡';
const direction=lots=>lots==null?null:lots.startsWith('+')?1:lots.startsWith('-')?-1:0;

// Only round the displayed magnitude. A fractional sale is still a sale.
function rounded(lots){
 if(lots.includes('不到'))return '0';
 if(!lots.includes('.'))return lots;
 const magnitude=Math.round(Math.abs(Number(lots.replaceAll(',',''))));
 return magnitude?lots[0]+magnitude.toLocaleString('zh-TW'):'0';
}

function institution(chips,label){
 const block=chips.split('▸ '+label+'（')[1]?.split(/\n[▸※]/)[0]||'';
 const streak=block.match(/^連 (\d+) 日(以上)?([買賣])）/);
 const today=block.match(/├ ([+-](?:[\d,]+(?:\.\d+)?|不到 0\.1)|0) 張/)?.[1];
 const five=block.match(/└ 近 5 日 ([+-](?:[\d,]+(?:\.\d+)?|不到 0\.1)|0) 張/)?.[1];
 const trend=streak?'連 '+streak[1]+(streak[2]?' 日以上':' ')+streak[3]:
  block.startsWith('買賣超持平）')?'買賣超持平':'';
 return {today,five,trend};
}

function chipsLine(chips){
 if(/歷史參考|同日資料尚未核驗/.test(chips))return '• 籌碼 ⚪：無當日法人資料。';
 const total=institution(chips,'合計');
 const values=[total.today&&'今 '+rounded(total.today),total.five&&'近 5 日 '+rounded(total.five)].filter(Boolean);
 if(!values.length)return '• 籌碼 ⚪：無當日法人資料。';
 const light=color(direction(total.today),direction(total.five));
 const foreign=institution(chips,'外資'),trust=institution(chips,'投信');
 const opposed=direction(foreign.five)*direction(trust.five)<0;
 function describe(label,{trend,five}){
  if(!five)return '';
  const side=direction(five);
  if(trend&&(!opposed||trend.endsWith(side>0?'買':'賣')))return label+trend;
  return label+'近 5 日'+(side>0?'買超':side<0?'賣超':'買賣超持平');
 }
 const details=[describe('外資',foreign),describe('投信',trust)].filter(Boolean).join('、');
 return '• 籌碼 '+light+'：三大法人'+total.trend+'（'+values.join('／')+' 張）'+
  (details?'；'+details:'')+(opposed?'（土洋對作）':'')+'。';
}

function change(value,unit){
 return Number(value)===0?'持平':(Number(value)>0?'年增 ':'年減 ')+value.replace(/^[+-]/,'')+unit;
}

function fundamentalLine(facts){
 const growth=facts.match(/近 3 月營收年增 ([+-]?\d+(?:\.\d+)?)%/)?.[1];
 const margin=facts.match(/(Q[1-4]) (單季|累計)營益率 (-?\d+(?:\.\d+)?)%(?:，年變動 ([+-]?\d+(?:\.\d+)?) 個百分點)?/);
 const delta=margin?.[4];
 const light=color(growth,delta);
 const parts=[];
 if(growth)parts.push('近 3 月營收'+change(growth,'%'));
 if(margin)parts.push(margin[1]+' '+(margin[2]==='累計'?'累計':'')+'營益率 '+margin[3]+'%'+
  (delta?'（'+change(delta,' 個百分點')+'）':''));
 if(light==='🔴'||light==='🟢')parts.push(light==='🔴'?'基本面偏弱':'基本面偏強');
 if(light==='🟡')parts.push(Number(growth)===0&&Number(delta)===0?'基本面持平':'基本面強弱互見');
 return '• 本業 '+light+'：'+(parts.join('，')||'無本業資料')+'。';
}

export function flowLines(chips,fundamental){
 return [chipsLine(asText(chips)),fundamentalLine(asText(fundamental))];
}

export function advancedFlow(chips,fundamental){
 const institutionText=asText(chips).replace('法人資料待核對。','').trim();
 const facts=asText(fundamental).replace(/，年變動待核對/g,'').replace(/・?本業資料待核對/g,'').trim();
 return [institutionText||'🏦 三大法人：無當日法人資料。',
  facts&&facts!=='🏢 本業確認卡'?facts:'🏢 本業確認卡：無本業資料。'].join('\n\n');
}
