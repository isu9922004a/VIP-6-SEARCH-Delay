import test from 'node:test';
import assert from 'node:assert/strict';
import {snrHelp,addSNRFooter955} from './snr-guide-v955.mjs';
import {escapeHtml} from './transport-v930.mjs';
import {parse,response,commands} from './core.mjs';
test('original help command includes full guide, remains read-only and retains original commands',async()=>{
 const reply=await response(parse('/help'),()=>{throw Error('unexpected fetch')});
 assert.match(reply,/V9\.60/);assert.match(reply,/\/market/);assert.match(reply,/\/status/);assert.ok(reply.endsWith(snrHelp)); assert.ok(commands.some(x=>x.command==='help'&&x.description==='使用說明'));assert.ok(escapeHtml(reply).length<4096);
 assert.match(snrHelp,/0\.70 以上/);assert.match(snrHelp,/未達 0\.70/);assert.match(snrHelp,/低於 0\.40/);assert.match(snrHelp,/下跌也可能很順/);assert.match(snrHelp,/除權息尚未核對/);
});
test('stock explanation is after existing disclaimer, before link, idempotent, same price/stocks and safe HTML length',()=>{
 const reply='📌 3596 157 元\nSNR 0.48／TNR 0.39\n📝 備註：原警語\n🔗 https://example.org/';const out=addSNRFooter955(reply);assert.match(out,/157 元/);assert.match(out,/SNR 0\.48／TNR 0\.39/);assert.match(out,/📝 備註：原警語\n※ SNR：看 K 線走得順不順。\n※ TNR：看收盤價方向是否一致。/);assert.ok(out.endsWith('🔗 https://example.org/'));assert.equal(addSNRFooter955(out),out);
 const nearly='SNR '+ '&'.repeat(815); const fallback=addSNRFooter955(nearly);assert.ok(escapeHtml(fallback).length<4096);assert.equal(escapeHtml(addSNRFooter955('SNR '+'x'.repeat(4080))).length,4084);assert.equal(addSNRFooter955('資料不足'),'資料不足');
});
