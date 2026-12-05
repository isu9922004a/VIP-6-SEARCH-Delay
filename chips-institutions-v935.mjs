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
   function paint(){
    const b=d.sectors.find(x=>x.name===menu.value),n=Number(win.value);
    const result=summarizeInstitution(b?.rows??d.market,n);
    const directions=result.slice(0,3).map(r=>sign(r.yi));
    const aligned=directions.every(s=>s===directions[0])&&directions[0]!==0;
    summary.textContent=(b?b.name+'｜'+b.count+' 檔':'固定市場樣本')+'｜'+d.dates.at(-n)+' 至 '+d.tradeDate+'｜'+
      (aligned?'三類法人這段期間的淨買賣方向一致。':'三類法人這段期間的淨買賣方向不一致，或有持平。')+
      ' 下個交易日可觀察資金方向是否延續，並比對價格表現。';
    figures.replaceChildren();trends.replaceChildren();
    for(const [i,r] of result.entries())add(figures,'li',labels[i]+'：'+amount(r.yi)+'｜截至最新日'+(r.streak?'連續'+r.streak+'日'+(r.direction>0?'買超':'賣超'):'持平，無連續買賣超'));
    for(const [i,date] of d.dates.entries())add(trends,'li',date+'｜'+result.map((r,k)=>labels[k]+' '+amount(r.trend[i])).join('｜'));
   }
   menu.addEventListener('change',paint);win.addEventListener('change',paint);paint();rendered=true;
  }catch(_){body.replaceChildren();status.textContent='法人資料未通過核驗，暫不顯示。可重新展開重試。';}
  finally{busy=false;}
 }
 host.addEventListener('toggle',start);
}
