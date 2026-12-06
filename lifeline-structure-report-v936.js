(function(root,factory){
 const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.ShitouLifelineStructureReport936=api;
})(globalThis,function(root){
'use strict';
const W=1284,H=2778;
const n=new Intl.NumberFormat('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
function model(result,{name,code,unit}){
 if(!result||!['元','點'].includes(unit))return null;
 const price=x=>Number.isFinite(x)?n.format(x)+' '+unit:'尚未核驗';
 const part=x=>x?price(x.price)+'（'+x.occurredAt+'；'+x.confirmedAt+' 確認）':'沒有已確認的轉折點';
 const pct=x=>Number.isFinite(x)?(x>=0?'+':'')+n.format(x)+'%':'不適用';
 const status={held:'收盤仍高於原始生命線',at:'收盤正好在原始生命線',lost:'收盤已低於原始生命線',unverified:'沒有可核驗的原始 K3 生命線'}[result.lifeStatus];
 const event=result.events?.at(-1);
 const eventLine=event?(event.date===result.asOf?'本日':'最近一次（'+event.date+'）')+'：'+event.label+'，關鍵價 '+price(event.price)+'。':'目前沒有新辨識的突破、回測或跌破事件。';
 const prior=result.resistance?'前高 '+price(result.resistance.price):'上方暫無已確認波段壓力';
 const low=result.support?'前低 '+price(result.support.price):'下方暫無已確認波段支撐';
 const note=result.volumeLevel.status==='verified'?result.volumeLevel.label+' '+price(result.volumeLevel.price)+'；最大量日收盤只作參考，不是主力成本。':'大量關鍵價尚未核驗，不用成交金額或缺漏數字替代。';
 return {title:'生命線｜技術結構與關鍵價位',name,code,unit,asOf:result.asOf,price,
   rows:[['最新收盤',price(result.close)],['最近波段高點',part(result.previousHigh)],['最近波段低點',part(result.previousLow)],
     ['前高壓力',prior],['前低支撐',low],['大量關鍵價',note],['原始 K3 生命線',price(result.lifeLine)+'；'+status],
     ['相對前高壓力',pct(result.distancePct.resistance)],['相對前低支撐',pct(result.distancePct.support)],['相對 K3 生命線',pct(result.distancePct.lifeLine)]],
   remarks:[result.structureText,eventLine, status+'。所有轉折都要等右側兩根完成日 K，不能回頭當成當天訊號。',
     ...(result.potentialSupport?[result.potentialSupport.confirmedRetest?'原前高 '+price(result.potentialSupport.price)+' 已有回測守穩訊號，不保證以後仍守住。':'原前高 '+price(result.potentialSupport.price)+' 只是潛在支撐，回測尚未確認。']:[]),
     ...(result.potentialResistance?['原前低 '+price(result.potentialResistance.price)+' 只能先列為潛在壓力。']:[]),
     '未還原價格可能受除權息影響。不要只憑一個頭部或一次突破判斷主升段或末升段。'],
   scenarios:[['A｜多方轉強',result.resistance?'觀察能否收盤突破 '+price(result.resistance.price)+'，並站穩短期均線；再核對 K3。':'上方沒有已確認前高，先觀察均線與 K3，不假設已突破。'],
     ['B｜震盪整理','若收盤未能確認突破，觀察 '+(result.support?price(result.support.price):'下方防守')+' 與 '+(result.resistance?price(result.resistance.price):'上方供給')+' 是否仍限制走勢。'],
     ['C｜弱勢延續','留意 '+(result.support?'前低 '+price(result.support.price):'最近已確認低點')+
      (result.volumeLevel.label==='大量支撐'?'、大量支撐 '+price(result.volumeLevel.price):'')+(result.lifeLine?'、原始 K3 '+price(result.lifeLine):'')+' 是否在收盤失守。']]};
}
function page(result,{name,code,unit,document:doc=root.document,watermark=false,release=root.ShitouReleaseV50?.displayCode||'V9.36'}={}){
 const m=model(result,{name,code,unit});if(!m||!doc)return null;
 const title=m.title,filename='石頭少爺_'+release+'_'+code+'_'+m.asOf.replaceAll('-','')+'_技術結構.png';
 const audit=JSON.stringify({schema:result.version,asOf:m.asOf,units:unit,rows:m.rows,remarks:m.remarks,scenarios:m.scenarios,originalK3:result.lifeLine});
 const dataset={filename,shareAsSingleImage:'true',fullBleed:'true',v936StructureAudit:audit};
 function render(){
  const canvas=doc.createElement('canvas');canvas.width=W;canvas.height=H;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas 2D 不可用');
  ctx.textBaseline='top';ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,W,H);
  function write(s,x,y,width,font=31,color='#142A40',weight=600){
   ctx.font=weight+' '+font+'px "Noto Sans TC","Microsoft JhengHei",sans-serif';
   ctx.fillStyle=color;
   let current='',count=0;
   for(const token of String(s).match(/\d+(?:[.,%-]\d+)*|[a-zA-Z]+|./gu)||[]){
    if(current&&ctx.measureText(current+token).width>width){ctx.fillText(current,x,y+count++*(font+9));current='';}
    current+=token;
   }
   if(current)ctx.fillText(current,x,y+count++*(font+9));
   return count*(font+9);
  }
  const bar=(y,text)=>{ctx.fillStyle='#EAF1F6';ctx.fillRect(34,y,1216,63);write(text,52,y+13,1170,34,'#143952',740);};
  write('石頭少爺 AGENT '+release,39,32,1200,35,'#855B0D',720);
  write(title,39,96,1200,60,'#132D47',820);
  write(name+'（'+code+'）｜盤後 '+m.asOf,41,188,1190,38);
  bar(268,'01｜關鍵價位（'+unit+'）');
  let y=353;
  for(const [label,value] of m.rows){
   ctx.fillStyle=(y/80|0)%2?'#F5F8FA':'#FFFFFF';ctx.fillRect(35,y-7,1212,72);
   write(label,50,y,322,29,'#234B66',740);
   const height=write(value,376,y,845,30);
   y+=Math.max(73,height+21);
  }
  write('距離＝（收盤 − 該價位）÷ 該價位 × 100%。正值在上方，負值在下方。',48,y+14,1190,26,'#39556B');
  y+=93;bar(y,'02｜目前技術結構與風險');y+=88;
  for(const r of m.remarks)y+=write(r,51,y,1174,31)+12;
  y+=25;bar(y,'03｜下一個交易日：三種條件');y+=86;
  for(const [label,r] of m.scenarios){
   y+=write(label,51,y,1174,32,'#244D65',740)+4;
   y+=write(r,61,y,1157,31)+18;
  }
  write('所有情境都是盤後觀察，不保證隔日漲跌。',52,y+12,1172,29,'#814F25',700);
  if(y+56>2620)throw Error('技術結構報告超過安全高度');
  write('依完成日 K 及核驗來源整理｜'+m.asOf+'｜'+release,51,2682,1170,26,'#415A70');
  if(watermark&&root.ShitouReportWatermark)root.ShitouReportWatermark.apply(canvas);
  Object.assign(canvas.dataset,dataset,{reportTheme:'report-white'});return canvas;
 }
 return {width:W,height:H,title,filename,dataset,renderExportRegion:render,toBlob(callback,type='image/png',quality){
   const c=render();c.toBlob(blob=>{c.width=c.height=1;callback(blob);},type,quality);
 }};
}
return Object.freeze({model,page});
});
