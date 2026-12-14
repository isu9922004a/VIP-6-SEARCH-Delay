import {parseArchivedTwseMarketFacts} from './archived-market-facts.mjs';

export function acceptsTurnoverRevision({previous,payload,index,date,now,confirm}){
 if(+now<Date.parse(date+'T17:00:00+08:00')||payload?.publishedAt!==now.toISOString()||
    !/^[a-f0-9]{64}$/.test(confirm?.sha256??''))return false;
 const a=parseArchivedTwseMarketFacts(previous,index,date,now);
 const b=parseArchivedTwseMarketFacts(payload,index,date,now);
 return !!a&&!!b&&b.turnover>a.turnover&&b.turnover===confirm.value&&
  Date.parse(previous.publishedAt)<Date.parse(payload.publishedAt)&&
  ['up','down','flat'].every(k=>a.breadth[k]===b.breadth[k]);
}
