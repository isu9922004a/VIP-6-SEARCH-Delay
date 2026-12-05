export const periods=[1,3,5,10,20];
export const labels=['外資','投信','自營商','三大法人合計'];
export const keys=['foreign','trust','dealer','total'];
const eps=1e-8;
const sign=n=>Math.abs(n)<eps?0:Math.sign(n);
const near=(a,b)=>Math.abs(a-b)<eps*Math.max(1,Math.abs(a),Math.abs(b));
const sum=(rows,k)=>rows.reduce((a,row)=>a+row[k],0);
const require=(valid,msg)=>{if(!valid)throw Error(msg);};
export function summarizeInstitution(rows,period){
 require(Array.isArray(rows)&&rows.length===20&&periods.includes(period),'窗口不足');
 const last=rows.at(-1);
 return keys.map((_,k)=>{
  const direction=sign(last[k]);
  let streak=0, cumulative=0;
  if(direction)for(let i=rows.length-1;i>=0&&sign(rows[i][k])===direction;i--)streak++;
  return {yi:sum(rows.slice(-period),k),direction,streak,trend:rows.map(r=>cumulative+=r[k])};
 });
}
export function verifyInstitution(doc,manifest,sector){
 require(doc?.schema==='V935_CHIPS_INSTITUTION_RELEASE_V1'&&doc.productionReady===true&&
 doc.releaseId===manifest.releaseId&&doc.releaseId===sector.releaseId&&doc.tradeDate===manifest.tradeDate&&
 doc.sourceSnapshotHash===manifest.sourceSnapshotHash&&doc.sourceSnapshotHash===sector.sourceSnapshotHash&&
 doc.cohort===manifest.complete20DayCohort&&doc.cohort===sector.completeCohortCount,'法人封存版本不一致');
 require(Array.isArray(doc.dates)&&doc.dates.length===20&&doc.dates.every((d,i)=>d===manifest.historyDates[i]&&d===sector.dates[i]),'法人資料日期不一致');
 const buckets=Array.isArray(doc.sectors)?doc.sectors:[];
 const by=new Map(buckets.map(b=>[b.name,b]));
 require(buckets.length===sector.sectors.length&&by.size===buckets.length&&sector.sectors.every(x=>by.has(x.name)),'法人板塊不完整');
 const check=rows=>require(Array.isArray(rows)&&rows.length===20&&rows.every(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&near(r[0]+r[1]+r[2],r[3])),'法人分項缺漏或合計不一致');
 check(doc.market);
 let members=0;
 for(const b of buckets){require(Number.isSafeInteger(b.count)&&b.count>0,'共同樣本不符');members+=b.count;check(b.rows);}
 require(members===doc.cohort,'共同樣本不符');
 for(const [i,row] of doc.market.entries()) require(row.every((v,k)=>near(v,buckets.reduce((a,b)=>a+b.rows[i][k],0))),'市場與產業合計不符');
 return doc;
}
export async function loadInstitution(manifest,sector,{fetcher=fetch}={}){
 const f=manifest.files?.institution;
 if(!f)return null;
 require(/^[a-f0-9]{20}$/.test(manifest.releaseId)&&f.path==='releases/'+manifest.releaseId+'/institution-flow.json'&&
 /^[a-f0-9]{64}$/.test(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>0&&f.bytes<1e6,'法人檔案驗證欄位錯誤');
 const res=await fetcher('./data/chips/'+f.path);
 require(res.ok,'法人檔案讀取失敗');
 const bytes=await res.arrayBuffer();
 require(bytes.byteLength===f.bytes,'法人封存大小不符');
 const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 require(hash===f.sha256,'法人封存雜湊不符');
 return verifyInstitution(JSON.parse(new TextDecoder().decode(bytes)),manifest,sector);
}

// Common linear, zero-anchored axis for all four series. The leading zero
// precedes the first registered session and is only the start of the sum.
export function buildInstitutionPlot(series){
 require(series.length===4&&series.every(x=>x.trend?.length===20&&x.trend.every(Number.isFinite)),'累計資料不足');
 const values=series.flatMap(x=>x.trend),rawMin=Math.min(0,...values),rawMax=Math.max(0,...values);
 const min=rawMin===rawMax?-1:rawMin,max=rawMin===rawMax?1:rawMax;
 const x=i=>54+i*12.8,y=v=>18+(max-v)/(max-min)*128;
 return {min,max,x,y,zero:y(0),lines:series.map(({trend})=>[0,...trend].map((v,i)=>[x(i),y(v)]))};
}

export function mountInstitutions(host,{load,health}){
 const add=(to,t,txt)=>{const x=host.ownerDocument.createElement(t);if(txt!==undefined)x.textContent=txt;to.append(x);return x;};
 add(host,'summary','04｜三大法人籌碼結構');
 const status=add(host,'p','展開才核對資料。');status.setAttribute('role','status');
 const body=add(host,'div');
 let busy=false,rendered=false;
 const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2,minimumFractionDigits:2});
 const amount=v=>sign(v)===0?'持平':(v>0?'+':'')+fmt.format(v)+' 億';
 async function start(){
  if(!host.open||busy||rendered)return;
  busy=true;status.textContent='正在核對同一批股票的 20 個交易日。';
  try{
   const d=await load();
   if(!host.isConnected)return;
   if(!d){status.textContent='此期封存尚未提供核驗後的法人分項金額，不以零或不同日期補齊。';return;}
   status.textContent='資料日期 '+d.tradeDate+'｜共同樣本 '+d.cohort+' 檔，非全市場'+(health.latest!==d.tradeDate?'｜歷史資料，非最新交易日':'');
   const menu=add(add(body,'label','法人統計範圍 '),'select');add(menu,'option','固定市場樣本').value='';
   for(const b of d.sectors)add(menu,'option',b.name).value=b.name;
   const win=add(add(body,'label',' 統計天數 '),'select');
   for(const n of periods)add(win,'option',n+' 日').value=String(n);
   const summary=add(body,'p');summary.setAttribute('data-institution-summary','');
   const figures=add(body,'ul');
   add(body,'p','把各股當日官方收盤價乘法人淨買賣股數後加總，這是估算金額，並非實際成交金額，也不能據此推測法人意圖。連續天數按最近交易日往回數，遇持平即中斷，最多 20 日。');
   const ds=add(body,'details');add(ds,'summary','查看近 20 日累計估算（由首日起算）');
   const trends=add(ds,'ol');
   const chart=add(body,'figure');add(chart,'figcaption','近 20 日累計估算法人淨買賣超（億元）');
   chart.style.cssText='margin:12px 0;min-width:0;max-width:100%';
   const svg=host.ownerDocument.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 328 176');svg.setAttribute('role','img');
   svg.setAttribute('aria-label','四組法人累計趨勢，共用零基準。精確值請用下方日期滑桿，或展開逐日明細。');
   svg.setAttribute('data-institution-chart','');svg.style.cssText='display:block;width:100%;max-width:620px;height:auto';
   chart.append(svg);
   const legend=add(chart,'ul');
   const palette=['#7bc0ff','#e6ba6d','#d7a8f1','#f3f4f6'],dashes=['8 4','3 4','2 3 8 3',''];
   const legendText=['長虛線','短虛線','點畫線','實線'];
   for(const [i,name] of labels.entries())add(legend,'li',name+'（'+legendText[i]+'）').style.color=palette[i];
   const scrub=add(add(chart,'label',' 查看累計日期 '),'input');
   scrub.type='range';scrub.min='0';scrub.max='19';scrub.step='1';scrub.value='19';scrub.style.cssText='display:block;width:100%;max-width:620px';
   const point=add(chart,'p');point.setAttribute('data-institution-point','');point.setAttribute('role','status');
   body.append(ds);
   let plot,active,marker,dots;
   function draw(tag,attrs,txt){
     const e=host.ownerDocument.createElementNS('http://www.w3.org/2000/svg',tag);
     for(const [key,value] of Object.entries(attrs))e.setAttribute(key,String(value));
     if(txt!==undefined)e.textContent=txt;svg.append(e);return e;
   }
   function showPoint(){
     const i=Number(scrub.value),x=plot.x(i+1);
     marker.setAttribute('x1',x);marker.setAttribute('x2',x);
     dots.forEach((e,k)=>{e.setAttribute('cx',x);e.setAttribute('cy',plot.y(active[k].trend[i]));});
     scrub.setAttribute('aria-valuetext',d.dates[i]);
     point.textContent=d.dates[i]+' 累計｜'+active.map((r,k)=>labels[k]+' '+amount(r.trend[i])).join('｜');
   }
   scrub.addEventListener('input',showPoint);
   function drawChart(result){
     active=result;plot=buildInstitutionPlot(result);svg.replaceChildren();
     draw('line',{x1:54,x2:310,y1:plot.zero,y2:plot.zero,stroke:'#948a77','stroke-dasharray':'4 3'});
     draw('line',{x1:54,x2:54,y1:18,y2:146,stroke:'#948a77'});
     for(const value of [...new Set([plot.max,0,plot.min])]){
       const vy=plot.y(value);
       draw('text',{x:49,y:vy+3,'text-anchor':'end','font-size':9,fill:'#f7efd9'},new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(value));
     }
     draw('text',{x:54,y:165,'font-size':10,fill:'#f7efd9'},d.dates[0].slice(5));
     draw('text',{x:310,y:165,'text-anchor':'end','font-size':10,fill:'#f7efd9'},d.tradeDate.slice(5));
     for(const [i,line] of plot.lines.entries()){
       draw('polyline',{points:line.map(p=>p.join(',')).join(' '),fill:'none',stroke:palette[i],'stroke-width':i===3?2.5:1.4,
         'stroke-dasharray':dashes[i],'vector-effect':'non-scaling-stroke','data-institution-line':keys[i]});
     }
     marker=draw('line',{x1:0,x2:0,y1:18,y2:146,'stroke-width':1,stroke:'#b1b9c2'});
     dots=palette.map(fill=>draw('circle',{r:3,fill,stroke:'#182533'}));
     showPoint();
   }
   function paint(){
    const b=d.sectors.find(x=>x.name===menu.value),n=Number(win.value);
    const result=summarizeInstitution(b?.rows??d.market,n);
    const directions=result.slice(0,3).map(r=>sign(r.yi));
    const aligned=directions.every(s=>s===directions[0])&&directions[0]!==0;
    summary.textContent=(b?b.name+'｜'+b.count+' 檔':'固定市場樣本')+'｜'+d.dates.at(-n)+' 至 '+d.tradeDate+'｜'+
      (aligned?'三類法人這段期間的淨買賣方向一致。':'三類法人這段期間的淨買賣方向不一致，或有持平。')+
      ' 下個交易日可觀察資金方向是否延續，並比對價格表現。';
    figures.replaceChildren();trends.replaceChildren();drawChart(result);
    for(const [i,r] of result.entries())add(figures,'li',labels[i]+'：'+amount(r.yi)+'｜截至最新日'+(r.streak?'連續'+r.streak+'日'+(r.direction>0?'買超':'賣超'):'持平，無連續買賣超'));
    for(const [i,date] of d.dates.entries())add(trends,'li',date+'｜'+result.map((r,k)=>labels[k]+' '+amount(r.trend[i])).join('｜'));
   }
   menu.addEventListener('change',paint);win.addEventListener('change',paint);paint();rendered=true;
  }catch(_){body.replaceChildren();status.textContent='法人資料未通過核驗，暫不顯示。可重新展開重試。';}
  finally{busy=false;}
 }
 host.addEventListener('toggle',start);
}
