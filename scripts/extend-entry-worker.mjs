// Upgrade only the reviewed 14-strategy Cloudflare dashboard build. Refuse unknown revisions.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
export function extendEntryWorker(directory){
 const file=join(directory,'worker.js');
 let source=readFileSync(file,'utf8');
 const marker='// Stock conclusions and manual price checks';
 if(!source.includes(marker)){
  assert.equal(createHash('sha256').update(source).digest('hex'),'eeac5c987a4d0ac5a6bb19d73a5a0b413dde27e6241562ea68b9589d1a8e2edc','Unreviewed dashboard bundle');
  source=source.slice(0,source.indexOf('// Shared education module V9.61 sha256:'))
    .replace('extra.longQuote956,fetcher),data);','extra.longQuote956,fetcher),data,{...e,date},fetcher,m.snapshotContentSha256);')
    .replace('const menuVersion = "quant-3-course-strategies";','const menuVersion = "quant-4-price-window";');
  assert.ok(source.includes('extra.longQuote956,fetcher),data,{...e,date},fetcher,m.snapshotContentSha256);'));
  source+=`// Stock conclusions and manual price checks
import {entryButtons,entryHelp,parseEntry,entryReply,entryCallback,entryKeyboard,stockRiskReply} from './entry-menu.mjs';
const entryReadText=fetcher=>async path=>new TextDecoder().decode((await read(path,fetcher)).bytes);
function appendBeginnerRiskHints961(reply,raw,proof,fetcher,snapshotHash){
  return stockRiskReply(reply,raw,proof,entryReadText(fetcher),snapshotHash);
}
{
  const priorParse=parse,priorResponse=response,priorCallback=callbackCommand,priorKeyboard=keyboardFor;
  parse=text=>parseEntry(text)??priorParse(text);
  callbackCommand=value=>entryCallback(value)?value:priorCallback(value);
  keyboardFor=cmd=>entryKeyboard(cmd,priorKeyboard(cmd));
  response=async(cmd,fetcher=runtimeFetch,now=new Date(),retryFetch)=>{
    const result=await entryReply(cmd,entryReadText(retryFetch||fetcher),now);
    if(result!==null)return result;
    const reply=await priorResponse(cmd,fetcher,now,retryFetch);
    if(typeof reply==='string'&&['daily','status'].includes(cmd.type))
      return reply.replace('同日正式榜單：','日報收錄第 1～9 套｜同日榜單：');
    return reply;
  };
  rows.splice(1,0,entryButtons);
  commands.splice(3,0,...entryButtons.map(b=>({command:b.callback_data.slice(1),description:b.text})));
  help=help.replace('十大策略正式候選','適用流動性檢查的正式候選')+'\\n\\n'+entryHelp;
  strategyMenu+='\\n'+entryHelp;
}
`;
 }else {
  assert.match(source,/const menuVersion = "quant-(?:4-price-window|5-atr-size|6-entry-lists)";/);
 }
 for(const name of ['calendar-coverage','atr-risk','entry-board','entry-guard','stock-education-v961','stock-direction-v963','postclose-context-v955','price-window','strategy-liquidity-v957',
     'breakout-watch-v949','market-risk-snapshot-v934','strategy-breakout-review-v958']){
   copyFileSync(new URL('../'+name+'.mjs',import.meta.url),join(directory,name+'.mjs'));
 }
 for(const file of ['entry-menu.mjs','entry-lists.mjs']){
  const module=readFileSync(new URL('../telegram-bot/'+file,import.meta.url),'utf8');
  writeFileSync(join(directory,file),module.replaceAll("from '../","from './"));
 }
 writeFileSync(file,source);
}
