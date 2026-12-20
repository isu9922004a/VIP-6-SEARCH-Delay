import archive from '../strategy-low-base-archive-v929.js';
import {expectedSession} from '../telegram-bot/core.mjs';
import {selectChipsSession} from './v935-chips-session.mjs';
import industry from './official-industry-coverage.cjs';

// The default is to wait. A quiet cron or a closed day must not imply an empty
// ranking, and a verified refresh must never replace a newer archive.
export function planFifthRank({market, index, calendar, history, historyManifestHash, previous, now = new Date()}) {
  const wait = reason => ({action:'WAIT', reason});
  let date;
  try {
    date = expectedSession(index, now);
    if (date !== calendar?.sourceSnapshotDate) return wait('OFFICIAL_SESSION_PENDING');
    // "manual" here selects the latest official calendar date and still applies
    // the same completed-session validations; it does not bypass any identity checks.
    selectChipsSession({market, index, calendar, now, manual:true});
  } catch { return wait('OFFICIAL_SESSION_PENDING'); }
  if (history?.verified !== true || history.date !== date ||
      history.snapshotContentSha256 !== market.contentSha256 ||
      !Array.isArray(market.rows) || !market.rows.length || history.universe !== market.rows.length ||
      !/^[a-f0-9]{64}$/.test(historyManifestHash ?? '') ||
      industry.missingOfficialIndustries(market.rows)?.length) return wait('OFFICIAL_HISTORY_OR_INDUSTRY_PENDING');
  if (previous && previous.date > date) return wait('NEWER_RANK_ALREADY_PRESENT');
  // A valid partial rank on identical verified inputs must not be recast as zero
  // or repeatedly scanned. Any corrected input (even same-date) gets a new scan.
  if (archive.validate(previous,{date,snapshotHash:market.contentSha256,historyManifestHash}).ok &&
      previous.total === market.rows.length) return {action:'CURRENT', date, reason:'SAME_VERIFIED_INPUTS'};
  return {action:'SCAN', date, reason:'RANK_ABSENT_OR_OUTDATED'};
}
