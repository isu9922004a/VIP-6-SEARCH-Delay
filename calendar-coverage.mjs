// The index can carry a short, independently verified extension before the next
// annual schedule is available. Never infer a trading day from the weekday.
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;

export function calendarCovers(calendar, today) {
  if (calendar?.verified !== true || !day(today)) return false;
  const year = today.slice(0,4), coverage = String(calendar.coverageYear);
  if (coverage === year) return true;
  return verifiedExtensionCovers(calendar, today);
}

export function verifiedExtensionCovers(calendar, today) {
  if (calendar?.verified !== true || !day(today)) return false;
  const next = calendar.nextYearEvidence, year = today.slice(0,4);
  if (next?.year !== year || String(calendar.coverageYear) !== String(Number(year)-1) ||
      next.start !== year+'-01-01' || !day(next.end) || next.end.slice(0,4) !== year ||
      today > next.end || !Array.isArray(calendar.dates) ||
      next.twse?.source !== 'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule' ||
      !/^https:\/\/dsp\.tpex\.org\.tw\/storage\/eb_data\//.test(next.tpex?.source ?? '') ||
      !digest(next.twse.sourceSha256) || !digest(next.tpex.sourceSha256)) return false;
  const dates = calendar.dates;
  if (dates.some((d,i) => !day(d) || (i && d <= dates[i-1]))) return false;
  const first = dates.find(d => d >= next.start);
  return !!first && first === next.expectedFirst && dates.at(-1) >= today && dates.at(-1) <= next.end;
}

// Legacy scanners accept a pair of years and use their own close cutoffs.
// Adapt only the view passed to that invocation, within the verified extension.
// Do not rewrite the official file, dates or any strategy code.
export function scannerCalendar(calendar, now=new Date()) {
  if (!Number.isFinite(+now) || !calendar?.nextYearEvidence) return calendar;
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(now);
  if (!verifiedExtensionCovers(calendar,today)) return calendar;
  return {...calendar, coverageYear:calendar.coverageYear+'-'+today.slice(0,4)};
}
