'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Copy=require('../../report-beginner-copy-v88.js');
test('copy is idempotent and preserves every price, ratio, date, direction and identity',()=>{
 const values=[...Object.keys(Copy.headings),'前一段從100.00漲到120.00，目前約回吐50.0%。','下降段先跌20.00元，反彈回補10.00元（50.0%）。','2026-11-09｜TAIEX｜收盤39,701.64點','偏多占比53.4%／盤整占比7.3%／偏空占比39.3%','台虹（8039）','高於63.97元列為偏多；低於53.63元列為偏空。'];
 for(const input of values){const output=Copy.line(input);assert.equal(Copy.line(output),output);assert.deepEqual(output.match(/[A-Za-z0-9]+(?:[.,%-][0-9]+)*/g),input.match(/[A-Za-z0-9]+(?:[.,%-][0-9]+)*/g));}
 assert.equal(Copy.line('下降段先跌20.00元，反彈回補10.00元（50.0%）。'),'下降段先跌20.00元，跌後漲回10.00元（50.0%）。');
});
test('presentation fields are cloned; risk caveats and unavailable values survive unchanged',()=>{
 const original=Object.freeze({title:'原結構失效價',value:'未取得；不是交易停損，原停損計畫優先。',price:null,verified:false});
 const result=Copy.field(original);assert.notEqual(result,original);assert.equal(result.title,'原看法重查價');assert.equal(result.value,original.value);assert.equal(result.price,null);assert.equal(result.verified,false);
 assert.match(Copy.fibNote,/不是股價跌幅/);assert.match(Copy.fibNote,/不能直接買/);assert.match(Copy.fibRatios,/不保證反轉/);assert.match(Copy.fibRatios,/50%是常用中間位置/);
});
// Production baseline e8cc5f5f66be9a85065424906c406b0fec61e6a1; only the reviewed V9.31.1 daytrade replacement
// and startup ordering are accepted. The original V8.8 fixture remains archived.
const reviewed={
  "index.html": {
    "scripts": [
      "./scan-exclusions-rsi-v5328.js",
      "./stock-query-runtime-v826.js",
      "./report-watermark-v84.js",
      "./version-v50.js",
      "./report-beginner-copy-v88.js",
      "./mario-theme-v930.js",
      "./kachi-canvas-theme-v1.js",
      "./shito-assistant-v47.js",
      "./industry-context-v47.js",
      "./technical-evidence-r45.js",
      "./r45-integration.js",
      "./r45-report-suite.js",
      "./teacher-three-pan-core.js",
      "./shitou-wave-core-v48.js",
      "./xiaomingdao-course-v52.js",
      "./price-action-context-v1.js",
      "./selection-evidence-v1.js",
      "./worker-data-contract-v1.js",
      "./research-official-history-v1.js",
      "./research-source-evidence-v1.js",
      "./selection-data-v2.js",
      "./selection-decision-v2.js",
      "./strong-stock-filter-v47.js",
      "./deep-scan-health-v1.js",
      "./strong-stock-ui-v47.js",
      "./shitou-wave-ui-v48.js",
      "./book-evidence-r495.js",
      "./shitou-v50-core.js",
      "./report-layout-v563.js",
      "./shitou-v50-ui.js",
      "./data/market/scan-exclusions.js",
      "./scan-report-rsi-v5328.js",
      "./stock-image-colors-v1.js",
      "./tower-line-core.js",
      "./selection-evidence-integration-v1.js",
      "./rsi-extended-v1.js",
      "./indicator-shadow-v1.js",
      "./indicator-shadow-ui-v1.js",
      "./mobile-image-share-v1.js",
      "./mobile-png-export-r5329.js",
      "./filter-unified-mobile-v1.js",
      "./research-common-v1.js",
      "./research-foundation-v1.js",
      "./indicator-multi-v1.js",
      "./research-history-v1.js",
      "./structure-context-v1.js",
      "./research-beginner-v1.js",
      "./research-chart-v1.js",
      "./elliott-wave-v1.js",
      "./elliott-wave-visual-v1.js",
      "./wave-postclose-context-v1.js",
      "./elliott-wave-stock-beginner-v1.js",
      "./elliott-wave-market-beginner-v1.js",
      "./elliott-wave-report-v1.js",
      "./unified-analysis-v1.js",
      "./research-n-continuation-v1.js",
      "./research-entry-direction-v1.js",
      "./research-query-fallback-v1.js",
      "./research-opening-plan-v1.js",
      "./four-models-research-v1.js",
      "./research-zh-tw-v1.js",
      "./research-v83/iphone-summary-renderer.js",
      "./research-v83/structure-strength.js",
      "./research-v83/report-observations.js",
      "./research-v83/stock-fifth-module.js",
      "./research-v86/market-config.js",
      "./research-v83/forecast-engine.js",
      "./research-v83/kronos-data.js",
      "./research-action-guide-v1.js",
      "./research-report-v1.js",
      "./engulf-range-report-v1.js",
      "./drax-price-reminder-v1.js",
      "./research-integration-v1.js",
      "./research-v83/stock-simple-report.js",
      "./stock-audit-alert-v82.js",
      "./release-compact-v1.js",
      "./viewport-mode-v90.js",
      "./ui-polish-v85.js",
      "./strategy-enhance-v1.js",
      "./ux-enhance-v1.js",
      "./enhanced-macd-v923.js",
      "./macd-plus-filter-v1.js",
      "./macd-plus-ui-v1.js",
      "./chips-flow-math-v930.js",
      "./chips-health-v935.js",
      "./chips-sector-ui-v1.js",
      "./chips-health-panel-v935.js",
      "./chips-share-v930.js",
      "./nextday-daytrade-ui-v1.js",
      "./market-research-v1.js",
      "./research-market-integration-r13.js",
      "./research-v83/workspace-v831.js",
      "./research-v83/market-freshness.js",
      "./research-v86/market-regime.js",
      "./research-v83/market-engine.js",
      "./research-v83/market-simple-report.js",
      "./research-v83/market.js",
      "./market-report-comfort-v864.js",
      "./market-report-refresh-v864.js",
      "./stock-professional-v84.js",
      "./kronos-future-core-v1.js",
      "./kronos-future-share-config-v873.js",
      "./kronos-future-shares-v873.js",
      "./kronos-future-report-v1.js",
      "./strategy-extensions-v1.js",
      "./restaurant-filter-v1.js",
      "./research-chart-layout-v921.js",
      "./research-life-source-audit-v932.js",
      "./kline-life-03-core-v1.js",
      "./kline-life-03-report-v1.js",
      "./kline-life-03-pages-v94.js",
      "./kline-life-03-viewer-v94.js",
      "./life-line-visual-v972.js",
      "./main-force-lifeline-core-v97.js",
      "./main-force-lifeline-scanner-v97.js",
      "./main-force-lifeline-ranking-v971.js",
      "./main-force-lifeline-report-v97.js",
      "./main-force-lifeline-ui-v97.js",
      "./kline-attack-v90.js",
      "./kline-attack-report-v90.js",
      "./market-life-source-audit-v96.js",
      "./market-life-report-v96.js",
      "./market-life-ui-v96.js",
      "./strategy-low-base-breakout-v929.js",
      "./strategy-low-base-lifecycle-v929.js",
      "./strategy-low-base-scanner-v929.js",
      "./strategy-low-base-report-v929.js",
      "./strategy-low-base-fundamentals-v929.js",
      "./strategy-low-base-ui-v929.js"
    ],
    "protectedButtons": [
      "<button id=\"searchButton\" class=\"btn\" type=\"button\" onclick=\"analyzeStock()\">",
      "<button id=\"clearInputButton\" class=\"mini-btn\" type=\"button\" onclick=\"clearStockInput()\" title=\"清除股票輸入欄位\">",
      "<button id=\"reloadPageButton\" class=\"mini-btn\" type=\"button\" onclick=\"reloadPage()\" title=\"重新整理目前頁面（類似 F5）\">",
      "<button id=\"market-refresh\" type=\"button\">",
      "<button id=\"marketSimpleAnalysisButton\" type=\"button\">",
      "<button id=\"momentumScanButton\" class=\"btn momentum-btn\" type=\"button\" onclick=\"runMomentumScanV3769()\">",
      "<button id=\"momentumStopButton\" class=\"momentum-stop-btn\" type=\"button\" onclick=\"stopMomentumScanV3762()\">",
      "<button id=\"strongStockScanButton\" class=\"btn\" type=\"button\" onclick=\"runStrongStockScanV47()\">",
      "<button id=\"strongStockStopButton\" class=\"momentum-stop-btn show\" type=\"button\" onclick=\"stopStrongStockScanV47()\" disabled>",
      "<button id=\"macdPlusScanButton\" class=\"btn\" type=\"button\" onclick=\"runMacdPlusScanV1()\">",
      "<button id=\"macdPlusStopButton\" class=\"momentum-stop-btn show\" type=\"button\" onclick=\"stopMacdPlusScanV1()\" disabled>",
      "<button id=\"copyMomentumReportButton\" class=\"copy-btn newbie-copy-btn\" type=\"button\" onclick=\"copyMomentumScanReportV3763()\">",
      "<button id=\"downloadMomentumFullReportButton\" class=\"copy-btn\" type=\"button\" onclick=\"downloadMomentumFullReportV377713()\">",
      "<button id=\"copyMomentumFullPart1Button\" class=\"copy-btn\" type=\"button\" onclick=\"copyMomentumFullReportPartV377713(1)\">",
      "<button id=\"copyMomentumFullPart2Button\" class=\"copy-btn\" type=\"button\" onclick=\"copyMomentumFullReportPartV377713(2)\">",
      "<button id=\"generateMomentumImageButton\" class=\"copy-btn image-btn\" type=\"button\" onclick=\"generateMomentumScanImageV3762(false)\">",
      "<button id=\"downloadMomentumAllCandidatesImageButton\" class=\"copy-btn image-btn\" type=\"button\" onclick=\"downloadMomentumAllCandidatesImageV377715()\">",
      "<button id=\"generateMomentumWatermarkImageButton\" class=\"copy-btn watermark-image-btn\" type=\"button\" onclick=\"downloadMomentumTop8ImageWatermarkV377716()\">",
      "<button id=\"downloadMomentumAllCandidatesImageWatermarkButton\" class=\"copy-btn watermark-image-btn\" type=\"button\" onclick=\"downloadMomentumAllCandidatesImageWatermarkV377716()\">",
      "<button class=\"copy-btn\" type=\"button\" onclick=\"copyStrongStockTextV47()\">",
      "<button class=\"copy-btn\" type=\"button\" onclick=\"downloadStrongStockTextV47()\">",
      "<button id=\"strongStockTopImage\" class=\"copy-btn image-btn\" type=\"button\" onclick=\"showStrongStockImageV47(false,false)\">",
      "<button class=\"copy-btn\" type=\"button\" onclick=\"copyStrongStockImageV47(false)\">",
      "<button id=\"strongStockAllImage\" class=\"copy-btn image-btn\" type=\"button\" onclick=\"showStrongStockImageV47(true,false)\">",
      "<button class=\"copy-btn\" type=\"button\" onclick=\"copyStrongStockImageV47(true)\">",
      "<button class=\"copy-btn watermark-image-btn\" type=\"button\" onclick=\"showStrongStockImageV47(false,true)\">",
      "<button class=\"copy-btn watermark-image-btn\" type=\"button\" onclick=\"showStrongStockImageV47(true,true)\">",
      "<button id=\"macdPlusImageButton\" class=\"copy-btn image-btn\" type=\"button\" onclick=\"showMacdPlusImageV1()\">",
      "<button id=\"macdPlusCopyButton\" class=\"copy-btn\" type=\"button\" onclick=\"copyMacdPlusTextV1()\">",
      "<button id=\"copyMarketReportButton\" class=\"copy-btn\" type=\"button\" onclick=\"copyMarketReport()\">",
      "<button id=\"generateMarketImageButton\" class=\"copy-btn image-btn\" type=\"button\" onclick=\"generateMarketInfographicV3328(false)\">",
      "<button id=\"generateMarketWatermarkImageButton\" class=\"copy-btn watermark-image-btn\" type=\"button\" onclick=\"generateMarketInfographicV3328(true)\">",
      "<button id=\"replayResearchRunButton\" class=\"mini-btn\" type=\"button\" onclick=\"runReplayResearchV39B7()\">",
      "<button id=\"replayResearchDownloadButton\" class=\"mini-btn\" type=\"button\" onclick=\"downloadReplayResearchV39B7()\" disabled>",
      "<button id=\"copyReportButton\" class=\"copy-btn\" type=\"button\" onclick=\"copyReport()\">",
      "<button id=\"copyNewbieButton\" class=\"copy-btn newbie-copy-btn\" type=\"button\" onclick=\"copyNewbieSection()\">",
      "<button id=\"generateStockBeginnerImageButton\" class=\"copy-btn image-btn\" type=\"button\" onclick=\"generateStockBeginnerInfographicV51(false)\">",
      "<button id=\"generateStockBeginnerWatermarkImageButton\" class=\"copy-btn image-btn watermark-image-btn\" type=\"button\" onclick=\"generateStockBeginnerInfographicV51(true)\">",
      "<button id=\"generateStockProfessionalImageButton\" class=\"copy-btn image-btn\" type=\"button\" onclick=\"generateStockProfessionalInfographicV51(false)\">",
      "<button id=\"generateStockProfessionalWatermarkImageButton\" class=\"copy-btn image-btn watermark-image-btn\" type=\"button\" onclick=\"generateStockProfessionalInfographicV51(true)\">",
      "<button class=\"image-modal-close\" type=\"button\" aria-label=\"關閉\" onclick=\"closeInfographicPreviewV3328()\">",
      "<button id=\"imageShareButton\" class=\"image-share-btn\" type=\"button\" onclick=\"shareInfographicV3328()\">"
    ],
    "daytradeButtons": [
      "<button id=\"dayTradeScanButton\" class=\"btn daytrade-btn\" type=\"button\">",
      "<button id=\"nextDayRefresh\" class=\"copy-btn\" type=\"button\">",
      "<button id=\"dayTradeStopButton\" class=\"momentum-stop-btn show\" type=\"button\" disabled>",
      "<button id=\"copyDayTradeReportButton\" class=\"copy-btn\" type=\"button\" data-nextday-export=\"text\" disabled>",
      "<button id=\"generateDayTradeImageButton\" class=\"copy-btn image-btn\" type=\"button\" data-nextday-export=\"top\" disabled>",
      "<button id=\"downloadDayTradeAllCandidatesImageButton\" class=\"copy-btn image-btn\" type=\"button\" data-nextday-export=\"all\" disabled>",
      "<button id=\"generateDayTradeWatermarkImageButton\" class=\"copy-btn\" type=\"button\" data-nextday-export=\"top-marked\" disabled>",
      "<button id=\"downloadDayTradeAllCandidatesImageWatermarkButton\" class=\"copy-btn\" type=\"button\" data-nextday-export=\"all-marked\" disabled>"
    ]
  },
  "market-outlook.html": {
    "scripts": [
      "version-v50.js",
      "mario-theme-v930.js",
      "kachi-canvas-theme-v1.js",
      "./report-beginner-copy-v88.js",
      "tower-line-core.js",
      "worker-data-contract-v1.js",
      "research-common-v1.js",
      "structure-context-v1.js",
      "teacher-three-pan-core.js",
      "shitou-wave-core-v48.js",
      "indicator-multi-v1.js",
      "elliott-wave-v1.js",
      "elliott-wave-visual-v1.js",
      "./wave-postclose-context-v1.js",
      "./elliott-wave-stock-beginner-v1.js",
      "./elliott-wave-market-beginner-v1.js",
      "./elliott-wave-report-v1.js",
      "engulf-range-report-v1.js",
      "report-watermark-v84.js",
      "research-v86/market-config.js",
      "research-v83/forecast-engine.js",
      "research-v86/market-regime.js",
      "research-v83/market-engine.js",
      "research-v83/market-freshness.js",
      "research-v83/report-observations.js",
      "research-v83/market-simple-report.js",
      "./kronos-future-core-v1.js",
      "./kronos-future-share-config-v873.js",
      "./kronos-future-shares-v873.js",
      "./kronos-future-report-v1.js",
      "./price-action-context-v1.js",
      "./selection-evidence-v1.js",
      "./rsi-extended-v1.js",
      "./indicator-shadow-v1.js",
      "./kline-attack-v90.js",
      "./kline-attack-report-v90.js",
      "./research-chart-layout-v921.js",
      "./research-life-source-audit-v932.js",
      "./kline-life-03-core-v1.js",
      "./kline-life-03-pages-v94.js",
      "./kline-life-03-viewer-v94.js",
      "./kline-life-03-report-v1.js",
      "./mobile-image-share-v1.js",
      "./market-life-source-audit-v96.js",
      "./market-life-report-v96.js",
      "research-v83/market.js",
      "./market-life-ui-v96.js"
    ],
    "protectedButtons": [
      "<button id=\"market-refresh\" type=\"button\">",
      "<button id=\"marketSimpleAnalysisButton\" type=\"button\">",
      "<button id=\"marketSimpleAnalysisWatermarkButton\" type=\"button\">"
    ],
    "daytradeButtons": []
  }
};
test('both active entry points preserve the approved script order and button bindings',()=>{
 const root=path.resolve(__dirname,'../..');
 for(const file of ['index.html','market-outlook.html']){
  const html=fs.readFileSync(path.join(root,file),'utf8'),expected=reviewed[file];
  const scripts=[...html.matchAll(/<script[^>]+src="([^"?]+)/g)].map(m=>m[1]);
  const bindings=[...html.matchAll(/<button\b[^>]*>/g)].map(m=>m[0]);
  const approved=file==='market-outlook.html'?[...expected.scripts.slice(0,3),'./market-outlook-v946.js',...expected.scripts.slice(3),'./market-reports-v942.mjs']:expected.scripts;
  assert.deepEqual(scripts,approved,file+' script order');
  assert.deepEqual(bindings.filter(x=>!/daytrade|nextDayRefresh/i.test(x)),expected.protectedButtons,file+' original non-daytrade buttons');
  assert.deepEqual(bindings.filter(x=>/daytrade|nextDayRefresh/i.test(x)),expected.daytradeButtons,file+' approved daytrade buttons');
  const copy='./report-beginner-copy-v88.js';
  assert.equal(scripts.filter(x=>x===copy).length,1);
  const consumers=file==='index.html'?['./research-report-v1.js','./research-v83/stock-simple-report.js','./research-v83/market-simple-report.js']:['research-v83/market-simple-report.js'];
  for(const consumer of consumers){
   assert.ok(scripts.indexOf(consumer)>scripts.indexOf(copy),consumer+' must load after shared copy');
   const source=fs.readFileSync(path.join(root,consumer),'utf8');
   assert.match(source,/ShitouReportCopyV88/);assert.match(source,/Copy\.line\(value\)/);
  }
  if(file==='index.html'){
   assert.equal(scripts.filter(s=>s==='./nextday-daytrade-ui-v1.js').length,1);
   assert.ok(!scripts.includes('./daytrade-r11-performance.js'));
   for(const dep of ['./research-report-v1.js','./research-v83/stock-simple-report.js'])assert.ok(scripts.indexOf(dep)<scripts.indexOf('./strategy-extensions-v1.js'));
  }else{
   for(const dep of ['./price-action-context-v1.js','./indicator-shadow-v1.js','./kline-attack-v90.js'])assert.ok(scripts.indexOf(dep)<scripts.indexOf('research-v83/market.js'),dep+' must load before market startup');
  }
 }
});
