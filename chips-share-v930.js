(function(root){'use strict';
const d=document;
async function image(){
 const state=root.ShitouChipsUiV1.getState(),data=state.sectorDoc,svg=d.querySelector('#chipsBubbleChartHost svg');if(!data||!svg)throw Error('請先載入已核驗的籌碼板塊');
 const date=data.tradeDate,release=data.releaseId,copy=svg.cloneNode(true),original=[svg,...svg.querySelectorAll('*')],nodes=[copy,...copy.querySelectorAll('*')];copy.setAttribute('xmlns','http://www.w3.org/2000/svg');
 for(let i=0;i<nodes.length;i++){const s=getComputedStyle(original[i]);for(const k of ['fill','stroke','font-family','font-size','font-weight','text-anchor'])if(s.getPropertyValue(k))nodes[i].style.setProperty(k,s.getPropertyValue(k));}
 const vb=svg.viewBox.baseVal;copy.setAttribute('width',vb.width);copy.setAttribute('height',vb.height);await d.fonts.ready;
 const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'}));let rendered;
 try{rendered=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('圖表圖片尚未完成'));i.src=url;});}finally{URL.revokeObjectURL(url);}
 const c=d.createElement('canvas');c.width=1284;c.height=Math.ceil(244+1244*vb.height/vb.width+70+544+140);const ctx=c.getContext('2d');ctx.fillStyle='#091e31';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#ffe28a';ctx.font='bold 43px "Microsoft JhengHei",sans-serif';ctx.fillText('石頭少爺Agent V9.30｜籌碼板塊',42,66);ctx.fillStyle='#fff';ctx.font='30px "Microsoft JhengHei",sans-serif';
 const line=(text,y,color='#fff')=>{ctx.fillStyle=color;ctx.fillText(text,42,y);};line('完成交易日 '+date+'｜共同普通股 '+data.completeCohortCount+'／'+data.latestMatched+' 檔',118);line('X：近5日法人估算淨額；Y：近5日均額－近20日均額',163);line('圈大小：20日板塊每日淨額絕對值總和；座標採對稱對數刻度',208,'#c1d0df');
 ctx.drawImage(rendered,20,244,1244,1244*vb.height/vb.width);let y=244+1244*vb.height/vb.width+70;
 for(const [heading,rows,color]of [['今日買超前5',data.topStocks.buy1d,'#ff8c86'],['今日賣超前5',data.topStocks.sell1d,'#78e2b7']]){line(heading+'（共同母體估算金額）',y,color);y+=46;for(const x of rows.slice(0,5)){line(x.code+' '+x.name+'｜'+x.tot1Yi.toFixed(2)+' 億元',y,color);y+=42;}y+=16;}
 line('估算值＝各交易日官方收盤價×法人淨股數；不是法人實際成交金額。',c.height-82,'#c1d0df');line('來源：TWSE／TPEx；產業分類日 '+data.industryAsOf+'；研究參考。',c.height-36,'#c1d0df');
 if(root.ShitouChipsUiV1.getState().sectorDoc?.releaseId!==release)throw Error('資料已更新，請重新產生圖片');return {canvas:c,date};
}
async function open(button){button.disabled=true;try{const {canvas,date}=await image();d.getElementById('imagePreviewModal').dataset.chipsReport930='true';await root.showInfographicPreviewV3328(canvas,'石頭少爺Agent_籌碼板塊_'+date+'.png','籌碼板塊｜'+date);}catch(e){const host=d.getElementById('chipsBubbleToolbar');let n=d.getElementById('chipsImageError930');if(!n){n=d.createElement('p');n.id='chipsImageError930';n.setAttribute('role','alert');host?.append(n);}n.textContent=e.message;}finally{button.disabled=false;}}
const style=d.createElement('style');style.textContent=`
html body.ui-polish-v1 #imagePreviewModal[data-chips-report930="true"] .image-modal-card{display:grid!important;grid-template-rows:auto minmax(0,1fr) auto auto!important;height:calc(100dvh - 32px)!important;max-height:calc(100dvh - 32px)!important;width:min(96vw,760px)!important;padding:10px!important;overflow:hidden!important;background:#091e31!important}
html body.ui-polish-v1 #imagePreviewModal[data-chips-report930="true"] .image-modal-head{position:relative!important;top:0!important;margin:0!important;display:flex!important;justify-content:space-between!important;align-items:center!important;pointer-events:auto!important;padding:4px!important}
html body.ui-polish-v1 #imagePreviewModal[data-chips-report930="true"] #imagePreviewTitle{display:block!important;min-width:0;font-size:16px!important;color:#ffe28a!important;line-height:1.4!important;white-space:normal!important}
html body.ui-polish-v1 #imagePreviewModal[data-chips-report930="true"] .image-preview-wrap{min-height:0!important;overflow:auto!important;overscroll-behavior:contain;max-height:none!important}
html body.ui-polish-v1 #imagePreviewModal[data-chips-report930="true"] .image-modal-actions{display:flex!important;flex-wrap:wrap;gap:8px;position:relative;grid-row:3;padding:8px 2px!important;z-index:2;background:#091e31}
html body.ui-polish-v1 #imagePreviewModal[data-chips-report930="true"] .image-modal-actions>*{flex:1;min-width:0;justify-content:center;font-size:14px!important}
html body.ui-polish-v1 #imagePreviewModal[data-chips-report930="true"] #imagePreviewNote{display:block!important;max-height:64px;overflow:auto;font-size:12px;color:#c1d0df!important;line-height:1.4;padding:4px!important}
`;d.head.append(style);
const modal=d.getElementById('imagePreviewModal');if(modal)new MutationObserver(()=>{if(!modal.classList.contains('show'))delete modal.dataset.chipsReport930;}).observe(modal,{attributes:true,attributeFilter:['class']});
function mount(){const host=d.getElementById('chipsBubbleToolbar');if(!host||!root.ShitouChipsUiV1?.getState().sectorDoc||d.getElementById('chipsImage930'))return;const b=d.createElement('button');b.id='chipsImage930';b.type='button';b.className='mini-btn';b.textContent='圖片報告／LINE分享／PNG下載';b.onclick=()=>open(b);host.append(b);}
const host=d.getElementById('chipsBubbleToolbar');if(host)new MutationObserver(mount).observe(host,{childList:true});mount();
})(globalThis);
