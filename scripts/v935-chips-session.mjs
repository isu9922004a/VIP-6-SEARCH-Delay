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
export function selectChipsRefreshWork({session, market, stocks, screen, creditReady = true}) {
  if (!session?.eligible) return {rebuild_chips:false, refresh_ai:false};
  const date = session.date;
  const snapshotHash = market?.contentSha256;
  const bound = sha.test(snapshotHash ?? '');
  const chipsCurrent = bound && stocks?.schema === 'V930_CHIPS_STOCKS_V1' &&
    stocks.productionReady === true && stocks.tradeDate === date &&
    stocks.sourceSnapshotHash === snapshotHash;
  const screenCurrent = bound && screen?.schema === 'SHITOU_AI_SCREEN_V942' &&
    screen.date === date && screen.snapshotHash === snapshotHash;
  return {rebuild_chips:!chipsCurrent || !creditReady, refresh_ai:!chipsCurrent || !screenCurrent};
}
