import {evaluateBreakoutEvidenceV935} from './v935-offline-worker-breakout.mjs';
import {verifyPriceReferences} from './v935-chips-price-reference.mjs';
import {queryExRightsWindow} from './v935-chips-ex-rights.mjs';
import {verifyChipsBreakoutPair} from './v935-chips-breakout-evidence.mjs';

export const falseBreakVersion='V935_CHIPS_EXISTING_BREAKOUT_RESEARCH_1';
const positive=x=>Number.isFinite(x)&&x>0;
export function evaluateFalseBreakRule({age,priorClose,close,neckline,life,relativeVolume,priorRisk,threeDay}={}){
 if(!Number.isSafeInteger(age)||age<1||![priorClose,close,neckline,life,relativeVolume].every(positive)||
    !['low','medium','high'].includes(priorRisk)||!['passed','pending','failed'].includes(threeDay))return null;
 return age<=3&&priorClose>=neckline&&close<neckline&&close<life&&relativeVolume>=1.2&&
   (priorRisk!=='low'||threeDay==='failed');
}
export function buildFalseBreakEvidence(input,{marketSnapshots,exRightsReceipt}={}){
 const pair=verifyChipsBreakoutPair(input);
 if(!pair)return {schema:falseBreakVersion,state:'ARCHIVE_UNVERIFIED'};
 const {todayReport,priorReport,priorDate,tradeDate,todaySha,priorSha,priorLife}=pair;
 const prior=evaluateBreakoutEvidenceV935(priorReport.canonicalBars,priorDate);
 const today=evaluateBreakoutEvidenceV935(todayReport.canonicalBars,tradeDate,prior?.breakout);
 if(!prior||!today)return {schema:falseBreakVersion,state:'WORKER_EVIDENCE_INSUFFICIENT'};
 const br=prior.breakout,dates=input.calendarDates;
 const i=br?dates.indexOf(br.date):-1;
 const base={schema:falseBreakVersion,tradeDate,priorDate,todaySha,priorSha};
 if(!br||i<0||dates.length-1-i>3)return {...base,state:'NO_RECENT_BREAKOUT'};
 const raw={age:dates.length-1-i,priorClose:prior.close,close:today.close,neckline:br.B,life:priorLife?.price,
    relativeVolume:today.latestRelativeVolume?.relativeVolume20,priorRisk:br.falseBreakoutRisk?.level?.key,
    threeDay:today.priorThreeDay?.status?.key};
 const answer=evaluateFalseBreakRule(raw);
 if(answer===null||!priorLife||today.latestRelativeVolume.averageCount!==20)return {...base,state:'MISSING_LIFELINE_OR_VOLUME',raw};
 // Ex-rights receipts are not the entire corporate-action calendar. Also compare
 // the exchange's reported prior reference against traded closes on every event day,
 // so a split/reset cannot masquerade as a technical breakdown.
 const datesAtRisk=dates.slice(i),exRights=queryExRightsWindow(exRightsReceipt,{market:input.market,code:input.code,dates:datesAtRisk});
 if(exRights?.status==='EX_RIGHTS_EVENTS')return {...base,state:'EX_RIGHTS_EVENT_EXCLUDED',raw,exRights};
 const priceBasis=verifyPriceReferences({snapshots:marketSnapshots,bars:todayReport.canonicalBars,dates:datesAtRisk,market:input.market,code:input.code});
 if(priceBasis?.status==='DISCONTINUITY')return {...base,state:'REFERENCE_RESET_EXCLUDED',raw,exRights,priceBasis};
 if(!exRights||priceBasis?.status!=='ALIGNED')return {...base,state:'CORPORATE_ACTIONS_NOT_CLEARED',raw,exRights,priceBasis};
 return {...base,state:answer?'WARNING':'NO_TRIGGER',raw,exRights,priceBasis,eventDate:br.date,lifeDate:priorLife.k3Date,
    originalRiskFlags:br.falseBreakoutRisk.flags};
}
