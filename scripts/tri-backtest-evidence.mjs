// Resolve point-in-time observations only from the dated archives. Never join an
// older quote to today's company list, rolling statements, or revised chip flow.
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const day = v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const ordered = ds => Array.isArray(ds) && ds.every((d,i) => day(d) && (!i || ds[i-1] < d));
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const pending = reason => ({ok:false,reason});
const closeTime = date => Date.parse(date+'T13:30:00+08:00');
const time = stamp => typeof stamp === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(stamp) ? Date.parse(stamp) : NaN;

function verifiedSources(manifest, dates) {
  if (!same(manifest.historyDates,dates) || !same(manifest.sourceDates,dates) ||
      !Array.isArray(manifest.officialEvidence) || manifest.officialEvidence.length !== dates.length*2) return false;
  const seen = new Set();
  for (const source of manifest.officialEvidence) {
    if (!source || !dates.includes(source.date) || !['TWSE','TPEX'].includes(source.market)) return false;
    const {date,market,retrievedAt,sha256,url} = source;
    const expected = market === 'TWSE'
      ? 'https://www.twse.com.tw/rwd/zh/fund/T86?date='+date.replaceAll('-','')+'&selectType=ALL&response=json'
      : 'https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date='+encodeURIComponent(date.replaceAll('-','/'))+'&id=&response=json';
    if (url !== expected || !digest(sha256) || !(time(retrievedAt) >= closeTime(date) &&
        time(retrievedAt) <= time(manifest.generatedAt))) return false;
    seen.add(market+date);
  }
  return seen.size === dates.length*2;
}

function observation(chips, fund, asOf, dates) {
  if (!['TWSE','TPEX'].includes(chips?.market) || chips.market !== fund?.market ||
      typeof chips.n !== 'string' || !chips.n.trim() || !Array.isArray(chips.s) ||
      chips.s.length !== dates.length || chips.s.some((r,i) => !Array.isArray(r) || r[0] !== dates[i])) return null;
  const {revenueMonth, revenue3mYoYPct, quarter, quarterBasis, operatingMarginPct, operatingMarginYoyPp} = fund;
  const month = asOf.slice(0,7);
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(revenueMonth) || revenueMonth >= month ||
      !/^20\d\d-Q[1-4]$/.test(quarter) || quarterBasis !== 'SINGLE' ||
      quarter.slice(0,4)+'-'+String(Number(quarter[6])*3).padStart(2,'0') >= month ||
      ![revenue3mYoYPct,operatingMarginPct,operatingMarginYoyPp].every(Number.isFinite) || revenue3mYoYPct < -100) return null;
  const recent = chips.s.slice(-5);
  for (const [,f,t,d,total] of recent) {
    if (![f,t,d,total].every(Number.isFinite) || Math.abs(f+t+d-total) > 1e-6) return null;
  }
  // Retain the original lot precision. Check all four one- and five-day figures.
  for (const [i,key] of ['f','t','d','tot'].entries()) {
    const sum = recent.reduce((v,r) => v+r[i+1],0);
    if (chips[key+'1'] !== recent.at(-1)[i+1] || !Number.isFinite(chips[key+'5']) ||
        Math.abs(sum-chips[key+'5']) > 1e-6) return null;
  }
  return {name:chips.n,market:chips.market,revenueMonth,revenue3mYoYPct,quarter,operatingMarginPct,operatingMarginYoyPp,
    foreignLots:chips.f1,trustLots:chips.t1,dealerLots:chips.d1,totalLots:chips.tot1,total5Lots:chips.tot5};
}

// The caller supplies verified market/calendar receipts and the immediate next
// official trading date, even for a currently unsettled signal.
export async function loadTriEvidence({root='.',date,nextDate,snapshotHash,sessions,now=new Date()}={}) {
  if (!day(date) || !day(nextDate) || nextDate <= date || !digest(snapshotHash) ||
      !ordered(sessions) || sessions.length < 20 || sessions.at(-1) !== date ||
      !Number.isFinite(+now) || +now < closeTime(date)) return pending('行情日期、交易日曆或行情指紋未核對');
  const dates = sessions.slice(-20), cutoff = Date.parse(nextDate+'T08:30:00+08:00');
  const funds = join(root,'data/fundamental-check'), chips = join(root,'data/chips');
  let fund, fundBytes, fundAsOf;
  try {
    const index = JSON.parse(await readFile(join(funds,'archive-index.json')));
    if (index?.schema !== 'FUNDAMENTAL_CHECK_ARCHIVE_V1' || !ordered(index.dates)) return pending('基本面封存索引未核對');
    fundAsOf = index.dates.findLast(d => d <= date);
    if (!fundAsOf) return pending('當時尚無已封存的基本面資料');
    fundBytes = await readFile(join(funds,'archive',fundAsOf+'.json'));
    fund = JSON.parse(fundBytes);
    if (fund?.schema !== 'FUNDAMENTAL_CHECK_V953' || fund.asOf !== fundAsOf ||
        !fund.rows || typeof fund.rows !== 'object' || Array.isArray(fund.rows)) return pending('基本面日期或封存格式不符');
  } catch {
    return pending('無法核對當時的基本面封存');
  }
  try {
    const archive = join(chips,'archive',date);
    const names = (await readdir(archive)).filter(f => /^[a-f0-9]{20}\.json$/.test(f));
    if (!names.length) return pending('缺少當日法人封存');
    // Deterministic latest approved release available before pre-open. Never
    // choose a revision by its stock coverage, trade count, or observed return.
    const available = [];
    let tooLate = false;
    for (const file of names) {
      const bytes = await readFile(join(archive,file)), m = JSON.parse(bytes);
      if (m?.schema !== 'V930_CHIPS_MANIFEST_V1' || m.tradeDate !== date ||
          m.releaseId !== file.slice(0,-5) || m.sourceSnapshotHash !== snapshotHash ||
          m.verified !== true || m.productionReady !== true || m.releaseApproved !== true) continue;
      const stamp = time(m.generatedAt);
      if (stamp >= cutoff) { tooLate = true; continue; }
      if (stamp >= closeTime(date) && stamp <= +now) available.push({m,stamp,bytes});
    }
    if (!available.length) return pending(tooLate ? '法人資料在次一交易日 08:30 前尚未備妥' : '法人封存時間、核驗狀態或行情指紋不符');
    const {m,bytes} = available.sort((a,b) => b.stamp-a.stamp || a.m.releaseId.localeCompare(b.m.releaseId))[0];
    const e = m.files?.stocks, path = 'releases/'+m.releaseId+'/stocks-latest.json';
    if (!verifiedSources(m,dates) || e?.path !== path || !digest(e.sha256)) return pending('法人交易日期或官方來源未通過核對');
    const raw = await readFile(join(chips,path));
    if (raw.length !== e.bytes || sha(raw) !== e.sha256) return pending('法人檔案與封存指紋不符');
    const payload = JSON.parse(raw);
    if (payload?.schema !== 'V930_CHIPS_STOCKS_V1' || payload.productionReady !== true ||
        payload.tradeDate !== date || payload.sourceSnapshotHash !== snapshotHash || payload.releaseId !== m.releaseId ||
        !same(payload.dates,dates) || !payload.stocks || Array.isArray(payload.stocks) ||
        payload.completeCohortCount !== m.complete20DayCohort ||
        Object.keys(payload.stocks).length !== m.complete20DayCohort) return pending('法人資料日期、來源或筆數不符');
    const records = {};
    for (const [code,row] of Object.entries(payload.stocks)) {
      if (!/^\d{4}$/.test(code)) continue;
      const record = observation(row,fund.rows[code],fundAsOf,dates);
      if (record) records[code] = record;
    }
    if (!Object.keys(records).length) return pending('無法同時核對個股法人、營收及單季營益率');
    return {ok:true,chipId:m.releaseId,chipGeneratedAt:m.generatedAt,chipSha256:e.sha256,
      chipManifestSha256:sha(bytes),fundAsOf,fundSha256:sha(fundBytes),records};
  } catch (error) {
    return pending(error.code === 'ENOENT' ? '缺少當日法人封存或原始資料' : '無法讀取當日法人封存');
  }
}
