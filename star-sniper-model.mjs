export const fields=['代號','名稱','籌碼集中度','家數差','主力','投信','外資','自營避險','成交量','漲跌幅'];
const num=(v)=> {
 const s=String(v??'').trim().replace(/[−－]/g,'-').replace(/[%％]$/,'');
 return /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/.test(s)?Number(s.replaceAll(',','')):NaN;
};
export function parseTable(raw){
 const lines=raw.trim().split(/\r?\n/).filter(x=>x.trim());
 if(lines.shift()?.replace(/^\uFEFF/,'').split('\t').map(x=>x.trim()).join('\t')!==fields.join('\t'))throw Error('請使用範本欄名及順序，從試算表貼上 Tab 分隔資料。');
 if(!lines.length||lines.length>3000)throw Error('請貼上 1–3,000 筆同日資料。');
 const seen=new Set();
 return lines.map((line,i)=>{
  const row=line.split('\t').map(x=>x.trim());
  if(row.length!==fields.length||!/^\d{4}$/.test(row[0])||seen.has(row[0]))throw Error('第 '+(i+2)+' 行：欄數或四位代號錯誤，或有重複股票。');
  seen.add(row[0]);
  const [code,name,...nums]=row;
  const [concentration,brokerDiff,major,trust,foreign,hedge,volume,change]=nums.map(num);
  return {code,name,concentration,brokerDiff,major,trust,foreign,hedge,volume,change};
 });
}
export function filterStocks(rows,hedgeLimit) {
 if(!Number.isFinite(hedgeLimit)||hedgeLimit<=0||hedgeLimit>100)throw Error('請設定避險淨買超占成交量的上限（大於 0、最多 100%）。');
 const eliminated=[],pending=[],passed=[];
 for (const s of rows){
  const {concentration:c,brokerDiff:d,major:m,trust:t,foreign:f,hedge:h,volume:v,change:p}=s;
  const hedgePct=v>0&&Number.isFinite(h)?Math.max(0,h)/v*100:NaN;
  const rules=[[Number.isFinite(c)&&c<=0,'籌碼集中度未大於 0%'],[Number.isInteger(d)&&d>=0,'家數差未小於 0'],[Number.isFinite(m)&&Number.isFinite(t)&&m<=0&&t<=0,'主力與投信均未淨買超'],[hedgePct>hedgeLimit,'避險淨買超占比 '+hedgePct.toFixed(2)+'% 超過門檻']];
  const reasons=rules.filter(r=>r[0]).map(r=>r[1]);
  if(reasons.length){eliminated.push({...s,reasons});continue;}
  const missing=[[!Number.isFinite(c),'籌碼集中度'],[!Number.isInteger(d),'家數差'],[!(m>0||t>0),'主力或投信'],[!Number.isFinite(t)||!Number.isFinite(f),'投信／外資'],[!Number.isFinite(hedgePct),'避險或成交量'],[!Number.isFinite(p),'漲跌幅']].filter(x=>x[0]).map(x=>x[1]);
  if(missing.length){pending.push({...s,missing});continue;}
  passed.push({...s,hedgePct});
 }
 const percentile=(r,k)=>passed.length===1?0.5:(passed.filter(s=>s[k]<r[k]).length+(passed.filter(s=>s[k]===r[k]).length-1)/2)/(passed.length-1);
 const ranked=passed.map(s=>{
  const concentration=25*percentile(s,'concentration')+25*(1-percentile(s,'brokerDiff'));
  const institutions=s.trust>0&&s.foreign>0?35:s.trust>0||s.foreign>0?15:0;
  const momentum=s.change>=4&&s.change<=9?15:s.change>0&&s.change<10?5:0;
  return {...s,score:Math.round((concentration+institutions+momentum)*100)/100};
 }).sort((a,b)=>b.score-a.score||b.concentration-a.concentration||a.brokerDiff-b.brokerDiff||a.code.localeCompare(b.code));
 return {top:ranked.slice(0,3),total:ranked.length,eliminated,pending};
}
export function turnover(volume,shares,vUnit='shares',sUnit='shares'){
 if(!['shares','lots'].includes(vUnit)||!['shares','lots'].includes(sUnit))return null;
 const v=num(volume)*(vUnit==='lots'?1000:1),s=num(shares)*(sUnit==='lots'?1000:1);
 if(!Number.isSafeInteger(v)||!Number.isSafeInteger(s)||v<0||s<=0)return null;
 const pct=100*(v/s);
 return {v,s,pct,level:pct<1?'市場沉靜':pct<3?'正常區間':pct<8?'高度活躍':'極端火熱'};
}
export function officialShares(table,quote,tradeDate) {
 if(!Array.isArray(table)||!quote||!['TWSE','TPEX'].includes(quote.market)||!/^\d{8}$/.test(tradeDate))return null;
 const roc=String(Number(tradeDate.slice(0,4))-1911)+tradeDate.slice(4);
 const listed=quote.market==='TWSE';
 const rows=table.filter(r=>(listed?r?.公司代號:r?.SecuritiesCompanyCode)===quote.code&&(listed?r.出表日期:r.Date)===roc);
 if(rows.length!==1)return null;
 const r=rows[0],s=num(listed?r['已發行普通股數或TDR原股發行股數']:r.Capitals);
 if(!Number.isSafeInteger(s)||s<=0)return null;
 if(listed&&/[-－]DR\b/i.test(r.公司簡稱??''))return null;
 if(!listed&&(num(r.ClosePrice)!==quote.close||!(num(r.MarketValue)>0)||Math.abs(s*quote.close/1e6-num(r.MarketValue))>=1))return null;
 return s;
}
