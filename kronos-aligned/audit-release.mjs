import {readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {verifyPublication} from '../timesfm/verify-publication.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),json=p=>JSON.parse(readFileSync(p,'utf8'));
const [old20Path,old1Path,stage]=process.argv.slice(2);
if(!old20Path||!old1Path||!stage)throw Error('Usage: audit-release OLD20_JSON OLD1_JSON VERIFIED_STAGE');
const old20=json(old20Path),old1=json(old1Path),aligned=json(resolve(stage,'manifest.json'));
const tm=verifyPublication('data/timesfm','.',false);
const stockCount=Object.keys(json('data/research/manifest.json').stocks).length;
const originalOneRaw=execFileSync('git',['show','HEAD:data/kronos/manifest.json']);
const originalTwentyRaw=readFileSync('data/kronos-future/manifest.json');
const timesfmRaw=readFileSync('data/timesfm/manifest.json');
const one=JSON.parse(originalOneRaw),twenty=JSON.parse(originalTwentyRaw),t=JSON.parse(timesfmRaw);
if(old20.asOf!==twenty.asOf||old1.asOf!==one.asOf||tm.asOf!==aligned.asOf||t.asOf!==aligned.asOf)throw Error('Audit manifest date changed');
const audited20=Object.entries(old20.originalKronos).filter(([key])=>key.startsWith('LEGACY_READY_')).reduce((n,[,v])=>n+v,0);
const audited1=old1.report.MODEL_SAMPLE_RECEIPT_CHECKED||0;
const out={schema:'shitou-timesfm-kronos-audit-v1',asOf:aligned.asOf,verifiedAt:new Date().toISOString(),universe:{stocks:stockCount,index:1,total:stockCount+1},
 originalKronos20Day:{manifestSha256:sha(originalTwentyRaw),verifiedAt:statSync(old20Path).mtime.toISOString(),...old20,auditedReady:audited20,auditRejected:old20.kronosCatalogReady-audited20,currentAsOf:old20.asOf===aligned.asOf},
 originalKronosOneDay:{manifestSha256:sha(originalOneRaw),verifiedAt:statSync(old1Path).mtime.toISOString(),...old1,auditedReady:audited1,auditRejected:old1.stockCatalog+old1.index-audited1,unavailable:stockCount+1-audited1,currentAsOf:old1.asOf===aligned.asOf},
 timesfm:{manifestSha256:sha(timesfmRaw),asOf:tm.asOf,ready:tm.ready,unavailable:tm.unavailable,unavailableReasons:old20.timesfmUnavailable,originalExactPairs:tm.paired},
 aligned:{manifestSha256:sha(readFileSync(resolve(stage,'manifest.json'))),candidateCount:aligned.candidateCount,addedPairs:aligned.readyCount,pendingCount:aligned.pending.length,unavailable:aligned.unavailable,terminalUnavailable:aligned.terminalUnavailable,sealed:aligned.sealed,totalExactPairs:tm.paired+aligned.readyCount},
 researchOnly:true,performanceValidated:false,tradeAllowed:false,note:'模型已完成不代表勝率已驗證。舊模型可執行但未能核對整個可比視窗時，不與TimesFM並列；資料不足、原流動性不符及非合法模型輸出不得冒充更新故障或交易訊號。'};
const dir=resolve(stage,'audit');mkdirSync(dir,{recursive:true});writeFileSync(resolve(dir,aligned.asOf+'.json'),JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({asOf:out.asOf,ready:out.aligned.addedPairs,exactPairs:out.aligned.totalExactPairs,unavailable:out.aligned.unavailable}));
