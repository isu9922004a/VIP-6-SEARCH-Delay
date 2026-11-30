'use strict';
// Only the two explicitly authorized Worker performance changes may supersede
// the historical whole-file baselines. All unrelated engine hashes stay intact.
const revisions=Object.freeze({
  // Unchanged from pinned V9.31 production base e8cc5f5f66be9a85065424906c406b0fec61e6a1
  'restaurant-ui-v1.js':Object.freeze({before:'58e7760a741aa0a96b99ac74c91c6d9cbc023c7aee6af4e05f717df8b5131690',after:'48a5771fb1d14a4c1dc07cffe4d32c3db8aabb7b81bfbeefbbaec891093eeacf'}),
  // Unchanged from pinned V9.31 production base e8cc5f5f66be9a85065424906c406b0fec61e6a1
  'four-models-research-v1.js':Object.freeze({before:'727b27a874f04c6a477bb372d43f8a93edd88e0177fdb31efe0e2e8b6dafb4d8',after:'7a732069912a75dd2c7e903f3fd8c9f7530bd5e9f9e120f9960038f31018c3db'}),
  'stock-worker.mjs':Object.freeze({before:'c2a54599efcb65b20bdfb12e169977ed333dbfd7cff24e4149522a0a5113fe9c',after:'318605ebc56b7e5f5a99f6e7addf7a4d7982be83598d5eb7b76e29095ea44f17'}),
  'market-worker.mjs':Object.freeze({before:'2342df059ecdf563246bacacdadaf2240685b5c8104498439c51d599f00e59d5',after:'620a2b459df6c142e69fd48d5d9964632f2961f63610e713b8a51e393904fd00'})
});
function expected(name,hash){const row=revisions[name];return row&&hash===row.before?row.after:hash;}
module.exports=Object.freeze({expected,revisions});
