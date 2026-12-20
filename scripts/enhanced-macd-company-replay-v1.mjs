import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const venues=['TWSE','TPEX'];
const pinned={
  '2026-12-18':{
    runId:50428652521,artifactId:17285186502,
    sha256:'dc5e6db6a8661a2eddbc3a1e6d34bc43e69a8f5959a97ba6ad23303ce745c312',
    oldSnapshotHash:'ea7b973a903a8225a30c9f391d40de18589872ee90539aa945c8f947209ecb68',
    companyDigests:{
      TWSE:'4a89c71cf0951adb569e5961832cb507317d9a589791a206d1c06feb83247fe2',
      TPEX:'6a601cf201e2687b137aa98f22a419e445d09a245fe726c0d3b0d56427494577'
    }
  }
};
const officialCompanySources={
 TWSE:'https://openapi.twse.com.tw/v1/opendata/t187ap03_L',
 TPEX:'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'
};

export function validateCompanyReplay(archive,{date,snapshot}) {
 const pin=pinned[date];
 if(!pin||snapshot?.tradeDateIso!==date||snapshot.marketCoverageReady!==true||
    !hash(snapshot.contentSha256)||!Array.isArray(snapshot.rows)||!snapshot.rows.length||
    archive?.schema!=='ENHANCED_MACD_SCAN_V2'||archive.date!==date||
    archive.snapshotHash!==pin.oldSnapshotHash||archive.capitalUnit!=='NTD'||
    archive.result?.complete!==true||archive.result?.date!==date||
    !Array.isArray(archive.result.errors)||archive.result.errors.length||
    !Array.isArray(archive.result.incomplete)||archive.result.incomplete.length||
    !Array.isArray(archive.universe)||archive.universe.length!==archive.result.total||
    !Array.isArray(archive.sources)) throw Error('先前同日已核驗公司證據無效');
 const results={};
 for(const market of venues){
  const rows=archive.sources.filter(x=>x?.market===market&&x.dataset==='companies');
  if(rows.length!==1||rows[0].source!==officialCompanySources[market]||rows[0].status!==200||
     rows[0].date!==date||rows[0].sha256!==pin.companyDigests[market]||
     !Number.isFinite(Date.parse(rows[0].retrievedAt))||Date.parse(rows[0].retrievedAt)>Date.parse(archive.generatedAt)){
   throw Error('先前同日公司來源收據無效 '+market);
  }
  results[market]={companies:new Map(),reportDate:date,receipt:{
    ...rows[0],replay:{runId:pin.runId,artifactId:pin.artifactId,artifactSha256:pin.sha256,priorSnapshotHash:pin.oldSnapshotHash}
  }};
 }
 for(const row of archive.universe){
  const market=row?.market,code=row?.code,out=results[market];
  if(!out||typeof code!=='string'||!/^\d{4,6}$/.test(code)||out.companies.has(code)||
     typeof row.name!=='string'||!row.name.trim()||row.companyDate!==date||
     !validDate(row.listingDate)||row.listingDate>date||
     !Number.isSafeInteger(row.capital)||row.capital<0||
     !['COMMON','OTHER'].includes(row.product)||typeof row.industry!=='string'){
   throw Error('先前同日公司欄位或代號異常 '+market+' '+code);
  }
  // Never inherit old suspension, signal, first-day verdict, prices or volume.
  const {name,product,industry,companyDate,listingDate,capital}=row;
  out.companies.set(code,{market,code,name,product,industry,companyDate,listingDate,capital});
 }
 const expectedKeys=new Set();
 for(const row of snapshot.rows) {
  const code=String(row?.code??''),market=row?.market,key=market+':'+code;
  if(expectedKeys.has(key)||!results[market]?.companies.has(code))throw Error('新快照缺同日公司證據 '+key);
  expectedKeys.add(key);
 }
 for(const market of venues)if(results[market].companies.size<(market==='TWSE'?800:600))throw Error('先前同日公司涵蓋不足 '+market);
 return results;
}

export function loadPinnedCompanyReplay(zipPath,{date,snapshot}) {
 const pin=pinned[date];
 if(!pin||!zipPath)throw Error('此交易日沒有已知可信的公司回補來源');
 const bytes=readFileSync(zipPath);
 if(createHash('sha256').update(bytes).digest('hex')!==pin.sha256)throw Error('同日公司回補 ZIP 指紋不符');
 const archive=JSON.parse(execFileSync('unzip',['-p',zipPath,'archive.json'],{encoding:'utf8',maxBuffer:2_000_000}));
 return validateCompanyReplay(archive,{date,snapshot});
}
