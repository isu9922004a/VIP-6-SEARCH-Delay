import {COURSE_SCHEMA,verifyCourseFilters,courseText,labelNumber} from '../course-filters-v960.mjs';
import {verifyBreakoutAB,verifyBreakoutReference,breakoutABBotLines} from '../breakout-research-display.mjs';
import {verifySqueezeLaunchBoard} from '../squeeze-launch-v1.mjs';
// Shared by the source Worker and the production dashboard bundle.
const site = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
export const menuRevision = 'quant-6-entry-lists-timesfm-chronos-v965-daily-changes-v1-tri-v1';
export const stockPrompt = '請直接輸入股票代號或完整名稱，例如 2330、台積電。也可輸入 /stock 2330。';
export const quantButtons = [
  [['🤝 多策略共振','/consensus'],['🏆 歷史績效','/perf']],
  [['11 橫盤蓄勢（多-起漲）','/bb'],['12 強勢休息（多）','/flag']]
].map(row => row.map(([text, callback_data]) => ({text, callback_data})));
export const navButtons = [
  {text:'🏠 主選單',callback_data:'/start'},
  {text:'🔎 查個股',callback_data:'/stock'}
];
export function withNavigation(keyboard) {
  return {inline_keyboard:[...(keyboard?.inline_keyboard || []), navButtons]};
}

const names = new Map([
  ['共振','consensus'], ['多策略共振','consensus'], ['同時看中','consensus'], ['多套同時看中','consensus'],
  ['歷史績效','perf'], ['歷史成績單','perf'], ['5日績效','perf'], ['成績單','perf'],
  ['布林壓縮','bb'], ['橫盤蓄勢','bb'], ['高檔旗形','flag'], ['強勢休息','flag'],
  ['主選單','start'], ['查個股','stock']
]);
export function menuCommand(text) {
  const s = String(text ?? '').trim().normalize('NFKC');
  if(/^(?:\/filters(?:@\w+)?|教材多空濾網)$/i.test(s))return {type:'course_filters'};
  const command = names.get(s) || s.match(/^\/(consensus|perf|stock|bb|squeeze|flag|s11|s12)(?:@\w+)?$/i)?.[1].toLowerCase();
  if (command === 'stock') return {type:'stock_prompt'};
  if (['start','perf','consensus'].includes(command)) return {type:command};
  if (command) return {type:'strategy',number:['flag','s12'].includes(command)?12:11};
  const strategy = s.match(/^\/strategy(?:@\w+)?\s+(11|12)$/i);
  if (strategy) return {type:'strategy',number:Number(strategy[1])};
  const company = s.match(/^\/stock(?:@\w+)?\s+([\p{Script=Han}A-Za-z0-9-]{2,24})$/iu)?.[1];
  if (company && /\p{Script=Han}/u.test(company)) return {type:'stock_name',name:company};
  return null;
}

const reports = {
  consensus:['consensus','STRATEGY_CONSENSUS_V1','共振選股'],
  perf:['perf-5d','STRATEGY_PERF_5D_V1','歷史績效'],
  squeeze:['bollinger-squeeze','BOLLINGER_SQUEEZE_V1','11｜橫盤蓄勢（多-起漲）'],
  flag:['high-flag','HIGH_FLAG_RELAY_V1','12｜強勢休息（多）']
};
function tabFor(cmd) {
  if (cmd.type === 'consensus' || cmd.type === 'perf') return cmd.type;
  if (cmd.type === 'strategy') return ({11:'squeeze',12:'flag'})[cmd.number];
}
const fmt = value => Number.isFinite(value) ? value.toLocaleString('zh-TW',{maximumFractionDigits:2}) : '—';
const percent = value => Number.isFinite(value) ? fmt(value)+'%' : '—';
function performance(d) {
  if (d.entryBasis !== 'NEXT_OPEN' || !Array.isArray(d.strategies) || !d.strategies.length) throw Error('PERF_INVALID');
  const lines = ['歷史回放｜假設隔日開盤進場｜5、10、20 日未扣交易成本的獲利比例（筆數）','未扣成本、未確認實際成交或除權息影響，非實戰勝率。'];
  for (const item of d.strategies) {
    const windows = ['t5','t10','t20'].map(key => {
      const result = item.horizons?.[key];
      return result?.samples > 0 && Number.isFinite(result.winRate)
        ? percent(result.winRate)+'（'+result.samples+'）' : '累積中';
    });
    lines.push(labelNumber(Number(String(item.name).split('｜')[0].trim()),item.name)+(item.source==='replay'?'（簡化規則）':item.source==='archive'?'（歷史榜單）':'（來源待核對）')+'\n'+windows.join(' ／ '));
    if(item.id==='tangled8'&&['t5','t10','t20'].some(k=>!(item.horizons?.[k]?.samples>=30)))lines.push('第8套：未達30筆的期間樣本累積中，暫不排勝率名次。');
    const first = item.horizons?.t5;
    if (first?.samples > 0) lines.push('5 日平均未扣成本報酬 '+percent(first.avgCloseReturnPct)+'｜曾觸及 ≥5% '+percent(first.hit5PctRate));
  }
  return lines;
}
function shortPerformance(d){
  if(!d)return ['短線歷史風險資料尚未核驗，不列估算。'];
  const lines=['短線風險檢查｜'+d.start+' 至 '+d.end,'歷史第1至6套封存前8名，非實際交易；成本假設買賣各0.1425%、賣出0.3%。','隔日高開≥3%、跌破原突破價或盤中突破收盤未守，不追價對照。'];
  for(const r of d.results){
    lines.push('第'+r.strategy+'套｜封存 '+r.archivedDays+' 日（部分 '+r.partialDays+' 日）');
    for(const k of ['t1','t3','t5']){const h=r.horizons[k],b=h.baseline,a=h.avoidRisk;
      lines.push(({t1:'隔天',t3:'第3天',t5:'第5天'})[k]+' '+b.samples+'/'+a.samples+' 筆｜平均扣成本後報酬 '+percent(b.avgNetPct)+'／'+percent(a.avgNetPct)+'｜跌回突破價 '+percent(b.failedBreakoutRate)+'／'+percent(a.failedBreakoutRate)+'（'+b.breakoutSamples+'/'+a.breakoutSamples+' 筆）');
    }
  }lines.push('以上依序為原歷史榜單／不追價對照，缺少封存的策略不估算。詳細期間最大跌幅與待核驗筆數請看網頁。');
  return lines;
}
function squeezeLaunchLines(board){
  if(!board)return ['蓄勢轉發動：同日歷史價格基準或風控尚待核對。'];
  const lines=['🚀 蓄勢轉發動｜研究觀察（不是買點）','已核對 '+board.evaluated+' 檔｜待核對 '+board.pending+' 檔｜收盤確認 '+board.candidates.length+' 檔'];
  for(const r of board.candidates.slice(0,5))lines.push(r.code+' '+r.name+'｜蓄勢剛發動（收盤突破確認）','前次蓄勢 '+r.observationDate+'，今日收 '+fmt(r.close)+' 元突破 '+fmt(r.prior5High)+' 元，成交量 '+fmt(r.volumeRatio)+' 倍。','隔日開高達約 '+fmt(r.noChasePrice)+' 元先不追；收盤跌回 '+fmt(r.defensePrice)+' 元，突破理由失效。原結構防守仍適用。');
  if(board.candidates.length>5)lines.push('其餘請看網頁。');
  return lines;
}
function candidates(d, tab, view) {
  const consensus=tab==='consensus', lines=[];
  if(consensus) lines.push('比對 '+d.activeStrategies.length+' 套策略（部分策略，共振不等於高勝率）');
  else lines.push('已檢查 '+d.evaluated+'/'+d.universe+' 檔'+(d.complete===true&&d.evaluated===d.universe?'':'｜部分市場'));
  if(tab==='squeeze')lines.push('這是起漲前觀察池，尚未確認突破，不是買點。');
  if(!view.officialWarningReady)lines.push('官方異常警示尚未核驗');
  lines.push('原榜 '+view.total+' 檔｜核對公布 '+view.published+' 檔',
    '盤後觀察 '+view.clear.length+'｜等待確認 '+view.waiting.length+'｜資料待核 '+view.pending.length+'｜流動性排除 '+view.illiquid.length);
  const group=(title,rows)=>{
    if(!rows.length)return;
    lines.push(title+'（'+rows.length+' 檔，顯示前 '+Math.min(6,rows.length)+' 檔）');
    for(const [i,r] of rows.slice(0,6).entries()){
      lines.push((i+1)+'. '+r.code+' '+r.name+'｜'+fmt(r.close)+' 元');
      lines.push('   '+r.biasLabel);
      if(consensus)for(const why of r.bullishReasons.slice(0,4))lines.push('   '+why.replace(/^(\d+)｜([^：]+)：/,(_,n,name)=>labelNumber(Number(n),name)+'：'));
      if(r.reviewStatus==='CLEAR'){
        if(!consensus)lines.push('   '+(tab==='flag'?'相對大盤 '+percent(r.rs20Pct):'壓縮百分位 '+percent(r.bbPercentile))+'｜量比 '+fmt(tab==='flag'?r.medVolRatio:r.volRatio5v20)+' 倍');
        if(Number.isFinite(r.stopLoss))lines.push('   防守參考 '+fmt(r.stopLoss)+' 元'+(r.lowRrWarning?'｜接近壓力':''));
      }
      for(const reason of [...(r.reviewReasons||[]),...(r.reviewWarnings||[])].slice(0,2))lines.push('   '+reason);
    }
  };
  group('盤後觀察（非買點）',view.clear);
  group('等待確認（不列正式觀察）',view.waiting);
  group('資料待核驗',view.pending);
  lines.push(view.note);
  return lines;
}

export async function menuReply(cmd, fetcher, now, {read,expectedSession,quantRisk}) {
  if (cmd.type === 'stock_prompt') return stockPrompt;
  if(cmd.type==='course_filters'){
    const link=site+'quant-strategies.html?tab=filters';
    try{
      const [{data:index},{data:calendar},{data:market},{data:board}]=await Promise.all(['data/index/TAIEX.json','data/market/research-calendar.json','data/market/latest.json','data/course-filters/latest.json'].map(p=>read(p,fetcher)));
      const date=expectedSession(index,now);
      if(!quantRisk||!await quantRisk.verifyQuantBoard({board,schema:COURSE_SCHEMA,index,calendar,market,now}))throw Error('COURSE_UNVERIFIED');
      const liquidity=await quantRisk.load({date,market,read,fetcher});
      return courseText(await verifyCourseFilters({board,index,calendar,market,liquidity,now}))+'\n'+link;
    }catch{return courseText(null)+'\n'+link;}
  }
  const tab = tabFor(cmd);
  if (!tab) return null;
  const [dir,schema,title] = reports[tab];
  const link = site+'quant-strategies.html?tab='+tab;
  try {
    const [{data:index},{data:calendar},{data:d}] = await Promise.all([
      'data/index/TAIEX.json','data/market/research-calendar.json','data/'+dir+'/latest.json'
    ].map(path => read(path,fetcher)));
    const date = expectedSession(index,now);
    if (index.symbol !== 'TAIEX' || index.completed !== true || index.closeDate !== date ||
        calendar.verified !== true || calendar.sourceSnapshotDate !== date || calendar.dates?.at(-1) !== date ||
        !/^[a-f0-9]{64}$/.test(calendar.sourceSnapshotHash) || d.schema !== schema ||
        d.asOf !== date || d.marketSha256 !== calendar.sourceSnapshotHash) throw Error('SESSION_MISMATCH');
    const {data:market}=await read('data/market/latest.json',fetcher);
    if(!quantRisk||!await quantRisk.verifyQuantBoard({board:d,schema,index,calendar,market,now}))throw Error('MARKET_UNVERIFIED');
    if(tab==='perf'){const short=await quantRisk.verifyShortPerformance(d.shortHorizonV959,date,market.contentSha256);let study=null;try{if(d.breakoutAbV1){const {data:ref}=await read('data/breakout-reference/latest.json',fetcher);study=await verifyBreakoutAB(d.breakoutAbV1,ref,date,market.contentSha256);}}catch{}return [title+'｜'+date,...shortPerformance(short),...breakoutABBotLines(study),'原有中期歷史回放',...performance(d),link].join('\n');}
    const artifact=await quantRisk.load({date,market,read,fetcher});
    const view=quantRisk.partitionQuantWatchlist(d,market,artifact,{consensus:tab==='consensus'});
    if(!view)throw Error('RISK_UNVERIFIED');
    let launchLines=[];if(tab==='squeeze'||tab==='consensus'){let launch=null;try{if(d.squeezeLaunch){const {data:ref}=await read('data/breakout-reference/latest.json',fetcher);const referenceSha256=await verifyBreakoutReference(ref,date);launch=verifySqueezeLaunchBoard({board:d.squeezeLaunch,market,liquidity:artifact,referenceSha256,sessions:calendar.dates});}}catch{}launchLines=squeezeLaunchLines(launch);}
    return [title+'｜'+date,...launchLines,...candidates(d,tab,view),link].join('\n');
  } catch {
    return title+'｜同日資料尚未核驗，請稍後再查。\n'+link;
  }
}
