# TimesFM 2.5 post-close research pilot

Official Apache-2.0 weights are pinned in `model-lock.json`; the independent CPU pipeline consumes only completed, dated, SHA-bound official stock archives and action-free comparable sessions already certified by LONG_HISTORY_V1. It selects all original-liquidity-PASS stocks with at least 60 certified contiguous bars; at most 160 bars are used. TAIEX uses the official index-level history and verified calendar. No guessed dates or forward-filled data. Each run generates true q10/q50/q90 at 1, 3, 5, 20 official sessions; nonpositive, unordered, or nonfinite quantiles are unavailable rather than repaired. A q10–q90 interval is a model estimate, not a calibrated 80% probability of profit. The release is entirely independent of strategies/ranking/risk/entry logic.

Kronos is included only when the existing original model validation passes, the catalog SHA and full 20-day calendar match, and **the entire original model input window exactly equals the comparable TimesFM window**. Otherwise no paired claim (the original independent Kronos report remains).

Run locally from the repository:
```
node timesfm/prepare.mjs /tmp/timesfm-input.json
pip install --index-url https://download.pytorch.org/whl/cpu torch==2.6.0
pip install -r timesfm/requirements.txt
python timesfm/run.py --input /tmp/timesfm-input.json --output /tmp/timesfm-release
node timesfm/verify-publication.mjs /tmp/timesfm-release
```

The independent daily workflow verifies sources again immediately before publishing to main, then calls the existing Pages deployment. A failed TimesFM job cannot block the existing official publication. Previous-date results remain in dated `ledger/` files; they are never overwritten or generated after the first target session begins. The ledger contains exact generatedAt, model weights digest, input cutoff, all forecasts and source proof. This is forward-only research: no historic backtest or win rate is claimed. Future evaluation should compare matured actual independently verified closes with the frozen forecasts and previous-close baseline per horizon; report counts/absolute and directional errors and empirical interval coverage, and execute any hypothetical after-cost backtest separately under explicit research assumptions. Never label model ranges or outputs as buy/sell orders, win rates, or false-breakout clearance.
