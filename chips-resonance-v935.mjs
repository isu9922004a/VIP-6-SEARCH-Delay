import {calculateChipQuality} from './chips-quality-v935.mjs';
import {verifyRisk,riskRules} from './chips-risk-v935.mjs';
import {validateCreditAsset} from './chips-margin-v935.mjs';
import {verifyFalseBreakBoard} from './chips-false-breakout-v935.mjs';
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

// Use only the date/hash-validated industry ledger already loaded by the official chips view.
export function buildResonanceDetail({stock,ledger,parent,health,date}){
  if(!stock||date!==health?.latest||date!==health.chipsDate||parent?.tradeDate!==date||ledger?.tradeDate!==date||
    stock.sector!==ledger.sector||ledger.releaseId!==parent.releaseId||ledger.sourceSnapshotHash!==parent.sourceSnapshotHash||
    !Array.isArray(parent.dates)||parent.dates.length!==20||parent.dates.some((d,i)=>ledger.dates?.[i]!==d))return null;
  const exact=ledger.stocks?.filter(s=>s.code===stock.code);
  const quote=exact?.length===1?exact[0]:null,closes=quote?.closes;
  if(closes?.length!==20||closes.at(-1)!==stock.close||!Number.isFinite(closes.at(-2))||closes.at(-2)<=0)return null;
  const quality=calculateChipQuality(ledger,stock.code,date);
  const risk=verifyRisk(parent,health);
  const hit=risk?.stocks.find(x=>x.code===stock.code);
  const matchedRisk=hit?hit.sector===stock.sector&&hit.raw.close===stock.close:!!risk;
  const flags=matchedRisk?(hit?.hits??[]).filter(x=>x!=='recovery'):[];
  const concentration=risk?.sectors.some(x=>x.sector===stock.sector)??null;
  const credit=validateCreditAsset(parent,health),row=credit?.rows.get(stock.code);
  const margin=credit?.data.alerts.some(x=>x.code===stock.code&&x.sector===stock.sector)?'alert':row?.[4]>0?'not-triggered':'unverified';
  const breakout=verifyFalseBreakBoard(parent,health)?.alerts
    .find(x=>x.code===stock.code&&x.sector===stock.sector&&x.raw.close===stock.close)??null;
  return {date,code:stock.code,close:stock.close,dailyPct:100*(stock.close/closes.at(-2)-1),
    quality,flags,riskVerified:matchedRisk,concentration,margin,breakout};
}

export function mountResonance(host,{health,loadRanks,loadPeriods,loadInstitution,loadStocks,openStock}){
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
          if(loadInstitution&&loadStocks){
            const panel=add(li,'details');panel.dataset.resonanceDetail=x.code;
            add(panel,'summary','核對同日籌碼品質與風險');
            const detail=add(panel,'div');let loading=false,done=false;
            panel.addEventListener('toggle',async()=>{
              if(!panel.open||loading||done)return;
              loading=true;detail.textContent='正在核對同日收盤與品質資料。';
              try{
                const parent=await loadInstitution();
                if(parent?.tradeDate!==r.date)throw Error('日期不符');
                const ledger=await loadStocks(parent,x.sector);
                if(!panel.isConnected)return;
                const q=buildResonanceDetail({stock:x,ledger,parent,health,date:r.date});
                if(!q)throw Error('無同日個股資料');
                detail.replaceChildren();detail.dataset.date=q.date;
                add(detail,'p','收盤漲跌 '+(q.dailyPct>0?'+':'')+number.format(q.dailyPct)+'%（未還原收盤價比較）。');
                add(detail,'p',q.quality?'籌碼品質 '+q.quality.score+'／100（'+q.quality.grade+' 級，實驗性評分，不是上漲機率）。':'籌碼品質：同日成交金額不足，不予評級。');
                add(detail,'p',q.riskVerified?'價格與籌碼警示：'+(q.flags.length?q.flags.map(k=>riskRules[k][0]).join('、'):'這次未觸發末升段、籌碼背離或爆量滯漲')+'。':'價格與籌碼警示：同日資料未核驗。');
                if(q.concentration)add(detail,'p','產業警示：產業資金集中在少數股票，不代表所有成員同步轉強。');
                add(detail,'p','融資過熱：'+{alert:'觸發本模型警示', 'not-triggered':'已核對，未觸發',unverified:'尚未核驗'}[q.margin]+'。');
                add(detail,'p',q.breakout?'假突破：已核驗觸發；盤後收盤低於頸線 '+number.format(q.breakout.raw.neckline)+' 元及前期生命線 '+number.format(q.breakout.raw.life)+' 元。':'假突破：這裡沒有可逐股核驗的警示，不視為安全。');
                done=true;
              }catch(_){detail.textContent='尚未取得一致的同日個股資料，不顯示分數或風險判斷。';}
              finally{loading=false;}
            });
          }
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
