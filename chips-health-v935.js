(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ShitouChipsHealth935 = api;
})(globalThis, function () {
  'use strict';
  const date = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const sha = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const moneyNotice = '估算法人淨買賣超金額＝當日未還原收盤價 × 法人淨買賣股數；不是實際成交金額，也不等於整體市場資金流向。';
  function assess({calendar, market, manifest, sector} = {}) {
    const latest = calendar?.sourceSnapshotDate;
    const result = {latest:null, snapshotHash:null, quoteDate:null, chipsDate:null, sectorDate:null, updatedAt:null,
      universe:null, matched:null, missing:null, coveragePct:null, commonCohort:null, moneyNotice};
    const state = (status, message) => ({...result, status, message});
    if (!calendar || !market) return state('insufficient','交易日或行情來源暫時無法核對，先不要依這份資料判斷最新資金流向。');
    if (calendar.verified !== true || !date(latest) || calendar.dates?.at(-1) !== latest ||
        !sha(calendar.sourceSnapshotHash) || market.marketCoverageReady !== true ||
        market.tradeDateIso !== latest || market.contentSha256 !== calendar.sourceSnapshotHash) {
      return state('error','官方行情日期或資料指紋不一致，暫停判斷最新資金流向。');
    }
    result.latest = latest;
    result.snapshotHash = calendar.sourceSnapshotHash;
    result.quoteDate = market.tradeDateIso;
    if (!manifest || !sector) return state('updating','最新交易日已確認，但籌碼發布檔尚未通過核驗。缺資料不等於沒有買超。');
    const d = manifest.tradeDate;
    if (manifest.schema !== 'V930_CHIPS_MANIFEST_V1' || manifest.productionReady !== true ||
        manifest.releaseApproved !== true || manifest.verified !== true || !date(d) ||
        !calendar.dates.includes(d) || d > latest || sector.tradeDate !== d ||
        !/^[a-f0-9]{20}$/.test(manifest.releaseId || '') || sector.releaseId !== manifest.releaseId ||
        sector.estimatedValue !== true || !sha(manifest.sourceSnapshotHash) ||
        sector.sourceSnapshotHash !== manifest.sourceSnapshotHash ||
        (d === latest && manifest.sourceSnapshotHash !== calendar.sourceSnapshotHash) ||
        !count(manifest.universe) || manifest.universe === 0 || !count(manifest.matched) ||
        !count(manifest.missing) || manifest.matched + manifest.missing !== manifest.universe ||
        !count(manifest.complete20DayCohort) || manifest.complete20DayCohort === 0 ||
        manifest.complete20DayCohort > manifest.matched ||
        sector.completeCohortCount !== manifest.complete20DayCohort ||
        sector.latestMatched !== manifest.matched) {
      return state('error','籌碼清單與板塊資料的日期、版本或檔數對不上，暫不顯示覆蓋率。');
    }
    Object.assign(result, {chipsDate:d, sectorDate:sector.tradeDate,
      updatedAt:typeof manifest.generatedAt === 'string' && Number.isFinite(Date.parse(manifest.generatedAt)) ? manifest.generatedAt : null,
      universe:manifest.universe, matched:manifest.matched, missing:manifest.missing,
      coveragePct:manifest.matched / manifest.universe * 100, commonCohort:manifest.complete20DayCohort});
    if (d < latest) return state('updating','最新籌碼尚未更新。以下是上一個已核驗的籌碼發布日，不能當作最新交易日的資金流向。');
    if (result.missing || result.commonCohort < result.universe) return state('partial','有同日資料可以參考，但有缺漏，板塊結果只代表已核對範圍。');
    return state('complete','籌碼與官方行情日期一致，且統計母體已完整核對。');
  }
  return Object.freeze({assess});
});
