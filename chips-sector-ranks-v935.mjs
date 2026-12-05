import {validatePriceRelative} from './chips-sector-relative-price-v935.mjs';
import {CHIPS_PERIODS,periodPoints} from './chips-periodic-v935.mjs';
const sum=a=>a.reduce((s,x)=>s+x,0),isNum=Number.isFinite;
const median=a=>{const n=[...a].sort((x,y)=>x-y),m=n.length>>1;return n.length%2?n[m]:(n[m-1]+n[m])/2;};
const sign=x=>Math.abs(x)<=1e-9?0:Math.sign(x);
const percent=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const shown=(x,suffix='')=>x==null?'尚未核驗':(x>0?'+':'')+percent.format(x)+suffix;
export const sectorSignalsVersion='V935_CHIPS_SECTOR_SIGNALS_V1';
export const rankKinds={
 inflow:['法人資金流入','此期間正的估算法人淨額，按金額由大到小。'],
 outflow:['法人資金流出','此期間負的估算法人淨額，按賣超金額由大到小。'],
 acceleration:['資金加速度','此期間日均估算淨額減 20 日日均，只列正值。正值也可能只是賣超減少。'],
 relative:['相對資金強度','此期間估算淨額 ÷ 同一批股票同期實際成交金額，只列正值。'],
 sustained:['法人持續買超','從最新交易日往回數，連續淨買超天數，同天數再比較期間金額。'],
 low:['低位階轉強觀察','固定用近 5 日：前 5 日估算淨額非正、近 5 日轉正，個股 5 日報酬中位數為正，與月線乖離中位數介於 −5% 到 +3%。這是觀察門檻，不是反轉確認。']
};
export function computeSectorSignals(ledgers){
 if(!Array.isArray(ledgers)||!ledgers.length)return null;
 const groups=new Set(),all=new Set();
 const rows=[];
 for(const {sector:name,stocks} of ledgers){
   if(typeof name!=='string'||!name||groups.has(name)||!Array.isArray(stocks)||!stocks.length)return null;
   groups.add(name);
   const gaps=[],returns=[],breadth=Object.fromEntries(CHIPS_PERIODS.map(n=>[n,{buy:0,sell:0}]));
   for(const {code,closes,rows} of stocks){
     if(!/^\d{4}$/.test(code)||all.has(code)||!Array.isArray(closes)||closes.length!==20||
        closes.some(x=>!isNum(x)||x<=0)||!Array.isArray(rows)||rows.length!==20||rows.some(x=>!isNum(x?.[3])))return null;
     all.add(code);const last=closes.at(-1);
     gaps.push(100*(last/(sum(closes)/20)-1));returns.push(100*(last/closes.at(-6)-1));
     for(const n of CHIPS_PERIODS){
       const s=sign(sum(rows.slice(-n).map(x=>x[3])));
       if(s>0)breadth[n].buy++;
       if(s<0)breadth[n].sell++;
     }
   }
   rows.push({name,members:stocks.length,ma20Above:gaps.filter(x=>x>1e-8).length,
     medianGapPct:median(gaps),medianReturn5Pct:median(returns),breadth});
 }
 return {schema:sectorSignalsVersion,cohort:all.size,rows};
}
export function validateSectorSignals(data,parent){
 const s=parent?.sectorSignals;
 if(!s||s.schema!==sectorSignalsVersion||parent.tradeDate!==data.date||s.cohort!==data.cohort||
    !Array.isArray(s.rows)||s.rows.length!==data.buckets.length)return null;
 const by=new Map(s.rows.map(x=>[x.name,x]));
 if(by.size!==s.rows.length||!data.buckets.every(({name,members})=>{
    const x=by.get(name);
    return x?.members===members&&Number.isSafeInteger(x.ma20Above)&&x.ma20Above>=0&&x.ma20Above<=members&&
      isNum(x.medianGapPct)&&isNum(x.medianReturn5Pct)&&CHIPS_PERIODS.every(n=>{
        const {buy,sell}=x.breadth?.[n]??{};
        return Number.isSafeInteger(buy)&&Number.isSafeInteger(sell)&&buy>=0&&sell>=0&&buy+sell<=members;
      });
 }))return null;
 return by;
}
export function sectorRanking(kind,n,data,relative,parent,math){
 if(!Object.hasOwn(rankKinds,kind)||!CHIPS_PERIODS.includes(n)||!data?.date)return null;
 const base=periodPoints(data,n,math);
 const stats=validateSectorSignals(data,parent);
 const prices=validatePriceRelative(data,parent);
 if(kind==='low'&&!stats)return null;
 const rel=relative?.date===data.date&&relative.cohort===data.cohort&&Array.isArray(relative.rows)?new Map(relative.rows.map(r=>[r.name,r])):null;
 if(kind==='relative'&&(!rel||rel.size!==data.buckets.length||!data.buckets.every(b=>{
   const r=rel.get(b.name);return r?.members===b.members&&isNum(r.periods?.[n]?.pct);
 })))return null;
 const key=(r)=>kind==='outflow'?-r.net:kind==='acceleration'?r.accel:kind==='relative'?r.relative:
   kind==='sustained'?r.streak:kind==='low'?r.latest5:r.net;
 const ranking=rows=>rows.filter(r=>key(r)>0).sort((a,b)=>key(b)-key(a)||(kind==='sustained'?b.net-a.net:0)||a.name.localeCompare(b.name,'zh-TW'));
 const rows=base.points.map((p,i)=>{
   const b=data.buckets[i],s=stats?.get(p.name),relValue=rel?.get(p.name)?.periods?.[n]?.pct;
   let streak=0;for(let k=19;k>=20-n&&sign(b.flows[k])>0;k--)streak++;
   return {...p,streak,latest5:sum(b.flows.slice(-5)),prior5:sum(b.flows.slice(-10,-5)),
     windows:Object.fromEntries(CHIPS_PERIODS.map(k=>[k,sum(b.flows.slice(-k))])),
     relative:relValue??null,priceCompare:prices?.get(p.name)?.periods[n]??null,buy:s?.breadth[n].buy??null,sell:s?.breadth[n].sell??null,
     above:s?.ma20Above??null,gap:s?.medianGapPct??null,return5:s?.medianReturn5Pct??null};
 });
 const candidates=kind==='low'?rows.filter(r=>sign(r.prior5)<=0&&sign(r.latest5)>0&&r.return5>0&&r.gap>=-5&&r.gap<=3):rows;
 const before=new Map();
 if(['inflow','outflow','acceleration'].includes(kind)&&rows.every(x=>x.previous)){
   for(const [i,x] of ranking(rows.map(x=>({...x.previous,name:x.name}))).entries())before.set(x.name,i+1);
 }
 return ranking(candidates).map((x,i)=>({...x,metric:key(x),rank:i+1,change:before.has(x.name)?before.get(x.name)-(i+1):null}));
}
export function mountSectorRanks(host,{health,sector,math,loadPeriods,loadRelative,loadInstitution}){
 const add=(to,tag,text)=>{const x=host.ownerDocument.createElement(tag);if(text!==undefined)x.textContent=text;to.append(x);return x;};
 add(host,'summary','06｜板塊資金強弱 TOP 8');
 const notice=add(host,'p','正在準備板塊排行。');notice.setAttribute('role','status');
 const area=add(host,'div');let ready=false,busy=false;
 // Default preview is from the small sector summary. Load the shared stock cohort only on user request.
 const load=add(host,'button','載入六種完整榜單');load.type='button';load.className='mini-btn';
 notice.textContent='先看戰情室金額摘要，點按鈕再核對六種榜單的共同樣本。';
 const preview=add(host,'div');
 if(sector?.productionReady===true&&sector.tradeDate===health.chipsDate){
   const leaders=sector.sectors.filter(r=>isNum(r.net5dYi)&&r.net5dYi>0)
     .sort((a,b)=>b.net5dYi-a.net5dYi||a.name.localeCompare(b.name,'zh-TW')).slice(0,8);
   add(preview,'p',sector.tradeDate+'｜近 5 日估算淨買超前 8（共同樣本）'+(health.latest!==sector.tradeDate?'｜歷史資料':''));
   if(leaders.length){
     const list=add(preview,'ol');
     for(const r of leaders)add(list,'li',r.name+'：'+shown(r.net5dYi,' 億元'));
   }else add(preview,'p','沒有符合條件的板塊。');
 }

 load.addEventListener('click',async()=>{
   if(ready||busy)return;busy=true;load.disabled=true;notice.textContent='正在核對相同交易日與產業樣本。';
   try{
    const data=await loadPeriods();
    const [relative,parent]=await Promise.all([loadRelative(data).catch(()=>null),loadInstitution().catch(()=>null)]);
    if(!host.isConnected)return;
    const menu=(label,options)=>{const select=add(add(area,'label',label+' '),'select');
      for(const [value,text] of options)add(select,'option',text).value=value;return select;};
    const kind=menu('排行榜類型',Object.entries(rankKinds).map(([k,[label]])=>[k,label]));
    const n=menu('排行統計期間',CHIPS_PERIODS.map(k=>[k,'近 '+k+' 日']));n.value='5';
    const scope=menu('顯示完整榜單',[['8','TOP 8'],['all','完整榜單']]);
    const detail=add(area,'p');detail.setAttribute('data-sector-ranking-rule','');
    const results=add(area,'ol');results.setAttribute('data-sector-ranking-results','');
    const draw=()=>{
      const term=Number(n.value),k=kind.value,rows=sectorRanking(k,term,data,relative,parent,math);
      results.replaceChildren();detail.textContent=rankKinds[k][1];
      if(!rows){notice.textContent='此榜單資料尚未核驗，沒有以零或舊資料替代。';return;}
      const stale=health.latest!==data.date;
      notice.textContent=data.date+'｜'+data.cohort+' 檔共同樣本，非全市場｜'+rows.length+' 個板塊符合'+(stale?'｜歷史資料，不是最新交易日':'');
      for(const r of rows.slice(0,scope.value==='all'?Infinity:8)){
        const li=add(results,'li'),changed=r.change===null?'尚未核驗':r.change>0?'上升 '+r.change+' 名':r.change<0?'下降 '+(-r.change)+' 名':'持平';
        add(li,'strong',r.name+'｜第 '+r.rank+' 名');
        add(li,'p','【目前狀況】'+CHIPS_PERIODS.map(x=>x+' 日 '+shown(r.windows[x],' 億')).join('｜')+'；動能差 '+shown(r.accel,' 億／日')+'；相對資金 '+shown(r.relative,'%')+'；連續買超 '+r.streak+' 日（最多回看所選期間）。');
        add(li,'p','【白話解讀】'+r.members+' 檔；買超 '+(r.buy??'尚未核驗')+'、賣超 '+(r.sell??'尚未核驗')+'；買超占 '+shown(r.buy===null?null:100*r.buy/r.members,'%').replace(/^\+/,'')+'；站上月線 '+shown(r.above===null?null:100*r.above/r.members,'%').replace(/^\+/,'')+'；排名變化 '+changed+'。');
        const q=r.priceCompare;
        add(li,'p',q?.relativePct!=null?'【相對大盤】'+q.from+' → '+data.date+'，板塊樣本股等權漲跌 '+shown(q.sectorPct,'%')+
          '，加權指數 '+shown(q.taiexPct,'%')+'，相差 '+shown(q.relativePct,' 個百分點')+'（'+q.samples+'／'+r.members+
          ' 檔，除權息排除 '+q.excluded+' 檔、資料不足 '+q.missing+' 檔）。這是收盤價比較，不含股息、不代表所有股票都同步。':
          '【相對大盤】資料尚未核驗或可比股票不足 80%，不以零替代。');
        if(k==='low')add(li,'p','【判斷原因】前 5 日 '+shown(r.prior5,' 億')+'，近 5 日 '+shown(r.latest5,' 億')+'；近 5 日股價漲跌中位數 '+shown(r.return5,'%')+'，月線乖離中位數 '+shown(r.gap,'%')+'。');
        add(li,'p','【風險提醒】估算金額不等同實際資金流；下一交易日可查看資金是否延續、更多股票是否同步。');
      }
      if(!rows.length)add(results,'li','目前沒有符合條件的產業，不補名額。');
    };
    for(const x of [kind,n,scope])x.addEventListener('change',draw);draw();ready=true;load.hidden=true;preview.hidden=true;
   }catch(_){area.replaceChildren();notice.textContent='排行來源核驗未完成，可重新載入。';}
   finally{busy=false;load.disabled=false;}
 });
}
