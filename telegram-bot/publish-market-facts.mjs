import {calendarCovers} from '../calendar-coverage.mjs';
import {acceptsTurnoverRevision} from './turnover-revision.mjs';
import {readFile,mkdir,writeFile,appendFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {expectedSession,summarize} from './core.mjs';
import {officialMarketAmount,officialStockBreadth,parseArchivedTwseMarketFacts} from './market-brief-v1.mjs';

const now=new Date();
const index=JSON.parse(await readFile(process.env.INDEX_SNAPSHOT || 'data/index/TAIEX.json','utf8'));
const requested=process.env.TRADE_DATE || '';
const date=requested || expectedSession(index,now);
const earliest=Date.parse(date+'T15:00:00+08:00');
const calendar=index.tradingCalendar;
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(earliest) ||
    !calendarCovers(calendar,date) ||
    !calendar.dates?.includes(date) || +now<earliest) {
 throw Error('Not a completed verified exchange session: '+date);
}
if (!requested && +now-earliest>36*3600_000) {
 console.log('Automatic window closed for '+date+'; use workflow_dispatch with trade_date for a backfill.');
 process.exit(0);
}
if (index.closeDate!==date) throw Error('Expected '+date+' index, found '+index.closeDate+'; retry with the same-day snapshot.');
const compact=date.replaceAll('-','');
if(index.instrumentType!=='TAIEX'||index.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.priceAdjustment?.basis!=='OFFICIAL_INDEX_LEVEL'||index.priceAdjustment?.verified!==true)throw Error('Unverified official index');
const r=summarize(index,date,'TAIEX');
const twse='https://www.twse.com.tw';
async function captureValidated(label,sources){
 const errors=[];
 for(const [url,parse] of sources){
  try{
   const reply=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(9000)});
   if(!reply.ok)throw Error('HTTP '+reply.status);
   const bytes=Buffer.from(await reply.arrayBuffer());
   if(bytes.length>2e6)throw Error('unexpected report size');
   const value=parse(JSON.parse(bytes.toString('utf8')));
   if(value===null)throw Error('date or value mismatch');
   return {value,url,sha256:createHash('sha256').update(bytes).digest('hex')};
  }catch(err){errors.push(new URL(url).pathname+': '+err.name+(err instanceof SyntaxError?' (not JSON)':' '+err.message));}
 }
 throw Error(label+' '+date+' unavailable: '+errors.join('; '));
}
const fmtqik='FMTQIK?response=json&date='+compact, ms='MI_INDEX?type=MS&response=json&date='+compact;
const getAmount=body=>officialMarketAmount(body,date,r.close);
const getBreadth=body=>officialStockBreadth(body,date);
const [year,month,day]=date.split('-'),roc=(Number(year)-1911)+month+day;
const openBreadth=rows=>{
 if(!Array.isArray(rows))return null;
 const stocks=rows.filter(row=>row?.['類型']==='股票');
 if(stocks.length!==1||stocks[0]['出表日期']!==roc)return null;
 const row=stocks[0];
 if(!['上漲','漲停','下跌','跌停','持平'].every(k=>typeof row[k]==='string'&&/^\d+$/.test(row[k])))return null;
 return getBreadth({stat:'OK',date:compact,tables:[{title:'漲跌證券數合計',fields:['類型','股票'],
  data:[['上漲(漲停)',row['上漲']+'('+row['漲停']+')'],['下跌(跌停)',row['下跌']+'('+row['跌停']+')'],['持平',row['持平']]]}]});
};
const [amount,breadth]=await Promise.all([
 captureValidated('TWSE turnover',[[twse+'/rwd/zh/afterTrading/'+fmtqik,getAmount],[twse+'/exchangeReport/'+fmtqik,getAmount]]),
 captureValidated('TWSE stock breadth',[[twse+'/rwd/zh/afterTrading/'+ms,getBreadth],['https://openapi.twse.com.tw/v1/opendata/twtazu_od',openBreadth]])
]);
const payload={
 schema:'TELEGRAM_TWSE_MARKET_FACTS_V1',date,scope:'TWSE_STOCKS',close:r.close,indexReceiptSha256:index.sourceReceipt?.sha256,
 turnover:amount.value,breadth:breadth.value,
 fmtqikSha256:amount.sha256,miIndexSha256:breadth.sha256,publishedAt:now.toISOString()
};
if(!parseArchivedTwseMarketFacts(payload,index,date,now))throw Error('Official market archive did not pass the same-date/receipt gate');
const dir='data/postmarket-brief',file=dir+'/'+date+'.json';
const previousRaw=await readFile(file,'utf8').catch(err=>{
 if(err.code==='ENOENT')return undefined;
 throw err;
});
const previous=previousRaw===undefined?undefined:JSON.parse(previousRaw);
let revisionFile;
if(previous&&parseArchivedTwseMarketFacts(previous,index,date,now)&&
 JSON.stringify([previous.turnover,previous.breadth])===JSON.stringify([payload.turnover,payload.breadth])){
 console.log('Unchanged '+date);
}else if(previous!==undefined){
 // Both official FMTQIK endpoints must independently parse to the same new value.
 // Preserve the previous byte-for-byte archive and leave any other conflicts blocked.
 if(!acceptsTurnoverRevision({previous,payload,index,date,now,confirm:amount}))
  throw Error('Conflicting archive already exists: '+file);
 const otherUrl=amount.url.includes('/exchangeReport/')?twse+'/rwd/zh/afterTrading/'+fmtqik:twse+'/exchangeReport/'+fmtqik;
 const confirm=await captureValidated('TWSE turnover revision',[[otherUrl,getAmount]]);
 if(!acceptsTurnoverRevision({previous,payload,index,date,now,confirm}))
  throw Error('TWSE final turnover did not agree between the two reports: '+file);
 const previousHash=createHash('sha256').update(previousRaw).digest('hex');
 await mkdir(dir+'/revisions',{recursive:true});
 revisionFile=dir+'/revisions/'+date+'-'+previousHash+'.json';
 try{await writeFile(revisionFile,previousRaw,{flag:'wx'});}catch(e){
  if(e.code!=='EEXIST'||await readFile(revisionFile,'utf8')!==previousRaw)throw e;
 }
 payload.turnoverRevision={previousHash,previousTurnover:previous.turnover,confirmedFmtqikSha256:confirm.sha256};
 const temporary=file+'.'+process.pid+'.tmp';
 await writeFile(temporary,JSON.stringify(payload)+'\n',{flag:'wx'});
 await rename(temporary,file);
 console.log('Verified revised TWSE turnover for '+date+': '+previous.turnover+' → '+payload.turnover);
}else{
 await mkdir(dir,{recursive:true});
 await writeFile(file,JSON.stringify(payload)+'\n',{flag:'wx'});
 console.log('Verified model-independent TWSE facts for '+date);
}
if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,'archive_path='+file+'\n'+(revisionFile?'archive_revision_path='+revisionFile+'\n':''));
