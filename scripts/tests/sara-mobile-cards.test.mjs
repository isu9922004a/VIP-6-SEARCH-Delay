import test from 'node:test';
import assert from 'node:assert/strict';
import {saraText,saraChunks,appendSara} from '../../telegram-bot/sara-v949.mjs';
import {coverage} from '../../sara-ranking-v949.mjs';
import {htmlChunks,escapeHtml} from '../../telegram-bot/transport-v930.mjs';
import {watchSummary} from '../../breakout-watch-v949.mjs';
import {dailyVolume} from '../../daily-volume-v949.mjs';
const date='2026-12-14';
const pnl={market:'TWSE',revenueMonth:'2026-11',revenue3mYoYPct:12.34,quarter:'2026-Q3',quarterBasis:'YTD',operatingMarginPct:7.1,operatingMarginYoyPp:-2.1};
function payload(names){
 const rows=names.map((name,i)=>({name,code:String(4000+i),points:81,close:88.65,p:{volumeShares:1234567,parts:[16,8,15,12,10,9,11]}}));
 const groups=[{grade:'S',total:0,rows:[]},{grade:'A',total:rows.length,rows},{grade:'B',total:0,rows:[]}];
 const industries=new Map(rows.map(r=>[r.code,{market:'TWSE',name:r.name,industry:'食品工業'}]));
 const basic={asOf:date,rows:Object.fromEntries(rows.map(r=>[r.code,pnl]))};
 return {board:{groups,total:rows.length,checked:rows.length,unscored:0,complete:true},industries,basic};
}
test('keeps original fields, numbers, wording, fallback and per-stock blank lines',()=>{
 const {board,industries,basic}=payload(['東洋','杭特','另一檔']);
 basic.rows['4001']={...pnl,quarter:null};
 delete basic.rows['4002'];
 const x=saraText(board,date,false,industries,basic);
 assert.ok(x.startsWith('📌 9｜沙拉型態｜'+date+' 盤後\n• '+coverage(board)+'。各級最多 20 檔。\n\n━━━━━━━━━━━━━━\n\n🏆 S 級｜0 檔'));
 assert.ok(x.includes('🏆 A 級｜3 檔\n\n1. 4000 東洋（食品工業）｜81 分'));
 assert.ok(x.includes('  ├ 💰 88.65 元｜單日總成交量 '+dailyVolume(1234567)));
 assert.match(x,/  ├ ✅ 入選：趨勢 16\/20 分・均線方向 15\/15 分/);
 assert.match(x,/  ├ 🏢 本業：近 3 月營收年增 \+12\.34%（截至 2026-11）\n  │   2026 Q3 累計營益率 7\.10%，年變動 -2\.10 個百分點｜核對 2026-12-14/);
 assert.ok(x.includes('  └ ⚠️ 假突破風險：'+watchSummary(board.groups[1].rows[0].p).brief+'\n\n2. '));
 assert.match(x,/近 3 月營收年增 \+12\.34%（截至 2026-11）｜核對 2026-12-14\n  └ /);
 assert.match(x,/🏢 本業：待核對\n  └ /);
 assert.doesNotMatch(x,/^　/gm);
 assert.ok(x.endsWith('同分按代號排序。S 級優先觀察，分數不代表勝率。輸入代號看個股。'));
});
test('twenty cards remain indivisible and complete after HTML escaping and daily concatenation',()=>{
 const {board,industries,basic}=payload(Array.from({length:20},(_,i)=>'公司'+i+' <>&"'.repeat(8)));
 const rendered=saraText(board,date,false,industries,basic);
 const full=appendSara('先前訊息',board,date,false,industries,basic);
 const blocks=rendered.match(/^\d+\. [^\n]*(?:\n  [├│└] [^\n]*)*/gm);
 assert.equal(blocks.length,20);
 const chunks=saraChunks(full,htmlChunks);
 assert.ok(chunks.length>2);
 assert.equal(chunks[0],'先前訊息');
 assert.ok(chunks.every(p=>p.length<4096));
 assert.deepEqual(chunks.flatMap(p=>p.match(/^\d+\. [^\n]*(?:\n  [├│└] [^\n]*)*/gm)||[]),blocks.map(escapeHtml));
 assert.ok(chunks.some(p=>p.includes('&lt;&gt;&amp;&quot;')));
});
