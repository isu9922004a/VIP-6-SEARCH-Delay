(function (root) {
  'use strict';

  const by = id => document.getElementById(id);
  const runButton = by('dayTradeScanButton');
  if (!runButton) return;

  const title = '隔日做多現股當沖';
  const opening = '開盤後確認券商仍開放先買後賣、量能足夠且價格站穩觸發價。開盤跳過不追價上限或跌破失效價即略過。';
  const percent = value => (value * 100).toFixed(2) + '%';
  const heading = row => row.code + ' ' + row.name + '｜' + row.type;
  const lines = row => [
    heading(row),
    '跌到這裡就不再看好 ' + row.stop + '｜觀察價 ' + row.entry,
    '上方參考價 ' + row.target + '｜不追價上限 ' + row.noChase,
    '扣掉費用後的上漲空間 ' + percent(row.netReward) + '｜淨賺賠比（可能賺的金額 ÷ 風險） ' + row.netRR.toFixed(2) + ' 倍',
    '近 14 天平均波動比例 ' + percent(row.atrPct) + '｜成交量是前五天平均的 ' + row.ratio.toFixed(2) + ' 倍',
    opening,
  ];
  const progress = (message, percent) => {
    by('dayTradeProgressText').textContent = message;
    by('dayTradeProgressBar').style.width = percent + '%';
  };
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  function makeLongScenario() {
    const card = element('details', null, 'rule');
    card.open = true;
    card.dataset.nextdayScenario = 'long';
    card.append(
      element('summary', '📋 明日情境｜盤後規劃，非即時訊號'),
      element('p', '▸ 開高：跳過榜單上的不追價上限，或開盤已貼近上方壓力，就不追。'),
      element('p', '▸ 拉回：先看能不能守住支撐，再等轉強確認。'),
      element('p', '▸ 不做：跌破榜單上的失效價、當沖資格未確認，或資料不足就先觀察；不自動反手。'),
    );
    return card;
  }

  let controller, result, rawResult, identity;
  const exports = [...by('dayTradeResult').querySelectorAll('button[data-nextday-export]')];

  function show(scan) {
    const counts = new Map();
    for (const row of scan.auditRows) {
      if (row.status !== 'CANDIDATE') counts.set(row.reason, (counts.get(row.reason) || 0) + 1);
    }
    root.ShitouSelectionFunnelV940?.native(2, by('dayTradeResult'), scan);
    const candidates = scan.candidates;
    by('dayTradeMeta').textContent = scan.date + '｜已核對 ' + scan.done + '/' + scan.total + ' 檔｜' +
      '候選 ' + candidates.length + '｜日K不足 ' + scan.insufficientHistory + '｜未核驗 ' + scan.unavailable + '｜' + scan.ruleVersion;
    by('dayTradeAudit').replaceChildren(...Array.from(counts, ([reason, count]) => element('p', reason + ' ' + count + ' 檔')));
    const items = candidates.map((row, index) => {
      const content = lines(row);
      const item = element('article', null, 'rule');item.dataset.stockCode=row.code;
      const report = element('button', '查詢完整個股報告', 'copy-btn');
      report.type = 'button';
      report.onclick = () => {
        const input = by('stockInput');
        input.value = row.code;
        input.dispatchEvent(new Event('input', {bubbles: true}));
        by('searchButton').click();
        by('searchButton').scrollIntoView({block: 'center'});
      };
      item.append(element('h3', (index + 1) + '. ' + content[0]), ...content.slice(1).map(line => element('p', line)), report);
      return item;
    });
    const empty = scan.complete ? '全市場沒有符合條件的候選。' : '本輪資料仍有缺漏，無法確認全市場是否有符合條件的候選。';
    by('dayTradeList').replaceChildren(...(items.length ? [makeLongScenario(), ...items] : [element('p', empty)]));
    if (!scan.complete && items.length) by('dayTradeList').prepend(element('p', '資料有缺漏。以下是已核對候選，排序涵蓋本輪可判讀個股。'));
    if (scan.observations?.length) {
      const watch = element('details', null, 'rule');
      watch.id = 'dayTradeObservations';
      watch.append(element('summary', '觀察名單 ' + scan.observations.length + ' 檔（不列正式候選）'));
      watch.append(element('p', '以下已走到最後一關，但沒有符合成本與停損條件的進場計畫。按代號排列，不是推薦順序。'));
      const list = element('ul');
      for (const row of scan.observations) {
        list.append(element('li', row.code + ' ' + row.name + '｜' + row.reason));
      }
      watch.append(list);
      by('dayTradeList').append(watch);
    }
    root.ShitouStockJumpV940?.decorate(2,by('dayTradeResult'),scan);
    const observed=by('dayTradeObservations');
    if(observed){
      const model={date:scan.date,rows:[],watch:scan.observations.map(r=>({...r}))};
      import('./pattern-guide-v948.mjs').then(async guide=>{
        await guide.enrich(model);
        if(!observed.isConnected)return;
        observed.querySelectorAll('li').forEach((li,i)=>{
          const r=model.watch[i];
          li.textContent=r.code+' '+r.name+'｜'+guide.watchText(r);
        });
      }).catch(()=>{ /* retain the original verified explanation */ });
    }
    by('dayTradeResult').style.display = 'block';
    exports.forEach(button => {
      button.disabled = !scan.complete || (button.dataset.nextdayExport !== 'text' && !candidates.length);
    });
  }

  async function run(force = false) {
    if (controller || runButton.disabled) return;
    const others = ['momentumScanButton', 'strongStockScanButton', 'towerRun', 'restaurantRun',
      'structureRun', 'mainForceLifelineRun', 'lowBaseRun', 'macdPlusScanButton'].map(by).filter(Boolean);
    if (others.some(button => button.disabled)) {
      by('dayTradeError').textContent = '其他選股正在執行，請等候完成。';
      return;
    }
    controller = new AbortController();
    const signal = controller.signal;
    runButton.disabled = true;
    by('nextDayRefresh').disabled = true;
    by('dayTradeStopButton').disabled = false;
    runButton.setAttribute('aria-busy', 'true');
    others.forEach(button => { button.disabled = true; });
    exports.forEach(button => { button.disabled = true; });
    by('dayTradeResult').style.display = 'none';
    by('dayTradeError').textContent = '';
    by('dayTradeImageMessage').textContent = '';
    progress('核對盤後行情與官方當沖資格…', 0);

    const readText = async path => {
      const response = await fetch(new URL(path, document.baseURI), {
        cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      });
      if (!response.ok) throw Error('資料尚未發布：' + path + '（HTTP ' + response.status + '）');
      return response.text();
    };
    try {
      const [{readBrowserDayTrade}, {verifyCurrentArchive}, marketText, indexText] = await Promise.all([
        import('./nextday-daytrade-browser-cache.mjs'),
        import('./verified-current-daytrade-market.mjs'),
        readText('data/market/latest.json'),
        readText('data/index/TAIEX.json'),
      ]);
      const market = JSON.parse(marketText);
      const {scannerCalendar}=await import('./calendar-coverage.mjs');
      const now=new Date();
      const expected = root.ShitouMainForceLife97.latestSession(scannerCalendar(JSON.parse(indexText).tradingCalendar,now),now);
      if (!expected || market.tradeDateIso !== expected) throw Error('最近完成交易日行情尚未對齊');
      const release = JSON.parse(await readText('data/nextday-daytrade/latest.json'));
      const current = release.date + '/' + release.rules + '/' + release.contentSha256;
      if (force || current !== identity) {result = null;rawResult=null;}
      const scan = await readBrowserDayTrade({
        market, release, verifyMarket: (s,d)=>verifyCurrentArchive(s,d,{readText}),
        readText, force, signal, cached: rawResult,
      });
      signal.throwIfAborted();
      rawResult = scan.complete ? scan : null;
      identity = rawResult ? current : null;
      const {loadVerifiedLiquidity,filterDaytradeScanLiquidity}=await import('./strategy-liquidity-v957.mjs');
      const verifiedLiquidity=await loadVerifiedLiquidity({date:expected,readText,market});
      const admitted=filterDaytradeScanLiquidity(scan,verifiedLiquidity);
      if(!admitted)throw Error('同日流動性資料尚未核驗，不顯示正式候選');
      result=admitted;
      const closes=new Map(market.rows.map(q=>[q.code,q.close]));
      show({...admitted,candidates:admitted.candidates.map(r=>({...r,close:closes.get(r.code)}))});
      progress('已完成 ' + scan.done + '/' + scan.total + ' 檔核對', 100);
      by('dayTradeResult').scrollIntoView({block: 'start'});
    } catch (error) {
      result = null;
      identity = null;
      const message = signal.aborted ? '已停止，未發布本輪結果。' : error.message;
      by('dayTradeError').textContent = message;
      progress(message, 0);
    } finally {
      controller = null;
      runButton.disabled = false;
      runButton.removeAttribute('aria-busy');
      by('nextDayRefresh').disabled = false;
      by('dayTradeStopButton').disabled = true;
      others.forEach(button => { button.disabled = false; });
    }
  }

  async function exportReport(kind) {
    if (!result?.complete) return;
    const snapshot = result;
    const status = by('dayTradeImageMessage');
    try {
      if (kind === 'text') {
        const text = [title + '｜' + snapshot.date + '｜' + snapshot.ruleVersion,
          '掃描 ' + snapshot.total + ' 檔｜候選 ' + snapshot.candidates.length + ' 檔',
          ...snapshot.candidates.flatMap(row => ['', ...lines(row)]), '', opening].join('\n');
        await navigator.clipboard.writeText(text);
        status.textContent = '已複製文字報告。';
        return;
      }
      const all = kind.includes('all');
      const watermark = kind.includes('marked');
      const rows = all ? snapshot.candidates : snapshot.candidates.slice(0, 8);
      if (!rows.length) return;
      await document.fonts?.ready;
      if (snapshot !== result || controller) return;
      const pages = rows.map((row, index) => root.ShitouKlineAttackReport.page({
        title: title + '｜' + (all ? '完整榜單' : 'TOP 8') + ' ' + (index + 1) + '/' + rows.length,
        date: snapshot.date, watermark, includeChart: false,
        blocks: [{code: row.code, date: snapshot.date, lines: lines(row), data: row}],
      }));
      await root.strongStockShowPagesV47(pages, {
        title: title, date: snapshot.date, prefix: snapshot.ruleVersion + (watermark ? '_浮水印' : ''),
        kind: 'restaurant', note: opening,
      });
    } catch (error) {
      status.textContent = '報告未完成：' + error.message;
    }
  }

  runButton.onclick = () => run();
  by('nextDayRefresh').onclick = () => run(true);
  by('dayTradeStopButton').onclick = () => controller?.abort();
  exports.forEach(button => { button.onclick = () => exportReport(button.dataset.nextdayExport); });
})(globalThis);
