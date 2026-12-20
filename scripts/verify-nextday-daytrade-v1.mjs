import {readFile} from 'node:fs/promises';
import {verifyCurrentArchive} from '../verified-current-daytrade-market.mjs';
import {readNextDayResult} from '../nextday-daytrade-result-v1.mjs';

const readText = path => readFile(path, 'utf8');
const [market, release] = await Promise.all([
  readText('data/market/latest.json').then(JSON.parse),
  readText('data/nextday-daytrade/latest.json').then(JSON.parse),
]);
const scan = await readNextDayResult({market, release, verifyMarket: (s,d)=>verifyCurrentArchive(s,d,{readText}), readText});
if (!scan.complete) throw Error('同日正式當沖掃描未完成');
console.log(JSON.stringify({date: scan.date, processed: scan.done,
  candidates: scan.candidates.length, insufficientHistory: scan.insufficientHistory,
  contentSha256: scan.contentSha256}));
