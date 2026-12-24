import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {restoreTurnoverArtifact} from '../v935-chips-turnover-artifact.mjs';
import {sourceUrl} from '../build-official-research-history.mjs';
import {loadTurnoverReceipt} from '../official-turnover-receipts.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
test('prior artifact hydrates only exact official date and market bytes; never substitutes other bodies',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'turnover-artifact-'));
 try {
  const archiveDir=path.join(dir,'days'),cacheDir=path.join(dir,'cache'),artifactDir=path.join(dir,'artifact');
  await fs.mkdir(archiveDir);await fs.mkdir(path.join(artifactDir,'turnover-audit'),{recursive:true});
  const date='2026-11-26',bytes=Buffer.from('original official response');
  for(const market of ['TWSE','TPEX']){
   const archive={schema:'OFFICIAL_MARKET_DAY_V1',market,date,source:sourceUrl(market,date),sourceSha256:sha(bytes)};
   await fs.writeFile(path.join(archiveDir,market+'-'+date+'.json.gz'),gzipSync(JSON.stringify(archive)));
   await fs.writeFile(path.join(artifactDir,'turnover-audit',date+'-'+market+'.raw'),market==='TPEX'?bytes:Buffer.from('changed body'));
  }
  const args={dates:[date],archiveDir,cacheDir,artifactDir};
  assert.deepEqual(await restoreTurnoverArtifact(args),{checked:2,restored:1,missing:1});
  assert.deepEqual(await loadTurnoverReceipt(cacheDir,{market:'TPEX',date,sha:sha(bytes)}),bytes);
  assert.equal(await loadTurnoverReceipt(cacheDir,{market:'TWSE',date,sha:sha(bytes)}),null);
  assert.deepEqual(await restoreTurnoverArtifact(args),{checked:2,restored:0,missing:1});
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
