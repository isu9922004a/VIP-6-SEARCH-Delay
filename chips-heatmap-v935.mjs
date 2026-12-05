// Render only the fixed cohort already checked against the published stock/sector manifests.
const magnitude=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:4,signDisplay:'exceptZero'});
const money=n=>{
  if(!Number.isFinite(n))return '※ 資料不足';
  if(n!==0&&Math.abs(n)<0.0001)return (n>0?'+':'−')+'<0.0001 億';
  return magnitude.format(n)+' 億';
};
const seriesSign=n=>Number.isFinite(n)?Math.sign(n):null;
export function heatmapRun(flows,i){
  const sign=seriesSign(flows[i]);
  if(sign===null)return {sign:null,n:0,capped:false,turn:null};
  const prev=seriesSign(flows[i-1]);
  const turn=sign&&prev===-sign?(sign>0?'負轉正':'正轉負'):null;
  let n=0;
  if(sign)while(i-n>=0&&seriesSign(flows[i-n])===sign)n++;
  return {sign,n,capped:!!sign&&(i-n<0||seriesSign(flows[i-n])===null),turn};
}
export function makeHeatmap(data){
  const dates=data.dates;
  if(!Array.isArray(dates)||dates.length!==20||dates.at(-1)!==data.date||
    !dates.every((d,i)=>/^\d{4}-\d\d-\d\d$/.test(d)&&(!i||dates[i-1]<d))||
    !Array.isArray(data.buckets)||!data.buckets.length)throw Error('熱力圖沒有核驗過的 20 日範圍');
  const rows=data.buckets.map(({name,members,flows})=>{
    const cells=dates.map((_,i)=>members>0&&Number.isFinite(flows?.[i])?flows[i]:null);
    const recent=cells.slice(-5);
    return {name,members,cells,net5:recent.every(Number.isFinite)?recent.reduce((a,b)=>a+b,0):null,run:heatmapRun(cells,19)};
  });
  const vals=rows.flatMap(row=>row.cells).filter(Number.isFinite).map(Math.abs).filter(v=>v>=.1).sort((a,b)=>a-b);
  return {date:data.date,dates:[...dates],rows,cohort:data.cohort,strong:vals.length?vals[Math.ceil(.75*vals.length)-1]:null};
}
export function heatmapTone(v,strong,neutral=.1){
  if(!Number.isFinite(v))return 'missing';
  if(Math.abs(v)<neutral)return 'neutral';
  return (v>0?'in':'out')+(Number.isFinite(strong)&&Math.abs(v)>=strong?'-strong':'');
}
const tones={
  missing:['#384450','#f0f3f7','資料不足'],
  neutral:['#25394a','#f1f4f8','接近平衡'],
  in:['#edabaa','#3a1115','估算流入'],
  'in-strong':['#852839','#fff2ef','較大估算流入'],
  out:['#abe2bd','#10351f','估算流出'],
  'out-strong':['#166047','#effff4','較大估算流出']
};
const runText=({sign,n,capped,turn})=>{
  if(sign===null)return '資料不足，無法判斷連續天數';
  if(!sign)return '本日估算淨額為零，未計入連續買超或賣超';
  return (turn?'↔ '+turn+'｜':'')+(capped?'至少連續 ':'連續 ')+n+' 個交易日'+(sign>0?'買超':'賣超');
};
export function mountChipsHeatmap(host,{health,loadPeriods,loadRelative}){
  const doc=host.ownerDocument;
  function add(parent,tag,text){
    const elt=doc.createElement(tag);if(text!==undefined)elt.textContent=text;parent.append(elt);return elt;
  }
  add(host,'summary','07｜20 日板塊資金輪動熱力圖');
  const state=add(host,'p','展開後才載入已封存的盤後資料。');state.setAttribute('role','status');
  const retry=add(host,'button','重新核驗');retry.type='button';retry.className='mini-btn';retry.hidden=true;
  const body=add(host,'div');let pending=false,loaded=false;
  async function start(){
    if(!host.open||loaded||pending)return;
    pending=true;retry.hidden=true;state.textContent='正在核對已封存的 20 日板塊金額。';
    try{
      const data=await loadPeriods(),model=makeHeatmap(data);
      if(!host.isConnected)return;
      const bind=draw(model);loaded=true;
      if(loadRelative)loadRelative(data).then(m=>{if(m&&host.isConnected)bind(m);}).catch(()=>{});
    }catch(_){
      body.replaceChildren();
      state.textContent='※ 20 日資料尚未核驗，暫不顯示熱力圖；沒有用其他日期或零值替代。';
      retry.hidden=false;
    }finally{pending=false;}
  }
  host.addEventListener('toggle',start);retry.addEventListener('click',start);
  function draw({date,dates,rows,cohort,strong}){
    state.textContent='資料截止 '+date+'｜'+cohort.toLocaleString('zh-TW')+' 檔共同樣本｜'+rows.length+' 個板塊'+(health.latest!==date?'｜歷史資料，非最新交易日':'');
    const guide=add(body,'p');
    add(body,'p','【判斷原因】用同一批有完整資料的股票，回看 20 日，以本次發布的產業分類加總。估算＝收盤價 × 法人淨買賣股數；不是實際成交金額。');
    const warning=add(body,'p','【風險提醒】不代表全市場。相對資金強度暫不顯示：同一批股票、同一交易日的官方成交金額尚未核驗。');
    const legend=add(body,'p');
    const modeLabel=add(body,'label','熱力圖顯示 ');modeLabel.hidden=true;
    const mode=add(modeLabel,'select');
    add(mode,'option','估算淨額（億元）').value='money';
    add(mode,'option','相對資金強度（%）').value='relative';
    let relative=null;
    const pct=v=>Number.isFinite(v)?(v!==0&&Math.abs(v)<.0001?(v>0?'+':'−')+'<0.0001':magnitude.format(v))+'%':'※ 資料不足';
    const chosen=()=>mode.value==='relative'&&relative;
    const ratio=(row,i)=>relative?.get(row.name)?.days[i]?.pct;
    const metric=(row,i)=>chosen()?ratio(row,i):row.cells[i];
    const formatted=value=>chosen()?pct(value):money(value);
    const rowOrder=add(add(body,'label','板塊排序 '),'select');rowOrder.setAttribute('style','color:#fff;background:#102233;border:1px solid #947541;padding:5px');
    for(const [id,label] of [['default','原板塊順序'],['today','最新日估算淨額'],['week','近五日估算淨額'],['streak','連續買／賣超天數']])add(rowOrder,'option',label).value=id;
    const detail=add(body,'p');detail.setAttribute('role','status');detail.setAttribute('data-heat-detail','');
    const pane=add(body,'div');pane.style.cssText='overflow:auto;max-width:100%;max-height:540px;position:relative';
    const table=add(pane,'table');table.setAttribute('data-heat-grid','');table.style.cssText='border-spacing:2px;width:max-content;color:#fff;font-size:12px';
    const cap=add(table,'caption');cap.style.cssText='text-align:left;padding:4px';
    const head=add(add(table,'thead'),'tr');
    function pin(el,top){el.style.cssText='position:sticky;'+(top?'top:0;':'')+'left:0;z-index:'+(top?3:1)+';background:#172c40;padding:5px;text-align:left;min-width:100px';}
    const corner=add(head,'th','板塊');corner.scope='col';pin(corner,true);
    for(const day of [...dates].reverse()){
      const h=add(head,'th',day.slice(5));h.scope='col';h.title=day;h.style.cssText='position:sticky;top:0;z-index:2;background:#172c40;min-width:64px';
    }
    const grid=add(table,'tbody');let selected=null,buttons=[];
    function select(btn,row,i,focus=false){
      if(selected){selected.tabIndex=-1;selected.removeAttribute('aria-current');}
      selected=btn;btn.tabIndex=0;btn.setAttribute('aria-current','true');
      const run=heatmapRun(row.cells,i);
      detail.textContent=row.name+'｜'+dates[i]+'｜'+formatted(metric(row,i))+'｜'+runText(run)+'。'+(run.turn?'下一日可觀察是否維持新方向，不等於股價反轉。':'下一日可觀察買賣方向是否延續。');
      if(focus)btn.focus();
    }
    const compare=(a,b)=>Number.isFinite(b)?Number.isFinite(a)?b-a:1:Number.isFinite(a)?-1:0;
    function paint(){
      grid.replaceChildren();buttons=[];selected=null;
      const v=rowOrder.value, rel=chosen(),neutral=rel?0.05:0.1;
      const magnitudes=rel?[...rel.values()].flatMap(r=>r.days.map(d=>Math.abs(d.pct))).filter(x=>x>=neutral).sort((a,b)=>a-b):[];
      const boundary=rel?(magnitudes.length?magnitudes[Math.ceil(magnitudes.length*.75)-1]:null):strong;
      guide.textContent='【怎麼看】紅色是法人估算買超、綠色是估算賣超，深色表示'+(rel?'比率絕對值':'金額絕對值')+'較大，不是漲跌。點格子可看日期、數值、連續買賣超和是否轉向。';
      cap.textContent=(rel?'相對資金強度（%）':'估算法人淨買賣超（億元）')+'：最新交易日在左，可左右滑動。';
      legend.textContent='灰色※：資料不足｜中性：絕對值低於 '+(rel?'0.05%':'0.1 億')+
        (Number.isFinite(boundary)?'｜深色：絕對值達 '+formatted(boundary)+'（非中性值第 75 百分位）':'');
      rowOrder.options[1].textContent=rel?'最新日相對資金強度':'最新日估算淨額';
      rowOrder.options[2].textContent=rel?'近五日相對資金強度':'近五日估算淨額';
      const ranked=[...rows];
      if(v!=='default')ranked.sort((a,b)=>v==='today'?compare(metric(a,19),metric(b,19)):v==='week'?compare(rel?relative.get(a.name).periods[5].pct:a.net5,rel?relative.get(b.name).periods[5].pct:b.net5):b.run.n-a.run.n);
      ranked.forEach((row,r)=>{
        const tr=add(grid,'tr'),th=add(tr,'th',row.name);th.scope='row';pin(th,false);
        buttons[r]=[];
        [...dates].reverse().forEach((_,j)=>{
          const i=19-j,value=metric(row,i),style=tones[heatmapTone(value,boundary,neutral)],run=heatmapRun(row.cells,i);
          const btn=add(add(tr,'td'),'button',formatted(value).replace(' 億','')+(run.turn?' ↔':''));
          buttons[r][j]=btn;btn.type='button';btn.tabIndex=-1;
          btn.dataset.heatDay=dates[i];btn.dataset.heatSector=row.name;
          btn.setAttribute('aria-label',row.name+' '+dates[i]+ ' '+formatted(value)+' '+style[2]+' '+runText(run));
          btn.style.cssText='color:'+style[1]+';background:'+style[0]+';border:1px solid #657686;border-radius:4px;min-height:30px;width:100%;min-width:64px;font-size:inherit;white-space:nowrap';
          btn.addEventListener('focus',()=>select(btn,row,i));
          btn.addEventListener('click',()=>select(btn,row,i,true));
          btn.addEventListener('keydown',event=>{
            const next={ArrowLeft:[r,j-1],ArrowRight:[r,j+1],ArrowUp:[r-1,j],ArrowDown:[r+1,j]}[event.key];
            if(next&&buttons[next[0]]?.[next[1]]){event.preventDefault();buttons[next[0]][next[1]].focus();}
          });
        });
      });
      select(buttons[0][0],ranked[0],19);
    }
    rowOrder.addEventListener('change',paint);mode.addEventListener('change',paint);paint();
    return data=>{
      relative=new Map(data.rows.map(item=>[item.name,item]));modeLabel.hidden=false;
      warning.textContent='【風險提醒】相對資金強度＝同一批股票估算淨額 ÷ 同期實際成交金額。不是漲跌幅、勝率或全市場資金；成交量較小的產業也可能有較大的比率。';
      const rank=add(body,'details');add(rank,'summary','相對資金強度排行榜｜TOP 8／完整榜單');
      const days=add(add(rank,'label','統計週期 '),'select');
      for(const n of [1,3,5,10,20])add(days,'option','近 '+n+' 日').value=n;
      days.value='5';
      const count=add(add(rank,'label','榜單範圍 '),'select');
      add(count,'option','TOP 8').value='8';add(count,'option','全部板塊').value=rows.length;
      const list=add(rank,'ol');
      const rankPaint=()=>{
        const n=Number(days.value);
        list.replaceChildren();
        for(const row of [...relative.values()].sort((a,b)=>b.periods[n].pct-a.periods[n].pct).slice(0,Number(count.value))){
          add(list,'li',row.name+'｜'+pct(row.periods[n].pct)+'｜'+row.members+' 檔｜實際成交 '+money(row.periods[n].turnoverTwd/1e8));
        }
      };
      days.addEventListener('change',rankPaint);count.addEventListener('change',rankPaint);rankPaint();
    };
  }
}
