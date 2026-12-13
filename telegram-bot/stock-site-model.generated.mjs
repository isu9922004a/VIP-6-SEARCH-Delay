// Generated from stock-worker.mjs. Run node scripts/build-telegram-stock-site-model.mjs.
const VERIFIED_TWSE_CLOSED_DATES_CB1 = new Set([
 '2026-01-01','2026-02-12','2026-02-13','2026-02-15','2026-02-16','2026-02-17','2026-02-18','2026-02-19','2026-02-20',
 '2026-02-27','2026-02-28','2026-04-03','2026-04-04','2026-04-05','2026-04-06','2026-05-01','2026-06-19','2026-09-25','2026-09-28',
 '2026-10-09','2026-10-10','2026-10-23','2026-10-25','2026-10-26','2026-12-25'
]);

const FIB_LOOKBACK_DAYS = 360;

const FIB_MAX_RETRACE_OF_AB = 0.85;

const FIB_MIN_AB_PCT = 0.06;

const FIB_MIN_RETRACE_OF_AB = 0.15;

const FIB_PIVOT_LEFT = 3;

const FIB_PIVOT_RIGHT = 3;

function analyzeFibonacciNPattern(rows, latestClose) {
  const sourceRows = Array.isArray(rows)
    ? rows
        .filter(isValidDailyRow)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-FIB_LOOKBACK_DAYS)
    : [];

  const algorithm = {
    name: "pivot-abc-v2.4",
    lookbackDays: FIB_LOOKBACK_DAYS,
    pivotLeft: FIB_PIVOT_LEFT,
    pivotRight: FIB_PIVOT_RIGHT,
    minABPct: round(FIB_MIN_AB_PCT * 100, 2),
    minRetraceOfABPct: round(FIB_MIN_RETRACE_OF_AB * 100, 2),
    maxRetraceOfABPct: round(FIB_MAX_RETRACE_OF_AB * 100, 2),
    breakoutRule: "C形成後，任一已完成日K收盤價 > B，才算突破確認",
    invalidationRule:
      "尚未突破B前，任一已完成日K最低價 < A，該組A/B/C立即失效並重新尋找新的N字",
    cUpdateRule:
      "尚未突破B前，如後續形成更低的Swing Low，且仍滿足A < C < B及15%～85%回撤規則，C更新為新的較低Swing Low",
    completionRule:
      "突破B後，任一已完成日K最高價 >= 1.618延伸目標，該組N字標記completed並退出目前有效N字",
    postBreakFailureRule:
      "突破B後、尚未達1.618前，若任一已完成日K收盤價 < 0.764深度風控位，或日K最低價 < A，該組N字標記failed並退出目前有效N字",
    selectionRule:
      "completed或failed的N字不再當目前N字；目前有效N字的A之Swing確認日必須晚於最近一次completed/failed終止日"
  };

  const minimumRows = FIB_PIVOT_LEFT + FIB_PIVOT_RIGHT + 7;
  if (sourceRows.length < minimumRows) {
    return makeFibNotFormedResult(
      "N字尚未形成：有效日K資料不足。",
      null,
      null,
      null,
      null,
      algorithm
    );
  }

  const pivots = normalizeSwingPivots(
    detectSwingPivots(sourceRows, FIB_PIVOT_LEFT, FIB_PIVOT_RIGHT)
  );

  const activePatterns = [];
  const completedPatterns = [];
  const failedPatterns = [];
  let latestInvalidated = null;

  for (let i = 0; i < pivots.length - 2; i++) {
    const A = pivots[i];
    const B = pivots[i + 1];
    const C = pivots[i + 2];

    if (A.type !== "low" || B.type !== "high" || C.type !== "low") continue;

    const AB = B.price - A.price;
    const abPct = A.price > 0 ? AB / A.price : 0;

    if (AB <= 0 || abPct < FIB_MIN_AB_PCT) continue;
    if (!(C.price > A.price && C.price < B.price)) continue;

    const retraceRatio = (B.price - C.price) / AB;
    if (
      retraceRatio < FIB_MIN_RETRACE_OF_AB ||
      retraceRatio > FIB_MAX_RETRACE_OF_AB
    ) {
      continue;
    }

    const lifecycle = evaluateFibonacciPatternLifecycle(
      { A, B, C, AB, abPct, retraceRatio },
      sourceRows,
      pivots
    );

    if (lifecycle.status === "invalidated") {
      if (
        !latestInvalidated ||
        lifecycle.invalidatedDate > latestInvalidated.invalidatedDate
      ) {
        latestInvalidated = lifecycle;
      }
      continue;
    }

    if (lifecycle.status === "completed") {
      completedPatterns.push(lifecycle);
      continue;
    }

    if (lifecycle.status === "failed") {
      failedPatterns.push(lifecycle);
      continue;
    }

    activePatterns.push(lifecycle);
  }

  completedPatterns.sort((x, y) => {
    const xDate = x.completedDate || x.C.date;
    const yDate = y.completedDate || y.C.date;
    const byDate = yDate.localeCompare(xDate);
    if (byDate !== 0) return byDate;
    return y.C.date.localeCompare(x.C.date);
  });

  failedPatterns.sort((x, y) => {
    const xDate = x.failedDate || x.C.date;
    const yDate = y.failedDate || y.C.date;
    const byDate = yDate.localeCompare(xDate);
    if (byDate !== 0) return byDate;
    return y.C.date.localeCompare(x.C.date);
  });

  const latestCompleted = completedPatterns.length ? completedPatterns[0] : null;
  const latestFailed = failedPatterns.length ? failedPatterns[0] : null;

  const terminalEvents = [];
  if (latestCompleted?.completedDate) {
    terminalEvents.push({
      type: "completed",
      date: latestCompleted.completedDate,
      pattern: latestCompleted
    });
  }
  if (latestFailed?.failedDate) {
    terminalEvents.push({
      type: "failed",
      date: latestFailed.failedDate,
      pattern: latestFailed
    });
  }

  terminalEvents.sort((a, b) => b.date.localeCompare(a.date));
  const latestTerminal = terminalEvents.length ? terminalEvents[0] : null;
  const afterDate = latestTerminal ? latestTerminal.date : null;

  const currentPatterns = afterDate
    ? activePatterns.filter(pattern => getPivotConfirmDate(pattern.A) > afterDate)
    : activePatterns;

  if (currentPatterns.length === 0) {
    const latestAB = findLatestActiveABPattern(pivots, sourceRows, afterDate);

    const relevantInvalidated =
      latestInvalidated &&
      (!afterDate || latestInvalidated.invalidatedDate > afterDate)
        ? latestInvalidated
        : null;

    let message;

    if (latestAB) {
      message = "N字尚未形成：目前只有新的有效 A → B，尚未出現符合規則的 C。";
    } else if (relevantInvalidated) {
      message = "N字尚未形成：最近一組 A → B → C 已失效，系統正在等待新的有效N字。";
    } else if (latestTerminal?.type === "failed") {
      message = "上一組已確認N字已觸發突破後失敗條件；目前尚無新的有效N字。";
    } else if (latestTerminal?.type === "completed") {
      message = "上一組N字已完成1.618目標；目前尚無新的有效N字。";
    } else {
      message = "N字尚未形成：尚未找到符合規則的有效 A → B。";
    }

    return makeFibNotFormedResult(
      message,
      latestAB,
      relevantInvalidated,
      latestCompleted,
      latestFailed,
      algorithm
    );
  }

  currentPatterns.sort((x, y) => {
    const byC = y.C.date.localeCompare(x.C.date);
    if (byC !== 0) return byC;

    const byB = y.B.date.localeCompare(x.B.date);
    if (byB !== 0) return byB;

    return y.A.date.localeCompare(x.A.date);
  });

  return buildFibPatternResult(
    currentPatterns[0],
    latestClose,
    latestCompleted,
    latestFailed,
    algorithm
  );
}

function buildFibPatternResult(
  pattern,
  latestClose,
  latestCompleted,
  latestFailed,
  algorithm
) {
  const A = pattern.A;
  const B = pattern.B;
  const C = pattern.C;
  const AB = pattern.AB;
  const retraceRatio = pattern.retraceRatio;
  const breakoutRow = pattern.breakoutRow || null;
  const confirmed = pattern.status === "confirmed";

  const retracement = {
    "0.382": round(B.price - AB * 0.382, 2),
    "0.500": round(B.price - AB * 0.5, 2),
    "0.618": round(B.price - AB * 0.618, 2),
    "0.764": round(B.price - AB * 0.764, 2)
  };

  const extension = {
    "1.000": round(C.price + AB * 1.0, 2),
    "1.272": round(C.price + AB * 1.272, 2),
    "1.382": round(C.price + AB * 1.382, 2),
    "1.618": round(C.price + AB * 1.618, 2),
    "2.000": round(C.price + AB * 2.0, 2),
    "2.618": round(C.price + AB * 2.618, 2)
  };

  const support618 = retracement["0.618"];
  const stop764 = retracement["0.764"];
  const target1618 = extension["1.618"];

  const close = Number.isFinite(Number(latestClose)) ? Number(latestClose) : null;

  const distanceToSupport618Pct =
    close && close > 0 ? ((close - support618) / close) * 100 : null;

  const distanceToTarget1618Pct =
    close && close > 0 ? ((target1618 - close) / close) * 100 : null;

  const risk = close !== null ? close - stop764 : null;
  const potentialReward = close !== null ? target1618 - close : null;

  const riskRewardRatio =
    risk !== null &&
    potentialReward !== null &&
    risk > 0 &&
    potentialReward > 0
      ? potentialReward / risk
      : null;

  return {
    status: confirmed ? "confirmed" : "forming",
    confirmed,
    message: confirmed
      ? "N字突破確認；1.618主要目標尚未完成。"
      : "N字形成中；延伸目標為預估／未確認。",

    A: round(A.price, 2),
    ADate: A.date,
    B: round(B.price, 2),
    BDate: B.date,
    C: round(C.price, 2),
    CDate: C.date,

    initialC: round(pattern.initialC.price, 2),
    initialCDate: pattern.initialC.date,
    cUpdateCount: pattern.cUpdateCount,

    AB: round(AB, 2),
    retraceDepthPct: round(retraceRatio * 100, 2),

    breakoutDate: breakoutRow ? breakoutRow.date : null,
    breakoutClose: breakoutRow ? round(breakoutRow.close, 2) : null,

    retracement,
    extension,
    support618,
    stop764,
    target1618,

    metrics: {
      distanceToSupport618Pct: round(distanceToSupport618Pct, 2),
      distanceToTarget1618Pct: round(distanceToTarget1618Pct, 2),
      risk: round(risk, 2),
      potentialReward: round(potentialReward, 2),
      riskRewardRatio: round(riskRewardRatio, 2),
      riskReward:
        riskRewardRatio !== null
          ? `1 : ${round(riskRewardRatio, 2).toFixed(2)}`
          : null
    },

    lastFailedFib: summarizeFailedFibPattern(latestFailed),
    lastCompletedFib: summarizeCompletedFibPattern(latestCompleted),
    algorithm
  };
}

function calculateRSISeries(closes, period = 5) {
  const result = Array(closes.length).fill(null);

  if (!Array.isArray(closes) || closes.length < period + 1) return result;

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gainSum += change;
    else lossSum += Math.abs(change);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = rsiFromAverages(avgGain, avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? Math.abs(change) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = rsiFromAverages(avgGain, avgLoss);
  }

  return result;
}

function detectSwingPivots(rows, left, right) {
  const pivots = [];

  for (let i = left; i < rows.length - right; i++) {
    const row = rows[i];
    const windowRows = rows.slice(i - left, i + right + 1);

    const minLow = Math.min(...windowRows.map(item => item.low));
    const maxHigh = Math.max(...windowRows.map(item => item.high));

    const isLow =
      row.low === minLow &&
      row.low < rows[i - 1].low &&
      row.low < rows[i + 1].low;

    const isHigh =
      row.high === maxHigh &&
      row.high > rows[i - 1].high &&
      row.high > rows[i + 1].high;

    if (isLow === isHigh) continue;

    if (isLow) {
      pivots.push({
        type: "low",
        price: row.low,
        date: row.date,
        index: i,
        confirmDate: rows[i + right]?.date || row.date
      });
    }

    if (isHigh) {
      pivots.push({
        type: "high",
        price: row.high,
        date: row.date,
        index: i,
        confirmDate: rows[i + right]?.date || row.date
      });
    }
  }

  return pivots.sort((a, b) => a.index - b.index);
}

function evaluateFibonacciPatternLifecycle(candidate, sourceRows, pivots) {
  const A = candidate.A;
  const B = candidate.B;
  const AB = candidate.AB;

  let C = candidate.C;
  let retraceRatio = candidate.retraceRatio;
  const initialC = candidate.C;
  let cUpdateCount = 0;

  let breakoutRow = null;
  let target1618 = null;

  const stop764 = B.price - AB * 0.764;

  const pivotLowByDate = new Map(
    pivots
      .filter(pivot => pivot.type === "low" && pivot.date > initialC.date)
      .map(pivot => [pivot.date, pivot])
  );

  const rowsAfterInitialC = sourceRows.filter(row => row.date > initialC.date);

  for (const row of rowsAfterInitialC) {
    if (!breakoutRow) {
      if (row.low < A.price) {
        return {
          ...candidate,
          C,
          retraceRatio,
          initialC,
          cUpdateCount,
          status: "invalidated",
          confirmed: false,
          breakoutRow: null,
          completedRow: null,
          completedDate: null,
          completedHigh: null,
          failedRow: null,
          failedDate: null,
          failedClose: null,
          failedLow: null,
          stop764,
          target1618: null,
          invalidatedDate: row.date,
          invalidatedPrice: row.low,
          invalidatedReason:
            "C形成後、尚未突破B前價格跌破A，原A/B/C結構失效"
        };
      }

      const newPivotLow = pivotLowByDate.get(row.date);

      if (newPivotLow && newPivotLow.price < C.price) {
        const newRetraceRatio = (B.price - newPivotLow.price) / AB;

        if (
          newPivotLow.price <= A.price ||
          newRetraceRatio > FIB_MAX_RETRACE_OF_AB
        ) {
          return {
            ...candidate,
            C,
            retraceRatio,
            initialC,
            cUpdateCount,
            status: "invalidated",
            confirmed: false,
            breakoutRow: null,
            completedRow: null,
            completedDate: null,
            completedHigh: null,
            failedRow: null,
            failedDate: null,
            failedClose: null,
            failedLow: null,
            stop764,
            target1618: null,
            invalidatedDate: newPivotLow.date,
            invalidatedPrice: newPivotLow.price,
            invalidatedReason:
              newPivotLow.price <= A.price
                ? "新的Swing Low跌破或等於A，原A/B/C結構失效"
                : "新的Swing Low回撤超過允許上限，原A/B/C結構失效"
          };
        }

        if (newRetraceRatio >= FIB_MIN_RETRACE_OF_AB) {
          C = newPivotLow;
          retraceRatio = newRetraceRatio;
          cUpdateCount++;
        }
      }

      if (row.close > B.price) {
        breakoutRow = row;
        target1618 = C.price + AB * 1.618;

        if (row.high >= target1618) {
          return {
            ...candidate,
            C,
            retraceRatio,
            initialC,
            cUpdateCount,
            status: "completed",
            confirmed: true,
            breakoutRow,
            completedRow: row,
            completedDate: row.date,
            completedHigh: row.high,
            failedRow: null,
            failedDate: null,
            failedClose: null,
            failedLow: null,
            stop764,
            target1618,
            invalidatedDate: null,
            invalidatedPrice: null,
            invalidatedReason: null
          };
        }
      }

      continue;
    }

    if (row.high >= target1618) {
      return {
        ...candidate,
        C,
        retraceRatio,
        initialC,
        cUpdateCount,
        status: "completed",
        confirmed: true,
        breakoutRow,
        completedRow: row,
        completedDate: row.date,
        completedHigh: row.high,
        failedRow: null,
        failedDate: null,
        failedClose: null,
        failedLow: null,
        stop764,
        target1618,
        invalidatedDate: null,
        invalidatedPrice: null,
        invalidatedReason: null
      };
    }

    if (row.low < A.price) {
      return {
        ...candidate,
        C,
        retraceRatio,
        initialC,
        cUpdateCount,
        status: "failed",
        confirmed: false,
        breakoutRow,
        completedRow: null,
        completedDate: null,
        completedHigh: null,
        failedRow: row,
        failedDate: row.date,
        failedClose: row.close,
        failedLow: row.low,
        failureReason: "突破B後、尚未達1.618前，日K最低價跌破A，該組N字視為突破失敗",
        stop764,
        target1618,
        invalidatedDate: null,
        invalidatedPrice: null,
        invalidatedReason: null
      };
    }

    if (row.close < stop764) {
      return {
        ...candidate,
        C,
        retraceRatio,
        initialC,
        cUpdateCount,
        status: "failed",
        confirmed: false,
        breakoutRow,
        completedRow: null,
        completedDate: null,
        completedHigh: null,
        failedRow: row,
        failedDate: row.date,
        failedClose: row.close,
        failedLow: row.low,
        failureReason: "突破B後、尚未達1.618前，完成日K收盤跌破0.764深度風控位，該組N字視為突破失敗",
        stop764,
        target1618,
        invalidatedDate: null,
        invalidatedPrice: null,
        invalidatedReason: null
      };
    }
  }

  if (breakoutRow) {
    return {
      ...candidate,
      C,
      retraceRatio,
      initialC,
      cUpdateCount,
      status: "confirmed",
      confirmed: true,
      breakoutRow,
      completedRow: null,
      completedDate: null,
      completedHigh: null,
      failedRow: null,
      failedDate: null,
      failedClose: null,
      failedLow: null,
      stop764,
      target1618,
      invalidatedDate: null,
      invalidatedPrice: null,
      invalidatedReason: null
    };
  }

  return {
    ...candidate,
    C,
    retraceRatio,
    initialC,
    cUpdateCount,
    status: "forming",
    confirmed: false,
    breakoutRow: null,
    completedRow: null,
    completedDate: null,
    completedHigh: null,
    failedRow: null,
    failedDate: null,
    failedClose: null,
    failedLow: null,
    stop764,
    target1618: null,
    invalidatedDate: null,
    invalidatedPrice: null,
    invalidatedReason: null
  };
}

function findLatestActiveABPattern(pivots, sourceRows, afterDate = null) {
  let latestAB = null;

  for (let i = 0; i < pivots.length - 1; i++) {
    const A = pivots[i];
    const B = pivots[i + 1];

    if (A.type !== "low" || B.type !== "high") continue;
    if (afterDate && getPivotConfirmDate(A) <= afterDate) continue;

    const AB = B.price - A.price;
    const abPct = A.price > 0 ? AB / A.price : 0;

    if (AB <= 0 || abPct < FIB_MIN_AB_PCT) continue;

    const broken = sourceRows.some(
      row => row.date > B.date && row.low < A.price
    );

    if (broken) continue;

    latestAB = { A, B, AB, abPct };
  }

  return latestAB;
}

function getPivotConfirmDate(pivot) {
  if (!pivot) return null;
  return pivot.confirmDate || pivot.date || null;
}

function isTaiwanTradingWeekdayIsoDate(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return false;
  const weekday = date.getUTCDay();
  return weekday >= 1 && weekday <= 5 && !VERIFIED_TWSE_CLOSED_DATES_CB1.has(String(value));
}

function isValidDailyRow(row) {
  return (
    row &&
    typeof row.date === "string" &&
    isTaiwanTradingWeekdayIsoDate(row.date) &&
    Number.isFinite(row.open) &&
    Number.isFinite(row.high) &&
    Number.isFinite(row.low) &&
    Number.isFinite(row.close)
  );
}

function makeFibNotFormedResult(
  message,
  latestAB,
  latestInvalidated,
  latestCompleted,
  latestFailed,
  algorithm
) {
  return {
    status: "not_formed",
    confirmed: false,
    message,

    A: latestAB ? round(latestAB.A.price, 2) : null,
    ADate: latestAB ? latestAB.A.date : null,
    B: latestAB ? round(latestAB.B.price, 2) : null,
    BDate: latestAB ? latestAB.B.date : null,
    C: null,
    CDate: null,
    AB: latestAB ? round(latestAB.AB, 2) : null,

    retracement: null,
    extension: null,
    support618: null,
    stop764: null,
    target1618: null,
    metrics: null,

    lastInvalidation: latestInvalidated
      ? {
          date: latestInvalidated.invalidatedDate,
          price: round(latestInvalidated.invalidatedPrice, 2),
          reason: latestInvalidated.invalidatedReason,
          A: round(latestInvalidated.A.price, 2),
          ADate: latestInvalidated.A.date,
          B: round(latestInvalidated.B.price, 2),
          BDate: latestInvalidated.B.date,
          C: round(latestInvalidated.C.price, 2),
          CDate: latestInvalidated.C.date
        }
      : null,

    lastFailedFib: summarizeFailedFibPattern(latestFailed),
    lastCompletedFib: summarizeCompletedFibPattern(latestCompleted),
    algorithm
  };
}

function normalizeSwingPivots(pivots) {
  const result = [];

  for (const pivot of pivots) {
    const last = result[result.length - 1];

    if (!last) {
      result.push(pivot);
      continue;
    }

    if (last.type !== pivot.type) {
      result.push(pivot);
      continue;
    }

    const shouldReplace =
      pivot.type === "low"
        ? pivot.price < last.price
        : pivot.price > last.price;

    if (shouldReplace) result[result.length - 1] = pivot;
  }

  return result;
}

function round(value, digits = 2) {
  if (value === null || value === undefined) return null;

  const number = Number(value);
  if (!Number.isFinite(number)) return null;

  const factor = 10 ** digits;
  return Math.round(number * factor) / factor;
}

function rsiFromAverages(avgGain, avgLoss) {
  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;

  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function summarizeCompletedFibPattern(pattern) {
  if (!pattern) return null;

  const target1618 =
    pattern.target1618 ?? pattern.C.price + pattern.AB * 1.618;

  return {
    status: "completed",
    message: "上一組N字已達1.618主要目標，已退出目前有效N字。",
    A: round(pattern.A.price, 2),
    ADate: pattern.A.date,
    B: round(pattern.B.price, 2),
    BDate: pattern.B.date,
    C: round(pattern.C.price, 2),
    CDate: pattern.C.date,
    AB: round(pattern.AB, 2),
    breakoutDate: pattern.breakoutRow ? pattern.breakoutRow.date : null,
    breakoutClose: pattern.breakoutRow ? round(pattern.breakoutRow.close, 2) : null,
    target1618: round(target1618, 2),
    completedDate: pattern.completedDate || null,
    completedHigh: round(pattern.completedHigh, 2)
  };
}

function summarizeFailedFibPattern(pattern) {
  if (!pattern) return null;

  const stop764 =
    pattern.stop764 ?? pattern.B.price - pattern.AB * 0.764;

  const target1618 =
    pattern.target1618 ?? pattern.C.price + pattern.AB * 1.618;

  return {
    status: "failed",
    message: "上一組已確認N字在達成1.618前觸發突破後失敗條件，已退出目前有效N字。",
    A: round(pattern.A.price, 2),
    ADate: pattern.A.date,
    B: round(pattern.B.price, 2),
    BDate: pattern.B.date,
    C: round(pattern.C.price, 2),
    CDate: pattern.C.date,
    AB: round(pattern.AB, 2),
    breakoutDate: pattern.breakoutRow ? pattern.breakoutRow.date : null,
    breakoutClose: pattern.breakoutRow ? round(pattern.breakoutRow.close, 2) : null,
    stop764: round(stop764, 2),
    target1618: round(target1618, 2),
    failedDate: pattern.failedDate || null,
    failedClose: round(pattern.failedClose, 2),
    failedLow: round(pattern.failedLow, 2),
    reason: pattern.failureReason || null
  };
}

export {calculateRSISeries,analyzeFibonacciNPattern};
