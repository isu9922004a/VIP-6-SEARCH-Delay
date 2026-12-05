const test = require('node:test');
const assert = require('node:assert/strict');
const Settings = require('../../lifeline-label-settings-v936.js');

function memoryStorage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test('professional is default; simple and full have their specified switches', () => {
  assert.deepEqual(Settings.sanitize(undefined), { mode: 'professional', overrides: {} });
  assert.deepEqual(Object.keys(Settings.resolve()).filter((key) => Settings.resolve()[key]), [
    'pivots', 'swingLine', 'levels', 'volume', 'lifelines', 'averages'
  ]);
  assert.deepEqual(Object.entries(Settings.resolve({ mode: 'simple' })).filter(([, value]) => value).map(([key]) => key), [
    'levels', 'lifelines', 'averages'
  ]);
  assert.equal(Object.values(Settings.resolve({ mode: 'full' })).filter(Boolean).length, 9);
});

test('only boolean known switches and valid modes can affect rendering', () => {
  const input = JSON.parse('{"mode":"__proto__","overrides":{"pivots":false,"breaks":"true","retests":true,"__proto__":{"injected":true}}}');
  const state = Settings.sanitize(input);
  assert.deepEqual(state, { mode: 'professional', overrides: { pivots: false, retests: true } });
  assert.equal(Settings.resolve(state).pivots, false);
  assert.equal(Settings.resolve(state).retests, true);
  assert.equal(Settings.resolve(state).breaks, false);
});

test('settings reload using versioned persistence and reject bad data', () => {
  const storage = memoryStorage();
  const requested = { mode: 'full', overrides: { averages: false } };
  Settings.save(requested, storage);
  assert.deepEqual(JSON.parse(storage.getItem(Settings.STORAGE_KEY)), { version: Settings.VERSION, ...requested });
  assert.deepEqual(Settings.load(storage), requested);
  storage.setItem(Settings.STORAGE_KEY, '{"version":999,"mode":"full"}');
  assert.equal(Settings.load(storage).mode, 'professional');
  storage.setItem(Settings.STORAGE_KEY, '{broken');
  assert.equal(Settings.load(storage).mode, 'professional');
});

test('blocked storage leaves current-page settings functional', () => {
  const storage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(Settings.load(storage).mode, 'professional');
  Settings.save({ mode: 'simple' }, storage);
  assert.equal(Settings.load(storage).mode, 'simple');
});

class Element extends EventTarget {
  constructor(doc, tagName) {
    super();
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = doc;
    this.children = [];
    this.textContent = '';
    this.attributes = new Map();
  }
  setAttribute(key, val) { this.attributes.set(key, val); }
  getAttribute(key) { return this.attributes.get(key); }
  removeAttribute(key) { this.attributes.delete(key); }
  append(...children) {
    this.children.push(...children);
    children.forEach((child) => { if (child instanceof Element) child.parent = this; });
  }
  remove() { this.parent.children = this.parent.children.filter((child) => child !== this); }
  focus() { this.ownerDocument.focused = this; }
}
function dom() {
  const doc = { createElement: (name) => new Element(doc, name), getElementById: () => null, defaultView: new EventTarget() };
  return { button: doc.createElement('button'), panel: doc.createElement('div'), doc };
}

test('accessible controls update both report contexts, preserve choices on remount and reset overrides', () => {
  const storage = memoryStorage();
  const a = dom();
  const b = dom();
  const changes = [];
  const aHandle = Settings.attach({ ...a, storage });
  const bHandle = Settings.attach({ ...b, storage, onChange: (...args) => changes.push(args) });
  assert.equal(a.button.getAttribute('aria-controls'), a.panel.id);
  assert.equal(a.button.getAttribute('aria-expanded'), 'false');
  a.button.dispatchEvent(new Event('click'));
  assert.equal(a.panel.hidden, false);
  assert.equal(a.button.getAttribute('aria-expanded'), 'true');

  const [, label, reset, firstRow] = a.panel.children[0].children;
  const select = label.children[1];
  select.value = 'full';
  select.dispatchEvent(new Event('change'));
  const pivot = firstRow.children[0].children[0];
  pivot.checked = false;
  pivot.dispatchEvent(new Event('change'));
  assert.deepEqual(bHandle.getState(), { mode: 'full', overrides: { pivots: false } });
  assert.equal(changes.length, 2);
  assert.equal(changes.at(-1)[0].pivots, false);
  reset.dispatchEvent(new Event('click'));
  assert.equal(bHandle.getFlags().pivots, true);

  const esc = new Event('keydown', { cancelable: true });
  Object.defineProperty(esc, 'key', { value: 'Escape' });
  a.panel.dispatchEvent(esc);
  assert.equal(a.panel.hidden, true);
  assert.equal(a.doc.focused, a.button);
  aHandle.destroy();
  bHandle.destroy();
  assert.equal(a.panel.children.length, 0);
  const third = Settings.attach({ ...dom(), storage });
  assert.equal(third.getState().mode, 'full');
  third.destroy();
});
