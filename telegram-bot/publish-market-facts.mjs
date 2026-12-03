import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {expectedSession,taipei,summarize} from './core.mjs';
import {officialMarketAmount,officialStockBreadth,parseArchivedTwseMarketFacts} from './market-brief-v1.mjs';

const now=new Date(),t=taipei(now),date=t.date,compact=date.replaceAll('-','');
const index=JSON.parse(await readFile('data/index/TAIEX.json','utf8'));
if(t.minute<15*60||index.closeDate!==date||expectedSession(index,now)!==date){
 console.log('Skip: the most recent complete index is not today’s Taiwan session.');
 process.exit(0);
}
if(index.instrumentType!=='TAIEX'||index.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.priceAdjustment?.basis!=='OFFICIAL_INDEX_LEVEL'||index.priceAdjustment?.verified!==true)throw Error('Unverified official index');
const r=summarize(index,date,'TAIEX');
async function capture(endpoint){
 const url='https://www.twse.com.tw/rwd/zh/afterTrading/'+endpoint;
 for(let i=0;i<2;i++){
  try{
   const reply=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(9000)});
   if(!reply.ok)throw Error('TWSE '+reply.status);
   const bytes=Buffer.from(await reply.arrayBuffer());
   if(bytes.length>2e6)throw Error('Unexpected report size');
   return {body:JSON.parse(bytes.toString('utf8')),sha256:createHash('sha256').update(bytes).digest('hex')};
  }catch(err){if(i===1)throw err;}
 }
}
const [amount,breadth]=await Promise.all([capture('FMTQIK?response=json&date='+compact),capture('MI_INDEX?type=MS&response=json&date='+compact)]);
const payload={
 schema:'TELEGRAM_TWSE_MARKET_FACTS_V1',date,scope:'TWSE_STOCKS',close:r.close,indexReceiptSha256:index.sourceReceipt?.sha256,
 turnover:officialMarketAmount(amount.body,date,r.close),breadth:officialStockBreadth(breadth.body,date),
 fmtqikSha256:amount.sha256,miIndexSha256:breadth.sha256,publishedAt:now.toISOString()
};
if(!parseArchivedTwseMarketFacts(payload,index,date,now))throw Error('Official market archive did not pass the same-date/receipt gate');
const dir='data/postmarket-brief',file=dir+'/'+date+'.json';
const previous=await readFile(file,'utf8').then(JSON.parse).catch(()=>null);
if(previous&&parseArchivedTwseMarketFacts(previous,index,date,now)&&
 JSON.stringify([previous.turnover,previous.breadth])===JSON.stringify([payload.turnover,payload.breadth])){
 console.log('Unchanged '+date);
}else{
 await mkdir(dir,{recursive:true});
 await writeFile(file,JSON.stringify(payload)+'\n');
 console.log('Verified model-independent TWSE facts for '+date);
}
