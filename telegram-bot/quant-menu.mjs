// Shared by the source Worker and the production dashboard bundle.
const site = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
export const menuRevision = 'quant-1';
export const stockPrompt = '請直接輸入股票代號或完整名稱，例如 2330、台積電。也可輸入 /stock 2330。';
export const quantButtons = [
  [['🤝 多策略共振','/consensus'],['🏆 歷史績效','/perf']],
  [['11 橫盤蓄勢','/bb'],['12 強勢休息','/flag']]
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
  squeeze:['bollinger-squeeze','BOLLINGER_SQUEEZE_V1','11｜橫盤蓄勢'],
  flag:['high-flag','HIGH_FLAG_RELAY_V1','12｜強勢休息']
};
function tabFor(cmd) {
  if (cmd.type === 'consensus' || cmd.type === 'perf') return cmd.type;
  if (cmd.type === 'strategy') return ({11:'squeeze',12:'flag'})[cmd.number];
}
const fmt = value => Number.isFinite(value) ? value.toLocaleString('zh-TW',{maximumFractionDigits:2}) : '—';
const percent = value => Number.isFinite(value) ? fmt(value)+'%' : '—';
function performance(d) {
  if (d.entryBasis !== 'NEXT_OPEN' || !Array.isArray(d.strategies) || !d.strategies.length) throw Error('PERF_INVALID');
  const lines = ['隔日開盤進場｜5、10、20 個交易日勝率（筆數）'];
  for (const item of d.strategies) {
    const windows = ['t5','t10','t20'].map(key => {
      const result = item.horizons?.[key];
      return result?.samples > 0 && Number.isFinite(result.winRate)
        ? percent(result.winRate)+'（'+result.samples+'）' : '累積中';
    });
    lines.push(item.name+'\n'+windows.join(' ／ '));
    const first = item.horizons?.t5;
    if (first?.samples > 0) lines.push('5 日均報酬 '+percent(first.avgCloseReturnPct)+'｜曾漲 ≥5% '+percent(first.hit5PctRate));
  }
  return lines;
}
function candidates(d, tab) {
  const consensus = tab === 'consensus';
  const count = consensus ? d.totalMatches : d.totalQualified;
  if (!Array.isArray(d.candidates) || !Number.isSafeInteger(count) || count !== d.candidates.length ||
      !d.candidates.every(r => /^\d{4,6}$/.test(r.code) && r.name && Number.isFinite(r.close) && r.close > 0)) throw Error('RANK_INVALID');
  const lines = [];
  if (consensus) {
    if (!Array.isArray(d.activeStrategies) || d.activeStrategies.length < 2) throw Error('CONSENSUS_NOT_READY');
    lines.push('比對 '+d.activeStrategies.length+' 套策略');
    if (d.redFlagCheckReady !== true) lines.push('⚠️ 官方異常警示尚未核驗');
  } else {
    if (!Number.isSafeInteger(d.evaluated) || !Number.isSafeInteger(d.universe) ||
        d.evaluated < count || d.evaluated <= 0 || d.evaluated > d.universe) throw Error('COVERAGE_INVALID');
    lines.push('已檢查 '+d.evaluated+'/'+d.universe+' 檔'+(d.complete === true && d.evaluated === d.universe ? '' : '｜部分市場'));
  }
  const top = d.candidates.slice(0,12);
  lines.push(count ? '符合 '+count+' 檔，顯示前 '+top.length+' 檔' : '已核對範圍內無符合標的');
  for (const [i,r] of top.entries()) {
    const warning = r.redFlag === true ? ' ⚠️ 官方警示' : '';
    lines.push((i+1)+'. '+r.code+' '+r.name+'｜'+fmt(r.close)+' 元'+warning);
    if (consensus) lines.push('   '+(r.plainSummary || '符合 '+r.hitCount+' 套策略'));
    else lines.push('   '+(tab === 'flag' ? '相對大盤 '+percent(r.rs20Pct) : '壓縮百分位 '+percent(r.bbPercentile))+
      '｜量比 '+fmt(tab === 'flag' ? r.medVolRatio : r.volRatio5v20)+' 倍');
    if (Number.isFinite(r.stopLoss)) lines.push('   防守 '+fmt(r.stopLoss)+' 元'+(r.lowRrWarning?'｜接近壓力':r.tag==='BLUE_SKY'?'｜套牢少':''));
  }
  return lines;
}

export async function menuReply(cmd, fetcher, now, {read,expectedSession}) {
  if (cmd.type === 'stock_prompt') return stockPrompt;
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
    return [title+'｜'+date, ...(tab === 'perf' ? performance(d) : candidates(d,tab)), link].join('\n');
  } catch {
    return title+'｜同日資料尚未核驗，請稍後再查。\n'+link;
  }
}
