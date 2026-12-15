import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import test from 'node:test';
import {MAX_TURNOVER_RECEIPT_BYTES,RECENT_TURNOVER_SESSIONS,stashTurnoverReceipt,loadTurnoverReceipt,retainTurnoverReceipts} from '../official-turnover-receipts.mjs';

const raw=Buffer.from('{"turnover":"exact bytes"}\n');
const sha=createHash('sha256').update(raw).digest('hex');
const request={market:'TPEX',date:'2026-12-14',sha};
const dir='/trusted-turnover-cache',key='TPEX-2026-12-14.json.gz';
function memory(){
 const files=new Map(),fsApi={
  mkdir:async()=>{},
  writeFile:async(k,b,o)=>{assert.equal(o.flag,'wx');files.set(k,Buffer.from(b));},
  rename:async(p,q)=>{files.set(q,files.get(p));files.delete(p);},
  rm:async k=>{files.delete(k);},
  readFile:async k=>{if(!files.has(k))throw Error('ENOENT');return files.get(k);},
  lstat:async k=>{if(!files.has(k))throw Error('ENOENT');return {isFile:()=>true,size:files.get(k).length};},
  readdir:async()=>[...files.keys()].map(k=>k.split('/').at(-1))
 };
 return {fsApi,files};
}
test('raw cache round trips only the exact original receipt bytes',async()=>{
 const state=memory();
 assert.equal(await stashTurnoverReceipt(dir,{...request,bytes:raw},state),true);
 assert.deepEqual(await loadTurnoverReceipt(dir,request,state),raw);
 assert.equal(await loadTurnoverReceipt(dir,{...request,sha:'a'.repeat(64)},state),null);
 assert.equal(await loadTurnoverReceipt(dir,{...request,date:'2026-12-11'},state),null);
 assert.equal(await loadTurnoverReceipt(dir,{...request,market:'TWSE'},state),null);
 assert.equal(await stashTurnoverReceipt(dir,{...request,bytes:Buffer.from('different body')},state),false);
 assert.equal(await stashTurnoverReceipt(dir,{...request,market:'../../TWSE',bytes:raw},state),false);
 assert.equal(state.files.size,1);
});
test('corrupt, oversized and overinflated cache members are misses',async()=>{
 const state=memory(), p=dir+'/'+key;
 for(const bytes of [Buffer.from('bad gzip'),Buffer.alloc(MAX_TURNOVER_RECEIPT_BYTES+1),
    gzipSync(Buffer.alloc(MAX_TURNOVER_RECEIPT_BYTES+1))]){
  state.files.set(p,bytes);
  assert.equal(await loadTurnoverReceipt(dir,request,state),null);
 }
});
test('retention uses only the final verified session window',async()=>{
 const state=memory(),dates=Array.from({length:25},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
 assert.equal(RECENT_TURNOVER_SESSIONS,24);
 for(const d of dates)for(const m of ['TWSE','TPEX'])
   await stashTurnoverReceipt(dir,{market:m,date:d,sha,bytes:raw},state);
 await retainTurnoverReceipts(dir,dates,state);
 assert.equal(state.files.size,48);
 assert.equal(await loadTurnoverReceipt(dir,{market:'TPEX',date:dates[0],sha},state),null);
 assert.deepEqual(await loadTurnoverReceipt(dir,{market:'TPEX',date:dates.at(-1),sha},state),raw);
});
