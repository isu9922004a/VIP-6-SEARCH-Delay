import assert from 'node:assert/strict';
import {computeSentiment,modelVersion,minimumCoverage} from '../chips-sentiment-v935.mjs';
export function buildSentiment({tradeDate,dates,universe,cohort,ledgers}){
 if(!ledgers?.length||cohort/universe<minimumCoverage)return null;
 const stocks=ledgers.flatMap(l=>l.stocks);
 assert.equal(new Set(stocks.map(x=>x.code)).size,cohort);assert.equal(stocks.length,cohort);
 if(stocks.every(s=>s.turnovers===undefined))return null;
 assert.ok(dates.length===20&&dates.at(-1)===tradeDate);
 const raw={cohort,universe,sessions:dates.slice(-5).map(date=>({date,netTwd:0,turnoverTwd:0})),
   buy:0,sell:0,flat:0,up:0,down:0,unchanged:0,diversification:0};
 const positives=[];
 for(const stock of stocks){
  assert.ok(stock.rows.length===20&&stock.closes.length===20&&stock.turnovers?.length===20);
  for(const [i,row] of raw.sessions.entries()){
   const j=15+i,turnover=stock.turnovers[j],amount=stock.rows[j][3]*1e8;
   assert.ok(Number.isSafeInteger(turnover)&&turnover>0&&Number.isFinite(amount));
   row.netTwd+=amount;row.turnoverTwd+=turnover;
  }
  const last=stock.rows.at(-1)[3],delta=stock.closes.at(-1)-stock.closes.at(-2);
  raw[last>0?'buy':last<0?'sell':'flat']++;
  raw[delta>0?'up':delta<0?'down':'unchanged']++;
  if(last>0)positives.push(last);
 }
 if(positives.length>1){
  const total=positives.reduce((a,b)=>a+b,0);
  raw.diversification=Math.min(1,Math.max(0,(1-positives.reduce((s,x)=>s+(x/total)**2,0))/(1-1/cohort)));
 }
 const score=computeSentiment(raw);assert.ok(score,'市場情緒輸入無法重現');
 return {schema:modelVersion,tradeDate,experimental:true,historyValidated:false,raw,...score};
}
