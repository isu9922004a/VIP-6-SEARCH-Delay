# V9.30 official institutional sector board

This release restores the existing chips board and individual-stock institutional card using TWSE T86 and TPEx official daily reports. It integrates PRs #132–#134 and #136 without changing any stock-selection, market, life-line, MACD or Worker contract formula.

The initial verified publication is dated 2026-11-27. Of 1,953 current ordinary stocks, 1,837 have verified same-date institutional/price matches and 116 have explicit missing reasons. The complete twenty-session intersection is 1,670 stocks; 167 latest matched stocks lack the complete intersection. There are 34 official industries: acceleration 4, weakening 9, bottoming 6, receding 15, neutral boundary 0. These are dated audit results, never program constants.

Amounts are each session's official unadjusted close times signed institutional net shares. They are estimates over the common stock cohort, not institutions' actual execution values or whole-market official money flows. Industry labels use the stated current classification date and are not claimed as historical point-in-time classifications. Missing institutional records never become zeros.

The publication guard checks all forty raw exchange receipts, numeric column normalization, individual historical archive SHA256, actual same-session close/share evidence, twenty-session cohort intersection, institutional sums, sector totals and quadrant calculations. Candidate data stay productionReady=false. Production is generated only after browser evidence matches the exact candidate byte fingerprints. The manifest references immutable release paths and verifies both JSON SHA256 values before rendering.

Five responsive widths (375,390,428,768,1440) exercise the full site, all 34 sectors, filters, nonoverlapping bubble circles, a real stock's 20-day institutional chart, PNG download and browser file-share handoff. Tests also run on the same split frontend package used by Pages. LINE handoff is simulated; physical LINE-app delivery is not claimed. All previous protected-byte assertions remain except the specifically authorized chips UI fingerprint, which is updated to this implementation.

Scheduled updates check at 18:30,20:00,22:00 Taipei time. No new session is created on holidays. Failed source or validation steps preserve the last valid publication. The board shows the actual data date and warns when a newer verified snapshot is available.

Evidence: GitHub Actions run 46156353022 contains the original official receipts and initial candidate browser replay. This release's workflow `Verify and publish official chips board` saves packaged-site screenshots, downloaded PNG and responsive results under `v930-chips-production-evidence`.
