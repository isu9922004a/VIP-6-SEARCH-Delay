// Read-only research. The shared loader verifies the trading date, evidence,
// costs, ranking and settlement. This presenter never selects or scores stocks.
import {loadTriBacktest,COST_NOTE,COMMON_RULE,STRATEGIES} from '../tri-backtest.mjs';

const web='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/tri-backtest.html';
const btn=(text,callback_data)=>({text,callback_data});
const ids=STRATEGIES.map(s=>s.id);
const validCode=value=>typeof value==='string'&&/^\d{4}$/.test(value);
export const backtestButton=btn('📊 三面策略回測（多）','/backtest');
export const backtestCommand={command:'backtest',description:'三面策略回測（多）與個股紀錄'};
export const backtestHelp='/backtest 比較三套策略，/backtest a 查 A 策略明細，/backtest 2385 查個股的基本面、籌碼與技術紀錄。';

export function parseBacktest(text){
 const s=String(text??'').trim().normalize('NFKC');
 const m=s.match(/^(?:\/backtest(?:@[a-z0-9_]+)?|三面策略回測(?:\(多\))?|策略回測(?:\(多\))?)(?: +([abc]|\d{4})(?: +([1-9]\d{0,3}))?)?$/i);
 if(!m)return /^\/backtest(?:@[a-z0-9_]+)?(?:\s|$)/i.test(s)?{type:'backtest_help'}:null;
 const cmd={type:'backtest',page:m[2]?Number(m[2]):1};
 if(m[1])cmd[validCode(m[1])?'code':'strategy']=m[1].toLowerCase();
 return cmd;
}

export function backtestCallback(value){
 return typeof value==='string'&&/^\/backtest(?: (?:[abc]|\d{4})(?: [1-9]\d{0,3})?)?$/.test(value);
}

function url(cmd){
 if(validCode(cmd.code))return web+'?code='+cmd.code;
 return ids.includes(cmd.strategy)?web+'?strategy='+cmd.strategy:web;
}

export function backtestKeyboard(cmd,keyboard){
 if(!['backtest','backtest_help'].includes(cmd?.type)){
  const code=cmd?.briefCode,rows=keyboard?.inline_keyboard;
  if(!validCode(code)||!Array.isArray(rows)||!rows.every(Array.isArray))return keyboard;
  const callback='/backtest '+code;
  if(rows.some(row=>row.some(b=>b?.callback_data===callback)))return keyboard;
  return {...keyboard,inline_keyboard:[...rows,[btn('📊 '+code+' 三面回測',callback)]]};
 }
 const rows=[],nav=cmd.backtestNav;
 const arg=validCode(cmd.code)?cmd.code:ids.includes(cmd.strategy)?cmd.strategy:null;
 if(nav&&arg){
  const buttons=[];
  if(nav.page>1)buttons.push(btn('◀ 上一頁','/backtest '+arg+' '+(nav.page-1)));
  if(nav.page<nav.pages)buttons.push(btn('下一頁 ▶','/backtest '+arg+' '+(nav.page+1)));
  if(buttons.length)rows.push(buttons);
  if(nav.codes.length)rows.push(nav.codes.map(code=>btn(code+' 三面','/backtest '+code)));
 }
 if(validCode(cmd.backtestExample))rows.push([btn('🔎 看範例 '+cmd.backtestExample+' 的三面紀錄','/backtest '+cmd.backtestExample)]);
 if(validCode(cmd.code))rows.push([btn('📌 '+cmd.code+' 個股報告','/stock '+cmd.code)]);
 rows.push(STRATEGIES.map(s=>btn(strategyName(s),'/backtest '+s.id)));
 rows.push([btn('📊 回測總覽（多）','/backtest'),btn('🏠 主選單','/start')]);
 return {inline_keyboard:rows};
}

const num=(n,digits=2)=>Number.isFinite(n)?n.toFixed(digits):'—';
const signed=(n,digits=2)=>Number.isFinite(n)?(n>0?'+':'')+num(n,digits):'—';
const pct=n=>Number.isFinite(n)?signed(n,n!==0&&Math.abs(n)<0.005?3:2)+'%':'—';
const rate=n=>Number.isFinite(n)?num(n,1)+'%':'—';
const lots=n=>Number.isFinite(n)?(n>0?'+':'')+n.toLocaleString('zh-TW',{maximumFractionDigits:3}):'—';
const line=value=>String(value??'').replace(/[\r\n\t]+/g,' ').trim();
const strategyName=s=>s.id.toUpperCase()+' '+line(s.name)+'（多）';
const result=s=>s.n>0?s.wins+' 勝／'+s.n+' 筆（'+rate(s.winPct)+'）｜平均 '+pct(s.meanPct):'尚無已結算樣本';
const status=s=>[s.skipped?'未進場 '+s.skipped+' 筆':'',s.pending?'未結算 '+s.pending+' 筆':''].filter(Boolean).join('、');
const period=r=>r.date+' → '+(r.nextDate||'下一交易日');
function trade(r){
 if(r.state==='settled')return '開 '+num(r.open)+' → 收 '+num(r.exit)+'｜淨報酬 '+pct(r.netPct);
 return [r.state==='skipped'?'未進場':'未結算',line(r.reason)].filter(Boolean).join('｜');
}

function overview(view,cmd){
 const leader=view.strategies.find(s=>s.id===view.leaderId);
 const lines=['📊 三面策略回測（多）｜'+view.start+' 至 '+view.date,
  COMMON_RULE,'','各策略已結算的淨勝率與平均淨報酬'];
 for(const s of view.strategies)lines.push(strategyName(s)+'｜'+result(s.stats));
 lines.push('','依選股日期分成兩段。前段至少 10 筆、3 天且平均淨報酬為正才比較勝率。',view.splitDate+' 起留作後段檢驗。');
 if(leader)lines.push('前段暫領先｜'+strategyName(leader),
  '前段 '+result(leader.train),'後段 '+result(leader.test));
 else lines.push('前段沒有策略同時滿足條件，暫不排名。');
 lines.push('同股可入選多套，筆數不能相加。');
 // Use the first stock code on the latest settled day, regardless of return.
 let example;
 for(const s of view.strategies)for(const r of s.rows){
  if(r.state==='settled'&&(!example||r.date>example.date||r.date===example.date&&r.code<example.code))example=r;
 }
 if(example){
  cmd.backtestExample=example.code;
  lines.push('查三面紀錄範例 /backtest '+example.code);
 }
 return lines;
}

function paginate(cmd,items,limit,codeOf){
 const pages=Math.ceil(items.length/limit),page=cmd.page??1;
 if(page<1||page>pages)return null;
 const batch=items.slice((page-1)*limit,page*limit);
 cmd.backtestNav={page,pages,codes:codeOf?[...new Set(batch.map(codeOf).filter(validCode))]:[]};
 return {batch,label:'第 '+page+'／'+pages+' 頁'};
}

function strategyView(view,cmd){
 const s=view.strategies.find(s=>s.id===cmd.strategy),st=s.stats;
 const lines=['📊 '+strategyName(s)+'｜截至 '+view.date,COMMON_RULE,line(s.rule),
  '扣成本後 '+result(st)];
 if(st.n>0)lines.push('已結算訊號共 '+st.days+' 日｜最差單筆 '+pct(st.worstPct),
  '收紅率 '+rate(st.redPct)+'（比前收高）｜盤中曾高於開盤 '+rate(st.positiveHighPct),
  '前段 '+result(s.train),'後段（'+view.splitDate+' 起）'+result(s.test));
 if(status(st))lines.push(status(st)+'，未列入勝率。');
 if(!s.rows.length)return [...lines,'這段期間沒有可列出的紀錄。'];
 const rows=[...s.rows].sort((a,b)=>Number(b.state==='settled')-Number(a.state==='settled')||b.date.localeCompare(a.date));
 const part=paginate(cmd,rows,3,r=>r.code);
 if(!part)return [...lines,'頁碼超出範圍，請重查 /backtest '+cmd.strategy];
 lines.push('','已結算優先｜'+part.label+'｜點代號看三面條件');
 for(const r of part.batch)lines.push(period(r)+'｜'+r.code+' '+line(r.name),trade(r));
 return lines;
}

function stockView(view,cmd){
 // Multiple strategies may match one security and day. No pooling or extra
 // "wins" in the individual report. All strategies use the same execution.
 const byDate=new Map();
 for(const s of view.strategies)for(const r of s.rows){
  if(r.code!==cmd.code)continue;
  if(!byDate.has(r.date))byDate.set(r.date,{r,results:new Map()});
  const {results}=byDate.get(r.date),key=trade(r);
  if(!results.has(key))results.set(key,[]);
  results.get(key).push(strategyName(s));
 }
 const records=[...byDate.values()].sort((a,b)=>b.r.date.localeCompare(a.r.date));
 if(!records.length)return ['📊 '+cmd.code+'｜'+view.start+' 至 '+view.date,
  '已核對紀錄中查無這檔股票。沒有樣本，無法估計勝率。'];
 const part=paginate(cmd,records,2);
 if(!part)return ['頁碼超出範圍，請重查 /backtest '+cmd.code];
 const lines=['📊 '+cmd.code+' '+line(records[0].r.name)+'｜截至 '+view.date,
  '共 '+records.length+' 個訊號日｜同日合併顯示｜'+part.label];
 for(const {r,results} of part.batch){
  lines.push('',period(r),
   '基本面｜近 3 月營收年增 '+pct(r.revenue3mYoYPct)+'（至 '+r.revenueMonth+'）',
   r.quarter+' 營益率 '+num(r.operatingMarginPct)+'%｜年變動 '+signed(r.operatingMarginYoyPp)+' 個百分點',
   '籌碼｜法人當日 '+lots(r.totalLots)+' 張，近 5 日 '+lots(r.total5Lots)+' 張',
   '外資 '+lots(r.foreignLots)+'、投信 '+lots(r.trustLots)+'、自營 '+lots(r.dealerLots)+' 張',
   '技術｜收 '+num(r.close)+'，5 日線 '+num(r.ma5)+'、20 日線 '+num(r.ma20),
   '前 5 日高點 '+num(r.priorHigh)+'，量比 '+num(r.volumeRatio)+' 倍',
   ...[...results].map(([text,names])=>names.join('、')+'\n'+text));
 }
 return lines;
}

export function backtestText(view,cmd){
 const lines=cmd.code?stockView(view,cmd):cmd.strategy?strategyView(view,cmd):overview(view,cmd);
 if(view.missing.some(d=>d.date===view.date))lines.push('最新交易日選股資料未齊，僅列過去已核對紀錄。');
 if(view.missing.length)lines.push('另有 '+view.missing.length+' 日資料未齊，不納入比較。');
 lines.push('','模擬隔日開盤買、當天收盤賣。淨勝率看扣成本後是否賺錢。',COST_NOTE,
  '樣本期短，歷史模擬不保證未來獲利。',url(cmd));
 return lines.join('\n');
}
export async function backtestReply(cmd,{readText,now=new Date()}={}){
 if(cmd?.type==='backtest_help')return backtestHelp;
 if(cmd?.type!=='backtest')return null;
 delete cmd.backtestNav;
 delete cmd.backtestExample;
 try{
  const view=await loadTriBacktest(readText,now);
  if(view){
   const text=backtestText(view,cmd);
   if(text.length<=3000)return text;
  }
 }catch{}
 delete cmd.backtestNav;
 delete cmd.backtestExample;
 return ['📊 三面策略回測（多）','交易日期或資料尚未核對完成，暫不列勝率與排名。',url(cmd)].join('\n');
}
