// Put the proven report engines on the first row of the market export tools.
// Move (not clone) their real controls so existing listeners and freshness guards stay intact.
const IDS = {
  wave: {button:'waveMarketCleanButton', status:'waveMarketStatus', label:'大盤波浪分析圖片', engine:'ShitouWaveReport'},
  future: {button:'futureMarketCleanButton', status:'futureMarketStatus', label:'大盤未來K棒走勢預測（20交易日）', engine:'ShitouKronosFutureReport'}
};
const STYLE = new URL('./market-reports-v942.css?v=V9.42', import.meta.url).href;

export function enhanceMarketReports(doc = globalThis.document, scope = globalThis) {
  if (!doc) return false;
  const legacy = doc.getElementById('marketReportActionsPanel');
  const host = doc.getElementById('marketSimpleAnalysisButton')?.closest('section.controls');
  if (!host) return false;
  if (host.querySelector('[data-market-reports-v942]')) return true;
  const reports = Object.values(IDS).map(config => ({
    ...config,
    control:(legacy||host).querySelector('#'+config.button),
    notice:(legacy||host).querySelector('#'+config.status),
  }));
  if (reports.some(r => !r.control || !r.notice || typeof scope[r.engine]?.open !== 'function')) return false;

  if (!doc.querySelector('link[data-market-reports-v942]')) {
    const stylesheet = doc.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = STYLE;
    stylesheet.dataset.marketReportsV942 = '';
    doc.head.append(stylesheet);
  }

  const actions = doc.createElement('section');
  actions.dataset.marketReportsV942 = '';
  actions.setAttribute('aria-label','大盤盤後圖片');
  const toggleLabel = doc.createElement('label');
  const toggle = doc.createElement('input');
  toggle.type = 'checkbox';
  toggle.dataset.marketReportsWatermark = '';
  toggleLabel.append(toggle, ' 防盜浮水印');
  const controls = doc.createElement('div');
  controls.className = 'market-report-buttons-v942';
  actions.append(toggleLabel, controls);
  for (const report of reports) {
    if (legacy) {
      // The app's actual Market tab lives in #marketOutlookNative, not the
      // optional legacy report panel. Keep legacy buttons intact there.
      const control = doc.createElement('button');
      const notice = doc.createElement('p');
      control.type = 'button';
      control.className = report.control.className;
      control.id = report.button.replace('CleanButton','QuickButtonV942');
      control.textContent = report.label;
      notice.id = control.id+'Status';
      notice.setAttribute('role','status');
      control.setAttribute('aria-describedby',notice.id);
      control.addEventListener('click',async()=>{
        if (controls.hasAttribute('aria-busy')) return;
        controls.setAttribute('aria-busy','true');
        const buttons = [...controls.querySelectorAll('button')];
        const mirror = () => { notice.textContent = report.notice.textContent; };
        const observer = new scope.MutationObserver(mirror);
        observer.observe(report.notice,{childList:true,subtree:true,characterData:true});
        buttons.forEach(button=>{button.disabled=true;});
        try { await scope[report.engine].open('market',toggle.checked); }
        finally {
          mirror();
          observer.disconnect();
          buttons.forEach(button=>{button.disabled=false;});
          controls.removeAttribute('aria-busy');
        }
      });
      controls.append(control);
      actions.append(notice);
    } else {
      report.control.textContent = report.label;
      report.control.setAttribute('aria-describedby',report.status);
      // Unchecked preserves the original handler. Checked reuses that same
      // verified renderer with its original marked option.
      report.control.addEventListener('click',event=>{
        if (!toggle.checked) return;
        event.stopImmediatePropagation();
        void scope[report.engine].open('market',true);
      },true);
      controls.append(report.control);
      actions.append(report.notice);
    }
  }
  host.append(actions);
  return true;
}

if (typeof document !== 'undefined' && !enhanceMarketReports()) {
  // Handles legacy controls that mount after DOMContentLoaded. Disconnect
  // immediately on success so updating report statuses cannot trigger remounts.
  const observer = new MutationObserver(() => {
    if (enhanceMarketReports()) observer.disconnect();
  });
  observer.observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener('DOMContentLoaded',()=>{
    if(enhanceMarketReports()) observer.disconnect();
  },{once:true});
}
