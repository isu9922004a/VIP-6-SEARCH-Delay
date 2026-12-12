/* Keep the existing public hook for older report modules. Only style the site. */
(function(root){
  'use strict';
  const d=root.document;
  if(!d)return;
  const KEY='shitou-reading-mode-v947', BRAND='石頭少爺Agent';
  const VERSION=root.ShitouReleaseV50?.displayCode||'V9.47';
  let theme='light';
  try { if(root.localStorage.getItem(KEY)==='original')theme='original'; } catch {}
  const meta=d.querySelector('meta[name="theme-color"]')||d.createElement('meta');
  meta.name='theme-color';
  if(!meta.isConnected)d.head.append(meta);

  function update(){
    const day=theme==='light';
    d.documentElement.dataset.siteTheme=theme;
    d.documentElement.style.colorScheme=day?'light':'dark';
    meta.content=day?'#ffffff':'#111927';
    if(d.body?.classList.contains('ui-polish-v1')&&!d.body.classList.contains('mario-secondary')){
      d.body.classList.toggle('dark-mode',!day);
    }
    const button=d.getElementById('marioThemeToggle');
    if(!button)return;
    button.title=day?'切換夜間模式':'切換日間模式';
    button.setAttribute('aria-label',button.title);
    const icon=day?'<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>':
      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>';
    button.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icon+'</svg>';
  }
  function apply(next){
    if(next==='mario')next='light';
    if(!['light','original'].includes(next))return;
    theme=next;
    try { root.localStorage.setItem(KEY,theme); } catch {}
    update();
    d.dispatchEvent(new CustomEvent('shitou-theme-change',{detail:{theme,version:VERSION}}));
  }
  function mount(){
    const tools=d.querySelector('.header-right-tools, .ai-header nav, .risk938-sitebar, .main > header');
    if(tools&&!d.getElementById('marioThemeToggle')){
      const button=d.createElement('button');
      button.type='button';
      button.id='marioThemeToggle';
      button.addEventListener('click',()=>apply(theme==='light'?'original':'light'));
      tools.append(button);
    }
    update();
  }
  function text(value){return String(value).replace(/孫悟空\s*STOCK(?:\s*9\.1LX)?/gi,BRAND+' '+VERSION).replace(/石頭少爺\s*(?:AGENT|Agent)/g,BRAND).replace(/\bV(?:8|9)\.\d+(?:\.\d+)?\b/g,VERSION).replace(/9\.1LX/g,VERSION);}
  root.ShitouMarioTheme=Object.freeze({VERSION,BRAND,getTheme:()=>theme,apply,text,
    isActive:()=>false,canvasActive:()=>false,color:raw=>raw,installCanvas(){}});
  update();
  if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
  root.addEventListener('pageshow',event=>{
    if(!event.persisted)return;
    try { theme=root.localStorage.getItem(KEY)==='original'?'original':'light'; } catch {}
    update();
  });
})(globalThis);
