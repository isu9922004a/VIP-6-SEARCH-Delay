import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {classifyTradeValue,extractDatedTurnover} from '../v935-chips-turnover-audit.mjs';
const date='2026-11-13';
for(const [market,code] of [['TWSE','2330'],['TPEX','8069']]){
  test('parses verified official '+market+' raw quote receipt without estimating turnover',()=>{
    const bytes=gunzipSync(fs.readFileSync(new URL('../fixtures/v932-source-'+date+'-'+market+'.json.gz',import.meta.url)));
    const source=extractDatedTurnover(bytes,market,date),bar=source.records[code];
    assert.ok(bar.tradeValue>0&&bar.volume>0);
    assert.throws(()=>extractDatedTurnover(bytes,market,'2026-11-12'));
    const priced={date,code,market,close:bar.close,volumeShares:bar.volume,priceSource:source.url,priceSourceSha256:source.sha256};
    const archive={bar,evidence:{date,source:source.url,sourceSha256:source.sha256}};
    const check=x=>classifyTradeValue({priced,archive,source,...x});
    assert.equal(check({}),'exact');
    assert.equal(check({source:{...source,sha256:'a'.repeat(64)}}),'rawVersionOnly');
    assert.equal(check({source:{...source,records:{[code]:{...bar,volume:bar.volume+1000}}}}),'volumeChanged');
    assert.equal(check({source:{...source,records:{[code]:{...bar,high:bar.high+1}}}}),'ohlcChanged');
    assert.equal(check({source:{...source,records:{[code]:{...bar,tradeValue:0}}}}),'missingQuote');
    assert.equal(check({source:{...source,market:'OTHER'}}),'missingSource');
    assert.equal(check({archive:{...archive,evidence:{...archive.evidence,sourceSha256:'a'.repeat(64)}}}),'missingArchive');
  });
}
