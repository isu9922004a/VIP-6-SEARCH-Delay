import {verifyFalseBreakBoard} from './chips-false-breakout-v935.mjs';
import {validateCreditAsset,creditStockSummary} from './chips-margin-v935.mjs';
// Descriptive alerts only. No probabilities, orders, or automatic changes to existing strategy scores.
export const riskVersion='V935_CHIPS_RISK_EXPERIMENTAL_V1';
const sum=x=>x.reduce((a,b)=>a+b,0),finite=Number.isFinite;
const format=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const pct=(a,b)=>(a/b-1)*100;
export const riskRules={
 late:['末升段警戒','近 5 日漲幅 ≥ 12%、收盤高於月線 ≥ 10%，且近 5 日估算淨買超低於前 5 日（前 5 日須為正）。','股價先走高，近幾天法人買進力道卻不如之前。'],
 divergence:['籌碼背離','近 5 日漲幅 ≥ 3%，前 5 日估算淨額為正、最近 5 日轉負。','價格往上，法人估算淨額的方向卻轉成賣超。'],
 stall:['爆量滯漲','成交股數為前 5 日平均的至少 2 倍，收盤漲跌幅介於 −1% 至 +1%。','今天交易比平常多，但收盤沒有明顯往上或往下。這不等於確定存在賣壓。'],
 concentration:['資金集中警戒','至少 6 檔樣本，近 5 日板塊估算淨買超為正；前 3 大正額占比 ≥ 70%，買超家數占比 < 50%。','買超只集中在少數個股，不能據此認定整個產業都在轉強。'],
 recovery:['低位階轉強觀察','月線乖離介於 −3% 至 +5%，近 5 日至少漲 2%，當日量至少為前 5 日均量的 1.2 倍，近 5 日估算淨額由前期非正轉正。','籌碼、價格和量有同步改善跡象，但還不能確認已突破。'],
 margin:['融資過熱','融資餘額與同日比對尚未核驗；不以交易量替代。',''],
 falseBreak:['假突破警戒','同日突破品質、頸線、量與生命線尚未完整交叉核驗；不以單日收盤猜測。','']
};
const stockKeys=['late','divergence','stall','recovery'];
export function detectStockRisk(x){
 if(!x||!['return5','gap','net','prior','daily','volumeRatio'].every(k=>finite(x[k]))||x.volumeRatio<=0)return null;
 const {return5,gap,net,prior,daily,volumeRatio}=x;
 return [
   return5>=12&&gap>=10&&prior>0&&net<prior?'late':null,
   return5>=3&&prior>0&&net<0?'divergence':null,
   volumeRatio>=2&&Math.abs(daily)<=1?'stall':null,
   gap>=-3&&gap<=5&&return5>=2&&volumeRatio>=1.2&&prior<=0&&net>0?'recovery':null
 ].filter(Boolean);
}
export function concentrationWarning(x){
 if(!x||!Number.isSafeInteger(x.members)||x.members<=0||!Number.isSafeInteger(x.buy)||x.buy<0||x.buy>x.members||
    !finite(x.net)||!finite(x.positive)||!finite(x.top3)||x.positive<0||x.top3<0||x.top3>x.positive)return null;
 return x.members>=6&&x.net>0&&x.positive>0&&x.top3/x.positive>=.7&&x.buy/x.members<.5;
}
export function compileChipsRisk({tradeDate,priced,ledgers,onInput}){
 if(!Array.isArray(priced)||priced.length!==20||priced.at(-1).date!==tradeDate||priced.some((p,i)=>i&&priced[i-1].date>=p.date)||
    !Array.isArray(ledgers)||!ledgers.length)return null;
 const stocks=[],sectors=[],seen=new Set(),groups=new Set();
 for(const {sector,stocks:group} of ledgers){
  if(typeof sector!=='string'||!sector||groups.has(sector)||!Array.isArray(group)||!group.length)return null;
  groups.add(sector);
  const flow=[];
  for(const {code,name,closes,rows} of group){
    if(!/^\d{4}$/.test(code)||seen.has(code)||typeof name!=='string'||!name||closes?.length!==20||
       !closes.every(c=>finite(c)&&c>0)||rows?.length!==20||!rows.every(r=>finite(r?.[3])))return null;
    seen.add(code);
    const volumes=priced.slice(-6).map((p,i)=>{
      const q=p.rows.get(code);
      return q?.date===p.date&&q.industry===sector&&q.close===closes[14+i]&&(i!==5||q.name===name)?q.volumeShares:null;
    });
    if(volumes.some(v=>!Number.isSafeInteger(v)||v<=0))return null;
    const close=closes.at(-1),ma20=sum(closes)/20,net=sum(rows.slice(-5).map(r=>r[3])),prior=sum(rows.slice(-10,-5).map(r=>r[3]));
    const raw={return5:pct(close,closes.at(-6)),gap:pct(close,ma20),daily:pct(close,closes.at(-2)),net,prior,
      volume:volumes.at(-1),referenceVolume:sum(volumes.slice(0,5))/5,close,ma20};
    raw.volumeRatio=raw.volume/raw.referenceVolume;flow.push(net);
    const hits=detectStockRisk(raw);
    if(!hits)return null;
    if(onInput)onInput({code,name,sector,raw});
    if(hits.length)stocks.push({code,name,sector,raw,hits});
  }
  const positives=flow.filter(x=>x>1e-9).sort((a,b)=>b-a);
  const raw={members:group.length,buy:positives.length,net:sum(flow),positive:sum(positives),top3:sum(positives.slice(0,3))};
  if(concentrationWarning(raw))sectors.push({sector,raw});
 }
 return {schema:riskVersion,tradeDate,historyValidated:false,cohort:seen.size,stocks,sectors};
}
export function verifyRisk(parent,health){
 const d=parent?.risk;
 if(d?.schema!==riskVersion||d.historyValidated!==false||d.tradeDate!==health.latest||d.tradeDate!==health.chipsDate||
    d.tradeDate!==parent.tradeDate||d.cohort!==parent.cohort||!Number.isSafeInteger(d.cohort)||d.cohort<=0||
    !Array.isArray(d.stocks)||d.stocks.length>d.cohort||!Array.isArray(d.sectors)||!Array.isArray(parent.sectors))return null;
 const groups=new Map(parent.sectors.map(x=>[x.name,x.count])),seen=new Set();
 for(const x of d.stocks){
   if(!/^\d{4}$/.test(x?.code)||typeof x.name!=='string'||!x.name||seen.has(x.code)||!groups.has(x.sector)||
      !Array.isArray(x.hits)||!x.hits.length||!x.hits.every(k=>stockKeys.includes(k)))return null;
   seen.add(x.code);
   const m=x.raw,hits=detectStockRisk(m);
   if(!hits||hits.join('|')!==x.hits.join('|')||!Number.isSafeInteger(m.volume)||m.volume<=0||!finite(m.referenceVolume)||m.referenceVolume<=0||
      m.volume/m.referenceVolume!==m.volumeRatio||!finite(m.close)||m.close<=0||!finite(m.ma20)||m.ma20<=0||
      Math.abs(pct(m.close,m.ma20)-m.gap)>1e-8)return null;
 }
 if(new Set(d.sectors.map(x=>x.sector)).size!==d.sectors.length||!d.sectors.every(x=>
   groups.has(x.sector)&&x.raw?.members===groups.get(x.sector)&&concentrationWarning(x.raw)===true))return null;
 return d;
}
export function mountChipsRisk(host,{health,loadInstitution,openStock}){
 const add=(dest,tag,t)=>{const el=host.ownerDocument.createElement(tag);if(t!==undefined)el.textContent=t;dest.append(el);return el;};
 add(host,'summary','10｜籌碼風險預警');
 const status=add(host,'p','展開才載入盤後風險。');status.setAttribute('role','status');
 const body=add(host,'div');let pending=false,rendered=false;
 const f=n=>format.format(n);
 const paint=({code,name,sector,raw},to)=>{
   const row=add(to,'li');
   if(code){
     const b=add(row,'button',code+' '+name);b.type='button';
     b.addEventListener('click',()=>openStock?.(code));
     add(row,'span','｜'+sector+'｜收盤 '+f(raw.close)+'／月線 '+f(raw.ma20)+' 元');
     add(row,'p','近 5 日漲跌 '+f(raw.return5)+'%｜乖離 '+f(raw.gap)+'%｜當日漲跌 '+f(raw.daily)+'%｜量比 '+f(raw.volumeRatio)+' 倍（'+f(raw.volume)+'／'+f(raw.referenceVolume)+' 股）｜估算淨額前 5 日 '+f(raw.prior)+' 億、近 5 日 '+f(raw.net)+' 億。');
   }else{
     add(row,'strong',sector);
     add(row,'p','近 5 日估算淨額 '+f(raw.net)+' 億｜前三大正額占 '+f(100*raw.top3/raw.positive)+'%｜買超 '+raw.buy+'／'+raw.members+' 檔。');
   }
 };
 async function start(){
  if(!host.open||pending||rendered)return;
  pending=true;status.textContent='正在核對盤後日期與警示輸入。';
  try{
   const dParent=await loadInstitution(),d=verifyRisk(dParent,health);
   if(!host.isConnected)return;
   if(!d){status.textContent='最新交易日的風險資料未核驗，不顯示其他日期的結果。';return;}
   status.textContent=d.tradeDate+'｜'+d.cohort+' 檔共同樣本｜實驗性規則，尚未完成歷史驗證';
   add(body,'p','【風險提醒】價格未還原，除權息可能影響結果；警示不是漲跌預測，不影響六套正式策略。');
   for(const [id,[title,rule,explain]] of Object.entries(riskRules)){
     const group=add(body,'details');group.dataset.riskRule=id;
     add(group,'summary',title);
     if(id==='margin'){
       const credit=validateCreditAsset(dParent,health);
       if(!credit){add(group,'p','⚪ 資料不足：'+rule);continue;}
       const {data,rows}=credit;
       const count=[...rows.values()].filter(x=>x[4]!==null).length;
       add(group,'p','【判斷原因】與 '+data.baseDate+' 相比，5 個交易日融資餘額增加至少 10% 且至少 100 張；同期收盤漲跌和估算法人淨額均未轉正。');
       add(group,'p','【白話解讀】融資部位增得較快，但價格與法人籌碼沒有同步改善。這不等於一定有賣壓。');
       add(group,'p','信用餘額資料日 '+data.tradeDate+'；公開來源：證交所與櫃買中心。完整配對 '+count+'／'+data.cohort+' 檔；借券與大戶資料不在此列。');
       add(group,'p','【後續觀察】每個交易日重算；不再同時符合門檻便解除，缺資料不等於解除。');
       const paintCredit=(parent,items)=>{const list=add(parent,'ol');for(const a of items){
         const c=rows.get(a.code),li=add(list,'li'),btn=add(li,'button',a.code+' '+a.name);btn.type='button';btn.addEventListener('click',()=>openStock?.(a.code));
         add(li,'p',a.sector+'｜'+creditStockSummary(c)+' 前 5 日融資餘額 '+f(c[4])+' 張，增加 '+f(c[3]-c[4])+' 張（'+f(100*(c[3]-c[4])/c[4])+'%）。');
         add(li,'p','同期收盤漲跌 '+f(a.return5)+'%｜估算法人淨額 '+f(a.net)+' 億元。');
       }};
       if(!data.alerts.length)add(group,'p','已核對樣本中目前沒有觸發，不等於無風險。');
       else{add(group,'p','觸發 '+data.alerts.length+' 檔');paintCredit(group,data.alerts.slice(0,8));
         if(data.alerts.length>8){const rest=add(group,'details');add(rest,'summary','完整名單');rest.addEventListener('toggle',()=>{if(rest.open&&rest.childElementCount===1)paintCredit(rest,data.alerts);});}}
       continue;
     }
     if(id==='falseBreak'){
       const data=verifyFalseBreakBoard(dParent,health);
       if(!data){add(group,'p','⚪ 資料不足：'+rule);continue;}
       const counts=data.counts,checked=counts.NO_RECENT_BREAKOUT+counts.NO_TRIGGER+counts.WARNING;
       const excluded=counts.EX_RIGHTS_EVENT_EXCLUDED+counts.REFERENCE_RESET_EXCLUDED;
       add(group,'p','【目前狀況】'+data.tradeDate+'｜可判斷 '+checked+'／'+data.cohort+' 檔；參考價調整排除 '+excluded+' 檔；其餘 '+(data.cohort-checked-excluded)+' 檔資料不足。');
       add(group,'p','【判斷原因】近 3 個交易日的既有突破中，收盤同時跌回原關卡及前一日已確認的生命線下，當日量至少為前 20 日均量的 1.2 倍，且原突破已出現弱訊號或三日站穩失敗。');
       add(group,'p','【白話解讀】價格先往上突破，後來收盤又跌回兩道關卡下；不是看到影線就判定，也不把除權息或參考價重設當成技術跌破。');
       add(group,'p','【後續觀察】若後續收盤重新站回原關卡，或不再符合本日條件，就不再列為當日警示。缺資料不等於解除；規則仍待歷史驗證。');
       if(!data.alerts.length){
         add(group,'p',checked?'已核對的樣本沒有觸發，不代表全市場沒有。':'資料不足：目前沒有可下結論的樣本，不列為零檔。');continue;
       }
       const paintFalse=(to,items)=>{const list=add(to,'ol');for(const a of items){
          const row=add(list,'li'),b=add(row,'button',a.code+' '+a.name);b.type='button';b.addEventListener('click',()=>openStock?.(a.code));
          const m=a.raw;add(row,'p',a.sector+'｜'+a.eventDate+' 突破｜收盤 '+f(m.close)+' 元，原關卡 '+f(m.neckline)+' 元，'+a.lifeDate+' K3 生命線 '+f(m.life)+' 元；量比 '+f(m.relativeVolume)+' 倍。');
          if(a.flags.length)add(row,'p','原突破證據：'+a.flags.join('；')+'。');
       }};
       paintFalse(group,data.alerts.slice(0,8));
       if(data.alerts.length>8){const more=add(group,'details');add(more,'summary','完整名單');more.addEventListener('toggle',()=>{if(more.open&&more.childElementCount===1)paintFalse(more,data.alerts);});}
       continue;
     }
     if(!explain){add(group,'p','⚪ 資料不足：'+rule);continue;}
     const list=id==='concentration'?d.sectors:d.stocks.filter(x=>x.hits.includes(id));
     add(group,'p','【判斷原因】'+rule);
     add(group,'p','【白話解讀】'+explain);
     add(group,'p','【後續觀察】每個交易日重算；不再同時符合以上門檻時，警示即解除。缺資料不等於解除。');
     if(!list.length){add(group,'p','已核對樣本中目前沒有觸發，不等於無風險。');continue;}
     add(group,'p','觸發 '+list.length+' '+(id==='concentration'?'個板塊':'檔'));
     const top=add(group,'ol');for(const entry of list.slice(0,8))paint(entry,top);
     if(list.length>8){
       const more=add(group,'details');add(more,'summary','完整名單');
       more.addEventListener('toggle',()=>{if(!more.open||more.childElementCount>1)return;const all=add(more,'ol');for(const e of list)paint(e,all);});
     }
   }
   rendered=true;
  }catch(_){body.replaceChildren();status.textContent='風險資料尚未核驗，請重新展開。';}
  finally{pending=false;}
 }
 host.addEventListener('toggle',start);
}
