import {dailyVolume} from './daily-volume-v949.mjs';
import {computeAtrSeries,computeTrailingStopSeries,verifiedWindowAtr} from './atr-risk.mjs';
// Read-only chart for completed daily bars already attached to the active stock report.
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const RANGES = [30, 60, 90, 120];
const moving = { ma5: 5, ma20: 20, ma60: 60, vma5: 5 };
const volumeUnits = { shares: 1, lots: 1000, thousand_shares: 1000, 'thousand-shares': 1000 };
const number = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
const axisVolume = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 });
const ratioFmt = new Intl.NumberFormat('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (value, suffix = '') => finite(value) ? number.format(value) + suffix : '—';
const ratioText = value => finite(value) ? ratioFmt.format(value) + ' 倍' : '—';
const divide = (a, b) => finite(a) && finite(b) && b > 0 ? a / b : null;
const NS = 'http://www.w3.org/2000/svg';
const chartCleanup = new WeakMap();
const chartProgress = new WeakMap();
const chartPriceWindow = new WeakMap();
const chartLifeLineSignal = new WeakMap();

export function setStockChartProgress(host,view) {chartProgress.get(host)?.(view);}
export function setStockChartPriceWindow(host,value) {chartPriceWindow.get(host)?.(value);}
export function setStockChartLifeLineSignal(host,value) {chartLifeLineSignal.get(host)?.(value);}

function avg(rows, i, count, key) {
  if (i < count - 1 || i >= rows.length) return null;
  const values = rows.slice(i + 1 - count, i + 1).map(row => row[key]);
  return values.every(finite) ? values.reduce((sum, value) => sum + value, 0) / count : null;
}

function calendarCheck(calendar) {
  const sessions = calendar?.verified === true && Array.isArray(calendar.dates) ? calendar.dates : null;
  const positions = sessions ? new Map(sessions.map((value, index) => [value, index])) : null;
  return (rows, i, len = 2) => {
    if (i < len - 1) return false;
    if (!positions) return true;
    const first = rows[i + 1 - len].date, end = rows[i].date;
    if (first < calendar.start || end > calendar.end) return false;
    return rows.slice(i + 1 - len, i + 1).every((row, offset) =>
      positions.has(first) && positions.get(row.date) === positions.get(first) + offset);
  };
}

// priceWindow comes from the manifest-bound stockConclusion(). The selected
// chart can have a different source, so compare every candle before use.
export function buildStockChartModel(report, priceWindow) {
  const fail = reason => ({ ok: false, reason, rows: [] });
  const code = String(report?.stock || report?.code || '');
  const market = report?.market;
  const dates = [report?.closeDate, report?.marketDate, report?.dataDate].filter(x => x != null && x !== '');
  const date = dates[0];
  const meta = report?.dailySeriesMeta;
  const b = report?.dailyBasisV2;
  const c = report?.dataContract;
  const archive = report?.officialArchiveEvidence;
  const isSharedDaily = b?.profile === 'DAILY_ONLY' && b.date === date && b.snapshotVerified === true;
  const isContractDaily = c?.schemaVersion === 'shitou-daily-contract-v1' && c.closeDate === date &&
    c.stock === code && c.market === market && c.completed === true && c.onlyCompletedBars === true &&
    c.sourceMode === 'DAILY_ONLY';
  const isArchiveDaily = archive?.schema === 'OFFICIAL_RESEARCH_ARCHIVE_V1' && archive.stock === code &&
    archive.market === market && archive.date === date && meta?.mode === 'DAILY_ONLY';
  if (!/^\d{4,6}$/.test(code) || (report.stock && report.code && String(report.stock) !== String(report.code)) ||
      !['TWSE', 'TPEX'].includes(market) || !dates.length || dates.some(d => !isoDate(d) || d !== date)) {
    return fail('個股身分或行情日期尚未核對');
  }
  if (report.completed !== true || report.isComplete === false || report.suspended === true ||
      meta?.onlyCompletedBars !== true || !(isSharedDaily || isContractDaily || isArchiveDaily)) {
    return fail('尚未取得已核對的盤後日 K');
  }
  if (report.corporateActionUnresolved || report.priceAdjustmentConsistent === false ||
      report.researchEvidence?.priceBasis?.status === 'CONFLICT') {
    return fail('日 K 價格口徑不一致，暫不繪圖');
  }
  const raw = report.canonicalBars?.length ? report.canonicalBars : report.dailySeries;
  if (!Array.isArray(raw) || !raw.length || raw.at(-1)?.date !== date ||
      (meta.lastDate && meta.lastDate !== date) ||
      (meta.returnedBars != null && meta.returnedBars !== raw.length) ||
      (isSharedDaily && b.bars != null && b.bars !== raw.length) ||
      (!isSharedDaily && isContractDaily && c.historyBarCount !== raw.length) ||
      !finite(report.close) || !finite(raw.at(-1)?.close) ||
      Math.abs(raw.at(-1).close - report.close) > Math.max(.02, report.close * .0001)) {
    return fail('日 K 根數、最後交易日或收盤價不符');
  }
  if (raw.some((row, i) => !row || !isoDate(row.date) || row.date > date ||
      (i > 0 && row.date <= raw[i - 1].date) || row.completed === false || row.isComplete === false ||
      (row.stock != null && String(row.stock) !== code) || (row.code != null && String(row.code) !== code) ||
      (row.market && row.market !== market) ||
      [row.open, row.high, row.low, row.close].some(n => !finite(n) || n <= 0) ||
      row.high < Math.max(row.open, row.close) || row.low > Math.min(row.open, row.close))) {
    return fail('日 K 順序、價格或標的資料不一致');
  }

  // Canonical price conflicts must not be presented. Volume can be unavailable
  // independently of price; never fill it with zero or copy the market snapshot.
  const paired = report.dailySeries?.length && raw !== report.dailySeries ? report.dailySeries : null;
  if (paired && (paired.length !== raw.length || raw.some((row, i) =>
      ['date', 'open', 'high', 'low', 'close'].some(key => row[key] !== paired[i]?.[key])))) {
    return fail('日 K 來源價格不一致，暫不繪圖');
  }
  const units = [report.volumeUnit, meta.volumeUnit,
    isSharedDaily ? b.sourceVolumeUnit : isContractDaily ? c.volumeUnit : null].filter(Boolean);
  const multiplier = units.length && units.every(u => volumeUnits[u] && volumeUnits[u] === volumeUnits[units[0]]) ?
    volumeUnits[units[0]] : null;
  const trustworthyVolume = !!multiplier && !(isSharedDaily && (b.latestVolumeReconciled !== true || b.sourceVolumeWarning === true)) &&
    !(paired && raw.some((row, i) => row.volume !== paired[i]?.volume));

  // Keep gaps visible by stopping any continuous-volume comparison at a missing
  // session when the already-loaded official calendar covers the window.
  const contiguous = calendarCheck(report.tradingCalendar);
  const tail = raw.slice(-26);
  const aligned = priceWindow?.code === code && priceWindow.date === date && priceWindow.record?.market === market &&
    priceWindow.bars?.length === 26 && contiguous(tail, tail.length - 1, 26) &&
    tail.every((bar, i) => ['date','open','high','low','close'].every(key => bar[key] === priceWindow.bars[i]?.[key])) &&
    !report.corporateActions?.some(action => !action?.date || action.date >= tail[0].date && action.date <= date);
  const atr = aligned ? verifiedWindowAtr(tail, priceWindow.record) : null;
  const series = atr ? computeAtrSeries(tail, 14, contiguous) : [];
  const rows = raw.map(row => ({
    date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
    volume: trustworthyVolume && finite(row.volume) && row.volume >= 0 &&
      Number.isSafeInteger(row.volume * multiplier) ? row.volume * multiplier : null,
  })).map((row, i, bars) => ({
    atr14: atr && contiguous(bars, i, 15) ? series[i - (bars.length - tail.length)] ?? null : null,
    ...row, ...Object.fromEntries(Object.entries(moving).map(([key, length]) => [
      key, contiguous(bars, i, length) ? avg(bars, i, length, key === 'vma5' ? 'volume' : 'close') : null,
    ])),
  }));
  const i = rows.length - 1, today = rows[i].volume;
  const yesterday = contiguous(rows, i, 2) ? rows[i - 1].volume : null;
  const prior5 = contiguous(rows, i, 6) ? avg(rows, i - 1, 5, 'volume') : null;
  return {
    ok: true, code, market, date, close: rows.at(-1).close, rows,
    source: meta.source || c?.source || market + ' 已核對日線',
    volumeAvailable: rows.some(row => row.volume != null),
    stats: { today, yesterday, prior5, vsPrevious: divide(today, yesterday), vsPrior5: divide(today, prior5), atr },
  };
}

const plotColors = { ma5: '#fac86e', ma20: '#71c9fb', ma60: '#c6a1ff', vma5: '#fac86e' };
const svgNode = (doc, kind, attrs = {}, value) => {
  const node = doc.createElementNS(NS, kind);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
  if (value != null) node.textContent = value;
  return node;
};

function renderPlot(doc, svg, rows, width, focusIndex, selection, levels, trailing, signal) {
  const W = Math.max(260, Math.min(960, width)), inset = 9, right = 63;
  const hasVolume = rows.some(row => row.volume != null);
  const H = hasVolume ? 290 : 227, y0 = 9, priceBottom = 173, vTop = 193, vBottom = hasVolume ? 262 : 202, end = W - right;
  const xStep = (end - inset) / rows.length;
  const xp = i => inset + xStep * (i + .5);
  const priceValues = rows.flatMap(bar => [bar.low, bar.high, bar.ma5, bar.ma20, bar.ma60]).filter(finite);
  for (const point of trailing) if (point) priceValues.push(point.stop);
  const rawLo = Math.min(...priceValues), rawHi = Math.max(...priceValues);
  const pad = Math.max((rawHi - rawLo) * .07, rawHi * .006);
  const hi = rawHi + pad, lo = rawLo - pad;
  const yp = value => y0 + (hi - value) / (hi - lo) * (priceBottom - y0);
  const volumeMax = Math.max(1, ...rows.flatMap(bar => [bar.volume, bar.vma5]).filter(finite));
  const vp = value => vBottom - value / volumeMax * (vBottom - vTop);
  const draw = (name, attrs, value) => svg.appendChild(svgNode(doc, name, attrs, value));
  const label = (x, y, value, position = 'start') => draw('text', { x, y, 'text-anchor': position }, value);

  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  for (let j = 0; j <= 4; j++) {
    const value = hi - (hi - lo) * j / 4, y = yp(value);
    draw('line', { x1: inset, x2: end, y1: y, y2: y, class: 'stock939-grid-line' });
    label(end + 4, y + 4, number.format(value));
  }
  if (hasVolume) for (const [ratio, y] of [[1, vTop], [0, vBottom]]) {
    draw('line', { x1: inset, x2: end, y1: y, y2: y, class: 'stock939-grid-line' });
    label(end + 4, y + 4, ratio ? (volumeMax >= 10000 ? axisVolume.format(volumeMax / 10000) + '萬' : axisVolume.format(volumeMax)) : '0');
  }
  const marks = [...new Set([0, Math.floor((rows.length - 1) / 2), rows.length - 1])];
  for (const [j, i] of marks.entries()) label(j === 0 ? inset : j === marks.length - 1 ? end : xp(i),
    H - 8, rows[i].date.slice(5).replace('-', '/'), j === 0 ? 'start' : j === marks.length - 1 ? 'end' : 'middle');
  const bodyWidth = Math.max(1.1, Math.min(9, xStep * .62));

  for (const [i, bar] of rows.entries()) {
    const x = xp(i), color = bar.close > bar.open ? 'up' : bar.close < bar.open ? 'down' : 'flat';
    draw('line', { x1: x, x2: x, y1: yp(bar.high), y2: yp(bar.low), class: 'stock939-' + color });
    draw('rect', { x: x - bodyWidth / 2, y: Math.min(yp(bar.open), yp(bar.close)), width: bodyWidth,
      height: Math.max(1.3, Math.abs(yp(bar.open) - yp(bar.close))), class: 'stock939-' + color,
      'data-kbar': bar.date });
    if (bar.volume != null) draw('rect', { x: x - bodyWidth / 2, y: vp(bar.volume), width: bodyWidth,
      height: vBottom - vp(bar.volume), class: 'stock939-vol stock939-' + color, 'data-vbar': bar.date });
  }
  for (const [key, color] of Object.entries(plotColors)) {
    const path = [];
    let drawing = false;
    for (const [i, row] of rows.entries()) {
      if (!finite(row[key])) { drawing = false; continue; }
      path.push((drawing ? 'L' : 'M') + xp(i).toFixed(2) + ',' + (key === 'vma5' ? vp(row[key]) : yp(row[key])).toFixed(2));
      drawing = true;
    }
    if (path.length) draw('path', { d: path.join(' '), stroke: color, class: 'stock939-ma', 'data-line': key });
  }
  if (trailing.length) {
    const path = [];
    for (const [i, point] of trailing.entries()) {
      if (!point) continue;
      const x = xp(i).toFixed(2), y = yp(point.stop).toFixed(2);
      path.push(trailing[i - 1] ? `H${x} V${y}` : `M${x},${y}`);
    }
    if (path.length) draw('path', { d: path.join(' '), class: 'stock939-trailing', 'data-line': 'atr-trailing' });
  }
  for (const item of levels) {
    if (item.price < lo || item.price > hi) continue;
    const y=yp(item.price), index=rows.findIndex(row=>row.date===item.date);
    draw('line',{x1:inset,x2:end,y1:y,y2:y,stroke:item.color,class:'stock939-confirmation-level','data-pattern-level':item.id});
    if(index>=0)draw('circle',{cx:xp(index),cy:y,r:4,fill:item.color,class:'stock939-confirmation-point','data-pattern-date':item.date});
  }
  if(signal?.marker){
    const i=rows.findIndex(row=>row.date===signal.date);
    if(i>=0){
      const x=xp(i),y=yp(rows[i].close),color={LONG:'#b82539',WAIT:'#8a5900',SHORT:'#176c44'}[signal.state];
      const tagX=Math.max(inset,Math.min(end-72,x-36)),tagY=Math.max(y0,Math.min(priceBottom-23,y-32));
      const a={'data-lifeline-marker-date':signal.date};
      draw('line',{x1:x,y1:y,x2:tagX+36,y2:tagY+18,stroke:color,'stroke-width':2});
      draw('circle',{cx:x,cy:y,r:4.5,fill:'#fff',stroke:color,'stroke-width':2,...a});
      draw('rect',{x:tagX,y:tagY,width:72,height:18,rx:3,fill:color,stroke:'#fff','stroke-width':.6,...a});
      const text=draw('text',{x:tagX+36,y:tagY+12,'text-anchor':'middle',class:'stock939-lifeline-tag',...a},signal.label);
      text.style.fill='#fff';
    }
  }
  if (!hasVolume) label((inset + end) / 2, vTop + 4, '成交量尚未核對', 'middle');
  const cursor = draw('line', { y1: y0, y2: vBottom, class: 'stock939-cursor' });
  const setCursor = i => {
    cursor.setAttribute('x1', xp(i));
    cursor.setAttribute('x2', xp(i));
  };
  setCursor(focusIndex);
  const pointer = event => {
    const markerDate=event.target?.getAttribute?.('data-lifeline-marker-date');
    if(markerDate){selection(rows.findIndex(row=>row.date===markerDate));return;}
    const screen = svg.getScreenCTM();
    if (!screen) return;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const x = point.matrixTransform(screen.inverse()).x;
    selection(Math.max(0, Math.min(rows.length - 1, Math.floor((x - inset) / xStep))));
  };
  return { setCursor, pointer };
}

export function mountStockChart(host, report, priceWindow = null) {
  if (!host?.ownerDocument) return null;
  chartCleanup.get(host)?.();
  chartCleanup.delete(host);chartProgress.delete(host);chartPriceWindow.delete(host);chartLifeLineSignal.delete(host);
  const doc = host.ownerDocument;
  const el = (tag, value, className) => {
    const node = doc.createElement(tag);
    if (value != null) node.textContent = value;
    if (className) node.className = className;
    return node;
  };
  let model = buildStockChartModel(report, priceWindow);
  // Keep only the technical abbreviation out of the site's automatic glossary.
  function atrLabel(node, text) {
    const [prefix, suffix] = text.split('ATR');
    const abbr = el('abbr', 'ATR', 'research-inline');
    abbr.title = '平均真實波幅';
    node.replaceChildren(prefix, abbr, suffix);
    return node;
  }
  const section = el('section', null, 'stock939-chart');
  section.dataset.stock939Chart = model.ok ? 'ready' : 'missing';
  section.append(el('h3', '日 K 線與成交量能'));
  if (!model.ok) {
    section.append(el('p', model.reason, 'stock939-chart-note'));
    host.replaceChildren(section);
    return null;
  }
  section.dataset.asOf = model.date;
  section.dataset.code = model.code;
  const info = el('p', null, 'stock939-chart-note');
  const tabs = el('div', null, 'stock939-range');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', '日 K 圖區間');
  const controls = el('div', null, 'stock939-controls');
  const stops = el('div', null, 'stock939-range stock939-stops');
  stops.setAttribute('role', 'group');
  stops.setAttribute('aria-label', '移動防守線（只上不下）');
  stops.append(el('span','移動防守線'));
  const signalButton=el('button','生命線多空提示：開');
  signalButton.type='button';signalButton.setAttribute('aria-pressed','true');
  signalButton.className='stock939-lifeline-toggle';
  const lifeNotice=el('p','生命線多空提示｜正在核對同日資料…','stock939-lifeline-notice research-inline');
  lifeNotice.setAttribute('aria-live','polite');
  controls.append(tabs, stops, signalButton);
  const chartWrap = el('div', null, 'stock939-plot');
  chartWrap.tabIndex = 0;
  chartWrap.setAttribute('role', 'group');
  chartWrap.setAttribute('aria-label', '盤後日 K 圖；左右方向鍵逐日，Home 到第一日，End 到最新日');
  const svg = svgNode(doc, 'svg', { 'aria-hidden': 'true', focusable: 'false' });
  chartWrap.append(svg);
  const legend = el('ul', null, 'stock939-legend');
  for (const [text, key] of [['MA5', 'ma5'], ['MA20', 'ma20'], ['MA60', 'ma60'], ['5 日均量', 'vma5']]) {
    const item = el('li', text);
    item.style.setProperty('--stock939-key', plotColors[key]);
    legend.append(item);
  }
  const stopLegend = el('li', null, 'stock939-stop-legend');
  const detail = el('p', null, 'stock939-bar-detail');
  detail.setAttribute('aria-live', 'polite');
  const stats = el('dl', null, 'stock939-vol-stats');
  for (const [label, value, key] of [
    ['量能比（今÷昨）', ratioText(model.stats.vsPrevious), 'vsPrevious'],
    ['單日總成交量', dailyVolume(model.stats.today,true), 'today'],
    ['昨日成交量', dailyVolume(model.stats.yesterday,true), 'yesterday'],
    ['近 5 日均量比', ratioText(model.stats.vsPrior5), 'vsPrior5'],
  ]) {
    const row = el('div');
    row.dataset.volumeMetric = key;
    row.append(el('dt', label), el('dd', value));
    stats.append(row);
  }
  const progressLegend=el('ul',null,'stock939-confirmation-legend');
  progressLegend.setAttribute('aria-label','已核對的型態關卡');
  progressLegend.hidden=true;
  let range = 30, focusIndex, displayed, plot, renderedWidth, previousProgress, levels=[];
  const metric = el('div'), value = el('dd');
  metric.dataset.atrMetric = 'atr14';
  metric.append(atrLabel(el('dt'), '日均波動 ATR(14)'), value);
  stats.append(metric);
  let multiple = 0, trailing = [],signal=null,showSignal=true;
  function boundSignal(){
    if(!signal||signal.code!==model.code||signal.market!==model.market||signal.date!==model.date||signal.close!==model.close)return null;
    if(!signal.marker)return signal;
    if(priceWindow?.record?.state!=='ALIGNED'||priceWindow.record.sameVolume!==true||
      priceWindow.code!==model.code||priceWindow.date!==model.date||priceWindow.record.market!==model.market||
      !Array.isArray(priceWindow.bars)||priceWindow.bars.length!==26||
      !model.rows.slice(-26).every((b,i)=>['date','open','high','low','close','volume'].every(k=>b[k]===priceWindow.bars[i]?.[k])))return null;
    return signal;
  }
  signalButton.addEventListener('click',()=>{showSignal=!showSignal;render();});
  chartLifeLineSignal.set(host,value=>{signal=value;render();});
  const isContiguous = calendarCheck(report.tradingCalendar);
  const stopButtons = [0, 2, 3].map(n => {
    const button = n ? atrLabel(el('button'), n + '×ATR') : el('button', '關');
    button.type = 'button';
    button.dataset.atrMultiplier = n;
    button.addEventListener('click', () => { multiple = n; render(); });
    return button;
  });
  stops.append(...stopButtons);
  function updateAtr() {
    const {atr} = model.stats;
    multiple = 0;
    value.textContent = atr ? `${atr.atr14.toFixed(2)} 元（${atr.atrPct.toFixed(1)}%・${atr.label}）` : '—';
    stops.title = atr ? '僅採用最近 26 個已核對交易日' : '尚無可用的 26 日核對資料';
    for (const button of stopButtons) button.disabled = !atr && button.dataset.atrMultiplier !== '0';
  }
  chartPriceWindow.set(host, next => {
    if (priceWindow === next) return;
    priceWindow = next;
    const updated = buildStockChartModel(report, next);
    if (!updated.ok) return;
    model = updated;
    updateAtr();
    render();
  });
  const tone={'prior-low':'#53e0a7','prior-ma':'#70c9ff','prior-high':'#ffce75','swing-high':'#d1b4ff',breakout:'#ffce75'};
  function setProgress(view){
    if(view===previousProgress)return;
    previousProgress=view;levels=[];
    if(view?.code===model.code&&view.market===model.market&&view.date===model.date&&view.close===model.close&&Array.isArray(view.levels)){
      levels=view.levels.filter(item=>Object.hasOwn(tone,item?.id)&&Number.isFinite(item.price)&&item.price>0).map(item=>{
        const bar=model.rows.find(row=>row.date===item.date&&row.date<=model.date);
        const matches=bar&&(item.id==='prior-low'?bar.low===item.price:
          ['prior-high','swing-high'].includes(item.id)?bar.high===item.price:
          item.id==='breakout'?false:true);
        return {...item,date:matches?item.date:null,color:tone[item.id]};
      });
    }
    progressLegend.hidden=!levels.length;
    progressLegend.replaceChildren(...levels.map(item=>{
      const li=el('li');li.style.setProperty('--stock939-confirmation-color',item.color);
      const label=item.label+' '+fmt(item.price,' 元');
      if(item.date){
        const button=el('button',item.date.slice(5)+'｜'+label);
        button.type='button';button.addEventListener('click',()=>{
          const i=model.rows.findIndex(row=>row.date===item.date);
          const required=model.rows.length-i;
          if(required>range){range=RANGES.find(r=>r>=required)||RANGES.at(-1);render(true);}
          select(displayed.findIndex(row=>row.date===item.date));
        });
        li.append(button);
      }else li.append(el('span',label));
      return li;
    }));
    render();
  }
  const viewport = doc.defaultView;
  const buttons = RANGES.map(value => {
    const button = el('button', value + '日');
    button.type = 'button';
    button.dataset.range = value;
    button.addEventListener('click', () => { range = value; render(true); });
    return button;
  });
  tabs.append(...buttons);
  function select(index) {
    if (index < 0 || index >= displayed.length) return;
    focusIndex = index;
    const row = displayed[index];
    detail.replaceChildren(el('strong', row.date), ...[
      ['開', row.open], ['高', row.high], ['低', row.low], ['收', row.close], ['量', row.volume],
    ].map(([name, value]) => el('span', name + ' ' + fmt(value, name === '量' ? ' 股' : ''))));
    if (multiple) {
      const point = trailing[index];
      detail.append(el('span', '移動防守 ' + (point ? point.stop.toFixed(2) : '—') +
        (point?.broken ? '（收盤跌破）' : ''), 'stock939-stop-detail'));
    }
    const selectedSignal=showSignal?boundSignal():null;
    if(selectedSignal?.marker&&row.date===selectedSignal.date)
      detail.append(el('span',selectedSignal.label+'：'+selectedSignal.reason,'stock939-lifeline-detail research-inline'));
    plot?.setCursor(index);
  }
  function render(reset = false) {
    displayed = model.rows.slice(-range);
    if (reset || focusIndex == null) focusIndex = displayed.length - 1;
    section.dataset.displayedBars = displayed.length;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.range) === range)));
    stopButtons.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.atrMultiplier) === multiple)));
    trailing = [];
    if (multiple && model.stats.atr) {
      // Start at the first displayed verified session. Never warm up with
      // older, unverified candles even when the user selects 120 days.
      const verified = displayed.slice(-26);
      trailing = Array(displayed.length - verified.length).fill(null).concat(
        computeTrailingStopSeries(verified, { multiplier: multiple, isContiguous }));
      atrLabel(stopLegend, `移動防守 ${multiple}×ATR（近 26 日核對，前 14 日暖身）`);
      legend.append(stopLegend);
    } else stopLegend.remove();
    info.textContent = model.date + ' 盤後｜' + (displayed.length < range ?
      `僅有 ${displayed.length} / ${range} 根已核對日 K` : `最近 ${displayed.length} 個交易日`);
    renderedWidth = chartWrap.clientWidth || 640;
    const displayedSignal=showSignal?boundSignal():null;
    signalButton.setAttribute('aria-pressed',String(showSignal));
    signalButton.textContent='生命線多空提示：'+(showSignal?'開':'關');
    lifeNotice.hidden=!showSignal;
    lifeNotice.dataset.lifeLineState=displayedSignal?.state??'PENDING';
    lifeNotice.textContent='生命線多空提示｜'+(displayedSignal?displayedSignal.label+'：'+displayedSignal.reason:'同日資料待核對，暫不標記多空。')+
      ' 僅標示最新已核對日，不回填未經核對的歷史買賣訊號。';
    plot = renderPlot(doc, svg, displayed, renderedWidth, focusIndex, select, levels, trailing, displayedSignal);
    select(focusIndex);
  }
  chartWrap.addEventListener('keydown', event => {
    const index = { ArrowLeft: focusIndex - 1, ArrowRight: focusIndex + 1, Home: 0, End: (displayed?.length || 1) - 1 }[event.key];
    if (index == null) return;
    event.preventDefault();
    select(index);
  });
  svg.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') plot?.pointer(event); });
  svg.addEventListener('click', event => plot?.pointer(event));
  section.append(info, controls, legend, chartWrap, progressLegend, detail, lifeNotice, stats, atrLabel(el('p', null, 'stock939-chart-note'),
    '1 張等於 1,000 股。近 5 日均量比以今日除以前 5 個交易日均量（不含今日）。' +
      'ATR 移動防守線為只上不下之波動參考，非買賣訊號；跨除權息未還原區間可能影響數值。來源：' +
      (model.source === 'Verified official exchange daily archive' ? '交易所官方盤後封存' : model.source)));
  host.replaceChildren(section);
  updateAtr();render(true);chartProgress.set(host,setProgress);
  // Drawing must not be tied to element resize delivery in WebKit: changing
  // the SVG can change its containing height. Only redraw for a new width.
  if (viewport?.requestAnimationFrame) {
    let frame = 0;
    const resize = () => {
      frame = 0;
      const width = chartWrap.clientWidth;
      if (section.isConnected && width > 0 && width !== renderedWidth) render();
    };
    const schedule = () => { if (!frame) frame = viewport.requestAnimationFrame(resize); };
    viewport.addEventListener('resize', schedule, {passive:true});
    host.addEventListener('shitou:stock-chart-layout', schedule);
    chartCleanup.set(host, () => {
      viewport.removeEventListener('resize', schedule);
      host.removeEventListener('shitou:stock-chart-layout', schedule);
      if (frame) viewport.cancelAnimationFrame(frame);
    });
  }
  return section;
}
