'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),C=require('../../four-models-research-v1.js'),R=require('../../research-report-v1.js');
const fixture={stock:'6690',name:'Acer Cyber Security Inc.',closeDate:'2026-10-22',completed:false};
test('English corporate full name never leaks to four-strategy display fallback',()=>{
 const had=globalThis.momentumSafeStockNameV377712,raw=C.evaluate(fixture);
 assert.equal(raw.name,'股票6690（名稱待核對）');
 globalThis.momentumSafeStockNameV377712=()=> '安碁資訊';
 try {const localized=C.evaluate(fixture);assert.equal(localized.name,'安碁資訊');assert.match(R.text(localized),/^安碁資訊（6690）/m);}
 finally{if(had===undefined)delete globalThis.momentumSafeStockNameV377712;else globalThis.momentumSafeStockNameV377712=had;}
});
test('compact report prints essential information and retains manually entered alert hints',()=>{
 const a={name:'安碁資訊',code:'6690',date:'2026-10-22',state:'OVEREXTENDED',families:{PRICE_STRUCTURE:true,TREND_MA:true},originalB:77.13,researchBreakoutPrice:78.40,originalInvalidation:70,risks:['追高警戒'],dataQuality:{complete:false},foundation:{alertPlan:{priceAbove:{input:77.1,alreadyCrossed:true},priceBelow:{input:70},dayGainPercentInput:5,dayLossPercentInput:5}}};
 const text=R.text(a);for(const field of ['現況','研究重點','關鍵價位','風險','資料狀態','摘要結論','盤後已越過原價位'])assert.ok(text.includes(field),field);
 assert.ok(!text.includes('undefined'));assert.ok(!text.includes('Acer Cyber Security'));
});
test('full-bleed iPhone image layout keeps enlarged text inside safe bounds',()=>{
 const ctx={font:'',measureText(s){const n=/\b(\d+)px/.exec(this.font),size=Number(n?.[1]||56);return {width:[...String(s)].reduce((w,c)=>w+(/[^\x00-\xff]/.test(c)?size:size*.65),0)}}};
 const doc={createElement(name){assert.equal(name,'canvas');return {getContext:()=>ctx}}};
 const a={name:'安碁資訊',code:'6690',date:'2026-10-22',state:'HEALTHY_PULLBACK',families:{PRICE_STRUCTURE:true,TREND_MA:true,VOLUME:true},originalB:185,researchBreakoutPrice:191.5,originalInvalidation:172.5,risks:['高乖離追價風險','成交量仍需確認','長上影'],dataQuality:{complete:false},foundation:{dualScanContext:{modeA:{checks:[]},modeB:{checks:[]}},alertPlan:{priceAbove:{input:185},priceBelow:{input:172.5},dayGainPercentInput:5,dayLossPercentInput:5}}};
 const p=R.pages(a,{document:doc,displayCode:'V8.2.2-R4'});
 assert.ok(p.length>=1&&p.length<=3);
 p.forEach(page=>{const audit=JSON.parse(page.dataset.researchAudit);assert.equal(audit.width,1284);assert.ok(audit.height>=2778);assert.equal(audit.minFont,34);assert.equal(audit.noClipping,true);assert.ok(audit.bodyBottom<=audit.height-150);});
});
test('frontend and report declare the current release and local assets use explicit cache versions',()=>{
 const html=require('../build-frontend-v924.cjs').stampRelease(fs.readFileSync(path.join(root,'index.html'),'utf8'));const v=require('../../version-v50.js');
 assert.match(v.displayCode,/^(?:V8\.(?:2\.\d+|3|4|5|6(?:\.\d+)?|7(?:\.\d+)?|8)|V9\.(?:[0-9]|(?:[12][0-9]|3[0-9]|4[0-35789]|5[013456789]|6[0123456]))(?:\.\d+)?)(?:-R\d+)?$/);assert.equal(v.fileVersion,v.displayCode);
 assert.equal(html.match(/<title>([^<]+)<\/title>/)?.[1],v.displayRelease);
 const src=fs.readFileSync(path.join(root,'research-report-v1.js'),'utf8');
 assert.match(src,/displayCode=globalThis\.ShitouReleaseV50\?\.displayCode/);
 const assets=[...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="(\.\/[^"\s]+)"/g)].map(m=>m[1]);
 const exact=(file,key)=>assert.deepEqual(assets.filter(x=>x.split('?')[0]==='./'+file),['./'+file+'?v='+key],file);
 exact('version-v50.js',v.displayCode+'-RELEASE1');
 // Prerelease chips assets have their own exact tags; the displayed release and
 // the cache allowlist for all unrelated scripts remain unchanged.
 const chipsPreview=new Map([['./chips-health-v935.js','V9.35-P0'],['./chips-health-panel-v935.js',['V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v.displayCode)?'V9.42-STOCKLINK1':'V9.35-RELEASE1']]);
 for(const [file,key] of chipsPreview)exact(file.slice(2),key);
 for(const file of ['four-models-research-v1.js','research-integration-v1.js','research-report-v1.js','research-v83/market-simple-report.js','research-v83/market.js','research-v83/stock-simple-report.js','stock-audit-alert-v82.js','strategy-extensions-v1.js'])exact(file,v.displayCode+(file==='research-integration-v1.js'&&['V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v.displayCode)?'-ENGULF1':file==='strategy-extensions-v1.js'&&['V9.64','V9.65','V9.66'].includes(v.displayCode)?'-COURSE1-ATR1-LIFE1':file==='strategy-extensions-v1.js'&&['V9.61','V9.62','V9.63'].includes(v.displayCode)?'-COURSE1-ATR1':file==='strategy-extensions-v1.js'&&v.displayCode==='V9.60'?'-COURSE1':file==='strategy-extensions-v1.js'&&['V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v.displayCode)?'-ENTRY1-SCENARIO1-PATTERN1-PRICE2-B2PROG1'+(['V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v.displayCode)?'-REVIEW958':''):file==='strategy-extensions-v1.js'&&v.displayCode==='V9.51'?'-ENTRY1':file==='strategy-extensions-v1.js'&&['V9.43','V9.45'].includes(v.displayCode)?'-RANKSHARE1':file==='strategy-extensions-v1.js'&&v.displayCode==='V9.42'?'-AISCREEN1':file==='strategy-extensions-v1.js'&&v.displayCode==='V9.41'?'-ETF1':file==='strategy-extensions-v1.js'&&v.displayCode==='V9.40'?'-SELECTION1':file==='strategy-extensions-v1.js'&&v.displayCode==='V9.39'?'-STOCK1':file==='strategy-extensions-v1.js'&&v.displayCode==='V9.38'?'-RISK1':file==='strategy-extensions-v1.js'&&v.displayCode==='V9.37'?'-READ1':'-RESEARCH1'));
 for(const file of ['market-report-comfort-v864.js','market-report-refresh-v864.js'])exact(file,v.reportPreviewCacheVersion);
 const legacy=new Map([
  ...['research-v83/workspace-v831.css','ux-enhance-v1.js'].map(file=>['./'+file,'9.1LX']),
  ...['ui-polish-v85.js','enhanced-macd-v923.js','macd-plus-filter-v1.js','macd-plus-ui-v1.js','main-force-lifeline-v97.css','restaurant-filter-v1.js','research-chart-layout-v921.js','research-life-source-audit-v932.js','kline-life-03-core-v1.js','kline-life-03-report-v1.js','kline-life-03-pages-v94.js','life-line-visual-v972.js','main-force-lifeline-core-v97.js','main-force-lifeline-scanner-v97.js','main-force-lifeline-ranking-v971.js','main-force-lifeline-report-v97.js','main-force-lifeline-ui-v97.js','kline-attack-v90.js','kline-attack-report-v90.js'].map(file=>['./'+file,'INTEGRATED1'])
 ]);
 for(const url of assets){
  if(!/\.(?:js|css)\?v=/.test(url))continue;
  const [file,key]=url.split('?v=');
  if(legacy.has(file)&&legacy.get(file)===key||chipsPreview.get(file)===key)continue;
  assert.match(url,/\?v=(?:V8\.(?:2\.\d+|3(?:\.1)?|4|5|6(?:\.\d+)?|7(?:\.\d+)?|8)|V9\.(?:[0-9]|(?:[12][0-9]|3[0-9]|4[0-35789]|5[013456789]|6[0123456]))(?:\.\d+)?)(?:-R\d+)?(?:-[A-Z0-9]+(?:\.[0-9]+)*)*$/,url);
 }
 const css=fs.readFileSync(path.join(root,'research-mobile-v1.css'),'utf8');assert.match(css,/research-stock-card/);assert.match(css,/@media\(max-width:600px\)/);
});

