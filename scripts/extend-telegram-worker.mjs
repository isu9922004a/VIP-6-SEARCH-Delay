// The production dashboard Worker has additional strategies, AI reports and
// service bindings. Extend its downloaded ES module without replacing those.
// Usage: node scripts/extend-telegram-worker.mjs <directory of Worker modules>
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {menuRevision} from '../telegram-bot/quant-menu.mjs';

const directory=process.argv[2];
if (!directory) throw Error('Missing Worker module directory');
const file=join(directory,'worker.js');
const marker='// Telegram manual menu extension';
const original=readFileSync(file,'utf8');
const base=original.split(marker)[0];
const version=/const menuVersion = "(?:N-hook-ma10-menu-2|quant-\d+)";/g;
if (base.match(version)?.length!==1 || !['dtScenarioRow','__tg8RowIndex','releaseDaily','mainKeyboard','callbackCommand'].every(x=>base.includes(x))) {
  throw Error('Unrecognized production bundle. Verify the Worker before applying the menu.');
}
const extension=`// Telegram manual menu extension
import {menuCommand,menuReply,navButtons,quantButtons,withNavigation} from "./quant-menu.mjs";
{
  const priorParse=parse, priorResponse=response, priorKeyboard=keyboardFor, priorCallback=callbackCommand;
  parse=text=>/^(?:\\/risk(?:@\\w+)?|風險|情緒波動)$/i.test(String(text).trim())
    ? {type:'risk'} : menuCommand(text) ?? priorParse(text);
  response=async (cmd,fetcher=runtimeFetch,now=new Date(),retryFetch)=>
    (await menuReply(cmd,retryFetch||fetcher,now,{read,expectedSession})) ?? priorResponse(cmd,fetcher,now,retryFetch);
  callbackCommand=value=>navButtons.some(b=>b.callback_data===value)?value:priorCallback(value);
  keyboardFor=cmd=>{
    const keyboard=priorKeyboard(cmd);
    return keyboard===mainKeyboard ? keyboard : withNavigation(keyboard);
  };
  const old=rows.flat();
  const find=key=>old.find(b=>b.callback_data===key);
  const short=(key,text)=>({...find(key),text});
  const compact=[
    [find('/market'),find('/daily')], [find('/ai'),find('/market_reports')],
    [find('/risk'),find('/status')], quantButtons[0],
    [short('/s1','1 主升段'),short('/s2','2 當沖多')],
    [short('/s3','3 強勢飆股'),short('/s4','4 主力生命線')],
    [short('/s5','5 帶量突破月線'),short('/s6','6 強化 MACD+')],
    [short('/s7','7 突破月季線'),short('/s8','8 糾結突破')],
    [short('/s9','9 沙拉型態'),short('/nhook','10 均線 N 字勾')],
    quantButtons[1], [find('/daytrade_short'),navButtons[1]],
    [find('/subscribe'),find('/unsubscribe')], old.filter(b=>b.url)
  ];
  if(compact.flat().some(b=>!b||(!b.callback_data&&!b.url)))throw Error('Missing production action');
  rows.splice(0,rows.length,...compact);
  const additions=quantButtons.flat().map(b=>({command:b.callback_data.slice(1),description:b.text}));
  commands.splice(3,0,...additions);
  commands.find(c=>c.command==='strategy').description='12 套選股策略';
  const links='\\n/consensus 多策略共振｜/perf 歷史績效\\n/bb 11 橫盤蓄勢｜/flag 12 強勢休息';
  help=help.replace('/strategy 十套策略','/strategy 12 套策略'+links);
  strategyMenu=strategyMenu.replace('十套策略','12 套策略')+links;
}
`;
copyFileSync(new URL('../telegram-bot/quant-menu.mjs',import.meta.url),join(directory,'quant-menu.mjs'));
writeFileSync(file,base.replace(version,'const menuVersion = "'+menuRevision+'";').trimEnd()+'\n'+extension);
