import test from 'node:test';
import assert from 'node:assert/strict';
import {formatRankTrees,chunkRankTrees} from '../../telegram-bot/rank-tree-v953.mjs';
import {buildDailyParts} from '../../telegram-bot/daily-delivery-v932.mjs';
import {htmlChunks,escapeHtml} from '../../telegram-bot/transport-v930.mjs';
import {saraChunks} from '../../telegram-bot/sara-v949.mjs';
const date='2026-12-14';
const row='1. 2610 華航（航運）｜25.60 元｜86 分｜量比 2.21 倍｜單日總成交量 16,040.214 張｜入選：原判斷 A＆B\n　🏢 本業：近 3 月營收年增 +37.88%（截至 2026-11）｜2026 Q3 累計營益率 0.75%，年變動待核對｜核對 2026-12-14\n　型態 73 分 A 級｜原說明\n　假突破風險 高｜原防守線 23.10 元\n　下個交易日，原觀察。';
test('all numbered strategy sections keep rank, precision, explanations and honest observations',()=>{
 const s=Array.from({length:8},(_,i)=>
  (i+1)+'｜策略'+(i+1)+'｜'+date+'\n正式候選 1 檔｜資料不足 5 檔\n部分市場核驗，非完整市場排名\n'+row+
  '\n觀察名單（不列正式候選）\n1. 1229 聯華（食品） 41.05元\n').join('\n');
 const x=formatRankTrees('🔔 盤後日報\n\n'+s,date);
 assert.equal(x.match(/^📌 [1-8]｜/gm).length,8);
 assert.equal(x.match(/^🏆 入選名單$/gm).length,8);
 assert.equal(x.match(/^1\. 2610 華航（航運）｜86 分$/gm).length,8);
 assert.equal(x.match(/^  ├ 💰 25\.60 元｜單日總成交量 16,040\.214 張$/gm).length,8);
 assert.equal(x.match(/^  ├ ✅ 入選：原判斷 A＆B$/gm).length,8);
 assert.equal(x.match(/^  │   2026 Q3 累計營益率 0\.75%，年變動待核對｜核對 2026-12-14$/gm).length,8);
 assert.equal(x.match(/^  └ ⚠️ 假突破風險：高｜原防守線 23\.10 元$/gm).length,8);
 assert.equal(x.match(/^👀 觀察名單（不列正式候選）$/gm).length,8);
 for(const part of x.split('👀 ').slice(1)){assert.doesNotMatch(part.split('📌 ')[0],/✅ 入選/);}
 assert.doesNotMatch(x,/^　/gm);
 assert.equal(formatRankTrees(x,date),x);
});
test('do not invent score, volume, fundamentals or risk when a verified row lacks them',()=>{
 const text='7｜突破月季線｜'+date+' 盤後\n正式候選 2 檔\n8617 一家公司｜10 元\n6512 另一家公司 22.50元';
 const rendered=formatRankTrees(text,date);
 assert.match(rendered,/1\. 8617 一家公司\n  └ 💰 10 元/);
 assert.match(rendered,/2\. 6512 另一家公司\n  └ 💰 22.50元/);
 assert.doesNotMatch(rendered,/分|成交量|本業|假突破風險/);
 assert.equal(formatRankTrees('📌 個股 2610\n'+text.split('\n').slice(2).join('\n'),date),'📌 個股 2610\n'+text.split('\n').slice(2).join('\n'));
});
test('long reports keep every whole tree together and escape Telegram HTML once',()=>{
 const raw='2｜隔日做多現股當沖｜'+date+'\n正式候選 20 檔\n'+Array.from({length:20},(_,i)=>row.replace('1. 2610 華航',i+1+'. '+(4000+i)+' 行號'+' <>&"'.repeat(16))).join('\n');
 const plain=formatRankTrees(raw,date);
 const cards=plain.match(/^\d+\. [^\n]*(?:\n  [├│└] [^\n]*)*/gm);
 const chunks=chunkRankTrees(plain,htmlChunks);
 assert.equal(cards.length,20);
 assert.ok(chunks.length>2&&chunks.every(x=>x.length>0&&x.length<4096));
 assert.deepEqual(chunks.flatMap(x=>x.match(/^\d+\. [^\n]*(?:\n  [├│└] [^\n]*)*/gm)||[]),cards.map(escapeHtml));
 assert.deepEqual(saraChunks(plain,htmlChunks),chunks);
 const withSara=saraChunks(plain+'\n\n📌 9｜沙拉型態｜'+date+' 盤後\n• 已評分 1 檔。',htmlChunks);
 assert.deepEqual(withSara.slice(0,-1),chunks);
 assert.ok(withSara.at(-1).startsWith('📌 9｜'));
});
test('legacy scheduled builder uses the same card boundary and does not change eligibility or notices',()=>{
 const strategies=Array.from({length:6},(_,i)=>({date,strategy:i+1,name:'策略'+(i+1),verified:true,complete:false,formal:1,unavailable:1,rows:[row.replace(/^1\. /,'')],observations:[]}));
 const parts=buildDailyParts({date,strategies,market:{date,verified:true,text:'大盤文字'},chunk:htmlChunks});
 assert.equal(parts.filter(x=>x.includes('🏆 入選名單')).length,6);
 assert.ok(parts[1].includes('非完整市場排名'));
 assert.equal(parts.at(-1),'以上僅供盤後研究參考，不構成買賣建議。');
 assert.equal(buildDailyParts({date,strategies:strategies.slice(1),market:{date,verified:true,text:'大盤文字'},chunk:htmlChunks}),null);
});
