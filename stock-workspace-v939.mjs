import {mountBreakout} from './stock-breakout-ui-v951.mjs?v=LIFELINE-SIGNAL1';
import {mountStockChart,setStockChartProgress,setStockChartPriceWindow,setStockChartLifeLineSignal} from './stock-chart-v939.mjs?v=LIFELINE-SIGNAL1';
import {mountStockTools} from './stock-tools-v939.mjs';
import {mountStockPosition} from './stock-position-v939.mjs';
import {stockSignalLabels} from './stock-signals-v939.mjs?v=V9.59-FLOW10';

export function installStockWorkspace(document,window){
 const result=document.getElementById('result'),search=document.getElementById('searchButton');
 const top=result?.querySelector('.stock-top'),center=document.getElementById('beginnerCommandCenterV46');
 if(!result||!search||!top||!center||document.getElementById('stockChartHostV939'))return;
 for(const name of ['stock-workspace','stock-chart','stock-position']){
  const style=document.createElement('link');style.rel='stylesheet';
  style.href=new URL('./'+name+'-v939.css'+(name==='stock-workspace'?'?v=V9.65-DIRECTION1-CONTEXT1':name==='stock-chart'?'?v=LIFELINE-SIGNAL1':''),document.baseURI).href;document.head.append(style);
 }
 const chart=document.createElement('section');
 chart.id='stockChartHostV939';chart.className='panel stock-workspace-chart939';chart.hidden=true;
 center.before(chart);
 const signals=document.createElement('div');
 signals.id='stockSignalStripV939';signals.className='stock-signal-strip939';signals.hidden=true;
 signals.setAttribute('role','list');signals.setAttribute('aria-label','已核驗的同日盤後訊號');top.after(signals);
 const card=document.createElement('section');
 card.id='stockBreakout951';card.hidden=true;
 card.setAttribute('aria-label','莎拉老師型態、突破狀態與盤後買賣參考價');
 card.setAttribute('aria-live','polite');
 signals.after(card);
 const progressHost=document.createElement('section');
 progressHost.id='stockPatternProgress953';progressHost.className='research-inline';progressHost.hidden=true;
 progressHost.setAttribute('aria-label','型態確認進度');progressHost.setAttribute('aria-live','polite');
 card.after(progressHost);
 let progress,priceWindow,lifeLineSignal;
 const breakout=mountBreakout(card,window,{progressHost,showDaytrade:true,
  onProgress:view=>{progress=view;setStockChartProgress(chart,view);},
  onPriceWindow:value=>{priceWindow=value;setStockChartPriceWindow(chart,value);},
  onLifeLineSignal:value=>{lifeLineSignal=value;setStockChartLifeLineSignal(chart,value);}
 });
 const business=document.createElement('section');
 business.id='stockFundamental953';business.hidden=true;
 business.setAttribute('aria-label','本業確認卡');
 business.setAttribute('aria-live','polite');
 progressHost.after(business);
 const contextLink=document.createElement('a');contextLink.className='stock-context-link';contextLink.textContent='🔎 盤後四項觀察（防假突破、大戶、大盤、產業）';contextLink.hidden=true;business.after(contextLink);
 let fundamental,pendingStock;
 function checkBusiness(input){
  pendingStock=input;
  if(fundamental)return fundamental(input);
  business.hidden=!input;
  if(input)business.textContent='本業確認卡｜暫未核對';
 }
 import('./fundamental-card-v953.mjs').then(({mountFundamental})=>{
  fundamental=mountFundamental(business);
  if(pendingStock)fundamental(pendingStock);
 }).catch(()=>{});
 mountStockTools(document);
 let scheduled=false,lastChart,shownLabels='',lastPosition,watchedChip;
 const smallObserver=new MutationObserver(queue);
 function queue(){if(!scheduled){scheduled=true;queueMicrotask(render);}}
 function hide(){breakout(null);checkBusiness(null);chart.hidden=true;signals.hidden=true;contextLink.hidden=true;}
 function render(){
  scheduled=false;
  const chipsCard=document.getElementById('stockChipsCardV90');
  const etf=!!document.getElementById('etf912Notice');
  if(chipsCard!==watchedChip){
   smallObserver.disconnect();watchedChip=chipsCard;
   if(chipsCard)smallObserver.observe(chipsCard,{childList:true});
  }
  const raw=window.shitouGetLastReportV82?.();
  const code=String(raw?.code||raw?.stock||''),date=raw?.closeDate;
  if(etf||!raw||!/^\d{4,6}$/.test(code)||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||
     search.disabled||result.style.display!=='block'||document.body.dataset.workspaceV831!=='stock'){
   hide();return;
  }
  const stock=window.ShitouResearchIntegration?.getCurrentStock?.();
  const source=stock?.analysis?.date===date&&String(stock.analysis.code)===code?stock.source:null;
  const selected=source||raw;
  breakout(raw);
  checkBusiness({code,date,market:source?.market||raw.market});
  chart.hidden=false;
  contextLink.hidden=!/^\d{4}$/.test(code);const nextHref='./market-context.html?code='+encodeURIComponent(code);if(contextLink.getAttribute('href')!==nextHref)contextLink.setAttribute('href',nextHref);
  if(selected!==lastChart){lastChart=selected;mountStockChart(chart,selected,priceWindow);setStockChartProgress(chart,progress);setStockChartLifeLineSignal(chart,lifeLineSignal);}
  else chart.dispatchEvent(new Event('shitou:stock-chart-layout'));
  if(raw!==lastPosition){lastPosition=raw;mountStockPosition(center,raw);}
  const ranks=[...document.querySelectorAll('.postclose-rank933[data-stock-signal-date]')].map(node=>({
   strategy:Number(node.dataset.strategy),date:node.dataset.stockSignalDate,codes:(node.dataset.stockSignalCodes||'').split(',')
  }));
  const stocks=window.ShitouChipsUiV1?.getState?.()?.stocksDoc;
  const labels=stockSignalLabels({code,date,ranks,stocks}),key=labels.join('|');
  if(shownLabels!==key){
   shownLabels=key;signals.replaceChildren(...labels.map(label=>{
     const span=document.createElement('span');span.setAttribute('role','listitem');span.textContent=label;return span;
   }));
  }
  signals.hidden=labels.length===0;
 }
 const observation=new MutationObserver(queue);
 observation.observe(result,{attributes:true,attributeFilter:['style','class'],childList:true});
 observation.observe(search,{attributes:true,attributeFilter:['disabled']});
 observation.observe(document.body,{attributes:true,attributeFilter:['data-workspace-v831']});
 for(const type of ['shitou:stock-research-v939','shitou:loaded-rank-v939'])document.addEventListener(type,queue);
 queue();
}
installStockWorkspace(document,window);
