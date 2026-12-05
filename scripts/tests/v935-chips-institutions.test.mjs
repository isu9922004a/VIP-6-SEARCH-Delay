import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,createHash} from 'node:crypto';
import {assembleInstitution,bindInstitution,assembleStockInstitution,bindStockInstitution} from '../v935-chips-institutions.mjs';
import {loadInstitution,summarizeInstitution,verifyInstitution,periods,buildInstitutionPlot,mountInstitutions,verifyStockInstitution,loadStockInstitution,measureSectorMa20,rankSectorRelative} from '../../chips-institutions-v935.mjs';

const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const base={dates,tradeDate:dates.at(-1),releaseId:'a'.repeat(20),sourceSnapshotHash:'b'.repeat(64),sectors:[{name:'甲'},{name:'乙'}],completeCohortCount:2};
const manifest={...base,historyDates:dates,complete20DayCohort:2};
const codeA='1234',codeB='5678';
const row=(code,industry,date,close,foreignShares,trustShares,dealerShares)=>({code,name:industry,market:'TWSE',industry,date,close,foreignShares,trustShares,dealerShares,totalShares:foreignShares+trustShares+dealerShares});
function inputs(){return{common:[codeA,codeB],sector:base,priced:dates.map(date=>({date,rows:new Map([
 [codeA,row(codeA,'甲',date,100,1000000,-1500000,500000)],
 [codeB,row(codeB,'乙',date,200,-1000000,500000,-1500000)]
])}))};}
const doc=()=>bindInstitution(assembleInstitution(inputs()),manifest,base);
test('zero combined net preserves offsetting institutional fund changes using close',()=>{
 const d=doc();
 assert.deepEqual(d.sectors[0].rows.at(-1),[1,-1.5,.5,0]);
 assert.deepEqual(d.sectors[1].rows.at(-1),[-2,1,-3,-4]);
 assert.deepEqual(d.market.at(-1),[-1,-.5,-2.5,-4]);
 for(const n of periods)assert.equal(summarizeInstitution(d.market,n)[3].yi,-4*n);
 assert.deepEqual(summarizeInstitution(d.market,3)[3],{yi:-12,direction:-1,streak:20,trend:dates.map((_,i)=>-4*(i+1))});
});
test('streak uses the most recent sign and stops at a verified zero',()=>{
 const daily=doc().market;
 daily[16]=[0,3,2,5];daily[17]=[1,3,2,6];daily[18]=[1,3,2,6];daily[19]=[1,3,2,6];
 assert.equal(summarizeInstitution(daily,1)[0].streak,3);
 assert.equal(summarizeInstitution(daily.map(r=>r.map(()=>0)),1)[0].streak,0);
 assert.throws(()=>summarizeInstitution(daily.slice(1),20));
});
test('publisher rejects a missing stock-day, bad close, shuffled dates or invalid shares',()=>{
 for(const alter of [x=>x.priced[0].rows.delete(codeA),x=>x.priced[0].rows.get(codeA).close=0,
  x=>x.priced.reverse(),x=>x.priced[0].rows.get(codeA).totalShares++,x=>x.common.push(codeA)]){
  const x=inputs();alter(x);assert.throws(()=>assembleInstitution(x));
 }
});
test('browser rejects stale binding, null, incompatible cohort, duplicate sector or forged market aggregate',()=>{
 for(const alter of [x=>x.tradeDate='2026-11-19',x=>x.sectors[0].rows[0][0]=null,
  x=>x.sectors[0].count++,x=>x.sectors[0].name=x.sectors[1].name,x=>{x.market[0][0]++;x.market[0][3]++;}]){
  const d=doc();alter(d);assert.throws(()=>verifyInstitution(d,manifest,base));
 }
});
test('browser validates optional asset path, exact bytes and SHA; old releases stay compatible',async()=>{
 const bytes=Buffer.from(JSON.stringify(doc()));
 globalThis.crypto??=webcrypto;
 const sha256=createHash('sha256').update(bytes).digest('hex');
 const files={institution:{path:'releases/'+base.releaseId+'/institution-flow.json',bytes:bytes.length,sha256}};
 const fetcher=async()=>new Response(bytes);
 assert.equal(await loadInstitution(manifest,base),null);
 assert.deepEqual(await loadInstitution({...manifest,files},base,{fetcher}),doc());
 await assert.rejects(loadInstitution({...manifest,files},base,{fetcher:async()=>new Response(Buffer.alloc(bytes.length))}),/雜湊/);
 files.institution.path='../manifest.json';
 await assert.rejects(loadInstitution({...manifest,files},base,{fetcher}),/欄位/);
});

test('graph uses a shared finite zero-anchored linear scale for signed and neutral series',()=>{
 const market=doc().market;
 const plot=buildInstitutionPlot(summarizeInstitution(market,20));
 assert.equal(plot.max,0);
 assert.equal(plot.min,-80);
 assert.equal(plot.lines[3][0][1],plot.zero);
 assert.equal(plot.lines[3][20][1],146);
 assert.equal(plot.lines[2][20][1],98);
 assert.equal(plot.lines[0].length,21);
 const flat=buildInstitutionPlot(summarizeInstitution(market.map(()=>[0,0,0,0]),20));
 assert.equal(flat.zero,82);
 assert.ok(flat.lines.flat().every(p=>p.every(Number.isFinite)));
});

test('mount draws four lines, reads slider input and redraws after the industry changes',async()=>{
 class El extends EventTarget{
   constructor(ownerDocument,tag){super();Object.assign(this,{ownerDocument,tag,attrs:{},children:[],style:{},isConnected:true,textContent:''});}
   append(...items){this.children.push(...items);}
   replaceChildren(...items){this.children=items;}
   setAttribute(k,v){this.attrs[k]=String(v);}
   getAttribute(k){return this.attrs[k];}
   get value(){return this.selected??this.children[0]?.value??'';}
   set value(v){this.selected=v;}
 }
 const dom={createElement:tag=>new El(dom,tag),createElementNS:(_,tag)=>new El(dom,tag)};
 const host=dom.createElement('details');
 const {market,...rest}=doc();
 mountInstitutions(host,{health:{latest:rest.tradeDate},load:async()=>({...rest,market})});
 host.open=true;host.dispatchEvent(new Event('toggle'));
 await new Promise(resolve=>setImmediate(resolve));
 const scan=(e,p)=>[...(p(e)?[e]:[]),...e.children.flatMap(c=>scan(c,p))];
 const get=k=>scan(host,e=>k in e.attrs);
 const count=()=>get('data-institution-line').length;
 assert.equal(count(),4);
 const [slider]=scan(host,e=>e.type==='range');
 const [point]=get('data-institution-point');
 assert.ok(point.textContent.includes(rest.tradeDate));
 slider.value='18';slider.dispatchEvent(new Event('input'));
 assert.ok(point.textContent.includes(rest.dates[18]));
 const [select]=scan(host,e=>e.tag==='select');
 select.value='甲';select.dispatchEvent(new Event('change'));
 assert.equal(count(),4);
 assert.match(point.textContent,/外資 \+19\.00 億/);
 assert.equal(slider.getAttribute('aria-valuetext'),rest.dates[18]);
});

function stockDocs(){
 const parent=doc();
 const stocks={'1234':{n:'甲',market:'TWSE',industry:'甲'},'5678':{n:'乙',market:'TWSE',industry:'乙'}};
 const ledgers=assembleStockInstitution({...inputs(),stocks,parent});
 return {parent,documents:bindStockInstitution(ledgers,parent)};
}
test('stock packets use exact cohort and reconcile every signed component to its industry',()=>{
 const {parent,documents}=stockDocs();
 assert.deepEqual(documents[0].stocks[0].rows.at(-1),[1,-1.5,.5,0]);
 assert.deepEqual(documents[1].stocks[0].rows.at(-1),[-2,1,-3,-4]);
 for(const change of [x=>x.sector='乙',x=>x.dates=x.dates.slice(1),x=>x.stocks=[],x=>{x.stocks[0].rows[0][0]++;x.stocks[0].rows[0][3]++;}]){
   const testDoc=structuredClone(documents[0]);change(testDoc);assert.throws(()=>verifyStockInstitution(testDoc,parent,'甲'));
 }
});
test('stock packet route is bound to verified sector index and digest, with no old-release fallback',async()=>{
 const {parent,documents}=stockDocs();
 const bytes=Buffer.from(JSON.stringify(documents[1]));
 const sha256=createHash('sha256').update(bytes).digest('hex');
 globalThis.crypto??=webcrypto;
 const entry={path:'releases/'+parent.releaseId+'/institution-stocks/01.json',sha256,bytes:bytes.length};
 const scoped={...manifest,files:{institutionStocks:{'01':entry}}};
 const fetcher=async v=>{assert.equal(v,'./data/chips/'+entry.path);return new Response(bytes);};
 assert.equal(await loadStockInstitution(manifest,parent,'乙'),null);
 assert.deepEqual(await loadStockInstitution(scoped,parent,'乙',{fetcher}),documents[1]);
 await assert.rejects(loadStockInstitution(scoped,parent,'甲',{fetcher}));
 scoped.files.institutionStocks['01'].sha256='0'.repeat(64);
 await assert.rejects(loadStockInstitution(scoped,parent,'乙',{fetcher}),/雜湊/);
});

test('industry breadth is from the exact 20-day cohort, with equal closing prices not counted above',()=>{
 const ledger={stocks:[
   {code:'1234',closes:Array(20).fill(100)},
   {code:'2345',closes:[...Array(19).fill(100),119]},
   {code:'3456',closes:[...Array(19).fill(100),81]}
 ]};
 const codes=['1234','2345','3456'];
 const result=measureSectorMa20(ledger,codes);
 assert.equal(result.above,1);assert.equal(result.total,3);assert.ok(Math.abs(result.pct-100/3)<1e-9);
 assert.deepEqual(result.byCode.get('2345'),{code:'2345',close:119,ma20:100.95,above:true});
 assert.throws(()=>measureSectorMa20(ledger,['2345','1234','3333']),/母體/);
 assert.equal(measureSectorMa20({stocks:codes.map(code=>({code}))},codes),null);
 ledger.stocks[0].closes[2]=null;
 assert.throws(()=>measureSectorMa20(ledger,codes),/缺少或無效/);
});

test('relative rankings compare each stock to its own actual turnover, not absolute money',()=>{
 const fake=(code,net,tradeValue)=>({code,name:code,rows:dates.map(()=>[net,0,0,net]),turnovers:dates.map(()=>tradeValue)});
 const stocks=[fake('1234',2,400_000_000),fake('2345',1,100_000_000),fake('3456',-.5,100_000_000)];
 const rank=rankSectorRelative({stocks},5);
 assert.deepEqual(rank.map(x=>x.code),['2345','1234']);
 assert.equal(rank[0].pct,100);assert.equal(rank[0].turnoverTwd,500_000_000);
 assert.throws(()=>rankSectorRelative({stocks},7));
 const noTurn=stocks.map(({turnovers,...s})=>s);
 assert.equal(rankSectorRelative({stocks:noTurn}),null);
 delete stocks[0].turnovers;assert.throws(()=>rankSectorRelative({stocks}));
});
test('only same-session official pairs yield individual turnover',()=>{
 const x=inputs(),parent=doc();
 const stocks={'1234':{n:'甲',market:'TWSE',industry:'甲'},'5678':{n:'乙',market:'TWSE',industry:'乙'}};
 const stockPairs=x.priced.flatMap(({date,rows})=>[...rows.values()].map(r=>{
  const scope={code:r.code,date,close:r.close,market:r.market,verified:true},hash='a'.repeat(64);
  return {sector:r.industry,pair:{flow:{...scope,netShares:r.totalShares,priceSha256:hash},
   turnover:{...scope,basis:'OFFICIAL_REPORTED',sourceSha256:hash,tradeValue:123}}};
 }));
 const options={...x,stocks,parent,stockPairs};
 const bundles=assembleStockInstitution(options);
 assert.deepEqual(bundles[1].stocks[0].turnovers,Array(20).fill(123));
 assert.throws(()=>assembleStockInstitution({...options,stockPairs:stockPairs.slice(1)}));
 stockPairs[0].pair.turnover.sourceSha256='b'.repeat(64);
 assert.throws(()=>assembleStockInstitution(options),/未通過配對/);
});
