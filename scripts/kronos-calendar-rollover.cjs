'use strict';
const crypto=require('node:crypto');
const sha=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const source='https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule';
const officialTpex='https://dsp.tpex.org.tw/storage/eb_data/11511/115008038711-1.pdf';
const iso=/^\d{4}-\d\d-\d\d$/;
const valid=d=>typeof d==='string'&&iso.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const weekday=d=>![0,6].includes(new Date(d+'T00:00:00Z').getUTCDay());
function independentlyVerifiedWindow(records,parsedDates,asOf,year,proof,extraClosures){
 if(!proof)return null;
 if(proof.schema!=='KRONOS_TPEX_STOCK_CALENDAR_WINDOW_V1'||proof.year!==year||
    proof.source!==officialTpex||!/^[0-9a-f]{64}$/.test(proof.sourceSha256||'')||
    !valid(proof.announcedOn)||proof.announcedOn>asOf||proof.start!==year+'-01-01'||proof.end!==year+'-01-29'||
    !valid(proof.firstOpen)||proof.firstOpen<proof.start||proof.firstOpen>proof.end||
    !Array.isArray(proof.closedWeekdays)||!proof.closedWeekdays.includes(proof.start)||
    proof.closedWeekdays.some(d=>!valid(d)||d<proof.start||d>proof.end||!weekday(d))||
    new Set(proof.closedWeekdays).size!==proof.closedWeekdays.length)
  throw Error('TPEx independently verified January stock-market window unavailable');
 const rows=new Map();
 parsedDates.forEach((d,i)=>{
   if(!valid(d))throw Error('TWSE annual calendar date is invalid');
   if(d<proof.start||d>proof.end)return;
   if(rows.has(d))throw Error('TWSE January calendar contains duplicate dates');
   const r=records[i],txt=[r.Name,r.Description,r.name,r.description].join(' ');
   rows.set(d,/開始交易|恢復交易|補行交易/.test(txt)?'OPEN':'CLOSED');
 });
 if(rows.get(proof.start)!=='CLOSED'||rows.get(proof.firstOpen)!=='OPEN')
   throw Error('TWSE and TPEx January reopen or holiday are inconsistent');
 const closed=new Set(proof.closedWeekdays),future=[];
 for(let t=new Date(proof.start+'T00:00:00Z');t.toISOString().slice(0,10)<=proof.end;t.setUTCDate(t.getUTCDate()+1)){
   const d=t.toISOString().slice(0,10);
   const otc=weekday(d)&&!closed.has(d),twse=rows.has(d)?rows.get(d)==='OPEN':weekday(d);
   if(otc!==twse)throw Error('TWSE and TPEx stock sessions disagree '+d);
   if(otc&&!extraClosures.has(d))future.push(d);
 }
 if(future[0]!==proof.firstOpen)throw Error('Unable to independently confirm the first future trading session');
 return {dates:future,evidence:{year,start:proof.start,end:proof.end,expectedFirst:proof.firstOpen,
  twse:{source,sourceSha256:sha(records)},tpex:{source:proof.source,sourceSha256:proof.sourceSha256,announcedOn:proof.announcedOn}}};
}
module.exports={independentlyVerifiedWindow};
