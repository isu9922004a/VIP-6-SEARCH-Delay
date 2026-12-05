import {detectStockRisk} from './chips-risk-v935.mjs';
export const watchVersion='V935_CHIPS_NEXT_SESSION_WATCH_V1';
const number=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
export const watchGroups={
 strong:['🔴 資金加速強勢組','近 5 日估算淨買超為正且高於前 5 日，近 5 日漲 ≥ 2%，收盤與月線差在 0% 到 10% 之間。','看買超是否延續、是否守住當日重新計算的月線。'],
 recovery:['🔵 低位階轉強組','近 5 日籌碼由非正轉正，漲幅至少 2%，乖離 −3% 到 +5%，當日量是前五日均量的至少 1.2 倍。','留意後續量價能否同步，未站穩不能當成突破。'],
 hot:['🟡 強勢但過熱組','最近 5 日估算淨買超為正、漲幅 ≥ 8%、高於月線 ≥ 10%。','離月線較遠，留意量增但收盤推不動，不把買超當追價理由。'],
 warning:['🟠 高檔警戒組','高於月線或近 5 日上漲，且已觸發末升段、籌碼背離或爆量滯漲。','觀察收盤是否開始跌破月線，並核對量價與買賣超是否恢復一致。'],
 fade:['🟢 資金退潮組','近 5 日估算淨額為負且不高於前 5 日，期間下跌並在月線下方。','觀察賣超是否收斂，以及價格能否重新站回月線。']
};
const priority=['hot','warning','recovery','fade','strong'];
const asString=(x,suffix)=>(x>0?'+':'')+number.format(x)+suffix;
export function classifyWatch(raw){
 const hit=detectStockRisk(raw);if(!hit)return null;
 const {gap,net,prior,return5}=raw;
 const tests={
   hot:net>0&&return5>=8&&gap>=10,
   warning:(gap>0||return5>0)&&hit.some(k=>['late','divergence','stall'].includes(k)),
   recovery:hit.includes('recovery'),
   fade:net<0&&net<=prior&&return5<0&&gap<0,
   strong:net>0&&net>prior&&return5>=2&&gap>=0&&gap<10
 };
 return priority.find(k=>tests[k])??'none';
}
function score(g,{raw:x}){
 if(g==='hot')return x.gap;
 if(g==='warning')return detectStockRisk(x).filter(k=>k!=='recovery').length;
 if(g==='recovery'||g==='strong')return x.net-x.prior;
 return -x.net;
}
const compare=(g,a,b)=>score(g,b)-score(g,a)||a.code.localeCompare(b.code);
export function buildNextWatchlist(tradeDate,cohort,inputs){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)||!Number.isSafeInteger(cohort)||cohort<=0||inputs?.length!==cohort)return null;
 const groups=Object.fromEntries(Object.keys(watchGroups).map(k=>[k,[]])),seen=new Set();
 for(const {code,name,sector,raw} of inputs){
   if(!/^\d{4}$/.test(code)||seen.has(code)||typeof name!=='string'||!name||typeof sector!=='string'||!sector)return null;
   seen.add(code);
   const g=classifyWatch(raw);if(!g)return null;
   if(g!=='none')groups[g].push({code,name,sector,raw});
 }
 for(const [g,rows] of Object.entries(groups))rows.sort((a,b)=>compare(g,a,b));
 return {schema:watchVersion,tradeDate,cohort,experimental:true,groups};
}
export function verifyNextWatchlist(parent,health){
 const doc=parent?.watch;
 if(doc?.schema!==watchVersion||doc.experimental!==true||doc.tradeDate!==health.latest||doc.tradeDate!==health.chipsDate||
    doc.tradeDate!==parent.tradeDate||doc.cohort!==parent.cohort||!Number.isSafeInteger(doc.cohort)||doc.cohort<=0||
    !Array.isArray(parent.sectors)||Object.keys(doc.groups??{}).length!==5)return null;
 const known=new Set(parent.sectors.map(x=>x.name)),seen=new Set();
 for(const key of Object.keys(watchGroups)){
   const rows=doc.groups[key];if(!Array.isArray(rows))return null;
   for(const [i,{code,name,sector,raw}] of rows.entries()){
     if(!/^\d{4}$/.test(code)||seen.has(code)||typeof name!=='string'||!name||!known.has(sector)||
        classifyWatch(raw)!==key||(i>0&&compare(key,rows[i-1],rows[i])>0)||
        !Number.isFinite(raw.close)||raw.close<=0||!Number.isFinite(raw.ma20)||raw.ma20<=0||
        Math.abs((raw.close/raw.ma20-1)*100-raw.gap)>1e-8)return null;
     seen.add(code);
   }
 }
 return seen.size<=doc.cohort?doc:null;
}
export function mountWatchlist(host,{health,loadInstitution,openStock}){
 const add=(to,tag,t)=>{const e=host.ownerDocument.createElement(tag);if(t!==undefined)e.textContent=t;to.append(e);return e;};
 add(host,'summary','12｜下一交易日籌碼觀察名單');
 const status=add(host,'p','展開才核對本日收盤結果。');status.setAttribute('role','status');
 const body=add(host,'div');let busy=false,rendered=false;
 async function start(){
  if(!host.open||busy||rendered)return;
  busy=true;status.textContent='正在核對盤後日期及共同股票樣本。';
  try{
   const d=verifyNextWatchlist(await loadInstitution(),health);
   if(!host.isConnected)return;
   if(!d){status.textContent='最新交易日資料尚未核驗，不沿用舊名單。';return;}
   status.textContent=d.tradeDate+' 盤後｜觀察下一交易日｜共同樣本 '+number.format(d.cohort)+' 檔';
   add(body,'p','這是實驗性觀察名單，不取代六套選股榜單。每檔只列一組；先列過熱、高檔警戒，再列低位轉強、退潮、資金加速。沒有符合就不湊數，不是買賣訊號。');
   for(const [key,[title,why,observe]] of Object.entries(watchGroups)){
     const entries=d.groups[key];
     const group=add(body,'details');group.dataset.watchGroup=key;add(group,'summary',title+'（'+entries.length+' 檔）');
     add(group,'p','【判斷原因】'+why);
     const order={strong:'加速幅度由大到小',recovery:'淨額改善由大到小',hot:'月線乖離由大到小',warning:'警示項數由多到少',fade:'估算賣超由大到小'};
     add(group,'p','排序：'+order[key]+'；同值按股票代號。');
     if(!entries.length){add(group,'p','目前無符合條件股票。');continue;}
     const paint=(to,items)=>{
       const list=add(to,'ol');
       for(const {code,name,sector,raw:x} of items){
         const li=add(list,'li'),button=add(li,'button',code+' '+name);
         button.type='button';button.addEventListener('click',()=>openStock?.(code));
         add(li,'span','｜'+sector+'｜收盤 '+number.format(x.close)+' 元');
         add(li,'p','【目前狀況】近 5 日估算淨額 '+asString(x.net,' 億')+'（前 5 日 '+asString(x.prior,' 億')+'）；近 5 日漲跌 '+asString(x.return5,'%')+'，月線乖離 '+asString(x.gap,'%')+'，量比 '+number.format(x.volumeRatio)+' 倍。');
         add(li,'p','【主要風險】這些是原始未還原收盤的條件，除權息可能干擾比對。'+(key==='hot'?'強勢不代表不會回檔。':'資料只能說明盤後觀察，不能確認下一日方向。'));
         add(li,'p','【後續觀察】'+observe);
       }
     };
     add(group,'p','TOP 8（不足 8 檔按實際檔數）');paint(group,entries.slice(0,8));
     if(entries.length>8){
       const full=add(group,'details');add(full,'summary','完整名單（'+entries.length+' 檔）');
       full.addEventListener('toggle',()=>{if(full.open&&full.childElementCount===1)paint(full,entries);});
     }
   }
   rendered=true;
  }catch(_){body.replaceChildren();status.textContent='觀察名單未核驗，可重新展開。';}
  finally{busy=false;}
 }
 host.addEventListener('toggle',start);
}
