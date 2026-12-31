import {calendarCovers} from '../calendar-coverage.mjs';
// Select a completed Taiwan session independently of the time GitHub starts a job.
const sha = /^[a-f0-9]{64}$/;
const iso = /^\d{4}-\d{2}-\d{2}$/;
const clock = new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});

export function selectChipsSession({index, calendar, market, now = new Date(), manual = false}) {
  const p = Object.fromEntries(clock.formatToParts(now).map(({type,value}) => [type,value]));
  const today = `${p.year}-${p.month}-${p.day}`;
  const yesterday = new Date(Date.parse(today+'T00:00:00Z') - 86400000).toISOString().slice(0,10);
  const minute = Number(p.hour) * 60 + Number(p.minute);
  const sessions = index?.tradingCalendar;
  if (sessions?.verified !== true || !Array.isArray(sessions.dates) || calendar?.verified !== true) {
    throw Error('盤後更新停止：官方交易日曆未核驗。');
  }
  // A delayed job may cross midnight, but never backfill an older session on a later
  // trading afternoon. At 08:45 close this recovery window; manual retries still verify all identities.
  const date = manual ? calendar.sourceSnapshotDate :
    minute >= 16 * 60 && sessions.dates.includes(today) ? today :
    minute < 8 * 60 + 45 && sessions.dates.includes(yesterday) ? yesterday : null;
  if (!date && !manual) return {eligible:false, date:null, reason:'OUTSIDE_COMPLETED_SESSION_WINDOW'};
  if (!iso.test(date ?? '') || !sessions.dates.includes(date) ||
      date > today || (date === today && minute < 16 * 60) ||
      calendar.sourceSnapshotDate !== date || calendar.dates?.at(-1) !== date ||
      index.completed !== true || index.closeDate !== date ||
      market?.marketCoverageReady !== true || market.tradeDateIso !== date ||
      !sha.test(calendar.sourceSnapshotHash ?? '') || market.contentSha256 !== calendar.sourceSnapshotHash) {
    throw Error('盤後更新停止：加權行情、個股行情及官方日曆未通過同日核驗：'+date);
  }
  return {eligible:true, date, reason:manual?'MANUAL':date===today?'SAME_DAY':'AFTER_MIDNIGHT_RECOVERY'};
}

// Separate institutional verification from AI publication so a late AI input
// can be retried without rebuilding an already verified institutional release.
export function selectChipsRefreshWork({session, market, stocks, screen, creditReady = true, tpexPending = false, rankReady = false}) {
  if (!session?.eligible) return {rebuild_chips:false, refresh_ai:false};
  const date = session.date;
  const snapshotHash = market?.contentSha256;
  const bound = sha.test(snapshotHash ?? '');
  const chipsCurrent = bound && stocks?.schema === 'V930_CHIPS_STOCKS_V1' &&
    stocks.productionReady === true && stocks.tradeDate === date &&
    stocks.sourceSnapshotHash === snapshotHash;
  const screenCurrent = bound && screen?.schema === 'SHITOU_AI_SCREEN_V942' &&
    screen.date === date && screen.snapshotHash === snapshotHash;
  // Once the exact-session institutional release and all six rank receipts
  // are verified, publish a missing AI screen before retrying optional credit.
  // The next run still retries credit; a stale/unverified chips release can
  // never take this path. Rebuilding chips always rebuilds the AI downstream.
  if (chipsCurrent && !screenCurrent && rankReady === true) {
    return {rebuild_chips:false, refresh_ai:true};
  }
  return {rebuild_chips:!chipsCurrent || !creditReady, refresh_ai:!chipsCurrent || !screenCurrent || tpexPending};
}

// Only the official chips publication can recover outside its normal window.
// Other strategies still use selectChipsSession unchanged.
export function selectChipsPublicationSession(opts) {
  const regular=selectChipsSession(opts);
  if (regular.eligible || regular.reason!=='OUTSIDE_COMPLETED_SESSION_WINDOW') return regular;
  const {index,calendar,market,now=new Date()}=opts;
  const parts=Object.fromEntries(clock.formatToParts(now).map(({type,value})=>[type,value]));
  const today=parts.year+'-'+parts.month+'-'+parts.day;
  const minute=Number(parts.hour)*60+Number(parts.minute);
  const official=index.tradingCalendar;
  const real=d=>typeof d==='string'&&iso.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  if (!calendarCovers(official,today) || !official.dates.every(real)) return regular;
  const date=official.dates.filter(d=>d<today||(d===today&&minute>=15*60)).sort().at(-1);
  if (!date||calendar.sourceSnapshotDate!==date||!Array.isArray(market?.rows)||!market.rows.length||
      market.rows.length!==market.counts?.totalRows||
      !market.rows.every(r=>r.quoteDate===date.replaceAll('-',''))||
      !['TWSE','TPEX'].every(m=>market.rows.some(r=>r.market===m))) return regular;
  try {return {...selectChipsSession({...opts,manual:true}),reason:'VERIFIED_LATE_SESSION'};}
  catch {return regular;}
}

// Outside the automatic window is a clean no-op only when the independent
// calendar actually covers today's date. Missing/ambiguous calendars stay errors.
export function shouldSkipFourthIndexReplay({index,calendar,market,now=new Date()}) {
  const session=selectChipsSession({index,calendar,market,now});
  if(session.eligible||session.reason!=='OUTSIDE_COMPLETED_SESSION_WINDOW')return false;
  const official=index.tradingCalendar;
  const p=Object.fromEntries(clock.formatToParts(now).map(({type,value})=>[type,value]));
  const today=p.year+'-'+p.month+'-'+p.day;
  const real=d=>typeof d==='string'&&iso.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  if(!sha.test(official.sourceSha256??'')||String(official.coverageYear)!==p.year||
     !official.dates.length||official.dates[0]>today||official.dates.at(-1)<today||
     !official.dates.every((d,i,a)=>real(d)&&(!i||a[i-1]<d)))return false;
  return true;
}
