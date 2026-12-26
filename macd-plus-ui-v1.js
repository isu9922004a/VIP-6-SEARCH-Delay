/* 強化 MACD+ 前端掃描、渲染與純圖片報告匯出模組 */
(function (root) {
  'use strict';
  const doc = root.document;
  if (!doc) return;

  const state = {
    running: false,
    abortRequested: false,
    lastReport: null,
  };

  const $ = (id) => doc.getElementById(id);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const REJECT_LABELS = {
    EXCLUDED_INDUSTRY: '排除生技醫療、金融保險及建材營造',
    NON_COMMON_PRODUCT: '非一般普通股',
    PRODUCT_UNVERIFIED: '官方普通股身分未核實',
    DATA_UNAVAILABLE: '新版日 K、來源日期或價量待核實',
    FULL_DELIVERY: '全額交割 / 變更交易',
    ETF_EXCLUDED: 'ETF 商品',
    CAPITAL_UNAVAILABLE: '官方實收資本額缺漏或為 0',
    CAPITAL_OVER_LIMIT: '官方實收資本額 ≥ 50 億元',
    VOLUME_UNAVAILABLE: '成交量缺漏',
    VOLUME_OUT_OF_RANGE: '成交量不在 2,000～10,000 張',
    CALENDAR_UNAVAILABLE: '市場交易日曆未備妥',
    INSUFFICIENT_BARS: '有效日 K 數不足（標準 < 100 根或新掛牌未滿 50 根完整核對）',
    MISSING_RECENT_MARKET_SESSION: '最近兩個市場交易日缺收盤（不補價）',
    MISSING_RESEARCH_HISTORY: '官方歷史日 K 檔尚未就緒',
    MACD_UNAVAILABLE: 'MACD(12,26,9) 無法計算',
    NO_FRESH_GOLDEN_CROSS: '非最新交易日剛黃金交叉',
  };

  async function fetchJsonNoStore(relPath) {
    const res = await fetch(`${relPath}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`無法載入 ${relPath}（HTTP ${res.status}）`);
    return res.json();
  }

  function setProgress(pct, text) {
    const bar = $('macdPlusProgressBar');
    const txt = $('macdPlusProgressText');
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (txt && text !== undefined) txt.textContent = text;
  }

  function showError(msg) {
    const err = $('macdPlusError');
    if (!err) return;
    if (!msg) {
      err.style.display = 'none';
      err.textContent = '';
    } else {
      err.style.display = 'block';
      err.textContent = msg;
    }
  }

  function jumpToStock(code) {
    const input = $('stockInput');
    if (input) input.value = String(code);
    root.ShitouWorkspaceV831?.select?.('stock');
    if (typeof root.analyzeStock === 'function') {
      setTimeout(() => root.analyzeStock(), 40);
    }
  }

  function buildAuditText(report) {
    if (report.published) return [
      '新版 V9.23 完整官方核驗｜行情基準日：' + report.tradeDate,
      '全市場 ' + report.totalUniverse + ' 檔｜三條件全部通過 ' + report.totalQualified + ' 檔｜正式 Top ' + report.top.length,
      'MACD(12,26,9) 最新完成日剛金叉；成交量 2,000～10,000 張；實收資本額大於0且小於50億元。',
      '排除生技醫療、金融保險、建材營造與非普通股。月線與量比供解讀及排名，不額外當入選硬門檻。',
      '官方資料日期、價格及股數口徑、最近兩個交易日、來源完整性與排名順序均已核對。',
      ...report.sources.map(x => x.market + ' ' + x.dataset + '｜' + x.date + '｜' + x.source),
      ...(report.comparison || []).map(x => (x.name || x.code) + '（' + x.code + '）｜' + (x.reasons || []).join('；'))
    ].join('\n');
    const lines = [
      `行情基準日：${report.tradeDate}（比較前一日：${report.prevTradeDate || '—'}）`,
      `全市場行情：${report.totalUniverse} 檔｜初篩（排除三產業與非普通股＋股本 < 50 億＋量 2,000～10,000 張）通過：${report.preFiltered} 檔｜實際計算 MACD：${report.deepScanned} 檔｜最終入選：${report.totalQualified} 檔`,
      '',
      '【未入選原因統計】',
    ];
    for (const [k, count] of Object.entries(report.rejectCounts || {}).sort((a, b) => b[1] - a[1])) {
      lines.push(`• ${REJECT_LABELS[k] || k}：${count} 檔`);
    }
    return lines.join('\n');
  }

  function renderResult(report) {
    const section = $('macdPlusResult');
    if (!section) return;
    section.style.display = 'block';
    root.ShitouSelectionFunnelV940?.native(6,section,report);

    const meta = $('macdPlusMeta');
    if (meta) {
      meta.textContent = `行情基準：${report.tradeDate}｜官方股本核對：${report.capitalSourceDate || report.tradeDate}｜符合 ${report.totalQualified} 檔（顯示 Top ${report.top.length}）`;
    }

    const setVal = (id, val) => {
      const el = $(id);
      if (el) el.textContent = String(val);
    };
    const statLabel = (id, label) => { const k = $(id)?.parentElement?.querySelector('.k'); if (k) k.textContent = label; };
    statLabel('macdPlusPreFilterCount', report.published ? '入選必要條件' : '股本＋量能初篩');
    statLabel('macdPlusScannedCount', report.published ? '資料核驗' : 'MACD 核對數');
    setVal('macdPlusUniverseCount', report.totalUniverse);
    setVal('macdPlusPreFilterCount', report.preFiltered);
    setVal('macdPlusScannedCount', report.deepScanned);
    setVal('macdPlusQualifiedCount', report.totalQualified);

    const audit = $('macdPlusAudit');
    if (audit) audit.textContent = buildAuditText(report);

    const listEl = $('macdPlusList');
    if (!listEl) return;

    const waitingHtml=report.breakoutReviewV958?.length?'<div class="macdplus-empty">等待確認（不列正式候選）<br>'+report.breakoutReviewV958.map(x=>esc(x.code+' '+x.name+'｜'+x.reasons.join('；'))).join('<br>')+'</div>':'';
    if (!report.complete) {
      listEl.innerHTML = '<div class="macdplus-empty">掃描尚未完整核對；已核驗符合 ' + report.totalQualified + ' 檔，暫不列正式 Top 8。請展開原因統計。</div>'+waitingHtml;
      return;
    }
    if (!report.top.length) {
      listEl.innerHTML = `
        <div class="macdplus-empty">
          本交易日（${esc(report.tradeDate)}）沒有同時符合「MACD(12,26,9) 剛黃金交叉、成交量 2,000～10,000 張、官方實收資本額 < 50 億元，並排除生技醫療、金融保險、建材營造及非普通股」之普通股。<br>
          本策略維持嚴格口徑；有等待確認時，不列入正式候選。
        </div>
      `+waitingHtml;
      return;
    }

    listEl.innerHTML = report.top
      .map((item, idx) => {
        const gradeCls = item.grade === 'S' ? 's' : item.grade === 'A' ? 'a' : 'b';
        const pctCls = item.pct > 0 ? 'ux-up' : item.pct < 0 ? 'ux-down' : '';
        const pctText = `${item.pct >= 0 ? '+' : ''}${item.pct.toFixed(2)}%`;
        const volSub = item.insufficientPrev5Vol
          ? '前 5 日均量不足（計 0 分）'
          : `5 日量比 ${item.volRatio5}x（均 ${item.prev5AvgLots} 張）`;
        const maBias = `${item.ma20BiasPct >= 0 ? '+' : ''}${item.ma20BiasPct}%`;
        const riskCls = item.riskLabel === '高' ? 'risk-high' : item.riskLabel === '中' ? 'risk-mid' : 'risk-low';

        return `
          <article class="momentum-card macdplus-card ${gradeCls}" data-stock-code="${esc(item.code)}">
            <div class="macdplus-card-head">
              <div class="macdplus-card-title-wrap">
                <span class="macdplus-rank">#${idx + 1}</span>
                <span class="momentum-badge ${gradeCls}">${esc(item.grade)}級｜${item.totalScore} 分</span>
                <strong class="momentum-name">${esc(item.code)} ${esc(item.name)}</strong>
                <span class="macdplus-tag">${item.market === 'TPEx' ? '上櫃' : '上市'}${item.industry ? `・${esc(item.industry)}` : ''}</span>
                <span class="macdplus-tag macdplus-cap-tag">股本 ${item.paidInCapitalYi} 億</span>
              </div>
              <button type="button" class="mini-btn macdplus-jump-btn" data-macd-stock="${esc(item.code)}">🔎 查個股詳情</button>
            </div>
            <div class="macdplus-metrics-grid">
              <div class="momentum-metric">
                <div class="k">最新收盤</div>
                <div class="v">${item.close} <small class="${pctCls}">${pctText}</small></div>
              </div>
              <div class="momentum-metric">
                <div class="k">成交量（2,000～10,000 張）</div>
                <div class="v">${item.lots.toLocaleString('en-US')} 張</div>
                <div class="macdplus-sub">${esc(volSub)}</div>
              </div>
              <div class="momentum-metric">
                <div class="k">MACD (12,26,9) 剛金叉</div>
                <div class="v">OSC +${item.macd.osc}</div>
                <div class="macdplus-sub">DIF ${item.macd.dif} ／ DEA ${item.macd.dea}</div>
              </div>
              <div class="momentum-metric">
                <div class="k">月線 MA20（近 20 根）</div>
                <div class="v">${item.ma20}</div>
                <div class="macdplus-sub">乖離 ${esc(maBias)}｜追高風險：<span class="${riskCls}">${esc(item.riskLabel)}</span></div>
              </div>
            </div>
            <div class="macdplus-score-pills">
              <span>MACD 動能(35%)：<strong>${item.scores.macd}</strong></span>
              <span>月線趨勢(25%)：<strong>${item.scores.ma20}</strong></span>
              <span>成交量增強(25%)：<strong>${item.scores.volume}</strong></span>
              <span>突破與風險(15%)：<strong>${item.scores.breakoutRisk}</strong></span>
              ${item.isNewListingEligible ? '<span class="macdplus-new-pill">新掛牌完整核對（≥50根）</span>' : ''}
            </div>
            <div class="macdplus-summary">${esc(item.summary)}</div>
          </article>
        `;
      })
      .join('')+waitingHtml;

    root.ShitouStockJumpV940?.decorate(6,section,report);
    listEl.querySelectorAll('[data-macd-stock]').forEach((btn) => {
      btn.addEventListener('click', () => jumpToStock(btn.dataset.macdStock));
    });
  }

  // Preserve the existing two scan paths and their eligibility rules.
  // Cache only results with an exact identity for every input document.
  async function cacheFor(date,snapshot,documents,mode){
    try{
      if(!root.indexedDB||!root.crypto?.subtle||!root.ShitouOfficialResearchHistory?.digest||!date||!(/^[a-f0-9]{64}$/.test(snapshot||'')))return null;
      const hashes=await Promise.all(documents.map(x=>root.ShitouOfficialResearchHistory.digest(JSON.stringify(x))));
      if(hashes.some(x=>!/^[a-f0-9]{64}$/.test(x||'')))return null;
      const mod=await import(new URL('strategy-scan-cache-v932.mjs?v=V932-1',doc.baseURI).href);
      return {cache:mod.createIndexedStrategyScanCache(root.indexedDB),meta:{date,strategy:6,ruleVersion:'V9.23-MACDPLUS-cache1',scope:mode,snapshotVersion:[snapshot,...hashes].join(':'),params:{}}};
    }catch(_){return null;}
  }
  function validCacheReport(report,{date,Engine,total,published}){
    if(!report||report.schema!==Engine.SCHEMA||report.complete!==true||report.aborted===true||report.tradeDate!==date||report.totalUniverse!==total||Boolean(report.published)!==published||!Array.isArray(report.all)||!Array.isArray(report.top)||report.totalQualified!==report.all.length||report.top.length!==Math.min(8,report.all.length))return false;
    const codes=new Set();
    return report.all.every(x=>typeof x?.code==='string'&&/^[1-9]\d{3}$/.test(x.code)&&!codes.has(x.code)&&typeof x.name==='string'&&x.name.trim()&&Number.isFinite(x.close)&&x.close>0&&(codes.add(x.code),true))&&JSON.stringify(report.top)===JSON.stringify(report.all.slice(0,8));
  }
  async function readReport(c,identity,force){
    if(!c||force)return null;
    const hit=await c.cache.read(c.meta);
    return hit?.status==='complete'&&validCacheReport(hit.result,identity)?hit.result:null;
  }
  async function saveReport(c,report,identity){
    if(c&&!state.abortRequested&&validCacheReport(report,identity))await c.cache.write(c.meta,{status:'complete',verified:true,result:JSON.parse(JSON.stringify(report))});
  }
  function mountRefresh(){
    const scan=$('macdPlusScanButton');
    if(!scan||$('macdPlusRefresh'))return;
    const b=doc.createElement('button');b.type='button';b.className='mini-btn';b.id='macdPlusRefresh';b.textContent='強制重掃';b.onclick=()=>runMacdPlusScanV1({force:true});scan.after(b);
  }
  async function runMacdPlusScanV1({force=false}={}) {
    if (state.running) return;
    const Engine = root.ShitouMacdPlusFilterV1;
    if (!Engine) {
      showError('強化 MACD+ 核心引擎尚未載入，請重新整理頁面。');
      return;
    }

    state.lastReport = null;
    if ($('macdPlusResult')) $('macdPlusResult').style.display = 'none';
    state.running = true;
    state.abortRequested = false;
    showError('');

    const scanBtn = $('macdPlusScanButton');
    const stopBtn = $('macdPlusStopButton');
    if (scanBtn) {
      scanBtn.disabled = true;
      scanBtn.setAttribute('aria-busy', 'true');
    }
    if (stopBtn) stopBtn.disabled = false;
    if ($('macdPlusRefresh')) $('macdPlusRefresh').disabled=true;

    try {
      setProgress(4, '核對新版完整官方篩選資料…');
      const [currentSnapshot, published] = await Promise.all([
        fetchJsonNoStore('./data/market/latest.json'),
        fetchJsonNoStore('./data/enhanced-macd/latest.json').catch(() => null)
      ]);
      const r = published?.result, core = root.ShitouEnhancedMacd;
      const feeds = published?.sources || [];
      const date = currentSnapshot.tradeDateIso;
      const rowsValid = Array.isArray(r?.qualified) && r.qualified.every(x => x.date === date && x.qualifiesA === true && Number.isFinite(x.score?.total) && ['cross','volume','capital'].every(key => x.gates?.[key] === true));
      const sorted = rowsValid ? [...r.qualified].sort((a,b) => b.score.total-a.score.total || a.code.localeCompare(b.code,'en') || a.market.localeCompare(b.market,'en')) : [];
      const publishedReady = published?.schema === 'ENHANCED_MACD_SCAN_V2' && published.version === core.VERSION && published.date === date && published.snapshotHash === currentSnapshot.contentSha256 &&
        published.volumeUnit === 'shares' && published.capitalUnit === 'NTD' && published.priceBasis === 'UNADJUSTED_OFFICIAL_OHLC' &&
        Array.isArray(published.sessions) && published.sessions.length >= core.WINDOW && published.sessions.length <= core.HISTORY_SESSIONS && published.sessions.at(-1) === date &&
        published.sessions.every((day,i) => core.validDate(day) && (!i || day > published.sessions[i-1])) && published.historySources?.length === published.sessions.length*2 &&
        feeds.length === 6 && new Set(feeds.map(x => x.market+':'+x.dataset)).size === 6 && feeds.every(x => ['TWSE','TPEX'].includes(x.market) && ['quotes','companies','status'].includes(x.dataset) && (x.date === date || (x.dataset === 'companies' && core.validDate(x.date) && x.date >= published.sessions.at(-2) && x.date < date)) && x.source.startsWith('https://') && (new URL(x.source).hostname.endsWith('.twse.com.tw') || new URL(x.source).hostname === 'www.tpex.org.tw')) &&
        r?.date === date && r.complete === true && r.errors?.length === 0 && r.incomplete?.length === 0 && r.total >= currentSnapshot.rows.length && rowsValid && new Set(r.qualified.map(x => x.code)).size === r.qualified.length && JSON.stringify(sorted) === JSON.stringify(r.qualified) && JSON.stringify(r.top8) === JSON.stringify(r.qualified.slice(0,8));
      if (publishedReady && !state.abortRequested) {
        const {loadVerifiedLiquidity,liquidityEntry}=await import('./strategy-liquidity-v957.mjs');
        const readText=async path=>{const x=await fetch(new URL(path,document.baseURI),{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!x.ok)throw Error(path+' 未核驗');return x.text();};
        const liq=await loadVerifiedLiquidity({date,market:currentSnapshot,readText});
        if(!liq)throw Error('同日流動性資料尚未核驗，不顯示正式候選');
        const gates=r.qualified.map(x=>liquidityEntry(liq,x.code));
        if(gates.some(x=>x.status==='DATA'))throw Error('候選中有流動性資料待核對，正式全市場榜單暫不發布');
        const {partitionReview}=await import('./strategy-breakout-review-v958.mjs');
        const review=partitionReview(r.qualified.filter((x,i)=>gates[i].pass),liq,6);
        const admitted=review.formal.map(x=>x.row),waiting=[...review.waiting,...review.pending].map(({row,review})=>({code:row.code,name:row.name,reasons:review.reasons}));

        const identity={date,Engine,total:r.total,published:true};
        const cached=await cacheFor(date,currentSnapshot.contentSha256,[published,currentSnapshot,liq],'published');
        const hit=await readReport(cached,identity,force);
        if(state.abortRequested)return;
        // Compare the cached identities against the just-validated source rows.
        if(hit&&JSON.stringify(hit.all.map(x=>x.code))===JSON.stringify(admitted.map(x=>x.code))){
          state.lastReport=hit;renderResult(hit);setProgress(100,'已讀取 '+date+' 同日完整快取｜符合 '+hit.totalQualified+' 檔');return;
        }
        const industries = new Map(currentSnapshot.rows.map(x => [x.code,x.industryName || x.industry || '']));
        const all = admitted.map(x => Engine.convertEnhancedCandidate(x,industries.get(x.code),published.sessions.at(-2)));
        const report = {schema:Engine.SCHEMA,complete:review.pending.length===0,breakoutReviewV958:waiting,published:true,tradeDate:date,marketSnapshotFingerprint:currentSnapshot.contentSha256,prevTradeDate:published.sessions.at(-2),capitalSourceDate:feeds.filter(x=>x.dataset==='companies').map(x=>x.market+' '+x.date).join('／'),totalUniverse:r.total,ordinaryUniverse:r.pool?.TWSE&&r.pool?.TPEX?r.pool.TWSE.common+r.pool.TPEX.common:null,funnelStats:r.funnelStats,preFiltered:'3 項',deepScanned:'完整',totalQualified:all.length,rejectCounts:{},top:all.slice(0,8),all,sources:feeds,comparison:r.comparison};
        await saveReport(cached,report,identity);if(state.abortRequested)return;
        state.lastReport=report;renderResult(report);setProgress(100,'新版完整核驗完成｜全市場 '+r.total+' 檔｜符合 '+all.length+' 檔｜顯示 Top '+report.top.length);return;
      }
      if (state.abortRequested) {
        state.lastReport = {schema:Engine.SCHEMA,tradeDate:date,complete:false,aborted:true,
          totalUniverse:currentSnapshot.rows.length,preFiltered:0,deepScanned:0,totalQualified:0,
          all:[],top:[],rejectCounts:{}};
        renderResult(state.lastReport);
        setProgress(0,'已停止掃描。');
        return;
      }
      const publicationDate = published?.date || '尚無封存';
      throw Error(date+' 的完整官方榜單與行情尚未一致（最近封存：'+publicationDate+'）。');
    } catch (err) {
      showError(`強化 MACD+ 掃描失敗：${err?.message || err}`);
      setProgress(0, '掃描中斷，請確認資料狀態後重試。');
    } finally {
      state.running = false;
      if (scanBtn) {
        scanBtn.disabled = false;
        scanBtn.removeAttribute('aria-busy');
      }
      if (stopBtn) stopBtn.disabled = true;
      if ($('macdPlusRefresh')) $('macdPlusRefresh').disabled=false;
    }
  }

  function stopMacdPlusScanV1() {
    if (state.running) state.abortRequested = true;
  }

  async function showMacdPlusImageV1() {
    const Engine = root.ShitouMacdPlusFilterV1;
    if (!state.lastReport || !Engine) {
      const msg = $('macdPlusMessage');
      if (msg) msg.textContent = '請先執行「強化 MACD+ 掃描」，再產生 Top 8 圖片報告。';
      return;
    }
    if (!state.lastReport.complete) { $('macdPlusMessage').textContent = '掃描尚未完整核對，暫不產生正式 Top 8 圖片。'; return; }
    const canvas = Engine.renderMacdPlusInfographicCanvas(state.lastReport);
    if (!canvas) return;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const modal = $('imagePreviewModal');
    const img = $('imagePreviewImg');
    const title = $('imagePreviewTitle');
    const dl = $('imageDownloadLink');
    if (title) title.textContent = `📊 強化 MACD+｜Top 8 圖片報告（${state.lastReport.tradeDate}）`;
    if (dl) {
      dl.href = url;
      dl.download = `強化MACD+_${state.lastReport.tradeDate}_Top8.png`;
    }
    if (img) {
      img.onload = () => {};
      img.src = url;
    }
    if (modal) {
      modal.classList.add('show');
      modal.setAttribute('aria-hidden', 'false');
      doc.body.style.overflow = 'hidden';
    }
  }

  async function copyMacdPlusTextV1() {
    const msg = $('macdPlusMessage');
    if (!state.lastReport) {
      if (msg) msg.textContent = '請先執行「強化 MACD+ 掃描」。';
      return;
    }
    const r = state.lastReport;
    if (!r.complete) { if (msg) msg.textContent = '掃描尚未完整核對，暫不匯出正式 Top 8；已核驗符合 ' + r.totalQualified + ' 檔。'; return; }
    const lines = [
      `📊 強化 MACD+｜Top ${r.top.length} 候選（行情基準 ${r.tradeDate}）`,
      `口徑：MACD(12,26,9) 剛金叉｜量 2,000～10,000 張｜官方股本 < 50 億｜共符合 ${r.totalQualified} 檔`,
      '',
    ];
    if (!r.top.length) {
      lines.push('本交易日無符合全部嚴格條件之標的。');
    } else {
      r.top.forEach((x, idx) => {
        const volStr = x.insufficientPrev5Vol ? `${x.lots}張(前5日均量不足)` : `${x.lots}張(${x.volRatio5}x)`;
        lines.push(
          `${idx + 1}. ${x.code} ${x.name}｜${x.grade}級 ${x.totalScore}分｜收 ${x.close}（${x.pct >= 0 ? '+' : ''}${x.pct}%）｜量 ${volStr}｜股本 ${x.paidInCapitalYi}億｜MA20 ${x.ma20}（${x.ma20BiasPct >= 0 ? '+' : ''}${x.ma20BiasPct}%）`
        );
      });
    }
    lines.push('', '⚠️ 回測資料不足｜尚無可驗證的歷史報酬樣本。除權息或拆併股可能影響訊號，僅供隔日到 5 個交易日研究參考。');
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      if (msg) msg.textContent = '✅ 已複製強化 MACD+ 文字報告到剪貼簿。';
    } catch {
      if (msg) msg.textContent = '無法自動寫入剪貼簿，請改用圖片報告。';
    }
  }

  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',mountRefresh,{once:true});else mountRefresh();
  root.runMacdPlusScanV1 = runMacdPlusScanV1;
  root.stopMacdPlusScanV1 = stopMacdPlusScanV1;
  root.showMacdPlusImageV1 = showMacdPlusImageV1;
  root.copyMacdPlusTextV1 = copyMacdPlusTextV1;
  root.ShitouMacdPlusUiV1 = Object.freeze({
    run: runMacdPlusScanV1,
    stop: stopMacdPlusScanV1,
    showImage: showMacdPlusImageV1,
    copyText: copyMacdPlusTextV1,
    getLastReport: () => state.lastReport,
  });
})(globalThis);
