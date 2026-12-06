// This link is navigation, not a stock workspace control; preserve the four
// existing dock buttons, their dataset contract, and original click handlers.
export function mountRiskNav(document){
 const existing=document.querySelector('#risk-nav-css938');
 if(!existing){
  const css=document.createElement('link');css.id='risk-nav-css938';css.rel='stylesheet';
  css.href=new URL('./risk-nav-v938.css?v=V9.38-RISK1',document.baseURI).href;document.head.append(css);
 }
 const make=(type)=>{
  const a=document.createElement('a');a.href=new URL('./risk-outlook.html',document.baseURI).href;
  a.className='risk-nav938 risk-nav938-'+type;a.dataset.riskNav=type;
  if(type==='mobile'){
   const icon=document.createElement('i');icon.textContent='🌡️';icon.setAttribute('aria-hidden','true');
   const label=document.createElement('span');label.textContent='情緒波動';a.append(icon,label);
  }else a.textContent='🌡️ 情緒波動';
  return a;
 };
 const quick=document.querySelector('#marketOutlookNative .controls');
 if(quick&&!quick.querySelector('[data-risk-nav]'))quick.append(make('shortcut'));
 const add=()=>{
  const top=document.querySelector('.up-nav-links'),dock=document.getElementById('mobileBottomDockV90');
  if(top&&!top.querySelector('[data-risk-nav]')){top.append(make('desktop'));top.parentElement?.setAttribute('aria-label','主要研究導覽');}
  if(dock&&!dock.querySelector('[data-risk-nav]'))dock.append(make('mobile'));
  return !!top&&!!dock;
 };
 if(!add()){
  const observer=new MutationObserver(()=>{if(add())observer.disconnect();});
  observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),4000);
 }
}
