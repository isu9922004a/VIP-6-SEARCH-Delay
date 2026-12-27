import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadMarketContext,checkedPayload,SCHEMA,ROOT} from '../market-context-v1.mjs';
const read=async p=>readFile(p,'utf8'),manifest=JSON.parse(await read(ROOT+'manifest.json')),snap=JSON.parse(await read('data/market/latest.json'));
assert.equal(manifest.schema,SCHEMA);assert.equal(manifest.date,snap.tradeDateIso);assert.equal(manifest.snapshotHash,snap.contentSha256);
assert.equal(manifest.identities.length,snap.rows.length);
const board=await checkedPayload(await read(ROOT+'market.json'),manifest.market,manifest);assert.ok(board);
const readRows={};for(const p of Object.values(manifest.shards)){const d=await checkedPayload(await read(ROOT+p.path),p,manifest);assert.ok(d);for(const [c,r] of Object.entries(d.rows)){assert.ok(!readRows[c]);readRows[c]=r;}}
assert.equal(Object.keys(readRows).length,manifest.identities.length);
for(const q of snap.rows){const r=readRows[q.code];assert.ok(r&&r.code===q.code&&r.name===q.name&&r.market===q.market);if(r.breakout)assert.equal(r.breakout.close,q.close);if(r.holders)assert.ok(r.holders.date<=manifest.date&&r.holders.pct>=0&&r.holders.pct<=100);}
assert.equal(board.counts.holders,Object.values(readRows).filter(r=>r.holders).length);
assert.equal(board.counts.breakout,Object.values(readRows).filter(r=>r.breakout).length);
assert.equal(board.counts.universe,snap.rows.length);
const v=await loadMarketContext(read,{now:new Date(manifest.date+'T19:00:00+08:00'),code:manifest.identities[0].code});assert.equal(v?.stock?.code,manifest.identities[0].code);
const byName=manifest.identities.find(x=>manifest.identities.filter(y=>y.name===x.name).length===1);assert.ok(byName);const named=await loadMarketContext(read,{now:new Date(manifest.date+'T19:00:00+08:00'),name:byName.name});assert.equal(named?.stock?.code,byName.code);
console.log('VERIFIED',manifest.date,board.counts);
