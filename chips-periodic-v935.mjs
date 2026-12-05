// Fixed, validated same-stock cohort; no inferred days and no zero-filling missing rows.
export const CHIPS_PERIODS=Object.freeze([1,3,5,10,20]);
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const sha=/^[a-f0-9]{64}$/;
const dateRx=/^\d{4}-\d\d-\d\d$/;
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};

export function assembleChipPeriods(sector,stock){
  assert(sector?.schema==='V930_CHIPS_SECTOR_V1'&&stock?.schema==='V930_CHIPS_STOCKS_V1'&&
    sector.productionReady===true&&stock.productionReady===true&&stock.tradeDate===sector.tradeDate&&
    /^[a-f0-9]{20}$/.test(sector.releaseId||'')&&sector.releaseId===stock.releaseId&&
    sha.test(sector.sourceSnapshotHash||'')&&sector.sourceSnapshotHash===stock.sourceSnapshotHash,'板塊與個股籌碼發布版本不同');
  const dates=sector.dates;
  assert(Array.isArray(dates)&&dates.length===20&&dates.at(-1)===sector.tradeDate&&
    stock.dates?.length===20&&dates.every((d,i)=>dateRx.test(d)&&d===stock.dates[i]&&(!i||d>dates[i-1])),'20 個交易日不可補空值');
  assert(sector.completeCohortCount===stock.completeCohortCount&&sector.completeCohortCount>0&&
    Object.keys(stock.stocks||{}).length===sector.completeCohortCount&&Array.isArray(sector.sectors)&&sector.sectors.length>0,'共同母體不一致');
  const buckets=new Map(sector.sectors.map(s=>[s.name,{name:s.name,members:0,dates,flows:Array(20).fill(0),companies:[]}]));
  assert(buckets.size===sector.sectors.length,'板塊分類重複');
  for(const [code,row] of Object.entries(stock.stocks)){
    const bucket=buckets.get(row.industry);
    assert(bucket&&Array.isArray(row.s)&&row.s.length===20,'共同母體的產業或日序列缺漏');
    bucket.members++;
    for(let i=0;i<dates.length;i++){
      const day=row.s[i];
      assert(Array.isArray(day)&&day.length===6&&day[0]===dates[i]&&Number.isFinite(day[5]),'估算法人日淨額缺漏');
      bucket.flows[i]+=day[5];
    }
    const net5=sum(row.s.slice(-5).map(day=>day[5]));
    if(row.tot5Yi!==undefined)assert(near(net5,row.tot5Yi),'個股近五日法人估算淨額未通過交叉核對');
    bucket.companies.push({code,name:typeof row.n==='string'?row.n:'',net5});
  }
  for(const baseline of sector.sectors){
    const item=buckets.get(baseline.name);
    assert(item.members===baseline.stockCount&&near(item.flows.at(-1),baseline.net1dYi)&&
      near(sum(item.flows.slice(-5)),baseline.net5dYi)&&near(sum(item.flows),baseline.net20dYi)&&
      near(sum(item.flows.map(Math.abs)),baseline.abs20dYi),'近 1、5、20 日估算金額未能與發布檔交叉核對');
  }
  let movement=null;
  if(sector.movement?.schema==='V935_CHIPS_PREVIOUS_DAY_V1'&&sector.movement.previousDate===dates.at(-2)&&
      dateRx.test(sector.movement.earliestDate||'')&&sector.movement.earliestDate<dates[0]&&
      Object.keys(sector.movement.sectors||{}).length===buckets.size){
    const extra=sector.movement.sectors;
    if([...buckets.values()].every(b=>{
      const x=extra[b.name];
      return x?.cohort===b.members&&Number.isSafeInteger(x.matched)&&x.matched>=0&&x.matched<=x.cohort&&
        (x.matched===x.cohort?Number.isFinite(x.firstNetYi):x.firstNetYi===null);
    }))movement=sector.movement;
  }
  return Object.freeze({date:sector.tradeDate,dates:[...dates],cohort:sector.completeCohortCount,buckets:[...buckets.values()],movement});
}

export function periodPoints(data,n,math){
  assert(CHIPS_PERIODS.includes(n)&&typeof math?.quadrant==='function','不支援此統計週期');
  const points=data.buckets.map(({name,members,flows})=>{
    const net=sum(flows.slice(-n)), baseline=sum(flows)/20, daily=net/n, accel=daily-baseline;
    // The full-window mean compared with itself is neutral, not a missing value.
    let previous=null;
    const first=data.movement?.sectors[name]?.firstNetYi;
    if(Number.isFinite(first)){
      const window=[first,...flows.slice(0,-1)];
      const pNet=sum(window.slice(-n)),pMean=sum(window)/20;
      previous={date:data.movement.previousDate,net:pNet,accel:pNet/n-pMean};
    }
    return {name,members,net,accel,daily,baseline,quadrant:math.quadrant(net,accel),previous};
  });
  return {date:data.date,start:data.dates.at(-n),n,cohort:data.cohort,points};
}
// Only supply a document returned by the dated relative release validator.
export function relativePeriodPoints(data,relative,n,math){
  if(!CHIPS_PERIODS.includes(n)||!data?.date||relative?.date!==data.date||!data.cohort||
     relative.cohort!==data.cohort||relative.dates?.length!==20||
     relative.dates.some((day,i)=>day!==data.dates[i])||!Array.isArray(relative.rows)||
     relative.rows.length!==data.buckets.length)return null;
  const index=new Map(relative.rows.map(row=>[row.name,row]));
  if(index.size!==relative.rows.length)return null;
  const points=[];
  for(const {name,members} of data.buckets){
    const r=index.get(name),period=r?.periods?.[n],baseline=r?.periods?.[20];
    if(r?.members!==members||!Number.isFinite(period?.pct)||!Number.isFinite(baseline?.pct)||
       !Number.isSafeInteger(period.turnoverTwd)||period.turnoverTwd<=0)return null;
    const net=period.pct,accel=net-baseline.pct;
    points.push({name,members,net,accel,turnoverTwd:period.turnoverTwd,quadrant:math.quadrant(net,accel),previous:null});
  }
  return {date:data.date,start:data.dates.at(-n),n,cohort:data.cohort,points};
}

export async function loadChipPeriods(sector,manifest,calendar,{fetcher=fetch,validate}={}){
  const entry=manifest?.files?.stocks;
  assert(manifest?.verified===true&&manifest.productionReady===true&&manifest.releaseApproved===true&&
    manifest.releaseId===sector.releaseId&&manifest.tradeDate===sector.tradeDate&&manifest.sourceSnapshotHash===sector.sourceSnapshotHash&&
    entry?.path==='releases/'+sector.releaseId+'/stocks-latest.json'&&sha.test(entry.sha256||'')&&
    Number.isSafeInteger(entry.bytes)&&entry.bytes>0&&entry.bytes<=8_000_000&&typeof validate==='function','個股籌碼清單尚未核驗');
  const response=await fetcher('./data/chips/'+entry.path);
  assert(response.ok,'個股籌碼檔暫時無法讀取');
  const bytes=await response.arrayBuffer();
  assert(bytes.byteLength===entry.bytes,'個股籌碼檔大小不一致');
  const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  assert(digest===entry.sha256,'個股籌碼檔指紋不一致');
  const stock=validate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),'stocks',calendar);
  const dayIndex=calendar?.dates?.indexOf(sector.dates?.[0]);
  if(sector.movement&&(!(dayIndex>0)||calendar.dates[dayIndex-1]!==sector.movement.earliestDate))
    return assembleChipPeriods({...sector,movement:null},stock);
  return assembleChipPeriods(sector,stock);
}

const labels={accelerate:'加速流入',bottoming:'築底觀察',weaken:'流入放緩',receding:'資金退潮',neutral:'中性／零軸'};
const colors={accelerate:'#ff8080',bottoming:'#82bfff',weaken:'#f5ce76',receding:'#78d8a5',neutral:'#a9b3bf'};
const explanations={
  accelerate:'已核對的法人資金買超，且日均買超快過 20 日基準。不代表股價會續漲。',
  bottoming:'已核對的法人資金仍賣超，但相對長期基準有所改善。不等於股價已反轉。',
  weaken:'已核對的法人資金仍買超，但日均動能落後 20 日基準。留意資金放緩。',
  receding:'已核對的法人資金賣超，且動能弱於 20 日基準。不代表股價必跌。',
  neutral:'有一個指標在零軸附近，不能硬歸到四個方向。'
};
const style='color:inherit;background:#102233;border:1px solid #947541;border-radius:8px;padding:6px;margin:3px;max-width:100%';
const SYMLOG=value=>Math.sign(value)*Math.log10(1+Math.abs(value)); // unit = 億 / 億每天
const signs=value=>(value>0?'+':'')+new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value);
const order=(a,b)=>Math.abs(b.net)-Math.abs(a.net)||a.name.localeCompare(b.name,'zh-TW');

export function mountPeriodicChips(host,{sector,health,loadPeriods,loadRelative,math}){
  const d=host.ownerDocument;
  const add=(to,tag,text)=>{const node=d.createElement(tag);if(text)node.textContent=text;to.append(node);return node;};
  const option=(el,value,text)=>{const o=add(el,'option',text);o.value=value;};
  host.className='chips-detail-panel';
  add(host,'summary','05｜板塊泡泡圖 2.0：期間切換');
  const note=add(host,'p','展開後才載入近 20 日共同母體資料，不影響原有泡泡圖。');
  note.setAttribute('role','status');
  const area=add(host,'div');
  if(health.chipsDate!==sector?.tradeDate){note.textContent='發布日期未核驗，暫不載入新版泡泡圖。';return;}
  let data=null,pending=false;
  const button=add(host,'button','重新核對');button.type='button';button.className='mini-btn';button.hidden=true;
  const load=async()=>{
    if(!host.open||data||pending)return;
    pending=true;button.hidden=true;note.textContent='正在驗證盤後個股資料與原始板塊金額。';
    try{
      data=await loadPeriods();
      if(host.isConnected)draw();
    }catch(_){
      note.textContent='板塊期間資料尚未核驗，沒有補零或使用其他日期。仍可查看原有泡泡圖。';
      button.hidden=false;
    }finally{pending=false;}
  };
  host.addEventListener('toggle',load);button.addEventListener('click',load);
  function draw(){
    const controls=add(area,'div');
    const control=(label,tag)=>{
      const p=add(controls,'label',label+' '),el=add(p,tag);
      el.setAttribute('style',style);return el;
    };
    const period=control('交易日', 'select');period.id='chipsPeriodSelectV935';
    for(const n of CHIPS_PERIODS)option(period,n,'近 '+n+' 日');period.value='5';
    const units=control('資金座標','select');option(units,'amount','估算金額');option(units,'relative','相對資金強度（%）');
    const unitStatus=add(area,'p');unitStatus.setAttribute('aria-live','polite');
    const quadrant=control('象限','select');option(quadrant,'all','全部象限');
    for(const [key,label] of Object.entries(labels))option(quadrant,key,label);
    const mode=control('顯示方式','select');option(mode,'all','全部板塊');option(mode,'focus','四角重點（最多 12 個）');
    const search=control('搜尋產業','input');search.type='search';search.placeholder='例如：半導體';
    const zoom=control('縮放','input');zoom.type='range';zoom.min='1';zoom.max='2.5';zoom.step='0.1';zoom.value='1';
    const arrows=control('顯示前日移動箭頭','input');arrows.type='checkbox';
    const reset=add(controls,'button','重置圖表');reset.type='button';reset.className='mini-btn';
    const axes=add(area,'p');axes.id='chipsPeriodAxesV935';
    const info=add(area,'p');info.id='chipsPeriodDetailV935';info.setAttribute('role','status');
    const plot=add(area,'div');plot.style.maxWidth='100%';
    const inventory=add(area,'details');add(inventory,'summary','板塊完整數值（可點選）');
    const list=add(inventory,'ol');
    const svgNode=(tag,attributes={})=>{
      const n=d.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,v] of Object.entries(attributes))n.setAttribute(key,v);return n;
    };
    let lastSelected='',relative=null,relativeLoading=false;
    const change=()=>{
      const inRelative=units.value==='relative'&&relative!==null;
      const nDays=Number(period.value);
      const selectedData=inRelative?relativePeriodPoints(data,relative,nDays,math):periodPoints(data,nDays,math);
      if(!selectedData){
        plot.replaceChildren();list.replaceChildren();info.textContent='相對資金強度未通過核驗，不顯示座標。';return;
      }
      const {date,start,n,points,cohort}=selectedData;
      const netUnit=inRelative?'%':' 億',accelUnit=inRelative?' 個百分點':' 億／日';
      arrows.disabled=inRelative;
      let visible=points.filter(x=>(quadrant.value==='all'||x.quadrant===quadrant.value)&&x.name.includes(search.value.trim()));
      if(mode.value==='focus')visible=Object.keys(labels).filter(k=>k!=='neutral').flatMap(k=>visible.filter(x=>x.quadrant===k).sort(order).slice(0,3));
      visible.sort(order);
      note.textContent='籌碼日期 '+date+'｜'+cohort.toLocaleString('zh-TW')+' 檔共同樣本｜顯示 '+visible.length+'／'+points.length+' 板塊'+(health.latest!==date?'｜舊資料，非最新交易日':'');
      const withArrows=arrows.checked&&!inRelative,previousVisible=visible.filter(p=>p.previous);
      axes.textContent='近 '+n+' 日（'+start+' 至 '+date+'）：'+(inRelative?'橫軸＝此期間估算淨額 ÷ 同母體同期官方實際成交額（%）；縱軸＝此比例減近 20 日比例（百分點）。前日同母體成交額基準尚未核驗，不畫移動箭頭。':'橫軸＝累計估算淨買賣超（億元）；縱軸＝此期間日均減近 20 日均額（億元／日）。')+'兩軸採對稱對數刻度；圈越大，樣本股票數越多。'+(n===20?' 20 日統計與自身相比，縱軸為 0，不代表各產業沒有買賣超。':'')+(withArrows?(previousVisible.length?' 空心圈為前一交易日；箭頭指向本日。相同股票母體通過核驗 '+previousVisible.length+'／'+visible.length+' 板塊。':' 資料不足：沒有同一母體的完整前日基準，不畫箭頭。'):'');
      const w=520,h=340,midX=w/2,midY=h/2;
      const scale=withArrows?[...points,...points.flatMap(p=>p.previous?[p.previous]:[])]:points;
      const mx=Math.max(.001,...scale.map(p=>Math.abs(SYMLOG(p.net)))),my=Math.max(.001,...scale.map(p=>Math.abs(SYMLOG(p.accel))));
      const coord=p=>[midX+SYMLOG(p.net)/mx*(midX-26),midY-SYMLOG(p.accel)/my*(midY-26)];
      const sz=Number(zoom.value),vw=w/sz,vh=h/sz;
      const svg=svgNode('svg',{viewBox:`${midX-vw/2} ${midY-vh/2} ${vw} ${vh}`,role:'group','aria-label':'板塊資金泡泡圖，近 '+n+' 日',width:'100%',style:'display:block;max-height:440px;touch-action:pan-y;'});
      svg.append(svgNode('line',{x1:0,x2:w,y1:midY,y2:midY,stroke:'#8496a6','stroke-dasharray':'4 4'}),svgNode('line',{x1:midX,x2:midX,y1:0,y2:h,stroke:'#8496a6','stroke-dasharray':'4 4'}));
      const selected=visible.find(x=>x.name===lastSelected)||visible[0],legend=svgNode('text',{x:midX,y:midY-vh/2+18,fill:'#f5dcaa','text-anchor':'middle','font-size':12,'pointer-events':'none'});
      function describe(row){
        if(!inRelative)return explanations[row.quadrant];
        return '正值是相對樣本成交額的估算買超，負值是估算賣超；動能差為正代表比例高於 20 日基準。這不是股價漲幅。同期實際成交 '+signs(row.turnoverTwd/1e8).replace(/^\+/,'')+' 億元。';
      }
      function show(row){
        lastSelected=row.name;legend.textContent=row.name;
        info.textContent=row.name+'｜'+labels[row.quadrant]+'｜估算 '+signs(row.net)+netUnit+'｜動能差 '+signs(row.accel)+accelUnit+'。'+describe(row)+(withArrows?(row.previous?' 前日 '+row.previous.date+'：估算 '+signs(row.previous.net)+' 億，動能差 '+signs(row.previous.accel)+' 億／日。':' 前日資料不足，不畫箭頭。'):'');
      }
      if(selected)show(selected);
      else info.textContent='沒有符合目前篩選的板塊。';
      list.replaceChildren();
      if(withArrows)for(const row of previousVisible){
        const [x,y]=coord(row),[px,py]=coord(row.previous);
        const dx=x-px,dy=y-py,dist=Math.hypot(dx,dy),stroke=colors[row.quadrant];
        const mark=svgNode('g',{'data-period-arrow':row.name,'aria-hidden':'true','pointer-events':'none'});
        if(dist>1){
          const ux=dx/dist,uy=dy/dist,tipX=x-ux*Math.min(6,dist/3),tipY=y-uy*Math.min(6,dist/3);
          mark.append(svgNode('line',{x1:px,y1:py,x2:tipX,y2:tipY,stroke,'stroke-width':1.5}),
            svgNode('polyline',{points:`${tipX-ux*6-uy*3},${tipY-uy*6+ux*3} ${tipX},${tipY} ${tipX-ux*6+uy*3},${tipY-uy*6-ux*3}`,stroke,fill:'none','stroke-width':1.5}));
        }
        mark.append(svgNode('circle',{cx:px,cy:py,r:4,stroke,fill:'none','stroke-width':1.5}));svg.append(mark);
      }
      for(const row of visible){
        const [x,y]=coord(row);
        const g=svgNode('g',{role:'button',tabindex:0,'aria-label':row.name+' '+labels[row.quadrant],'data-period-bubble':row.name});
        const title=svgNode('title');title.textContent=row.name+'：'+signs(row.net)+netUnit+'、'+signs(row.accel)+accelUnit;
        g.append(title,svgNode('circle',{cx:x,cy:y,r:Math.min(14,5+.55*Math.sqrt(row.members)),fill:colors[row.quadrant],opacity:.86,stroke:'#09131f','stroke-width':1}));
        g.addEventListener('click',()=>show(row));g.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();show(row);}});svg.append(g);
        const li=add(list,'li'),btn=add(li,'button',row.name+'｜'+labels[row.quadrant]+'｜'+signs(row.net)+netUnit);btn.type='button';btn.setAttribute('style',style);btn.addEventListener('click',()=>show(row));
      }
      if(selected)svg.append(legend);
      plot.replaceChildren(svg);
      let pinch=null;
      svg.addEventListener('touchstart',ev=>{
        if(ev.touches.length!==2)return;
        const [a,b]=ev.touches;pinch={initial:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),base:Number(zoom.value),value:Number(zoom.value)};
      },{passive:true});
      svg.addEventListener('touchmove',ev=>{
        if(!pinch||ev.touches.length!==2||pinch.initial<=0)return;
        const [a,b]=ev.touches;if(ev.cancelable)ev.preventDefault();
        pinch.value=Math.min(2.5,Math.max(1,pinch.base*Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/pinch.initial));
        const ww=w/pinch.value,hh=h/pinch.value;svg.setAttribute('viewBox',`${midX-ww/2} ${midY-hh/2} ${ww} ${hh}`);
      },{passive:false});
      const finish=()=>{if(pinch){zoom.value=String(pinch.value);pinch=null;change();}};
      svg.addEventListener('touchend',finish);svg.addEventListener('touchcancel',finish);
    };
    units.addEventListener('change',async()=>{
      unitStatus.textContent='';
      if(units.value==='amount'||relative){change();return;}
      if(relativeLoading)return;
      relativeLoading=true;units.disabled=true;
      unitStatus.textContent='正在核對同母體的實際成交金額，暫顯示金額座標。';
      try{
        const candidate=await loadRelative?.(data);
        if(!candidate||!relativePeriodPoints(data,candidate,Number(period.value),math))throw Error('相對分母未核驗');
        relative=candidate;unitStatus.textContent='';
      }catch(_){
        units.value='amount';
        unitStatus.textContent='這一期的實際成交金額尚未完整核驗，保留估算金額模式，不補零。';
      }finally{
        relativeLoading=false;units.disabled=false;
        if(host.isConnected)change();
      }
    });
    for(const item of [period,quadrant,mode,arrows])item.addEventListener('change',change);
    for(const item of [search,zoom])item.addEventListener('input',change);
    reset.addEventListener('click',()=>{period.value='5';quadrant.value='all';units.value='amount';unitStatus.textContent='';mode.value='all';search.value='';zoom.value='1';arrows.checked=false;lastSelected='';change();});
    change();
  }
}
