import {webStrategyNames} from './web-strategy-rank-archive-v932.mjs';

const IDs=Object.keys(webStrategyNames).map(Number);
const number=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});

// Inputs are the date- and SHA-validated formal archives and the audited common chip cohort.
export function measureResonance(date,ranks,periods,{minimumMatches=2}={}){
  if(![1,2].includes(minimumMatches))return null;
  if(!date||date!==periods?.date||!Array.isArray(ranks)||ranks.length!==IDs.length||
     !Array.isArray(periods.buckets))return null;
  const stocks=new Map(),sectorCodes=new Set();
  for(const {name,companies} of periods.buckets){
    if(typeof name!=='string'||!name||sectorCodes.has(name)||!Array.isArray(companies)||!companies.length)return null;
    sectorCodes.add(name);
    if(companies.some(x=>!/^\d{4}$/.test(x?.code)||!Number.isFinite(x.net5)))return null;
    const net5=companies.reduce((sum,c)=>sum+c.net5,0);
    for(const c of companies){
      if(stocks.has(c.code))return null;
      stocks.set(c.code,{sector:name,sectorNet5:net5,net5:c.net5});
    }
  }
  if(!stocks.size||stocks.size!==periods.cohort)return null;
  const hits=new Map(),inconsistent=new Set(),seen=new Set(),coverage=[];
  for(const entry of ranks){
    const {strategy,status,rows}=entry??{};
    if(!IDs.includes(strategy)||seen.has(strategy)||!['complete','partial','unverified'].includes(status))return null;
    seen.add(strategy);
    const verified=status!=='unverified'&&entry.date===date&&Array.isArray(rows);
    coverage.push({strategy,status:verified?status:'unverified'});
    if(!verified)continue;
    const rankCodes=new Set();
    for(const row of rows){
      if(!/^\d{4,6}$/.test(row?.code)||rankCodes.has(row.code)||!Number.isFinite(row.close)||row.close<=0||
         typeof row.name!=='string'||!row.name.trim()||typeof row.date!=='string'||row.date.replaceAll('-','')!==date.replaceAll('-',''))return null;
      rankCodes.add(row.code);
      if(!stocks.has(row.code))continue;
      if(!hits.has(row.code))hits.set(row.code,{code:row.code,name:row.name,close:row.close,...stocks.get(row.code),strategies:[]});
      const hit=hits.get(row.code);
      if(hit.close!==row.close){inconsistent.add(row.code);continue;}
      hit.strategies.push({strategy,status});
    }
  }
  const matches=[...hits.values()].filter(x=>x.strategies.length>=minimumMatches&&!inconsistent.has(x.code));
  for(const item of matches)item.strategies.sort((a,b)=>a.strategy-b.strategy);
  matches.sort((a,b)=>b.strategies.length-a.strategies.length||b.net5-a.net5||a.code.localeCompare(b.code));
  coverage.sort((a,b)=>a.strategy-b.strategy);
  return {date,cohort:stocks.size,coverage,matches,inconsistent:inconsistent.size};
}

export function mountResonance(host,{health,loadRanks,loadPeriods,openStock}){
  const add=(to,tag,text)=>{const node=host.ownerDocument.createElement(tag);if(text!==undefined)node.textContent=text;to.append(node);return node;};
  add(host,'summary','11｜六套策略籌碼共振');
  const note=add(host,'p','展開才核對當日榜單。');note.setAttribute('role','status');
  const body=add(host,'div');
  let pending=false,ready=false;
  async function start(){
    if(!host.open||pending||ready)return;
    if(!['partial','complete'].includes(health.status)||!health.latest||health.chipsDate!==health.latest){
      note.textContent='籌碼與最新交易日不一致或資料不足，暫不顯示共振。';return;
    }
    pending=true;note.textContent='正在核對同日榜單及籌碼樣本。';
    try{
      const [ranks,periods]=await Promise.all([loadRanks(),loadPeriods()]);
      if(!host.isConnected)return;
      const r=measureResonance(health.latest,ranks,periods);
      if(!r)throw Error('共振資料不一致');
      const verified=r.coverage.filter(x=>x.status!=='unverified').length;
      const full=r.coverage.filter(x=>x.status==='complete').length;
      note.textContent=r.date+'｜同日榜單核驗 '+verified+'／6 套，其中 '+full+' 套為完整市場；籌碼樣本 '+number.format(r.cohort)+' 檔。';
      const list=add(body,'ul');
      for(const {strategy,status} of r.coverage)add(list,'li',webStrategyNames[strategy]+'：'+
        {complete:'完整市場核驗',partial:'部分市場核驗',unverified:'尚未核驗，不引用舊日資料'}[status]);
      add(body,'p','【判斷原因】只取同日正式榜單中至少兩套正式入選，且能配對籌碼的股票。觀察名單不計入。');
      add(body,'p','【風險提醒】未核驗或部分掃描不等於未入選；多套入選也不是上漲機率。收盤價有衝突的股票不列入。');
      if(r.inconsistent)add(body,'p','有 '+r.inconsistent+' 檔榜單收盤不一致，已排除。');
      if(!r.matches.length)add(body,'p',verified<2?'同日已核驗榜單少於兩套，無法判斷。':'已核對範圍內，目前沒有符合條件的股票。');
      const flow=x=>x===0?'估算持平':(x>0?'估算淨買超 ':'估算淨賣超 ')+number.format(Math.abs(x))+' 億元';
      const draw=(target,rows)=>{
        const ol=add(target,'ol');
        for(const x of rows){
          const li=add(ol,'li'),button=add(li,'button',x.code+' '+x.name);
          button.type='button';button.setAttribute('data-resonance-stock',x.code);
          button.addEventListener('click',()=>openStock?.(x.code));
          add(li,'span','｜榜單收盤 '+number.format(x.close)+' 元｜'+x.sector);
          add(li,'p','【目前狀況】'+x.strategies.map(m=>webStrategyNames[m.strategy]+(m.status==='partial'?'（部分市場）':'')).join('、')+'。');
          add(li,'p','【白話解讀】個股近 5 日'+flow(x.net5)+'；同行業近 5 日'+flow(x.sectorNet5)+'（共同樣本）。兩者不一定同方向。');
          add(li,'p','【後續觀察】下一交易日重查價格是否守住生命線；神奇 K 線、三叉戟與突破品質請點個股查詢，本區尚未核驗這些價位。');
        }
      };
      if(r.matches.length)draw(body,r.matches.slice(0,8));
      if(r.matches.length>8){const more=add(body,'details');add(more,'summary','完整名單（'+r.matches.length+' 檔）');draw(more,r.matches);}
      ready=true;
    }catch(_){body.replaceChildren();note.textContent='共振資料核對未完成。展開可再試，不引用舊榜單。';}
    finally{pending=false;}
  }
  host.addEventListener('toggle',start);
}
