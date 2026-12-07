import {mountRankingImages} from './strategy-ranking-image-v943.mjs';
// Shared stock-detail link; never requests market or ranking data itself.
export const validStockCode = value => typeof value==='string' && /^\d{4,6}$/.test(value);
export function stockDetailURL(base,code){
 if(!validStockCode(code))return null;
 const url=new URL(base);
 url.searchParams.set('stock',code);
 url.hash='';
 return url;
}
export function createStockDetailLink(document,code){
 code=String(code??'').trim();
 const url=stockDetailURL(document.baseURI,code);
 if(!url)return null;
 const a=document.createElement('a');
 a.href=url.href;
 a.className='stock-jump-v940';
 a.dataset.stockJumpV940=code;
 a.textContent='查看個股詳情';
 a.setAttribute('aria-label','查看個股詳情：'+code);
 return a;
}
const selectors={
 1:['#momentumList .momentum-card','.momentum-name'],
 2:['#dayTradeList > article','h3'],
 3:['#strongStockList .strong-stock-row','strong'],
 4:['#cost97Results article.cost97-card','h3'],
 5:['#lowBaseResult details.strong-stock-row','summary'],
 6:['#macdPlusList .macdplus-card','.momentum-name'],
};
function mergeRows(scan){
 const values=[scan?.candidates,scan?.top,scan?.top8,scan?.launchTop8,scan?.strengthTop8,
  scan?.safeTop8,scan?.launchCandidates,scan?.strengthCandidates,scan?.safeCandidates,scan?.groups?.A,scan?.groups?.B,scan?.groups?.C,scan?.newborn].flatMap(v=>Array.isArray(v)?v:[]);
 return new Set(values.map(r=>String(r?.code??r?.stock??r?.report?.stock??r?.report?.code??'')).filter(validStockCode));
}
function codeInTitle(text,strategy){
 const values=strategy===2?/^(?:\d+\.\s*)?(\d{4,6})\s+/.exec(text):strategy===6?/^(\d{4,6})\s+/.exec(text):/[（(](\d{4,6})[）)]/.exec(text);
 return values?.[1]||null;
}
export function decorateStockCandidates(strategy,host,scan){
 const spec=selectors[strategy];
 if(!host||!spec)return;
 mountRankingImages(host,strategy,scan);
 const candidates=mergeRows(scan);
 for(const card of host.querySelectorAll(spec[0])){
  if(card.querySelector('[data-stock-jump-v940]'))continue;
  const old=strategy===6?card.querySelector('button[data-macd-stock]'):
   strategy===2||strategy===5?[...card.querySelectorAll('button')].find(b=>['查詢完整個股報告','查詢此股'].includes(b.textContent)):null;
  const code=old?.dataset.macdStock||card.dataset.stockCode||card.dataset.code||codeInTitle(card.querySelector(spec[1])?.textContent.trim()||'',strategy);
  if(!validStockCode(code)||!candidates.has(code))continue;
  const link=createStockDetailLink(host.ownerDocument,code);
  if(old)old.replaceWith(link);else card.append(link);
 }
}
const mounted=new WeakSet();
export function installStockJump(document,window){
 if(mounted.has(document))return;
 const search=document.getElementById('searchButton'),input=document.getElementById('stockInput');
 if(!search||!input)return;
 mounted.add(document);
 const style=document.createElement('link');style.rel='stylesheet';
 style.href=new URL('./stock-jump-v940.css',document.baseURI).href;
 document.head.append(style);
 window.ShitouStockJumpV940=Object.freeze({decorate:decorateStockCandidates,create:code=>createStockDetailLink(document,code)});
 let pending=null;
 const dispatch=()=>{
  if(!pending||search.disabled||typeof window.ShitouWorkspaceV831?.select!=='function')return;
  const code=pending;pending=null;
  window.ShitouWorkspaceV831.select('stock');
  input.value=code;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  search.click();
 };
 const fromUrl=()=>{
  const code=new URL(window.location.href).searchParams.get('stock');
  pending=validStockCode(code)?code:null;
  dispatch();
 };
 new MutationObserver(dispatch).observe(search,{attributes:true,attributeFilter:['disabled']});
 document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const link=event.target?.closest?.('a[data-stock-jump-v940]');
  if(!link)return;
  const code=link.dataset.stockJumpV940,url=stockDetailURL(window.location.href,code);
  if(!url)return;
  event.preventDefault();
  if(window.location.href!==url.href)window.history.pushState(null,'',url);
  pending=code;dispatch();
 });
 window.addEventListener('popstate',fromUrl);
 // The legacy workspace initializes at DOMContentLoaded.
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fromUrl,{once:true});else fromUrl();
}
