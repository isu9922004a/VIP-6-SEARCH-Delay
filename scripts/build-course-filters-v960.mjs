import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {COURSE_SCHEMA,COURSE_DEFS,COURSE_WINDOW,evaluateCourseDaily} from '../course-filters-v960.mjs';
import {verifyLiquidityArtifact} from '../strategy-liquidity-v957.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
export function inspectCourseMarket(snapshot,date){
 const {generatedAt,note,exclusionStatus,contentSha256,...core}=snapshot??{};
 if(core.tradeDateIso!==date||core.tradeDate!==date.replaceAll('-','')||core.marketCoverageReady!==true||
 !Array.isArray(core.rows)||core.rows.length!==core.counts?.totalRows||sha(JSON.stringify(core))!==contentSha256)throw Error('COURSE_SNAPSHOT '+date);
 const result=new Map();for(const q of core.rows){if(!/^\d{4}$/.test(q.code)||q.quoteDate!==core.tradeDate||!['TWSE','TPEX'].includes(q.market)||result.has(q.code))throw Error('COURSE_ROW');result.set(q.code,q);}return result;
}
export async function buildCourseFilters({read,expectedDate}){
 const market=JSON.parse(await read('market/latest.json')),calendar=JSON.parse(await read('market/research-calendar.json')),dates=calendar.dates?.slice(-COURSE_WINDOW);
 if(calendar.verified!==true||calendar.sourceSnapshotDate!==expectedDate||calendar.sourceSnapshotHash!==market.contentSha256||
 dates?.length!==COURSE_WINDOW||dates.at(-1)!==expectedDate||dates.some((d,i)=>i&&d<=dates[i-1]))throw Error('COURSE_CALENDAR');
 const manifestBytes=await read('research/manifest.json'),manifest=JSON.parse(manifestBytes);
 if(manifest.verified!==true||manifest.date!==expectedDate||manifest.snapshotContentSha256!==market.contentSha256||manifest.universe!==market.rows.length)throw Error('COURSE_MANIFEST');
 const liquidity=await verifyLiquidityArtifact(JSON.parse(await read('strategy-liquidity/latest.json')),{market,date:expectedDate,historyManifestHash:sha(manifestBytes)});
 if(!liquidity)throw Error('COURSE_LIQUIDITY');
 const snapshots=await Promise.all(dates.map(async d=>d===expectedDate?market:JSON.parse(await read('market/archive/'+d+'.json'))));
 const maps=snapshots.map((s,i)=>inspectCourseMarket(s,dates[i]));const ex=market.exclusionStatus;
 const exReady=ex?.ready===true&&ex.date===expectedDate&&[ex.twseCodes,ex.tpexCodes,ex.specialCodes].every(Array.isArray);
 const excluded=new Set(exReady?[...ex.twseCodes,...ex.tpexCodes,...ex.specialCodes]:[]);
 let evaluated=0,dataPending=0,liquidityExcluded=0;const rows=[];
 for(const q of [...market.rows].sort((a,b)=>a.code.localeCompare(b.code))){
 const gate=liquidity.records[q.code];
 if(gate.swing.status==='FAIL'){liquidityExcluded++;continue}
 if(gate.swing.status!=='PASS'){dataPending++;continue}
 const matches=evaluateCourseDaily(maps.map(m=>m.get(q.code)),gate,{excluded:excluded.has(q.code),exReady});
 if(!matches){dataPending++;continue}
 evaluated++;for(const r of matches)rows.push({code:q.code,name:q.name,market:q.market,close:q.close,...r});
 }
 const p={schema:COURSE_SCHEMA,asOf:expectedDate,marketSha256:market.contentSha256,historyManifestHash:liquidity.historyManifestHash,
 sourceDates:dates,sourceHashes:Object.fromEntries(snapshots.map((s,i)=>[dates[i],s.contentSha256])),definitions:COURSE_DEFS,universe:market.rows.length,evaluated,dataPending,liquidityExcluded,rows};
 return {...p,contentSha256:sha(JSON.stringify(p))};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const date=process.argv[2],root=resolve(process.argv[3]??'data'),out=resolve(process.argv[4]??'data/course-filters/latest.json');
 const result=await buildCourseFilters({expectedDate:date,read:p=>readFile(resolve(root,p))});
 await mkdir(dirname(out),{recursive:true});const temp=out+'.tmp';await writeFile(temp,JSON.stringify(result)+'\n');await rename(temp,out);
 console.log(result.asOf,result.evaluated,result.dataPending,result.liquidityExcluded,result.rows.length);
}
