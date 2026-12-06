/** V9.39 presentation layer: reuse the original V46 values, suitability and advice. */
const gridFields = Object.freeze([
  ['Observe','突破關卡 B'], ['Probe','積極試單價'], ['Confirm','保守確認價'],
  ['Support','第一支撐區'], ['Defense','核心防守價'], ['Invalid','失效價'],
  ['Resistance','上方壓力價'], ['Target','下一目標價'], ['MA20','20 日均線']
]);
const absent = /^(?:[-—–]|尚未取得|尚未建立|資料不足|尚無資料|N\/A)?$/iu;
export function displayLevel(value) {
  const text = String(value ?? '').trim();
  return absent.test(text) ? '—' : text;
}

function el(document, tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function drawer(document, className, label) {
  const node = el(document, 'details', className);
  node.append(el(document, 'summary', '', label));
  return node;
}

function parseAudit(center) {
  try { return JSON.parse(decodeURIComponent(center.dataset.audit ?? '')); }
  catch { return null; }
}

function refineLevels(center, levels, grid, layer) {
  const doc = center.ownerDocument;
  const original = center.querySelector('#v46PriceCurrent')?.closest('.v46-level-card');
  let more = levels.querySelector('.stock939-level-more');
  if (!more) {
    more = drawer(doc, 'stock939-level-more', '關鍵價位說明');
    levels.append(more);
  }
  if (original && original.parentNode !== more) more.append(original);
  const noteList = more.querySelector('.stock939-level-notes') || el(doc, 'dl', 'stock939-level-notes');
  if (!noteList.parentNode) more.append(noteList);
  noteList.replaceChildren();
  const audit = parseAudit(center);
  const values = layer?.supportResistanceConfluence;
  const confirmed = (layer?.sourceExecutionContext?.nStatus ?? audit?.core?.nStatus) === 'confirmed';

  for (const [key,label] of gridFields) {
    const price = center.querySelector('#v46Price'+key);
    const card = price?.closest('.v46-level-card');
    if (!card || card.parentNode !== grid) continue;
    const heading = card.querySelector('.k');
    const legacyLabel = heading?.textContent ?? '';
    const note = card.querySelector('.v46-note')?.textContent ?? '';
    let context = '';
    if (key === 'Target' && ((values?.nextTargetRole ?? '').startsWith('LONG') || /長線參考|固定倍數/.test(legacyLabel+' '+note)))
      context = '長線參考，非目前目標';
    if (key === 'Resistance' && (values?.firstResistanceRole === 'CANDIDATE' || /候選壓力/.test(legacyLabel)))
      context = '候選壓力，尚待確認';
    if (key === 'Confirm' && confirmed)
      context = 'B 回測守穩';
    if (key === 'Invalid')
      context = 'C：計畫／A：結構';
    const presented = displayLevel(price.textContent);
    // Do not silently relabel a long-term target as the current wave target.
    if (heading) heading.textContent = label;
    if (price.textContent !== presented) price.textContent = presented;
    price.dataset.unavailable = presented === '—' ? 'true' : 'false';
    let qualifier = card.querySelector('.stock939-level-context');
    if (!qualifier) {
      qualifier = el(doc,'small','stock939-level-context');
      price.after(qualifier);
    }
    qualifier.textContent = presented === '—' ? '' : context;
    qualifier.hidden = !qualifier.textContent;
    if (note) {
      noteList.append(el(doc,'dt','',label),el(doc,'dd','',note));
    }
  }
}

function refineAudience(center, audience) {
  const doc = center.ownerDocument;
  for (const article of audience.querySelectorAll('.v46-audience-card')) {
    const actions = article.querySelector('ul');
    if (actions && actions.parentElement === article) {
      const node = drawer(doc,'stock939-audience-detail','查看觀察條件');
      actions.before(node);
      node.append(actions);
    }
  }
  let title = audience.querySelector('.stock939-audience-title');
  if (!title) {
    title = el(doc,'h2','stock939-audience-title','下一交易日｜持股／空手');
    audience.prepend(title);
  }
}

function updateScore(center, report) {
  const doc = center.ownerDocument;
  const legacy = doc.querySelector('#v50StockDecision .v50-score-row');
  const number = legacy?.querySelector('.v50-score-number')?.textContent ?? '';
  const copy = legacy?.querySelector('.v50-score-copy')?.firstChild?.textContent ?? '';
  // A re-rendered V50 result is preferred; use its original evaluator only if
  // the legacy score isn't mounted yet. No alternate score is calculated.
  let sourceScore = /^\s*(\d{1,3})\s*\/\s*100\s*$/u.exec(number)?.[1];
  let sourceLabel = copy.replace(/^明日開盤適合度[：:]\s*/u,'').trim();
  if (!sourceScore && report) {
    try {
      const decision = doc.defaultView?.ShitouV50UI?.beginnerDecision?.(report);
      if (Number.isFinite(decision?.suitabilityScore)) {
        sourceScore = String(decision.suitabilityScore);
        sourceLabel = decision.suitabilityLabel;
      }
    } catch { /* Keep a missing result visible. */ }
  }
  let score = center.querySelector('.stock939-opening');
  if (!score) {
    score = el(doc,'section','stock939-opening');
    score.setAttribute('aria-label','明日開盤適合度');
  }
  score.replaceChildren(
    el(doc,'span','stock939-opening-title','明日開盤適合度'),
    el(doc,'strong','stock939-opening-score',sourceScore ? sourceScore+' / 100' : '—'),
    el(doc,'span','stock939-opening-label',sourceLabel || '資料尚未建立'),
    el(doc,'small','stock939-opening-note','僅反映盤後條件完整度，不是上漲機率或勝率。')
  );
  return score;
}

/** Call after the existing individual-stock command center has rendered. */
export function mountStockPosition(host, report, layer = null) {
  const center = host?.id === 'beginnerCommandCenterV46' ? host : host?.querySelector?.('#beginnerCommandCenterV46');
  const audience = center?.querySelector('.v46-audience-grid');
  const levels = center?.querySelector('.v46-levels');
  const grid = levels?.querySelector('.v46-level-grid');
  if (!center || !audience || !levels || !grid) return null;
  const doc = center.ownerDocument;
  center.classList.add('stock939-position');
  const title = levels.querySelector('#v46LevelsTitle');
  if (title) title.textContent = '九宮格關鍵價位（元）';
  refineAudience(center, audience);
  refineLevels(center, levels, grid, layer);
  const score = updateScore(center, report);
  let research = center.querySelector('.stock939-research');
  if (!research) research = el(doc,'section','stock939-research');
  let explanations = research.querySelector('.stock939-research-drawer');
  if (!explanations) {
    explanations = drawer(doc,'stock939-research-drawer','展開量價與追高風險說明');
    explanations.append(el(doc,'div','stock939-research-notes'));
    research.append(explanations);
  }
  const rest = ['waveStockCardV49','selectionRiskCardV53247'].map(id=>doc.getElementById(id)).filter(Boolean);
  for (const section of rest) if (section.parentNode !== research) explanations.before(section);
  const notes = explanations.querySelector('.stock939-research-notes');
  const next = rest.flatMap(section=>[...section.querySelectorAll('.wave-v49-card > span:not(.meta),.wave-note,.v53248-risk-sub,.risk-cell > small,.v53248-risk-foot')]);
  if (next.length) notes.replaceChildren(...next);
  explanations.hidden = !notes.childElementCount;
  research.hidden = !rest.length;
  const ordered = [audience,score,levels,research];
  if (ordered.some((node,i)=>center.children[i] !== node)) center.prepend(...ordered);
  return center;
}
