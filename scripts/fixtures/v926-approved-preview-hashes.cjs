'use strict';
const worker = require('./v924-approved-worker-hashes.cjs');
// V9.26 replaces only the existing preview, page navigation and sharing paths.
// Keep the old fixture bytes and protect the exact approved replacement bytes.
const revisions = Object.freeze({
  'kline-life-03-viewer-v94.js': Object.freeze({
    before: 'c7cfb756e6e77759673ca40145291293d9973cb809db615a5c7c8efa38972fc9',
    after: 'e8c2006807f997ca9ce3f7a153e92afcc55c64e9af1f6bcc6bd80a3eff1cea42'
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
// Exact reviewed revisions for the four-page reader, its legacy share bridge,
// and the inline Worker hosts, presentation and stock identity guard.
const restoredReports = Object.freeze({
  'kline-life-03-viewer-v94.js': {
    before: revisions['kline-life-03-viewer-v94.js'].after,
    after: '79465c37158602a3be469225de46f29b6301d78bc8f65dcdb29f4389811bc2a4'
  },
  'mobile-image-share-v1.js': {
    before: revisions['mobile-image-share-v1.js'].after,
    after: '2ee6802263ee59fa8dd970c73a0626a5737b92b98b05b4dd6bfbeaa8fc298113'
  },
  'index.html inline scripts': {
    before: revisions['index.html inline scripts'].after,
    after: 'cdb997a9750387838a5ac3b913b92c30d65317a495bbc82cd89de36e2282c8ab'
  },
  // Only the dated official calendar reader differs in the main-force core.
  'main-force-lifeline-core-v97.js': {
    before: '29946e5d7b02f9fc9a91cb69dc789153e404684b65e021f6a07d73365cbfdcad',
    after: 'c9ed985221b385c1b55b181a7e936e20ad7c7108a1957a51a57e21d9b6cd0dfb'
  }
});
const transportOnly = new Set(['restaurant-ui-v1.js','strong-stock-ui-v47.js','structure-reversal-ui-v1.js','tower-integration.js']);
function comparableSource(file, source) {
  if (!transportOnly.has(file)) return source;
  return Buffer.from(source.toString().replace('https://vip-6-market-api.liu060703.workers.dev','https://shitou-taiwanmarket-api.d318426.workers.dev'));
}
function expected(name, hash) {
  const revision = revisions[name];
  const historical = revision && hash === revision.before ? revision.after : worker.expected(name, hash);
  const current = restoredReports[name];
  return current && historical === current.before ? current.after : historical;
}
module.exports = Object.freeze({expected,comparableSource});
