import assert from 'node:assert/strict';
import test from 'node:test';
import {privateMarketReceipt} from './private-market-receipt.mjs';

const request = {chat_id: 123, text: '🔔 盤後快報｜2026-12-08\n私人訊息內容'};
const message = {message_id: 45, date: 1796733000, chat: {type: 'private', id: 123}, text: request.text};
const receipt = (body, result, owner = '123') => privateMarketReceipt('sendMessage', body, result, owner);

test('private brief receipt contains only session and Telegram acknowledgement fields', () => {
  assert.deepEqual(receipt(request, message), {event: 'private-market-telegram-ack', session: '2026-12-08',
    ok: true, message_id: 45, telegram_date: 1796733000});
});

test('unrelated messages, missing Telegram fields and other recipients produce no receipt', () => {
  for (const result of [null, {}, {...message, message_id: 0}, {...message, date: null},
    {...message, chat: {id: 123, type: 'group'}}, {...message, chat: {id: 234, type: 'private'}}]) {
    assert.equal(receipt(request, result), null);
  }
  for (const text of ['每日盤後自動推播', '🔔 盤後快報｜日期待確認', null]) {
    assert.equal(receipt({...request, text}, message), null);
  }
  assert.equal(receipt({...request, chat_id: 234}, message), null);
  assert.equal(receipt(request, message, ''), null);
  assert.equal(privateMarketReceipt('editMessageText', request, message, '123'), null);
});
