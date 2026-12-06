import test from 'node:test';
import assert from 'node:assert/strict';
import {stockDetailURL,validStockCode,decorateStockCandidates} from '../../stock-jump-v940.mjs';

test('stock detail URL preserves unrelated parameters, supports leading zero, replaces old selection and strips old view hash',()=>{
 assert.equal(stockDetailURL('https://test.example/agent/?view=paper&stock=2330#bogus','0050').href,'https://test.example/agent/?view=paper&stock=0050');
 for(const input of ['<script>', '999', '１２３４', '6614?x=1', '../1234', '1234567'])assert.equal(validStockCode(input),false);
 assert.equal(stockDetailURL('https://test.example/','x'),null);
});

test('all six native candidate adapters require a structured candidate code listed in this scan and add an idempotent link',()=>{
 const document={baseURI:'https://test.example/agent/',createElement:()=>({dataset:{},setAttribute(){}})};
 const titles=['資拓宏宇（6614）','1. 6614 資拓宏宇｜確認','資拓宏宇（6614）','資拓宏宇（6614）','1. 資拓宏宇（6614）','6614 資拓宏宇'];
 for(let i=0;i<titles.length;i++){
  const rows=[];
  const card={dataset:{},querySelector(selector){if(selector==='[data-stock-jump-v940]')return rows[0];return {textContent:titles[i]};},querySelectorAll(){return [];},append(a){rows.push(a)}};
  // Strategy 6 may optionally already own a data-macd-stock button.
  const query=card.querySelector;
  card.querySelector=function(selector){return selector==='button[data-macd-stock]'?null:query.call(this,selector)};
  const host={ownerDocument:document,querySelectorAll(){return [card];}};
  decorateStockCandidates(i+1,host,{candidates:[{code:'9999'}]});assert.equal(rows.length,0);
  decorateStockCandidates(i+1,host,{candidates:[{code:'6614'}]});decorateStockCandidates(i+1,host,{candidates:[{code:'6614'}]});
  assert.equal(rows.length,1);assert.equal(rows[0].href,'https://test.example/agent/?stock=6614');
 }
});
