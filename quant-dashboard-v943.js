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
      shortcuts.prepend(link);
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
