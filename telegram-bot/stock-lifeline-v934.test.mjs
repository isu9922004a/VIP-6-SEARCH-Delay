import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {stockLifeText} from './stock-lifeline-v934.mjs';
import {getStock,getStockByName} from './core.mjs';
const date='2026-12-03', code='1477';
const path=date+'/'+code+'.json';
const archive=await readFile(new URL('../data/research/'+path,import.meta.url));
const stock=JSON.parse(archive);
const manifest={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[code]:{code,path,ready:true,market:stock.market,name:stock.name,sha256:createHash('sha256').update(archive).digest('hex')}}};
const fetcher=async url=>{
 const p=new URL(url).pathname;
 if(p.endsWith('/data/research/manifest.json'))return Response.json(manifest);
 if(p.endsWith('/data/research/'+path))return new Response(archive);
 throw new Error('unexpected read '+p);
};
test('verified December 3 stock lookup returns the distinct site life-line with its date and delta',async ()=>{
 const reply=await getStock(code,date,fetcher);
 assert.match(reply,/^📌 1477 聚陽（產業未核驗）｜2026-12-03 盤後\n/);
 assert.match(reply,/最新收盤價：265 元（比生命線高 35 元）.*🛡️ 生命線：230 元（2026-11-19 基準 K 棒 K3；突破後仍守住）/s);
 assert.match(reply,/三叉戟支撐線：253 元.*三叉戟預備防線：244\.50 元/s);
 assert.doesNotMatch(reply,/三叉戟壓力線/);
 assert.equal(await getStockByName(stock.name,date,fetcher),reply);
});
test('mismatched dates and unverified price basis never produce a life-line price',()=>{
 assert.match(stockLifeText(stock,'2026-12-04'),/尚未核驗/);
 assert.match(stockLifeText({...stock,priceAdjustment:{...stock.priceAdjustment,verified:false}},date),/尚未核驗/);
});
