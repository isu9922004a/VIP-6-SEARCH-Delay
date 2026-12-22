/* Consolidate static disclosures without touching active warnings or any report. */
(() => {
  'use strict';
  const root = document.documentElement;
  if (!root.hasAttribute('data-quant943')) return;
  function mount() {
    // The stock-only search toolbar is hidden on the default market tab.
    // Keep the #10 board link in the common workspace, outside tab panels.
    const shortcuts = document.querySelector('main.container');
    if (shortcuts?.querySelector('#stockInput') && !document.getElementById('nHookMa10Link')) {
      const link = document.createElement('a');
      link.id = 'nHookMa10Link';
      link.className = 'mini-btn n-hook-ma10-entry';
      link.href = './n-hook-ma10.html';
      link.textContent = '📈 10｜10 天均線 N 字勾';
      const mk = (id, href, text) => {
        const a = document.createElement('a');
        a.id = id;
        a.className = 'mini-btn n-hook-ma10-entry';
        a.href = href;
        a.textContent = text;
        if (a.style) a.style.marginInlineStart = '6px';
        return a;
      };
      shortcuts.prepend(
        link,
        mk('squeeze11Link', './quant-strategies.html?tab=squeeze', '🔬 11｜布林壓縮'),
        mk('flag12Link', './quant-strategies.html?tab=flag', '🚩 12｜高檔旗形'),
        mk('perf5dLink', './quant-strategies.html?tab=perf', '🏆 5日績效')
      );
    }
    const footer = document.querySelector('body.ui-polish-v1 > footer.footer');
    const notes = [...document.querySelectorAll('main .macdplus-disclaimer')];
    if (!footer || !notes.length || footer.querySelector('.quant-disclosures')) return;
    const details = document.createElement('details');
    details.className = 'quant-disclosures';
    const summary = document.createElement('summary');
    summary.textContent = '策略資料與使用限制';
    const list = document.createElement('ul');
    const texts = new Set();
    for (const note of notes) {
      const value = note.textContent.trim();
      if (value && !texts.has(value)) {
        const item = document.createElement('li');
        note.classList.remove('macdplus-disclaimer');
        item.append(note);
        list.append(item);
        texts.add(value);
      } else if (value) note.remove();
    }
    details.append(summary, list);
    if (texts.size) footer.append(details);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
  else mount();
})();
