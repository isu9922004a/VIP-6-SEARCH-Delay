export const falseBreakVersion='V935_CHIPS_EXISTING_BREAKOUT_RESEARCH_1';
export const falseBreakBoardSchema='V935_CHIPS_FALSE_BREAK_BOARD_1';
export const outcomes=['ARCHIVE_UNVERIFIED','WORKER_EVIDENCE_INSUFFICIENT','NO_RECENT_BREAKOUT','MISSING_LIFELINE_OR_VOLUME','EX_RIGHTS_EVENT_EXCLUDED','REFERENCE_RESET_EXCLUDED','CORPORATE_ACTIONS_NOT_CLEARED','WARNING','NO_TRIGGER'];
const positive=x=>Number.isFinite(x)&&x>0;
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export function evaluateFalseBreakRule({age,priorClose,close,neckline,life,relativeVolume,priorRisk,threeDay}={}){
 if(!Number.isSafeInteger(age)||age<1||![priorClose,close,neckline,life,relativeVolume].every(positive)||
    !['low','medium','high'].includes(priorRisk)||!['passed','pending','failed'].includes(threeDay))return null;
 return age<=3&&priorClose>=neckline&&close<neckline&&close<life&&relativeVolume>=1.2&&
   (priorRisk!=='low'||threeDay==='failed');
}
export function verifyFalseBreakBoard(parent,health){
 const d=parent?.falseBreak;
 if(d?.schema!==falseBreakBoardSchema||d.tradeDate!==parent.tradeDate||d.tradeDate!==health.latest||
   d.tradeDate!==health.chipsDate||d.priorDate!==parent.dates?.at(-2)||d.cohort!==parent.cohort||
   !Number.isSafeInteger(d.cohort)||d.cohort<=0||!Array.isArray(d.alerts)||
   !outcomes.every(x=>Number.isSafeInteger(d.counts?.[x])&&d.counts[x]>=0)||
   outcomes.reduce((n,x)=>n+d.counts[x],0)!==d.cohort||d.alerts.length!==d.counts.WARNING)return null;
 const seen=new Set(),dates=parent.dates,sector=new Set(parent.sectors?.map(x=>x.name));
 for(const a of d.alerts){
  if(!a||typeof a.code!=='string'||!/^\d{4}$/.test(a.code)||seen.has(a.code)||
     !a.name||!sector.has(a.sector)||!sha(a.todaySha)||!sha(a.priorSha)||
     !sha(a.exRightsSha)||!dates.slice(-4,-1).includes(a.eventDate)||a.raw?.age!==dates.length-1-dates.indexOf(a.eventDate)||
     typeof a.lifeDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(a.lifeDate)||a.lifeDate>d.priorDate||
     !Array.isArray(a.flags)||a.flags.length>6||a.flags.some(s=>typeof s!=='string')||evaluateFalseBreakRule(a.raw)!==true)return null;
  seen.add(a.code);
 }
 return d;
}
