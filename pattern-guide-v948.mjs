import {dailyVolume} from './daily-volume-v949.mjs';
import {watchSummary} from './breakout-watch-v949.mjs';
// Read-only explanations for verified ranks. Never use yesterday's score on today's list.
const momentum=['下跌力道減弱，剛轉為上漲','上漲力道比昨天強','上漲力道沒有繼續變強','下跌力道連兩天減弱','下跌力道比昨天弱','下跌力道還沒減弱'];
const factors=['近期走勢','均線靠攏','明天平盤時的均線','收盤表現','成交量','漲跌力道','上方空間'];
const weights=[20,15,15,15,10,10,15];
const reason={
 1:'原策略挑出有機會開始走強的股票',2:'通過成交量、價格波動和風險檢查',
 3:'近期走勢符合強勢股條件',4:'股價符合主力成本線附近的篩選條件',
 5:'成交量放大，收盤站上 20 天平均價',6:'符合原策略的趨勢和力道條件',
 short:'高檔回落或短線轉弱，列入空方觀察',ai:'系統依走勢、成交量、位置和籌碼選出',
 'custom-breakout-ma':'放量上漲，收盤從季線下方站到上方',
 'custom-tangled-ma':'均線原本靠得近，今天放量站上短中期均線'
};
const money=v=>Number(v.toFixed(2))+' 元';
const pending='資料還沒核對完，先不評分';
// Higher scores alone never qualify for S. Use the same gates for web, PNG and Telegram.
export function validPattern(p,close){
 return p?.close===close&&Number.isFinite(close)&&close>0&&
  Number.isFinite(p.high)&&p.high>0&&Number.isFinite(p.high20)&&p.high20>=p.high&&
  p.newHigh===(p.close>p.high20)&&p.through===(p.close>p.high)&&
  (p.room===null?close>=p.high20:Number.isFinite(p.room)&&p.room>=0&&close<p.high20)&&
  Array.isArray(p.parts)&&p.parts.length===weights.length&&
  p.parts.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=weights[i])&&
  [0,5,10].includes(p.penalty)&&p.score===Math.max(0,p.parts.reduce((a,b)=>a+b,0)-p.penalty)&&
  Array.isArray(p.favorable)&&Number.isInteger(p.momentum)&&p.momentum>=0&&p.momentum<momentum.length&&
  ['failed','hot','wick','weakening','expands','retest','heldBreak','cross'].every(k=>typeof p[k]==='boolean');
}
export function gradePattern(p){
 const {score}=p;
 if(score<90)return {grade:score>=80?'A':score>=70?'B':score>=55?'C':'D'};
 const block=p.failed?'收盤沒站上前高':p.wick?'放量後從高點回落':p.hot?'短線漲得太快':
  !p.expands?'均線還沒靠攏後向上分開':p.parts[2]!==15?'三條均線還沒全數看升':
  p.parts[4]!==10?'上漲時量能不夠':p.momentum>1?'上漲力道還沒轉強':
  !(p.through||p.heldBreak||p.retest)||p.parts[3]<12?'突破或回測後收盤不夠強':
  !(p.room>=3||(p.newHigh&&p.parts[6]===15))?'上方空間或突破條件不足':'';
 return block?{grade:'A',block}:{grade:'S'};
}
export function describe(key,p,row={}){
 const short=key==='short';
 const metric=i=>row.cells?.[i]?.[1]&&row.cells[i][1]!=='—'?row.cells[i][1]:null;
 const why=({
  1:metric(1)&&'原策略的發動分數為 '+metric(1)+'，符合主升條件',
  2:metric(1)&&'通過風險檢查，明天觀察價為 '+metric(1),
  3:metric(0)&&'強勢股條件符合程度為 '+metric(0),
  4:metric(2)&&'收盤價與主力成本參考線相距 '+metric(2),
  5:metric(1)&&'成交量放大，收盤站上 20 天均價 '+metric(1),
  6:metric(1)&&'走勢符合條件，成交量比值為 '+metric(1),
  'custom-breakout-ma':metric(3)&&'放量上漲，站上 60 天均價 '+metric(3),
  'custom-tangled-ma':metric(1)&&'站上三條均線，成交量是前五天平均的 '+metric(1),
  short:metric(3)&&'走勢轉弱，從高點回落的上影占當天振幅 '+metric(3)
 })[key]||reason[key];
 if(!p)return {title:pending,why,risk:'缺少同日完整走勢，無法判斷風險',next:'等資料補齊後再看，別只看排名',lines:[]};
 const strength=momentum[p.momentum],volumeText=dailyVolume(p.volumeShares);
 const title=short?(p.pressure?'靠近高點後賣壓增加':'短線轉弱'):
  p.failed?'碰到前高，收盤沒站上':p.newHigh?'收盤突破前 20 天高點':p.through?'收盤超過前五天高點':p.heldBreak?'回測舊高後守住':p.retest?'回到短期均價附近後拉回來':
  p.expands?'均線靠攏後往上分開':p.cross?'短期均價有機會往上交叉':strength;
 const {grade,block}=gradePattern(p);
 const risk=short?(p.nearLow?'接近前五天低點，留意反彈':p.close<p.low?'已跌破近期低點，隔天仍可能反彈':'如果再站回短期均價，跌勢可能減弱'):
  block?'未列 S 級，'+block:p.failed?'盤中碰到前高，收盤又退回來':p.wick?'放量後從高點回落，賣壓偏大':
  p.hot?(p.weakening?'價格偏高，力道又轉弱':'短線漲得快，追高容易遇到回落'):
  p.room===null?'近二十天沒有更高的參考價，目標難估':
  p.room<2?'距上方最近的舊高只剩 '+p.room+'%':p.weakening?'力道比昨天弱，留意回落':'隔天若開高又回落，今天的走勢可能改變';
 const next=short?'看能否站回 5 天平均價 '+money(p.ma5):
  p.newHigh?'看收盤能否守住前 20 天高點 '+money(p.high20):
  p.through?'看能否守住突破前的高點 '+money(p.high):
  p.failed?'看能否重新站上前高 '+money(p.high):
  '看能否'+(p.close>=p.ma5?'守住':'站回')+' 5 天平均價 '+money(p.ma5);

 const lines=[
  '近 10 天有 '+p.held+' 天收在 5 天平均價或以上'+(p.relative===null?'':'，十天漲幅比大盤'+(p.relative>=0?'多':'少')+Math.abs(p.relative)+' 個百分點'),
  p.expands?'三條均線原本靠得近，今天往上分開':p.days?'昨天以前，三條均線連續 '+p.days+' 天靠攏':p.tight?'昨天三條均線靠得近':'昨天三條均線仍有距離',
  '假設明天收盤價不變，'+(p.favorable.length?p.favorable.join('、')+' 天均價會上升':'三條均價都不會上升')+(p.cross?'，5 天均價會超過 10 天均價':''),
  '前五天最高 '+money(p.high)+'，最低 '+money(p.low)+'。單日總成交量 '+volumeText+'，是前五天平均的 '+p.ratio+' 倍',
  '從日線看，'+strength+'。收盤比 20 天平均價'+(p.gap>=0?'高':'低')+Math.abs(p.gap)+'%'+(p.wide?'，也碰到或超過正在擴大的布林上緣':''),
  p.newHigh?'收盤突破前 20 天高點 '+money(p.high20)+(short?'':'，改看突破品質，得 '+p.parts[6]+'/15 分。目標價仍難估'):
  p.room===null?'收盤剛好碰到前 20 天高點，還沒突破':'前二十天中最近的上方高點比收盤高 '+p.room+'%'
 ];
 return {title,why,risk,next,lines,volumeText,watch:short?null:watchSummary(p),breakout:p.through,caution:(!short&&!!p.watch?.failed)||p.failed||p.wick||p.hot||p.weakening,score:short?undefined:p.score,grade:short?'':grade,
  breakdown:short?'':p.parts.map((v,i)=>(i===6&&p.newHigh?'突破品質':factors[i])+' '+v+'/'+weights[i]).join(' · ')+(p.penalty?' · 過熱或高檔回落扣 '+p.penalty+' 分':'')};
}
let current;
async function read(date){
 if(!current||current.date!==date){
  const url=new URL('./data/pattern-v948.json',import.meta.url);
  url.searchParams.set('date',date);
  const promise=fetch(url,{cache:'no-cache',signal:AbortSignal.timeout(6500)}).then(async res=>{
   if(!res.ok)throw Error();
   const data=await res.json();
   if(data.version!==948||data.revision!==2||data.date!==date||!data.rows||!data.blocked)throw Error();
   return data;
  });
  current={date,promise};
  promise.catch(()=>{if(current?.promise===promise)current=null;});
 }
 return current.promise;
}
export async function enrich(model){
 try{
  for(const r of model.rows)delete r.guide;
  const data=await read(model.date);
  for(const r of model.rows){
   const p=data.rows[r.code];
   if(validPattern(p,r.close))r.guide=describe(model.key,p,r);
  }
  for(const r of model.watch||[])r.block=data.blocked[r.code]||null;
 }catch{ /* Original rank and export remain usable when the daily supplement is pending. */ }
}
export const watchText=r=>r.block||'未通過最後的價格與風險檢查，原因待核對';
export const scoreText=g=>Number.isFinite(g.score)?'型態 '+g.score+' 分 · '+g.grade+' 級'+(g.grade==='S'?' 優先觀察':''):'';
const notice='用收盤後的資料整理。分數只看走勢，不代表勝率。明天開盤後仍要自己確認。';
export function mountGuide(parent,models,select,preview){
 const doc=parent.ownerDocument;
 function el(tag,text,cls){
  const v=doc.createElement(tag);
  if(text)v.textContent=text;
  if(cls)v.className=cls;
  return v;
 }
 if(!doc.getElementById('pattern-style948')){
  const style=el('style');style.id='pattern-style948';
  style.textContent=`
  .pattern948{margin:8px 0;min-width:0;max-width:100%;font-size:15px;line-height:1.65;overflow-wrap:anywhere;text-align:left}
  .pattern948 summary{cursor:pointer;min-height:44px;padding:10px 2px;box-sizing:border-box;font-weight:700}
  .pattern948 .read948{border:1px solid #cbdce5;border-radius:14px;background:#fff;color:#173247;padding:14px;margin:10px 0;box-shadow:0 3px 10px #22485f08}
  .pattern948 .read948 :is(p,summary,strong,small){color:inherit!important;font-size:inherit!important;line-height:1.65!important;margin:4px 0!important;text-wrap:pretty}
  .pattern948 .read948 .warn948{color:#914709!important}
  .pattern948 .read948 .score948{color:#006859!important;font-weight:700}
  .pattern948 .read948 small{display:block;font-size:14px!important}
  .pattern948 select,.pattern948 button{min-height:44px;max-width:100%;margin:5px 6px 5px 0}
  .pattern948 .read948 details{background:transparent!important;padding:0!important;border:0!important}
  html[data-site-theme=original] .pattern948 .read948{background:#152438;color:#e7eef8;border-color:#384d66}
  html[data-site-theme=original] .pattern948 .read948 .warn948{color:#ffd39a!important}
  html[data-site-theme=original] .pattern948 .read948 .score948{color:#86dfcc!important}`;
  doc.head.append(style);
 }
 const box=el('details',null,'pattern948'),body=el('div');
 box.append(el('summary','新手看盤｜為什麼入選？明天看什麼？'),body);
 parent.prepend(box);
 let epoch=0;
 async function paint(){
  if(!box.open)return;
  const token=++epoch,model=models[Number(select.value)||0],watch=model.watch||[];
  body.replaceChildren(el('p','正在核對 '+model.date+' 收盤資料…'));
  await enrich(model);
  if(token!==epoch||!box.isConnected)return;
  body.replaceChildren(el('p',model.date+' · '+model.label+'｜'+(model.key==='short'?'只看收盤後的弱勢訊號，隔天仍可能反彈。':notice)));
  if(model.key!=='short'&&model.rows.length){
   const legend=el('details',null,'read948');
   legend.append(el('summary','石頭少爺的型態等級怎麼看？'),
    el('p','S 級優先觀察，需達 90 分，均線靠攏後向上分開、假設收平三條均線都會上升，且量能和上漲力道配合。'),
    el('p','還要突破或回測後收得強、沒有過熱或放量長上影，距上方舊高至少 3%，或創 20 天新高且突破品質滿分。'),
    el('p','收盤高於前 20 天最高價得 5 分，放量上漲且收在當天振幅上方三成再得 5 分，力道轉強且沒有過熱再得 5 分。這 15 分取代上方空間分。'),
    el('p','A 級 80 分以上但未達 S 級條件，B 級 70～79，C 級 55～69，D 級 54 以下。等級只供盤後觀察。'));
   body.append(legend);
  }
  if(!model.rows.length)body.append(el('p',model.complete?'今天沒有股票通過全部條件。':'已核對的股票裡暫時沒有符合的。'));
  if(watch.length){
   body.append(el('strong','只供觀察，沒有進正式榜單'));
   for(const r of watch)body.append(el('p',r.code+' '+r.name+'｜'+watchText(r),'read948'));
  }
  const sort=el('select'),list=el('div'),more=el('button','再看 8 檔','copy-btn');
  more.type='button';sort.setAttribute('aria-label','新手看盤排序');
  for(const name of ['照原榜順序','型態分數由高到低','只看收盤突破前高','只看需要留意的回落','只看 S 級優先觀察']){
   sort.append(el('option',name));
  }
  if(model.key!=='short'&&model.rows.length)body.append(sort);
  body.append(list,more);
  let limit=8;
  function render(){
   let rows=model.rows.map((r,i)=>({r,i,g:r.guide||describe(model.key,null,r)}));
   if(sort.selectedIndex===1)rows.sort((a,b)=>(b.g.score??-1)-(a.g.score??-1));
   if(sort.selectedIndex===4)rows=rows.filter(x=>x.g.grade==='S');
   else if(sort.selectedIndex>=2)rows=rows.filter(x=>sort.selectedIndex===2?x.g.breakout:x.g.caution);
   list.replaceChildren();
   if(!rows.length&&model.rows.length)list.append(el('p','已評分的股票中沒有符合這個條件的。'));
   for(const {r,i,g} of rows.slice(0,limit)){
    const card=el('div',null,'read948');
    card.append(el('strong',r.code+' '+r.name+' · '+money(r.close)),el('p',g.title,'score948'),...(scoreText(g)?[el('small',scoreText(g))]:[]),
      ...(g.volumeText?[el('p','單日總成交量　'+g.volumeText)]:[]),el('p','入選原因　'+g.why),...(g.watch?[el('p','假突破風險　'+g.watch.detail,g.watch.level==='high'?'warn948':'')]:[]),el('p','要小心　'+g.risk,'warn948'),el('p','明天　'+g.next));
    if(g.lines.length){
     const detail=el('details');
     detail.append(el('summary','看懂每一項數字'),...g.lines.map(t=>el('p',t)));
     if(g.breakdown)detail.append(el('small',g.breakdown));
     card.append(detail);
    }
    const png=el('button','看這檔的白話圖卡','copy-btn');png.type='button';
    png.onclick=()=>preview({...model,rows:[r],single:true,rank:i+1,watch:[]});
    card.append(png);list.append(card);
   }
   more.hidden=limit>=rows.length;
  }
  sort.onchange=()=>{limit=8;render();};more.onclick=()=>{limit+=8;render();};render();
 }
 box.ontoggle=paint;select.addEventListener('change',paint);
}
