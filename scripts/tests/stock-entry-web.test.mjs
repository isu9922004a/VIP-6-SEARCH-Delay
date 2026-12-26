import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountBreakout} from '../../stock-breakout-ui-v951.mjs';
import {stockEntryLevels,stockEntryNotice} from '../../stock-entry-levels.mjs';
import analysis from '../../unified-analysis-v1.js';

const archive=code=>JSON.parse(readFileSync(new URL('../../data/research/2026-12-11/'+code+'.json',import.meta.url)));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function makeHost(){
 const doc={createElement(tag){
  return {tag,ownerDocument:doc,dataset:{},children:[],
   setAttribute(){},addEventListener(){},
   replaceChildren(...nodes){this.children=nodes;this.textContent='';},
   append(...nodes){this.children.push(...nodes);}};
 }};
 return doc.createElement('section');
}
function find(root,tag){
 return [...(root.tag===tag?[root]:[]),...root.children.flatMap(node=>find(node,tag))];
}
const texts=(root,tag)=>find(root,tag).map(node=>node.textContent);

test('web entry cards keep warnings with their own prices and clear stale values',async()=>{
 const host=makeHost(),raw=archive('6161');
 const render=mountBreakout(host,{ShitouOfficialResearchHistory:{get:()=>raw},ShitouUnifiedAnalysis:analysis});
 render(raw);await tick();
 const cards=find(host,'article');
 assert.deepEqual(cards.map(c=>c.dataset.entry),['BREAKOUT','RETEST']);
 assert.deepEqual(cards.map(c=>texts(c,'strong')[0]),['突破','回測']);
 assert.deepEqual(texts(cards[0],'dt'),['觀察價','失效參考']);
 assert.deepEqual(texts(host,'dd'),['49.19 元','41.50 元','暫無','暫無']);
 assert.match(texts(cards[0],'p')[0],/不宜當成買點/);
 assert.ok(cards[0].children.findIndex(n=>n.tag==='p')<cards[0].children.findIndex(n=>n.tag==='dl'));
 const levels=stockEntryLevels(analysis.evaluate(raw));
 cards.forEach((c,i)=>assert.deepEqual(texts(c,'p'),[levels[i].statusText,levels[i].actionText,levels[i].confirmationText].filter(Boolean)));
 assert.ok(texts(host,'small')[0].includes(stockEntryNotice));
 assert.match(texts(host,'small')[0],/不會自動下單/);
 render({...raw,close:1});await tick();
 assert.deepEqual(texts(host,'dd'),Array(4).fill('暫無'));
 render(null);assert.ok(host.hidden);assert.equal(host.children.length,0);
});

test('a late archive cannot replace the newer query or resurrect its prices',async()=>{
 const host=makeHost(),old=archive('6161'),current=archive('3008');
 let reply;
 const render=mountBreakout(host,{ShitouOfficialResearchHistory:{get:code=>code==='3008'?current:null,
  load:()=>new Promise(resolve=>{reply=resolve;})},ShitouUnifiedAnalysis:analysis});
 render(old);render(current);await tick();reply(old);await tick();
 assert.deepEqual(texts(host,'dd'),Array(4).fill('暫無'));
 assert.ok(texts(host,'span').some(s=>s.includes('24 分')));
});

test('1229 keeps its retest prices even after a failed breakout',async()=>{
 const host=makeHost(),raw=archive('1229');
 mountBreakout(host,{ShitouOfficialResearchHistory:{get:()=>raw},ShitouUnifiedAnalysis:analysis})(raw);
 await tick();
 const [breakout,retest]=find(host,'article');
 assert.deepEqual(texts(breakout,'dd'),['暫無','暫無']);
 assert.deepEqual(texts(retest,'dd'),['41.20 元','40.90 元']);
 assert.match(texts(retest,'p').join(''),/拉回.*收盤/);
 assert.equal(retest.className,'research-inline');
});

test('V9.61 beginner section shows missing company-action evidence without changing entry prices, and clears on a new query',async()=>{
 const host=makeHost(),raw=archive('6161');
 const render=mountBreakout(host,{ShitouOfficialResearchHistory:{get:()=>raw,proof:()=>({date:raw.closeDate,code:raw.stock,market:raw.market,sha256:'a'.repeat(64)})},ShitouUnifiedAnalysis:analysis});
 render(raw);await tick();
 const explanation=find(host,'section').find(x=>x.dataset.educationV961);
 assert.equal(explanation.dataset.educationV961,'DATA_INSUFFICIENT');
 assert.match(texts(explanation,'p').join(' '),/歷史價格待核對.*暫不判斷/);
 assert.equal(texts(explanation,'p').length,1);
 assert.doesNotMatch(texts(explanation,'p')[0],/假設|元/);
 assert.deepEqual(texts(host,'dd'),['49.19 元','41.50 元','暫無','暫無']);
 render({...raw,close:1});await tick();
 assert.match(texts(find(host,'section').find(x=>x.dataset.educationV961),'p')[0],/歷史價格待核對/);
 render(null);assert.equal(host.children.length,0);
});
