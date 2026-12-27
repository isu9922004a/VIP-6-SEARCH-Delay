import {loadMarketContext,contextText} from '../market-context-v1.mjs';
export const observeHelp='盤後四項觀察：/observe 看大盤及產業；/observe 群光 或 /observe 2385 查個股防假突破、千張大戶、大盤順逆風及產業熱度。';
export const observeButton={text:'🔎 盤後四項觀察',callback_data:'/observe'};
export const observeCommand={command:'observe',description:'盤後四項觀察'};
export function parseObserve(text){
 const s=String(text??'').trim().normalize('NFKC');
 const m=s.match(/^(?:\/observe(?:@[a-zA-Z0-9_]+)?|盤後四項觀察)(?: +(.+))?$/i);
 if(!m)return /^\/observe(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(s)?{type:'observe_help'}:null;
 const q=m[1];if(!q)return {type:'observe'};
 if(/^\d{4}$/.test(q))return {type:'observe',code:q};
 if(/^(?=.{2,24}$)[\p{Script=Han}A-Za-z0-9-]+$/u.test(q)&&/\p{Script=Han}/u.test(q))return {type:'observe',name:q};
 return {type:'observe_help'};
}
export function observeCallback(s){return typeof s==='string'&&/^\/observe(?: \d{4})?$/.test(s)}
export function observeKeyboard(cmd,k){
 const code=cmd?.briefCode;if(cmd.type==='observe'||cmd.type==='observe_help'){
  const c=cmd.code,rows=[];
  if(/^\d{4}$/.test(c??''))rows.push([{text:'↩️ 個股摘要',callback_data:'/stock '+c},{text:'📈 隔日試算',callback_data:'/entry '+c}]);
  rows.push([{text:'📊 盤後四項總覽',callback_data:'/observe'},{text:'🏠 主選單',callback_data:'/start'}]);return {inline_keyboard:rows};
 }
 if(/^\d{4}$/.test(code??'')&&Array.isArray(k?.inline_keyboard)&&!k.inline_keyboard.some(r=>r.some(b=>b.callback_data==='/observe '+code)))return {...k,inline_keyboard:[...k.inline_keyboard,[{text:'🔎 盤後四項觀察',callback_data:'/observe '+code}]]};
 return k;
}
export async function observeReply(cmd,{readText,now}){
 if(cmd.type==='observe_help')return observeHelp;
 const view=await loadMarketContext(readText,{now,code:cmd.code,name:cmd.name});
 if(view?.stock)cmd.code=view.stock.code;
 return contextText(view)+'\n\nhttps://isu9922004a.github.io/VIP-6-SEARCH-Delay/market-context.html'+(view?.stock?'?code='+view.stock.code:'');
}
