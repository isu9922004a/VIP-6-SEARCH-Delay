(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ShitouLifelineLabelSettings936 = api;
})(typeof globalThis === 'object' ? globalThis : this, function (root) {
  'use strict';

  const STORAGE_KEY = 'shitou.lifeline.technical-labels.v936';
  const VERSION = 1;
  const DEFAULT_MODE = 'professional';
  const GROUPS = Object.freeze({
    pivots: '頭底標籤',
    swingLine: '頭底連接線',
    levels: '前高壓力與前低支撐',
    volume: '大量支撐與壓力',
    breaks: '突破與跌破',
    retests: '回測與假突破',
    lifelines: 'K0～K3 生命線',
    averages: '均線系統',
    recentExtrema: '近 10 日高低點'
  });
  const MODE_NAMES = Object.freeze({ simple: '簡潔模式', professional: '專業模式', full: '完整模式' });
  const PRESETS = Object.freeze({
    simple: ['levels', 'lifelines', 'averages'],
    professional: ['pivots', 'swingLine', 'levels', 'volume', 'lifelines', 'averages'],
    full: Object.keys(GROUPS)
  });
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const subscriptions = new Set();
  const volatile = new WeakMap();
  let unavailableState;
  let sequence = 0;

  function sanitize(input) {
    const mode = input && typeof input.mode === 'string' && own(PRESETS, input.mode)
      ? input.mode : DEFAULT_MODE;
    const overrides = {};
    const raw = input && input.overrides;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      Object.keys(GROUPS).forEach((key) => {
        if (own(raw, key) && typeof raw[key] === 'boolean') overrides[key] = raw[key];
      });
    }
    return { mode, overrides };
  }

  function storageFor(storage) {
    if (storage !== undefined) return storage;
    try { return root.localStorage || null; } catch (_) { return null; }
  }

  function decode(raw) {
    try {
      const record = JSON.parse(raw);
      return record && record.version === VERSION ? sanitize(record) : sanitize();
    } catch (_) { return sanitize(); }
  }

  /** Load one shared settings profile, preserving safe defaults in blocked or corrupt storage. */
  function load(storage) {
    const backend = storageFor(storage);
    if (!backend) return sanitize(unavailableState);
    if (volatile.has(backend)) return sanitize(volatile.get(backend));
    try { return decode(backend.getItem(STORAGE_KEY)); } catch (_) { return sanitize(); }
  }

  /** Save an allowlisted profile; writes that fail still work for the current page. */
  function save(input, storage) {
    const backend = storageFor(storage);
    const state = sanitize(input);
    if (!backend) unavailableState = state;
    else {
      try {
        backend.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, ...state }));
        volatile.delete(backend);
      } catch (_) {
        if (typeof backend === 'object' || typeof backend === 'function') volatile.set(backend, state);
      }
    }
    for (const listener of subscriptions) {
      if (listener.storage === backend) listener.apply(sanitize(state));
    }
    return sanitize(state);
  }

  /** Resolve nine renderer switches. Use state.mode separately for simple-mode K3-only styling. */
  function resolve(input) {
    const { mode, overrides } = sanitize(input);
    return Object.fromEntries(Object.keys(GROUPS).map((key) => [
      key, own(overrides, key) ? overrides[key] : PRESETS[mode].includes(key)
    ]));
  }

  /**
   * Mount into a dedicated, initially empty panel. Both pages share the profile.
   * onChange(flags, state) fires after updates, not on initial mount.
   * Re-select a preset from the selector to clear per-group customizations.
   */
  function attach({ button, panel, storage, onChange } = {}) {
    if (!button || !panel || !panel.ownerDocument) throw new TypeError('Settings button and panel are required');
    storage = storageFor(storage);
    const doc = panel.ownerDocument;
    let state = load(storage);
    if (!panel.id) {
      do { panel.id = 'lifeline-label-settings-v936-' + (++sequence); }
      while (doc.getElementById(panel.id) && doc.getElementById(panel.id) !== panel);
    }
    button.setAttribute('aria-controls', panel.id);
    if (!button.textContent.trim() && !button.getAttribute('aria-label')) {
      button.setAttribute('aria-label', '技術標籤設定');
    }
    if (button.tagName === 'BUTTON') button.type = 'button';
    const fieldset = doc.createElement('fieldset');
    const legend = doc.createElement('legend');
    legend.textContent = '技術標籤設定';
    fieldset.append(legend);
    const modeLabel = doc.createElement('label');
    modeLabel.append('顯示模式 ');
    const select = doc.createElement('select');
    Object.keys(MODE_NAMES).forEach((mode) => {
      const option = doc.createElement('option');
      option.value = mode;
      option.textContent = MODE_NAMES[mode];
      select.append(option);
    });
    modeLabel.append(select);
    fieldset.append(modeLabel);
    const reset = doc.createElement('button');
    reset.type = 'button';
    reset.textContent = '還原此模式預設';
    fieldset.append(reset);
    const boxes = {};
    Object.keys(GROUPS).forEach((key) => {
      const row = doc.createElement('div');
      const label = doc.createElement('label');
      const box = doc.createElement('input');
      box.type = 'checkbox';
      label.append(box, ' ' + GROUPS[key]);
      row.append(label);
      fieldset.append(row);
      boxes[key] = box;
      box.addEventListener('change', () => {
        const overrides = { ...state.overrides };
        if (box.checked === PRESETS[state.mode].includes(key)) delete overrides[key];
        else overrides[key] = box.checked;
        save({ mode: state.mode, overrides }, storage);
      });
    });
    panel.append(fieldset);

    function setOpen(open) {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    }

    function render() {
      select.value = state.mode;
      const flags = resolve(state);
      Object.keys(boxes).forEach((key) => { boxes[key].checked = flags[key]; });
      reset.disabled = Object.keys(state.overrides).length === 0;
    }

    const subscription = {
      storage,
      apply(next) {
        if (JSON.stringify(next) === JSON.stringify(state)) return;
        state = next;
        render();
        if (typeof onChange === 'function') onChange(resolve(state), sanitize(state));
      }
    };
    const changeMode = () => save({ mode: select.value }, storage);
    const resetMode = () => save({ mode: state.mode }, storage);
    const toggle = () => setOpen(panel.hidden);
    const closeFromPanel = (event) => {
      if (event.key === 'Escape' && !panel.hidden) {
        event.preventDefault();
        setOpen(false);
        button.focus();
      }
    };
    const sync = (event) => {
      if (event.storageArea === storage && (event.key === STORAGE_KEY || event.key === null)) {
        subscription.apply(decode(event.newValue));
      }
    };
    const win = doc.defaultView;
    subscriptions.add(subscription);
    button.addEventListener('click', toggle);
    select.addEventListener('change', changeMode);
    reset.addEventListener('click', resetMode);
    panel.addEventListener('keydown', closeFromPanel);
    if (win) win.addEventListener('storage', sync);
    render();
    setOpen(false);
    return {
      getState: () => sanitize(state),
      getFlags: () => resolve(state),
      destroy() {
        subscriptions.delete(subscription);
        button.removeEventListener('click', toggle);
        panel.removeEventListener('keydown', closeFromPanel);
        if (win) win.removeEventListener('storage', sync);
        fieldset.remove();
        button.removeAttribute('aria-controls');
        button.removeAttribute('aria-expanded');
        panel.hidden = true;
      }
    };
  }

  return Object.freeze({ STORAGE_KEY, VERSION, DEFAULT_MODE, GROUPS, MODE_NAMES, sanitize, load, save, resolve, attach });
});
