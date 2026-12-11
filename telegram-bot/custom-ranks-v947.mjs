import {evaluateStrategy} from '../custom-screener-strategies.mjs';

export const customRanks=Object.freeze({
  7:Object.freeze({id:'breakout_ma20_ma60',name:'突破月季線',command:'breakout'}),
  8:Object.freeze({id:'tangled_ma_breakout',name:'糾結突破',command:'tangled'})
});
export const strategyCount=8;
const hash=/^[a-f0-9]{64}$/;
const code=/^\d{4}$/;
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
export function unavailableCustomRank(n,date){
  return {ready:false,complete:false,text:n+'｜'+customRanks[n].name+'｜'+date+'\n正式榜單尚未核驗，不使用舊資料。'};
}
export function evaluateCustomArchive(data,market,date){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date??'')||data?.schema!=='CUSTOM_SCREENER_V1'||
     market?.marketCoverageReady!==true||data.date!==date||market.tradeDateIso!==date||
     !hash.test(data.snapshotHash)||data.snapshotHash!==market.contentSha256||
     !hash.test(data.historyManifestHash)||!Array.isArray(market.rows)||!Array.isArray(data.rows)||
     !Number.isSafeInteger(data.universe)||data.universe<1||data.rows.length!==data.universe||market.rows.length!==data.universe)return null;
  const universe=new Map(market.rows.map(r=>[r.code,r])), seen=new Set();
  if(universe.size!==data.universe)return null;
  for(const row of data.rows){
    const q=universe.get(row?.code);
    if(!q||!code.test(row.code)||seen.has(row.code)||typeof row.name!=='string'||!row.name.trim()||
       row.name!==q.name||row.market!==q.market||(row.close!==null&&row.close!==q.close))return null;
    seen.add(row.code);
  }
  return [7,8].map(n=>{
    const d=customRanks[n], matches=[], missing={};let unavailable=0;
    for(const row of data.rows){
      const result=evaluateStrategy(d.id,row);
      if(result.matched)matches.push({row,signals:result.signals});
      if(result.missingFields.length){
        unavailable++;
        for(const key of result.missingFields)missing[key]=(missing[key]??0)+1;
      }
    }
    matches.sort((a,b)=>b.row.changePct-a.row.changePct||a.row.code.localeCompare(b.row.code));
    const rows=matches.map(({row,signals})=>row.code+' '+row.name+'｜'+fmt.format(row.close)+' 元｜+'+
       fmt.format(row.changePct)+'%｜'+fmt.format(row.volumeLots)+' 張'+
       (signals.includes('20MA↑')?'｜20MA↑':''));
    const dailyRank={strategy:n,date,verified:true,name:d.name,complete:unavailable===0,formal:rows.length,unavailable,rows,observations:[]};
    const diagnostics=unavailable?'｜已核對 '+fmt.format(data.universe-unavailable)+' / '+fmt.format(data.universe)+' 檔':'';
    const lines=[n+'｜'+d.name+'｜'+date+' 盤後','正式候選 '+rows.length+' 檔｜資料不足 '+unavailable+' 檔',
       (dailyRank.complete?'完整市場核驗':'部分市場核驗，非完整市場排名')+diagnostics,
       ...rows.map((item,i)=>(i+1)+'. '+item)];
    if(!rows.length)lines.push(dailyRank.complete?'本日無符合條件股票。':'已核對範圍無候選，不代表全市場零入選。');
    if(unavailable){
      const fieldName={close:'收盤',high:'日最高價',high5dPrev:'前5日最高價',prevClose:'前收',changePct:'漲幅',
        volumeLots:'成交張數',volMa5:'前5日均量',ma5:'5MA',ma10:'10MA',ma20:'20MA',ma60:'60MA',
        prevMa5:'昨5MA',prevMa10:'昨10MA',prevMa20:'昨20MA',prevMa60:'昨60MA'};
      lines.push('缺漏：'+Object.entries(missing).sort((a,b)=>b[1]-a[1]).map(([k,v])=>(fieldName[k]??k)+' '+v+' 檔').join('／'));
    }
    return {ready:true,complete:dailyRank.complete,dailyRank,text:lines.join('\n')};
  });
}
