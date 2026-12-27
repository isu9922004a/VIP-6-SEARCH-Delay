// The production Dashboard has additional strategy modules, independent of the
// repository's integration candidate. Bind their existing display values only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
const digest=s=>createHash('sha256').update(s).digest('hex');
function patch(source,edits){
 for(const [find,insert] of edits){
  assert.equal(source.split(find).length,2,'Unexpected stock formatter: '+find);
  source=source.replace(find,()=>insert);
 }
 return source;
}
export function extendStockSummary(directory){
 const worker=join(directory,'worker.js'),pattern=join(directory,'pattern948.mjs');
 const source=readFileSync(worker,'utf8'),template=readFileSync(pattern,'utf8');
 if(!source.includes('const dayCards=cards?.map(')){
  assert.equal(digest(source),'3f550519c5e1d1e9abf446c9e19307fdd45fc1be71aa00e62d6fe648dc216606','Unexpected stock worker version');
  assert.equal(digest(template),'9cca024a444f44a8784e5737922200081838a115d7ebc8473629ae7aa3f0450d','Unexpected stock formatter version');
  const next=patch(source,[
   // Summary and plan share the exact same approved daytrade cards and gates.
   // Neither card reader, data path, verification nor strategy is replaced.
   ["const priceCards=cmd&&cmd.tab!=='plan'?", "const priceCards=cmd?.tab&&cmd.tab!=='plan'?"],
   ["path=>read(path,fetcher),sha256,m.snapshotContentSha256))||'🏦","path=>read(path,fetcher),sha256,m.snapshotContentSha256,cmd?.tab==='chips'))||'🏦"],
   ["let p=null, watchLevel='pending';","let rating,p=null, watchLevel='pending';"],
   ['readConfirmationProgress:(p0,w0)=>','onRating:r=>{rating=r;},readConfirmationProgress:(p0,w0)=>'],
   ['let body=addChipContinuityV954(reply,date);',`const cards=await priceCards;
   const dayCards=cards?.map((card,i)=>pgDescribeV1({side:i?'short':'long',...card}));
   let body=addChipContinuityV954(reply,date);`],
   ['pgApplyV1(withProgress,await priceCards)','pgApplyV1(withProgress,cards)'],
   ['stockBrief({cmd,raw:data,body,report,trident,extra,proof:', 'stockBrief({cmd,raw:data,body,report,trident,extra,rating,dayCards,proof:']
  ]);
  const formatted=patch(template,[
   ["if(typeof extra.readConfirmationProgress==='function')","if(p&&extra.onRating)extra.onRating({score:p.score,grade:g.grade,risk:g.watch?.level});\n if(typeof extra.readConfirmationProgress==='function')"],
   ['function indicatorLine(bars){','function indicatorLine(bars,display={}){'],
   ["parts.push('短線動能 RSI5 '","Object.assign(display,{rsi5:rsi,rsiTone:strength});\n  parts.push('短線動能 RSI5 '"],
   ["const lines=['📊 盤後量價補充｜'+date],structure=[],next=[];", "const lines=['📊 盤後量價補充｜'+date],structure=[],next=[],display={};"],
   ["lines.push('▸ '+stockMean(60)+' '+stockPrice(m(60)));","display.ma60=m(60);\n  lines.push('▸ '+stockMean(60)+' '+stockPrice(display.ma60));"],
   ["if(raw.volumeUnit==='shares')lines.push(indicatorLine(bars));","if(raw.volumeUnit==='shares')lines.push(indicatorLine(bars,display));"],
   ['return {industry:quote?.industryName','return {display,industry:quote?.industryName'],
   ['institutionalLines(raw,date,sessions,read,sha256,snapshotHash){','institutionalLines(raw,date,sessions,read,sha256,snapshotHash,detail=false){'],
   ['const duration=dir?', "const amount10=detail&&Number.isFinite(s[k+'10Yi'])?'｜10 日估 '+stockYi(s[k+'10Yi']):'';\n   const duration=dir?"],
   ["stockLot(five)+' 張'+amount5);","stockLot(five)+' 張'+amount5+amount10);"]
  ]);
  writeFileSync(worker,next);
  writeFileSync(pattern,formatted);
 }else {
  // Only the menu revision may differ in a previously upgraded bundle.
  const normalized=source.replace('const menuVersion = "quant-6-entry-lists";','const menuVersion = "quant-5-atr-size";');
  const reviewed=normalized.replace('const menuVersion = "quant-5-atr-size";','const menuVersion = "quant-4-price-window";');
  const v962=digest(normalized)==='86dc85d5ce24c7410653ec4b50c6791be463b68f937770a266f4c4019f2683c5';
  const v963=digest(normalized)==='65543a659c30401064cdcbf7b37ffe27ad3948a192cdd0093d7b915e0f68a692';
  assert.ok(v963||v962||digest(reviewed)==='7f82583b1f1690c148712cf1ec6ef76f730ae9d50df500ccf2448cf290b5c279','Unreviewed summary bundle');
 }
 // The production formatter embeds the shared levels module. Replace only that
 // block on a reviewed revision so the phase travels with its own stop price.
 const bundle=readFileSync(pattern,'utf8');
 const prior='47ea1c9edb412eb34b2102928f67cbe90f2175f9c4a05901c4aa5a0efef4e4d4';
 const updated='d3c319f12db564e414cd9cf113b71935642b62e92843260da9c0656881a0181b';
 if(digest(bundle)===prior){
  const start=bundle.indexOf('// Presentation only: the prices and statuses');
  const end=bundle.indexOf('\nreturn {stockEntryLevels,stockEntryNotice};',start);
  assert.ok(start>=0&&end>start);
  const levels=readFileSync(new URL('../stock-entry-levels.mjs',import.meta.url),'utf8').replaceAll('export ','');
  const next=bundle.slice(0,start)+levels+bundle.slice(end);
  assert.equal(digest(next),updated,'Unexpected stock entry formatter');
  writeFileSync(pattern,next);
 }else assert.equal(digest(bundle),updated,'Unreviewed formatter');
 for(const name of ['industry-label.mjs','stock-summary.mjs','stock-brief-flow.mjs'])
  copyFileSync(new URL('../telegram-bot/'+name,import.meta.url),join(directory,name));
}
