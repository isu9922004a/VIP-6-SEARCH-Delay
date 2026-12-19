import {dailyVolume} from './daily-volume-v949.mjs';
// Read-only chart for completed daily bars already attached to the active stock report.
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const RANGES = [30, 60, 120];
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

export function setStockChartProgress(host,view) {chartProgress.get(host)?.(view);}

function avg(rows, i, count, key) {
  if (i < count - 1 || i >= rows.length) return null;
  const values = rows.slice(i + 1 - count, i + 1).map(row => row[key]);
  return values.every(finite) ? values.reduce((sum, value) => sum + value, 0) / count : null;
}

export function buildStockChartModel(report) {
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
  const calendar = report.tradingCalendar;
  const sessions = calendar?.verified === true && Array.isArray(calendar.dates) ? calendar.dates : null;
  const positions = sessions ? new Map(sessions.map((value, index) => [value, index])) : null;
  const contiguous = (rows, i, len) => {
    if (i < len - 1) return false;
    if (!positions) return true;
    const first = rows[i + 1 - len].date, end = rows[i].date;
    if (first < calendar.start || end > calendar.end) return false;
    return rows.slice(i + 1 - len, i + 1).every((row, offset) =>
      positions.has(first) && positions.get(row.date) === positions.get(first) + offset);
  };
  const rows = raw.map(row => ({
    date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
    volume: trustworthyVolume && finite(row.volume) && row.volume >= 0 &&
      Number.isSafeInteger(row.volume * multiplier) ? row.volume * multiplier : null,
  })).map((row, i, bars) => ({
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
    stats: { today, yesterday, prior5, vsPrevious: divide(today, yesterday), vsPrior5: divide(today, prior5) },
  };
}

const plotColors = { ma5: '#fac86e', ma20: '#71c9fb', ma60: '#c6a1ff', vma5: '#fac86e' };
const svgNode = (doc, kind, attrs = {}, value) => {
  const node = doc.createElementNS(NS, kind);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
  if (value != null) node.textContent = value;
  return node;
};

function renderPlot(doc, svg, rows, width, focusIndex, selection, levels) {
  const W = Math.max(260, Math.min(960, width)), inset = 9, right = 63;
  const hasVolume = rows.some(row => row.volume != null);
  const H = hasVolume ? 290 : 227, y0 = 9, priceBottom = 173, vTop = 193, vBottom = hasVolume ? 262 : 202, end = W - right;
  const xStep = (end - inset) / rows.length;
  const xp = i => inset + xStep * (i + .5);
  const priceValues = rows.flatMap(bar => [bar.low, bar.high, bar.ma5, bar.ma20, bar.ma60]).filter(finite);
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
  for (const item of levels) {
    if (item.price < lo || item.price > hi) continue;
    const y=yp(item.price), index=rows.findIndex(row=>row.date===item.date);
    draw('line',{x1:inset,x2:end,y1:y,y2:y,stroke:item.color,class:'stock939-confirmation-level','data-pattern-level':item.id});
    if(index>=0)draw('circle',{cx:xp(index),cy:y,r:4,fill:item.color,class:'stock939-confirmation-point','data-pattern-date':item.date});
  }
  if (!hasVolume) label((inset + end) / 2, vTop + 4, '成交量尚未核對', 'middle');
  const cursor = draw('line', { y1: y0, y2: vBottom, class: 'stock939-cursor' });
  const setCursor = i => {
    cursor.setAttribute('x1', xp(i));
    cursor.setAttribute('x2', xp(i));
  };
  setCursor(focusIndex);
  const pointer = event => {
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

export function mountStockChart(host, report) {
  if (!host?.ownerDocument) return null;
  chartCleanup.get(host)?.();
  chartCleanup.delete(host);chartProgress.delete(host);
  const doc = host.ownerDocument;
  const el = (tag, value, className) => {
    const node = doc.createElement(tag);
    if (value != null) node.textContent = value;
    if (className) node.className = className;
    return node;
  };
  const model = buildStockChartModel(report);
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
    plot?.setCursor(index);
  }
  function render(reset = false) {
    displayed = model.rows.slice(-range);
    if (reset || focusIndex == null) focusIndex = displayed.length - 1;
    section.dataset.displayedBars = displayed.length;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.range) === range)));
    info.textContent = model.date + ' 盤後｜' + (displayed.length < range ?
      `僅有 ${displayed.length} / ${range} 根已核對日 K` : `最近 ${displayed.length} 個交易日`);
    renderedWidth = chartWrap.clientWidth || 640;
    plot = renderPlot(doc, svg, displayed, renderedWidth, focusIndex, select, levels);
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
  section.append(info, tabs, legend, chartWrap, progressLegend, detail, stats, el('p',
    '1 張等於 1,000 股。近 5 日均量比以今日除以前 5 個交易日均量（不含今日）。來源：' +
      (model.source === 'Verified official exchange daily archive' ? '交易所官方盤後封存' : model.source),
    'stock939-chart-note'));
  host.replaceChildren(section);
  render(true);chartProgress.set(host,setProgress);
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
