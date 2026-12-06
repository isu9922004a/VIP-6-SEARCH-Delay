const labels = { new: '新購買', add: '加碼', reduce: '減碼', exit: '出清' };
const sections = { new: '新購買清單', exit: '出清清單', add: 'ETF 加碼金額排行（Top 12）', reduce: 'ETF 減碼金額排行（Top 12）' };
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const norm = value => String(value ?? '').normalize('NFKC').trim().toUpperCase();
const validEquity = /^\d{4,6}$/;
const isNegative = kind => kind === 'reduce' || kind === 'exit';
const shares = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 3, signDisplay: 'exceptZero' });
const dollars = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0, signDisplay: 'exceptZero' });
const pendingReasons = {
  missing: '尚未公布完整持股',
  unavailable: '來源暫不可用',
  'source-unavailable': '來源暫不可用',
  'snapshot-missing': '缺少同日或前一交易日持股'
};

export function isReadyFund(fund, snapshot) {
  return fund.status === 'ready' && datePattern.test(snapshot.asOf) && datePattern.test(snapshot.previousDate)
    && snapshot.previousDate < snapshot.asOf && fund.asOf === snapshot.asOf && fund.previousDate === snapshot.previousDate && Array.isArray(fund.changes);
}

export function selectFunds(funds, { category = '', fund = '' } = {}) {
  return funds.filter(item => (!category || item.category === category) && (!fund || item.code === fund));
}

export function aggregateChanges(snapshot, funds, query = '') {
  const term = norm(query);
  const groups = Object.fromEntries(Object.keys(labels).map(kind => [kind, new Map()]));
  for (const fund of funds.filter(item => isReadyFund(item, snapshot))) {
    const fundMatch = norm(fund.code).includes(term);
    for (const change of fund.changes) {
      if (!change || !Object.hasOwn(labels, change.kind) || !validEquity.test(change.code) || !Number.isSafeInteger(change.deltaShares)) continue;
      if (isNegative(change.kind) ? change.deltaShares >= 0 : change.deltaShares <= 0) continue;
      if (!fundMatch && !norm(change.code).includes(term) && !norm(change.name).includes(term)) continue;
      const group = groups[change.kind];
      const entry = group.get(change.code) ?? { code: change.code, name: change.name, deltaShares: 0, estimatedNTD: 0, funds: [] };
      entry.deltaShares += change.deltaShares;
      entry.estimatedNTD = entry.estimatedNTD === null || !Number.isFinite(change.estimatedNTD)
        || Math.sign(change.estimatedNTD) !== Math.sign(change.deltaShares)
        ? null : entry.estimatedNTD + change.estimatedNTD;
      entry.funds.push(fund.code);
      group.set(change.code, entry);
    }
  }
  return Object.fromEntries(Object.entries(groups).map(([kind, rows]) => [kind,
    [...rows.values()].sort((a, b) =>
      (kind === 'add' || kind === 'reduce'
        ? (Number(b.estimatedNTD !== null) - Number(a.estimatedNTD !== null)
          || Math.abs(b.estimatedNTD ?? 0) - Math.abs(a.estimatedNTD ?? 0))
        : 0)
      || Math.abs(b.deltaShares) - Math.abs(a.deltaShares) || a.code.localeCompare(b.code))
  ]));
}

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function safeHttpUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

function renderCoverage(list, funds, snapshot) {
  list.replaceChildren(...funds.map(fund => {
    const ready = isReadyFund(fund, snapshot);
    const formatted = datePattern.test(fund.asOf) && datePattern.test(fund.previousDate)
      ? `｜${fund.previousDate} → ${fund.asOf}` : '';
    const reason = pendingReasons[fund.reason] ?? (typeof fund.reason === 'string' && /[\u3400-\u9fff]/u.test(fund.reason) ? fund.reason : '');
    const li = element('li', `${fund.code} ${fund.name}｜${ready ? '已更新' : reason ? `待核驗：${reason}` : '待核驗'}${formatted}`);
    const href = safeHttpUrl(fund.source?.url);
    if (href) {
      const link = element('a', fund.source.name || '來源');
      link.href = href;
      li.append('｜', link);
    }
    return li;
  }));
}

function renderList(kind, rows, hasReady, selectedKind) {
  const section = element('section', '', 'result');
  const rank = kind === 'add' || kind === 'reduce';
  const tone = isNegative(kind) ? 'down' : 'up';
  section.dataset.kind = kind;
  section.append(element('h2', rank && selectedKind ? `ETF ${labels[kind]}清單` : sections[kind]));
  const priced = rank ? rows.filter(x => x.estimatedNTD !== null) : rows;
  const shown = rank && !selectedKind ? priced.slice(0, 12) : rows;
  if (shown.length > 0) {
    const list = element('ol');
    for (const [index, row] of shown.entries()) {
      const li = element('li');
      const title = element('div');
      const number = rank && row.estimatedNTD !== null ? `${index + 1}. ` : '';
      const link = element('a', `${number}${row.code} ${row.name || ''}`, 'stock-link');
      link.href = `./index.html?stock=${encodeURIComponent(row.code)}`;
      const tags = element('div', '', 'tags');
      tags.append(...row.funds.map(code => element('span', code, 'tag')));
      title.append(link, tags);
      const value = element('div', '', 'value');
      value.append(element('strong', `${shares.format(row.deltaShares / 1000)} 張`, tone),
        element('span', row.estimatedNTD === null ? '金額待核驗' : `估 ${dollars.format(row.estimatedNTD)} 元`, 'summary-note'));
      li.append(title, value);
      list.append(li);
    }
    section.append(list);
  } else {
    section.append(element('p', !hasReady ? '尚無可比對的同日持股資料。' :
      rows.length ? '收盤價待核驗，暫無金額排行。' : '目前沒有符合條件的變動。', 'empty'));
  }
  if (rank && !selectedKind && rows.length > priced.length) {
    section.append(element('p', `${rows.length - priced.length} 檔金額待核驗，未列入排行。`, 'summary-note'));
  }
  return section;
}

function mount(snapshot) {
  const search = document.querySelector('#etf-search');
  const select = document.querySelector('#etf-fund');
  const categoryButtons = [...document.querySelectorAll('#etf-category button')];
  const stats = document.querySelector('#etf-stats');
  const results = document.querySelector('#etf-results');
  const status = document.querySelector('#etf-status');
  const coverage = document.querySelector('#etf-coverage');
  const coverageList = document.querySelector('#etf-coverage-list');
  const filters = { category: '', fund: '', kind: '' };

  function paint() {
    const funds = selectFunds(snapshot.funds, filters);
    const readyCount = funds.filter(fund => isReadyFund(fund, snapshot)).length;
    const dateRange = datePattern.test(snapshot.asOf) && datePattern.test(snapshot.previousDate)
      ? `${snapshot.previousDate} → ${snapshot.asOf} 盤後` : '盤後日期待核驗';
    status.textContent = `${dateRange}｜已更新 ${readyCount}/${funds.length} 檔${readyCount < funds.length ? '，其餘待核驗' : ''}`;
    const grouped = aggregateChanges(snapshot, funds, search.value);
    for (const button of stats.querySelectorAll('button')) {
      button.querySelector('b').textContent = readyCount ? grouped[button.dataset.kind].length : '—';
      button.setAttribute('aria-pressed', String(filters.kind === button.dataset.kind));
      button.disabled = !readyCount;
    }
    renderCoverage(coverageList, funds, snapshot);
    results.replaceChildren(...Object.keys(sections).filter(kind => !filters.kind || kind === filters.kind)
      .map(kind => renderList(kind, grouped[kind], readyCount > 0, filters.kind)));
  }

  function populateSelect() {
    select.replaceChildren(new Option('全部 ETF', ''), ...selectFunds(snapshot.funds, { category: filters.category })
      .map(fund => new Option(`${fund.code} ${fund.name}`, fund.code)));
    select.value = filters.fund;
  }

  for (const [kind, label] of Object.entries(labels)) {
    const button = element('button', '', `stat ${isNegative(kind) ? 'down' : 'up'}`);
    button.type = 'button';
    button.dataset.kind = kind;
    button.append(element('span', label), element('b', '—'));
    button.addEventListener('click', () => { filters.kind = filters.kind === kind ? '' : kind; paint(); });
    stats.append(button);
  }

  for (const button of categoryButtons) {
    button.disabled = false;
    button.addEventListener('click', () => {
      filters.category = button.dataset.category;
      if (!selectFunds(snapshot.funds, filters).length) filters.fund = '';
      for (const sibling of categoryButtons) sibling.setAttribute('aria-pressed', String(sibling === button));
      populateSelect();
      paint();
    });
  }
  select.disabled = false;
  search.disabled = false;
  coverage.hidden = false;
  search.addEventListener('input', paint);
  select.addEventListener('change', () => { filters.fund = select.value; paint(); });
  populateSelect();
  paint();
}

async function main() {
  try {
    const response = await fetch(new URL('./data/etf-holdings/latest.json', import.meta.url));
    if (!response.ok) throw new Error('Snapshot unavailable');
    const snapshot = await response.json();
    if (snapshot?.schema !== 'ETF_HOLDINGS_DIFF_V941' || !Array.isArray(snapshot.funds)
        || !snapshot.funds.length || !snapshot.funds.every(fund => fund && typeof fund.code === 'string' && typeof fund.name === 'string')) {
      throw new Error('Invalid snapshot');
    }
    mount(snapshot);
  } catch {
    document.querySelector('#etf-status').textContent = 'ETF 持股資料暫未發布或讀取失敗。請稍後重整，不會以舊資料代替。';
  }
}

if (typeof document !== 'undefined') void main();
