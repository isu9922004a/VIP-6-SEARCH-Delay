import {loadEntryBoard,price,gapLabel} from './entry-board.mjs';
import {openingCheck} from './entry-guard.mjs';

const el=id=>document.getElementById(id);
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function metric(label,value){
  const box=node('div');
  box.append(node('small',label),node('b',value));
  return box;
}
const tabs=[
  ['突破待驗',r=>r.clean],['轉觀察',r=>r.guard?.watch],
  ['觸高未守',r=>r.rejected],['全部',()=>true]
];
function mount({date,rows,groups,totals:t,restrictionReady}){
  el('session').textContent=date+' 盤後';
  el('stats').append(metric('收盤突破',t.breakout),metric('突破待驗',t.clean),
    metric('突破後轉觀察',t.breakout-t.clean),metric('觸高未守',t.rejected));
  el('coverage').textContent='全市場 '+rows.length+' 檔，'+t.checked+' 檔通過價格、成交股數與流動性檢查，其中 '+t.watch+
    ' 檔列觀察（含未突破）。兩份官方資料近 11 日股數須一致，當日與前 5 日均量皆須達 1,000 張。'+(restrictionReady?'':'交易限制名單待核。');
  for(const g of groups)el('sector').add(new Option(g.sector+' · 待驗 '+g.clean+'/'+g.checked,g.sector));
  let active=0, selected;
  const query=el('query'),sector=el('sector'),opening=el('opening');
  const code=new URL(location.href).searchParams.get('code');
  const requested=rows.find(r=>r.code===code);
  if(requested){active=3;query.value=requested.code;}
  function simulate(){
    const input=opening.valueAsNumber;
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
    selected=row;
    el('details').hidden=!row;
    if(!row)return;
    const g=row.guard;
    el('stock').textContent=row.code+' '+row.name;
    el('name').textContent=(row.market==='TWSE'?'上市':'上櫃')+' · '+row.sector;
    el('stockPage').href='./?stock='+row.code;
    el('metrics').replaceChildren(metric('收盤',price(row.close)),metric('前 5 日高',price(g?.priorHigh)),
      metric('量比',g?price(g.volumeRatio)+' 倍':'—'),
      metric('收盤位置',g?Math.round(g.position*100)+'%':'—'),
      metric('上影占比',g?Math.round(g.wick*100)+'%':'—'),
      metric('當日漲跌',Number.isFinite(row.pct)?gapLabel(row.pct):'—'));
    el('reason').textContent=(g?.watch?'先觀察｜':!g?'暫不評估｜':'')+row.reason;
    el('reason').classList.toggle('warning',!g||g.watch);
    el('scenario').hidden=!g;
    opening.value='';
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
