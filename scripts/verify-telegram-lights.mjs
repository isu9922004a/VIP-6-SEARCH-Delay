// Exercise the same read-only commands against the deployed Pages artifact.
// No Telegram token, webhook, chat or sendMessage call is involved.
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {entryReply,parseEntry} from '../telegram-bot/entry-menu.mjs';

const local=path=>JSON.parse(readFileSync(path,'utf8'));
const market=local('data/market/latest.json'),prices=local('data/price-check/latest.json');
const date=market.tradeDateIso;
const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';

async function verify(attempt){
  const cache=new Map();
  const read=path=>{
    if(!cache.has(path)){
      const url=new URL(path,site);
      url.searchParams.set('release',process.env.GITHUB_RUN_ID+'-'+attempt);
      cache.set(path,fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error'}).then(res=>{
        if(!res.ok)throw Error(path+' HTTP '+res.status);
        return res.text();
      }));
    }
    return cache.get(path);
  };
  const lists=JSON.parse(await read('data/telegram-lights.json'));
  if(lists.snapshotHash!==market.contentSha256||lists.priceHash!==prices.contentSha256)throw Error('Old Pages release');
  for(const type of ['green','near']){
    const cmd=parseEntry('/'+type);
    const reply=await entryReply(cmd,read,new Date(date+'T11:00:00Z'));
    if(!reply.includes(date)||!reply.includes('已核對 '+lists.checked+' 檔')||
        Boolean(lists[type].length)!==Boolean(cmd.listPage)||reply.length>4096)throw Error('Failed /'+type);
    console.log(reply.split('\n').slice(0,2).join(' '));
  }
}
if(prices.snapshotHash!==market.contentSha256||!market.exclusionStatus?.ready){
  console.log('Price or restriction checks pending on '+date);
}else{
  for(let attempt=1;attempt<=5;attempt++){
    try{await verify(attempt);break;}
    catch(error){
      if(attempt===5)throw error;
      console.warn(error.message);
      await delay(5000);
    }
  }
}
