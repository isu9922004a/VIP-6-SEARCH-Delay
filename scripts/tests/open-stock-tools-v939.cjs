'use strict';

// Exercise the same disclosure a reader uses; do not force hidden actions.
// Historical/live releases before V9.39 have no disclosure and need no click.
module.exports = async function openStockTools(page) {
  if (await page.evaluate(()=>!['V9.39','V9.40','V9.41','V9.42','V9.43','V9.45'].includes(globalThis.ShitouReleaseV50?.displayCode)&&!document.getElementById('stockToolsMoreV939'))) return;
  const more = page.locator('#stockToolsMoreV939');
  const summary = more.locator(':scope > summary');
  await summary.waitFor({state:'visible'});
  if ((await more.getAttribute('open')) === null) await summary.click();
};
