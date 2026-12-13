'use strict';

// Exercise the same disclosure a reader uses; do not force hidden actions.
// Historical/live releases before V9.39 have no disclosure and need no click.
module.exports = async function openStockTools(page) {
  // The stock workspace mounts asynchronously after the legacy report buttons.
  const usesDrawer = await page.evaluate(()=>{
    const version = /^V(\d+)\.(\d+)/.exec(globalThis.ShitouReleaseV50?.displayCode || '');
    return !!document.getElementById('stockToolsMoreV939') ||
      !!version && (+version[1] > 9 || (+version[1] === 9 && +version[2] >= 39));
  });
  if (!usesDrawer) return;
  const more = page.locator('#stockToolsMoreV939');
  const summary = more.locator(':scope > summary');
  await summary.waitFor({state:'visible'});
  if ((await more.getAttribute('open')) === null) await summary.click();
};
