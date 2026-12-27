# Independent verified-window Kronos comparison

The legacy 20-day model was not stale: its latest 12/24 catalog had 1,675 model-ready instruments. It often used up to 160 unadjusted daily bars where official comparable-price evidence covered fewer sessions. TimesFM correctly withheld a same-window comparison rather than combining incompatible data.

This independent release runs the same pinned MIT Kronos-small model and tokenizer, with 150 genuine closing paths, on the exact (63–160) official comparable input dates already certified for the frozen TimesFM result. Every bar, archive SHA, calendar, symbol, market, source snapshot, and input signature must match. The original TimesFM forecast and immutable ledger and the original Kronos files are never modified. A supplement receipt points at its exact SHA and at the exact original TimesFM artifact SHA. Existing same-window Kronos results are preserved with no extra request. Research only; no trade or ranking changes. Insufficient history, liquidity failures, ex-rights, invalid model outputs and mismatched sources remain unavailable rather than guessed. 

All 150 original positive closing sample paths contribute to close-distribution quantiles; separately count valid full OHLC paths and invalid OHLC bars. Quantiles are simulation estimates, not an empirically calibrated success probability. No new inference after the first forecast target date starts. Dated content-addressed supplemental ledgers preserve original execution evidence before outcome dates.

The daily independent GitHub workflow runs only if source-aligned TimesFM is available, shards remaining comparisons over 16 CPU runners, retries after official release, verifies exact inputs before publication, and calls the existing Pages publication. It cannot stop the original model or strategy update. Partial success is recorded honestly, and completed same-date supplements are not overwritten. No private input or paid model API.

Local (from project root):
```
node kronos-aligned/prepare.mjs /tmp/aligned-input.json
pip install torch==2.7.1 --index-url https://download.pytorch.org/whl/cpu
pip install -r kronos/requirements.txt
export HF_HOME=/tmp/aligned-hf
bash kronos-aligned/fetch-weights.sh
HF_HUB_OFFLINE=1 python kronos-aligned/run.py --input /tmp/aligned-input.json --output /tmp/aligned-new
node kronos-aligned/verify.mjs stage /tmp/aligned-input.json /tmp/aligned-new data/timesfm-kronos /tmp/aligned-stage
ALIGNED_TEST_RELEASE=/tmp/aligned-stage ALIGNED_TEST_INPUT=/tmp/aligned-input.json node --test kronos-aligned/verify.test.mjs
```

`node kronos-aligned/audit.mjs` reports all-market original catalog verification; archive hash and original model core validations are performed separately from eligibility for a common comparable price window.
