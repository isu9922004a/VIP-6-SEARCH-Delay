// An experimental, same-day descriptive score; not a probability or a backtest.
export const modelVersion='V935_MARKET_SENTIMENT_EXPERIMENTAL_V1';
export const minimumCoverage=.80;
const limited=x=>Math.min(1,Math.max(0,x));
const centered=(ratio,band)=>limited(.5+ratio/(2*band));
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const round=x=>Math.round(x*100)/100;
const sum=a=>a.reduce((s,x)=>s+x,0);
const band=(score)=>score<=20?'極度悲觀':score<=40?'偏空保守':score<=60?'多空拉鋸':score<=80?'偏多樂觀':'高度樂觀';
export function computeSentiment(raw){
 if(!raw||!integer(raw.cohort)||!integer(raw.universe)||!raw.universe||raw.cohort>raw.universe||raw.cohort/raw.universe<minimumCoverage||
   !Array.isArray(raw.sessions)||raw.sessions.length!==5||
   !raw.sessions.every((s,i)=>/^\d{4}-\d{2}-\d{2}$/.test(s?.date)&&(!i||raw.sessions[i-1].date<s.date)&&
       Number.isFinite(s.netTwd)&&integer(s.turnoverTwd)&&s.turnoverTwd>0)||
   !['buy','sell','flat','up','down','unchanged'].every(k=>integer(raw[k]))||
   raw.buy+raw.sell+raw.flat!==raw.cohort||raw.up+raw.down+raw.unchanged!==raw.cohort||
   !Number.isFinite(raw.diversification)||raw.diversification<0||raw.diversification>1)return null;
 const today=raw.sessions.at(-1),older=raw.sessions.slice(0,-1);
 const todayRate=today.netTwd/today.turnoverTwd,priorRate=sum(older.map(x=>x.netTwd))/sum(older.map(x=>x.turnoverTwd)),change=todayRate-priorRate;
 const components=[
  {id:'relative',label:'法人相對資金強度',weight:25,score:round(25*centered(todayRate,.05)),raw:todayRate},
  {id:'breadth',label:'市場買超廣度',weight:25,score:round(25*centered((raw.buy-raw.sell)/raw.cohort,1)),raw:(raw.buy-raw.sell)/raw.cohort},
  {id:'momentum',label:'資金動能變化',weight:20,score:round(20*centered(change,.03)),raw:change},
  {id:'price',label:'市場價格強弱',weight:20,score:round(20*centered((raw.up-raw.down)/raw.cohort,1)),raw:(raw.up-raw.down)/raw.cohort},
  {id:'dispersion',label:'資金分散程度',weight:10,score:round(10*raw.diversification),raw:raw.diversification},
 ];
 const score=Math.round(sum(components.map(x=>x.score)));
 return {score,label:band(score),components};
}
export function verifySentiment(parent,manifest,health){
 const d=parent?.sentiment;
 if(!d||d.schema!==modelVersion||d.experimental!==true||d.historyValidated!==false||
   parent.tradeDate!==health.latest||parent.tradeDate!==manifest.tradeDate||
   d.tradeDate!==parent.tradeDate||d.raw?.universe!==manifest.universe||d.raw?.cohort!==parent.cohort||
   !d.raw.sessions?.every((row,i)=>row.date===parent.dates.slice(-5)[i]))return null;
 const calculated=computeSentiment(d.raw);
 if(!calculated||calculated.score!==d.score||calculated.label!==d.label||
   JSON.stringify(calculated.components)!==JSON.stringify(d.components))return null;
 return d;
}
export function mountSentiment(host,{load,manifest,health}){
 const add=(to,t,txt)=>{const x=host.ownerDocument.createElement(t);if(txt!==undefined)x.textContent=txt;to.append(x);return x;};
 add(host,'summary','03｜市場情緒指數');
 const status=add(host,'p','正在核對同一交易日的市場資料。');status.setAttribute('role','status');
 const body=add(host,'div');
 let busy=false,done=false;
 const pc=n=>(n*100).toLocaleString('zh-TW',{maximumFractionDigits:2})+'%';
 async function start(){
  if(!host.open||busy||done)return;
  busy=true;
  try{
   if(health.chipsDate!==health.latest){status.textContent='籌碼不是最新確認交易日，暫不顯示分數，不拿舊資料代替。';return;}
   const d=verifySentiment(await load(),manifest,health);
   if(!host.isConnected)return;
   if(!d){status.textContent='五項資料尚未全部核驗，暫不顯示分數。';return;}
   const r=d.raw;status.textContent=d.tradeDate+'｜'+d.score+'／100｜'+d.label+'｜實驗性評分，歷史未驗證';
   status.setAttribute('data-sentiment-score',d.score);
   add(body,'p','【白話解讀】這是同批股票盤後的資金與價格概況，不是漲幅預測、上漲機率或實際勝率。');
   add(body,'p','【風險提醒】共同樣本 '+r.cohort+'／'+r.universe+' 檔（'+pc(r.cohort/r.universe)+'），非全市場；隔天多確認資金是否擴散，不把高分當追價依據。');
   const list=add(body,'ul');
   for(const c of d.components)add(list,'li',c.label+' '+c.score+'／'+c.weight+' 分｜觀察值 '+pc(c.raw));
   const more=add(body,'details');add(more,'summary','原始資料、公式與覆蓋範圍');
   const recent=r.sessions.at(-1);
   add(more,'p','共同樣本估算法人淨額 '+(recent.netTwd/1e8).toFixed(2)+' 億／實際成交 '+(recent.turnoverTwd/1e8).toFixed(2)+' 億。買超／賣超／持平 '+r.buy+'／'+r.sell+'／'+r.flat+' 檔；上漲／下跌／持平 '+r.up+'／'+r.down+'／'+r.unchanged+' 檔。');
   add(more,'p','各項上限 25、25、20、20、10。相對強度以正負 5% 等距截斷；動能用今日比率減前 4 日合計比率，以正負 3 個百分點等距截斷；前四項零值取各自半分。價格按未還原收盤；分散程度用正淨買超金額的集中度換算。');
   add(more,'p','買超及價格廣度分別是（正向檔數減負向檔數）÷ 共同樣本。正淨買超分散度 = (1 − 各股正額占比平方和) ÷ (1 − 1 ÷ 共同樣本數)，無正額或只集中一檔為 0；實驗最低涵蓋 80%。');
   for(const day of r.sessions)add(more,'p',day.date+'｜估算淨額 '+(day.netTwd/1e8).toFixed(2)+' 億｜實際成交 '+(day.turnoverTwd/1e8).toFixed(2)+' 億');
   add(body,'p','昨日分數、近 5 日變化與近 20 日歷史走勢尚待逐日封存及獨立核驗，未用今日股票母體回填。');
   done=true;
  }catch(_){body.replaceChildren();status.textContent='情緒資料尚未核驗，暫不顯示分數。';}
  finally{busy=false;}
 }
 host.addEventListener('toggle',start);start();
}
