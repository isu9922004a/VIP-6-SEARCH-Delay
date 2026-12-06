/* V9.15 index-only multi-event fork: original individual stock renderer untouched. */
(function(root,factory){
 const node=typeof module==='object'&&!!module.exports;
 const api=factory(node?require('./life-line-visual-v972.js'):root.ShitouLifeVisual972,node?require('./market-life-risk-v913.js'):root.ShitouMarketLifeRisk913,node?require('./life-line-intelligence-v913.js'):root.ShitouLifeIntelligence913);
 if(node)module.exports=api;else root.ShitouMarketLifeVisual913=api;
})(globalThis,function(Legacy,Risk,Info){
'use strict';
if(!Legacy||typeof Legacy.model!=='function'||!Risk||typeof Risk.evaluate!=='function'||!Info||typeof Info.evaluate!=='function')throw Error('缺少大盤 V9.15 風險模型或K3事件資料');
const RELEASE='V9.15',VERSION='MARKET_LIFE_VISUAL_V913',W=1284,H=2778,M=14,FOOT=2672;
const C={bg:'#FFFFFF',card:'#F7F9FB',card2:'#EEF3F7',ink:'#162B3C',muted:'#596674',mint:'#155E75',green:'#137443',gold:'#946200',orange:'#B45309',risk:'#B45309',blue:'#175EA8',grid:'#CFD8E2',up:'#C52236',down:'#137443',line:'#AABDCB'};
const finite=n=>typeof n==='number'&&Number.isFinite(n),num=n=>finite(n)?n.toFixed(2):'資料不足',date=v=>typeof v==='string'&&v.length>=10?v.slice(5).replace('-','/'):'未確認';
async function ready(doc=globalThis.document){if(!doc?.createElement)throw Error('圖片畫布不可用');if(doc.fonts?.ready)await doc.fonts.ready;return true;}
function build(study,{document:doc=globalThis.document,record=null,display=null,source=null,watermark=false,v916=false,technical=null}={}){
 if(!doc?.createElement)throw Error('圖片畫布不可用');
 if(study?.instrumentType!=='TAIEX'||study?.code!=='TAIEX'||study?.sourceVerified!==true)throw Error('只允許已確認的加權指數日 K');
 const technicalDraw=technical?.result&&(typeof module==='object'&&module.exports?
   require('./lifeline-structure-draw-v936.js'):globalThis.ShitouLifelineStructureDraw936);
 if(technical?.result&&!technicalDraw)throw Error('大盤技術標籤繪圖模組未載入');
 const flags=technical?.flags||{};
 const risk=Risk.evaluate(study);
 const intel=Info.evaluate(study);
 const m=Legacy.model(study,{record:null,display:null,source:null}),bars=m.bars.slice(-30),last=bars.at(-1),line=m.line;

 // Extending MA lines is allowed only with the exact validated, unadjusted official
 // series matching EVERY existing completed K. The research core remains untouched.
 const candidate=source?.dailySeries;
 const sourceAgrees=!!(source&&String(source.stock||source.code)===m.code&&
   source.closeDate===m.date&&source.completed===true&&source.volumeUnit==='shares'&&
   source.dailySeriesMeta?.onlyCompletedBars===true&&
   source.priceAdjustment?.verified===true&&
   source.priceAdjustment?.basis==='UNADJUSTED_OFFICIAL_OHLC'&&
   Array.isArray(candidate)&&candidate.length>=m.bars.length+29&&
   candidate.every((b,i)=>b&&typeof b.date==='string'&&Number.isFinite(b.close)&&b.close>0&&
     (i===0||candidate[i-1].date<b.date))&&
   candidate.at(-1).date===m.date&&m.bars.every((b,i)=>{
    const c=candidate[candidate.length-m.bars.length+i];
    return ['date','open','high','low','close','volume'].every(k=>b[k]===c[k]);
   }));
 const extendedMA={};
 for(const n of [5,10,20,60]){
   const current=m.maSeries[n].slice(-bars.length);
   const longer=sourceAgrees?bars.map((_,i)=>{
     const pos=candidate.length-bars.length+i;
     return pos<n-1?null:candidate.slice(pos-n+1,pos+1).reduce((sum,b)=>sum+b.close,0)/n;
   }):null;
   extendedMA[n]=longer&&Number.isFinite(longer.at(-1))&&
     Number.isFinite(m.ma[n])&&Math.abs(longer.at(-1)-m.ma[n])<1e-7?longer:current;
 }

 const ranges=m.range||{},lifeCurrent=finite(line)&&!m.referenceOnly&&m.currentRole==='SUPPORT';
 const obs=Info.observe(m,intel,true,risk);
 const scenario=risk.scenarios,fours=m.four||[];
 const receipt=study.indexSource?.receipt;
 const confirmedShares=receipt?.confirmedShares||{};
 const checks=receipt?.shareChecks||receipt?.officialChecks||[];
 const checkedMonths=new Set(checks.filter(c=>/^https:\/\/www\.twse\.com\.tw\/exchangeReport\/FMTQIK\?response=json&date=\d{6}01$/.test(c.url)&&/^[a-f0-9]{64}$/.test(c.sha256)).map(c=>c.url.slice(-8,-2)));
 const volumeWindow=m.bars.slice(-35);
 const volumeVerified=study.indexSource?.volume==='TWSE Official FMTQIK'&&!study.sourceVolumeAudit?.uncertain&&volumeWindow.length>=6&&volumeWindow.every(b=>checkedMonths.has(b.date.slice(0,7).replace('-',''))&&confirmedShares[b.date]===b.volume);
 const average5=volumeVerified?volumeWindow.slice(-6,-1).reduce((sum,b)=>sum+b.volume,0)/5:null;
 const volume={verified:volumeVerified,last:volumeVerified?last.volume:null,average5,ratio:volumeVerified?last.volume/average5:null};
 const volumeNote=volumeVerified?'量能僅指集中市場成交股數，不是指數本身的交易量。':'集中市場成交股數來源待核對（不使用量比）。';
 const intelligence={...risk,volume:{...risk.volume,verified:volumeVerified,notice:volumeNote}};
 // Restore the V9.14 index-specific presentation, not its old data or calculation code.
 const riskColors={0:C.muted,1:C.up,2:C.gold,3:C.orange,4:C.risk};
 const marketCards=[
  {label:'大盤目前趨勢',value:intelligence.trend.label,color:intelligence.trend.state==='WEAK'?C.down:intelligence.trend.state==='STRONG'?C.up:C.gold},
  {label:'K3 生命線事件',value:Info.statusLabel(m.lifecycleState,Info.statusLabel(m.life.label)),color:['BREAKOUT_FAILED','SUPPORT_BROKEN'].includes(m.lifecycleState)?C.risk:C.mint},
  {label:'短線風險（第 '+intelligence.risk.level+' 級）',value:intelligence.risk.label,color:riskColors[intelligence.risk.level]||C.muted},
  {label:'多日風險階段',value:Info.statusLabel(intelligence.phase.state,Info.statusLabel(intelligence.phase.label)),color:['ACTIVE_SHOCK','POST_SHOCK_WEAKNESS'].includes(intelligence.phase.state)?C.risk:C.gold}
 ];
 const marketMetrics=[['最新收盤',num(m.close),C.gold],['原始K3生命線',num(line),C.mint],['近10日高點',num(ranges.high),C.orange],['近10日低點',num(ranges.low),C.green],['距離生命線',finite(m.distancePct)?(m.distancePct>0?'+':'')+num(m.distancePct)+'%':'資料不足',finite(m.distancePct)?(m.distancePct>=0?C.up:C.down):C.muted]];
 const marketRows=[
  ['生命線角色',intelligence.life.role.label+'；'+(intel.activeResistanceEvent?'壓力 '+num(intel.activeResistanceEvent.lifeLinePrice)+' 點；':'')+(intel.activeSupportEvent?'支撐 '+num(intel.activeSupportEvent.lifeLinePrice)+' 點。':'支撐待核對。'),C.mint,'◎'],
  ['短期均線','MA5 '+num(intelligence.metrics.ma5)+'、MA20 '+num(intelligence.metrics.ma20)+'，收盤位置才是確認依據。',C.gold,'▥'],
  ['反彈觀察',intelligence.rebound.label+'；'+intelligence.rebound.explanation,C.orange,'◇'],
  ['成交股數',volumeNote,C.gold,'▥']
 ];
 const marketSummary=intelligence.risk.label+'；'+intelligence.phase.reason+' '+intelligence.risk.reasons.slice(0,1).join('；')+'。生命線目前角色：'+intelligence.life.role.label+'。主要情境 '+intelligence.activeScenario+'；判讀依完成日K，不保證隔日方向。';
 const mkVol=v=>finite(v)?Math.round(v).toLocaleString('en-US')+' 股':'資料不足';
 const RUNTIME_RELEASE=v916?(globalThis.ShitouReleaseV50?.displayCode||'V9.20'):RELEASE;
 const Transparency=v916?(typeof module==='object'&&module.exports?require('./life-risk-transparency-v916.js'):globalThis.ShitouTransparency916):null;
 if(v916&&!Transparency)throw Error('V9.16 風險透明化模組未載入，停止輸出');
 const extraPages=v916?Transparency.buildPage(Transparency.market(study,risk,obs),{document:doc,additionalPages:1}):[];
 const totalPages=2+extraPages.length+(v916?1:0); // Preserve legacy page counts and risk appendix.
 const draw=(canvas,pageno)=>{
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas 2D 不可用');
  ctx.textBaseline='top';ctx.fillStyle=C.bg;ctx.fillRect(0,0,W,H);
  function font(size,weight=650){ctx.font=weight+' '+size+'px "Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif';}
  function fit(value,x,y,width,size,color=C.ink,weight=650,min=24){
   if(/^(資料不足|未確認|—)$/.test(String(value)))color=C.muted;
   let v=String(value??'資料不足');let s=size;font(s,weight);
   while(s>min&&ctx.measureText(v).width>width){s-=1;font(s,weight);}
   if(ctx.measureText(v).width>width){while(v.length>1&&ctx.measureText(v+'…').width>width)v=v.slice(0,-1);v+='…';}
   ctx.fillStyle=color;ctx.fillText(v,x,y);return s;
  }
  function wrap(value,width,size,weight=600){font(size,weight);const lines=[];for(const part of String(value??'資料不足').split('\n')){let row='';for(const ch of part.match(/\d+(?:[.,/-]\d+)*|[A-Za-z]+\d*|./gu)||[]){if(row&&ctx.measureText(row+ch).width>width){lines.push(row);row=ch;}else row+=ch;}lines.push(row||' ');}return lines;}
  function paragraph(value,x,y,width,size,color=C.ink,maxLines=5,leading=1.27,weight=590){
   let lines=wrap(value,width,size,weight);const baseSize=size;while(lines.length>maxLines&&size>Math.max(20,baseSize-6)){size--;lines=wrap(value,width,size,weight);}const count=Math.min(maxLines,lines.length);for(let i=0;i<count;i++){const line=i===maxLines-1&&lines.length>maxLines?lines[i].slice(0,-1)+'…':lines[i];fit(line,x,y+i*size*leading,width,size,color,weight,Math.min(22,size));}return count*size*leading;
  }
  function round(x,y,w,h,r=16,color=C.card,stroke=C.line,lw=2){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=color;ctx.fill();if(stroke){ctx.lineWidth=lw;ctx.strokeStyle=stroke;ctx.stroke();}}
  function hr(x1,y1,x2,y2,color=C.line,width=2,dash=[]){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.setLineDash([]);}
  function trophy(){
   round(22,14,90,93,18,'#FFF8E8','#AD8D4E',1.5);
   ctx.save();ctx.translate(67,22);
   // Draw an actual vector trophy: color-emoji fonts are not available on all CI browsers.
   const metallic=ctx.createLinearGradient(-24,0,25,0);
   metallic.addColorStop(0,'#B87711');metallic.addColorStop(.26,'#FFE07A');metallic.addColorStop(.6,'#FFBE32');metallic.addColorStop(1,'#9E6410');
   ctx.fillStyle=metallic;ctx.strokeStyle='#FFE29B';ctx.lineWidth=3;
   for(const direction of [-1,1]){
    ctx.beginPath();ctx.moveTo(direction*22,14);
    ctx.bezierCurveTo(direction*43,6,direction*44,36,direction*30,46);
    ctx.bezierCurveTo(direction*25,49,direction*19,48,direction*15,41);
    ctx.lineWidth=4;ctx.stroke();
   }
   ctx.beginPath();ctx.moveTo(-24,8);ctx.lineTo(24,8);ctx.lineTo(22,29);
   ctx.bezierCurveTo(21,48,11,56,2,59);ctx.lineTo(-2,59);
   ctx.bezierCurveTo(-11,56,-21,48,-22,29);ctx.closePath();ctx.fill();ctx.lineWidth=2;ctx.stroke();
   ctx.fillStyle='#FFE36B';ctx.fillRect(-5,57,10,16);
   ctx.fillStyle=metallic;ctx.fillRect(-20,72,40,7);ctx.fillRect(-27,79,54,7);
   ctx.restore();
  }
  function header(sub){
   trophy();fit('石頭少爺 '+RUNTIME_RELEASE+'｜',128,15,440,54,C.ink,820,40);fit('大盤生命線研究',560,14,385,53,C.gold,800,37);
   fit(sub.replace(' / 2 頁',' / '+totalPages+' 頁'),129,82,790,30,C.muted,640,25);
   round(960,17,306,69,21,'#E5F1FD',C.blue,2);
   fit('大盤生命線圖片報告',978,30,269,32,C.ink,760,26);
  }
  function footer(pageLabel){
   hr(M,2660,W-M,2660,C.line,2);
   fit('ⓘ 研究參考，非買賣建議，績效未驗證｜'+RUNTIME_RELEASE,22,2691,705,28,C.muted,610,24);
   round(760,2682,500,56,12,'#F1F5F9',C.muted,1.5);
   fit(pageLabel.replace(' / 2 頁',' / '+totalPages+' 頁'),778,2693,467,29,C.ink,650,23);
  }
  function title(x,y,text,color=C.ink,width=1100){fit(text,x,y,width,38,color,770,30);}
  function stateCard(x,y,w,label,status,color){
   round(x,y,w,94,15,C.card,C.line,1.6);
   fit(label,x+18,y+9,w-36,26,C.muted,690,22);
   fit(status,x+18,y+45,w-36,37,color,780,27);
  }
  function page1(){
   const compactNum=n=>new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(n);
   const pagePrice=n=>finite(n)?compactNum(n):'資料不足';
   header('第 1 / 2 頁｜大盤風險分析（趨勢・關鍵價位・隔日觀察）');
   round(M,123,W-M*2,147,20,C.card,C.line,2);
   fit('台灣加權指數',33,142,445,51,C.ink,820,40);fit('（TAIEX）',33,208,445,34,C.muted,700,28);
   hr(490,147,490,252,C.line,2);
   fit('▦ 最新完成交易日',524,142,360,30,C.ink,700);
   fit(m.date||'資料不足',555,190,300,41,C.ink,760);
   hr(915,147,915,252,C.line,2);
   fit('收盤 '+pagePrice(m.close)+' 點',931,164,326,38,C.gold,850,29);
   marketCards.forEach((c,i)=>stateCard(i%2?652:14,i<2?285:391,618,c.label,c.value,c.color));
   round(M,500,W-2*M,134,20,'#F1F5F9',C.line,2);
   round(22,506,131,122,16,'#EDE9FE','#A89DD9',2);
   fit('關鍵',39,518,104,38,C.ink,740);fit('價位',39,561,104,38,C.ink,740);
   const metrics=marketMetrics.map(([label,value,color])=>[label,value.replace(/-?\d+(?:\.\d+)?/g,n=>pagePrice(Number(n))),color]);
   const mw=219;metrics.forEach((a,i)=>{const x=155+i*mw;fit(a[0],x+3,516,208,30,C.ink,710,25);fit(a[1],x+5,557,208,43,a[2],800,29);if(i)hr(x-3,510,x-3,623,C.line,1.5);});
   drawChart();
   round(14,1727,624,472,18,C.card,C.line,2);
   title(34,1742,'⌕ 現在怎麼看？（重點判讀）',C.ink,575);
   const rows=marketRows;
   rows.forEach((r,i)=>{const y=1801+i*95;round(30,y,594,88,10,C.card2,'#526B80',1);fit(r[3],40,y+23,48,38,r[2],800,32);fit(r[0],94,y+22,185,33,r[2],800,28);hr(280,y+5,280,y+81,'#526B80',1);paragraph(r[1],294,y+5,314,22,C.ink,3,1.07,590);});
   round(649,1727,621,472,18,C.card,C.line,2);
   title(665,1742,'◎ 下一個交易日觀察重點',C.ink,575);
   const scenColors=[C.up,C.gold,C.down],scenBG=['#FFF0F1','#FFF6DD','#EAF7EF'],labels=['↗','～','↘'];
   scenario.slice(0,3).forEach((s,i)=>{
    const y=1801+i*129;
    round(666,y,584,126,16,scenBG[i],C.line,1.5);
    round(680,y+22,68,68,34,scenColors[i],null);
    fit(labels[i],696,y+28,50,47,'#FFFFFF',850,35);
    fit('情境 '+['A','B','C'][i]+'｜'+s.title+(s.active?'【目前】':''),764,y+6,473,31,scenColors[i],780,25);
    paragraph(s.text,765,y+47,458,24,C.ink,3,1.05,590);
   });
   round(14,2213,773,429,18,C.card,C.line,2);title(33,2226,'▦ 已確認的歷史紀錄（生命線事件）',C.ink,735);
   hr(61,2299,750,2299,'#175EA8',4);
   const hs=Info.historyFields(m,obs).map((row,i)=>({...row,price:row.date?pagePrice(row.value):'—',color:[C.gold,C.gold,C.gold,C.mint,C.risk,C.green][i]}));
   hs.slice(0,6).forEach((e,i)=>{const x=24+i*126;round(x,2315,119,238,15,'#F4F7FA',e.color,1.3);round(x+49,2287,18,18,9,e.color,null);fit(date(e.date),x+7,2338,106,27,C.ink,730,23);fit(e.label,x+5,2390,109,40,e.color,810,23);fit(e.field,x+8,2449,107,22,C.muted,600,20);fit(e.price,x+4,2489,112,24,C.ink,760,18);});
   fit('K3 原始生命線 '+pagePrice(line)+' 點；歷史事件均以完成日收盤確認。',32,2580,735,25,C.muted,620,23);
   round(800,2213,470,429,18,'#FFF8E8',C.gold,2.5);
   title(814,2227,'☼ 目前綜合觀察',C.ink,439);
   paragraph(marketSummary,821,2294,425,28,C.ink,9,1.19,630);
   footer('第 1 / 2 頁　下一頁：生命線教學 ▷');
  }
  function drawChart(){
   const x=14,y=650,w=W-28,h=1061;round(x,y,w,h,18,'#FFFFFF',C.line,2);
   title(x+21,y+14,'▥ 日 K 線走勢與關鍵位置（近30個交易日）');
   const legend=[[5,C.ink],[10,C.blue],[20,C.green],[60,C.gold]];
   if((!technicalDraw||flags.averages!==false))legend.forEach(([n,col],i)=>{const xx=35+i*302;hr(xx,y+77,xx+29,y+77,col,6);fit('MA'+n+' '+(technicalDraw?technicalDraw.priceText(m.ma[n]):num(m.ma[n])),xx+37,y+63,252,technicalDraw?29:26,technicalDraw?col:C.ink,760,22);});
   if(!bars.length){title(45,y+250,'尚無經核對的完成日 K，暫不畫技術線。',C.risk);return;}
   const p=technicalDraw?{x:35,y:y+204,w:957,h:volumeVerified?555:701}:{x:25,y:y+148,w:1119,h:611};const left=p.x,right=p.x+p.w;
   const levels=[];
   if(finite(intel.activeSupportEvent?.lifeLinePrice))levels.push({value:intel.activeSupportEvent.lifeLinePrice,title:'多方支撐 '+num(intel.activeSupportEvent.lifeLinePrice)+' 點',color:C.green,kind:'support'});
   if(finite(intel.activeResistanceEvent?.lifeLinePrice))levels.push({value:intel.activeResistanceEvent.lifeLinePrice,title:'空方壓力 '+num(intel.activeResistanceEvent.lifeLinePrice)+' 點',color:C.risk,kind:'resistance'});
   if(finite(ranges.high))levels.push({value:ranges.high,title:'近10日高 '+num(ranges.high),color:C.orange,kind:'range'});
   if(finite(ranges.low))levels.push({value:ranges.low,title:'近10日低 '+num(ranges.low),color:C.green,kind:'range'});
   if(finite(line)&&!m.referenceOnly)levels.push({value:line,title:'生命線 '+num(line)+'（K3）',color:C.mint,kind:'line'});
   const firstRes=m.resistance?.find(z=>finite(z.price)&&z.price>m.close&&Math.abs(z.price-ranges.high)>.01);
   if(firstRes&&!levels.some(v=>Math.abs(v.value-firstRes.price)<.01))levels.push({value:firstRes.price,title:'確認壓力 '+num(firstRes.price),color:C.orange,kind:'level'});
   const chartLevels=technicalDraw?levels.filter(v=>v.kind==='range'?flags.recentExtrema!==false:
     v.kind==='level'?flags.levels!==false:flags.lifelines!==false):levels;
   const railKeys={line:'k3',support:'bullSupport',resistance:'bearResistance'};
   const railLevels=chartLevels.filter(v=>v.kind!=='level').map(v=>({
    key:railKeys[v.kind]||(v.title.startsWith('近10日高')?'high10':'low10'),price:v.value,color:v.color
   }));
   if(technicalDraw&&finite(m.close))railLevels.push({key:'latest',price:m.close});
   const result=technical?.result;
   const technicalPriceLevels=technicalDraw?[...(flags.levels===false?[]:[result.resistance?.price,result.support?.price]),
     ...(flags.volume===false||result.volumeLevel?.status!=='verified'?[]:[result.volumeLevel.price])].filter(finite):[];
   const vals=bars.flatMap(b=>[b.high,b.low]);if(!technicalDraw||flags.averages!==false)for(const n of [5,10,20,60])vals.push(...extendedMA[n].filter(finite));for(const l of chartLevels)vals.push(l.value);vals.push(...technicalPriceLevels);
   const lo=Math.min(...vals),hi=Math.max(...vals),pad=Math.max((hi-lo)*.075,1),min=lo-pad,max=hi+pad;
   const scale=v=>p.y+(max-v)/(max-min)*p.h,step=p.w/bars.length,xAt=i=>p.x+step*(i+.5);
   for(let i=0;i<=7;i++){const yy=p.y+p.h*i/7;hr(left,yy,right,yy,C.grid,1);if(!technicalDraw)fit(num(max-(max-min)*i/7),1154,yy-13,110,25,C.muted,530,22);}
   for(let i=0;i<=6;i++)hr(left+p.w*i/6,p.y,left+p.w*i/6,p.y+p.h,C.grid,1);
   ctx.save();ctx.beginPath();ctx.rect(p.x,p.y,p.w,p.h);ctx.clip();
   const cols={5:C.ink,10:C.blue,20:C.green,60:C.gold};
   if(!technicalDraw||flags.averages!==false)for(const n of [60,20,10,5]){const series=extendedMA[n];ctx.strokeStyle=cols[n];ctx.lineWidth=n===5?3.5:4;ctx.beginPath();let started=false;series.forEach((v,i)=>{if(!finite(v)){started=false;return;}if(!started){ctx.moveTo(xAt(i),scale(v));started=true;}else ctx.lineTo(xAt(i),scale(v));});ctx.stroke();}
   bars.forEach((b,i)=>{const col=b.close>b.open?C.up:b.close<b.open?C.down:C.muted,xx=xAt(i),wid=Math.max(5,step*.55);hr(xx,scale(b.high),xx,scale(b.low),col,2);ctx.fillStyle=col;ctx.fillRect(xx-wid/2,Math.min(scale(b.open),scale(b.close)),wid,Math.max(3,Math.abs(scale(b.open)-scale(b.close))));});
   if(!technicalDraw)for(const v of levels){hr(left,scale(v.value),right,scale(v.value),v.color,3,[13,9]);}
   ctx.restore();
   const markers=flags.lifelines!==false?fours.filter(e=>e.bar&&bars.some(b=>b.date===e.date)):[];
   if(technicalDraw){
    const ticks=Array.from({length:8},(_,i)=>({y:p.y+p.h*i/7,price:max-(max-min)*i/7}));
    const layout=technicalDraw.compactPlan(result,{bars,chart:p,xAt,yAt:scale,settings:flags,
     mode:technical.mode,additionalLevels:railLevels,markers,ticks});
    const typography=technicalDraw.paintCompact(ctx,layout,{legendY:y+109,axisX:W-134,fillText:fit,setFont:font});
    canvas.dataset.lifelineChart937=JSON.stringify({plot:p,volumeVerified,levels:layout.levels,candles:layout.candles,events:layout.events,extrema:layout.extrema,ticks,axisX:W-134,railRight:typography.railRight,typography});
   }
   let placed=[];
   if(!technicalDraw)for(const l of levels.slice().sort((a,b)=>b.value-a.value)){
    const yy=scale(l.value);if(yy<p.y+13||yy>p.y+p.h-14)continue;
    let tagY=yy-18;for(const t of placed)if(Math.abs(tagY-t)<42)tagY=t+43;
    placed.push(tagY);const tw=Math.min(370,Math.max(220,l.title.length*28+23));
    round(28,tagY,tw,36,9,l.color,null);fit(l.title,37,tagY+4,tw-15,27,'#FFFFFF',820,22);
   }
   const tagStart=Math.max(480,Math.min(690,right-580));
   if(!technicalDraw)markers.forEach((k,i)=>{const idx=bars.findIndex(b=>b.date===k.date),bx=xAt(idx),by=scale(bars[idx].high),labelX=tagStart+i*141,yy=y+105;round(labelX,yy,131,69,12,'#EEF3F7','#AABDCB',1.5);fit(k.label,labelX+29,yy+6,100,31,C.gold,820);fit(k.date.slice(5),labelX+5,yy+41,122,21,C.ink,560,20);hr(labelX+65,yy+69,bx,by-7,'#65798B',2);round(bx-5,by-7,10,10,5,C.green,null);});
   const volTop=y+(technicalDraw?925:816),volBottom=y+(technicalDraw?1019:945),volHeight=volBottom-volTop;
   if(volumeVerified){
   hr(26,volTop,technicalDraw?right:1145,volTop,C.grid,1);
   const maxVol=Math.max(1,...bars.map(b=>b.volume)),volumeColor=b=>b.close>b.open?C.up:b.close<b.open?C.down:C.muted;
   bars.forEach((b,i)=>{const bh=b.volume/maxVol*volHeight,ww=Math.max(4,step*.56);ctx.fillStyle=volumeColor(b);ctx.fillRect(xAt(i)-ww/2,volBottom-bh,ww,bh);});
   const volAvg=bars.map((b,i)=>{const index=m.bars.length-bars.length+i;return index>=5?m.bars.slice(index-5,index).reduce((sum,v)=>sum+v.volume,0)/5:null;});
   ctx.strokeStyle=C.gold;ctx.lineWidth=3;ctx.beginPath();let began=false;volAvg.forEach((v,i)=>{if(!finite(v)){began=false;return;}const yy=volBottom-v/maxVol*volHeight;if(!began){ctx.moveTo(xAt(i),yy);began=true;}else ctx.lineTo(xAt(i),yy);});ctx.stroke();
   }
   const volLabelY=y+(technicalDraw?(volumeVerified?876:1011):765);
   if(volumeVerified||!technicalDraw){round(26,volLabelY,162,46,8,C.card2,C.line,1);fit('成交股數',36,volLabelY+8,145,29,C.ink,720,24);}
   const vs=volumeVerified?'量 '+mkVol(volume.last)+'　量比 '+num(volume.ratio)+'　前5日均量 '+mkVol(volume.average5):'集中市場成交股數來源待核對（不使用量比）';
   fit(vs,technicalDraw&&!volumeVerified?35:209,volLabelY+7,886,25,C.ink,660,22);
   for(const idx of [0,5,10,15,20,25,29])if(idx<bars.length){const xx=xAt(idx);fit(date(bars[idx].date),Math.max(38,xx-56),(technicalDraw?p.y+p.h+81:y+959),102,25,C.muted,540,21);}
   if((!technicalDraw||flags.lifelines!==false)&&fours.length&&markers.length<fours.length)fit('部分 K3～K0 不在近30日範圍；完整歷史見第2頁。',(technicalDraw&&!volumeVerified?735:40),y+1033,(technicalDraw&&!volumeVerified?490:915),24,C.muted,520,22);
  }
  function page2(){
   header('第 2 / 2 頁｜K3～K0 生命線形成教學');
   round(14,123,1256,188,20,C.card,C.line,2);
   fit('台灣加權指數（TAIEX）',33,143,690,49,C.ink,820,40);fit('原始生命線 '+num(line)+' 點',32,220,720,43,C.mint,780,35);
   fit('完成交易日：'+(m.date||'未確認'),785,158,449,30,C.muted,650,25);
   title(32,331,'一、四根 K 棒怎麼形成？',C.mint);
   const x0=26,ww=299,yy=406;fours.forEach((k,i)=>{const xx=x0+i*(ww+14);round(xx,yy,ww,370,18,C.card,i===0?C.gold:C.line,2);fit(k.label,xx+20,yy+18,200,62,i===0?C.gold:C.mint,800,45);fit(k.date||'未確認',xx+20,yy+90,ww-35,31,C.ink,650,26);if(k.bar){paragraph('開 '+num(k.bar.open)+'\n高 '+num(k.bar.high)+'\n低 '+num(k.bar.low)+'\n收 '+num(k.bar.close),xx+18,yy+150,ww-35,35,C.ink,4,1.46,720);}else paragraph('沒有經確認的原始 K 棒；不可補造。',xx+20,yy+155,ww-40,31,C.risk,5);});
   if(!fours.length){round(28,410,1227,330,16,C.card,C.line);paragraph('目前沒有符合核心規則的 K0；本頁不會補造 K3、K2、K1、K0。',50,465,1180,40,C.risk,5);}
   round(14,803,1256,218,18,C.card,C.line,2);
   title(35,821,'生命線價格從哪裡來？',C.mint);
   const rule=m.event?(m.event.side==='BULL'?'多方型態：取 K3 當日「最低價」形成原始生命線。':'空方型態：取 K3 當日「最高價」形成原始生命線。'):'尚無已確認型態，因此也沒有原始生命線價格。';
   paragraph(rule+'　原始生命線 '+num(line)+' 點；K0 收盤價不是生命線，也不是市場實際持有成本。',37,884,1200,36,C.ink,3,1.3,620);
   title(34,1051,'二、先看收盤，再判斷有沒有突破或跌破',C.mint);
   const rules=[
    ['收盤突破', '當日收盤嚴格高於原本的壓力價，才確認突破。',C.gold],
    ['正式跌破', '當日收盤嚴格低於下方支撐價，才確認跌破。',C.risk],
    ['跌破後站回', '先有正式跌破，之後收盤嚴格重新高於關卡，才稱站回。',C.green],
    ['沒有確認', '盤中穿越或收盤剛好相等，不代表完成正式突破／跌破。',C.muted],
   ];
   rules.forEach((r,i)=>{const yy=1128+i*167;round(15,yy,1254,147,16,C.card,C.line,1.7);round(33,yy+22,236,101,12,C.card2,r[2],2);fit(r[0],52,yy+50,198,36,r[2],780,30);paragraph(r[1],303,yy+33,925,35,C.ink,3,1.2,610);});
   title(34,1826,'三、已確認的實際歷史事件',C.mint);
   round(14,1888,1256,415,20,C.card,C.line,2);
   const history=[];
   if(m.event)history.push('生命線形成：'+m.event.signalDate+'｜'+num(line)+' 點');
   for(const e of m.events||[])if(e.confirmedAt&&/SUPPORT_BROKEN|SUPPORT_RECLAIMED|BREAKOUT_INITIAL|BREAKOUT_CONFIRMED|BREAKOUT_FAILED/.test(e.kind))history.push(e.date+'｜'+({SUPPORT_BROKEN:'收盤跌破',SUPPORT_RECLAIMED:'跌破後站回',BREAKOUT_INITIAL:'首次突破',BREAKOUT_CONFIRMED:'收盤突破',BREAKOUT_FAILED:'突破後失守'}[e.kind]||'歷史事件'));
   if(!history.length)history.push('目前沒有已確認的生命線事件。');
   paragraph(history.slice(-7).join('\n'),38,1916,1190,34,C.ink,8,1.39,660);
   if(history.length<=4)paragraph('白話提醒：同一條生命線可能先突破，之後又失守。看最新完成日狀態，不要把以前的突破當成今天仍守住。',38,2164,1190,29,C.muted,3,1.26,590);
   round(14,2332,1256,309,18,'#FFF8E8',C.gold,2);
   title(35,2352,'四、四級風險與技術指標怎麼看？',C.gold);
   const riskGuide=[
    {text:'① 偏強：站穩關卡，均線支持',color:C.green},
    {text:'② 整理：多空還沒分出方向',color:C.gold},
    {text:'③ 偏弱：生命線失守、均線偏弱',color:C.orange},
    {text:'④ 急跌：跌幅超出近期正常波動',color:C.risk}
   ];
   riskGuide.forEach((v,i)=>{const xx=i%2?647:34,yy=2404+Math.floor(i/2)*58;
    round(xx,yy,590,51,9,C.card2,v.color,1.5);
    fit(v.text,xx+12,yy+8,563,28,v.color,720,24);
   });
   const move=intelligence.momentum;
   fit('RSI5 '+num(move.rsi5)+'｜MACD DIF '+num(move.macdDiff)+'（Wilder RSI5；EMA12/26/9）',37,2527,1200,26,C.ink,620,23);
   fit('目前：'+intelligence.phase.label+'。'+volumeNote,37,2566,1200,26,C.ink,620,23);
   fit('資料日 '+intelligence.date+'｜依完成日收盤觀察，不用盤中價格冒充收盤。',37,2604,1200,26,C.muted,600,23);
   footer('第 2 / 2 頁　收盤確認｜非交易指令');
  }
  if(pageno===1)page1();else page2();
  if(watermark&&globalThis.ShitouReportWatermark)globalThis.ShitouReportWatermark.apply(canvas);
 };
 const snapshot={observation:obs,life913:intel,phase913:intelligence.phase,code:m.code,name:m.name,date:m.date,close:m.close,line:m.line,state:m.lifecycleState,role:m.currentRole,referenceOnly:m.referenceOnly,ma:m.ma,range:m.range,volume,events:m.events,markers:fours.map(k=>({label:k.label,date:k.date})),source:m.source,chartBarDates:bars.map(b=>b.date),chartMa60Available:extendedMA[60].filter(finite).length};
 const basePages=[1,2].map(i=>{
  const audit={version:VERSION,release:RUNTIME_RELEASE,width:W,height:H,page:i,pages:totalPages,title:i===1?'大盤風險分析':'生命線教學',model:snapshot,marketRisk:intelligence,firstPageContent:i===1?{cards:marketCards.map(({label,value})=>({label,value})),metrics:marketMetrics.map(([label,value])=>({label,value})),judgments:marketRows.map(([label,text])=>({label,text})),scenarios:scenario,summary:marketSummary}:undefined,sourceVerified:true,instrumentType:'TAIEX',unit:'點',marketVolumeMeaning:'集中市場成交股數',volumeConfirmationAllowed:volumeVerified,chartBars:bars.length,trophy:true,reportOnly:true,originalEventId:m.eventId,researchOnly:true,affectsEligibility:false,affectsRanking:false,automaticTrade:false};
  if(i===1&&technicalDraw)audit.technicalStructure={mode:technical.mode,flags,result:technical.result};
  const filename='石頭少爺_'+RUNTIME_RELEASE+'_TAIEX_'+(m.date||'日期待核對').replaceAll('-','')+'_P0'+i+'_'+(i===1?'大盤風險分析':'生命線教學')+'.png';
  const dataset={marketLifeAudit:JSON.stringify(audit),marketRiskAudit:JSON.stringify(intelligence),life98Audit:JSON.stringify(audit),life972Audit:JSON.stringify(audit),life94Audit:JSON.stringify(audit),fullBleed:'true',shareAsSingleImage:'true',filename};
  const render=()=>{const canvas=doc.createElement('canvas');canvas.width=W;canvas.height=H;canvas.dataset.reportTheme='report-white';canvas.dataset.kachiNative='1';draw(canvas,i);Object.assign(canvas.dataset,dataset);return canvas;};
  return {width:W,height:H,title:i===1?'第 1 頁／大盤風險分析':'第 2 頁／生命線教學',filename,dataset,renderExportRegion:render,toBlob(callback,type='image/png',quality){const c=render();c.toBlob(blob=>{c.width=c.height=1;callback(blob);},type,quality);}};
 });
 if(!v916)return basePages.concat(extraPages);
 const HA=typeof module==='object'&&module.exports?require('./heikin-ashi-life-v920.js'):globalThis.ShitouHeikinAshi920;
 if(!HA?.page)throw Error('V9.20 神奇K線圖片模組缺失');
 const haPage=HA.page(study,m,{document:doc,watermark,release:RUNTIME_RELEASE,pageNumber:totalPages,totalPages});
 return basePages.concat(extraPages,[haPage]);
}
return Object.freeze({RELEASE,VERSION,ready,build,model:Legacy.model,textReport:Legacy.textReport});
});
