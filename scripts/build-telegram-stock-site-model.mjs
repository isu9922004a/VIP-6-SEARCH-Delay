// Copy only the original, pure site functions; leave the protected Worker unchanged.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
export const input=new URL('../stock-worker.mjs',import.meta.url);
export const output=new URL('../telegram-bot/stock-site-model.generated.mjs',import.meta.url);
const constants=['FIB_LOOKBACK_DAYS','FIB_MAX_RETRACE_OF_AB','FIB_MIN_AB_PCT','FIB_MIN_RETRACE_OF_AB','FIB_PIVOT_LEFT','FIB_PIVOT_RIGHT'];
const functions=['analyzeFibonacciNPattern','buildFibPatternResult','calculateRSISeries','detectSwingPivots','evaluateFibonacciPatternLifecycle','findLatestActiveABPattern','getPivotConfirmDate','isTaiwanTradingWeekdayIsoDate','isValidDailyRow','makeFibNotFormedResult','normalizeSwingPivots','round','rsiFromAverages','summarizeCompletedFibPattern','summarizeFailedFibPattern'];
export function copyModel(source){
 const matches=(pattern,name)=>{
  const found=[...source.matchAll(pattern)];
  assert.equal(found.length,1,'Expected one site definition: '+name);
  return found[0][0];
 };
 const defs=[
  matches(/^const VERIFIED_TWSE_CLOSED_DATES_CB1 = new Set\(\[\n[\s\S]*?^\]\);$/gm,'VERIFIED_TWSE_CLOSED_DATES_CB1'),
  ...constants.map(n=>matches(new RegExp('^const '+n+' = [^\\n]+?;$','gm'),n)),
  ...functions.map(n=>matches(new RegExp('^function '+n+'\\([\\s\\S]*?^}','gm'),n)),
 ];
 return '// Generated from stock-worker.mjs. Run node scripts/build-telegram-stock-site-model.mjs.\n'+
  defs.join('\n\n')+'\n\nexport {calculateRSISeries,analyzeFibonacciNPattern};\n';
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const generated=copyModel(await readFile(input,'utf8'));
 if(process.argv.includes('--check'))assert.equal(await readFile(output,'utf8'),generated);
 else await writeFile(output,generated);
}
