import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {commands,help,parse,callbackCommand,keyboardFor} from './core.mjs';
import {entryReply} from './entry-menu.mjs';
import {loadEntryBoard} from '../entry-board.mjs';

const path='data/telegram-lights.json';
const read=p=>readFile(p,'utf8');
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const seal=p=>JSON.stringify({...p,contentSha256:hash(p)});
const market=JSON.parse(await read('data/market/latest.json'));
const date=market.tradeDateIso,now=new Date(date+'T11:00Z');

test('commands, help, callbacks and stock buttons use bounded page numbers',async()=>{
  const rows=keyboardFor(parse('/start')).inline_keyboard;
  for(const type of ['green','near']){
    assert.equal(commands.filter(c=>c.command===type).length,1);
    assert.ok(help.includes('/'+type));
    assert.deepEqual(parse('/'+type+'@mybot'),{type,page:1});
    assert.equal(callbackCommand('/'+type),'/'+type);
    assert.ok(rows.some(r=>r.length===2&&r.some(b=>b.callback_data==='/'+type)));
  }
  assert.deepEqual(parse('/near 2'),{type:'near',page:2});
  for(const bad of ['/near 0','/green -1','/near ../2','/green 2 bad','/near 1234']){
    assert.equal(callbackCommand(bad),null);
    assert.match(await entryReply(parse(bad),()=>assert.fail('no I/O for usage')),/頁碼/);
  }
  assert.match(await entryReply(parse('/near'),()=>{throw Error('offline')},now),/尚未核驗/);
});

test('lists are tied to the checked session and published manifest',async t=>{
  const prices=JSON.parse(await read('data/price-check/latest.json'));
  const gate=JSON.parse(await read('data/strategy-liquidity/latest.json'));
  const reply=(q,text,at=now)=>entryReply(parse(q),p=>p===path?text:read(p),at);
  if(prices.snapshotHash!==market.contentSha256||gate.snapshotHash!==market.contentSha256||
      prices.historyManifestHash!==gate.historyManifestHash||!market.exclusionStatus?.ready){
    return assert.match(await reply('/green',seal({green:[]})),/尚未核驗/);
  }
  const board=await loadEntryBoard(read,now);
  const limits=market.exclusionStatus;
  const restricted=new Set([...limits.twseCodes,...limits.tpexCodes,...limits.specialCodes].map(String));
  const stocks=board.rows.filter(s=>s.guard&&!s.guard.redFlag&&!s.rejected&&!restricted.has(s.code));
  const first=stocks.find(s=>!s.guard.watch&&!s.guard.hot);
  const base={schema:'TG_LIGHTS_V1',date,snapshotHash:market.contentSha256,historyManifestHash:gate.historyManifestHash,
    priceHash:prices.contentSha256,liquidityHash:gate.contentSha256,restrictionHash:hash(limits),
    checked:board.totals.checked,green:[],near:[]};
  if(!base.checked)return assert.match(await reply('/green',seal(base)),/尚未核驗/);
  await t.test('only a complete, valid release may report zero',async()=>{
    assert.match(await reply('/green',seal(base)),/今日沒有符合進場條件/);
    assert.match(await reply('/near',seal(base)),/今日沒有黃燈/);
    assert.match(await reply('/green',seal(base),new Date('2100-01-01')),/尚未核驗/);
    for(const key of ['date','restrictionHash','priceHash','snapshotHash','liquidityHash','historyManifestHash','checked']){
      assert.match(await reply('/green',seal({...base,[key]:null})),/尚未核驗/);
    }
    assert.match(await reply('/green',seal(base).replace('TG_LIGHTS','TG_INVALID')),/尚未核驗/);
    assert.match(await reply('/green',seal(base).replace(/"contentSha256":"./,'"contentSha256":"z')),/尚未核驗/);
  });
  if(!first||stocks.length<9)return;
  const green=[{code:first.code,grade:'A',score:84,plans:[
    {id:'BREAKOUT',triggerPrice:first.close*.99,stopPrice:first.close*.95},
    {id:'RETEST',triggerPrice:first.close*.98,stopPrice:first.close*.94}
  ]}];
  const near=stocks.filter(s=>s!==first).slice(0,8).map(({code},i)=>({
    code,score:70+i,grade:'B',reasons:['等收盤確認 '+code,'成交量不足']
  }));
  const data={...base,green,near};
  await t.test('green shows confirmed plans, yellow shows only unmet checks, six stocks per page',async()=>{
    const result=await reply('/green',seal(data));
    assert.match(result,/波段突破｜觸發 [\d.]+｜停損參考 [\d.]+/);
    assert.match(result,/波段回測/);
    assert.ok(result.includes(first.name));
    assert.doesNotMatch(result,/成交量不足/);
    const cmd=parse('/near'),calls=[];
    const text=await entryReply(cmd,p=>{calls.push(p);return p===path?seal(data):read(p)},now);
    assert.equal(calls.length,6);
    assert.equal(new Set(calls).size,6);
    assert.ok(text.length<4096);
    assert.match(text,/第 1\/2 頁/);
    assert.equal(text.match(/成交量不足/g)?.length,6);
    assert.ok(text.indexOf(near[7].code)<text.indexOf(near[6].code));
    const buttons=keyboardFor(cmd).inline_keyboard.flat().map(b=>b.callback_data);
    assert.ok(buttons.every(b=>callbackCommand(b)===b&&Buffer.byteLength(b)<=64));
    assert.deepEqual(buttons.filter(b=>b.startsWith('/stock ')),near.slice(2).reverse().map(r=>'/stock '+r.code));
    const next=buttons.find(b=>b.startsWith('/near 2 ')),second=parse(next);
    const last=await entryReply(second,p=>p===path?seal(data):read(p),now);
    assert.match(last,/第 2\/2 頁/);
    assert.equal(last.match(/成交量不足/g)?.length,2);
    assert.ok(keyboardFor(second).inline_keyboard.flat().some(b=>b.callback_data.startsWith('/near 1 ')));
    assert.match(await reply(next,seal({...data,near:near.slice(1)})),/清單已更新/);
    assert.match(await reply('/near 3',seal(data)),/共 2 頁/);
  });
  await t.test('invalid rows cannot become actionable or leak into the other list',async()=>{
    for(const patch of [
      {near:[near[0],near[0]]},{near:[{...near[0],code:first.code}]},{near:[{...near[0],reasons:[]}]},
      {near:[{...near[0],reasons:['bad\nline']}]},{green:[{...green[0],plans:[]}]},
      {green:[{...green[0],plans:[{id:'BREAKOUT',triggerPrice:1,stopPrice:2}]}]}
    ])assert.match(await reply('/green',seal({...data,...patch})),/尚未核驗/);
  });
});
