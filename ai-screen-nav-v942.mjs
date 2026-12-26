export function mountAiScreenNav(doc=document) {
  if(!doc.getElementById('ai-screen-nav-style-v942')){
    const sheet=doc.createElement('link');
    sheet.id='ai-screen-nav-style-v942';sheet.rel='stylesheet';
    sheet.href=new URL('./ai-screen-nav-v942.css',doc.baseURI).href;
    doc.head.append(sheet);
  }
  function mount(host,place) {
    if(!host||host.querySelector('[data-ai-screen-nav]'))return;
    const a=doc.createElement('a');a.dataset.aiScreenNav=place;
    a.className='ai-nav942 ai-nav942-'+place;
    a.href=new URL('./ai-screen-v942.html',doc.baseURI).href;
    const icon=doc.createElement('i');icon.textContent='⌕';icon.setAttribute('aria-hidden','true');
    const label=doc.createElement('span');label.textContent='AI 篩選';a.append(icon,label);
    host.append(a);
    if(place==='desktop'){
      const check=doc.createElement('a');
      check.href=new URL('./entry-check.html',doc.baseURI).href;
      check.className='ai-nav942 ai-nav942-desktop';
      check.textContent='隔日防追高';
      host.append(check);
    }
    if(place==='mobile')host.classList.add('ai-dock942');
  }
  function bind(){
    const top=doc.querySelector('.up-nav-links'),mobile=doc.getElementById('mobileBottomDockV90');
    mount(top,'desktop');mount(mobile,'mobile');return Boolean(top&&mobile);
  }
  if(bind()||!doc.body)return;
  const observer=new MutationObserver(()=>{if(bind())observer.disconnect();});
  observer.observe(doc.body,{subtree:true,childList:true});
  setTimeout(()=>observer.disconnect(),4000);
}
