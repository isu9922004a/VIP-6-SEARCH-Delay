import {openingContext,loadOpeningForecast,openingForecastLines,openingPlanLines} from './opening-forecast-v1.mjs?v=OPEN1';
import {loadEntryBoard,price,gapLabel} from './entry-board.mjs?v=OPEN1';
import {openingCheck} from './entry-guard.mjs';
import {atrFromValue,positionSize} from './atr-risk.mjs';

const el=id=>document.getElementById(id);
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function metric(label,value){
  const box=node('div');
  box.append(node('small',label),node('b',value));
  return box;
}
const amount=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
function showSize(answer,result){
  if(!result.ok){answer.textContent=result.error;return;}
  const {maxShares,lots,oddShares,riskPerShare,riskPctOfEntry,stopInAtr,atrHint}=result;
  answer.replaceChildren(node('b',`最多約 ${amount(maxShares)} 股（${amount(lots)} 張 ${oddShares} 股）`));
  if(result.cappedByCapital)answer.append(node('strong','股數已受本金上限限制'));
  const totals=node('div');
  totals.className='size-totals';
  totals.append(node('span',`預估投入 ${amount(result.estimatedCost)} 元`),
    node('span',`預估最大虧損 ${amount(result.estimatedMaxLoss)} 元`));
  answer.append(node('div',`每股風險 ${riskPerShare.toFixed(2)} 元（-${riskPctOfEntry.toFixed(1)}%）`),totals);
  if(atrHint){
    const hint=node('small',atrHint.replaceAll('×ATR',' 倍 ATR'));
    if(stopInAtr<1||stopInAtr>3)hint.className='warning';
    answer.append(hint);
  }
}
function setupSizing(){
  const entryField=el('entryPrice'),stopField=el('stopPrice'),capitalField=el('capital'),budgetField=el('riskBudget');
  const answer=el('sizeAnswer'),riskButtons=document.querySelectorAll('[data-risk]');
  const stopButtons=el('atrStops').children;
  let atr14=null,riskPercent=null,distances=null;
  function calculate(){
    const entry=entryField.valueAsNumber,stop=stopField.valueAsNumber;
    distances=atrFromValue(entry,atr14);
    for(const b of stopButtons)b.disabled=!(distances?.['stop'+b.dataset.atr+'x']>0);
    const capital=Number((capitalField.valueAsNumber*10000).toFixed(2));
    const hasCapital=capitalField.value!==''||capitalField.validity.badInput;
    if(riskPercent)budgetField.value=capital>0?Number((capital*riskPercent/100).toFixed(4)):'';
    for(const b of riskButtons)b.setAttribute('aria-pressed',String(Number(b.dataset.risk)===riskPercent));
    const budget=budgetField.value.trim();
    const riskBudget=/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(budget)?Number(budget.replaceAll(',','')):0;
    if(!(entry>0))answer.textContent='請輸入大於零的進場價。';
    else if((hasCapital||riskPercent)&&!(capital>0))answer.textContent='請輸入大於零的本金，或留空並直接填寫單筆最多賠的金額。';
    else if(!stopField.value&&!stopField.validity.badInput)answer.textContent='填入停損價與單筆最多賠的金額，即可算出股數上限。';
    else if(!(riskBudget>0))answer.textContent='請填入單筆最多賠的金額，或選擇本金比例。';
    else showSize(answer,positionSize({entry,stop,riskBudget,capital:hasCapital?capital:undefined,atr14}));
  }
  entryField.oninput=stopField.oninput=capitalField.oninput=calculate;
  budgetField.oninput=()=>{riskPercent=null;calculate();};
  for(const b of stopButtons)b.onclick=()=>{
    stopField.value=Number(distances['stop'+b.dataset.atr+'x'].toFixed(4));
    calculate();
  };
  for(const b of document.querySelectorAll('[data-capital]'))b.onclick=()=>{
    capitalField.value=b.dataset.capital;
    calculate();
  };
  for(const b of riskButtons)b.onclick=()=>{
    riskPercent=Number(b.dataset.risk);
    calculate();
    if(!(capitalField.valueAsNumber>0))capitalField.focus();
  };
  return {
    reset(close,atr){
      el('sizing').hidden=!(Number.isFinite(close)&&close>0);
      atr14=atr?.atr14??null;
      entryField.value=close??'';
      stopField.value='';
      calculate();
    },
    setOpening(value){
      if(entryField.value===String(value))return;
      entryField.value=value;
      calculate();
    }
  };
}
const tabs=[
  ['突破待驗',r=>r.clean],['轉觀察',r=>r.guard?.watch],
  ['觸高未守',r=>r.rejected],['全部',()=>true]
];
function mount({date,rows,groups,totals:t,restrictionReady,snapshotHash,historyManifestHash}){
  el('session').textContent=date+' 盤後';
  el('stats').append(metric('收盤突破',t.breakout),metric('突破待驗',t.clean),
    metric('突破後轉觀察',t.breakout-t.clean),metric('觸高未守',t.rejected));
  el('coverage').textContent='全市場 '+rows.length+' 檔，'+t.checked+' 檔通過價格、成交股數與流動性檢查，其中 '+t.watch+
    ' 檔列觀察（含未突破）。兩份官方資料近 11 日股數須一致，當日與前 5 日均量皆須達 1,000 張。'+(restrictionReady?'':'交易限制名單待核。');
  for(const g of groups)el('sector').add(new Option(g.sector+' · 待驗 '+g.clean+'/'+g.checked,g.sector));
  let active=0, selected, openingToken=0;
  const readText=async path=>{const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('FETCH');return r.text();};
  const query=el('query'),sector=el('sector'),opening=el('opening');
  const sizing=setupSizing();
  const code=new URL(location.href).searchParams.get('code');
  const requested=rows.find(r=>r.code===code);
  if(requested){active=3;query.value=requested.code;}
  function simulate(){
    const input=opening.valueAsNumber;
    sizing.setOpening(opening.validity.badInput?'':opening.value||selected.close);
    const result=openingCheck(selected.guard,input);
    const answer=el('answer');
    answer.classList.toggle('warning',!!result?.watch);
    if(!result){
      answer.textContent=opening.value||opening.validity.badInput?'請輸入大於零的開盤價。':'輸入開盤價，或選擇上方漲跌幅模擬。';
      return;
    }
    answer.replaceChildren(node('b',gapLabel(result.gapPct)+'　'+result.label),
      node('span',result.reasons.join('、')||'仍要確認盤中量價和原策略條件。'));
  }
  function detail(row,focus=false){
    selected=row;const token=++openingToken;
    el('details').hidden=!row;
    if(!row)return;
    const g=row.guard;
    // ATR measures price volatility independently of entry admission. Keep the original guard and scenario unchanged.
    const atr=row.atr14>0?atrFromValue(row.close,row.atr14):null;
    el('stock').textContent=row.code+' '+row.name;
    el('name').textContent=(row.market==='TWSE'?'上市':'上櫃')+' · '+row.sector;
    el('stockPage').href='./?stock='+row.code;
    el('metrics').replaceChildren(metric('收盤',price(row.close)),metric('前 5 日高',price(g?.priorHigh)),
      metric('量比',g?price(g.volumeRatio)+' 倍':'—'),
      metric('收盤位置',g?Math.round(g.position*100)+'%':'—'),
      metric('上影占比',g?Math.round(g.wick*100)+'%':'—'),
      metric('當日漲跌',Number.isFinite(row.pct)?gapLabel(row.pct):'—'),
      metric('日均波動 ATR(14)',atr?`${atr.atr14.toFixed(2)} 元（${atr.atrPct.toFixed(1)}%・${atr.label}）`:'—'));
    el('reason').textContent=(g?.watch?'先觀察｜':!g?'暫不評估｜':'')+row.reason;
    el('reason').classList.toggle('warning',!g||g.watch);
    el('openingPlan').replaceChildren(...openingPlanLines(row).map(t=>node('p',t)));
    el('openingForecast').replaceChildren(node('p','正在核對獨立開盤預測…'));
    (async()=>{let result;try{const context=await openingContext(readText,{symbol:row.code,market:row.market,asOf:date,close:row.close,snapshotHash,historyManifestHash,archiveSha256:row.archiveSha256});result=context&&await loadOpeningForecast(readText,context);}catch{}if(token===openingToken)el('openingForecast').replaceChildren(...openingForecastLines(result).map(t=>node('p',t)));})();
    el('scenario').hidden=!g;
    opening.value='';
    sizing.reset(row.close,atr);
    if(g)simulate();
    for(const b of el('results').children)b.setAttribute('aria-pressed',String(b.dataset.code===row.code));
    if(focus&&matchMedia('(max-width:800px)').matches)el('details').focus();
  }
  function render(){
    const key=query.value.trim().toUpperCase();
    const filtered=rows.filter(r=>tabs[active][1](r)&&(!sector.value||r.sector===sector.value)&&
      (!key||r.code.includes(key)||r.name.toUpperCase().includes(key)));
    const list=el('results');list.replaceChildren();
    for(const [i,b] of [...el('tabs').children].entries())b.setAttribute('aria-pressed',String(i===active));
    for(const r of filtered.slice(0,100)){
      const b=node('button'), name=node('span',r.code+' '+r.name);
      b.className='row';b.dataset.code=r.code;
      name.append(node('small',price(r.close)+' 元'));
      const status=node('span',!r.guard?'未納入':r.rejected?'觸高未守':r.guard.watch?'先觀察':r.clean?'突破待驗':'未突破');
      if(r.guard?.watch)status.className='warning';
      b.append(name,node('span',price(r.guard?.priorHigh)),status);
      b.onclick=()=>detail(r,true);
      list.append(b);
    }
    el('total').textContent=filtered.length?'共 '+filtered.length+' 檔，依成交金額排序'+(filtered.length>100?'，顯示前 100 檔，請搜尋縮小範圍。':'。'):'沒有符合的股票，請切換篩選條件。';
    detail(filtered[0]);
  }
  tabs.forEach(([label],i)=>{
    const b=node('button',label);
    b.onclick=()=>{active=i;query.value='';render();};
    el('tabs').append(b);
  });
  query.oninput=()=>{active=query.value?3:0;sector.value='';render();};
  sector.onchange=()=>{query.value='';render();};
  opening.oninput=simulate;
  for(const b of el('quick').children)b.onclick=()=>{
    opening.value=Number((selected.close*(100+Number(b.dataset.gap))/100).toFixed(5));
    simulate();
  };
  el('back').onclick=()=>{query.focus();el('list').scrollIntoView();};
  el('board').hidden=false;
  render();
  if(requested)detail(requested,true);
}
loadEntryBoard(async path=>{
  const response=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('FETCH');
  return response.text();
}).then(mount).catch(()=>{
  el('board').hidden=true;
  el('session').textContent='最新完成交易日資料尚未核驗，暫停試算。';
  const retry=node('button','重新核對');
  retry.onclick=()=>location.reload();
  el('session').append(retry);
});
