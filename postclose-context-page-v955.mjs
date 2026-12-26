// Additional report image; does not replace or mutate the original life-line
// or magic K-line pages. It shares the verified text model with the web and TG.
export function makeContextPage(context,{document:doc=globalThis.document,code,name,date,release='V9.58',index=false}={}){
 if(!doc?.createElement||!context?.lines?.length||!date||!code||
    context.date&&context.date!==date)return null;
 const width=1284,height=2778,title='走勢品質與支撐壓力（輔助觀察）';
 const filename='石頭少爺_'+release+'_'+String(code)+'_'+date.replaceAll('-','')+'_走勢品質輔助觀察.png';
 const dataset={postcloseContextAudit:JSON.stringify({date,code:String(code),state:context.state,lines:context.lines,
   originalPagesPreserved:true,affectsRanking:false,researchOnly:true}),fullBleed:'true',shareAsSingleImage:'true',filename};
 function render(){
  const canvas=doc.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');const colors={ink:'#162B3C',muted:'#596674',line:'#D0DAE6',box:'#F7F9FB',accent:'#175EA8'};
  ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,width,height);
  const font=(size,bold=false)=>{ctx.font=(bold?'750':'500')+' '+size+'px "Microsoft JhengHei","Noto Sans CJK TC",sans-serif';};
  const fill=(str,x,y,size,bold=false,col=colors.ink)=>{font(size,bold);ctx.fillStyle=col;ctx.fillText(str,x,y);};
  const wrap=(str,size,max=1120)=>{font(size);const rows=[];let row='';for(const c of String(str).match(/\d{4}-\d{2}-\d{2}|[A-Za-z]+|[+-]?\d[\d,.%]*|[^\w]|./gu)||[]){
   if(row&&ctx.measureText(row+c).width>max){rows.push(row);row=c;}else row+=c;}if(row)rows.push(row);return rows;};
  const panel=(y,h)=>{ctx.fillStyle=colors.box;ctx.strokeStyle=colors.line;ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(44,y,1196,h,24);ctx.fill();ctx.stroke();};
  fill('石頭少爺 '+release,65,155,40,true,colors.accent);
  fill(index?'台灣加權指數｜TAIEX':String(name||code)+'（'+code+'）',65,245,62,true);
  fill(date+' 盤後｜原生命線、評分及排名不變',65,315,36,false,colors.muted);
  fill('走勢品質與支撐壓力',65,418,62,true);
  fill('輔助觀察，不是買進或賣出指令',65,482,36,false,colors.muted);
  let y=590,layout;
  for(const size of [50,46,42,38,34]){
   const lineHeight=size+18,rows=context.lines.map(line=>wrap(line,size));
   const heights=rows.map(r=>r.length*lineHeight+60);
   if(heights.reduce((n,h)=>n+h+24,0)<=2350-y){layout={size,lineHeight,rows,heights};break;}
  }
  if(!layout)throw Error('輔助報告版面超出安全區，不刪減文字');
  layout.rows.forEach((rows,i)=>{
   const h=layout.heights[i];panel(y,h);
   rows.forEach((text,j)=>fill(text,82,y+layout.size+24+j*layout.lineHeight,layout.size));
   y+=h+24;
  });
  if(y<1850){
   panel(1900,410);fill('新手怎麼看？',82,1980,50,true,colors.accent);
   const notes=context.state==='RAW_REFERENCE_ONLY'?[
    '歷史除權息或減資可能造成價格基準改變。',
    '未核對之前，只顯示原始價格試算，不當買點。',
    '等完整官方公司行動紀錄，再確認趨勢與關卡。'
   ]:['走勢順暢不等於向上。','支撐、壓力是歷史已確認轉折，不保證守住。','收盤站上才是初步線索，跌回原關卡應重新評估。'];
   notes.forEach((line,i)=>fill(line,82,2075+i*86,38,false,colors.ink));
  }
  fill('SNR：價格推進是否順暢；TNR：收盤路徑效率。',65,2440,34,false,colors.muted);
  fill('順暢不等於向上；沒有分價成交量，不計算 POC。',65,2494,34,false,colors.muted);
  fill('盤後研究｜停損為參考，非成交保證。',65,2596,36,true,colors.accent);
  Object.assign(canvas.dataset,dataset);return canvas;
 }
 return {width,height,title,filename,reportLabel:index?'大盤生命線圖片報告':'個股生命線圖片報告',dataset,
   renderExportRegion:render,toBlob(cb,type='image/png',quality){const c=render();c.toBlob(blob=>{c.width=c.height=1;cb(blob);},type,quality);}};
}
