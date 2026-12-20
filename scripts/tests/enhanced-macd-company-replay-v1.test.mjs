import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {loadPinnedCompanyReplay,validateCompanyReplay} from '../enhanced-macd-company-replay-v1.mjs';
const date='2026-12-18', zip=process.env.MACD_COMPANY_REPLAY_ZIP;
const readMarket=()=>JSON.parse(fs.readFileSync('data/market/latest.json','utf8'));
test('unknown date or wrong ZIP never enters official replay',()=>{
 assert.throws(()=>loadPinnedCompanyReplay('/dev/null',{date:'2026-12-19',snapshot:{}}),/可信/);
 assert.throws(()=>loadPinnedCompanyReplay('/dev/null',{date,snapshot:{}}),/指紋/);
});
test('official exact-day Actions evidence is complete on repaired universe and fails closed',{skip:!zip},()=>{
 const snapshot=readMarket(), readArchive=()=>JSON.parse(execFileSync('unzip',['-p',zip,'archive.json'],{encoding:'utf8',maxBuffer:2_000_000}));
 const result=loadPinnedCompanyReplay(zip,{date,snapshot});
 assert.equal(result.TWSE.companies.size+result.TPEX.companies.size,2005);
 for(const code of ['7843','7861','7901','4565','7801','7872']){
  const company=result.TWSE.companies.get(code)||result.TPEX.companies.get(code);
  assert.equal(company.companyDate,date);
  assert.ok(company.capital>0);
  assert.equal(company.firstSessionVerified,undefined);
 }
 for(const modify of [
  a=>{a.date='2026-12-19';},a=>{a.result.complete=false;},
  a=>{a.sources=a.sources.filter(x=>x.dataset!=='companies');},
  a=>{a.sources.find(x=>x.dataset==='companies').sha256='0'.repeat(64);},
  a=>{a.universe[0].capital=null;},a=>{a.universe[1]=a.universe[0];}
 ]){const asset=readArchive();modify(asset);assert.throws(()=>validateCompanyReplay(asset,{date,snapshot}));}
 const missing={...snapshot,rows:[...snapshot.rows,{code:'0000',market:'TWSE'}]};
 assert.throws(()=>loadPinnedCompanyReplay(zip,{date,snapshot:missing}),/缺同日公司證據/);
});
