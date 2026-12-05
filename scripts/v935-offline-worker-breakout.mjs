// Node-only. Load the unchanged Worker source with a localized evidence binding in
// a temporary module: no deployable Worker file, route or strategy can import this.
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const dir=await mkdtemp(path.join(tmpdir(),'chips-breakout-'));
const file=path.join(dir,'offline-stock-worker.mjs');
let binding;
try {
  const worker=await readFile(new URL('../stock-worker.mjs',import.meta.url),'utf8');
  await writeFile(file,worker+'\n'+String.raw`
export function evaluateBreakoutEvidenceV935(bars,asOf,priorEvent){
  if(!Array.isArray(bars)||bars.length<63||bars.at(-1)?.date!==asOf||
     bars.some((r,i)=>!isValidDailyRow(r)||(i&&bars[i-1].date>=r.date)||
       r.low<=0||r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close)||
       !Number.isSafeInteger(r.volume)||r.volume<=0))return null;
  const rows=bars.slice(-DAILY_SERIES_RETURN_BARS);
  const fib=attachTacticalBreakoutsToFib(analyzeFibonacciNPattern(rows,rows.at(-1).close),analyzeTacticalN(rows));
  const volume=analyzeVolumeContext(rows,fib);
  const structure=analyzeStructureQuality(rows,fib,volume);
  const anchor=priorEvent?rows.findIndex(r=>r.date===priorEvent.date):-1;
  const priorThreeDay=anchor>=0&&Number.isFinite(priorEvent.B)&&priorEvent.B>0?
    buildThreeDayBreakoutConfirmation(rows,anchor,priorEvent.B,structure.parameters.threeDayBars):null;
  return {asOf,close:rows.at(-1).close,fibStatus:fib?.status??null,breakout:structure.breakout,priorThreeDay,
    latestRelativeVolume:buildRelativeVolumeSnapshot(rows,rows.length-1,20)};
}
`,{flag:'wx',mode:0o600});
  ({evaluateBreakoutEvidenceV935:binding}=await import(pathToFileURL(file).href));
} finally {
  await rm(dir,{recursive:true,force:true});
}
export const evaluateBreakoutEvidenceV935=binding;
