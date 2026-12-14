import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dailyVolume,volumeFromHistory} from '../../daily-volume-v949.mjs';
import {pattern} from '../pattern-v948.mjs';
import {describe} from '../../pattern-guide-v948.mjs';
import {stockLesson,note,saraText} from '../../telegram-bot/pattern-guide-v948.mjs';

const h=JSON.parse(readFileSync(new URL('../../data/research/2026-12-11/6161.json',import.meta.url)));
const date=h.closeDate;
const q={code:'6161',quoteDate:'20261211',close:50.6,volumeUnit:'shares',volume:1054349};
test('shares preserve odd lots and never turn invalid data into zero',()=>{
 assert.equal(dailyVolume(0),'0 張');
 assert.equal(dailyVolume(1,true),'0.001 張（1 股）');
 assert.equal(dailyVolume(1054349,true),'1,054.349 張（1,054,349 股）');
 for(const x of [undefined,null,NaN,Infinity,-1,0.5,'1000'])assert.equal(dailyVolume(x),'待核驗');
});
test('volume must match the session and the official quote when supplied',()=>{
 assert.equal(volumeFromHistory(h,date,q),q.volume);
 for(const change of [{code:'6556'},{volume:1054000},{quoteDate:'20261210'},{close:50},{volumeUnit:'lots'}])
  assert.equal(volumeFromHistory(h,date,{...q,...change}),null);
 for(const change of [{completed:false},{volumeUnit:'lots'},{canonicalBars:[]},{dailySeries:[{date,volume:1}]}])
  assert.equal(volumeFromHistory({...h,...change},date),null);
 assert.equal(volumeFromHistory(h,'2026-12-10'),null);
});
test('web, images and Telegram display the same total alongside the existing ratio',()=>{
 const p={...pattern(h.canonicalBars,date),volumeShares:volumeFromHistory(h,date,q)};
 const guide=describe('custom-sara',p);
 assert.equal(guide.volumeText,'1,054.349 張');
 assert.match(guide.lines.join(' '),/單日總成交量 1,054\.349 張.*9\.96 倍/);
 assert.match(stockLesson(h,date),/量和力道：\n  單日總成交量 1,054\.349 張（1,054,349 股）/);
 const line=note('1. 6161 捷波｜50.6 元｜1,054 張',{rows:{6161:p}});
 assert.match(line,/單日總成交量 1,054\.349 張/);
 assert.doesNotMatch(line,/1,054 張/);
 const entry={...q,name:'捷波',p,points:p.score};
 const board={checked:1,total:1,complete:true,groups:[{grade:'A',total:1,rows:[entry]}]};
 assert.match(saraText(board,date),/6161 捷波[^\n]*\n  ├ 💰 [^\n]*單日總成交量 1,054\.349 張/);
});
