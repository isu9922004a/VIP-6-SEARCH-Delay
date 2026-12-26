import test from 'node:test';
import assert from 'node:assert/strict';
import {addRankReason,telegramRelease} from './rank-reasons-v952.mjs';
import {guideReport} from './pattern-guide-v948.mjs';
test('verified legacy rows, scale and ratio labels are preserved',()=>{
 const row='1. 2221 大甲（電機機械）｜126.50 元｜量比 4.33 倍｜成交金額 16.57 億';
 const out=addRankReason(row+'\n　型態 40 分',5);
 assert.equal(telegramRelease,'V9.58');
 assert.equal(out,row+'｜入選：收盤站回 20 天均價・為前一日量 4.33 倍・成交 16.57 億元\n　型態 40 分');
 assert.equal(addRankReason(out,5),out);
 assert.match(addRankReason('6667 信紘科 258 元｜B 級 69.05 分｜距生命線 3.2%',4),/距生命線 3.2%・策略 69.05 分/);
 assert.match(addRankReason('6743 安普新｜35.3元｜58.3分｜量比 9.74倍',6),/MACD\+ 58.3 分・量比 9.74 倍/);
 assert.match(addRankReason('6150 撼訊｜88 元',3),/榜單未附逐項數值/);
 assert.match(addRankReason('1. 2330 台積電｜90 分',9,{parts:[20,5,15,10,5,10,15]}),/趨勢 20\/20 分・均線方向 15\/15 分/);
});
test('realistic report distinguishes formal rows and observations',async()=>{
 const d='2026-12-11',notReady=async()=>new Response(null,{status:404});
 const txt='盤後日報｜'+d+'\n1｜主升｜'+d+'\n1. 6150 撼訊｜88 元\n觀察名單（不列正式候選）\n1. 2330 台積電｜2010 元\n7｜突破月季線｜'+d+'\n1. 2221 大甲｜126.5 元\n8｜糾結突破｜2026-12-10\n1. 1101 台泥｜25 元';
 const out=await guideReport(txt,d,notReady,{daily:true});
 assert.equal((out.match(/^  [├└] ✅ 入選：/gm)||[]).length,2);
 assert.match(out,/收盤上穿 60 天均價/);
 const watch=out.match(/^1\. 2330 台積電[^\n]*\n(?:  [├│└][^\n]*\n)*/m)?.[0];
 assert.ok(watch,'observation card survives');
 assert.doesNotMatch(watch,/入選：/);
 assert.match(out,/^8｜糾結突破｜2026-12-10\n1\. 1101 台泥｜25 元$/m);
});
