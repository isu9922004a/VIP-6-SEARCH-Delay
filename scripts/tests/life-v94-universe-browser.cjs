'use strict';
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]||'/tmp/v94-all-stocks'),studies=JSON.parse(fs.readFileSync(path.join(out,'studies.json'))),limit=Number(process.env.LIFE_LIMIT||studies.length),shards=Number(process.env.LIFE_SHARDS||1),shard=Number(process.env.LIFE_SHARD||0),selected=studies.slice(0,limit).filter((_,i)=>i%shards===shard);
(async()=>{const server=http.createServer((req,res)=>{const f=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!f.startsWith(root+path.sep)){res.writeHead(403);return res.end();}fs.readFile(f,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':f.endsWith('.js')?'application/javascript':f.endsWith('.html')?'text/html':'application/octet-stream'});res.end(e?'':b);});});await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;const rows=[],failures=[],saved=new Set();
try{browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/chromium'});const page=await browser.newPage({viewport:{width:428,height:926},deviceScaleFactor:3,isMobile:true,hasTouch:true});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.goto('http://127.0.0.1:'+server.address().port+'/index.html',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>globalThis.ShitouLifePages94);await page.evaluate(()=>document.fonts.ready);
for(const study of selected){try{const key=(study.event?.lifecycleState||study.lifecycleState)+'-'+(study.currentRole||'NONE'),save=!saved.has(key)||study.code==='8099';const result=await page.evaluate(async({study,save})=>{
 const pages=ShitouKlineLife03Report.pages(study),proto=CanvasRenderingContext2D.prototype,original=proto.fillText,originalRect=proto.fillRect,results=[];
 for(const p of pages){const text=[],rects=[];proto.fillRect=function(x,y,width,height){if(width>0&&width<200&&height>0)rects.push({x,y,width,height});return originalRect.call(this,x,y,width,height);};proto.fillText=function(v,x,y,...rest){const m=this.measureText(String(v));text.push({value:String(v),x:x-m.actualBoundingBoxLeft,y:y-m.actualBoundingBoxAscent,width:m.actualBoundingBoxLeft+m.actualBoundingBoxRight,height:m.actualBoundingBoxAscent+m.actualBoundingBoxDescent});return original.call(this,v,x,y,...rest);};let c;try{c=p.renderExportRegion();}finally{proto.fillText=original;proto.fillRect=originalRect;}
 const audit=JSON.parse(p.dataset.life94Audit),ctx=c.getContext('2d'),annotationPixels=audit.charts.map(chart=>{const a=chart.annotations,plot=chart.plot;const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));const equalRGB=(pixel,expected)=>expected.every((v,i)=>Math.abs(v-pixel[i])<=3);const equal=(pixel,color)=>equalRGB(pixel,rgb(color));// V9.4 audit stores semantic source colours; the released theme maps the actual pixels.
 const theme=c.dataset.reportTheme,semantic=t=>t.kind==='LATEST_CLOSE'?'#EDF6FF':t.referenceOnly?'#AFC2D5':t.role==='SUPPORT'?'#8FF5D3':'#FFD76A';
 const mapped=(color,role)=>theme==='mario'?ShitouMarioTheme.color(color,role):c.dataset.kachiNative==='1'?color:SunWukongKachiCanvasTheme.mapColor(color,role);
 const tags=a.tags.map(t=>{const expected=mapped(semantic(t),'fill'),actual=Array.from(ctx.getImageData(Math.floor(t.x+6),Math.floor(t.y+t.height/2),1,1).data).slice(0,3);return {kind:t.kind,role:t.role,color:t.color,expected,actual,semanticMatches:t.color===semantic(t),fillMatches:equal(actual,expected)};});
 let visible=0;const lineColor=a.line?mapped(semantic(a.line),'stroke'):null;
 if(a.line){
  const y=Math.round(a.line.anchorY),x0=Math.ceil(plot.x),end=Math.ceil(plot.x+plot.width);
  const actual=ctx.getImageData(x0,y,end-x0,1).data;
  let referencePixels=null;
  if(/^rgba\(/i.test(lineColor)){
   // Canvas exposes composited RGB, not the raw RGBA of the historical stroke.
   // Render only the same theme's backdrop, then composite a plain swatch at
   // the exact line coordinates. Do not base expectations on measured pixels.
   const sample=document.createElement('canvas');sample.width=c.width;sample.height=c.height;
   if(c.dataset.reportTheme)sample.dataset.reportTheme=c.dataset.reportTheme;
   if(c.dataset.kachiNative==='1')sample.dataset.kachiNative='1';
   const reference=sample.getContext('2d');reference.fillStyle='#0B2032';reference.fillRect(0,0,sample.width,sample.height);
   sample.dataset.kachiNative='1';
   reference.fillStyle=lineColor;reference.fillRect(x0,y,end-x0,1);
   referencePixels=reference.getImageData(x0,y,end-x0,1).data;
   sample.width=sample.height=1;
  }
  for(let i=0;i<actual.length;i+=4){
   const matches=referencePixels?equalRGB(actual.subarray(i,i+3),referencePixels.subarray(i,i+3)):equal(actual.subarray(i,i+3),lineColor);
   if(matches)visible++;
  }
 }
 return {theme,tags,line:a.line?{visible,sampled:Math.floor(plot.width),color:a.line.color,expected:lineColor,semanticMatches:a.line.color===semantic(a.line)}:null};}),clipped=text.filter(t=>t.width&&(t.x<-.5||t.x+t.width>c.width+.5||t.y<-.5||t.y+t.height>c.height+.5));const overlaps=[];for(let i=0;i<text.length;i++)for(let j=i+1;j<text.length;j++){const a=text[i],b=text[j];if(a.width>0&&b.width>0&&Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>1)overlaps.push([a,b]);}
 const candleDateOverlaps=text.filter(t=>/^\d{4}-\d{2}-\d{2}$/.test(t.value)).flatMap(t=>rects.filter(r=>Math.min(t.x+t.width,r.x+r.width)-Math.max(t.x,r.x)>1&&Math.min(t.y+t.height,r.y+r.height)-Math.max(t.y,r.y)>1).map(r=>({text:t,rect:r})));
 const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('PNG encode failed');const bytes=await blob.arrayBuffer(),view=new DataView(bytes),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');const png=save||clipped.length||overlaps.length||candleDateOverlaps.length?await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(blob);}):null;
 results.push({page:audit.page,pages:audit.pages,title:audit.title,width:c.width,height:c.height,pngWidth:view.getUint32(16),pngHeight:view.getUint32(20),bytes:blob.size,sha256:digest,signature:Array.from(new Uint8Array(bytes,0,8)),clipped,overlaps,candleDateOverlaps,annotationPixels,code:audit.model.code,date:audit.model.date,close:audit.model.close,line:audit.model.line,state:audit.model.lifecycleState,role:audit.model.currentRole,referenceOnly:audit.model.referenceOnly,charts:audit.charts,text:text.map(t=>t.value).join('\n'),png});c.width=c.height=1;}
 return results;
 },{study,save});
 for(const r of result){if(r.png){fs.writeFileSync(path.join(out,(r.clipped.length||r.overlaps.length?'FAIL-':'')+study.code+'-P'+String(r.page).padStart(2,'0')+'.png'),Buffer.from(r.png.split(',')[1],'base64'));saved.add(key);}delete r.png;
 assert.equal(r.width,1284);assert.equal(r.height,2778);assert.equal(r.pngWidth,1284);assert.equal(r.pngHeight,2778);assert.ok(r.bytes>10000);assert.deepEqual(r.signature,[137,80,78,71,13,10,26,10]);assert.equal(r.code,study.code);assert.equal(r.date,study.dataAsOf||study.date);assert.equal(r.close,study.close??null);assert.equal(r.line,study.event?.lifeLinePrice??null);assert.equal(r.state,study.lifecycleState);assert.equal(r.role,study.currentRole);assert.deepEqual(r.clipped,[],'clipped text');assert.deepEqual(r.overlaps,[],'overlapping text');assert.deepEqual(r.candleDateOverlaps,[],'date overlaps candle or volume');assert.doesNotMatch(r.text,/NaN|undefined|Infinity/);
 for(const pixels of r.annotationPixels){assert.ok(pixels.tags.every(t=>t.semanticMatches&&t.fillMatches),'price tag colour must match role and active theme: '+JSON.stringify(pixels));if(pixels.line){assert.ok(pixels.line.semanticMatches,'life-line semantic colour');assert.ok(pixels.line.visible/pixels.line.sampled>.25,'life-line must be clearly visible at its actual price: '+JSON.stringify(pixels.line));}}
 for(const chart of r.charts){const a=chart.annotations,p=chart.plot,tags=[...a.tags].sort((a,b)=>a.y-b.y);for(const [i,t]of tags.entries()){assert.ok(t.x+t.width<=1284-32&&t.y>=p.y&&t.y+t.height<=p.y+p.height);assert.ok(Math.abs(t.anchorY-(p.y+p.height-(t.price-chart.min)/(chart.max-chart.min)*p.height))<1e-6,'price anchor');if(i)assert.ok(tags[i-1].y+tags[i-1].height+12<=t.y+.001,'price tags overlap');}
 if(a.source){const source=study.validatedBars.find(b=>b.date===a.source.date);assert.equal(a.source.price,study.event.lifeLinePrice);assert.equal(a.source.price,study.event.side==='BULL'?source.low:source.high);}
 if(a.firstCross)assert.equal(a.firstCross.price,study.validatedBars.find(b=>b.date===a.firstCross.date).close);
 if(a.latest){assert.equal(a.latest.price,study.close);assert.equal(a.latest.date,study.date);}if(chart.title.startsWith('圖 B')&&study.event?.referenceOnly)assert.equal(a.line,null);}
}
 assert.match(result[0].title,/個股分析/);assert.match(result[1].title,/策略/);assert.match(result[2].title,/技術/);assert.equal(result[0].charts.length,1);assert.equal(result[2].charts.length,1);const allText=result.map(r=>r.text).join('\n');assert.match(result[1].text,/K3|K0/);if(study.sourceVolumeAudit?.uncertain){assert.match(allText,/成交量待核對，暫不作量能確認/);assert.doesNotMatch(allText,/成交量為前5日平均的 \d/);}if(study.event?.referenceOnly)assert.doesNotMatch(result[0].text,/目前上方壓力/);if(['BREAKOUT_HELD','RETEST_HELD'].includes(study.lifecycleState))assert.doesNotMatch(result[0].text,/尚未突破/);rows.push({code:study.code,status:'PASS',pages:result.map(({text,...r})=>r)});
 }catch(e){failures.push({code:study.code,reason:e.message});rows.push({code:study.code,status:'FAIL',reason:e.message});}
 if(rows.length%25===0){console.log('LIFE94_PNG_PROGRESS '+rows.length+'/'+selected.length+' failures='+failures.length);fs.writeFileSync(path.join(out,'v94-png-partial-'+shard+'.json'),JSON.stringify({rows,failures}));}}
const result={release:'V9.4',date:studies[0]?.date,totalUniverse:studies.length,shard,shards,expected:selected.length,checked:rows.length,encodedPNGs:rows.filter(r=>r.status==='PASS').reduce((s,r)=>s+r.pages.length,0),status:failures.length?'FAIL':'PASS',failures,rows,mobile:'Chromium iPhone 12 Pro Max simulation; not physical iPhone'};fs.writeFileSync(path.join(out,'v94-png-universe-'+shard+'.json'),JSON.stringify(result,null,2));assert.equal(failures.length,0,JSON.stringify(failures.slice(0,20)));console.log('LIFE94_PNG_UNIVERSE_PASS '+JSON.stringify({...result,rows:undefined}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}})().catch(e=>{console.error(e);process.exitCode=1;});
