
// V9.47 Strategy 7/8 add-on. Leaves the existing Worker methods, authorization and schedules in place.
const ShitouTg8 = (()=>{
// Pure post-close conditions. Missing inputs are distinct from a failed threshold.
const MODES=Object.freeze({exact:'exact',proxy:'proxy_institutional',missing:'missing_broker_data'});
const num=Number.isFinite;
const gate=(label,keys,check)=>({label,keys,check});
const above=(k,n,label)=>gate(label,[k],s=>s[k]>n);
const up=(k,p,label)=>gate(label,[k,p],s=>s[k]>s[p]);
const high=n=>gate('近'+n+'日新高',['high','high'+n+'dPrev'],s=>s.high>=s['high'+n+'dPrev']);
const rank=(k,n,label)=>gate(label,[k],s=>s[k]>=1&&s[k]<=n);
const cross=gate('收盤由季線下站上季線',['close','ma60','prevClose','prevMa60'],s=>s.close>s.ma60&&s.prevClose<s.prevMa60);
const liquid=gate('成交量逾前5日均量2倍',['volumeLots','volMa5'],s=>s.volMa5>0&&s.volumeLots>2*s.volMa5);
const trustRank=gate('投信買超前500',['trustTop500Verified'],s=>s.trustTop500Verified===1);
const foreign=above('foreignConsecutiveBuyDays',0,'外資當日買超');
const trust=above('trustConsecutiveBuyDays',0,'投信當日買超');
const ma20=up('ma20','prevMa20','20MA↑');
const tangledKeys=['prevMa5','prevMa10','prevMa20','ma5','ma10','ma20','close','changePct'];
function isMaTangledBreakout(s,tolerance=.035){
 if(!num(tolerance)||tolerance<0||!tangledKeys.every(k=>num(s[k])))return false;
 const prior=[s.prevMa5,s.prevMa10,s.prevMa20],min=Math.min(...prior);
 return min>0&&(Math.max(...prior)-min)/min<=tolerance+Number.EPSILON &&
   s.close>Math.max(s.ma5,s.ma10,s.ma20)&&s.changePct>3;
}
const cp=(n)=>above('changePct',n,'漲幅逾'+n+'%');
const v=(n)=>above('volumeLots',n,'成交量逾'+n+'張');
const make=(id,name,gates,chip=null)=>Object.freeze({id,name,gates:Object.freeze(gates),chip,dataMode:chip?.broker?MODES.missing:chip?MODES.proxy:MODES.exact});
const STRATEGIES=Object.freeze([
 make('breakout_ma20_ma60','突破月季線',[cp(1),high(5),liquid,cross,v(500),ma20]),
 make('tangled_ma_breakout','糾結突破',[high(5),liquid,gate('均線糾結突破',tangledKeys,isMaTangledBreakout),v(1000),up('close','ma60','收盤高於60MA'),ma20]),

]);
function evaluateStrategy(id,s,{tangleTolerance=.035}={}){
 const def=STRATEGIES.find(x=>x.id===id);
 if(!def)throw new RangeError('Unknown strategy: '+id);
 if(num(s.trustBuyRank))s={...s,trustTop500Verified:Number(s.trustBuyRank>=1&&s.trustBuyRank<=500)};
 const failedReasons=[],missingFields=[],signals=[];
 let dataMode=MODES.exact;
 function test(g){
  const missing=g.keys.filter(k=>!num(s[k]));
  if(missing.length){missingFields.push(...missing);return;}
  const pass=g.check===isMaTangledBreakout?g.check(s,tangleTolerance):g.check(s);
  (pass?signals:failedReasons).push(g.label);
 }
 def.gates.forEach(test);
 if(def.chip){
  const {broker,days,min}=def.chip;
  const k=broker?'top1BrokerBuyRatio1d':'chipConcentration'+days+'d';
  const proxy='institutionalProxy'+days+'d';
  if(num(s[k]))test(above(k,min,broker?'TOP1券商買超占比逾'+min+'%':'券商集中度逾'+min+'%'));
  else if(!broker){
   dataMode=MODES.proxy;
   test(above(proxy,min,'法人代理逾'+min+'%'));
  }else {
   dataMode=MODES.missing;
   missingFields.push(k);
  }
 }
 const unique=[...new Set(missingFields)];
 failedReasons.push(...unique.map(k=>'缺少：'+k));
 return {matched:failedReasons.length===0,failedReasons,dataMode,missingFields:unique,signals};
}

const customRanks=Object.freeze({
  7:Object.freeze({id:'breakout_ma20_ma60',name:'突破月季線',command:'breakout'}),
  8:Object.freeze({id:'tangled_ma_breakout',name:'糾結突破',command:'tangled'})
});
const strategyCount=8;
const hash=/^[a-f0-9]{64}$/;
const code=/^\d{4}$/;
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
function unavailableCustomRank(n,date){
  return {ready:false,complete:false,text:n+'｜'+customRanks[n].name+'｜'+date+'\n正式榜單尚未核驗，不使用舊資料。'};
}
function evaluateCustomArchive(data,market,date){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date??'')||data?.schema!=='CUSTOM_SCREENER_V1'||
     market?.marketCoverageReady!==true||data.date!==date||market.tradeDateIso!==date||
     !hash.test(data.snapshotHash)||data.snapshotHash!==market.contentSha256||
     !hash.test(data.historyManifestHash)||!Array.isArray(market.rows)||!Array.isArray(data.rows)||
     !Number.isSafeInteger(data.universe)||data.universe<1||data.rows.length!==data.universe||market.rows.length!==data.universe)return null;
  const universe=new Map(market.rows.map(r=>[r.code,r])), seen=new Set();
  if(universe.size!==data.universe)return null;
  for(const row of data.rows){
    const q=universe.get(row?.code);
    if(!q||!code.test(row.code)||seen.has(row.code)||typeof row.name!=='string'||!row.name.trim()||
       row.name!==q.name||row.market!==q.market||(row.close!==null&&row.close!==q.close))return null;
    seen.add(row.code);
  }
  return [7,8].map(n=>{
    const d=customRanks[n], matches=[], missing={};let unavailable=0;
    for(const row of data.rows){
      const result=evaluateStrategy(d.id,row);
      if(result.matched)matches.push({row,signals:result.signals});
      if(result.missingFields.length){
        unavailable++;
        for(const key of result.missingFields)missing[key]=(missing[key]??0)+1;
      }
    }
    matches.sort((a,b)=>b.row.changePct-a.row.changePct||a.row.code.localeCompare(b.row.code));
    const rows=matches.map(({row,signals})=>row.code+' '+row.name+'｜'+fmt.format(row.close)+' 元｜+'+
       fmt.format(row.changePct)+'%｜'+fmt.format(row.volumeLots)+' 張'+
       (signals.includes('20MA↑')?'｜20MA↑':''));
    const dailyRank={strategy:n,date,verified:true,name:d.name,complete:unavailable===0,formal:rows.length,unavailable,rows,observations:[]};
    const diagnostics=unavailable?'｜已核對 '+fmt.format(data.universe-unavailable)+' / '+fmt.format(data.universe)+' 檔':'';
    const lines=[n+'｜'+d.name+'｜'+date+' 盤後','正式候選 '+rows.length+' 檔｜資料不足 '+unavailable+' 檔',
       (dailyRank.complete?'完整市場核驗':'部分市場核驗，非完整市場排名')+diagnostics,
       ...rows.map((item,i)=>(i+1)+'. '+item)];
    if(!rows.length)lines.push(dailyRank.complete?'本日無符合條件股票。':'已核對範圍無候選，不代表全市場零入選。');
    if(unavailable){
      const fieldName={close:'收盤',high:'日最高價',high5dPrev:'前5日最高價',prevClose:'前收',changePct:'漲幅',
        volumeLots:'成交張數',volMa5:'前5日均量',ma5:'5MA',ma10:'10MA',ma20:'20MA',ma60:'60MA',
        prevMa5:'昨5MA',prevMa10:'昨10MA',prevMa20:'昨20MA',prevMa60:'昨60MA'};
      lines.push('缺漏：'+Object.entries(missing).sort((a,b)=>b[1]-a[1]).map(([k,v])=>(fieldName[k]??k)+' '+v+' 檔').join('／'));
    }
    return {ready:true,complete:dailyRank.complete,dailyRank,text:lines.join('\n')};
  });
}

 async function load(date,fetcher) {
  try {
   const [a,m,h]=await Promise.all([
    read('data/custom-screener/latest.json',fetcher),read('data/market/latest.json',fetcher),read('data/research/manifest.json',fetcher)
   ]);
   const manifestHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',h.bytes)),x=>x.toString(16).padStart(2,'0')).join('');
   if(manifestHash===a.data.historyManifestHash&&h.data.schema==='OFFICIAL_RESEARCH_MANIFEST_V1'&&
      h.data.verified===true&&h.data.date===date&&h.data.snapshotContentSha256===a.data.snapshotHash) {
    const evaluated=evaluateCustomArchive(a.data,m.data,date);
    if(evaluated)return evaluated;
   }
  }catch{}
  return [7,8].map(n=>unavailableCustomRank(n,date));
 }
 function enrich(source,both,status=false) {
  const ready=both.filter(x=>x.ready).length,complete=both.filter(x=>x.complete).length;
  const header=source.replace(/(同日正式榜單[：:]\s*)([0-6])\/6(\s*套已核驗)(?:（完整\s*(\d+)、部分\s*(\d+)）)?/,(_,pre,n,post,c,p)=>
   pre+(Number(n)+ready)+'/8'+post+(c!==undefined?'（完整 '+(Number(c)+complete)+'、部分 '+(Number(p)+ready-complete)+'）':''));
  return header+'\n\n'+both.map((x,i)=>status?(i+7)+'｜'+customRanks[i+7].name+'：'+(x.ready?(x.complete?'完整市場核驗':'部分市場核驗'):'尚未核驗'):x.text).join(status?'\n':'\n\n');
 }
 async function append(source,date,fetcher) { return enrich(source,await load(date,fetcher)); }
 return {load,enrich,append};
})();
const __tg8OldParse=parse;
parse=function(text) {
 const s=String(text??'').trim().normalize('NFKC').toLowerCase();
 const m=s.match(/^\/(s[78]|breakout|tangled|lowbase|s5)(?:@[a-z0-9_]+)?$/)||
         s.match(/^\/strategy(?:@[a-z0-9_]+)?\s+([78])$/);
 const n=m?({'s7':7,'s8':8,'7':7,'8':8,breakout:7,tangled:8,lowbase:5,s5:5})[m[1]]:
   ({'突破月季線':7,'糾結突破':8,'帶量突破20日均線':5})[s];
 return n?{type:'strategy',number:n}:__tg8OldParse(text);
};
const __tg8OldResponse=response;
response=async function(cmd,fetcher=runtimeFetch,now=new Date(),retryFetch) {
 if(cmd.type==='strategy'&&(cmd.number===7||cmd.number===8)){
  const selected=retryFetch||fetcher;
  try {
   const {date}=await releaseMarket(selected,now,{includeDailyContext:false});
   const ranks=await ShitouTg8.load(date,selected);
   return ranks[cmd.number-7].text+'\n\nhttps://isu9922004a.github.io/VIP-6-SEARCH-Delay/#custom-screener';
  }catch{return '盤後資料尚未核驗，不使用舊資料。';}
 }
 const base=await __tg8OldResponse(cmd,fetcher,now,retryFetch);
 if(typeof base!=='string'||!['daily','status'].includes(cmd.type))return base;
 const date=base.match(/盤後日期[：:]\s*(\d{4}-\d{2}-\d{2})/)?.[1];
 if(!date)return base;
 const ranks=await ShitouTg8.load(date,retryFetch||fetcher);
 return ShitouTg8.enrich(base,ranks,cmd.type==='status');
};
for(const entry of commands)if(entry.command==='strategy')entry.description='八套選股策略';
const __tg8Menu=[
 {command:'lowbase',description:'帶量突破20日均線'},
 {command:'s7',description:'突破月季線'},{command:'s8',description:'糾結突破'}
].filter(x=>!commands.some(old=>old.command===x.command));
const __tg8Index=commands.findIndex(c=>c.command==='strategy');
commands.splice(__tg8Index<0?commands.length:__tg8Index,0,...__tg8Menu);
const __tg8RowIndex=rows.findIndex(r=>r.some(button=>button.callback_data==='/s6'));
rows.splice(__tg8RowIndex<0?rows.length:__tg8RowIndex+1,0,[btn('突破月季線','/s7'),btn('糾結突破','/s8')]);
help=help.replaceAll('六套','八套')+'\n/s7 突破月季線｜/s8 糾結突破';
strategyMenu=strategyMenu.replaceAll('六套','八套')+'\n/s7 突破月季線\n/s8 糾結突破';
