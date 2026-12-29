import {loadDataStatus,stateText,timeText} from './postclose-status-v965.mjs';
const $=id=>document.getElementById(id),make=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
const readText=async path=>{
 const u=new URL(path,location.href);u.searchParams.set('status',String(Date.now()));
 const r=await fetch(u,{cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('資料讀取未成功');return r.text();
};
async function refresh(){
 const b=$('refresh');b.disabled=true;
 $('features').replaceChildren();$('strategies').replaceChildren();
 $('summary').textContent='正在核對官方交易日曆及各功能正式資料，請稍候。';
 try{
  const s=await loadDataStatus(readText);
  $('summary').replaceChildren(make('p','應更新至：'+(s.expected??'官方交易日曆待核對'),'label'),make('p','本次查核：'+timeText(s.checkedAt)),make('p','已更新 '+s.features.filter(x=>x.state==='CURRENT').length+' 項｜其他狀態 '+s.features.filter(x=>x.state!=='CURRENT').length+' 項。'));
  for(const f of s.features){
   const e=make('article','','card');e.dataset.state=f.state;
   e.append(make('h3',f.label,'label'),make('p',stateText(f.state)+'｜資料 '+(f.date??'日期待核對'),'details'));
   if(f.amount!==null)e.append(make('p','報表列數：'+f.amount.toLocaleString('zh-TW')+' 檔','details'));
   if(f.publishedAt)e.append(make('p','公開核對：'+timeText(f.publishedAt),'details'));else if(f.generatedAt)e.append(make('p','生成時間：'+timeText(f.generatedAt)+'（非發布時間）','details'));
   e.append(make('p',f.reason,'details'));$('features').append(e);
  }
  for(const x of s.strategies)$('strategies').append(make('p',x.id+'｜'+x.label+'：'+x.state,'strategy'));
 }catch{$('summary').textContent='目前無法核對正式資料，不使用舊資料。請稍後重新核對。';}
 finally{b.disabled=false;}
}
$('refresh').addEventListener('click',refresh);
refresh();
