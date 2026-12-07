import {fields,parseTable,filterStocks,turnover,officialShares} from './star-sniper-model.mjs';
import {capRegistry} from './chips-sector-cap-v935.mjs';
const $=id=>document.getElementById(id),set=(id,text)=>{$(id).textContent=text};
const fmt=n=>n.toLocaleString('zh-TW'), sign=n=>(n>0?'+':'')+fmt(n);
const thaiDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function line(id,text,link){
 const item=document.createElement('li');
 if(link){const a=document.createElement('a');a.href='./index.html?stock='+link;a.textContent=link;item.append(a,' ');}
 item.append(document.createTextNode(text));$(id).append(item);
}
$('table').placeholder=fields.join('　');
$('template').onclick=()=>{if(!$('table').value.trim())$('table').value=fields.join('\t')+'\n';$('table').focus();};
$('scan').addEventListener('submit',e=>{
 e.preventDefault();$('rank').replaceChildren();$('rejected').replaceChildren();
 try{
  const date=$('date').value;if(!date||date>thaiDate())throw Error('資料日期不能晚於台北今天。請只貼已完成交易日的盤後資料。');
  const r=filterStocks(parseTable($('table').value),Number($('hedge').value));
  set('scan-status',date+'｜自行貼入，未核驗來源｜通過 '+r.total+' 檔 · 淘汰 '+r.eliminated.length+' 檔 · 缺資料剔除 '+r.incomplete.length+' 檔'+(r.total?'':'｜沒有合格標的'));
  r.top.forEach(s=>line('rank',s.name+'｜'+s.score+' 分。集中度 '+sign(s.concentration)+'%、家數差 '+sign(s.brokerDiff)+'；投信 '+sign(s.trust)+'、外資 '+sign(s.foreign)+'（原表單位）。漲跌 '+sign(s.change)+'%。',s.code));
  r.eliminated.forEach(s=>line('rejected',s.code+' '+s.name+'：'+s.reasons.join('；')+'。'));
  r.incomplete.forEach(s=>line('rejected',s.code+' '+s.name+'：資料缺漏（'+s.missing.join('、')+'），已剔除。'));
 }catch(error){set('scan-status',error.message);}
});
const resetCalc=()=>set('turnout','');
$('calc').addEventListener('input',resetCalc);
$('calc').addEventListener('submit',e=>{
 e.preventDefault();
 const r=turnover($('volume').value,$('shares').value,$('vunit').value,$('sunit').value);
 set('turnout',r?'成交 '+fmt(r.v)+' 股 ÷ 發行 '+fmt(r.s)+' 股 = '+r.pct.toFixed(6)+'%｜'+r.level:'股數必須有效，發行量必須大於零；不以缺值計算。');
});
let check;
$('stock').addEventListener('input',()=>{check?.abort();});
async function json(url,signal){
 const r=await fetch(url,{signal,cache:'no-store'});if(!r.ok)throw Error('資料未取得');return r.json();
}
$('lookup').addEventListener('submit',async e=>{
 e.preventDefault(); check?.abort(); const controller=check=new AbortController();
 const {signal}=controller;const timeout=setTimeout(()=>controller.abort(),12000);
 const code=$('stock').value;
 resetCalc();$('volume').value='';$('shares').value='';
 set('lookup-status','讀取盤後資料…');
 let volumeFound=false;
 try{
  const market=await json('./data/market/latest.json',signal),date=market.tradeDate;
  const stock=market.rows.find(x=>x.code===code&&x.quoteDate===date&&x.volumeUnit==='shares'&&/^(TWSE|TPEX)_.*(?:STOCK_DAY|OFFICIAL)/.test(x.volumeSource??'')&&Number.isSafeInteger(x.volume)&&x.volume>=0);
  if(!stock)throw Error('最新封存沒有可核對的成交股數。');
  if(check!==controller||$('stock').value!==code)return;
  volumeFound=true;$('volume').value=stock.volume;$('vunit').value='shares';
  set('lookup-status',stock.name+'｜封存 '+market.tradeDateIso+'：已取得成交量，正在核對同日已發行普通股數。');
  const count=officialShares(await json(capRegistry[stock.market].url,signal),stock,date);
  if(check!==controller||$('stock').value!==code)return;
  if(!count)throw Error('沒有同日核驗的已發行普通股數。');
  $('shares').value=count;$('sunit').value='shares';
  set('lookup-status',stock.name+'｜'+market.tradeDateIso+'：成交量來自站內盤後封存；股數由'+(stock.market==='TWSE'?'證交所':'櫃買中心')+'同日公開表核對。');
  $('calc').requestSubmit();
 }catch(error){
  if(check===controller&&$('stock').value===code)set('lookup-status',volumeFound?'已帶入 '+code+' 的封存成交量；同日發行股數未能核驗。請查官方資料後手動補上，不會直接當成 0。':'找不到可核對的盤後成交量，可手動輸入成交量及發行股數。');
 }finally{clearTimeout(timeout);}
});
