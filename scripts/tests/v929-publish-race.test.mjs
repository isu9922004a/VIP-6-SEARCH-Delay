// Run the actual publish shell block with a real disposable git origin. Stub the
// expensive scanner and exchange fixtures, not the checkout/diff/push behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const yaml=fs.readFileSync(new URL('../../.github/workflows/v929-rank-archive.yml',import.meta.url),'utf8');
const publish=yaml.match(/        id: publish\n        shell: bash\n        run: \|\n([\s\S]+?)      - uses:/)[1].replace(/^ {10}/gm,'');
const day='2026-12-18';
for(const kind of ['steady','unrelated','inputs','previous','push-race','invalid','exhausted']){
 test('fifth strategy publish: '+kind,t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v929-race-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const remote=path.join(dir,'remote'),writer=path.join(dir,'writer'),runner=path.join(dir,'runner');
  const exec=(dir,cmd,...args)=>{
   const r=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(r.status,0,r.stdout+r.stderr);return r.stdout.trim();
  };
  const git=(dir,...args)=>exec(dir,'git',...args);
  const write=(d,p,s)=>{const f=path.join(d,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,s);};
  const fields={tradeDateIso:day,contentSha256:'match',rows:[{}]};
  git(dir,'init','--bare','--initial-branch=main',remote);
  git(dir,'clone',remote,writer);
  git(writer,'config','user.name','Publisher');git(writer,'config','user.email','publisher@example.test');
  write(writer,'data/index/TAIEX.json',JSON.stringify({closeDate:day}));
  write(writer,'data/market/latest.json',JSON.stringify(fields));
  write(writer,'data/market/research-calendar.json',JSON.stringify({verified:true,sourceSnapshotDate:day,sourceSnapshotHash:'match'}));
  write(writer,'data/research/manifest.json',JSON.stringify({verified:true,date:day,snapshotContentSha256:'match',universe:1}));
  write(writer,'data/low-base-breakout/latest.json',JSON.stringify({date:day,existing:true}));
  // Calendar and readiness are exercised with real functions in plan-fifth-rank-v929.test.mjs.
  write(writer,'scripts/plan-fifth-rank-v929.mjs',"export const planFifthRank=()=>({action:'SCAN'});");
  write(writer,'telegram-bot/core.mjs','export const expectedSession=ix=>ix.closeDate;');
  write(writer,'strategy-low-base-archive-v929.js',`module.exports={validate:(r,b)=>({ok:!r.invalid&&r.date===b.date&&r.snapshotHash===b.snapshotHash&&r.historyManifestHash===b.historyManifestHash})};`);
  write(writer,'scripts/audit-v929-universe.cjs',`
   const fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto');
   const {RACE_WRITER:writer,RACE_CASE:kind,RACE_TALLY:tally}=process.env;
   const count=fs.existsSync(tally)?Number(fs.readFileSync(tally))+1:1;fs.writeFileSync(tally,String(count));
   const previous=require('../data/low-base-breakout/latest.json');
   const rank={date:${JSON.stringify(day)},snapshotHash:'match',historyManifestHash:
    crypto.createHash('sha256').update(fs.readFileSync('data/research/manifest.json')).digest('hex'),
    count,nonce:previous.nonce,invalid:kind==='invalid'};
   fs.writeFileSync(process.argv[2]+'/rank-archive.json',JSON.stringify(rank));
   if((count===1&&['inputs','previous','unrelated'].includes(kind))||kind==='exhausted'){
    const change=kind==='previous'?'data/low-base-breakout/latest.json':kind==='unrelated'?'README.md':'data/research/manifest.json';
    const dest=writer+'/'+change;
    const payload=kind==='unrelated'?String(count):JSON.stringify({...JSON.parse(fs.readFileSync(dest)),nonce:count});
    fs.writeFileSync(dest,payload);
    const git=(...args)=>cp.execFileSync('git',args,{cwd:writer});
    git('add',change);git('commit','-m','competing publisher '+count);git('push','origin','main');
   }
  `);
  git(writer,'add','.');git(writer,'commit','-m','fixture');git(writer,'push','origin','main');
  git(dir,'clone',remote,runner);
  if(kind==='push-race'){
   // A concurrent change arrives after we last fetched. Trigger inside the local
   // pre-push hook, then let real git enforce the fast-forward check.
   write(runner,'.git/hooks/pre-push',`#!/usr/bin/env bash
set -euo pipefail
stamp=${JSON.stringify(path.join(dir,'hook-fired'))}
[[ ! -e "$stamp" ]] || exit 0
touch "$stamp"
cd ${JSON.stringify(writer)}
printf 'unrelated\n' >README.md
git add README.md
git commit -m concurrent-publisher
git push origin main
`);
   fs.chmodSync(path.join(runner,'.git/hooks/pre-push'),0o755);
  }
  const output=path.join(dir,'output'),tally=path.join(dir,'tally');
  const job=spawnSync('bash',['-c',publish.replaceAll('/tmp/v929-rank',path.join(dir,'evidence'))],{cwd:runner,encoding:'utf8',
   env:{...process.env,GITHUB_EVENT_NAME:'push',GITHUB_OUTPUT:output,RACE_WRITER:writer,RACE_CASE:kind,RACE_TALLY:tally}});
  const archive=JSON.parse(git(remote,'show','main:data/low-base-breakout/latest.json'));
  const success=!['invalid','exhausted'].includes(kind);
  assert.equal(job.status,success?0:1,job.stdout+job.stderr);
  assert.equal(fs.existsSync(output),success);
  assert.equal(Number(fs.readFileSync(tally)),kind==='exhausted'?3:['inputs','previous'].includes(kind)?2:1);
  if(success)assert.match(fs.readFileSync(output,'utf8'),/^sha256=[0-9a-f]{64}\n$/);
  if(kind==='previous')assert.equal(archive.nonce,1,'rescanned against the new previous rank');
  if(!success)assert.equal(archive.existing,true,'invalid or exhausted run cannot replace the published rank');
 });
}
