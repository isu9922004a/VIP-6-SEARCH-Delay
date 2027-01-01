import {loadTriBacktest, summarizeTrades, COMMON_RULE, COST_NOTE, METHOD_NOTE} from './tri-backtest.mjs';

const $ = id => document.getElementById(id);
const strategyLabel = strategy => strategy.name+'（多）';
const node = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const num = (x, digits = 2, signed = false) => Number.isFinite(x)
  ? (signed && x > 0 ? '+' : '') + x.toLocaleString('zh-TW', {minimumFractionDigits: digits, maximumFractionDigits: digits})
  : '—';
const pct = x => Number.isFinite(x) ? num(x,x!==0&&Math.abs(x)<0.005?3:2,true)+'%' : '—';
const rate = x => Number.isFinite(x) ? num(x,1)+'%' : '—';
const tone = x => !Number.isFinite(x) || x === 0 ? '' : x > 0 ? 'up' : 'down';
const cash = x => Number.isFinite(x) ? num(x)+' 元' : '—';
const lots = x => Number.isFinite(x) ? num(x,3,true).replace(/\.?0+$/,'')+' 張' : '—';
const stateNames = {settled:'已結算', pending:'待結算', skipped:'未交易'};
const periodNames = {train:'前段篩選',test:'後段驗證',stats:'全部紀錄'};
const params = new URLSearchParams(location.search);
let report, selected, leader, period = 'test', filter = 'all', shown = 6;

function renderComparison() {
  const buttons = report.strategies.map(s => {
    const b = node('button',undefined,'compare');
    b.type = 'button';
    b.dataset.strategy = s.id;
    b.setAttribute('aria-pressed',String(s===selected));
    const labels=[strategyLabel(s)];
    b.append(node('span',strategyLabel(s)));
    for (const [label,stats] of [['全期',s.stats],['前段',s.train],['後段',s.test]]) {
      labels.push(label+'勝率 '+rate(stats.winPct)+'，共 '+stats.n+' 筆');
      const cell=node('span',rate(stats.winPct));
      cell.append(node('small',stats.n+' 筆'));
      b.append(cell);
    }
    b.setAttribute('aria-label',labels.join('，'));
    b.addEventListener('click',()=>{
      selected=s;
      renderComparison();
      resetLedger();
      $('options').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    });
    return b;
  });
  $('options').replaceChildren(...buttons);
  $('finding').textContent = leader
    ? strategyLabel(leader)+'在前段暫時領先。'+(leader.test.n
      ? '後段 '+leader.test.n+' 筆，扣成本後 '+leader.test.wins+' 筆獲利，平均 '+pct(leader.test.meanPct)+'。'
      : '後段還沒有足夠的結算紀錄。')
    : '沒有策略同時通過前段的筆數、天數與正報酬門檻，暫無領先策略。';
}

function renderStats() {
  $('selected-title').textContent = strategyLabel(selected);
  $('rule').textContent = selected.rule;
  for(const b of $('periods').children) b.setAttribute('aria-pressed',String(b.dataset.period===period));
  const stats = selected[period];
  const sample = node('p','結算 '+stats.n+' 筆・'+stats.days+' 個訊號日','sample');
  if(!stats.n) {
    $('stats').replaceChildren(sample,node('p','這段期間沒有可結算的交易，暫不計算勝率。','fees'));
    return;
  }
  const metrics = node('div',undefined,'numbers');
  function add(label,value,detail,cls) {
    const card = node('div');
    card.append(node('span',label),node('strong',value,cls),node('small',detail));
    metrics.append(card);
  }
  add('扣成本勝率', rate(stats.winPct), stats.wins+' 勝 '+stats.losses+' 負'+(stats.flat?' '+stats.flat+' 平':''));
  add('平均淨報酬', pct(stats.meanPct), '最差 '+pct(stats.worstPct),tone(stats.meanPct));
  add('盤中曾漲過', rate(stats.positiveHighPct), '高於開盤價');
  $('stats').replaceChildren(sample,metrics,
    node('p','隔日收紅率 '+rate(stats.redPct)+'。收紅只要比前一天收盤高，開盤才買仍可能賠錢。','hint'),
    node('p',COST_NOTE,'fees'));
}

function openPanel(title,...content) {
  $('detail-title').textContent = title;
  $('detail-content').replaceChildren(...content);
  $('detail').showModal();
  $('detail').scrollTop=0;
}

function showMethod() {
  openPanel('回測怎麼算？',
    node('p',METHOD_NOTE),
    node('h3','共同條件'),node('p',COMMON_RULE),
    ...report.strategies.map(s=>node('p',strategyLabel(s)+'｜'+s.rule)),
    node('h3','怎麼選出暫時領先？'),
    node('p','將有資料的選股日按時間分成前後兩段，分界隨新增日期移動。前段至少 10 筆、跨 3 個訊號日，且扣成本後平均報酬為正，才比較獲利筆數占比。'),
    node('p',report.splitDate ? report.splitDate+' 起是後段，用來觀察先前選出的策略。' : '還沒有後段資料。'),
    node('h3','怎麼算贏？'),node('p',COST_NOTE),
    node('p','扣成本後賺錢才算贏。平均淨報酬是每筆報酬的平均，沒有把每筆獲利再投入。未交易與待結算都不列入勝率。'),
    node('p','「盤中曾漲過」看當天最高價有沒有高於開盤，不代表能賣在最高點。'),
    node('h3','資料範圍'),node('p',report.start+' 至 '+report.date+'。資料缺漏的日期不推估。初始名單由當時留存的盤後資料重建，並非當時已發送的訊號。'),
    node('p','回測完成時間（台北） '+new Date(report.generatedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})),
    node('p','本頁獨立回測，不更改原有選股排名與進場燈號。'));
}

function showTrade(row) {
  const content=[
    node('p',strategyLabel(selected)+'｜'+row.date+' 選股','date'),
    node('p',row.market==='TWSE'?'上市':'上櫃','hint'),
    node('p',selected.rule)
  ];
  if(row.state==='settled') {
    const block=node('div',undefined,'trade-price');
    block.append(node('span',row.nextDate+' 淨報酬'),node('strong',pct(row.netPct),tone(row.netPct)));
    content.push(block,
      node('p','開盤買 '+cash(row.open)+' → 收盤賣 '+cash(row.exit)),
      node('p','當日最高 '+cash(row.high)+'，未扣成本 '+pct(row.grossPct)+'。'),
      node('p','若比選股日收盤，漲跌幅為 '+pct(row.redChangePct)+'。','hint'));
  } else {
    content.push(node('h3',stateNames[row.state]+(row.nextDate?'・'+row.nextDate:'')),
      node('p',row.reason || '尚無可結算紀錄。'));
  }
  content.push(
    node('h3','基本面｜公司賺不賺錢？'),
    node('p','近 3 月營收年增 '+pct(row.revenue3mYoYPct)+'（截至 '+row.revenueMonth+'）'),
    node('p',row.quarter+' 營業利益率 '+num(row.operatingMarginPct)+'%，年變動 '+num(row.operatingMarginYoyPp,2,true)+' 個百分點。'),
    node('p','基本面資料日 '+row.fundAsOf,'hint'),
    node('h3','籌碼面｜法人買多還是賣多？'),
    node('p','選股日合計 '+lots(row.totalLots)+'，近 5 日合計 '+lots(row.total5Lots)+'。'),
    node('p','外資 '+lots(row.foreignLots)+'、投信 '+lots(row.trustLots)+'、自營商 '+lots(row.dealerLots)+'。'),
    node('p','正數為買超，負數為賣超。','hint'),
    node('h3','技術面｜股價和成交量'),
    node('p','選股日收盤 '+cash(row.close)+'，最低 '+cash(row.low)+'，前 5 日高點 '+cash(row.priorHigh)+'。'),
    node('p','5 日均價 '+cash(row.ma5)+'，20 日均價 '+cash(row.ma20)+'（前一天 '+cash(row.prevMa20)+'）。'),
    node('p','成交量為前 5 日均量的 '+num(row.volumeRatio)+' 倍。'),
    node('h3','模擬成本'),node('p',COST_NOTE,'hint'));
  openPanel(row.name+' '+row.code,...content);
}

function periodRows() {
  return selected.rows.filter(r => period==='stats' || (period==='test'
    ? report.splitDate && r.date>=report.splitDate
    : !report.splitDate || r.date<report.splitDate));
}
function tradeButton(row) {
  const settled=row.state==='settled';
  const cls=settled && row.netPct ? row.netPct>0?' gain':' loss' : '';
  const b=node('button',undefined,'trade'+cls);
  b.type='button';
  b.setAttribute('aria-haspopup','dialog');
  b.append(node('span',row.name+' '+row.code),
    node('strong',settled?pct(row.netPct):stateNames[row.state],settled?tone(row.netPct):'hint'));
  b.addEventListener('click',()=>showTrade(row));
  return b;
}
function dailyRecord(date,items) {
  const card=node('article');
  const nextDate=items.find(r=>r.nextDate)?.nextDate;
  card.append(node('h3',date+' 選股'+(nextDate?' → '+nextDate.slice(5).replace('-','/'):' ')));
  const {n,wins,losses,flat,meanPct}=summarizeTrades(items);
  if(n){
    const p=node('p',wins+' 勝 '+losses+' 負'+(flat?' '+flat+' 平':'')+' · ');
    p.append(node('span','平均 '+pct(meanPct),tone(meanPct)));
    card.append(p);
  }
  const trades=node('div',undefined,'pills');
  trades.append(...items.map(tradeButton));
  card.append(trades);
  return card;
}
function renderLedger() {
  const rows = periodRows(), q=$('search').value.trim().normalize('NFKC').toLowerCase();
  const matches=rows.filter(r=>!q||r.code.includes(q)||r.name.normalize('NFKC').toLowerCase().includes(q));
  $('clear').hidden = !$('search').value;
  const counts={all:matches.length,settled:0,pending:0,skipped:0};
  for(const row of matches) counts[row.state]++;
  for(const b of $('filters').children){
    const value=b.dataset.state;
    b.textContent=(stateNames[value]||'全部')+' '+counts[value];
    b.setAttribute('aria-pressed',String(value===filter));
  }
  const dates = new Map();
  for(const row of matches) {
    if(filter!=='all'&&row.state!==filter)continue;
    if(!dates.has(row.date))dates.set(row.date,[]);
    dates.get(row.date).push(row);
  }
  const days=[...dates.keys()].sort().reverse();
  $('context').textContent = strategyLabel(selected)+'・'+periodNames[period]+(q?'。搜尋只篩選下方紀錄。':'。點股票看三面資料與模擬買賣價。');
  $('days').replaceChildren(...days.slice(0,shown).map(date=>dailyRecord(date,dates.get(date))));
  if(!days.length) $('days').append(node('p',q?'找不到符合的個股，可換策略或期間再查。':'這個分類暫無紀錄。','hint'));
  $('more').hidden=shown>=days.length;
  $('download').disabled=!selected.rows.length;
}
function resetLedger() {
  filter='all';shown=6;
  renderStats();
  renderLedger();
}
function csvCell(x) {
  const raw=String(x??'');
  const value=typeof x==='string'&&/^[\s]*[=+@-]/.test(raw)?"'"+raw:raw;
  return '"'+value.replaceAll('"','""')+'"';
}
function download() {
  const fields={
    date:'選股日',nextDate:'隔日交易日',code:'代號',name:'名稱',market:'市場',
    reason:'未結算原因',close:'選股日收盤',open:'隔日開盤',high:'隔日最高',exit:'隔日收盤',
    grossPct:'未扣成本報酬%',netPct:'扣成本報酬%',redChangePct:'隔日漲跌幅%',
    fundAsOf:'基本面資料日',revenueMonth:'營收月份',revenue3mYoYPct:'近三月營收年增%',
    quarter:'季度',operatingMarginPct:'單季營益率%',operatingMarginYoyPp:'營益率年變動百分點',
    foreignLots:'外資張數',trustLots:'投信張數',dealerLots:'自營商張數',totalLots:'法人合計張數',total5Lots:'法人近五日張數',
    low:'選股日最低',ma5:'五日均價',ma20:'二十日均價',prevMa20:'前一日二十日均價',priorHigh:'前高',volumeRatio:'五日量比'
  };
  const sheet=[['策略','狀態',...Object.values(fields),'模擬成本'],...selected.rows.map(row=>[
    strategyLabel(selected),stateNames[row.state],...Object.keys(fields).map(k=>row[k]),COST_NOTE])];
  const csv=sheet.map(line=>line.map(csvCell).join(',')).join('\r\n');
  const link=node('a');
  link.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  link.download='三面回測-'+strategyLabel(selected)+'-全期-'+report.date+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
function renderReport() {
  const code=params.get('code');
  const symbol=/^\d{4}$/.test(code??'')?code:'';
  leader=report.strategies.find(s=>s.id===report.leaderId);
  selected=report.strategies.find(s=>s.id===params.get('strategy')) ||
    (symbol && report.strategies.find(s=>s.rows.some(r=>r.code===symbol))) ||
    leader || report.strategies[0];
  $('search').value=symbol;
  period=(!leader||!report.splitDate||symbol)?'stats':'test';
  $('missing').hidden=!report.missing.length;
  $('missing').querySelector('summary').textContent=(report.missing.some(r=>r.date===report.date)?'最新交易日尚無完整名單。':'')+report.missing.length+' 個日期未納入，查看原因';
  $('missing').querySelector('ul').replaceChildren(...report.missing.map(r=>node('li',r.date+'｜'+r.reason)));
  renderComparison();resetLedger();
  $('report').hidden=false;
}
async function load() {
  $('refresh').disabled=true;
  $('report').hidden=true;
  $('status').dataset.state='loading';
  $('status').textContent='正在核對回測日期與資料…';
  let lastDate='';
  try{
    report=await loadTriBacktest(async path=>{
      const response=await fetch(new URL(path,location.href),{cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('無法取得回測資料');
      const raw=await response.text();
      if(path.endsWith('data/tri-backtest/latest.json')){
        const date=JSON.parse(raw)?.date;
        if(/^\d{4}-\d{2}-\d{2}$/.test(date))lastDate=date;
      }
      return raw;
    });
    if(!report)throw Error('日期或資料核對失敗');
    renderReport();
    $('status').dataset.state='verified';
    $('status').textContent='資料已核對 '+report.start+' 至 '+report.date;
  }catch{
    $('report').hidden=true;
    $('status').dataset.state='pending';
    $('status').textContent=(lastDate?'回測檔日期 '+lastDate+'。':'')+'尚未完成核對，暫不列出結果。';
  }finally{
    $('refresh').disabled=false;
  }
}
for (const value of ['all','settled','pending','skipped']){
  const b=node('button');
  b.type='button';b.dataset.state=value;
  b.addEventListener('click',()=>{filter=value;shown=6;renderLedger()});
  $('filters').append(b);
}
for(const b of $('periods').children) b.addEventListener('click',()=>{period=b.dataset.period;resetLedger()});
$('detail').addEventListener('click',e=>{
  if(e.target!==$('detail'))return;
  const {left,right,top,bottom}=e.target.getBoundingClientRect();
  if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)e.target.close();
});
$('download').addEventListener('click',download);
$('method').addEventListener('click',showMethod);
$('more').addEventListener('click',()=>{shown+=6;renderLedger()});
$('search').addEventListener('input',()=>{filter='all';shown=6;renderLedger()});
$('clear').addEventListener('click',()=>{$('search').value='';$('search').focus();filter='all';shown=6;renderLedger()});
$('refresh').addEventListener('click',load);
load();
