'use strict';
const {chromium}=require('playwright-core');
const {readFileSync,existsSync,statSync}=require('node:fs');
const path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const staged=require('../build-frontend-v924.cjs').build(readFileSync(path.join(root,'index.html'),'utf8'),{deferFuture:true});
const assets=new Map(staged.files.map(x=>[x.name,x.content]));
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml'};
const base=process.env.V943_SITE||'https://quant-dashboard-v943.test/';
const currentRelease=require('../../version-v50.js').displayCode;
const scheduledDate=require('../../data/market/latest.json').tradeDateIso;
const targets=['index.html','market-outlook.html','risk-outlook.html','etf-holdings.html','ai-screen-v942.html'];
// Reproduce the exact legacy card classes causing dark rectangles + dark text
// in the light theme. Pure presentation fixture; no market data or score edits.
async function assertReadableLegacyCards(page,width) {
 const result=await page.evaluate(()=>{
  const host=document.createElement('section');
  host.style.cssText='position:absolute;left:0;top:0;width:min(360px,calc(100vw - 12px));max-width:100%;pointer-events:none;background:var(--bg-surface);z-index:-1;';
  host.innerHTML=`<section id="stockChipsCardV90" class="panel stock-chips-card"><div class="stock-chips-streaks"><span class="chips-streak chips-streak-sell">外資連3日賣</span><span class="chips-streak chips-streak-buy">投信連14日買</span></div><div class="stock-chips-grid"><div class="stock-chips-kpi"><div class="k">外資及陸資</div><div class="v chips-sell">-1,713.07 張</div><div class="s">估 -4.77億｜5日 +12,554.529 張</div></div><div class="stock-chips-kpi"><div class="k">投信</div><div class="v chips-buy">+1,488 張</div><div class="s">估 +4.14億</div></div><div class="stock-chips-kpi"><div class="k">自營商</div><div class="v chips-sell">-350.537 張</div><div class="s">估 -0.98億</div></div><div class="stock-chips-kpi is-total"><div class="k">三大法人合計</div><div class="v chips-sell">-575.607 張</div><div class="s">今日 -1.60億</div></div></div><div class="stock-chips-chart-wrap"><div class="stock-chips-chart-head"><span>近20交易日買賣超趨勢</span></div><svg class="stock-chips-svg" viewBox="0 0 680 128"><line x1="10" x2="670" y1="58" y2="58"/><rect x="20" y="16" width="20" height="42" fill="#fb7185"/><rect x="70" y="58" width="20" height="42" fill="#34d399"/><text x="40" y="122" fill="#64748b">2026-12-24</text></svg></div></section><section data-wave-export-kind="stock"><strong>個股波浪分析圖片</strong><button>波浪分析圖片</button></section><button id="copyNewbieButton" class="copy-btn">新手看這邊</button><details open id="chipsPeriodicV935" class="chips-detail-panel"><summary>板塊泡泡圖</summary><button style="color:inherit;background:#102233;border:1px solid #947541">半導體業｜加速流入</button></details><details open id="chipsHeatmapV935" class="chips-detail-panel"><summary>熱力圖</summary><table data-heat-grid style="color:#fff"><caption>估算法人淨買賣超</caption><tbody><tr><td>資料</td></tr></tbody></table></details><details open id="chipsInstitutionsV935" class="chips-detail-panel"><summary>三大法人</summary><figure><ul><li style="color:#7bc0ff">外資</li><li style="color:#e6ba6d">投信</li><li style="color:#d7a8f1">自營商</li><li style="color:#f3f4f6">合計</li></ul><svg data-institution-chart viewBox="0 0 328 176"><text x="5" y="20" fill="#f7efd9">法人累計</text></svg></figure><button disabled>核對產業個股</button></details>`;
  document.body.append(host);
  function rgb(s){const m=s.match(/rgba?\(([^)]+)\)/);if(!m)throw Error('unsupported color '+s);const a=m[1].split(/[ ,/]+/).map(Number);return [a[0],a[1],a[2],a[3]??1];}
  const mix=(f,b)=>f.slice(0,3).map((v,i)=>v*f[3]+b[i]*(1-f[3])).concat(1);
  const luminance=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  const effective=e=>{let layers=[];for(let p=e;p;p=p.parentElement)layers.unshift(p);return layers.reduce((b,p)=>mix(rgb(getComputedStyle(p).backgroundColor),b),[255,255,255,1]);};
  const readable=(selector,svg=false)=>Array.from(host.querySelectorAll(selector)).map(e=>({label:e.textContent,contrast:contrast(mix(rgb(svg?getComputedStyle(e).fill:getComputedStyle(e).color),effective(e)),effective(e))}));
  const light=document.documentElement.dataset.siteTheme==='light';
  const checked=[...readable('#stockChipsCardV90 .k,#stockChipsCardV90 .s,#stockChipsCardV90 .v,#stockChipsCardV90 .chips-streak,#stockChipsCardV90 .stock-chips-chart-head span'),...readable('#stockChipsCardV90 svg text',true)];
  if(light)checked.push(...readable('[data-wave-export-kind] strong,[data-wave-export-kind] button,#copyNewbieButton,#chipsPeriodicV935 button,#chipsHeatmapV935 caption,#chipsInstitutionsV935 figure li,#chipsInstitutionsV935 button:disabled'),...readable('#chipsInstitutionsV935 svg text',true));
  const chart=host.querySelector('.stock-chips-chart-wrap'),plot=chart.querySelector('svg'),total=host.querySelector('.stock-chips-kpi.is-total');
  const semantic=[getComputedStyle(host.querySelector('.chips-buy')).color,getComputedStyle(host.querySelector('.chips-sell')).color];
  const out={theme:light?'light':'dark',checked,gradient:getComputedStyle(total).backgroundImage,chartWidth:chart.clientWidth,plotWidth:plot.getBoundingClientRect().width,scrollWidth:chart.scrollWidth,semantic};
  host.remove();return out;
 });
 assert.ok(result.checked.length>=15);
 for(const label of result.checked)assert.ok(label.contrast>=4.5-1e-6,JSON.stringify({width,theme:result.theme,...label}));
 assert.equal(result.gradient,'none','legacy total gradient must not return');
 assert.notEqual(result.semantic[0],result.semantic[1],'Taiwan red/green semantic colors must remain distinct');
 if(width===390)assert.ok(result.plotWidth>=680&&result.scrollWidth>result.chartWidth,'mobile plot must be readable with its own horizontal scroll');
 console.log('V960_CONTRAST_PASS',width,result.theme,result.checked.length);
}
// Audit the rendered control palette, not only a few static style selectors.
// Reproduce the exact report-hub / summary / partial-data notice in the phone
// screenshot, including a late-rendered button with conflicting inline styles.
async function assertGoldControls(page,width,file,phase,fixture=false){
 const result=await page.evaluate(({fixture})=>{
  const selector='button,summary,select,input[type=button],input[type=submit],input[type=reset],[role=button],[role=tab],a.btn,a.mini-btn,a.copy-btn,a.image-btn,a.ux-btn,a.market-outlook-entry,.up-nav a,#mobileBottomDockV90 > a,#mobileStrategySheetV90 a,.mobile-bottom-dock a,header > a';
  let node;
  if(fixture){
   node=document.createElement('section');
   node.style.cssText='position:absolute;top:0;left:0;max-width:95%;background:#191c31;z-index:-1';
   node.innerHTML='<div class="ux-export-hub"><span class="ux-export-hub-title">強勢飆股報告匯出 / 分享（已收斂 8 項匯出）</span><div class="ux-export-hub-controls"><label> <input type="checkbox"> 防盜浮水印</label><button class="ux-btn" style="background:#171a30;color:#192c43"><span style="color:#192c43">複製文字</span></button><button class="ux-btn">生成圖片</button><button class="ux-btn" aria-expanded="true">展開全部選項</button><button disabled>停止</button></div></div><p class="copy-message">⚠️ 部分驗證，非全市場排名</p><details class="research-inline"><summary>③ 強勢飆股｜研究摘要</summary><p>研究文字保留</p></details>';
   document.body.append(node);
  }
  const expected=new Set(['rgb(27, 36, 53)','rgb(56, 67, 89)','rgb(48, 55, 71)']);
  const ink=new Set(['rgb(243, 220, 169)','rgb(211, 195, 163)']);
  const luminance=s=>s.match(/\d+/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
  const controls=[...document.querySelectorAll(selector)].filter(visible);
  const problems=[];
  for(const e of controls){
   const c=getComputedStyle(e),label=(e.textContent||e.value||e.getAttribute('aria-label')||e.id||e.tagName).trim().slice(0,50);
   if(!expected.has(c.backgroundColor)||!ink.has(c.color)||c.backgroundImage!=='none'||contrast(c.color,c.backgroundColor)<4.5||c.opacity!=='1')problems.push({label,tag:e.tagName,id:e.id,fg:c.color,bg:c.backgroundColor,image:c.backgroundImage,opacity:c.opacity});
   for(const x of e.querySelectorAll('span,strong,b,small,em,i')){
    if(!visible(x)||!x.textContent.trim()||x.closest(selector)!==e)continue;
    const t=getComputedStyle(x);if(!ink.has(t.color)||contrast(t.color,c.backgroundColor)<4.5)problems.push({nested:x.textContent.trim().slice(0,50),fg:t.color,bg:c.backgroundColor});
   }
  }
  if(node){
   for(const selector of ['.ux-export-hub-title','.ux-export-hub-controls label','.copy-message']){
    const e=node.querySelector(selector),c=getComputedStyle(e),bg=getComputedStyle(e.closest('.ux-export-hub')||e).backgroundColor;
    if(contrast(c.color,bg)<4.5||!ink.has(c.color))problems.push({selector,fg:c.color,bg});
   }
   const selected=node.querySelector('[aria-expanded=true]'),disabled=node.querySelector('button:disabled');
   if(getComputedStyle(selected).backgroundColor!=='rgb(56, 67, 89)'||getComputedStyle(disabled).borderStyle!=='dashed')problems.push({selection:'Selected / disabled must remain distinguishable'});
   node.remove();
  }
  return {count:controls.length,problems};
 },{fixture});
 assert.ok(result.count>0,file+' '+phase+' no controls examined');
 assert.deepEqual(result.problems,[],JSON.stringify({width,file,phase,...result}));
 console.log('V960_GOLD_CONTROLS_PASS',width,file,phase,result.count);
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
 try {
 for(const width of [390,1440]) {
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(!process.env.V943_SITE){
   await page.clock.setFixedTime(new Date(scheduledDate+'T12:20:00Z'));
   await page.route('**/*',async request=>{
    const url=new URL(request.request().url());
    if(url.origin!==new URL(base).origin)return request.abort();
    const name=url.pathname.slice(1)||'index.html', local=path.resolve(root,name);
    let body=name==='index.html'?staged.html:assets.get(name);
    if(body===undefined){
     if(!local.startsWith(root+path.sep)||!existsSync(local)||!statSync(local).isFile())return request.fulfill({status:404,body:''});
     body=readFileSync(local);
    }
    return request.fulfill({body,contentType:mime[path.extname(name)]||'application/octet-stream'});
   });
  }
  await page.addInitScript(()=>localStorage.setItem('shitou-agent-legacy-view-v943','mario'));
  for(const file of targets){
   await page.goto(new URL(file+'?verify=943',base).href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.documentElement.hasAttribute('data-quant943')&&getComputedStyle(document.body).backgroundColor==='rgb(241, 245, 250)');
   const toggle=page.getByRole('button',{name:'切換夜間模式',exact:true});
   await toggle.click();
   await page.waitForFunction(()=>getComputedStyle(document.body).backgroundColor==='rgb(11, 17, 30)');
   await assertGoldControls(page,width,file,'dark',file==='index.html');
   if(file==='index.html'){
    await page.reload({waitUntil:'domcontentloaded'});
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.siteTheme),'original');
   }
   await page.getByRole('button',{name:'切換日間模式',exact:true}).click();
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.siteTheme),'light');
   await assertGoldControls(page,width,file,'light',file==='index.html');
   assert.equal(await page.locator('.mario-world-decoration').count(),0);
   assert.ok((await page.title()).includes(currentRelease),file+' title should show '+currentRelease);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),file+' horizontal overflow '+width);
   if(file==='index.html'){
    await page.locator('[data-mdock="strategies"]').click();
    const nHook=page.locator('#mobileStrategySheetV90 a[href="./n-hook-ma10.html"]');
    await nHook.waitFor();
    assert.equal(await nHook.count(),1);
    assert.ok((await nHook.boundingBox()).height>=44,'10th strategy should have a 44 px touch target');
    assert.ok(await nHook.isVisible(),'10th strategy entry should be visible inside strategy sheet');
    for(const tab of ['squeeze','flag','s13','s14','filters','perf'])assert.ok(await page.locator('#mobileStrategySheetV90 a[href="./quant-strategies.html?tab='+tab+'"]').isVisible(),tab);
    await page.keyboard.press('Escape');
    await page.locator('.quant-disclosures > summary').click();
    assert.match(await page.locator('.quant-disclosures').innerText(),/尚無可驗證/);
    assert.ok(await page.locator('#stockInput').count());
    assert.ok(await page.locator('#marioThemeToggle').count());
    await page.waitForFunction(()=>globalThis.ShitouStockJumpV940&&document.querySelector("[data-ai-screen-nav]")&&document.querySelector("[data-etf-holdings-nav]"));
    assert.ok(await page.evaluate(()=>Boolean(window.ShitouSelectionEvidenceV1 && window.ShitouSelectionDataV2 && window.ShitouSelectionDecisionV2)));
    if(width===390){
     await page.waitForFunction(()=>document.querySelectorAll('#mobileBottomDockV90 > *').length===7);
     const dock=page.locator('#mobileBottomDockV90');
     const rects=await dock.locator(':scope > *').evaluateAll(items=>items
      .map(el=>({label:el.querySelector('span').textContent,...el.getBoundingClientRect().toJSON()}))
      .sort((a,b)=>a.top-b.top||a.left-b.left));
     assert.deepEqual(rects.map(r=>r.label),['大盤','個股','籌碼','策略','ETF 持股','AI 篩選','情緒波動']);
     assert.ok(rects.every(r=>r.width>=44 && r.height>=44),'comfortable touch targets');
     assert.ok(rects.slice(0,4).every(r=>r.top===rects[0].top));
     assert.ok(rects.slice(4).every((r,i)=>r.top===rects[4].top && r.top>=rects[0].bottom && r.left===rects[i].left));
     assert.ok(await page.evaluate(()=>parseFloat(getComputedStyle(document.body).paddingBottom)>=document.querySelector('#mobileBottomDockV90').offsetHeight),'content clears both rows');
     await dock.locator('[data-mdock=stock]').tap();
     await page.locator('#stockInput').fill('2379');
     await page.locator('#clearInputButton').tap();
     assert.equal(await page.locator('#stockInput').inputValue(),'');
     const menu=dock.locator('[data-mdock=strategies]');
     await menu.tap();
     assert.equal(await menu.getAttribute('aria-expanded'),'true');
     await page.keyboard.press('Escape');
     assert.equal(await menu.getAttribute('aria-expanded'),'false');
     await page.setViewportSize({width:760,height:350});
     await menu.tap();
     await page.locator('[data-msheet-filter=custom-tangled-ma]').tap();
     assert.equal(await page.evaluate(()=>document.body.dataset.workspaceFilterV831),'custom-tangled-ma');
     await page.setViewportSize({width,height:900});
     await dock.locator('[data-mdock=market]').tap();
    }
    await assertReadableLegacyCards(page,width);
    await page.getByRole('button',{name:'切換夜間模式',exact:true}).click();
    await assertReadableLegacyCards(page,width);
    await page.getByRole('button',{name:'切換日間模式',exact:true}).click();
    assert.equal(await page.evaluate(()=>ShitouMarioTheme.canvasActive(document.createElement('canvas'))),false);
    await page.evaluate(()=>{ShitouMarioTheme.apply('original');globalThis.canvasInDark=ShitouMarioTheme.canvasActive(document.createElement('canvas'));ShitouMarioTheme.apply('light');});
    assert.equal(await page.evaluate(()=>globalThis.canvasInDark),false,'dark web switch must not recolor canvas');
   }else if(file==='market-outlook.html'){
    for(const id of ['marketSimpleAnalysisButton','marketSimpleAnalysisWatermarkButton','market-refresh'])assert.ok(await page.locator('#'+id).count(),id);
   }else if(file==='risk-outlook.html'){
    await page.locator('.risk938-chart').waitFor();
    const checks=page.locator('.risk938-chart input[type=checkbox]');
    assert.equal(await checks.count(),3);
    const current=await checks.first().isChecked();
    await checks.first().setChecked(!current);
    assert.notEqual(await checks.first().isChecked(),current);
   }else if(file==='etf-holdings.html'){
    await page.waitForFunction(()=>document.querySelector('#etf-fund option[value="00406A"]'));
    const select=page.locator('#etf-fund');
    await select.selectOption('00406A');
    assert.equal(await select.inputValue(),'00406A');
   }else if(file==='ai-screen-v942.html'){
    await page.locator('#ai-query').click();
    await page.locator('#ai-funnel li').first().waitFor();
    assert.equal(await page.locator('#ai-funnel li').count(),4);
   }
   await assertGoldControls(page,width,file,'loaded-light',file==='index.html');
  }
  for(const colorScheme of ['light','dark']){
   await page.emulateMedia({colorScheme});
   for(const file of ['n-hook-ma10.html','quant-strategies.html']){
    await page.goto(new URL(file+'?verify=960',base).href,{waitUntil:'domcontentloaded'});
    assert.ok((await page.title()).includes(currentRelease),file);
    const c=await page.evaluate(()=>{
     const rgb=s=>s.match(/\d+/g).slice(0,3).map(Number);
     const lum=a=>a.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
     const b=getComputedStyle(document.body),f=lum(rgb(b.color)),g=lum(rgb(b.backgroundColor));return(Math.max(f,g)+.05)/(Math.min(f,g)+.05);
    });
    assert.ok(c>=4.5,file+' '+colorScheme+' contrast '+c);
    await assertGoldControls(page,width,file,colorScheme);
    if(file==='quant-strategies.html'){
     for(const [tab,id,other] of [['s13','回檔再轉強（多）','爆量三日未創高（空）'],['s14','爆量三日未創高（空）','回檔再轉強（多）']]){
      await page.goto(new URL(file+'?tab='+tab,base).href,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(t=>!document.querySelector('#panel-'+t).hidden&&!/正在載入|核對最近/.test(document.querySelector('#status').textContent),tab);
      assert.equal(await page.locator('[data-tab='+tab+']').getAttribute('aria-selected'),'true');
      const status=await page.locator('#status').innerText(),list=page.locator('#list-'+tab);
      if(status.includes('尚未核驗'))assert.equal(await list.locator('.card').count(),0);
      else {const content=await list.innerText();assert.ok(content.includes(id));assert.ok(!content.includes(other));assert.match(content,tab==='s13'?/正式盤後觀察.*等待確認/:/不列可放空名單/);}
     }
     const filters=page.locator('[data-tab=filters]');
     await filters.click();
     await page.waitForFunction(()=>!document.querySelector('#panel-filters').hidden&&!document.querySelector('#status').textContent.includes('核對最近'));
     const status=await page.locator('#status').innerText();
     if(status.includes('尚未核驗'))assert.equal(await page.locator('#list-filters .card').count(),0);
     else {assert.match(status,/盤後/);assert.match(await page.locator('#list-filters').innerText(),/回檔再轉強（多）/);assert.match(await page.locator('#list-filters').innerText(),/爆量三日未創高（空）/);assert.match(await page.locator('#list-filters').innerText(),/非老師原始公式/);}
    }
   }
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('QUANT_V943_PASS',width,targets.length);
 }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
