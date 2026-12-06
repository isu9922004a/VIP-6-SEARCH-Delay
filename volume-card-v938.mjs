// Existing completed TAIEX snapshot only. This module never fetches.
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const hash = /^[a-f0-9]{64}$/;
const readyEvent = 'shitou:volume-card-ready-v938';
const pending = new WeakMap();
const digits = new Intl.NumberFormat('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
const integer = new Intl.NumberFormat('zh-TW');
const shareMonthUrl = month => 'https://www.twse.com.tw/exchangeReport/FMTQIK?response=json&date='+month.replace('-','')+'01';

// Certify each session in the visible latest/prior/mean comparison, not just today's count.
export function postcloseVolume({index,checked,life}={}) {
 const bars=checked?.bars, date=index?.closeDate, receipt=index?.sourceReceipt;
 if(checked?.ok!==true || !Array.isArray(bars) || bars.length<6 || !isoDay.test(date||'') ||
    checked.timing?.expectedDate!==date || index?.completed!==true ||
    index.volumeUnit!=='shares' || index.dailySeriesMeta?.onlyCompletedBars!==true ||
    index.dailySeriesMeta?.volumeSource!=='TWSE Official FMTQIK' ||
    index.dailySeriesMeta?.volumeFetchError!==null || life?.sourceVolumeAudit?.uncertain ||
    bars.at(-1)?.close!==index.close || !hash.test(receipt?.sha256||''))return null;
 const last=bars.slice(-6), checks=receipt.shareChecks??receipt.officialChecks;
 if(last.at(-1).date!==date || !Array.isArray(checks))return null;
 const verifiedMonths=new Set(checks.filter(check=>typeof check?.month==='string' &&
   /^\d{4}-\d{2}$/.test(check.month) && check.url===shareMonthUrl(check.month) &&
   hash.test(check.sha256||'')).map(check=>check.month));
 if(!last.every((bar,i)=>isoDay.test(bar?.date||'') && (i===0 || bar.date>last[i-1].date) &&
    verifiedMonths.has(bar.date.slice(0,7)) && Number.isSafeInteger(bar.volume) && bar.volume>0 &&
    Object.hasOwn(receipt.confirmedShares??{},bar.date) && receipt.confirmedShares[bar.date]===bar.volume))return null;
 const shares=last.at(-1).volume, previous=last.at(-2).volume;
 const mean=last.slice(0,-1).reduce((sum,row)=>sum+row.volume,0)/5;
 return {date,shares,changePct:(shares/previous-1)*100,ratio5:shares/mean};
}

export function mountVolumeCard(document){
 const add=()=>{
  const grid=document.getElementById('uxRegimeBar');
  if(!grid)return false;
  if(document.getElementById('uxKpiVolumeCard'))return true;
  const css=document.createElement('link');css.rel='stylesheet';
  css.href=new URL('./volume-card-v938.css?v=V9.38-RISK1',document.baseURI).href;
  document.head.append(css);
  const card=document.createElement('div');
  card.id='uxKpiVolumeCard';card.className='ux-kpi-card ux-kpi-volume';card.setAttribute('aria-label','大盤交易量能');
  card.innerHTML='<div class="ux-kpi-label">大盤交易量能</div><div class="ux-kpi-value" id="uxKpiVolumeShares">核對中</div><div class="ux-kpi-sub ux-kpi-volume-detail"><span id="uxKpiVolumeDelta">較前日 —</span><span id="uxKpiVolumeRatio" title="本日成交股數 ÷ 前 5 個交易日平均成交股數">前 5 日量比 —</span></div>';
  grid.classList.add('ux-kpi-grid-v938');grid.append(card);
  document.dispatchEvent(new Event(readyEvent));
  return true;
 };
 if(!add()){
  const observer=new MutationObserver(()=>{if(add())observer.disconnect();});
  observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),4000);
 }
}
export function paintVolumeCard(document, volume) {
 const host=document?.getElementById('uxKpiVolumeCard');
 if(!host){
  if(!document?.addEventListener)return;
  if(!pending.has(document)){
   document.addEventListener(readyEvent,()=>{
    const next=pending.get(document);
    pending.delete(document);
    if(document.getElementById('uxKpiVolumeCard'))paintVolumeCard(document,next);
   },{once:true});
  }
  pending.set(document,volume);
  return;
 }
 const shares=document.getElementById('uxKpiVolumeShares'),pct=document.getElementById('uxKpiVolumeDelta'),ratio=document.getElementById('uxKpiVolumeRatio');
 if(!shares||!pct||!ratio)return;
 if(!volume){
  shares.textContent='尚未核驗';shares.removeAttribute('title');delete host.dataset.tradeDate;
  pct.textContent='較前日 —';pct.classList.remove('ux-up','ux-down');
  ratio.textContent='前 5 日量比 —';
  return;
 }
 host.dataset.tradeDate=volume.date;
 shares.textContent=digits.format(volume.shares/1e8)+' 億股';
 shares.title=volume.date+' 集中市場成交 '+integer.format(volume.shares)+' 股';
 pct.textContent='較前日 '+(volume.changePct>0?'+':'')+digits.format(volume.changePct)+'%';
 pct.classList.toggle('ux-up',volume.changePct>0);
 pct.classList.toggle('ux-down',volume.changePct<0);
 ratio.textContent='前 5 日量比 '+digits.format(volume.ratio5)+' 倍';
}
