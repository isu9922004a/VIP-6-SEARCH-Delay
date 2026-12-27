import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build,lightRow} from '../build-telegram-lights.mjs';
import {verdict} from '../../telegram-bot/stock-summary.mjs';

const code='1234',hit={id:'BREAKOUT',triggerPrice:100,stopPrice:95,actionState:'CLOSE_CONDITIONS_MET'};
const model={verified:true,ready:true,close:101,score:86,grade:'A',rating:{risk:'low'},levels:[hit]};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');

test('green uses confirmed waves only, preserves both prices and excludes the other three lights',()=>{
 const paired={id:'RETEST',triggerPrice:99,stopPrice:96};
 const result=lightRow(code,{model:{...model,levels:[hit,{...paired,actionState:hit.actionState}]}});
 assert.equal(verdict(model).light,'🟢 條件符合');
 assert.deepEqual(result,{code,score:86,grade:'A',plans:[{id:'BREAKOUT',triggerPrice:100,stopPrice:95},paired]});
 for(const changes of [{ready:false},{verified:false},{lifeBroken:true},{grade:'D'},{previous:{failed:true}},
  {blocked:true},{rating:{risk:'high'}},{levels:[{...hit,actionState:'NO_ENTRY',stopTooFar:true}]}]){
  assert.equal(lightRow(code,{model:{...model,...changes},review:{status:'DATA'}}),null);
 }
});

test('a confirmed plan with heat is still yellow, a day candidate alone is never green',()=>{
 const hot={...model,hot:true,rsi5:78.25,rsiTone:'偏熱／注意過熱'};
 assert.deepEqual(lightRow(code,{model:hot}).reasons,['RSI5 78.3 偏熱']);
 const dayCards=[{title:'當沖做多',status:'待盤中確認',entry:100,stop:98}];
 const pending={...model,dayCards,levels:[]};
 const result=lightRow(code,{model:pending},{scenarios:[],risks:[]});
 assert.equal(verdict(pending).light,'🟡 等待確認');
 assert.deepEqual(result.reasons,['尚無可確認的波段計畫']);
 assert.equal(result.plans,undefined);
});

test('yellow explains the nearest wave, exact quality limits, simultaneous risk blocks and missing numbers',()=>{
 const plan={...hit,actionState:'NO_ENTRY',signalStatus:'PENDING_CONFIRMATION'};
 const facts={model:{...model,close:99,levels:[plan],hot:true,rsiTone:'偏熱／注意過熱',rsi5:null}};
 const research={parameters:{volume:1.3,minRR:1.5,minSpacePct:2,maxStopPct:8},
  structureContext:{parameters:{closeLocation:.6,wickMax:.5}},
  risks:[{severity:'HIGH',code:'NEAR_RESISTANCE',evidence:{nextResistance:100}},{severity:'HIGH',code:'GAP'}],
  scenarios:[{...plan,quality:{priceStatus:'PENDING',volumeRatio5:1.1,closeLocation:.5,upperWickRatio:.1},
   riskReward:{status:'KNOWN',rr:1.2,stopPct:9,spacePct:3},riskDecision:'BLOCKED'}]};
 const {reasons}=lightRow(code,facts,research);
 const text=reasons.join('、');
 for(const term of ['收盤需高於 100.00','量比 1.10 倍未達 1.3 倍','收盤偏弱','壓力 100.00 太近',
  '報酬風險比 1.20 未達 1.5','9.0% 過遠','跳空過大','短線過熱'])assert.ok(text.includes(term),term);
 assert.doesNotMatch(text,/NaN|null|undefined/);
 assert.ok(reasons.length<=6&&reasons.every(x=>x.length<=80));
});

const root=fileURLToPath(new URL('../../',import.meta.url));
const market=JSON.parse(readFileSync(root+'data/market/latest.json','utf8'));
// Reference codes from the archived individual reports, independent of list generation.
test('published 2026-12-24 release agrees with the 266 stock reports and binds all receipts',
 {skip:market.contentSha256!=='9329b2a21fc77ef6f4265d76e5c108d318359c466b40017c2c11d47470eb9bde'},async()=>{
 const {contentSha256,...data}=await build(root);
 assert.equal(digest(data),contentSha256);
 assert.equal(data.snapshotHash,market.contentSha256);
 assert.equal(data.restrictionHash,digest(market.exclusionStatus));
 assert.equal(data.checked,266);
 assert.deepEqual(data.green,[]);
 assert.deepEqual(data.near.map(x=>x.code),['2388','3702','5388','2254','2365','9958','2548','2316','3036',
  '2634','1319','7765','2451','1229','2105','1536','9939','2405']);
 const item=data.near.find(x=>x.code==='1229');
 assert.match(item.reasons.join('、'),/收盤需高於 42\.50.*量比 0\.83 倍未達 1\.2 倍.*壓力 42\.00 太近/);
});
