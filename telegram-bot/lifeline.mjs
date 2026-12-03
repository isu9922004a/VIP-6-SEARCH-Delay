import LifeCore from '../kline-life-03-core-v1.js';
import LifeIntelligence from '../life-line-intelligence-v913.js';
import LifeVisual from '../life-line-visual-v972.js';
import MarketLife from '../market-life-report-v96.js';

const finite=Number.isFinite;
const unavailable='🛡️ 生命線：同日資料尚未核驗，暫不列價。';
const fixed=n=>n.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
const labels={
 RESISTANCE_WATCH:'尚未收盤突破',BREAKOUT_INITIAL:'已收盤突破，仍待守穩',
 BREAKOUT_HELD:'突破後仍守住',BREAKOUT_CONFIRMED:'已收盤突破',BREAKOUT_FAILED:'突破後失守',
 SUPPORT_WATCH:'尚未收盤跌破支撐',SUPPORT_BROKEN:'收盤已跌破支撐',
 SUPPORT_RECLAIMED:'已站回生命線，尚未確認轉強',RETEST_HELD:'回測後仍守住'
};
export function stockLifeModel(raw){
 if(raw?.priceAdjustment?.verified!==true||raw?.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC'||raw?.volumeUnit!=='shares')return null;
 // Verify the identical stock/date/OHLCV binding and exchange-source audit used by the website.
 const analysis=LifeCore.withSource({
  code:raw.stock,name:raw.name,date:raw.closeDate,sourceBars:raw.dailySeries,
  completed:raw.completed,isComplete:raw.isComplete,validation:{technicalModelAvailable:true}
 },raw);
 const study=LifeCore.evaluate(analysis);
 if(study.state==='INSUFFICIENT_DATA')return null;
 const model=LifeVisual.model(study,{source:raw});
 const intelligence=LifeIntelligence.evaluate(study,{securityMarket:raw.market||'UNKNOWN'});
 return {...model,observation:LifeIntelligence.observe(model,intelligence,false)};
}

export function marketLifeModel(index,now){
 const study=MarketLife.evaluate(index,{now});
 if(study.sourceVerified!==true||study.state==='INSUFFICIENT_DATA')return null;
 const model=LifeVisual.model(study);
 const intelligence=LifeIntelligence.evaluate(study,{securityMarket:'TWSE'});
 return {...model,observation:LifeIntelligence.observe(model,intelligence,true)};
}

export function lifeText(model,{market=false}={}){
 const m=model,unit=market?' 點':' 元',price=n=>fixed(n)+unit;
 if(!m)return unavailable;
 const lines=['🛡️ 生命線｜'+m.trend.label];
 const relation=(target,n)=>Math.round(Math.abs(m.close-n)*100)===0?'收盤與'+target+'顯示價位相同':'收盤比'+target+(m.close>n?'高 ':'低 ')+price(Math.abs(m.close-n));
 const state=m.lifecycleState,active=!m.referenceOnly&&finite(m.line)&&['SUPPORT','RESISTANCE'].includes(m.currentRole);
 if(active)lines.push((labels[state]||'生命線待觀察')+'｜'+price(m.line)+'（'+m.event.k3Date+' K3）',relation('生命線',m.line));
 else lines.push(m.referenceOnly&&finite(m.line)?'歷史生命線 '+price(m.line)+'，僅供參考。':'尚未形成可確認的生命線。');
 if(finite(m.ma[5]))lines.push('5 日均線 '+price(m.ma[5])+'｜'+relation(' 5 日均線',m.ma[5])+'（均線每日重算）');
 const pressure=m.observation?.shortTerm?.historicalResistance;
 if(finite(pressure))lines.push('已確認歷史壓力：'+price(pressure));
 if(finite(m.range.high)&&finite(m.range.low))lines.push('近 10 日高／低：'+price(m.range.high)+'／'+price(m.range.low));
 const up=[];
 if(active&&['SUPPORT_BROKEN','BREAKOUT_FAILED','RESISTANCE_WATCH'].includes(state))up.push('收盤能否站上 '+price(m.line));
 if(finite(m.ma[5]))up.push(m.close>m.ma[5]?'看能否續守當日重算的 5 日均線':'站上當日重算的 5 日均線後，觀察後續能否守住');
 if(finite(pressure))up.push('再看歷史壓力 '+price(pressure));
 const down=[];
 if(active&&m.currentRole==='SUPPORT'&&state!=='SUPPORT_BROKEN'){
  const breakout=['BREAKOUT_INITIAL','BREAKOUT_HELD','BREAKOUT_CONFIRMED','RETEST_HELD'].includes(state)&&m.event.side==='BEAR';
  down.push('收盤'+(breakout?'回到 '+price(m.line)+'或以下，原突破未守住':'跌破 '+price(m.line)+'，支撐失守'));
 }
 if(finite(m.range.low)&&(!active||m.range.low!==m.line))down.push('另留意近 10 日低點 '+price(m.range.low));
 if(up.length)lines.push('下一交易日｜往上看：'+up.join('；')+'。');
 if(down.length)lines.push('往下看：'+down.join('；')+'。');
 if(!market)lines.push(m.volume.verified?'量能：'+Math.round(m.volume.last/1000).toLocaleString('zh-TW')+' 張｜前 5 日均量的 '+fixed(m.volume.ratio)+' 倍，放量不等於轉強。':'量能：資料待核對。');
 return lines.join('\n');
}

const decimal=s=>typeof s==='string'&&/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)?Number(s.replaceAll(',','')):NaN;
export function officialMarketAmount(payload,date,close){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||payload?.stat!=='OK'||!Array.isArray(payload.fields)||!Array.isArray(payload.data))return null;
 const dateCol=payload.fields.indexOf('日期'),amountCol=payload.fields.indexOf('成交金額'),closeCol=payload.fields.indexOf('發行量加權股價指數');
 if([dateCol,amountCol,closeCol].some(i=>i<0))return null;
 const [y,month,day]=date.split('-'),roc=(Number(y)-1911)+'/'+month+'/'+day;
 const rows=payload.data.filter(row=>Array.isArray(row)&&row[dateCol]===roc);
 if(rows.length!==1||decimal(rows[0][closeCol])!==close)return null;
 const amount=decimal(rows[0][amountCol]);
 return Number.isSafeInteger(amount)&&amount>0?amount:null;
}
export async function marketTurnoverText(date,close,fetcher=(url,options)=>globalThis.fetch(url,options)){
 const missing='上市成交金額：同日資料尚未核驗。';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return missing;
 try{
  const url='https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?response=json&date='+date.replaceAll('-','');
  const reply=await fetcher(url,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(3000)});
  if(!reply.ok)return missing;
  const amount=officialMarketAmount(await reply.json(),date,close);
  return amount===null?missing:'上市成交金額：'+fixed(amount/1e8)+' 億元（證交所）';
 }catch{return missing;}
}

export function officialStockBreadth(payload,date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||payload?.stat!=='OK'||payload.date!==date.replaceAll('-','')||!Array.isArray(payload.tables))return null;
 const tables=payload.tables.filter(t=>t?.title==='漲跌證券數合計');
 if(tables.length!==1)return null;
 const {fields,data}=tables[0];
 if(!Array.isArray(fields)||!Array.isArray(data))return null;
 const type=fields.indexOf('類型'),stocks=fields.indexOf('股票');
 if(type<0||stocks<0)return null;
 const get=label=>{
  const rows=data.filter(row=>Array.isArray(row)&&row[type]===label);
  const value=rows[0]?.[stocks];
  if(rows.length!==1||typeof value!=='string')return NaN;
  const parts=value.match(/^([\d,]+)(?:\(([\d,]+)\))?$/);
  if(!parts)return NaN;
  const count=decimal(parts[1]),limit=parts[2]===undefined?0:decimal(parts[2]);
  return Number.isSafeInteger(count)&&Number.isSafeInteger(limit)&&limit<=count?count:NaN;
 };
 const up=get('上漲(漲停)'),down=get('下跌(跌停)'),flat=get('持平');
 return [up,down,flat].every(Number.isSafeInteger)&&up+down+flat>0?{up,down,flat}:null;
}

export async function officialStockBreadthText(date,change,fetcher=(url,options)=>globalThis.fetch(url,options)){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 try{
  const url='https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?type=MS&response=json&date='+date.replaceAll('-','');
  const reply=await fetcher(url,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(3000)});
  if(!reply.ok)return null;
  const c=officialStockBreadth(await reply.json(),date);
  return !c?null:'上市股票（證交所）：上漲 '+c.up+'／下跌 '+c.down+'／持平 '+c.flat+(change>0&&c.down>c.up?'｜指數上漲，但下跌家數較多。':'');
 }catch{return null;}
}
