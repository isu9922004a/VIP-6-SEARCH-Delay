import {capWithoutLargest,capRegistry} from './chips-sector-cap-v935.mjs';
import {measureResonance} from './chips-resonance-v935.mjs';
import {webStrategyNames} from './web-strategy-rank-archive-v932.mjs';
const sum=xs=>xs.reduce((n,x)=>n+x,0);
const frac=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2,minimumFractionDigits:2});
const signed=x=>(x>0?'+':'')+frac.format(x)+' 億';
export function measureConcentration(companies){
 if(!Array.isArray(companies)||!companies.length||
    new Set(companies.map(x=>x.code)).size!==companies.length||
    companies.some(x=>!/^\d{4}$/.test(x.code)||!Number.isFinite(x.net5)))throw Error('板塊個股母體不完整');
 const buy=companies.filter(x=>x.net5>0).sort((a,b)=>b.net5-a.net5||a.code.localeCompare(b.code));
 const sell=companies.filter(x=>x.net5<0).sort((a,b)=>a.net5-b.net5||a.code.localeCompare(b.code));
 const positive=sum(buy.map(x=>x.net5));
 const result=n=>positive>0?100*sum(buy.slice(0,n).map(x=>x.net5))/positive:null;
 return {total:companies.length,buy,sell,positive,net:sum(companies.map(x=>x.net5)),top3:result(3),top5:result(5)};
}
export function measureIndustryStrategies(date,ranks,periods){
 const r=measureResonance(date,ranks,periods,{minimumMatches:1});
 if(!r)return null;
 const byIndustry=new Map(periods.buckets.map(b=>[b.name,[]]));
 for(const item of r.matches)byIndustry.get(item.sector).push(item);
 return {...r,byIndustry};
}
export function mountChipsConcentration(host,{loadPeriods,health,loadBreadth,loadRanks,loadMarketCap,openStock}){
 const add=(to,tag,t)=>{const el=host.ownerDocument.createElement(tag);if(t!==undefined)el.textContent=t;to.append(el);return el;};
 add(host,'summary','08｜產業龍頭與資金集中度');
 const status=add(host,'p','展開才讀取 20 日共同樣本。');status.setAttribute('role','status');
 const content=add(host,'div');
 let loading=false,rendered=false;
 async function start(){
   if(!host.open||loading||rendered)return;
   loading=true;status.textContent='正在核對前五個交易日的個股法人估算淨額。';
   try{
     const data=await loadPeriods();
     if(!host.isConnected)return;
     const groups=new Map(data.buckets.map(b=>[b.name,measureConcentration(b.companies)]));
     if([...groups.values()].reduce((n,g)=>n+g.total,0)!==data.cohort)throw Error('母體不一致');
     const menu=add(add(content,'label','選擇產業 '),'select');
     menu.style.cssText='background:#102233;color:#fff;border:1px solid #947541;max-width:100%;padding:5px';
     for(const name of groups.keys())add(menu,'option',name).value=name;
     const desc=add(content,'p');desc.setAttribute('data-concentration-summary','');desc.setAttribute('role','status');
     add(content,'p','分母是產業內所有正淨買超個股的估算金額，不是板塊買減賣後的淨額。若正買超不到 3 檔或 5 檔，就按實際檔數算，不湊名額。');
     add(content,'p','這是盤後共同樣本，不代表全市場。');
     const capButton=add(content,'button','核對市值最大股');capButton.type='button';capButton.hidden=!loadMarketCap;
     const capNote=add(content,'p','需核對產業內所有共同樣本的同日股數，才會重算拿掉市值最大股後的資金。');
     capNote.setAttribute('data-sector-cap','');capNote.setAttribute('role','status');
     let capData=null,capPending=false;
     capButton.addEventListener('click',async()=>{
       if(capPending)return;
       if(health.latest!==data.date){capNote.textContent='同日市值尚未核驗，不使用其他日期股數。';return;}
       capPending=true;capButton.disabled=true;capNote.textContent='正在核對上市及上櫃的同日市值資料。';
       try{
         capData=await loadMarketCap();
         if(!host.isConnected)return;
         if(!capData?.sectorCap)throw Error('未核驗');
         paintCap();
       }catch(_){capData=null;capNote.textContent='同日市值尚未核驗，不用成交量或最大買超股替代。';}
       finally{capPending=false;capButton.disabled=false;}
     });
     function paintCap(){
       if(!capData)return;
       const r=capWithoutLargest(data,capData,menu.value);
       if(r?.status!=='verified'){
         capNote.textContent=menu.value+'｜市值資料'+(r?'核對 '+r.verified+'／'+r.members+' 檔':'尚未核驗')+'，不能確定最大股或重新計算。';return;
       }
       const x=r.largest;
       capNote.textContent=menu.value+'｜'+data.date+' 估算普通股市值最大：'+x.code+' '+x.name+
         '（'+frac.format(x.valueTwd/1e8)+' 億元）；拿掉後近 5 日估算淨額 '+signed(r.withoutNet5)+
         '。用同日收盤價 × 已發行普通股數，不等於實際成交金額、自由流通市值或指數權重。';
       for(const [market,meta] of Object.entries(capRegistry)){
         const a=add(capNote,'a',market==='TWSE'?' 證交所開放資料':' 櫃買中心開放資料');a.href=meta.catalog;
       }
     }
     const breadthStatus=add(content,'p',loadBreadth?'點選按鈕核對站上月線家數，並查看個股相對資金強度。':'此期沒有核驗後的個股月線資料。');
     breadthStatus.setAttribute('data-concentration-breadth','');breadthStatus.setAttribute('role','status');
     let breadth=null, sequence=0, breadthButton=null;
     if(loadBreadth){
       breadthButton=add(content,'button','核對站上月線家數');breadthButton.type='button';
       breadthButton.addEventListener('click',async()=>{
         const group=menu.value,r=groups.get(group),id=++sequence;
         breadthButton.disabled=true;breadthStatus.textContent='正在核對 '+group+' 月線與 20 日共同樣本。';
         try{
           const source=data.buckets.find(b=>b.name===group);
           const got=await loadBreadth(group,source.companies.map(x=>x.code));
           if(!host.isConnected||id!==sequence)return;
           if(!got){breadthStatus.textContent='此期未提供核驗後的個股月線，不以舊資料補齊。';return;}
           if(got.total!==r.total)throw Error('個股月線母體不一致');
           breadth=got;
           breadthStatus.textContent=group+'｜站上月線 '+got.above+'／'+got.total+' 檔（'+frac.format(got.pct)+'%）。以 20 個交易日未還原收盤價算月線；收盤等於月線不列為站上。這不是全市場廣度。';
           paint();
         }catch(_){
           if(id===sequence&&host.isConnected)breadthStatus.textContent='月線資料未通過核驗，不顯示比例；可重試。';
         }finally{if(id===sequence&&host.isConnected)breadthButton.disabled=false;}
       });
     }
     const cross=add(content,'details');cross.setAttribute('data-industry-strategy-cross','');
     add(cross,'summary','產業內六套策略交叉');
     const crossStatus=add(cross,'p','展開才核對同日正式入選。');crossStatus.setAttribute('role','status');
     const coverage=add(cross,'ul'),crossList=add(cross,'ol');
     crossList.setAttribute('data-industry-strategy-rows','');
     const retry=add(cross,'button','重新核對榜單');retry.type='button';retry.hidden=true;
     let report=null,crossPending=false;
     async function loadCross(){
       if(!cross.open||crossPending||report)return;
       if(!loadRanks||!['partial','complete'].includes(health.status)||health.latest!==data.date){
         crossStatus.textContent='籌碼日期與最新交易日不一致，或同日榜單尚未核驗，不引用其他日期。';return;
       }
       crossPending=true;retry.hidden=true;crossStatus.textContent='正在核對同日六套正式榜單。';
       try{
         const result=measureIndustryStrategies(data.date,await loadRanks(),data);
         if(!host.isConnected)return;
         if(!result||result.coverage.every(x=>x.status==='unverified'))throw Error('無可核驗榜單');
         report=result;paintCross();
       }catch(_){crossStatus.textContent='同日榜單尚未核驗，不視為零入選。';retry.hidden=false;}
       finally{crossPending=false;}
     }
     cross.addEventListener('toggle',loadCross);retry.addEventListener('click',loadCross);
     function paintCross(){
       if(!report)return;
       const rows=report.byIndustry.get(menu.value),verified=report.coverage.filter(x=>x.status!=='unverified').length;
       crossStatus.textContent=menu.value+'｜'+data.date+'｜同日榜單 '+verified+'／6 套已核驗｜已核對範圍 '+rows.length+' 檔入選。'+
         ' 只計正式入選，部分或未核驗不代表未入選，也不是上漲機率。';
       coverage.replaceChildren();crossList.replaceChildren();
       for(const x of report.coverage)add(coverage,'li',webStrategyNames[x.strategy]+'：'+
         {complete:'完整市場核驗',partial:'部分市場核驗',unverified:'尚未核驗'}[x.status]);
       for(const x of rows){
         const item=add(crossList,'li');stockLabel(item,x);
         add(item,'span','｜'+x.strategies.map(t=>webStrategyNames[t.strategy]+(t.status==='partial'?'（部分市場）':'')).join('、')+'｜個股近 5 日估算 '+signed(x.net5));
       }
       if(!rows.length)add(crossList,'li','在已核對的範圍內，沒有這個產業的正式候選。');
     }
     const relSection=add(content,'details');relSection.hidden=true;
     add(relSection,'summary','個股相對資金強度 TOP 8');
     add(relSection,'p','近 5 日估算法人淨額 ÷ 同一檔、同一期間的官方實際成交金額。這個比例不是漲幅或勝率；只列正值，不足 8 檔就不補。');
     const relList=add(relSection,'ol');relList.setAttribute('data-stock-relative-rank','');
     const up=add(add(content,'details'),'summary','近 5 日買超 TOP 8'),dn=add(add(content,'details'),'summary','近 5 日賣超 TOP 8');
     const upList=add(up.parentElement,'ol'),dnList=add(dn.parentElement,'ol');
     const fmt=x=>x===null?'不適用':frac.format(x)+'%';
     function stockLabel(to,x){
       if(openStock){
         const button=add(to,'button',x.code+' '+x.name);button.type='button';
         button.setAttribute('data-chips-stock-link',x.code);
         button.setAttribute('aria-label','查最新個股研究 '+x.code+' '+x.name);
         button.addEventListener('click',()=>openStock(x.code));
       }else add(to,'span',x.code+' '+x.name);
     }
     function paint(){
       paintCross();paintCap();
       const r=groups.get(menu.value);
       desc.textContent=menu.value+'｜'+r.total+' 檔｜近 5 日估算淨額 '+signed(r.net)+'｜買超 '+r.buy.length+' 檔（'+fmt(r.buy.length/r.total*100)+'）／賣超 '+r.sell.length+' 檔／持平 '+(r.total-r.buy.length-r.sell.length)+' 檔。'+
         ' 前 3 大 '+fmt(r.top3)+'｜前 5 大 '+fmt(r.top5)+'。'+(r.top3===null?'本期沒有正淨買超，不能計算集中度。':'前 3 大占比越高，越不能把少數股票的買超解讀成整個產業都在轉強。');
       relList.replaceChildren();
       relSection.hidden=!breadth;if(!breadth)relSection.open=false;
       if(breadth){
         const ranking=breadth.relative;
         if(ranking===null)add(relList,'li','此期沒有完整的官方實際成交金額，不顯示排行。');
         else if(!ranking.length)add(relList,'li','目前無正值符合。');
         else for(const x of ranking.slice(0,8)){
           const li=add(relList,'li');stockLabel(li,x);
           add(li,'span','｜相對資金 '+fmt(x.pct)+'｜估算淨額 '+signed(x.estimatedYi)+'｜實際成交 '+frac.format(x.turnoverTwd/1e8)+' 億');
         }
       }
       for(const [list,rows] of [[upList,r.buy],[dnList,r.sell]]){
         list.replaceChildren();
         for(const x of rows.slice(0,8)){
           const li=add(list,'li');
           stockLabel(li,x);
           const price=breadth?.byCode.get(x.code);
           add(li,'span','｜估算 '+signed(x.net5)+(price?'｜收盤 '+frac.format(price.close)+'／月線 '+frac.format(price.ma20)+(price.above?'（站上）':'（未站上）'):''));
         }
         if(!rows.length)add(list,'li','此期間沒有符合條件的股票。');
       }
     }
     menu.addEventListener('change',()=>{
       sequence++;breadth=null;
       if(breadthButton){breadthButton.disabled=false;breadthStatus.textContent='可核對 '+menu.value+' 站上月線家數。';}
       paint();
     });paint();rendered=true;
     status.textContent='籌碼日期 '+data.date+'｜近 5 日 '+data.dates.at(-5)+' 至 '+data.date+'｜共 '+groups.size+' 個板塊'+(health.latest!==data.date?'｜歷史資料，非最新交易日':'');
   }catch(_){content.replaceChildren();status.textContent='資料尚未核驗，暫不顯示集中度。可重新展開重試。';}
   finally{loading=false;}
 }
 host.addEventListener('toggle',start);
}
