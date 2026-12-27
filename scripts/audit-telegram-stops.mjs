// Offline replay. Supply one or more complete, dated project checkouts.
// No price, stop, or threshold is written back to the site or Telegram.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {loadEntryBoard} from '../entry-board.mjs';
import {stockConclusion} from '../price-window.mjs';
import {stockEntryLevels} from '../stock-entry-levels.mjs';
import {verifiedStage} from '../stock-breakout-v951.mjs';
import analysis from '../unified-analysis-v1.js';

async function audit(root){
 const read=path=>readFileSync(resolve(root,path),'utf8');
 const release=JSON.parse(read('data/price-check/latest.json'));
 const {date,records}=release;
 const board=await loadEntryBoard(read,new Date(date+'T11:00Z'));
 assert.ok(board.restrictionReady,'Missing same-day restrictions');
 const eligible=board.rows.filter(row=>row.guard);
 assert.ok(eligible.length,'No verified entry records');
 const counts=new Map();
 for(const {code,market} of eligible){
  const source=read('data/research/'+date+'/'+code+'.json');
  const sha256=createHash('sha256').update(source).digest('hex');
  assert.equal(sha256,records[code].sha256,code);
  const raw=JSON.parse(source);
  assert.equal(stockConclusion(raw,{code,market,date,sha256},release).state,'RESEARCH_ONLY',code);
  // Rerun both the close-based risk model and the trigger-based presentation
  // check. Counting projected stop distances alone overstates exclusions.
  for(const limit of [null,10,12]){
   const engine=limit===null?analysis:{evaluate:r=>analysis.evaluate(r,{parameters:{maxStopPct:limit}})};
   const research=verifiedStage(raw,date,engine);
   assert.ok(research,'Missing verified wave analysis for '+code);
   const levels=stockEntryLevels(research);
   const stats=counts.get(limit)??{maxStopPct:research.parameters.maxStopPct,
    technical:0,wide:0,confirmedAndWide:0,passedWave:0};
   assert.equal(stats.maxStopPct,research.parameters.maxStopPct);
   const confirmed=levels.filter(x=>x.signalStatus==='CONFIRMED');
   if(confirmed.length)stats.technical++;
   if(levels.some(x=>x.stopTooFar))stats.wide++;
   if(confirmed.some(x=>x.stopTooFar))stats.confirmedAndWide++;
   if(confirmed.some(x=>x.actionState==='CLOSE_CONDITIONS_MET'&&x.triggerPrice<raw.close))stats.passedWave++;
   counts.set(limit,stats);
  }
 }
 // A passed wave is necessary for green, never sufficient on its own.
 return {date,checked:eligible.length,baseline:counts.get(null),trials:[counts.get(10),counts.get(12)]};
}
const roots=process.argv.slice(2);
for(const root of roots.length?roots:['.'])console.log(JSON.stringify(await audit(root)));
