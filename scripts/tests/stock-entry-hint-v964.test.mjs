import test from 'node:test';
import assert from 'node:assert/strict';
import {beginnerEntryHint,openingCautionPrice,loadEntryLight} from '../../stock-entry-hint-v964.mjs';
import {createHash} from 'node:crypto';
const base=(close,priorHigh,opts={})=>({raw:{close},guard:{close,priorHigh,breakout:close>priorHigh,watch:false,reasons:[],...opts},eligibleEvidence:true});
test('5388 example: wait for retest and open caution, no buy from an overheat',()=>{
 const h=beginnerEntryHint({...base(109.5,102.5,{watch:true,reasons:['短線過熱']}),light:{state:'NEAR'}});
 assert.equal(h.state,'WAIT');assert.match(h.lines.join('\n'),/現在先不買.*短線漲太快，等待確認/);
 assert.match(h.lines.join('\n'),/102\.50 元.*收盤守穩/);assert.match(h.lines.join('\n'),/113\.00 元.*3%警戒/);
});
test('3042 example: wait for confirmed close and abandon original excessive risk',()=>{
 const h=beginnerEntryHint({...base(121,131),levels:[{actionState:'NO_ENTRY',stopTooFar:true}]});
 assert.equal(h.state,'NO_CHASE');assert.match(h.lines.join('\n'),/現在先不買.*停損太遠/);
 assert.match(h.lines.join('\n'),/收盤高於 131\.00 元，成交量也要跟上/);assert.match(h.lines.join('\n'),/125\.00 元/);
});
test('missing evidence cannot expose a price or new candidate; verified green still needs next-day confirmation',()=>{
 assert.equal(beginnerEntryHint({...base(109.5,102.5),eligibleEvidence:false}).state,'PENDING');
 assert.doesNotMatch(beginnerEntryHint().lines.join(''),/\d+\.\d+ 元/);
 assert.match(beginnerEntryHint({...base(109.5,102.5),light:{state:'GREEN'}}).lines[0],/仍需重新確認/);
 assert.doesNotMatch(beginnerEntryHint(base(109.5,102.5)).lines[0],/條件符合/);
 assert.equal(openingCautionPrice(121),125);assert.equal(openingCautionPrice(109.5),113);
});
test('existing light receipt requires same-date snapshot, verified price hash and exact stock proof',async()=>{
 const h='a'.repeat(64),sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex'),date='2026-12-24';
 const raw={closeDate:date,stock:'5388',market:'TWSE'},proof={date,code:raw.stock,market:raw.market,sha256:h};
 const release={date,snapshotHash:h,historyManifestHash:h,records:{'5388':{sha256:h}}};
 const core={schema:'TG_LIGHTS_V1',date,snapshotHash:h,historyManifestHash:h,priceHash:sha(release),restrictionHash:h,liquidityHash:h,green:[],near:[{code:'5388',reasons:['短線過熱']}]};
 const read=()=>JSON.stringify({...core,contentSha256:sha(core)});
 assert.equal((await loadEntryLight(read,{raw,proof,release,snapshotHash:h})).state,'NEAR');
 assert.equal(await loadEntryLight(read,{raw:{...raw,closeDate:'2026-12-23'},proof,release,snapshotHash:h}),null);
 assert.equal(await loadEntryLight(()=>JSON.stringify({...core,contentSha256:h}),{raw,proof,release,snapshotHash:h}),null);
});
