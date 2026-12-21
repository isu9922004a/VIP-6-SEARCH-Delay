// Independent, explainable completed-session observation screen. No strategy or order integration.
export const AI_SCHEMA = 'SHITOU_AI_SCREEN_V942';
export const MIN_AVG_AMOUNT = 100_000_000;
export const MIN_SCORE = 65;
export const QUOTAS = Object.freeze({
  green:{name:'🟢 綠燈',base:8,early:8}, yellow:{name:'🟡 黃燈',base:6,early:4},
  red:{name:'🔴 紅燈',base:4,early:2}, unknown:{name:'⚪ 未核驗',base:0,early:0}
});
export const TRACKS = {base:'蓄勢',early:'強勢初動'};
export const SOURCE_REASONS = {
  trade:'近 5 日官方成交金額不足', thin:'日均成交值未達 1 億',
  ohlcv:'近 21 日完成日 K 或可比量能不足', chips:'同日三大法人股數／估值不足'
};
export const DIAG_REASONS = {
  baseRange:'蓄勢：近 10 日振幅逾 20%',baseNear:'蓄勢：離前高太遠或已越過蓄勢區',
  baseVolume:'蓄勢：5 日中位數量比不在 0.65–1.80 倍',
  earlyBreak:'初動：未剛站過前 10 日高點，或突破已過遠',
  earlyVolume:'初動：5 日中位數量比未達 1.35 倍',
  score:'已符合型態但總分未達 65 分',quota:'已達標但超出燈號配額'
};
export const FACTORS = ['結構','量能','價位','籌碼'];
export const STRATEGY_NAMES = ['主升段','隔日當沖','強勢飆股','主力生命線成本','帶量突破','MACD+'];
// A tuple keeps the release payload small enough for mobile. Columns are fixed for this schema.
export const INPUT_FIELDS = ['code','name','close','avgAmount','volumeRatio','rangePct','breakPct','previousBreakPct',
  'ma20Pct','dailyPct','upperWick','chipPct','chipLots','streak','strategyMask'];
const validDate = s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(Date.parse(s));
const count = n=>Number.isSafeInteger(n)&&n>=0;
const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(n,hi));
const formatScore=(n,max)=>Math.round(clamp(n)*max);
const numeric = Number.isFinite;
const joinDate = d=>new Date(d+'T00:00:00Z');
const shift = (date,days)=>{const x=joinDate(date);x.setUTCDate(x.getUTCDate()+days);return x.toISOString().slice(0,10);};
// Preserve the independently verified 2026 scheduled closures for already
// published screens whose annual holiday API rolled to 2027. Source: TWSE
// 2026 official calendar, also used by update-market-snapshot.mjs.
const FALLBACK_TWSE_CLOSED_2026 = Object.freeze({
  '20260101':'中華民國開國紀念日','20260212':'市場無交易','20260213':'市場無交易',
  '20260216':'農曆春節','20260217':'農曆春節','20260218':'農曆春節','20260219':'農曆春節','20260220':'農曆春節',
  '20260227':'和平紀念日補假','20260403':'兒童節補假','20260406':'清明節補假','20260501':'勞動節',
  '20260619':'端午節','20260925':'中秋節','20260928':'教師節','20261009':'國慶日補假',
  '20261026':'臺灣光復暨金門古寧頭大捷紀念日補假','20261225':'行憲紀念日'
});
const calendarHash = /^[a-f0-9]{64}$/;
const actualDate = d=>validDate(d)&&joinDate(d).toISOString().slice(0,10)===d;
export function verifiedAiSessionCalendar(indexCalendar){
  if(indexCalendar?.verified!==true||!calendarHash.test(indexCalendar.sourceSha256||'')||
     !/^20\d\d$/.test(String(indexCalendar.coverageYear))||
     !Array.isArray(indexCalendar.dates)||!indexCalendar.dates.length||
     !indexCalendar.dates.every((d,i,a)=>actualDate(d)&&(!i||a[i-1]<d)))return null;
  return {verified:true,source:indexCalendar.source,sourceSha256:indexCalendar.sourceSha256,
    coverageYear:String(indexCalendar.coverageYear),dates:indexCalendar.dates};
}
export function taipeiLatestScreenDay(calendar,now=new Date()){
  if(!Number.isFinite(+now))return null;
  const day=now.toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
  const cut=Date.parse(day+'T15:00:00+08:00');
  // New screens and the compiler use the same exchange session dates as the
  // independently verified index, including verified next-year extensions.
  if(calendar?.verifiedSessions){
    const v=verifiedAiSessionCalendar(calendar.verifiedSessions);
    if(!v||v.dates[0]>day||v.dates.at(-1)<day)return null;
    return v.dates.filter(d=>d<day||(d===day&&+now>=cut)).at(-1)??null;
  }
  // Legacy already-published screens: keep the explicit known 2026 holidays.
  if(calendar?.ready!==true||!Array.isArray(calendar.closures)||!Array.isArray(calendar.specialTradingDates))return null;
  const closed=new Set([...Object.keys(FALLBACK_TWSE_CLOSED_2026),...calendar.closures.map(d=>d.date)]);
  const additions=new Set(calendar.specialTradingDates.map(d=>d.date));
  const covered=new Set(['2026',...calendar.closures.map(d=>String(d.date).slice(0,4))]);
  for(let i=+now>=cut?0:1;i<15;i++){
    const d=shift(day,-i),k=d.replaceAll('-',''),weekday=joinDate(d).getUTCDay();
    if(!covered.has(d.slice(0,4)))return null;
    if(!closed.has(k)&&(additions.has(k)||(weekday>0&&weekday<6)))return d;
  }
  return null;
}
export function unpackScreenInput(p){
  if(p?.schema!==AI_SCHEMA||!validDate(p.date)||!Array.isArray(p.sessions)||p.sessions.length!==21||
     p.sessions.at(-1)!==p.date||!p.sessions.every((d,i)=>validDate(d)&&(!i||d>p.sessions[i-1]))||
     !Object.hasOwn(QUOTAS,p.signal)||!/^[a-f0-9]{64}$/.test(p.snapshotHash||'')||
     !Array.isArray(p.items)||!Object.keys(SOURCE_REASONS).every(k=>count(p.sourceReasons?.[k]))||
     !count(p.universe)||p.universe!==p.items.length+Object.keys(SOURCE_REASONS).reduce((a,k)=>a+p.sourceReasons[k],0))throw Error('盤後掃描資料格式不符');
  const seen=new Set();
  const rows=p.items.map(t=>{
    if(!Array.isArray(t)||t.length!==INPUT_FIELDS.length||!/^\d{4}$/.test(t[0])||seen.has(t[0])||
       typeof t[1]!=='string'||!t[1]||!t.slice(2).every(numeric)||t[2]<=0||t[3]<MIN_AVG_AMOUNT||
       t[4]<0||t[5]<0||t[10]<0||t[10]>1||!Number.isInteger(t[13])||Math.abs(t[13])>20||
       !Number.isInteger(t[14])||t[14]<0||t[14]>63)throw Error('盤後個股資料格式不符');
    seen.add(t[0]);return Object.fromEntries(INPUT_FIELDS.map((k,i)=>[k,t[i]]));
  });
  return rows;
}
export function scoreTracks(x) {
  const eligibility = {
    base:{baseRange:x.rangePct<=20,baseNear:x.breakPct>=-8&&x.breakPct<=1.3,baseVolume:x.volumeRatio>=.65&&x.volumeRatio<=1.8},
    early:{earlyBreak:x.previousBreakPct<=0&&x.breakPct>0&&x.breakPct<=7,earlyVolume:x.volumeRatio>=1.35}
  };
  const flags=[];
  if(x.upperWick>=.48&&x.volumeRatio>=1.8)flags.push({label:'爆量長上影',points:12});
  if(x.ma20Pct>13)flags.push({label:'月線乖離過大',points:12});
  if(x.dailyPct>8)flags.push({label:'單日急漲',points:8});
  if(x.chipPct < -2)flags.push({label:'法人籌碼偏弱',points:10});
  const penalty=flags.reduce((n,f)=>n+f.points,0);
  const chip=formatScore((x.chipPct+4)/8,20);
  const components={
    base:[formatScore(1-(x.rangePct-4)/23,30),formatScore(1-Math.abs(x.volumeRatio-1.05)/1.35,25),
      formatScore(1-Math.abs(x.breakPct+1.5)/13,25),chip],
    early:[formatScore((Math.min(x.ma20Pct,12)+4)/16,30),formatScore((x.volumeRatio-.75)/1.25,25),
      formatScore(1-Math.abs(x.breakPct-2.5)/6,25),chip]
  };
  return Object.fromEntries(Object.keys(TRACKS).map(track=>{
    const failed=Object.entries(eligibility[track]).filter(([,ok])=>!ok).map(([r])=>r), sub=components[track];
    return [track,{track,sub,failed,flags,score:Math.max(0,sub.reduce((n,v)=>n+v,0)-penalty)}];
  }));
}
export class ScreenScan {
  constructor(input) {
    this.input=input; this.rows=unpackScreenInput(input);this.at=0;this.passed=[];this.technical=0;this.highScores=0;
    this.reasons=Object.fromEntries(Object.keys(DIAG_REASONS).map(k=>[k,0]));
  }
  next(chunk=90) {
    const limit=Math.min(this.rows.length,this.at+Math.max(1,Math.trunc(chunk)));
    for(;this.at<limit;this.at++){
      const row=this.rows[this.at], trials=Object.values(scoreTracks(row));
      trials.flatMap(t=>t.failed).forEach(k=>this.reasons[k]++);
      const matches=trials.filter(t=>!t.failed.length);
      if(!matches.length)continue;
      this.technical++;
      const qualified=matches.filter(t=>t.score>=MIN_SCORE);
      if(!qualified.length){this.reasons.score++;continue;}
      this.highScores++;
      this.passed.push({row,qualified});
    }
    return this.at>=this.rows.length;
  }
  result() {
    if(this.at<this.rows.length)throw Error('篩選尚未完成');
    const quota=QUOTAS[this.input.signal], options=this.passed.flatMap(({row,qualified})=>qualified.map(t=>({...row,...t})));
    options.sort((a,b)=>b.score-a.score||b.avgAmount-a.avgAmount||a.code.localeCompare(b.code)||a.track.localeCompare(b.track));
    const selected=[], used=new Set(), counts={base:0,early:0};
    for(const option of options){
      if(used.has(option.code)||counts[option.track]>=quota[option.track])continue;
      used.add(option.code); counts[option.track]++; selected.push({...option,rank:selected.length+1});
    }
    const reasons={...this.input.sourceReasons,...this.reasons,quota:this.highScores-selected.length};
    const funnel=[this.input.universe,this.input.universe-reasons.trade-reasons.thin,this.rows.length,selected.length];
    return {date:this.input.date,signal:this.input.signal,quota,counts,funnel,reasons,technical:this.technical,highScores:this.highScores,
      candidates:selected};
  }
}
