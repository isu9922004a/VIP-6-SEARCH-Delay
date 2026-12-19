import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifiedSwingPullbackProgress,stockOutlook,mountBreakout} from '../../stock-breakout-ui-v951.mjs';
import {describeSwingPullbackProgress} from '../../swing-pullback-progress-v1.mjs';
import analysis from '../../unified-analysis-v1.js';
import {verifiedStage} from '../../stock-breakout-v951.mjs';
import {stockEntryLevels} from '../../stock-entry-levels.mjs';

const raw=JSON.parse(fs.readFileSync(new URL('../../data/research/2026-12-18/6887.json',import.meta.url)));
const date=raw.closeDate;
const evidence={code:raw.stock,market:raw.market,date,sha256:'a'.repeat(64)};
test('existing price rows unchanged; additional display uses only verified same-day official bars',async()=>{
 const history={get:()=>raw,proof:r=>r===raw?evidence:null};
 const result=await stockOutlook({ShitouOfficialResearchHistory:history,ShitouUnifiedAnalysis:analysis},raw.stock,date,raw.close,raw.market);
 assert.deepEqual(result.entryLevels,stockEntryLevels(verifiedStage(raw,date,analysis)));
 assert.deepEqual(result.swingPullback,describeSwingPullbackProgress({date,bars:raw.canonicalBars}));
 assert.equal(result.swingPullback.state,'stabilizing');
 assert.match(result.swingPullback.notice,/未確認長期籌碼.*不是買進訊號/);
});
test('absent or mismatched archive proof, gapped dates, changed volume and future bars never imply failure',()=>{
 const future=structuredClone(raw),gap=structuredClone(raw),changed=structuredClone(raw);
 future.canonicalBars.at(-1).date='2026-12-21';
 gap.tradingCalendar.dates.splice(gap.tradingCalendar.dates.indexOf('2026-12-17'),1);
 changed.canonicalBars.at(-1).volume++;
 for(const [r,p] of [[raw,null],[raw,{...evidence,date:'2026-12-17'}],[future,evidence],[gap,evidence],[changed,evidence]]){
  assert.equal(verifiedSwingPullbackProgress({proof:()=>p},r).state,'unknown');
 }
});
test('read-only progress stays inside the existing swing card, not the intraday section',async()=>{
 const doc={createElement(tag){return {tag,ownerDocument:doc,dataset:{},children:[],setAttribute(){},addEventListener(){},
  replaceChildren(){this.children=[];this.textContent='';},append(...nodes){this.children.push(...nodes);}}}};
 const host=doc.createElement('section');
 const render=mountBreakout(host,{ShitouOfficialResearchHistory:{get:()=>raw,proof:()=>evidence},ShitouUnifiedAnalysis:analysis});
 render(raw);
 await new Promise(resolve=>setImmediate(resolve));
 const panel=host.children.find(c=>c.className==='entry-levels');
 const progress=panel.children.find(c=>c.dataset.pullbackProgress);
 assert.equal(progress.dataset.pullbackProgress,'stabilizing');
 assert.match(progress.children[0].textContent,/初步止穩，待轉強/);
 assert.equal(panel.children.filter(c=>c.dataset.entry).length,2);
});
