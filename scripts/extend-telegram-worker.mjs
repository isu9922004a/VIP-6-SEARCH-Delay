// The production dashboard Worker has additional strategies, AI reports and
// service bindings. Extend its downloaded ES module without replacing those.
// Usage: node scripts/extend-telegram-worker.mjs <directory of Worker modules>
import {readFileSync,writeFileSync} from 'node:fs';
import {extendEntryWorker} from './extend-entry-worker.mjs';
import {extendStockBrief} from './extend-stock-brief.mjs';
import {extendStockSummary} from './extend-stock-summary.mjs';
import {join} from 'node:path';

const directory=process.argv[2];
if (!directory) throw Error('Missing Worker module directory');
const file=join(directory,'worker.js');
const original=readFileSync(file,'utf8');
if(!original.includes('V9.60 official educational strategies #13/#14'))
 throw Error('Unrecognized production bundle. Verify the Worker before applying the menu.');
extendEntryWorker(directory);
extendStockBrief(directory);
extendStockSummary(directory);
// Refresh setMyCommands on the next interaction, after the bundle checks.
const reviewed=readFileSync(file,'utf8');
writeFileSync(file,reviewed.replace(/const menuVersion = "quant-(?:4-price-window|5-atr-size)";/,'const menuVersion = "quant-6-entry-lists";'));
