// Shared prospective forecast deadline (Taiwan regular-session pre-open).
export function forecastDeadline(target) {
  if (typeof target !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(target)) return NaN;
  const parsed = Date.parse(target+'T00:00:00Z');
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0,10)!==target) return NaN;
  return Date.parse(target+'T08:30:00+08:00');
}
export function beforeForecastDeadline(target, now=new Date()) {
  return Number.isFinite(+now) && +now < forecastDeadline(target);
}
export function assertForecastDeadline(target, now=new Date()) {
  if (!beforeForecastDeadline(target,now)) throw Error('First forecast target already arrived (Taipei 08:30); do not backfill');
}
export function forecastGeneratedInTime(asOf,target,generatedAt) {
  const t=Date.parse(generatedAt), start=Date.parse(asOf+'T13:30:00+08:00');
  return Number.isFinite(t)&&Number.isFinite(start)&&t>=start&&beforeForecastDeadline(target,t);
}
