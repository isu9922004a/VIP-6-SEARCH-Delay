import {modelVersion,verifySentiment} from '../chips-sentiment-v935.mjs';
import {historySchema,marketSameDaySeal,validDayPointer} from '../chips-sentiment-history-v935.mjs';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const dateRx=/^\d{4}-\d{2}-\d{2}$/;
const idRx=/^[a-f0-9]{20}$/;
const hashRx=/^[a-f0-9]{64}$/;

async function readOptional(pathname){
  try {return await fs.readFile(pathname);} catch(err){if(err.code==='ENOENT')return null;throw err;}
}
async function atomicWrite(filename,bytes,immutable=false){
  await fs.mkdir(path.dirname(filename),{recursive:true});
  const tmp=filename+'.'+randomUUID()+'.tmp';
  try{
    await fs.writeFile(tmp,bytes,{flag:'wx'});
    if(!immutable)await fs.rename(tmp,filename);
    else{
      try{await fs.link(tmp,filename);}
      catch(err){if(err.code!=='EEXIST')throw err;assert.ok((await fs.readFile(filename)).equals(bytes),'已核驗的籌碼封存不可覆寫');}
    }
  }finally{await fs.rm(tmp,{force:true});}
}

export function chipsReleaseId(snapshotHash,candidateBytes){
  assert.match(snapshotHash,hashRx);
  assert.ok([2,3,4,5].includes(candidateBytes.length));
  return sha(Buffer.from(JSON.stringify({
    schema:'V935_CHIPS_RELEASE_ID_V1',snapshotHash,payload:candidateBytes.map(sha)
  }))).slice(0,20);
}

// Only called after the official receipts, calculations and candidate browser checks passed.
// Historical consumers must still verify the exact bytes in manifest.files.
export async function writeVerifiedChipsRelease(destination,manifest,assets){
  const {releaseId,tradeDate,sourceSnapshotHash}=manifest;
  assert.match(tradeDate,dateRx);
  assert.match(releaseId,idRx);
  assert.match(sourceSnapshotHash,hashRx);
  assert.equal(manifest.schema,'V930_CHIPS_MANIFEST_V1');
  assert.ok(manifest.verified===true&&manifest.productionReady===true&&manifest.releaseApproved===true);
  const previous=await readOptional(path.join(destination,'manifest.json'));
  if(previous){
    const published=JSON.parse(previous);
    assert.match(published.tradeDate,dateRx);
    assert.ok(published.tradeDate<=tradeDate,'正式籌碼日期不可倒退');
  }
  const io=Object.entries({sector:'sector-flow.json',stocks:'stocks-latest.json',...(assets.relative?{relative:'relative-flow.json'}:{}),...(assets.institution?{institution:'institution-flow.json'}:{})}).map(([key,name])=>{
    const bytes=assets[key];
    assert.ok(Buffer.isBuffer(bytes)&&bytes.length>0);
    const doc=JSON.parse(bytes);
    assert.equal(doc.tradeDate,tradeDate);assert.equal(doc.releaseId,releaseId);
    assert.equal(doc.sourceSnapshotHash,sourceSnapshotHash);assert.equal(doc.productionReady,true);
    assert.equal(doc.schema,({sector:'V930_CHIPS_SECTOR_V1',stocks:'V930_CHIPS_STOCKS_V1',relative:'V935_CHIPS_RELATIVE_RELEASE_V1',institution:'V935_CHIPS_INSTITUTION_RELEASE_V1'})[key]);
    return {key,name,bytes,entry:{path:'releases/'+releaseId+'/'+name,sha256:sha(bytes),bytes:bytes.length}};
  });
  const files=Object.fromEntries(io.map(e=>[e.key,e.entry]));
  if(assets.institutionStocks){
    assert.ok(assets.institution&&Array.isArray(assets.institutionStocks)&&assets.institutionStocks.length===manifest.sectorCount&&manifest.sectorCount<100);
    files.institutionStocks={};
    for(const [i,bytes] of assets.institutionStocks.entries()){
      assert.ok(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<1e6);
      const doc=JSON.parse(bytes),id=String(i).padStart(2,'0');
      assert.equal(doc.schema,'V935_CHIPS_INSTITUTION_STOCKS_V1');assert.equal(doc.tradeDate,tradeDate);assert.equal(doc.releaseId,releaseId);
      assert.equal(doc.sourceSnapshotHash,sourceSnapshotHash);assert.equal(doc.productionReady,true);
      const entry={path:'releases/'+releaseId+'/institution-stocks/'+id+'.json',sha256:sha(bytes),bytes:bytes.length};
      files.institutionStocks[id]=entry;io.push({entry,bytes});
    }
  }
  const archivedPath=path.join(destination,'archive',tradeDate,releaseId+'.json');
  const priorReceipt=await readOptional(archivedPath);
  let next={...manifest,files};
  if(priorReceipt){
    const prior=JSON.parse(priorReceipt);
    assert.ok(prior.verified===true&&prior.productionReady===true&&prior.releaseApproved===true);
    assert.equal(prior.schema,manifest.schema);
    assert.equal(prior.tradeDate,tradeDate);assert.equal(prior.releaseId,releaseId);
    assert.equal(prior.sourceSnapshotHash,sourceSnapshotHash);assert.deepEqual(prior.files,files);
    next=prior;
  }
  const receipt=Buffer.from(JSON.stringify(next)+'\n');
  for(const {entry,bytes} of io)await atomicWrite(path.join(destination,entry.path),bytes,true);
  await atomicWrite(archivedPath,receipt,true);
  // Do not turn a later replay into historical data. First sealed release per date wins.
  const sealedAt=new Date().toISOString();
  if(assets.institution&&marketSameDaySeal(tradeDate,sealedAt)&&marketSameDaySeal(tradeDate,next.generatedAt)&&next.generatedAt<=sealedAt){
    const doc=JSON.parse(assets.institution);
    if(verifySentiment(doc,next,{latest:tradeDate})){
      const pointerPath=path.join(destination,'sentiment-history',tradeDate+'.json');
      const pointer={schema:historySchema,model:modelVersion,tradeDate,releaseId,manifestSha256:sha(receipt),sealedAt};
      const old=await readOptional(pointerPath);
      if(old)assert.ok(validDayPointer(JSON.parse(old),tradeDate),'既有市場情緒封存憑據異常');
      else{
        try{await atomicWrite(pointerPath,Buffer.from(JSON.stringify(pointer)+'\n'),true);}
        catch(err){
          const raced=await readOptional(pointerPath);
          if(!raced||!validDayPointer(JSON.parse(raced),tradeDate))throw err;
        }
      }
    }
  }
  for(const {key,name,bytes} of io)if(key==='sector'||key==='stocks')await atomicWrite(path.join(destination,name),bytes);
  await atomicWrite(path.join(destination,'manifest.json'),receipt);
  return next;
}
