import {saraRanking,coverage,gradeTitle} from './sara-ranking-v949.mjs';
import {taipeiLatestScreenDay} from './ai-screen-v942-model.mjs';
import {openPreview} from './strategy-ranking-image-v943.mjs?v=V9.49';
import {createStockDetailLink} from './stock-jump-v940.mjs';
import {describe} from './pattern-guide-v948.mjs';

export function mountSara(host,e){
 const doc=host.ownerDocument,box=e('div',null,'sara-panel'),title=e('h2','沙拉型態','cs-title');
 title.id='sara-title';
 const status=e('p',null,'cs-status'),content=e('div'),retry=e('button','重新載入');
 status.setAttribute('role','status');retry.type='button';
 box.append(title,status,retry,content);host.append(box);
 let active=false,epoch=0;
 function render(board){
  status.textContent=board.date+' 盤後｜'+coverage(board);
  const intro=e('p','各級依型態分數選前 20 檔，同分按股票代號排序。S 級優先觀察，分數不代表勝率。','sara-intro');
  const jump=e('div',null,'sara-nav');
  content.append(jump,intro);
  for(const group of board.groups){
   const section=e('section',null,'sara-group'),header=e('div',null,'sara-header');
   const go=e('button',group.grade+' 級 · '+group.rows.length+' 檔');
   go.type='button';go.onclick=()=>section.scrollIntoView({block:'start'});jump.append(go);
   const model={key:'custom-sara',label:'沙拉型態 · '+group.grade+' 級',source:'沙拉型態',date:board.date,
    total:board.total,checked:board.checked,pending:board.total-board.checked,complete:board.complete,
    scope:'各級按型態分數取前 20 檔，同分依股票代號。僅供盤後觀察。',
    rows:group.rows.map(({p,...row})=>{
     const guide=describe('custom-sara',p);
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
     e('b',r.points+' 分'),e('span',r.close.toFixed(2)+' 元'),e('span',r.guide.title,'sara-caption'));
    item.append(link);list.append(item);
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
   const board=saraRanking(data,market,taipeiLatestScreenDay(market.marketCalendar));
   if(!board)throw Error('無法核驗');
   render(board);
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
