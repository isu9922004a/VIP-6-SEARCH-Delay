// Apply to the reviewed Dashboard bundle only. Never replace strategy or delivery modules.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export function extendStockBrief(directory){
 const file=join(directory,'worker.js');
 let source=readFileSync(file,'utf8');
 const marker='// Manual stock summary and detail tabs';
 if(!source.includes(marker)){
  assert.equal(createHash('sha256').update(source).digest('hex'),
   'e5159776bd3b8830b185060637c7423ab128b1948fa1b875b52c9e236d8eb9a6','Unreviewed stock query bundle');
  const edit=(from,to)=>{
   assert.equal(source.split(from).length,2,'Unexpected dashboard entry: '+from);
   source=source.replace(from,()=>to);
  };
  const retry='if (retryFetch && e instanceof DataError) return response(cmd, retryFetch, now);';
  edit(retry,retry+'\n    const notice=partialNotice(cmd,e);if(notice)return notice;');
  edit('getStock(code,date,fetcher=runtimeFetch){','getStock(code,date,fetcher=runtimeFetch,cmd){');
  edit('getStockByName(name, date, fetcher = runtimeFetch) {','getStockByName(name, date, fetcher = runtimeFetch, cmd) {');
  edit('getStock(matches[0][0], date, fetcher);','getStock(matches[0][0], date, fetcher, cmd);');
  edit('getStock(cmd.code, market.date, fetcher);','getStock(cmd.code, market.date, fetcher, cmd);');
  edit('getStockByName(cmd.name, market.date, fetcher);','getStockByName(cmd.name, market.date, fetcher, cmd);');
  edit('const priceCards=supplement(marketRead.then(async market=>{const gate=await verifyReadLiquidity({date,market,manifest:manifestRead957,read,fetcher});return Promise.all(',
   `const admission=supplement(marketRead.then(async market=>({
   gate:await verifyReadLiquidity({date,market,manifest:manifestRead957,read,fetcher}),
   limits:market.exclusionStatus,market
 })).catch(()=>null));
 const priceCards=cmd&&cmd.tab!=='plan'?null:supplement(admission.then(async result=>{
   if(!result)return null;
   const {market,gate}=result;
   return Promise.all(`);
  edit('return appendBeginnerRiskHints961(addChipContinuityV954(',
   `if(cmd)return stockBrief({cmd,raw:data,body:reply,proof:{...e,date},fundamental:await fundamental});
  return appendBeginnerRiskHints961(addChipContinuityV954(`);
  edit('return appendBeginnerRiskHints961(await addLongContextV956(',
   `if(cmd){
   const {gate,limits}=await admission||{};
   let body=addChipContinuityV954(reply,date);
   if(cmd.tab==='plan')body=tgSwingPullbackReplyV1(pgApplyV1(withProgress,await priceCards),data,report,date);
   if(cmd.tab==='tech')body=addContextV955(body,data);
   return stockBrief({cmd,raw:data,body,report,trident,extra,proof:{...e,date},gate,limits,
     readText:entryReadText(fetcher),snapshotHash:m.snapshotContentSha256,fundamental:await fundamental});
 }
 return appendBeginnerRiskHints961(await addLongContextV956(`);
  source+='\n'+marker+`
import {parseDetail,stockKeyboard,stockBrief,partialNotice} from './stock-brief.mjs';
{
 const originalParse=parse,originalKeyboard=keyboardFor,originalCallback=callbackCommand;
 parse=s=>parseDetail(s)??originalParse(s);
 callbackCommand=s=>parseDetail(s)?s:originalCallback(s);
 keyboardFor=cmd=>stockKeyboard(cmd,originalKeyboard(cmd));
 help+='\\n個股先看趨勢與進場燈號。點下方按鈕查看技術、法人、波段與假突破。';
}
`;
 }
 const module=readFileSync(new URL('../telegram-bot/stock-brief.mjs',import.meta.url),'utf8')
  .replaceAll("from '../","from './").replace("'./stock-lifeline-v934.mjs'","'./stock-lifeline-v934.js'");
 writeFileSync(join(directory,'stock-brief.mjs'),module);
 writeFileSync(file,source);
}
