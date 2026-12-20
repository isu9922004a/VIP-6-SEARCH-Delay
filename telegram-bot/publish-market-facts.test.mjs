import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const publisher=fileURLToPath(new URL('./publish-market-facts.mjs',import.meta.url));
const workflow=await readFile(new URL('../.github/workflows/publish-telegram-market-facts.yml',import.meta.url),'utf8');

test('only successful same-repository main snapshots trigger verification',()=>{
 assert.match(workflow,/workflow_run:[\s\S]*?branches: \[main\]\s+types: \[completed\]/);
 const gate=workflow.match(/    if: >-\n([\s\S]+?)    runs-on:/)?.[1]?.replace(/\s+/g,' ').trim();
 assert.equal(gate,"github.ref_name == github.event.repository.default_branch && (github.event_name != 'workflow_run' || (github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.head_branch == github.event.repository.default_branch && github.event.workflow_run.head_repository.full_name == github.repository))");
 assert.match(workflow,/node telegram-bot\/publish-market-facts\.mjs/);
});

test('manual backfill verifies dated TWSE reports, refuses missing or conflicting facts and preserves a repeated archive',async t=>{
 const cwd=await mkdtemp(join(tmpdir(),'market-facts-'));
 t.after(()=>rm(cwd,{recursive:true,force:true}));
 const date='2025-12-08';
 const index={instrumentType:'TAIEX',symbol:'TAIEX',market:'TWSE_INDEX',priceAdjustment:{basis:'OFFICIAL_INDEX_LEVEL',verified:true},
  closeDate:date,completed:true,close:100,sourceReceipt:{sha256:'a'.repeat(64)},dailySeriesMeta:{onlyCompletedBars:true},
  tradingCalendar:{verified:true,coverageYear:2025,dates:[date]},dailySeries:Array.from({length:20},(_,i)=>({
    date:i===19?date:'2025-11-'+String(i+1).padStart(2,'0'),open:100,high:100,low:100,close:100}))};
 await mkdir(join(cwd,'data/index'),{recursive:true});
 await writeFile(join(cwd,'data/index/TAIEX.json'),JSON.stringify(index));
 const mock=join(cwd,'twse.mjs');
 await writeFile(mock,`globalThis.fetch=async url=>{
   if(!url.startsWith('https://www.twse.com.tw/')&&!url.startsWith('https://openapi.twse.com.tw/'))throw Error('Unexpected outbound request');
   const mode=process.env.TEST_CASE;
   const payload=url.includes('FMTQIK')?{stat:'OK',fields:['日期','成交金額','發行量加權股價指數'],
    data:[['114/12/08',mode==='missing-amount'?'':'12345',mode==='wrong-close'?'99':'100']]}:
    {stat:'OK',date:mode==='wrong-date'?'20251205':'20251208',tables:[{title:'漲跌證券數合計',fields:['類型','股票'],
     data:[['上漲(漲停)','5(1)'],['下跌(跌停)','4(0)'],['持平',mode==='missing-flat'?'':'1']]}]};
   return Response.json(payload);
 };`);
 const run=(mode,day=date)=>spawnSync(process.execPath,['--import',mock,publisher],{cwd,encoding:'utf8',
  env:{...process.env,GITHUB_OUTPUT:'',INDEX_SNAPSHOT:'',TRADE_DATE:day,TEST_CASE:mode}});
 const file=join(cwd,'data/postmarket-brief',date+'.json');
 for(const mode of ['wrong-date','missing-flat','missing-amount','wrong-close']){
  assert.notEqual(run(mode).status,0,mode);
  await assert.rejects(readFile(file),{code:'ENOENT'});
 }
 assert.notEqual(run('','2025-12-05').status,0);
 const first=run('');assert.equal(first.status,0,first.stderr);
 const bytes=await readFile(file,'utf8');
 assert.deepEqual(JSON.parse(bytes).breadth,{up:5,down:4,flat:1});
 const repeat=run('');assert.equal(repeat.status,0,repeat.stderr);assert.match(repeat.stdout,/Unchanged/);
 assert.equal(await readFile(file,'utf8'),bytes);
 await writeFile(file,'{}');
 assert.match(run('').stderr,/Conflicting archive/);
 assert.equal(await readFile(file,'utf8'),'{}');
});
