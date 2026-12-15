(function(root){
  'use strict';
  const doc=root.document,$=id=>doc.getElementById(id);
  const api=root.ShitouChipsHealth935;
  if(!api)return;
  async function read(path){
    const response=await fetch(path,{cache:'no-store'});
    if(!response.ok)throw Error('HTTP '+response.status);
    return response.json();
  }
  const strategyRequests=new Map();
  function loadStrategies(health){
    const version=root.ShitouReleaseV50?.webRankArchiveVersion??root.ShitouReleaseV50?.displayCode;
    const id=[health.latest,health.snapshotHash,version].join('|');
    if(strategyRequests.has(id))return strategyRequests.get(id);
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    const pending=import('./chips-rank-health-v935.mjs?v=V9.35-P3R').then(m=>m.loadVerifiedStrategyRanks({
      date:health.latest,snapshotHash:health.snapshotHash,version
    },path=>fetch(path,{cache:'no-store',signal:controller.signal})))
      .finally(()=>{clearTimeout(timeout);if(strategyRequests.get(id)===pending)strategyRequests.delete(id);});
    strategyRequests.clear();strategyRequests.set(id,pending);
    return pending;
  }
  function showDataHealth(health){
    const status=$('chipsHealthStatusV935'),sources=$('chipsHealthSourcesV935');
    if(!status||!sources||!health)return;
    const labels={complete:'🟢 已完成更新',partial:'🟡 部分資料缺漏',updating:'🟠 資料更新中',error:'🔴 資料異常',insufficient:'⚪ 資料不足'};
    status.dataset.state=health.status;
    status.textContent=labels[health.status]+'｜'+health.message;
    const fields=[
      '最新確認交易日：'+(health.latest??'尚未核驗'),
      '個股行情日期（證交所／櫃買中心）：'+(health.quoteDate??'尚未核驗'),
      '三大法人與板塊日期（證交所 T86／櫃買中心）：'+(health.chipsDate??'尚未核驗'),
      ...(health.updatedAt?['籌碼最近成功更新：'+new Date(health.updatedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})+'（台灣時間）']:[]),
      ...(health.coveragePct===null?[]:['籌碼發布日的同日配對：'+health.matched.toLocaleString('zh-TW')+'／'+health.universe.toLocaleString('zh-TW')+' 檔（'+health.coveragePct.toFixed(1)+'%）；資料不足 '+health.missing.toLocaleString('zh-TW')+' 檔。',
        '板塊使用近 20 個交易日均有資料的共同普通股：'+health.commonCohort.toLocaleString('zh-TW')+' 檔。']),
      health.moneyNotice
    ];
    sources.replaceChildren(...fields.map(text=>{const li=doc.createElement('li');li.textContent=text;return li;}));
    const prior=$('chipsRankHealthV935');
    const key=[health.latest,health.snapshotHash,root.ShitouReleaseV50?.displayCode].join('|');
    if(prior?.dataset.key===key)return;
    prior?.remove();
    if(!health.latest||!health.snapshotHash)return;
    const area=doc.createElement('div');
    area.id='chipsRankHealthV935';area.dataset.key=key;
    const button=doc.createElement('button');
    button.type='button';button.className='mini-btn';button.textContent='核對六套策略的盤後日期';
    const note=doc.createElement('p');note.setAttribute('role','status');
    const list=doc.createElement('ul');
    area.append(button,note,list);sources.after(area);
    button.addEventListener('click',async()=>{
      button.disabled=true;note.textContent='正在比對正式榜單與交易日。';
      list.replaceChildren();
      try{
        const result=await loadStrategies(health);
        const verified=result.filter(x=>x.status!=='unverified').length;
        const complete=result.filter(x=>x.status==='complete').length;
        note.textContent='同日榜單 '+verified+'／6 套已核驗；其中 '+complete+' 套為完整市場。缺漏不代表沒有入選。';
        list.replaceChildren(...result.map(x=>{
          const li=doc.createElement('li'),texts={complete:'完整市場核驗',partial:'部分市場核驗',unverified:'尚未核驗，不引用舊資料'};
          li.textContent=x.strategy+'｜'+x.name+'：'+(x.date?x.date+'｜':'')+texts[x.status];
          return li;
        }));
      }catch(_){note.textContent='無法核對六套榜單，暫不引用策略結果。';}
      finally{button.disabled=false;}
    });
  }
  let revision=0, lastSector=null, lastError='';
  function refresh(){
    if(doc.body.dataset.workspaceV831!=='filters'||doc.body.dataset.workspaceFilterV831!=='chips')return;
    const host=$('chipsBubbleChartHost'),eventError=host?.querySelector('.chips-error')?.textContent?.trim()||'';
    const sector=root.ShitouChipsUiV1?.getState?.().sectorDoc;
    if(!sector&&!eventError){revision++;lastSector=null;lastError='';return;}
    if(sector===lastSector&&eventError===lastError)return;
    lastSector=sector;lastError=eventError;
    const key=++revision;
    const paths=['./data/market/research-calendar.json','./data/market/latest.json','./data/chips/manifest.json'];
    Promise.all(paths.map(path=>read(path).catch(()=>null))).then(([calendar,market,manifest])=>{
      if(key!==revision)return;
      const health=api.assess({calendar,market,manifest,sector});
      if(/資料驗證失敗：|資料格式錯誤/.test(eventError)){
        health.status='error';health.message='籌碼來源未通過核驗，暫不顯示板塊資料與覆蓋率。';
      }
      showDataHealth(health);
      import('./chips-war-room-v935.mjs?v=V9.35-RELEASE1').then(module=>{
        if(key!==revision)return;
        let panel=$('chipsWarRoomV935');
        if(!panel){
          panel=doc.createElement('details');panel.id='chipsWarRoomV935';
          $('chipsHealthV935').after(panel);
        }
        const opened=panel.hasChildNodes()?panel.open:true;
        module.renderWarRoom(panel,health,sector);
        panel.open=opened;
        const periodId='chipsPeriodicV935',sentId='chipsSentimentV935',instId='chipsInstitutionsV935',heatId='chipsHeatmapV935',sectorRankId='chipsSectorRankingV935',concId='chipsConcentrationV935',resId='chipsResonanceV935',riskId='chipsRiskV935',watchId='chipsWatchV935',qualityId='chipsQualityV935',shareId='chipsReportsV935',prior=$(periodId),periodKey=[health.chipsDate,health.latest,sector?.releaseId].join('|');
        if(!sector||!manifest||!calendar||!health.chipsDate){prior?.remove();$(sentId)?.remove();$(instId)?.remove();$(heatId)?.remove();$(sectorRankId)?.remove();$(concId)?.remove();$(resId)?.remove();$(riskId)?.remove();$(watchId)?.remove();$(qualityId)?.remove();$(shareId)?.remove();return;}
        if(prior?.dataset.key===periodKey&&$(sentId)&&$(instId)&&$(heatId)&&$(sectorRankId)&&$(concId)&&$(resId)&&$(riskId)&&$(watchId)&&$(qualityId)&&$(shareId))return;
        prior?.remove();$(sentId)?.remove();$(instId)?.remove();$(heatId)?.remove();$(sectorRankId)?.remove();$(concId)?.remove();$(resId)?.remove();$(riskId)?.remove();$(watchId)?.remove();$(qualityId)?.remove();$(shareId)?.remove();
        const el=doc.createElement('details');el.id=periodId;el.dataset.key=periodKey;panel.after(el);
        const inst=doc.createElement('details');inst.id=instId;inst.className='chips-detail-panel';el.before(inst);
        const sent=doc.createElement('details');sent.id=sentId;sent.className='chips-detail-panel';inst.before(sent);sent.open=true;
        const board=doc.createElement('details');board.id=sectorRankId;board.className='chips-detail-panel';board.open=true;el.after(board);
        const heat=doc.createElement('details');heat.id=heatId;heat.className='chips-detail-panel';board.after(heat);
        const conc=doc.createElement('details');conc.id=concId;conc.className='chips-detail-panel';heat.after(conc);
        const quality=doc.createElement('details');quality.id=qualityId;quality.className='chips-detail-panel';conc.after(quality);
        const risk=doc.createElement('details');risk.id=riskId;risk.className='chips-detail-panel';quality.after(risk);
        const res=doc.createElement('details');res.id=resId;res.className='chips-detail-panel';risk.after(res);
        const watch=doc.createElement('details');watch.id=watchId;watch.className='chips-detail-panel';res.after(watch);
        const share=doc.createElement('details');share.id=shareId;share.className='chips-detail-panel';watch.after(share);
        let selectedQuality=null;
        const periodic=import('./chips-periodic-v935.mjs?v=V9.35-P1B');
        let request=null;
        function loadPeriods(){
          if(request)return request;
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
          request=periodic.then(module=>module.loadChipPeriods(sector,manifest,calendar,{
            validate:root.ShitouChipsUiV1.validatePayload,
            fetcher:path=>fetch(path,{cache:'no-store',signal:controller.signal})
          })).catch(error=>{request=null;throw error;}).finally(()=>clearTimeout(timer));
          return request;
        }
        let relativeRequest=null;
        function loadRelative(cohort){
          if(relativeRequest)return relativeRequest;
          relativeRequest=readRelative(cohort).catch(error=>{relativeRequest=null;throw error;});
          return relativeRequest;
        }
        async function readRelative(cohort){
          if(!manifest.files?.relative)return null;
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
          try{
            const m=await import('./chips-relative-release-v935.mjs?v=V9.35-P2R');
            return await m.loadRelativeRelease(manifest,sector,cohort,{fetcher:path=>fetch(path,{cache:'no-store',signal:controller.signal})});
          }finally{clearTimeout(timer);}
        }
        function moduleError(target,section){
          if(!target.isConnected)return;
          target.className='chips-detail-panel';
          const summary=doc.createElement('summary'),note=doc.createElement('p');
          summary.textContent=section;note.textContent='無法載入此區塊，請重新整理頁面。';target.replaceChildren(summary,note);
        }
        const institutions=import('./chips-institutions-v935.mjs?v=V9.42-R1');
        const stockRequests=new Map();
        let institutionRequest=null,verifiedInstitutionBytes=null;
        function fetchSentimentArchive(path,options){
          // History verifies its own sealed manifest and the SHA of these exact bytes.
          if(verifiedInstitutionBytes&&path==='./data/chips/'+manifest.files?.institution?.path)
            return Promise.resolve(new Response(verifiedInstitutionBytes));
          return fetch(path,options);
        }
        function institutionFetch(loader){
          const c=new AbortController(),timer=setTimeout(()=>c.abort(),10000);
          return institutions.then(module=>loader(module,path=>fetch(path,{cache:'no-store',signal:c.signal}))).finally(()=>clearTimeout(timer));
        }
        function loadInstitution(){
          if(!institutionRequest)institutionRequest=institutionFetch((m,fetcher)=>m.loadInstitution(manifest,sector,{fetcher,onVerifiedBytes:bytes=>{verifiedInstitutionBytes=bytes;}}))
            .catch(error=>{institutionRequest=null;throw error;});
          return institutionRequest;
        }
        function loadStocks(parent,name){
          if(stockRequests.has(name))return stockRequests.get(name);
          const pending=institutionFetch((m,fetcher)=>m.loadStockInstitution(manifest,parent,name,{fetcher}))
            .catch(error=>{stockRequests.delete(name);throw error;});
          stockRequests.set(name,pending);return pending;
        }
        import('./chips-sentiment-v935.mjs?v=V9.35-P1H-R1').then(module=>{
          if(sent.isConnected)module.mountSentiment(sent,{load:loadInstitution,manifest,health,fetchArchive:fetchSentimentArchive});
        }).catch(()=>moduleError(sent,'03｜市場情緒指數'));
        institutions.then(module=>{
          if(inst.isConnected)module.mountInstitutions(inst,{health,load:loadInstitution,loadStocks:manifest.files?.institutionStocks?loadStocks:null});
        }).catch(()=>moduleError(inst,'04｜三大法人籌碼結構'));
        periodic.then(({mountPeriodicChips})=>{
          if(el.isConnected)mountPeriodicChips(el,{sector,health,loadPeriods,loadRelative,math:root.ShitouChipsMath930});
        }).catch(()=>moduleError(el,'05｜板塊泡泡圖 2.0'));
        import('./chips-sector-ranks-v935.mjs?v=V9.35-P1R').then(({mountSectorRanks})=>{
          if(board.isConnected)mountSectorRanks(board,{health,sector,math:root.ShitouChipsMath930,loadPeriods,loadRelative,loadInstitution});
        }).catch(()=>moduleError(board,'06｜板塊資金強弱 TOP 8'));
        import('./chips-heatmap-v935.mjs?v=V9.35-P2R').then(({mountChipsHeatmap})=>{
          if(heat.isConnected)mountChipsHeatmap(heat,{health,loadPeriods,loadRelative});
        }).catch(()=>moduleError(heat,'07｜20 日板塊資金輪動熱力圖'));
        import('./chips-concentration-v935.mjs?v=V9.42').then(({mountChipsConcentration})=>{
          if(conc.isConnected)mountChipsConcentration(conc,{health,loadPeriods,loadRanks:()=>loadStrategies(health),loadMarketCap:manifest.files?.institution?loadInstitution:null,
            loadBreadth:manifest.files?.institutionStocks?async(name,codes)=>{
              const parent=await loadInstitution();
              if(!parent)return null;
              const d=await loadStocks(parent,name);
              if(!d)return null;
              const m=await institutions,breadth=m.measureSectorMa20(d,codes);
              return breadth?{...breadth,relative:m.rankSectorRelative(d)}:null;
            }:null});
        }).catch(()=>moduleError(conc,'08｜產業龍頭與資金集中度'));
        import('./chips-quality-v935.mjs?v=V9.35-P4Q2').then(({mountQuality})=>{
          if(quality.isConnected)mountQuality(quality,{health,loadInstitution,onSelect:q=>{selectedQuality=q;},loadStocks:manifest.files?.institutionStocks?loadStocks:null});
        }).catch(()=>moduleError(quality,'09｜籌碼品質雷達'));
        import('./chips-risk-v935.mjs?v=V9.42').then(({mountChipsRisk})=>{
          if(risk.isConnected)mountChipsRisk(risk,{health,loadInstitution});
        }).catch(()=>moduleError(risk,'10｜籌碼風險預警'));
        import('./chips-reports-v935.mjs?v=V9.35-P5EM').then(({mountChipsReports})=>{
          if(share.isConnected)mountChipsReports(share,{health,sector,loadPeriods,loadInstitution,getQuality:()=>selectedQuality,
            math:root.ShitouChipsMath930,isCurrent:()=>root.ShitouChipsUiV1?.getState?.().sectorDoc?.releaseId===sector.releaseId});
        }).catch(()=>moduleError(share,'13｜圖片報告及 LINE 分享'));
        import('./chips-watchlist-v935.mjs?v=V9.42').then(({mountWatchlist})=>{
          if(watch.isConnected)mountWatchlist(watch,{health,loadInstitution});
        }).catch(()=>moduleError(watch,'12｜下一交易日籌碼觀察名單'));
        import('./chips-resonance-v935.mjs?v=V9.42').then(({mountResonance})=>{
          if(res.isConnected)mountResonance(res,{health,loadPeriods,loadRanks:()=>loadStrategies(health),
            loadInstitution,loadStocks:manifest.files?.institutionStocks?loadStocks:null});
        }).catch(()=>moduleError(res,'11｜六套策略籌碼共振'));


      }).catch(()=>{});
    });
  }
  function init(){
    const host=$('chipsBubbleChartHost');
    if(!host||!$('chipsHealthV935'))return;
    const observer=new MutationObserver(refresh);
    observer.observe(host,{childList:true});
    observer.observe(doc.body,{attributes:true,attributeFilter:['data-workspace-v831','data-workspace-filter-v831']});
    refresh();
  }
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})(globalThis);
