import {readFile} from 'node:fs/promises';
import lifecycle from '../strategy-low-base-lifecycle-v929.js';
import {readNextDayResult} from '../nextday-daytrade-result-v1.mjs';

const readText = path => readFile(path, 'utf8');
const [market, release] = await Promise.all([
  readText('data/market/latest.json').then(JSON.parse),
  readText('data/nextday-daytrade/latest.json').then(JSON.parse),
]);
const scan = await readNextDayResult({market, release, verifyMarket: (s,d)=>lifecycle.verifyCurrentArchive(s,d,{readText}), readText});
if (!scan.complete) throw Error('同日正式當沖掃描未完成');
console.log(JSON.stringify({date: scan.date, processed: scan.done,
  candidates: scan.candidates.length, insufficientHistory: scan.insufficientHistory,
  contentSha256: scan.contentSha256}));
