// Standalone descriptive, experimental quality model; never feeds any of the six scans.
export const qualityVersion='V935_CHIPS_QUALITY_EXPERIMENTAL_V1';
const sum=xs=>xs.reduce((x,y)=>x+y,0),finite=Number.isFinite,clamp=x=>Math.max(0,Math.min(1,x));
const round=x=>Math.round(x*100)/100,center=(x,band)=>clamp(.5+x/(2*band));
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const dimensions=[
 ['relative','相對資金',25,'近 5 日估算淨額 ÷ 官方實際成交額；正負 5% 等距截斷。'],
 ['acceleration','資金加速度',20,'近 5 日相對資金比例減前 5 日比例；正負 3 個百分點等距截斷。'],
 ['persistence','資金持續',20,'最近 20 日中估算淨買超日占比。'],
 ['breadth','產業買超廣度',15,'同產業近 5 日呈正估算淨額的家數 ÷ 已核驗產業樣本。'],
 ['sync','價格與籌碼同步',10,'最近 19 日中同日收盤較前日上漲且法人估算為淨買超的天數占比。'],
 ['dispersion','產業分散',10,'個股正淨買超占比平方和越低越分散，標準化 1−HHI；無正額或僅一檔為 0。']
];
const grade=s=>s>=90?'S':s>=80?'A':s>=70?'B':s>=60?'C':'D';
const ratio=p=>sum(p.map(x=>x[3]));
export function calculateChipQuality(ledger,code,date){
 if(!date||ledger?.tradeDate!==date||ledger.dates?.length!==20||ledger.dates.at(-1)!==date||
    ledger.dates.some((d,i)=>!/^\d{4}-\d{2}-\d{2}$/.test(d)||i&&ledger.dates[i-1]>=d)||
    !Array.isArray(ledger.stocks)||!ledger.stocks.length||new Set(ledger.stocks.map(x=>x.code)).size!==ledger.stocks.length||
    !ledger.stocks.every(x=>/^\d{4}$/.test(x.code)&&x.rows?.length===20&&x.rows.every(r=>finite(r?.[3]))))return null;
 const stock=ledger.stocks.find(x=>x.code===code);
 if(stock?.closes?.length!==20||!stock.closes.every(x=>finite(x)&&x>0)||
    stock.turnovers?.length!==20||!stock.turnovers.every(x=>Number.isSafeInteger(x)&&x>0))return null;
 const rates=[stock.rows.slice(-5),stock.rows.slice(-10,-5)].map((r,i)=>{
   const t=i?stock.turnovers.slice(-10,-5):stock.turnovers.slice(-5);
   const turnover=sum(t),net=ratio(r)*1e8;
   return {turnover,net,rate:net/turnover};
 });
 if(rates.some(r=>!Number.isSafeInteger(r.turnover)||!finite(r.net)||!finite(r.rate)))return null;
 const positives=ledger.stocks.map(x=>ratio(x.rows.slice(-5))).filter(n=>n>1e-9);
 const b=positives.length,turn=sum(positives),m=stock.rows.filter(r=>r[3]>1e-9).length;
 const sync=stock.closes.slice(1).filter((c,i)=>c>stock.closes[i]&&stock.rows[i+1][3]>1e-9).length;
 const dispersion=b>1?clamp((1-sum(positives.map(n=>(n/turn)**2)))/(1-1/b)):0;
 const raw=[rates[0].rate,rates[0].rate-rates[1].rate,m/20,b/ledger.stocks.length,sync/19,dispersion];
 const components=dimensions.map(([id,label,max,rule],i)=>({id,label,max,rule,raw:raw[i],
   score:round(max*(i===0?center(raw[i],.05):i===1?center(raw[i],.03):clamp(raw[i])))}));
 const score=Math.round(sum(components.map(c=>c.score)));
 return {schema:qualityVersion,experimental:true,historyValidated:false,date,code,name:stock.name,sector:ledger.sector,score,
   grade:grade(score),components,rates,cohort:ledger.stocks.length,b,m,sync};
}

export function mountQuality(host,{health,loadInstitution,loadStocks,onSelect}){
 const add=(dest,tag,t)=>{const x=host.ownerDocument.createElement(tag);if(t!==undefined)x.textContent=t;dest.append(x);return x;};
 add(host,'summary','09｜籌碼品質雷達');
 const status=add(host,'p','展開才核對這次盤後的產業與個股資料。');status.setAttribute('role','status');
 const body=add(host,'div');let ready=false,busy=false;
 const d=host.ownerDocument,svg=(tag,attrs={})=>{const node=d.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);return node;};
 function render(to,q){
   const point=(i,r)=>{const a=(i/6-.25)*2*Math.PI;return [120+86*r*Math.cos(a),103+86*r*Math.sin(a)].join(',');};
   const plot=svg('svg',{viewBox:'0 0 240 206',role:'img','aria-label':'籌碼品質六軸雷達，數值列於圖下',style:'width:100%;max-width:280px;display:block'});
   for(const radius of [.25,.5,.75,1])plot.append(svg('polygon',{points:Array.from({length:6},(_,i)=>point(i,radius)).join(' '),fill:'none',stroke:'#64778c'}));
   plot.append(svg('polygon',{points:q.components.map((c,i)=>point(i,c.score/c.max)).join(' '),fill:'#e4bb5c66',stroke:'#e4bb5c','stroke-width':2}));
   q.components.forEach((c,i)=>{const [x,y]=point(i,1.11).split(','),n=svg('text',{x,y,fill:'#fae2a0','text-anchor':'middle','dominant-baseline':'middle','font-size':11});
     n.textContent=String(i+1);plot.append(n);});
   to.append(plot);
   add(to,'p','【目前狀況】'+q.code+' '+q.name+'｜'+q.sector+'｜'+q.score+'／100，'+q.grade+' 級。').dataset.qualityScore=q.score;
   const list=add(to,'ol');
   for(const c of q.components)add(list,'li',c.label+' '+fmt.format(c.score)+'／'+c.max+' 分（觀察值 '+fmt.format(c.raw*100)+(c.id==='acceleration'?' 個百分點':'%')+'）。'+c.rule);
   add(to,'p','【白話解讀】分數整理了近幾日的資金和價格表現。產業廣度與分散不是單一個股的金額；成交金額相同時，較多股票一同獲得淨買超，才比較不像只靠少數股撐起。');
   const evidence=add(to,'details');add(evidence,'summary','核對原始分子、分母');
   add(evidence,'p','模型版本：'+q.schema);
   for(const [i,r] of q.rates.entries())add(evidence,'p',(i?'前一段 5 日':'最近 5 日')+'：估算淨額 '+fmt.format(r.net/1e8)+' 億 ÷ 官方實際成交 '+fmt.format(r.turnover/1e8)+' 億。');
   add(evidence,'p','產業買超 '+q.b+'／'+q.cohort+' 檔；個股淨買超 '+q.m+'／20 日；同日價格與買超同向 '+q.sync+'／19 日。');
 }
 async function start(){
   if(!host.open||ready||busy)return;
   if(health.latest!==health.chipsDate||!loadStocks){status.textContent='最新日期或官方成交額尚未核驗，不予評級。';return;}
   busy=true;status.textContent='正在核對盤後資料。';
   try{
     const parent=await loadInstitution();
     if(!host.isConnected)return;
     if(parent?.tradeDate!==health.latest){status.textContent='同日法人資料不足，不予評級。';return;}
     status.textContent=parent.tradeDate+'｜實驗性評分，尚未完成歷史回測';
     add(body,'p','【風險提醒】評分不是上漲機率，不用作買賣指令，不改變六套策略。除權息可能影響未還原收盤；資料缺漏不予評級。');
     const menu=(label,target)=>{const e=add(add(target,'label',label+' '),'select');e.style.maxWidth='100%';return e;};
     const industry=menu('雷達產業',body);
     for(const {name} of parent.sectors)add(industry,'option',name).value=name;
     const stock=menu('雷達個股',body);stock.disabled=true;
     const detail=add(body,'div');detail.setAttribute('data-quality-detail','');
     const button=add(body,'button','核對此產業個股');button.type='button';button.className='mini-btn';
     let chosen=null,sequence=0;
     function show(){
       detail.replaceChildren();
       const q=calculateChipQuality(chosen,stock.value,parent.tradeDate);
       onSelect?.(q);
       if(!q){add(detail,'p','個股資料不足，不予評級。');return;}
       render(detail,q);
     }
     industry.addEventListener('change',()=>{sequence++;chosen=null;onSelect?.(null);stock.replaceChildren();stock.disabled=true;button.disabled=false;detail.replaceChildren();});
     stock.addEventListener('change',show);
     button.addEventListener('click',async()=>{
       const id=++sequence;onSelect?.(null);button.disabled=true;stock.disabled=true;detail.textContent='正在核對個股收盤、法人與官方成交額。';
       try{
         const ledger=await loadStocks(parent,industry.value);
         if(id!==sequence||!host.isConnected)return;
         chosen=ledger;stock.replaceChildren();
         for(const x of ledger?.stocks??[])add(stock,'option',x.code+' '+x.name).value=x.code;
         stock.disabled=!stock.options.length;
         show();
       }catch(_){if(id===sequence)detail.textContent='產業資料核驗失敗，不予評級，可重試。';}
       finally{if(id===sequence)button.disabled=false;}
     });
     ready=true;
   }catch(_){body.replaceChildren();status.textContent='籌碼品質資料未核驗，不予評級。';}
   finally{busy=false;}
 }
 host.addEventListener('toggle',start);
}
