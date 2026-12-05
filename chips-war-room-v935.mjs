// Deterministic reading of the already validated fixed 20-day cohort.
const signed=(values,key)=>values.reduce((n,row)=>n+row[key],0);
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const bucket=(values,key,desc)=>[...values]
  .filter(row=>desc?row[key]>0:row[key]<0)
  .sort((a,b)=>(desc?b[key]-a[key]:a[key]-b[key])||a.name.localeCompare(b.name,'zh-TW'));
export function summarizeWarRoom(health,sector){
  if(!health?.chipsDate||!health.latest||!['updating','partial','complete'].includes(health.status)||
     !sector||sector.productionReady!==true||sector.tradeDate!==health.chipsDate||
     sector.tradeDate!==sector.marketSummary?.latest?.date||!Array.isArray(sector.sectors)||!sector.sectors.length||
     !Number.isSafeInteger(health.commonCohort)||health.commonCohort<=0)return null;
  const rows=sector.sectors,latest=sector.marketSummary.latest;
  if(!rows.every(r=>typeof r.name==='string'&&r.name&&Number.isFinite(r.net1dYi)&&Number.isFinite(r.net5dYi)&&Number.isFinite(r.accelYiPerDay)&&
      Number.isSafeInteger(r.stockCount)&&r.stockCount>0&&Number.isSafeInteger(r.buyCount1d)&&
      r.buyCount1d>=0&&r.buyCount1d<=r.stockCount)||
      new Set(rows.map(r=>r.name)).size!==rows.length||signed(rows,'stockCount')!==health.commonCohort||
      !close(signed(rows,'net1dYi'),latest.totalYi)||!close(latest.totalYi,(latest.foreignYi+latest.trustYi+latest.dealerYi)))return null;
  const buy=bucket(rows,'net1dYi',true),sell=bucket(rows,'net1dYi',false),acceleration=bucket(rows,'accelYiPerDay',true);
  const weakening=bucket(rows.filter(row=>row.net5dYi<0),'accelYiPerDay',false);
  const count=signed(rows,'buyCount1d');
  return Object.freeze({date:sector.tradeDate,stale:sector.tradeDate!==health.latest,netYi:latest.totalYi,
    buy,sell,acceleration,weakening,cohort:health.commonCohort,buyCount:count,buyPct:count/health.commonCohort*100});
}

export function renderWarRoom(host,health,sector){
  const d=host.ownerDocument,summary=summarizeWarRoom(health,sector);
  const add=(parent,tag,text)=>{const el=d.createElement(tag);el.textContent=text;parent.append(el);return el;};
  host.className='chips-detail-panel';host.open=true;host.replaceChildren();
  add(host,'summary','02｜籌碼資金輪動戰情室 2.0');
  add(host,'p','市場情緒、籌碼評級和風險警示是實驗性指標，歷史驗證尚未完成，不是勝率。');
  if(!summary){add(host,'p','資料尚未核驗，不顯示資金方向或排行榜。');return;}
  const n=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2,minimumFractionDigits:2});
  const flow=value=>(value>0?'+':'')+n.format(value);
  const direction=summary.netYi>0?'估算淨買超':summary.netYi<0?'估算淨賣超':'估算法人買賣接近平衡';
  const scope=summary.stale?'舊資料，不能當作最新日':'已核對的共同樣本，不等於整體市場';
  add(host,'p','盤後資料：'+summary.date+'｜'+scope+'｜'+summary.cohort.toLocaleString('zh-TW')+' 檔');
  add(host,'p','【目前狀況】'+direction+' '+flow(summary.netYi)+' 億元；'+summary.buyCount.toLocaleString('zh-TW')+
    ' 檔呈現買超，占已核對樣本 '+summary.buyPct.toFixed(1)+'%。');
  const buy=summary.buy[0],sell=summary.sell[0],recede=summary.weakening[0];
  add(host,'p','【白話解讀】'+(buy?'淨買超金額最大的是'+buy.name+'。':'已核對範圍沒有淨買超的產業。')+
    (sell?'淨賣超金額最大的是'+sell.name+'。':'已核對範圍沒有淨賣超的產業。'));
  add(host,'p','【判斷原因】比較每個產業的同日估算買賣超；近 5 日平均與近 20 日平均的差值用來看資金變快或變慢。');
  add(host,'p','【風險提醒】單一產業買超不能代表整個市場偏多，估算金額也不是實際成交金額。');
  add(host,'p',summary.stale?'【後續觀察】先等最新交易日核驗，別用這份舊資料判斷下一交易日。':
    '【後續觀察】核對下一個交易日是否仍有同方向買賣超，以及族群內是否有更多股票同步改善。');
  const improving=summary.acceleration.find(row=>row.net5dYi>0);
  if(improving)add(host,'p','【加速流入】'+improving.name+'近 5 日呈買超，且日均買超高於近 20 日；仍須留意是否集中在少數股票。');
  if(recede)add(host,'p','【資金退潮】'+recede.name+'近 5 日仍賣超，且日均動能低於近 20 日；這不等於股價必跌。');
  add(host,'p','市場情緒看下方同日核驗結果；沒有足夠資料便不顯示分數。六種排行榜與低位階條件請看第 06 區；未核驗就不顯示。');
  for(const [title,rows,key,unit] of [
    ['資金流入',summary.buy,'net1dYi',' 億元'],['資金流出',summary.sell,'net1dYi',' 億元'],
    ['資金加速度',summary.acceleration,'accelYiPerDay',' 億元／日']
  ]){
    const block=add(host,'details','');add(block,'summary',title+' TOP 8');
    const write=(target,items)=>{const list=add(target,'ol','');for(const row of items)add(list,'li',row.name+'：'+flow(row[key])+unit);};
    if(!rows.length){add(block,'p','已核對範圍沒有符合此條件的板塊。');continue;}
    write(block,rows.slice(0,8));
    if(rows.length>8){const rest=add(block,'details','');add(rest,'summary','完整榜單（'+rows.length+' 個板塊）');write(rest,rows);}
  }
}
