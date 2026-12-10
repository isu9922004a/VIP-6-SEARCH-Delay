/* Presentation only. Existing elements are retained with their event handlers. */
document.addEventListener('DOMContentLoaded', () => {
  'use strict';
  const themed = document.getElementById('marioThemeToggle');
  if (themed) {
    themed.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>';
    // The existing toggle retains its click binding, storage and theme event.
    const name = () => {
      const label = themed.getAttribute('aria-pressed') === 'true' ? '切換深色模式' : '切換淺色模式';
      if (themed.title !== label) themed.title = label;
      if (themed.getAttribute('aria-label') !== label) themed.setAttribute('aria-label', label);
    };
    new MutationObserver(name).observe(themed, {attributes:true, attributeFilter:['aria-pressed','aria-label','title']});
    name();
  }

  const controls = document.querySelector('section.controls');
  const technical = document.getElementById('marketTechnicalLabels936');
  if (technical) document.querySelector('.mo-hero-actions').append(technical);
  const technicalPanel = document.getElementById('marketTechnicalPanel936');
  if (technicalPanel) document.querySelector('.mo-hero').after(technicalPanel);
  const reports = [
    ['waveMarketCleanButton', '大盤波浪分析圖片'],
    ['waveMarketMarkedButton', '波浪分析圖片（浮水印版）'],
    ['futureMarketCleanButton', '大盤未來K棒走勢預測（20交易日）'],
  ];
  const labelReports = () => {
    // Give Safari a shrinkable text item without replacing the wired checkbox.
    const wave = controls.querySelector('label[data-elliott-toggle-wrap]');
    const caption = wave?.lastChild;
    if (caption?.nodeType === Node.TEXT_NODE) {
      const label = document.createElement('span');
      label.className = 'mo-switch-caption';
      caption.before(label);
      label.append(caption);
    }
    for (const [id, name] of reports) {
      const button = document.getElementById(id);
      if (button?.textContent.startsWith('📈')) button.textContent = name;
    }
  };
  new MutationObserver(labelReports).observe(controls, {childList:true, subtree:true});
  labelReports();

  const verdict = document.getElementById('market-verdict');
  const scenarios = document.getElementById('market-scenarios');
  const span = (name, value) => {
    const node = document.createElement('span');
    node.className = name;
    node.textContent = value;
    return node;
  };
  const format = () => {
    if (verdict.childNodes.length === 1 && verdict.firstChild.nodeType === Node.TEXT_NODE) {
      const match = verdict.textContent.match(/^(.*?)(｜急跌風險：.*)$/);
      if (match) verdict.replaceChildren(span(match[1].includes('分歧') ? 'mo-badge mo-divergent' : 'mo-verdict-state', match[1]), span('mo-badge mo-risk', match[2]));
    }
    for (const card of scenarios.children) {
      if (card.childNodes.length !== 1 || card.firstChild.nodeType !== Node.TEXT_NODE) continue;
      const match = card.textContent.match(/^(.+?：)(.*?)( 失效：.*)$/);
      if (match) card.replaceChildren(span('mo-scenario-title', match[1]), span('mo-scenario-trigger', match[2]), span('mo-scenario-invalid', match[3]));
    }
  };
  const observer = new MutationObserver(format);
  for (const node of [verdict, scenarios]) observer.observe(node, {childList:true, subtree:true});
  format();
}, {once:true});

