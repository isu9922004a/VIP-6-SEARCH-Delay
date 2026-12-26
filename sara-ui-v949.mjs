import {loadVerifiedLiquidity} from './strategy-liquidity-v957.mjs';
import {stockOutlook} from './stock-breakout-ui-v951.mjs?v=V9.61-EDUCATION1';
import {stockBreakout} from './stock-breakout-v951.mjs';
import {dailyVolume} from './daily-volume-v949.mjs';
import {watchSummary} from './breakout-watch-v949.mjs';
import {saraRanking,coverage,gradeTitle} from './sara-ranking-v949.mjs';
import {taipeiLatestScreenDay} from './ai-screen-v942-model.mjs';
import {openPreview} from './strategy-ranking-image-v943.mjs?v=V9.51-VOLUME1';
import {createStockDetailLink} from './stock-jump-v940.mjs';
import {describe} from './pattern-guide-v948.mjs?v=VOLUME1';

export function mountSara(host,e){
 const doc=host.ownerDocument,box=e('div',null,'sara-panel'),title=e('h2','沙拉型態（多）','cs-title');
 title.id='sara-title';
 const status=e('p',null,'cs-status'),content=e('div'),retry=e('button','重新載入');
 status.setAttribute('role','status');retry.type='button';
 box.append(title,status,retry,content);host.append(box);
 let active=false,epoch=0;
 function render(board,data,market){
  status.textContent=board.date+' 盤後｜'+coverage(board);
  const intro=e('p','各級依型態分數選前 20 檔，同分按股票代號排序。S 級優先觀察，分數不代表勝率。','sara-intro');
  const jump=e('div',null,'sara-nav');
  const info=e('details',null,'sara-watch-info'),lookup=e('form'),input=e('input'),button=e('button','查詢'),result=e('p'),progress=e('ul',null,'research-inline');
  progress.hidden=true;
  input.placeholder='輸入股票代號';input.inputMode='numeric';input.maxLength=6;
  input.setAttribute('aria-label','查詢突破風險的股票代號');result.setAttribute('role','status');
  lookup.append(input,button);
  let query=0;
  lookup.onsubmit=async ev=>{
   ev.preventDefault();
   progress.hidden=true;progress.replaceChildren();
   const token=++query,code=input.value.trim(),q=market.rows.find(x=>x.code===code);
   if(!q||!data.rows[code]){
    result.textContent='這個代號沒有同日評分資料。'+stockBreakout(null).title;
    return;
   }
   result.textContent='正在核對盤後突破狀態…';
   const status=await stockOutlook(doc.defaultView,code,board.date,q.close,q.market).catch(()=>stockBreakout(null));
   if(token!==query||!result.isConnected)return;
   result.textContent=code+' '+q.name+'｜單日總成交量 '+dailyVolume(data.rows[code].volumeShares,true)+'。'+status.title+'。'+status.detail;
   const view=await status.loadProgress?.().catch(()=>null);
   if(token!==query||!result.isConnected)return;
   progress.replaceChildren(e('li','型態確認進度'),...(view?.lines??['盤後資料待核對，不判定成敗。']).map(line=>e('li',line)));
   progress.hidden=false;
  };
  info.append(e('summary','查個股風險・判斷方式'),lookup,result,progress,
   e('p','優先看前 20 天高點，沒突破時再看前 5 天。突破日算第一天，連兩天收在上方才算站穩。突破後 3 個交易日內，收盤跌破原高點就標記失敗。'),
   e('p','突破量至少是前 5 天均量的 1.25 倍，股價拉回時最低價接近防守價上方 1% 以內或更低，收盤守住且量比突破日少，才算帶量突破後拉回量縮。'),
   e('p','站穩、帶量突破、拉回量縮，且沒有過熱、放量長上影或力道減弱才列低風險。尚待確認列中風險，突破失敗列高風險。高風險候選另列等待確認，不改原型態分數。隔日開高超過3%先不追；失守原突破價須重新站回。盤中由使用者確認。'));
  content.append(jump,intro,info);
  if(board.waiting?.length){const waiting=e('details');waiting.append(e('summary','等待確認 '+board.waiting.length+' 檔（不列正式候選）'));for(const row of board.waiting)waiting.append(e('p',row.code+' '+row.name+'｜'+row.grade+' 級｜'+row.risk.reasons.join('；')));content.append(waiting);}
  for(const group of board.groups){
   const section=e('section',null,'sara-group'),header=e('div',null,'sara-header');
   const go=e('button',group.grade+' 級 · '+group.rows.length+' 檔');
   go.type='button';go.onclick=()=>section.scrollIntoView({block:'start'});jump.append(go);
   const model={key:'custom-sara',label:'沙拉型態 · '+group.grade+' 級',source:'沙拉型態',date:board.date,
    total:board.total,checked:board.checked,pending:board.total-board.checked,complete:board.complete,
    scope:'各級按型態分數取前 20 檔，同分依股票代號。僅供盤後觀察。',
    rows:group.rows.map(({p,...row})=>{
     const guide=describe('custom-sara',p);
     guide.watch=watchSummary(p);
     guide.why=guide.title+'，成交量是前五天平均的 '+p.ratio+' 倍';
     return {...row,guide};
    })};
   const image=e('button','圖片報告','sara-image');
   image.type='button';image.setAttribute('aria-label',group.grade+' 級圖片報告');
   image.onclick=()=>void openPreview(doc,model,false,()=>active&&section.isConnected,false);
   header.append(e('h3',gradeTitle(group)),image);section.append(header);
   const list=e('ol',null,'cs-results');
   for(const [i,r] of model.rows.entries()){
    const item=e('li'),link=createStockDetailLink(doc,r.code);link.className='sara-row';
    link.replaceChildren(e('span',String(i+1),'sara-rank'),e('strong',r.code+' '+r.name),
     e('b',r.points+' 分'),e('span',r.close.toFixed(2)+' 元'),
     e('span','單日總成交量 '+r.guide.volumeText,'sara-caption sara-volume'),e('span',r.guide.title,'sara-caption'));
    const watch=r.guide.watch;
    link.append(e('span','假突破風險 '+watch.brief,'sara-caption risk-'+watch.level));
    for(const warning of group.rows[i].breakoutReviewV958?.warnings||[])link.append(e('span',warning,'sara-caption risk-mid'));
    const detail=e('details',null,'sara-track');
    detail.append(e('summary','看追蹤紀錄'),e('p','單日總成交量 '+dailyVolume(group.rows[i].p.volumeShares,true)),e('p',watch.detail),e('p','另外留意　'+r.guide.risk));
    item.append(link,detail);list.append(item);
   }
   section.append(group.rows.length?list:e('p','已評分的股票中，這一級沒有符合的個股。'));
   content.append(section);
  }
 }
 async function load(){
  const id=++epoch;
  content.replaceChildren();retry.hidden=true;status.textContent='核對同日收盤資料中…';
  const read=async file=>{
   const response=await fetch(new URL('./data/'+file,import.meta.url),{cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error('尚未發布');
   return response.json();
  };
  try{
   const [data,market]=await Promise.all([read('pattern-v948.json'),read('market/latest.json')]);
   if(id!==epoch)return;
   const date=taipeiLatestScreenDay(market.marketCalendar);
   const admission=await loadVerifiedLiquidity({date,market,readText:async path=>{const response=await fetch(new URL(path,import.meta.url),{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('尚未發布');return response.text();}});
   if(id!==epoch)return;if(!admission)throw Error('同日風險尚未核驗');
   const board=saraRanking(data,market,date,admission);
   if(!board)throw Error('無法核驗');
   render(board,data,market);
  }catch{
   if(id!==epoch)return;
   content.replaceChildren();status.textContent='最新盤後資料尚未核驗，暫不顯示榜單。';retry.hidden=false;
  }
 }
 retry.onclick=load;
 return show=>{
  if(active===show)return;
  active=show;
  if(show)void load();
  else{epoch++;content.replaceChildren();}
 };
}
