'use strict';
// Build a candidate in an isolated directory, never overwrite the canonical source.
// Classic scripts retain their original lexical scope and relative execution order.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const VERSION='V9.24-PERF1';
const release=require('../version-v50.js');
function stampRelease(html){
  if(!['V9.35','V9.36','V9.37','V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(release.displayCode))return html;
  const v=release.displayCode,quant=['V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v);
  const stamp=(a,b)=>{
    const oldCount=html.split(a).length-1,newCount=html.split(b).length-1;
    if(a!==b&&oldCount===0&&newCount===1)return;
    assert.equal(oldCount,1,'release template marker must be unique: '+a);
    assert.equal(newCount,a===b?1:0,'display release marker must not be duplicated: '+b);
    html=html.replace(a,b);
  };
  const template=['V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v)?'V9.37':'V9.34';
  stamp('<title>石頭少爺Agent '+template+'</title>','<title>石頭少爺Agent '+v+'</title>');
  stamp('<span class="ui-release-short">'+template+'</span>','<span class="ui-release-short">'+v+'</span>');
  stamp('ux-enhance-v1.js?v=9.1LX','ux-enhance-v1.js?v='+v+'-SESSION1');
  stamp('version-v50.js?v='+template+'-RELEASE1','version-v50.js?v='+v+'-RELEASE1');
  stamp('scan-report-rsi-v5328.js?v=V8.7.2','scan-report-rsi-v5328.js?v='+v+'-CALENDAR1');
  stamp('chips-health-panel-v935.js?v=V9.35-P2I','chips-health-panel-v935.js?v=V9.35-RELEASE1');
  if(v==='V9.42'||quant){
    stamp('chips-sector-ui-v1.js?v=V9.30-CHIPS-OFFICIAL3','chips-sector-ui-v1.js?v=V9.42-STOCKLINK1');
    stamp('chips-health-panel-v935.js?v=V9.35-RELEASE1','chips-health-panel-v935.js?v=V9.42-STOCKLINK1');
  }
  // Bust presentation/reader entry tags; no script bytes or ranking rules are rewritten.
  html=html.replace(/\?v=V9\.(?:34|37)-RESEARCH1(?="|')/g,'?v='+v+'-RESEARCH1');
  if(v==='V9.36')stamp('market-life-ui-v96.js?v=V9.30-IMAGE-HOTFIX1','market-life-ui-v96.js?v=V9.36-LABELS1');
  if(v==='V9.37')stamp('market-life-ui-v96.js?v=V9.37-LABELS1','market-life-ui-v96.js?v=V9.37-READ1');
  if(['V9.37','V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))stamp('strategy-extensions-v1.js?v='+v+'-RESEARCH1','strategy-extensions-v1.js?v='+v+((v==='V9.42'||quant)?'-AISCREEN1':v==='V9.41'?'-ETF1':v==='V9.40'?'-SELECTION1':v==='V9.39'?'-STOCK1':v==='V9.38'?'-RISK1':'-READ1'));
  if(['V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v)){
    stamp('market-life-ui-v96.js?v=V9.37-LABELS1','market-life-ui-v96.js?v='+v+'-READ1');
  }
  if(['V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))for(const [asset,old] of Object.entries({
    'strong-stock-ui-v47.js':'V9.31.1-STREAMSCAN4','macd-plus-ui-v1.js':'V9.33-SIX-RANK1',
    'nextday-daytrade-ui-v1.js':'V9.33-NEXTDAY1','main-force-lifeline-ui-v97.js':'V9.33-SCAN-CACHE1',
    'strategy-low-base-ui-v929.js':'V9.33-SCAN-CACHE1'
  }))stamp(asset+'?v='+old,asset+'?v=V9.40-SELECTION1');
  if(['V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))stamp('nextday-daytrade-ui-v1.js?v=V9.40-SELECTION1','nextday-daytrade-ui-v1.js?v=V9.51-MOBILE2-SCENARIO1');
  if(quant)stamp('strategy-low-base-ui-v929.js?v=V9.40-SELECTION1','strategy-low-base-ui-v929.js?v=V9.43-QUICK1-RANK');
  if(quant)stamp('main-force-lifeline-ui-v97.js?v=V9.40-SELECTION1','main-force-lifeline-ui-v97.js?v=V9.43-LIFEQUICK1-RANK');
  if(quant){
    stamp('strategy-extensions-v1.js?v='+v+'-AISCREEN1','strategy-extensions-v1.js?v='+v+(['V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v)?'-VOLUME1':'-RANKSHARE1'));
    if(['V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))stamp('strategy-extensions-v1.js?v='+v+'-VOLUME1','strategy-extensions-v1.js?v='+v+'-ENTRY1-SCENARIO1-PATTERN1-PRICE2-B2PROG1'+(['V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v)?'-REVIEW958':''));
    if(v==='V9.51')stamp('strategy-extensions-v1.js?v=V9.51-VOLUME1','strategy-extensions-v1.js?v=V9.51-ENTRY1');
    stamp('<html lang=', '<html data-quant943 lang=');
    stamp('research-integration-v1.js?v='+v+'-RESEARCH1','research-integration-v1.js?v='+v+'-ENGULF1');
    stamp('mario-theme-v930.js?v=V9.34-RELEASE1','mario-theme-v930.js?v=V9.51-DAY1');
    stamp('<link rel="stylesheet" href="./mario-theme-v930.css?v=V9.30-1">','<link rel="stylesheet" href="./mario-theme-v930.css?v=V9.51-DAY1">\n<link rel="stylesheet" href="./quant-dashboard-v943.css?v=V9.65-GOLD3">\n<script defer src="./quant-dashboard-v943.js?v=V9.43-QUANT1-NHOOK2"></script>');
  }
  if(v==='V9.45'||['V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))for(const [asset,previous] of Object.entries({
    'viewport-mode-v90.js':'V9.31.1',
    'ui-polish-v85.js':'INTEGRATED1',
    'research-v83/workspace-v831.js':'V9.31-THREE-GATE1'
  }))stamp(asset+'?v='+previous,asset+'?v='+(['V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v)?'V9.51-MOBILE1':'V9.45-STRATEGY1'));
  if(['V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))for(const [asset,old] of Object.entries({'strong-stock-ui-v47.js':'V9.40-SELECTION1','macd-plus-ui-v1.js':'V9.40-SELECTION1','nextday-daytrade-ui-v1.js':'V9.51-MOBILE2-SCENARIO1','strategy-low-base-ui-v929.js':'V9.43-QUICK1-RANK','main-force-lifeline-ui-v97.js':'V9.43-LIFEQUICK1-RANK'}))stamp(asset+'?v='+old,asset+'?v='+v+'-LIQUIDITY1'+(['strong-stock-ui-v47.js','macd-plus-ui-v1.js'].includes(asset)?'-REVIEW958':''));
  if(['V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))for(const [asset,old] of Object.entries({
    'strategy-extensions-v1.js':v+'-ENTRY1-SCENARIO1-PATTERN1-PRICE2-B2PROG1-REVIEW958',
    'main-force-lifeline-ui-v97.js':v+'-LIQUIDITY1',
    'strategy-low-base-ui-v929.js':v+'-LIQUIDITY1',
    'viewport-mode-v90.js':'V9.51-MOBILE1',
    'ui-polish-v85.js':'V9.51-MOBILE1',
    'research-v83/workspace-v831.js':'V9.51-MOBILE1'
  }))stamp(asset+'?v='+old,asset+'?v='+v+'-COURSE1');
  if(['V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))for(const asset of ['viewport-mode-v90.js','ui-polish-v85.js'])stamp(asset+'?v='+v+'-COURSE1',asset+'?v='+v+'-STRATEGY14');
  if(['V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))stamp('strategy-extensions-v1.js?v='+v+'-COURSE1','strategy-extensions-v1.js?v='+v+'-COURSE1-ATR1');
  if(['V9.64','V9.65','V9.66'].includes(v))stamp('strategy-extensions-v1.js?v='+v+'-COURSE1-ATR1','strategy-extensions-v1.js?v='+v+'-COURSE1-ATR1-LIFE1');
  if(['V9.64','V9.65','V9.66'].includes(v))stamp('kronos-future-report-v1.js?v=V8.8-NATIVE3','kronos-future-report-v1.js?v=V8.8-NATIVE5-CHRONOS1-OPEN1');
  if(v==='V9.65'||v==='V9.66')for(const asset of ['viewport-mode-v90.js','ui-polish-v85.js'])stamp(asset+'?v='+v+'-STRATEGY14',asset+'?v='+v+'-STRATEGY14-CONTEXT1');
  return html;
}
const optional=['kronos-future-core-v1.js','kronos-future-share-config-v873.js','kronos-future-shares-v873.js','kronos-future-report-v1.js'];
function build(source,{deferFuture=false}={}){
  const files=[],moves=[],deferred=[];let js=0,css=0;
  let html=source.replace(/<script>([\s\S]*?)<\/script>|<style>([\s\S]*?)<\/style>/g,(tag,body,style)=>{
    const isJs=body!==undefined,content=isJs?body:style;
    if(isJs&&/\bdocument\.(?:currentScript|write|writeln)\b|\bimport\.meta\b/.test(content))throw Error('Inline script is not safe to relocate without individual review');
    const name='index-inline-v924-'+(isJs?'js-'+String(++js).padStart(2,'0')+'.js':'css-'+String(++css).padStart(2,'0')+'.css');
    const digest=sha(content), url='./'+name+'?v='+VERSION+'-'+digest.slice(0,12);
    const replacement=isJs?'<script src="'+url+'"></script>':'<link rel="stylesheet" href="'+url+'">';
    files.push({name,content,bytes:Buffer.byteLength(content),sha256:digest});
    moves.push({original:tag,replacement});return replacement;
  });
  assert.equal(js,13,'unexpected original inline JS inventory');
  assert.equal(css,2,'unexpected original inline CSS inventory');
  if(deferFuture) for(const name of optional){
    const re=new RegExp('<script src="\\./'+name.replace(/\./g,'\\.')+'\\?v=[^"]+"></script>','g');
    const matches=[...html.matchAll(re)];
    assert.equal(matches.length,1,name+' must exist exactly once in the original order');
    const original=matches[0][0],replacement=original.replace('></script>',' defer></script>');
    html=html.replace(original,replacement);deferred.push({name,original,replacement});
  }
  let restored=html;
  for(const d of deferred)restored=restored.replace(d.replacement,d.original);
  for(const move of moves)restored=restored.replace(move.replacement,move.original);
  assert.equal(restored,source,'original text, inline bytes or script position changed');
  // The original byte-preserving split is verified before stamping the visible release labels.
  html=stampRelease(html);
  // These classic scripts must run before the scanners capture their globals.
  // Keep each original script boundary and execution position in the HTML.
  const dependencies=['price-action-context-v1','selection-evidence-v1','worker-data-contract-v1',
    'research-source-evidence-v1','selection-data-v2','selection-decision-v2'];
  for(const name of dependencies){
    const tags=html.match(/<script src="[^"]+"><\/script>/g).filter(tag=>tag.startsWith('<script src="./'+name+'.js?'));
    assert.equal(tags.length,1,'Missing scanner dependency '+name);
    const code=fs.readFileSync(path.join(__dirname,'..',name+'.js'),'utf8');
    assert.doesNotMatch(code,/<\/script|currentScript|import\.meta/i);
    html=html.replace(tags[0],()=>'<script data-source="'+name+'.js">'+code+'</script>');
  }
  return {html,files,manifest:{version:VERSION,sourceBytes:Buffer.byteLength(source),htmlBytes:Buffer.byteLength(html),sourceSha256:sha(source),htmlSha256:sha(html),js,css,deferred:deferred.map(x=>x.name),assets:files.map(({content,...meta})=>meta),originalReconstructionIdentical:true}};
}
if(require.main===module){
  const root=path.resolve(__dirname,'..'),out=path.resolve(process.argv[2]||path.join(root,'../frontend-v924-stage'));
  if(out===root||out.startsWith(root+path.sep))throw Error('Stage must be outside the checkout; do not overwrite the source');
  const result=build(fs.readFileSync(path.join(root,'index.html'),'utf8'),{deferFuture:process.argv.includes('--defer-future')});
  fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'index.html'),result.html);
  for(const f of result.files)fs.writeFileSync(path.join(out,f.name),f.content);
  fs.writeFileSync(path.join(out,'frontend-v924-manifest.json'),JSON.stringify(result.manifest,null,2)+'\n');
  console.log(JSON.stringify(result.manifest));
}
module.exports={build,stampRelease};

