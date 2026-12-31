import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {expectedStatusDate,classifyPublication,loadDataStatus,dataStatusPaths,statusLines} from './postclose-status-v965.mjs';
const day='2026-12-29',target='2026-12-30',sha=x=>createHash('sha256').update(x).digest('hex');
const now=new Date('2026-12-29T23:00:00+08:00');
const idx={symbol:'TAIEX',completed:true,closeDate:day,close:100,dailySeries:[{date:day,close:100}],tradingCalendar:{verified:true,coverageYear:'2026',dates:['2026-12-24','2026-12-28',day,target,'2026-12-31']}};
test('expected date follows verified calendar rather than latest close; holiday/weekend and Taiwan cutoff',()=>{
 const stale={...idx,closeDate:'2026-12-24'};
 assert.equal(expectedStatusDate(stale,new Date('2026-12-25T22:00:00+08:00')),'2026-12-24');
 assert.equal(expectedStatusDate(stale,new Date('2026-12-27T22:00:00+08:00')),'2026-12-24');
 assert.equal(expectedStatusDate(stale,new Date('2026-12-28T14:59:00+08:00')),'2026-12-24');
 assert.equal(expectedStatusDate(stale,new Date('2026-12-28T15:00:00+08:00')),'2026-12-28');
 assert.equal(expectedStatusDate({...idx,tradingCalendar:{...idx.tradingCalendar,verified:false}},now),null);
 assert.equal(expectedStatusDate(stale,now),day);
});
test('date, source and publication proof guard; cutoff strict at 08:30',()=>{
 const b={date:day,expected:day,sourceValid:true,forecastTarget:target,generatedAt:'2026-12-29T22:00:00+08:00',now:new Date(target+'T08:29:00+08:00')};
 assert.equal(classifyPublication(b).state,'PUBLISHED_UNPROVEN');
 assert.equal(classifyPublication({...b,publicReceipt:'2026-12-29T23:00:00+08:00'}).state,'CURRENT');
 assert.equal(classifyPublication({...b,sourceValid:false,publicReceipt:'2026-12-29T23:00:00+08:00'}).state,'PENDING');
 assert.equal(classifyPublication({...b,date:'2026-12-28',publicReceipt:'2026-12-29T23:00:00+08:00'}).state,'PENDING');
 assert.equal(classifyPublication({...b,now:new Date(target+'T08:30:00+08:00'),publicReceipt:'2026-12-29T23:00:00+08:00'}).state,'EXPIRED');
 assert.equal(classifyPublication({...b,now:new Date(target+'T08:31:00+08:00'),generatedAt:target+'T08:30:00+08:00'}).state,'EXPIRED');
});
const fixture=()=>{
 const files={},set=(id,obj)=>files[dataStatusPaths[id]]=JSON.stringify(obj)+'\n';
 set('index',idx);
 const core={tradeDate:day.replaceAll('-',''),tradeDateIso:day,marketCoverageReady:true,rows:[{code:'2385'}],counts:{totalRows:1}};
 const hash=sha(JSON.stringify(core));set('market',{...core,contentSha256:hash,generatedAt:'2026-12-29T15:00:30+08:00'});
 set('research',{schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date:day,snapshotContentSha256:hash,universe:1});
 const hist=sha(files[dataStatusPaths.research]);
 const p={schema:'PRICE_WINDOW_V1',date:day,snapshotHash:hash,historyManifestHash:hist,records:{2385:{}}};set('price',{...p,contentSha256:sha(JSON.stringify(p))});
 const f={schema:'OPENING_FORECAST_MANIFEST_V1',asOf:day,target,snapshotHash:hash,historyManifestHash:hist,researchOnly:true,tradeAllowed:false,generatedAt:'2026-12-29T20:00:00+08:00',ready:1};
 set('opening',f);
 set('daily',{schema:'DAILY_CHANGE_RESEARCH_V1',date:'2026-12-28',snapshotHash:'a'.repeat(64)});
 set('audit',{schema:'POSTCLOSE_STATUS_V1',date:day,snapshotHash:hash,checkedAt:'2026-12-29T21:01:00+08:00',features:{
   daily:{state:'PUBLISH_PENDING',reason:'正式發布未完成'},context:{state:'RUNNING',reason:'核對產業'},
   opening:{publishedAt:'2026-12-29T21:00:00+08:00',sha256:sha(files[dataStatusPaths.opening])},
 }});
 const read=async p=>{if(!files[p])throw Error('missing');return files[p]};
 return {files,read,set,hash,hist};
};
test('current artifact, stale date, missing source and publication pending kept distinct',async()=>{
 const {read}=fixture(),s=await loadDataStatus(read,now),get=id=>s.features.find(x=>x.id===id);
 assert.equal(get('market').state,'CURRENT');assert.equal(get('price').state,'CURRENT');
 assert.equal(get('daily').date,'2026-12-28');assert.equal(get('daily').state,'PUBLISH_PENDING');
 assert.equal(get('context').state,'RUNNING');assert.equal(get('long').state,'PENDING');
 assert.equal(get('opening').state,'CURRENT');assert.equal(s.strategies.length,14);
 assert.match(statusLines(s).join('\n'),/生成時間≠正式發布時間/);
});
test('failed or forged publication evidence never appears as confirmed; stale audit ignored',async()=>{
 const {read,set,hash}=fixture();
 set('audit',{schema:'POSTCLOSE_STATUS_V1',date:'2026-12-28',snapshotHash:hash,checkedAt:'2026-12-29T21:00:00+08:00',features:{context:{state:'RUNNING'},opening:{publishedAt:'2026-12-29T21:00:00+08:00',sha256:'f'.repeat(64)}}});
 const s=await loadDataStatus(read,now);
 assert.equal(s.features.find(x=>x.id==='context').state,'PENDING');
 assert.equal(s.features.find(x=>x.id==='opening').state,'PUBLISHED_UNPROVEN');
});
test('public manifest receipt mismatches actual bytes after concurrent rewrite',async()=>{
 const {read,files,set}=fixture();
 const x=JSON.parse(files[dataStatusPaths.opening]);set('opening',{...x,ready:2});
 const s=await loadDataStatus(read,now);
 assert.equal(s.features.find(x=>x.id==='opening').state,'PUBLISHED_UNPROVEN');
});

test('AI screen checks rank sidecar historyManifestSha256 against exact official manifest bytes',async()=>{
 const {read,set,files,hash,hist}=fixture();
 set('ai',{schema:'SHITOU_AI_SCREEN_V942',date:day,snapshotHash:hash,universe:1});
 const proof={schema:'AI_SCREEN_RANK_SOURCE_V1',date:day,snapshotHash:hash,historyManifestSha256:hist,screenSha256:sha(files[dataStatusPaths.ai])};
 for(const [receipt,expected] of [[proof,'CURRENT'],[{...proof,historyManifestSha256:'a'.repeat(64)},'PENDING']]){
  set('aiSource',receipt);
  assert.equal((await loadDataStatus(read,now)).features.find(x=>x.id==='ai').state,expected);
 }
});
