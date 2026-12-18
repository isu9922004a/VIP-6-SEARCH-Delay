import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
const root=new URL('../../',import.meta.url);
const src=file=>readFileSync(new URL(file,root),'utf8');
function elt(tag='div'){
  return {tag,dataset:{},style:{},children:[],textContent:'',hidden:false,
    setAttribute(){},toggleAttribute(){},addEventListener(){},querySelectorAll(){return []},
    append(...x){this.children.push(...x)},prepend(...x){this.children.unshift(...x)},
    replaceChildren(...x){this.children=x;}};
}
function dom(){
  const ids=new Map(),host=elt(),head=elt();
  return {host,head,baseURI:'https://test.invalid/',querySelector:()=>host,createElement:elt,getElementById(id){
    if(!ids.has(id)){const node=elt();node.id=id;ids.set(id,node);}return ids.get(id);
  }};
}
function assertCard(card,direction,keywords){
  assert.equal(card.tag,'details');assert.equal(card.open,true);assert.equal(card.dataset.nextdayScenario,direction);
  assert.match(card.children[0].textContent,/明日情境.*非即時訊號/);
  const body=card.children.map(o=>o.textContent).join('\n');
  for(const word of keywords)assert.ok(body.includes(word),word);
}
test('long board shows plan only for candidates without altering order or partial-data notice',()=>{
  const document=dom(),root={document};root.window=root;
  const js=src('nextday-daytrade-ui-v1.js').replace('  async function run(force = false)', '  root.renderForTest = show;\n  async function run(force = false)');
  runInNewContext(js,{document,window:root,globalThis:root});
  const base={observations:[],auditRows:[],date:'2026-12-17',done:2,total:2,insufficientHistory:0,unavailable:0,ruleVersion:'test',complete:true};
  const row={code:'4541',name:'測試',type:'近端突破',entry:53,stop:51,target:56,noChase:54,netReward:.02,netRR:2,atrPct:.03,ratio:1.5};
  const list=document.getElementById('dayTradeList');
  root.renderForTest({...base,candidates:[row,{...row,code:'4743'}]});
  assertCard(list.children[0],'long',['開高','拉回','失效價']);
  assert.deepEqual(list.children.slice(1).map(x=>x.dataset.stockCode),['4541','4743']);
  root.renderForTest({...base,complete:false,candidates:[row]});
  assert.match(list.children[0].textContent,/資料有缺漏/);
  assertCard(list.children[1],'long',['不自動反手']);
  root.renderForTest({...base,candidates:[]});
  assert.equal(list.children.length,1);assert.match(list.children[0].textContent,/沒有符合/);
});
test('short board shows a distinct plan without inventing prices, and preserves zero/partial messages',()=>{
  const document=dom(),root={};
  const js=src('nextday-short-v940-ui.mjs').replace(/^import .*;\n/gm,'')
    .replace('export function mountNextDayShort','function mountNextDayShort')
    .replace(" setDirection('long');\n}"," setDirection('long');\n window.renderForTest=display;\n}");
  const context={URL,document,window:root,renderSelectionFunnel(){},mountRankingImages(){},createStockDetailLink:()=>elt('a')};
  runInNewContext(js+'\nmountNextDayShort(document,window);',context);
  const output=document.host.children.at(-1).children.at(-1);
  const base={date:'2026-12-17',skippedPendingCount:0,funnelStats:{final:1}};
  root.renderForTest({...base,candidates:[{code:'4541',name:'測試',signal:'測試',close:53,volumeRatio:1.5,ma5:52,ma10:51,upperPct:20}]});
  assertCard(output.children[1],'short',['開低','反彈','資格未確認']);
  assert.doesNotMatch(output.children[1].children.map(n=>n.textContent).join(''),/\d+(?:\.\d+)? 元/);
  root.renderForTest({...base,skippedPendingCount:1,candidates:[]});
  assert.equal(output.children.length,2);assert.match(output.children[1].textContent,/資料未齊/);
  root.renderForTest({...base,candidates:[]});
  assert.equal(output.children.length,2);assert.match(output.children[1].textContent,/沒有符合/);
});
