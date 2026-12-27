// Presentation only: the prices and statuses belong to the same verified daily scenario.
const tracks = [['BREAKOUT','突破'],['RETEST','回測']];
const positive = n => Number.isFinite(n) && n > 0;
const usable = ['WAIT_TRIGGER','PENDING_CONFIRMATION','CONFIRMED'];
export const stockEntryNotice = '盤後研究參考。碰到價位不等於可以買賣；跳空時，停損不一定成交在參考價。';

export function stockEntryLevels(research) {
 return tracks.map(([id,label]) => {
  const none = (statusText,actionState='WAIT_DATA') => ({id,label,triggerPrice:null,stopPrice:null,statusText,confirmationText:'',actionState,
   actionText:actionState==='CANCELLED'?'原計畫取消，不沿用舊進場價。':actionState==='NO_ENTRY'?'尚未達條件，先不買。':'資料待核對，先不買。'});
  if (research?.state !== 'RESEARCH_ONLY') return none('盤後資料不足，先不提供價位。');
  const s = research.scenarios?.find(row => row.id === id);
  if (s?.signalStatus === 'INVALIDATED') return none('原本看好的關卡已失守，等新的走勢形成。','CANCELLED');
  if (s?.signalStatus === 'FAILED_BREAKOUT') return none('盤中一度超過關卡，但收盤沒站穩，先不列買點。','CANCELLED');
  if (!s?.applicable || !positive(s.triggerPrice)) return none(id === 'RETEST'
   ? '還沒有可用的前次突破，暫時無法規劃回測。'
   : '沒有可核對的突破關卡，先觀察。','NO_ENTRY');
  if (['BEAR','FAILED'].includes(research.stage) && s.signalStatus !== 'CONFIRMED')
   return none('整體走勢偏弱，還沒有可用的買進計畫。','NO_ENTRY');
  const planStop = s.riskReward?.status === 'KNOWN' && positive(s.riskReward.stop);
  const stopPrice = planStop ? s.riskReward.stop : s.invalidationPrice;
  const buffer = s.quality?.buffer, volume = research.parameters?.volume;
  if (!usable.includes(s.signalStatus) || !research.chart?.basisVerified || !research.chart?.calendarVerified ||
      s.quality?.volumeStatus !== 'VERIFIED_SOURCE' || !positive(stopPrice) || !positive(buffer) || !positive(volume) ||
      !positive(research.close) || stopPrice >= research.close)
   return none('防守價或盤後資料還不能確認，先不提供價位。');

  // A Taiwan stock close is quoted in whole cents or coarser increments.
  // “高於” this floored threshold is equivalent to “高於原關卡＋緩衝”.
  const triggerPrice = Math.floor((s.triggerPrice + buffer) * 100 + 1e-8) / 100;
  if (!positive(triggerPrice) || stopPrice >= triggerPrice) return none('買進與防守價不成對，先不提供價位。');
  const riskFromTrigger = (triggerPrice-stopPrice)/triggerPrice*100;
  const maxStopPct=research.parameters.maxStopPct;
  const stopTooFar=positive(maxStopPct) && riskFromTrigger > maxStopPct;
  const statusText = stopTooFar
   ? '只是觀察價：從觸發價到停損參考價太遠，不宜當成買點。'
   : s.riskDecision === 'BLOCKED' ? '只是觀察價：風險條件沒過關，不宜當成買點。'
   : s.riskDecision !== 'ACCEPTABLE_FOR_EVALUATION' ? '只是觀察價：上方空間或風險尚未確認。'
   : s.signalStatus === 'CONFIRMED' ? '這次收盤已符合技術條件，不代表下一次也適合追價。'
   : id === 'RETEST' ? '先等拉回原突破關卡後守穩，再看收盤轉強。' : '還在等收盤確認，不看盤中碰到就買。';
  const confirmationText = (id === 'RETEST' ? '先拉回前次突破的關卡附近並守住，收盤要比前一日高，也要高於觸發價' : '收盤要高於觸發價') +
   '，位置要靠近當天高點、不能漲上去又掉太多，成交量至少是前 5 個交易日平均的 '+volume+' 倍。若收盤跌破停損參考價，原先看好的理由就不成立。' +
   (planStop ? '' : '此處停損參考用原計畫的失效線，不是成交保證。');
  const observation=statusText.startsWith('只是觀察價');
  const actionState=observation?'NO_ENTRY':s.signalStatus==='CONFIRMED'?'CLOSE_CONDITIONS_MET':'WAIT_CLOSE';
  const actionText=observation?'風險或條件未通過，先不買。':
   actionState==='CLOSE_CONDITIONS_MET'?'本次收盤條件符合；下一交易日仍需重新核對，不直接追價。':
   '尚未達收盤條件，先不買；條件都符合才重新評估。';
  // Preserve the technical phase even if the hypothetical entry fails a risk check.
  return {id,label,triggerPrice,stopPrice,statusText,confirmationText,actionState,actionText,
   signalStatus:s.signalStatus,stopTooFar,maxStopPct};
 });
}
