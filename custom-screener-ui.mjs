import {reviewEntry} from './strategy-breakout-review-v958.mjs';
import {loadVerifiedLiquidity,liquidityEntry} from './strategy-liquidity-v957.mjs';
import {evaluateStrategy, MODES, STRATEGIES} from './custom-screener-strategies.mjs';
import {taipeiLatestScreenDay} from './ai-screen-v942-model.mjs';
import {mountSara} from './sara-ui-v949.mjs?v=V9.62-COURSE1';
import {mountRankingImages} from './strategy-ranking-image-v943.mjs';
import {createStockDetailLink} from './stock-jump-v940.mjs';

// Only these two filters have supported inputs. Keep the research definitions
// separate so a missing source never appears as a zero-hit filter in the UI.
const publishedIds=new Map([['custom-breakout-ma','breakout_ma20_ma60'],['custom-tangled-ma','tangled_ma_breakout']]);
const publishedKeys=new Map([...publishedIds].map(([key,id])=>[id,key]));
const publishedStrategies=new Map([...publishedIds].map(([key,id])=>[key,STRATEGIES.find(s=>s.id===id&&s.dataMode===MODES.exact)]));

const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const fields={high3dPrev:'前3日最高價',high5dPrev:'前5日最高價',high20dPrev:'前20日最高價',prevClose:'前一交易日收盤',
 high:'日最高價',close:'收盤',changePct:'漲幅',volumeLots:'成交張數',volMa5:'前5日均量',prevMa5:'昨5MA',prevMa10:'昨10MA',
 ma5:'5MA',ma10:'10MA',ma20:'20MA',ma60:'60MA',prevMa20:'昨20MA',prevMa60:'昨60MA',
 institutionalProxy1d:'同日法人淨買超／成交張數',institutionalProxy5d:'近5日法人淨買超／成交張數',
 trustTop500Verified:'全市場投信買超前 500 核驗',trustBuyRank:'全市場投信買超排名',turnoverRank:'全市場成交值排名',volumeRank:'全市場成交量排名',
 trustConsecutiveBuyDays:'投信連買日數',foreignConsecutiveBuyDays:'外資連買日數',
 top1BrokerBuyRatio1d:'TOP1 券商買超占比',shareCapitalNtd:'實收股本'};
export function verifyScreenerInput(data,market,now=new Date()){
 if(data?.schema!=='CUSTOM_SCREENER_V1'||!/^\d{4}-\d{2}-\d{2}$/.test(data.date)||market?.marketCoverageReady!==true||
    data.date!==market.tradeDateIso||data.date!==taipeiLatestScreenDay(market.marketCalendar,now)||
    !/^[a-f0-9]{64}$/.test(data.snapshotHash)||market.contentSha256!==data.snapshotHash||
    !/^[a-f0-9]{64}$/.test(data.historyManifestHash)||!Array.isArray(data.rows)||!data.rows.length||
    data.rows.length!==data.universe||market.rows?.length!==data.universe)throw Error('同日封存尚未核驗');
 const universe=new Map(market.rows.map(r=>[r.code,r]));
 const seen=new Set();
 for(const row of data.rows){
  const q=universe.get(row.code);
  if(!q||!/^\d{4}$/.test(row.code)||seen.has(row.code)||row.name!==q.name||row.market!==q.market||
     (row.close!==null&&row.close!==q.close))throw Error('股票識別或收盤與來源不符');
  seen.add(row.code);
 }
 return data;
}
export function summarize(rows,definition,admission=null){
 const matches=[],waiting=[],missing={};let incomplete=0;
 for(const row of rows){
  if(admission){
   const g=liquidityEntry(admission,row.code);
   if(!g.pass){if(g.status==='DATA'){incomplete++;missing.liquidityV957=(missing.liquidityV957||0)+1;}continue;}
  }
  const r=evaluateStrategy(definition.id,row);
  if(r.matched){
   const risk=admission&&definition.id==='tangled_ma_breakout'?reviewEntry(admission,row.code,8):{status:'CLEAR'};
   if(risk.status==='WAIT')waiting.push({row,risk});
   else if(risk.status==='DATA'){incomplete++;missing.breakoutReview=(missing.breakoutReview||0)+1;waiting.push({row,risk});}
   else matches.push({row,...r});
  }
  if(r.missingFields.length){
   incomplete++;
   for(const k of r.missingFields)missing[k]=(missing[k]||0)+1;
  }
 }
 return {matches,incomplete,missing,waiting};
}
export function mountCustomScreener(document){
 const anchor=document.querySelector('#workspaceSearchPanel > .momentum-shortcut');
 if(!anchor||document.getElementById('custom-screener'))return;
 const style=document.createElement('link');style.rel='stylesheet';
 style.href=new URL('./custom-screener.css?v=V9.51-VOLUME1',import.meta.url).href;document.head.append(style);
 const host=document.createElement('section');host.id='custom-screener';host.hidden=true;anchor.before(host);
 host.dataset.mounted='true';
 const e=(tag,t,cls)=>{const n=document.createElement(tag);if(t)n.textContent=t;if(cls)n.className=cls;return n;};
 const count=n=>fmt.format(n);
 const title=e('h2',null,'cs-title'),controls=e('div',null,'cs-controls'),status=e('p',null,'cs-status');
 title.id='custom-screener-title';host.setAttribute('aria-labelledby',title.id);
 const sort=e('select'),imageTools=e('div'),list=e('ul',null,'cs-results'),diagnostics=e('details',null,'cs-diagnostics'),more=e('button','顯示更多');
 status.setAttribute('role','status');
 diagnostics.hidden=true;sort.disabled=true;
 sort.setAttribute('aria-label','結果排序');more.type='button';more.hidden=true;
 for(const [value,label] of [['changePct','漲幅'],['volumeLots','成交量'],['turnover','成交值']]){
  const option=e('option',label);option.value=value;sort.append(option);
 }
 const retry=e('button','重新載入');retry.hidden=true;retry.type='button';
 controls.append(sort,retry);host.append(title,controls,status,imageTools,list,more,diagnostics);
 const sara=mountSara(host,e);
 let data=null,admission=null,selected=null,limit=50,loading=false;
 const results=new Map();
 function paint(updateImages=true){
  if(!data||!selected)return;
  if(!results.has(selected.id))results.set(selected.id,summarize(data.rows,selected,admission));
  const {matches,incomplete,missing,waiting}=results.get(selected.id);
  status.textContent=data.date+' 盤後｜'+count(matches.length)+' 檔正式候選｜等待確認 '+count(waiting.length)+' 檔'+
    (incomplete?'｜'+count(incomplete)+' 檔資料不足，非完整市場結果':'');
  const sorted=[...matches].sort((a,b)=>(b.row[sort.value]??-Infinity)-(a.row[sort.value]??-Infinity)||a.row.code.localeCompare(b.row.code));
  if(updateImages){
   const rankingNotice='依'+sort.selectedOptions[0].textContent+'排序｜非買進保證；待核對資料不列入排名。';
   mountRankingImages(imageTools,publishedKeys.get(selected.id),{
    date:data.date,total:data.universe,verified:data.universe-incomplete,unavailable:incomplete,
    complete:incomplete===0,rankingNotice,rows:sorted.map(({row,signals})=>({...row,signals})),
   },{archive:true});
  }
  list.replaceChildren(...sorted.slice(0,limit).map(({row,signals})=>{
   const li=e('li'),a=createStockDetailLink(document,row.code);
   a.className='cs-row';
   a.replaceChildren(e('strong',row.code+' '+row.name),e('span',count(row.close)+' 元'),
    e('span',(row.changePct>0?'+':'')+count(row.changePct)+'%',row.changePct>0?'cs-up':row.changePct<0?'cs-down':''),
    e('span',count(row.volumeLots)+' 張'),
    e('span',[...signals.filter(x=>['20MA↑','收盤高於60MA','均線糾結突破'].includes(x))].join(' · '),'cs-tags'));
   li.append(a);return li;
  }));
  if(!matches.length)list.append(e('li',incomplete?'已核對範圍暫無命中。':'目前無符合條件股票。','cs-empty'));
  if(waiting.length){list.append(e('li','等待確認（不列正式候選）','cs-empty'));for(const {row,risk} of waiting)list.append(e('li',row.code+' '+row.name+'｜'+risk.reasons.join('；')));}
  if(selected.id==='tangled_ma_breakout')list.append(e('li','隔日開高超過3%先不追；開盤失守原突破價先等重新站回。盤中資料須人工確認。','cs-empty'));
  more.hidden=sorted.length<=limit;
  diagnostics.hidden=!incomplete;
  diagnostics.replaceChildren(e('summary','查看缺漏欄位'));
  for(const [k,n] of Object.entries(missing))diagnostics.append(e('p',(fields[k]??k)+'：'+count(n)+' 檔無法核對'));
 }
 async function load(){
  if(loading||data)return;
  loading=true;retry.hidden=true;status.textContent='讀取盤後封存…';
  const read=async path=>{
   const r=await fetch(new URL(path,import.meta.url),{cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error('尚未發布');return r.json();
  };
  try{
   const [candidate,market]=await Promise.all([read('./data/custom-screener/latest.json'),read('./data/market/latest.json')]);
   data=verifyScreenerInput(candidate,market);
   const readText=async path=>{const r=await fetch(new URL(path,import.meta.url),{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('尚未發布');return r.text();};
   admission=await loadVerifiedLiquidity({date:data.date,readText,market});
   if(!admission||admission.historyManifestHash!==data.historyManifestHash)throw Error('同日流動性來源尚未核驗');
   sort.disabled=false;
   paint();
  }catch{data=null;status.textContent='最新盤後封存尚未核驗，暫不顯示命中檔數。';retry.hidden=false;}
  finally{loading=false;}
 }
 function sync(){
  const {workspaceV831,workspaceFilterV831}=document.body.dataset;
  const next=workspaceV831==='filters'?(publishedStrategies.get(workspaceFilterV831)??null):null;
  const showSara=workspaceV831==='filters'&&workspaceFilterV831==='custom-sara';
  host.hidden=!next&&!showSara;
  host.classList.toggle('show-sara',showSara);
  host.setAttribute('aria-labelledby',showSara?'sara-title':'custom-screener-title');
  sara(showSara);
  if(next===selected)return;
  selected=next;
  if(!selected)return;
  title.textContent=selected.name+'（多）';limit=50;
  if(data)paint();else load();
 }
 new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['data-workspace-v831','data-workspace-filter-v831']});
 retry.addEventListener('click',load);sort.addEventListener('change',()=>{limit=50;paint();});
 more.addEventListener('click',()=>{limit+=50;paint(false);});
 sync();
}
