// Move original controls, never recreate them: handlers, availability and image
// state continue to be owned by the original report modules.
const mounts = new WeakMap();
const section = (document, tag, className) => {
  const node = document.createElement(tag);
  node.className = className;
  return node;
};
const put = (parent, node) => {
  if (node && node.parentElement !== parent) parent.append(node);
};

export function mountStockTools(document) {
  const panel = document.getElementById('stockReportActionsPanel');
  const commands = panel?.querySelector(':scope > .copy-actions');
  if (!commands) return null;
  if (mounts.has(panel)) return mounts.get(panel);

  if (!document.getElementById('stock-tools-style-v939')) {
    const css = document.createElement('link');
    css.id = 'stock-tools-style-v939';
    css.rel = 'stylesheet';
    css.href = new URL('./stock-tools-v939.css?v=1', import.meta.url).href;
    document.head.append(css);
  }

  const core = section(document, 'div', 'stock-tools-primary-v939');
  core.id = 'stockToolsPrimaryV939';
  core.setAttribute('role', 'group');
  core.setAttribute('aria-label', '常用報告');
  const status = section(document, 'div', 'stock-tools-status-v939');
  const more = section(document, 'details', 'stock-tools-more-v939');
  more.id = 'stockToolsMoreV939';
  const summary = document.createElement('summary');
  summary.textContent = '更多報告與匯出';
  const archive = section(document, 'div', 'stock-tools-archive-v939');
  more.append(summary, archive);
  commands.prepend(core, status, more);

  const get = (id) => {
    const node = document.getElementById(id);
    return node && panel.contains(node) ? node : null;
  };
  function groupControls() {
    for (const id of ['generateStockBeginnerImageButton', 'generateStockProfessionalImageButton', 'copyReportButton', 'futureStockCleanButton']) {
      put(core, get(id));
    }
    // Display the forecast's report status beside its trigger. Keep the
    // original history/date gate, as well as its mount marker and any extras.
    const future = panel.querySelector('[data-future-export-kind="stock"]');
    put(status, get('futureStockStatus'));
    if (future) put(archive, future);

    const watermarks = panel.querySelector('.stock-image-generator-grid');
    put(archive, watermarks);
    put(archive, get('copyNewbieButton'));

    // Keep each service's status/settings panel together with its own controls.
    for (const id of ['stockLifeReportButton', 'stockSimpleAnalysisButton', 'stockMultiResearchCsv']) {
      const group = get(id)?.closest('.stock-image-generator-actions');
      if (group) put(archive, group);
    }
    put(archive, panel.querySelector('[data-wave-export-kind="stock"]'));
  }
  groupControls();
  const observer = new document.defaultView.MutationObserver(groupControls);
  observer.observe(panel, { childList: true, subtree: true });
  const controller = {core, more};
  mounts.set(panel, controller);
  return controller;
}
