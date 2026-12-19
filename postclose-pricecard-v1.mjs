// Presentation only. The caller must verify the archive, session, stock, and
// eligibility with the existing ranking reader before passing a candidate.
const PRICECARD_INTEGRAL_FMT = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
const PRICECARD_DECIMAL_FMT = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2
});

function pricecardPositive(value) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 &&
        Math.round(value * 100) > 0;
}

export function describePostCloseDaytrade({side, state, candidate = null} = {}) {
    if (side !== 'long' && side !== 'short') return null;
    const short = side === 'short';
    const title = short ? '當沖做空' : '當沖做多';
    const noPrices = (status, detail) => ({
        title, status, priceLine: '', detail, entry: null, stop: null, noChase: null
    });

    if (state === 'not-listed') {
        return noPrices('未列入正式候選', '不列進場與止損價。');
    }
    if (state !== 'candidate') {
        return noPrices('同日資料尚未核驗', '暫不列價位，不沿用舊榜。');
    }

    const entry = candidate?.entry;
    const stop = candidate?.stop;
    // Never render a one-sided or zero-distance plan, including when display
    // rounding would turn distinct raw prices into the same printed price.
    if (!pricecardPositive(entry) || !pricecardPositive(stop) ||
        (short ? Math.round(stop * 100) <= Math.round(entry * 100)
            : Math.round(entry * 100) <= Math.round(stop * 100))) {
        return noPrices('已列入候選，待盤中確認', short
            ? '原策略未提供可用的放空與回補價，暫不列價位。'
            : '原策略未提供可用的買進與止損價，暫不列價位。');
    }

    const noChase = pricecardPositive(candidate?.noChase) &&
        (short ? candidate.noChase <= entry : candidate.noChase >= entry)
        ? candidate.noChase : null;
    const price = n => (Number.isInteger(n) ? PRICECARD_INTEGRAL_FMT : PRICECARD_DECIMAL_FMT).format(n) + ' 元';
    const priceLine = short
        ? '觸發價（賣出放空）：' + price(entry) + '｜止損價（買回）：' + price(stop)
        : '觸發價（買進）：' + price(entry) + '｜止損價（賣出）：' + price(stop);
    const detail = noChase === null ? '盤後參考，碰到價位不等於已觸發。'
        : '開盤若' + (short ? '低於 ' : '高於 ') + price(noChase) + (short ? '，不追空。' : '，不追價。');
    return {title, status: '待盤中確認', priceLine, detail, entry, stop, noChase};
}
