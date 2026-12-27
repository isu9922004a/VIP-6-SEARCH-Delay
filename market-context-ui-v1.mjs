import {loadMarketContext,contextText} from './market-context-v1.mjs';
const input=document.querySelector('#context-input'),form=document.querySelector('#context-form'),out=document.querySelector('#context-result'),status=document.querySelector('#context-status');
const readText=async path=>{const r=await fetch(new URL(path,document.baseURI),{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Data pending');return r.text()};
let generation=0;
async function render(query){
 const gen=++generation;out.replaceChildren();status.textContent='正在核對最新盤後資料…';
 const code=/^\d{4}$/.test(query)?query:undefined;
 const view=await loadMarketContext(readText,{code,name:query&&!code?query:undefined});
 if(gen!==generation)return;
 const [heading,...parts]=contextText(view).split('\n\n');status.textContent=heading;
 for(const part of parts){const a=document.createElement('article'),p=document.createElement('p');const colon=part.indexOf('：');
 if(colon>0&&colon<20){const h=document.createElement('h2');h.textContent=part.slice(0,colon);a.append(h);p.textContent=part.slice(colon+1)}else p.textContent=part;
 a.append(p);if(part.startsWith('只看盤後'))a.className='note';out.append(a);}
 if(view?.stock){const a=document.createElement('a');a.href='./?stock='+encodeURIComponent(view.stock.code);a.textContent='返回該股原個股報告、進場及停損條件 →';out.append(a);}
}
function query(q){const u=new URL(location.href);if(q)u.searchParams.set('code',q);else u.searchParams.delete('code');history.replaceState(null,'',u);input.value=q;return render(q);}
form.addEventListener('submit',e=>{e.preventDefault();query(input.value.trim().normalize('NFKC'))});document.querySelector('#context-all').addEventListener('click',()=>query(''));
query((new URL(location.href).searchParams.get('code')??'').slice(0,24).trim().normalize('NFKC'));
