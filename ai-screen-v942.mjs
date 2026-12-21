import {mountRankingImages, openPreview, rankingModels} from './strategy-ranking-image-v943.mjs?v=PREVIEW-CONTRAST1';
import { ScreenScan, QUOTAS, TRACKS, STRATEGY_NAMES, SOURCE_REASONS, DIAG_REASONS, FACTORS,
  taipeiLatestScreenDay } from './ai-screen-v942-model.mjs';

const $ = id => document.getElementById(id);
const status = $('ai-status'), query = $('ai-query'), stop = $('ai-stop'), rescan = $('ai-rescan');
const topImage = $('ai-top8-image');
const fmt = new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const number = n=>fmt.format(n);
const signed = n=>(n>0?'+':'')+number(n);
const screenData = new URL('./data/ai-screen/latest.json',import.meta.url);
let request = null;
let cached = null;
let topModel = null;
const stepNames=['封存上市櫃普通股','通過 1 億均額','完成日 K／籌碼核對','入選觀察'];
function el(tag,text='',className=''){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text)node.textContent=text;
  return node;
}
function setStatus(message,state=''){status.textContent=message;status.dataset.state=state;}
function active(value){query.disabled=value;rescan.disabled=value;stop.disabled=!value;}
function layout(result,data) {
  const funnel=$('ai-funnel'), reasons=$('ai-reasons'), cards=$('ai-cards');
  funnel.replaceChildren(...result.funnel.map((value,i)=>{
    const node=el('li');node.append(el('span',stepNames[i]),el('strong',number(value)));return node;
  }));
  const t=data.coverage?.TWSE,o=data.coverage?.TPEX, coverage=[
    '本次掃描 '+number(result.funnel[0])+' 檔；完成評分 '+number(result.funnel[2])+' 檔；通過型態且達 65 分 '+number(result.highScores)+' 檔。'
  ];
  if(t&&o) coverage.push('上市 '+number(t.scored)+'／'+number(t.universe)+'、上櫃 '+number(o.scored)+'／'+number(o.universe)+' 檔完成評分。');
  if(o?.trade>0) coverage.push('上櫃 '+number(o.trade)+' 檔缺近 5 日正式成交值，不用估算值補入排行。');
  $('ai-coverage').textContent=coverage.join(' ');
  const terms={...SOURCE_REASONS,...DIAG_REASONS};
  reasons.replaceChildren(...Object.entries(terms).flatMap(([key,label])=>[el('dt',label),el('dd',number(result.reasons[key]))]));
  cards.replaceChildren(...result.candidates.map(card));
  if(!result.candidates.length) cards.append(el('p',result.signal==='unknown'?'大盤燈號尚未核驗，候選名單暫不發布。':'目前沒有符合條件的觀察標的。','empty'));
  $('ai-diagnostics').hidden=false;$('ai-results').hidden=false;
  const expected=taipeiLatestScreenDay(data.calendar);
  const stale=expected&&expected>result.date;
  const calendarUnknown=!expected;
  if(result.signal!=='unknown') {
    const [model]=rankingModels('ai',result);
    if(model?.rows.length) {
      if(stale||calendarUnknown) {
        model.label='AI 篩選｜前次封存';
        model.scope='此圖為 '+result.date+' 盤後封存；'+(calendarUnknown?'最新官方交易日未核驗。':expected+' 最新資料尚待核驗。');
      }
      topModel=model;
      topImage.disabled=false;
    }
    if(!stale&&!calendarUnknown)mountRankingImages(cards,'ai',result);
  }
  const partial=result.reasons.trade+result.reasons.ohlcv+result.reasons.chips;
  setStatus(result.date+' 盤後｜'+QUOTAS[result.signal].name+
    (calendarUnknown?'｜最新官方交易日未核驗，目前顯示有日期的封存':stale?'｜'+expected+' 最新資料待核驗，目前顯示前次封存':'')+
    (partial?'｜'+number(partial)+' 檔資料未齊':''),stale||calendarUnknown||partial?'warning':'ready');
}
function card(r){
  const article=el('article','','card'), top=el('div','','heading');
  top.append(el('h3',r.rank+'｜'+r.code+' '+r.name),el('strong',r.score+' 分','score'));
  const tags=el('div','','tags');
  tags.append(el('span',TRACKS[r.track],'tag '+r.track));
  for(let i=0;i<STRATEGY_NAMES.length;i++)if(r.strategyMask&(1<<i))tags.append(el('span',STRATEGY_NAMES[i],'tag'));
  for(const flag of r.flags)tags.append(el('span',flag.label+' −'+flag.points,'tag risk'));
  if(r.chipLots||r.streak){
    const direction=r.streak>0?'連買 '+r.streak+' 日｜':r.streak<0?'連賣 '+Math.abs(r.streak)+' 日｜':'';
    tags.append(el('span','三大法人 '+direction+'5 日 '+signed(r.chipLots)+' 張','tag '+(r.chipLots>0?'up':r.chipLots<0?'down':'')));
  }
  const metrics=el('div','','subs');
  const max=[30,25,25,20];
  FACTORS.forEach((v,i)=>{const node=el('span',v);node.append(el('strong',r.sub[i]+'/'+max[i]));metrics.append(node);});
  const link=el('a','查看個股詳情','stock-jump');
  link.href='./index.html?stock='+encodeURIComponent(r.code);
  link.setAttribute('aria-label','查看 '+r.code+' '+r.name+' 個股詳情');
  article.append(top,tags,metrics,el('p','收盤 '+number(r.close)+' 元｜量比 '+number(r.volumeRatio)+' 倍｜日均成交 '+number(r.avgAmount/1e8)+' 億元'),link);
  return article;
}
const pause=()=>new Promise(r=>setTimeout(r,0));
async function scan(force=false) {
  if(request)return;
  const own=new AbortController(); request=own;
  const timer=setTimeout(()=>own.abort('timeout'),12000);
  topModel=null;topImage.disabled=true;
  $('ai-diagnostics').hidden=true;$('ai-results').hidden=true;
  active(true);setStatus('正在讀取盤後封存…');
  try{
    const data=!force&&cached?cached:await (async()=>{
      const response=await fetch(screenData,{cache:force?'reload':'no-store',credentials:'same-origin',signal:own.signal});
      if(!response.ok)throw Error('最新盤後掃描檔尚未發布');
      return response.json();
    })();
    clearTimeout(timer);
    if(own.signal.aborted||request!==own)return;
    const task=new ScreenScan(data);cached=data;
    do{
      setStatus(`盤後核對 ${number(task.at)}/${number(task.rows.length)} 檔…`);
      await pause();
      if(own.signal.aborted||request!==own)return;
    }while(!task.next());
    layout(task.result(),data);
  }catch(error){
    if(request===own)setStatus(own.signal.aborted?'盤後檔讀取逾時，請稍後重新掃描。':'盤後篩選尚未就緒：'+error.message,'warning');
  }finally{
    clearTimeout(timer);
    if(request===own){request=null;active(false);}
  }
}
topImage.addEventListener('click',()=>{
  const model=topModel;
  if(model)void openPreview(document,model,true,()=>topModel===model,false);
});
query.addEventListener('click',()=>scan());
rescan.addEventListener('click',()=>scan(true));
stop.addEventListener('click',()=>{
  if(!request)return;
  const current=request;request=null;current.abort();
  active(false);setStatus('已停止。可重新掃描。');
});
