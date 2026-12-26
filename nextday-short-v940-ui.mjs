import {loadVerifiedLiquidity,filterDaytradeScanLiquidity} from './strategy-liquidity-v957.mjs';
import {verifyCurrentArchive} from './verified-current-daytrade-market.mjs';
import {mountRankingImages} from './strategy-ranking-image-v943.mjs';
import {readNextDayShort} from './nextday-short-v940.mjs';
import {renderSelectionFunnel} from './stock-selection-funnel-v940.mjs';
import {createStockDetailLink} from './stock-jump-v940.mjs';

const n=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
export function mountNextDayShort(document, window){
 const host=document.querySelector('.daytrade-shortcut'),longResults=document.getElementById('dayTradeResult');
 if(!host||!longResults||host.dataset.nextdayDirection)return;
 const style=document.createElement('link');style.rel='stylesheet';
 style.href=new URL('./nextday-short-v940.css',document.baseURI).href;document.head.append(style);
 const create=(tag,label,cls)=>{const node=document.createElement(tag);if(label)node.textContent=label;if(cls)node.className=cls;return node;};
 const controls=create('div',null,'nextday-short-v940-controls');
 controls.setAttribute('role','group');controls.setAttribute('aria-label','隔日沖銷研究方向');
 const long=create('button','當沖多'),short=create('button','當沖空');
 for(const item of [long,short]){item.type='button';controls.append(item);}
 const pane=create('section',null,'nextday-short-v940-pane');pane.hidden=true;pane.id='nextdayShortResultsV940';
 short.setAttribute('aria-controls',pane.id);long.setAttribute('aria-controls',longResults.id);
 const header=create('h3','隔日當沖（空）｜先賣後買盤後候選');
 const reminder=create('p','僅核對封存當日的先賣後買資格，不代表隔日仍可交易。隔日請以交易所及券商權限、暫停名單和回補能力為準；不是下單指令。');
 const refresh=create('button','重新核對盤後封存','copy-btn');refresh.type='button';
 const status=create('p',null,'nextday-short-v940-status');status.setAttribute('role','status');
 const output=create('div',null,'nextday-short-v940-output');
 pane.append(header,reminder,refresh,status,output);
 host.prepend(controls);host.append(pane);
 let controller=null;
 function setDirection(direction){
  host.dataset.nextdayDirection=direction;
  long.setAttribute('aria-pressed',String(direction==='long'));short.setAttribute('aria-pressed',String(direction==='short'));
  pane.hidden=direction!=='short';longResults.toggleAttribute('data-short-overlay-v940',direction==='short');
  if(direction==='long'){controller?.abort();controller=null;refresh.disabled=false;}
 }
 function makeShortScenario(){
  const card=create('details',null,'rule');card.open=true;card.dataset.nextdayScenario='short';
  card.append(
   create('summary','📋 明日情境｜盤後規劃，非即時訊號'),
   create('p','▸ 開低：若已貼近下方支撐，不追空。'),
   create('p','▸ 反彈：先看反彈是否遇到壓力，再等轉弱確認。'),
   create('p','▸ 不做：若站穩原先觀察的壓力、先賣後買資格未確認，或資料不足就先觀察；不自動反手。'),
  );
  return card;
 }
 function display(scan){
  const skipped=scan.skippedPendingCount;
  status.textContent=scan.date+' 盤後｜候選 '+n.format(scan.candidates.length)+' 檔'+
   (skipped?'｜略過 '+n.format(skipped)+' 檔尚未核對；僅顯示已核驗範圍':'｜已完成盤後核對');
  const funnel=create('div');
  const {final,...stats}=scan.funnelStats;
  renderSelectionFunnel(funnel,{strategy:2,scan:{funnelStats:{...stats,qualified:final}},source:'native'});
  output.replaceChildren(funnel);
  mountRankingImages(output,'short',scan);
  if(!scan.candidates.length){
   output.append(create('p',skipped?'已核驗範圍內無候選，資料未齊者未作判定。':'本日沒有符合條件的候選。'));
   return;
  }
  const list=create('div',null,'nextday-short-v940-list');
  scan.candidates.forEach((row,index)=>{
   const card=create('article',null,'rule');
   card.append(create('h4',(index+1)+'. '+row.code+' '+row.name),
    create('p',row.signal+'｜收盤 '+n.format(row.close)+' 元｜量比 '+n.format(row.volumeRatio)+' 倍'),
    create('p','MA5 '+n.format(row.ma5)+'｜MA10 '+n.format(row.ma10)+'｜上影占當日振幅 '+n.format(row.upperPct)+'%'),
    createStockDetailLink(document,row.code));
   list.append(card);
  });
  output.append(makeShortScenario(),list);
 }
 async function load(){
  controller?.abort();const run=new AbortController();controller=run;refresh.disabled=true;
  status.textContent='核對交易日與官方盤後封存…';output.replaceChildren();
  const readText=async path=>{
   const response=await window.fetch(new URL(path,document.baseURI),{
    cache:'no-store',signal:AbortSignal.any([run.signal,AbortSignal.timeout(15000)]),
   });
   if(!response.ok)throw Error('同日當沖空封存尚未發布');
   return response.text();
  };
  const read=async path=>JSON.parse(await readText(path));
  try{
   const [market,index,release]=await Promise.all([
    read('data/market/latest.json'),read('data/index/TAIEX.json'),read('data/nextday-short/latest.json'),
   ]);
   const date=window.ShitouMainForceLife97.latestSession(index.tradingCalendar,new Date());
   const scan=await readNextDayShort({market,release,date,readText,verifyMarket:(s,d)=>verifyCurrentArchive(s,d,{readText})});
   const admitted=filterDaytradeScanLiquidity(scan,await loadVerifiedLiquidity({date,readText,market}));
   if(!admitted)throw Error('同日流動性資料尚未核驗，不顯示正式候選');
   if(controller===run&&!run.signal.aborted)display(admitted);
  }catch(error){if(controller===run&&!run.signal.aborted){status.textContent='暫不顯示：'+error.message+'。不使用舊榜單代替。';}}
  finally{if(controller===run){controller=null;refresh.disabled=false;}}
 }
 short.addEventListener('click',()=>{if(host.dataset.nextdayDirection!=='short'){setDirection('short');load();}});
 long.addEventListener('click',()=>setDirection('long'));
 refresh.addEventListener('click',load);
 setDirection('long');
}
