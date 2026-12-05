import assert from 'node:assert/strict';
import {relativeFlow} from '../chips-relative-flow-v935.mjs';
const hex=/^[0-9a-f]{64}$/;
const moneyKeys=['open','high','low','close','volume'];
export function sameResponsePair({priced,institution,quote,archiveStatus,quoteSha,instiSha}){
  if(!priced||!institution||!quote||
     !['exact','rawVersionOnly','volumeChanged'].includes(archiveStatus)||
     !hex.test(quoteSha||'')||!hex.test(instiSha||'')||
     !['date','market','code'].every(k=>priced[k]===institution[k]&&priced[k]===quote[k])||
     !Number.isSafeInteger(institution.totalShares)||institution.totalShares!==priced.totalShares||
     quote.verified!==true||quote.close!==priced.close||!Number.isSafeInteger(quote.tradeValue)||quote.tradeValue<=0||
     !Number.isSafeInteger(quote.volume)||quote.volume<=0||!moneyKeys.every(k=>Number.isFinite(quote[k])&&quote[k]>0))return null;
  const id={date:quote.date,market:quote.market,code:quote.code,verified:true};
  const ohlcv=Object.fromEntries(moneyKeys.map(k=>[k,quote[k]]));
  // The old estimate is not modified; the new pair uses only OHLCV and turnover from the same verified raw quote.
  return {
    flow:{...id,...ohlcv,sourceSha256:instiSha,priceSha256:quoteSha,netShares:institution.totalShares},
    turnover:{...id,...ohlcv,sourceSha256:quoteSha,basis:'OFFICIAL_REPORTED',tradeValue:quote.tradeValue}
  };
}
export function assembleRelativeCandidate({dates,stock,sector,entries,sources}){
  assert.equal(dates.length,20);
  assert.deepEqual(dates,stock.dates);assert.deepEqual(dates,sector.dates);
  assert.equal(dates.at(-1),stock.tradeDate);assert.equal(stock.tradeDate,sector.tradeDate);
  const groups=new Map(sector.sectors.map(s=>[s.name,{ref:s,members:[],flows:[],turnovers:[]}]));
  assert.equal(groups.size,sector.sectors.length);
  for(const [code,item] of Object.entries(stock.stocks)){
    const g=groups.get(item.industry);assert.ok(g);g.members.push({code,market:item.market});
  }
  for(const item of entries){
    const g=groups.get(item.sector);assert.ok(g);
    const code=item.pair.flow.code,m=stock.stocks[code];
    assert.equal(m.industry,item.sector);assert.equal(m.market,item.pair.flow.market);
    g.flows.push(item.pair.flow);g.turnovers.push(item.pair.turnover);
  }
  const windows=[1,3,5,10,20],out=[];
  for(const [name,g] of groups){
    const {members,flows,turnovers}=g;
    assert.equal(g.ref.stockCount,members.length);
    const evalFor=dates=>relativeFlow({dates,members,flows,turnovers});
    const periods=Object.fromEntries(windows.map(n=>[n,evalFor(dates.slice(-n))]));
    for(const [period,field] of [[1,'net1dYi'],[5,'net5dYi'],[20,'net20dYi']]){
      const result=periods[period],before=g.ref[field];
      // Price changes must never change the prior published formula or get slipped into the new denominator.
      if(result.ready)assert.ok(Math.abs(result.estimatedNetTwd/1e8-before)<=1e-8*Math.max(1,Math.abs(before)));
    }
    out.push({name,members:members.length,periods,days:dates.map(date=>({date,...evalFor([date])}))});
  }
  return {schema:'V935_CHIPS_RELATIVE_CANDIDATE_V1',productionReady:false,tradeDate:stock.tradeDate,dates,
    cohort:stock.completeCohortCount,model:'V935_RELATIVE_FLOW_V1',sources,
    scope:'Current-sector fixed complete 20-session common stock cohort; no claims for excluded stocks.',
    valuation:'verified session close × verified institutional net shares / actual turnover in the same quote receipt × 100',
    coverage:Object.fromEntries(windows.map(n=>[n,out.filter(x=>x.periods[n].ready).length])),
    dailyCoverage:dates.map((date,i)=>({date,sectors:out.filter(x=>x.days[i].ready).length})),sectors:out};
}
