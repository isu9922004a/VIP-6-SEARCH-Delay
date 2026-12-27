// Manual, read-only lists. The publisher runs the stock report model once per
// release. The Worker checks the same completed session, never a rolling quote.
import {loadEntryBoard} from '../entry-board.mjs';

const perPage=6;
const path='data/telegram-lights.json';
const button=(text,callback_data)=>({text,callback_data});
export const lightButtons=[button('🟢 條件符合','/green'),button('🟡 接近綠燈','/near')];
export const lightHelp='/green 🟢 今日符合進場條件\n/near 🟡 接近綠燈，逐檔看還缺什麼';
const pageArgs='([1-9]\\d{0,2})(?: ([a-f0-9]{12}))?';
const command=new RegExp('^/(green|near)(?:@\\w+)?(?: '+pageArgs+')?$','i');
const callback=new RegExp('^/(?:green|near)(?: '+pageArgs+')?$');
export const lightCallback=value=>typeof value==='string'&&callback.test(value);

export function parseLights(s){
  if(!/^\/(?:green|near)(?:@\w+)?(?:\s|$)/i.test(s))return null;
  const m=s.replace(/\s+/g,' ').match(command);
  if(!m)return {type:'lights_usage'};
  const cmd={type:m[1].toLowerCase(),page:Number(m[2]||1)};
  if(m[3])cmd.release=m[3].toLowerCase();
  return cmd;
}

async function digest(obj){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(obj)));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
const textOK=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\u0000-\u001f\u007f]/.test(s);
const positive=n=>Number.isFinite(n)&&n>0;
const validPlan=(plan,close)=>['BREAKOUT','RETEST'].includes(plan?.id)&&positive(plan.stopPrice)&&
  positive(plan.triggerPrice)&&plan.stopPrice<plan.triggerPrice&&plan.triggerPrice<close;

async function readLists(readText,now){
  // Read each receipt exactly once. loadEntryBoard verifies its digest and
  // binds the official calendar, stock manifest, liquidity and price release.
  let prices,liquidityHash,limits;
  const load=async key=>{
    const text=await readText(key);
    if(key==='data/price-check/latest.json')prices=JSON.parse(text);
    if(key==='data/strategy-liquidity/latest.json')liquidityHash=JSON.parse(text).contentSha256;
    if(key==='data/market/latest.json')limits=JSON.parse(text).exclusionStatus;
    return text;
  };
  const [board,text]=await Promise.all([loadEntryBoard(load,now),load(path)]);
  const {contentSha256,...p}=JSON.parse(text);
  if(p.schema!=='TG_LIGHTS_V1'||p.date!==board.date||!board.restrictionReady||
     p.checked!==board.totals.checked||!p.checked||p.snapshotHash!==prices.snapshotHash||
     p.historyManifestHash!==prices.historyManifestHash||p.priceHash!==prices.contentSha256||
     p.liquidityHash!==liquidityHash||p.restrictionHash!==await digest(limits)||
     !Array.isArray(p.green)||!Array.isArray(p.near)||
     p.green.length+p.near.length>p.checked||await digest(p)!==contentSha256)throw Error('LIGHTS_RELEASE');

  const restricted=new Set([...limits.twseCodes,...limits.tpexCodes,...limits.specialCodes].map(String));
  const stocks=new Map(board.rows.filter(s=>s.guard).map(s=>[s.code,s])),seen=new Set();
  for(const type of ['green','near']){
    for(const item of p[type]){
      const stock=stocks.get(item?.code);
      if(!stock||restricted.has(item.code)||seen.has(item.code)||!textOK(stock.name,40)||
         stock.guard.redFlag||stock.rejected||!positive(stock.close)||
         !Number.isFinite(item.score)||item.score<0||item.score>100||!['S','A','B','C'].includes(item.grade))
        throw Error('LIGHTS_STOCK');
      seen.add(item.code);
      if(type==='green'){
        const plans=item.plans;
        if(stock.guard.watch||stock.guard.hot||!Array.isArray(plans)||!plans.length||plans.length>2||!plans.every(plan=>validPlan(plan,stock.close))||
           new Set(plans.map(plan=>plan.id)).size!==plans.length)throw Error('LIGHTS_PLAN');
      }else if(!Array.isArray(item.reasons)||!item.reasons.length||item.reasons.length>6||
        !item.reasons.every(r=>textOK(r,80)))throw Error('LIGHTS_REASON');
    }
    p[type].sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
  }
  return {...p,stocks,revision:contentSha256.slice(0,12)};
}

export async function lightReply(cmd,readText,now){
  if(cmd.type==='lights_usage')return lightHelp+'\n頁碼請用正整數，例如 /near 2。';
  const type=cmd.type;
  if(!['green','near'].includes(type))return null;
  delete cmd.listPage;
  const green=type==='green',title=green?'🟢 今日符合進場條件':'🟡 接近綠燈';
  let data;
  try{data=await readLists(readText,now);}
  catch{return title+'\n最新盤後清單尚未核驗，請稍後再查。';}
  const items=data[type],pages=Math.ceil(items.length/perPage),page=cmd.page??1;
  const header=title+'｜'+data.date+' 盤後';
  if(cmd.release&&cmd.release!==data.revision)return header+'\n清單已更新，請重新查詢 /'+type+'。';
  if(!items.length){
    const empty=green?'今日沒有符合進場條件的股票。':'今日沒有黃燈觀察股。';
    const other=green?'🟡 等待確認 '+data.near.length+' 檔，查看 /near':'🟢 條件符合 '+data.green.length+' 檔，查看 /green';
    return [header,'已核對 '+data.checked+' 檔，'+empty,other].join('\n');
  }
  if(!Number.isInteger(page)||page<1||page>pages)return header+'\n共 '+pages+' 頁，請輸入 /'+type+' 1 重新查看。';

  const start=(page-1)*perPage,rows=items.slice(start,start+perPage);
  const lines=[header,'已核對 '+data.checked+' 檔｜'+items.length+' 檔入列｜第 '+page+'/'+pages+' 頁',
    green?'依評分排序。隔日仍須確認，開高勿追。':'依評分排序。黃燈仍待確認，可能有多項條件未過。'];
  const buttons=[];
  for(const [i,item] of rows.entries()){
    const {code,name,close}=data.stocks.get(item.code);
    buttons.push(button(code+' '+name,'/stock '+code));
    lines.push('',(start+i+1)+'. '+code+' '+name+'｜'+item.score+' 分（'+item.grade+' 級）｜收 '+close.toFixed(2));
    if(green)for(const plan of item.plans){
      lines.push('   波段'+(plan.id==='RETEST'?'回測':'突破')+'｜觸發 '+plan.triggerPrice.toFixed(2)+'｜停損參考 '+plan.stopPrice.toFixed(2));
    }else lines.push('   '+item.reasons.join('、'));
  }
  cmd.listPage={page,pages,revision:data.revision,buttons};
  lines.push('','點下方股票看明細。僅供盤後研究。');
  return lines.join('\n');
}

export function lightKeyboard(cmd){
  const rows=[],view=cmd.listPage;
  if(view){
    const {page,pages,revision,buttons}=view;
    for(let i=0;i<buttons.length;i+=2)rows.push(buttons.slice(i,i+2));
    const nav=[],jump=n=>'/'+cmd.type+' '+n+' '+revision;
    if(page>1)nav.push(button('‹ 上一頁',jump(page-1)));
    if(page<pages)nav.push(button('下一頁 ›',jump(page+1)));
    if(nav.length)rows.push(nav);
  }
  return {inline_keyboard:[...rows,lightButtons,[button('🏠 主選單','/start')]]};
}
