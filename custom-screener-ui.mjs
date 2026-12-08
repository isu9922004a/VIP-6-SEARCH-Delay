import {evaluateStrategy, MODES, STRATEGIES} from './custom-screener-strategies.mjs';
import {taipeiLatestScreenDay} from './ai-screen-v942-model.mjs';
import {createStockDetailLink} from './stock-jump-v940.mjs';

// Only these two filters have supported inputs. Keep the research definitions
// separate so a missing source never appears as a zero-hit filter in the UI.
const publishedIds=new Set(['breakout_ma20_ma60','tangled_ma_breakout']);
const publishedStrategies=STRATEGIES.filter(s=>publishedIds.has(s.id)&&s.dataMode===MODES.exact);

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
export function summarize(rows,definition){
 const matches=[],missing={};let incomplete=0;
 for(const row of rows){
  const r=evaluateStrategy(definition.id,row);
  if(r.matched)matches.push({row,...r});
  if(r.missingFields.length){
   incomplete++;
   for(const k of r.missingFields)missing[k]=(missing[k]||0)+1;
  }
 }
 return {matches,incomplete,missing};
}
export function mountCustomScreener(document){
 const anchor=document.querySelector('#workspaceSearchPanel > .momentum-shortcut');
 if(!anchor||document.getElementById('custom-screener'))return;
 const style=document.createElement('link');style.rel='stylesheet';
 style.href=new URL('./custom-screener.css',import.meta.url).href;document.head.append(style);
 const host=document.createElement('details');host.id='custom-screener';anchor.before(host);
 host.dataset.mounted='true';
 const e=(tag,t,cls)=>{const n=document.createElement(tag);if(t)n.textContent=t;if(cls)n.className=cls;return n;};
 const count=n=>fmt.format(n);
 const summary=e('summary',`自訂濾網（${publishedStrategies.length} 策略）`),controls=e('div',null,'cs-controls'),status=e('p','展開後讀取最新盤後封存。','cs-status');
 const pills=e('div',null,'cs-pills'),sort=e('select'),list=e('ul',null,'cs-results'),diagnostics=e('details',null,'cs-diagnostics'),more=e('button','顯示更多');
 pills.setAttribute('role','group');pills.setAttribute('aria-label','自訂策略');status.setAttribute('role','status');
 sort.setAttribute('aria-label','結果排序');more.type='button';more.hidden=true;
 for(const [value,label] of [['changePct','漲幅'],['volumeLots','成交量'],['turnover','成交值']]){
  const option=e('option',label);option.value=value;sort.append(option);
 }
 const retry=e('button','重新載入');retry.hidden=true;retry.type='button';
 controls.append(sort,retry);host.append(summary,pills,controls,status,list,more,diagnostics);
 let data=null,results=null,selected=0,limit=50,loading=false;
 const buttons=publishedStrategies.map((s,i)=>{
  const b=e('button',s.name+' · —');b.type='button';b.disabled=true;
  b.setAttribute('aria-pressed',String(i===0));
  b.addEventListener('click',()=>{selected=i;limit=50;paint();});
  pills.append(b);return b;
 });
 function paint(){
  if(!results)return;
  const {matches,incomplete,missing}=results[selected],def=publishedStrategies[selected];
  buttons.forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===selected));});
  const mode=def.dataMode===MODES.proxy?'｜法人代理':def.dataMode===MODES.missing?'｜缺券商分點':'';
  status.textContent=data.date+' 盤後｜'+count(matches.length)+' 檔命中'+mode+
    (incomplete?'｜'+count(incomplete)+' 檔資料不足，非完整市場結果':'');
  const sorted=[...matches].sort((a,b)=>(b.row[sort.value]??-Infinity)-(a.row[sort.value]??-Infinity)||a.row.code.localeCompare(b.row.code));
  list.replaceChildren(...sorted.slice(0,limit).map(({row,signals,dataMode})=>{
   const li=e('li'),a=createStockDetailLink(document,row.code);
   a.className='cs-row';
   a.replaceChildren(e('strong',row.code+' '+row.name),e('span',count(row.close)+' 元'),
    e('span',(row.changePct>0?'+':'')+count(row.changePct)+'%',row.changePct>0?'cs-up':row.changePct<0?'cs-down':''),
    e('span',count(row.volumeLots)+' 張'),
    e('span',[...signals.filter(x=>['20MA↑','60MA↑','四線多頭排列'].includes(x)),
      ...(signals.includes('外資當日買超')&&signals.includes('投信當日買超')?['土洋同買']:[]),
      ...(dataMode===MODES.proxy?['法人代理']:[])].join(' · '),'cs-tags'));
   li.append(a);return li;
  }));
  if(!matches.length)list.append(e('li',incomplete?'已核對範圍暫無命中。':'目前無符合條件股票。','cs-empty'));
  more.hidden=sorted.length<=limit;
  diagnostics.hidden=!incomplete&&def.dataMode!==MODES.proxy;
  diagnostics.replaceChildren(e('summary',incomplete?'查看缺漏欄位':'法人代理口徑'));
  if(def.dataMode===MODES.proxy)diagnostics.append(e('p','法人代理＝三大法人淨買超張數 ÷ 同期成交張數，並非券商分點集中度。'+
   (data.chipDate!==data.date?' 同日法人資料尚未核驗，不使用較早資料。':'')));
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
   results=publishedStrategies.map(d=>summarize(data.rows,d));
   buttons.forEach((b,i)=>{
    const def=publishedStrategies[i],result=results[i];
    b.disabled=false;b.textContent=def.name+' · '+count(result.matches.length)+(result.incomplete?'*':'');
    if(def.dataMode===MODES.proxy)b.append(e('small','法人代理','cs-badge'));
    if(def.dataMode===MODES.missing)b.append(e('small','缺分點','cs-badge'));
   });
   paint();
  }catch{data=null;status.textContent='最新盤後封存尚未核驗，暫不顯示命中檔數。';retry.hidden=false;}
  finally{loading=false;}
 }
 host.addEventListener('toggle',()=>{if(host.open)load();});
 retry.addEventListener('click',load);sort.addEventListener('change',()=>{limit=50;paint();});
 more.addEventListener('click',()=>{limit+=50;paint();});
 if(host.open)load();
}
