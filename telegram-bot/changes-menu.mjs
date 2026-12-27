import {loadDailyChanges,dailyChangesText} from '../daily-changes-v1.mjs';
// Independent, read-only daily report. Never changes a strategy or trade decision.
export const changesButton={text:'📋 每日變動與提醒',callback_data:'/changes'};
export const changesHelp='每日變動與提醒：/changes 看總覽、/changes strategy 看選股名單新增與退出、/changes chips 看法人方向變化、/changes events 看已公告的重要事件；/changes 2385 查該股票的變動。';
export const changesCommand={command:'changes',description:'每日變動與提醒'};
const aliases=new Map([['每日變動','overview'],['每日變動與提醒','overview'],['選股名單變動','strategy'],['法人方向變化','chips'],['重要事件提醒','events']]);
const validPage=(tab,n)=>tab==='strategy'&&/^([1-4])$/.test(n);
export function parseChanges(text){
 const s=String(text??'').trim().normalize('NFKC');
 if(aliases.has(s))return {type:'changes',tab:aliases.get(s),page:1};
 const code=s.match(/^\/changes(?:@[a-zA-Z0-9_]+)? +(\d{4})$/i);
 if(code)return {type:'changes',tab:'overview',code:code[1],page:1};
 const m=s.match(/^\/changes(?:@[a-zA-Z0-9_]+)?(?: +(overview|strategy|chips|events)(?: +(\d+))?)?$/i);
 if(!m)return /^\/changes(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(s)?{type:'changes_help'}:null;
 const tab=(m[1]||'overview').toLowerCase();
 if(m[2]&&!validPage(tab,m[2]))return {type:'changes_help'};
 return {type:'changes',tab,page:m[2]?Number(m[2]):1};
}
export function changesCallback(value){
 return typeof value==='string'&&/^\/changes(?: (?:overview|strategy|chips|events)(?: [1-4])?| \d{4})?$/.test(value)&&parseChanges(value)?.type==='changes';
}
const btn=(text,callback_data)=>({text,callback_data});
export function changesKeyboard(cmd,keyboard){
 if(!['changes','changes_help'].includes(cmd?.type)){
  const c=cmd?.briefCode,rows=keyboard?.inline_keyboard;
  if(typeof c!=='string'||!/^\d{4}$/.test(c)||!Array.isArray(rows)||!rows.every(r=>Array.isArray(r)))return keyboard;
  const value='/changes '+c;
  if(rows.some(r=>r.some(b=>b?.callback_data===value)))return keyboard;
  return {...keyboard,inline_keyboard:[...rows,[btn('📋 每日變動與提醒',value)]]};
 }
 const rows=[[btn('📋 變動總覽','/changes'),btn('🔍 選股名單變動','/changes strategy')],
  [btn('🏦 法人方向變化','/changes chips'),btn('📅 官方事件提醒','/changes events')]];
 if(cmd.tab==='strategy'){
  const page=Number.isInteger(cmd.page)?cmd.page:1;
  const nav=[];if(page>1)nav.push(btn('◀ 上一頁','/changes strategy '+(page-1)));if(page<4)nav.push(btn('下一頁 ▶','/changes strategy '+(page+1)));
  if(nav.length)rows.push(nav);
 }
 rows.push([btn('🏠 主選單','/start'),btn('🔎 查個股','/stock')]);
 return {inline_keyboard:rows};
}

const WEB='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/daily-changes.html';
const note='※ 名單新增、退出只是原策略名單的變化，不代表實際買賣。「站穩再看、條件沒過就先不買」；官方事件只是風險提醒。';
function pendingMessage(){
 return ['📋 每日變動與提醒','同日官方資料或比較收據尚未完成核對，暫不列變動。','資料待核對不等於沒有新增／退出、法人沒有轉向或沒有重要事件。',note,WEB].join('\n');
}


// Keep messages compact on phones. The shared formatter owns all verified
// states, prices, direction turns and official-event wording. This wrapper
// may omit rows for display only, never change their classification.
function boundedText(view,cmd){
 const options={tab:cmd.tab||'overview',page:cmd.page||1,code:cmd.code,limit:4};
 let text=dailyChangesText(view,options);
 if(typeof text!=='string'||!text.trim())throw Error('CHANGES_DISPLAY_PENDING');
 if(text.length>2600)text=dailyChangesText(view,{...options,limit:2});
 if(typeof text!=='string'||!text.trim())throw Error('CHANGES_DISPLAY_PENDING');
 if(text.length>2600){
  const lines=[];let length=0;
  for(const line of text.split('\n')){
   if(length+line.length+1>2450)break;
   lines.push(line);length+=line.length+1;
  }
  text=lines.join('\n')+'\n（手機僅顯示部分內容，請到網站或分頁查看完整資料。）';
 }
 if(!text.includes('每日變動'))text='📋 每日變動與提醒\n'+text;
 return [text,note,text.includes(WEB)?null:WEB].filter(Boolean).join('\n');
}
export async function changesReply(cmd,{readText,now=new Date()}={}){
 if(cmd?.type==='changes_help')return changesHelp;
 if(cmd?.type!=='changes')return null;
 try{
  const view=await loadDailyChanges(readText,{now});
  if(!view)return pendingMessage();
  return boundedText(view,cmd);
 }catch{return pendingMessage();}
}
