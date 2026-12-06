// One navigation link per surface. Existing controls and routes stay in place.
export function mountEtfHoldingsNav(document){
 if(!document.getElementById('etf-holdings-nav-style-v941')){
  const css=document.createElement('link');
  css.id='etf-holdings-nav-style-v941';css.rel='stylesheet';
  css.href=new URL('./etf-holdings-nav-v941.css',document.baseURI).href;
  document.head.append(css);
 }
 function link(place){
  const a=document.createElement('a');
  a.href=new URL('./etf-holdings.html',document.baseURI).href;
  a.className='etf-nav941 etf-nav941-'+place;
  a.dataset.etfHoldingsNav=place;
  const icon=document.createElement('i');icon.textContent='▦';icon.setAttribute('aria-hidden','true');
  const text=document.createElement('span');text.textContent='ETF 持股';
  a.append(icon,text);
  return a;
 }
 function add(){
  const top=document.querySelector('.up-nav-links'),dock=document.getElementById('mobileBottomDockV90');
  if(top&&!top.querySelector('[data-etf-holdings-nav]'))top.append(link('desktop'));
  if(dock&&!dock.querySelector('[data-etf-holdings-nav]')){dock.append(link('mobile'));dock.classList.add('etf-dock941');}
  return Boolean(top&&dock);
 }
 if(add()||!document.body)return;
 const watcher=new MutationObserver(()=>{if(add())watcher.disconnect();});
 watcher.observe(document.body,{childList:true,subtree:true});
 setTimeout(()=>watcher.disconnect(),4000);
}
