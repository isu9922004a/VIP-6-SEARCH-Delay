'use strict';
const worker = require('./v924-approved-worker-hashes.cjs');
// V9.26 replaces only the existing preview, page navigation and sharing paths.
// Keep the old fixture bytes and protect the exact approved replacement bytes.
const revisions = Object.freeze({
  'kline-life-03-viewer-v94.js': Object.freeze({
    before: 'c7cfb756e6e77759673ca40145291293d9973cb809db615a5c7c8efa38972fc9',
    // Pinned production e8cc5f5: unchanged viewer blob c7a35d3cc2685d020c6c90508164c3e13a112590.
    after: '79465c37158602a3be469225de46f29b6301d78bc8f65dcdb29f4389811bc2a4'
  }),
  'mobile-image-share-v1.js': Object.freeze({
    before: 'e220674d08a1bc636953e7806f09c725e79db2ec72284609dde0085f11074f41',
    after: 'f9375d588ce86766a0a345d7c1c67c12a5c9681727289bdebf24362b1602b57c'
  }),
  'index.html inline scripts': Object.freeze({
    before: '89f417047f22293b28f9fcf12219525cd94616afeea699af5990af9a95a0606c',
    after: '65187bcd440600f7d8aa121dbb49be8aa52bbef821d4176e3b9a1910c4b51107'
  })
});
function expected(name, hash) {
  const revision = revisions[name];
  // V9.31.1 independent daytrade replacement: exact inline digest recorded by CI 46588502634.
  // Reviewed index blob a6c034cb41478dc60179f020d009358a03264d47; retain the historical mapping above.
  if(name==='index.html inline scripts'&&(hash===revisions[name].before||hash===revisions[name].after))return 'f00d5d766a51901e6a9e731fce8825141d57dcd5326e81ab7c5045e5d22777b1';
  return revision && hash === revision.before ? revision.after : worker.expected(name, hash);
}
module.exports = Object.freeze({expected});
