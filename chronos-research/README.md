# Chronos-3 Mini independent verified-window research

Official Amazon model `amazon/chronos-3-mini` (Apache 2.0) uses the pinned model revision and exact downloaded weights/config SHA in model-lock.json; official `chronos-forecasting==3.0.0`, CPU-only PyTorch. No paid service, text, external covariates, cross-series context, interpolation of input, generated dates, or trade routing. Native 103-quantile model head; extract q10/q50/q90 without replacing invalid prices. All 20 dates are official and already verified by TimesFM source identity. Each input float32 SHA must equal the original verified TimesFM input, with the identical timestamp range and history signature. At least 60 comparable sessions; original liquidity eligibility and corporate-action boundaries remain.

Each per-code receipt binds actual forecast bytes to the exact TimesFM forecast SHA. Compare only verified same-window model results. Existing Kronos and TimesFM artifacts and immutable ledgers are untouched. Date-specific ledger keeps all actual forecasts before first target session starts; do not overwrite, backdate, or claim performance superiority. Quantiles are forecast uncertainty estimates, not a calibrated 80% profit chance. Original model count is audited at generation; newly available aligned Kronos may later be independently verified by the consumer without rewriting Chronos.

Daily 23:10 and 23:40 Taiwan retries require current official snapshot and verified TimesFM inputs; missing supplemental Kronos does not invalidate independent Chronos. A failed Chronos run is independent from the existing strategy and model publication. Workflow verifies source current again before commit, deploys Pages, and checks official live exact bytes for manifest, audit, source and representative forecast receipts.

From repo root:
```
node chronos-research/prepare.mjs /tmp/chronos-input.json
pip install torch==2.7.1 --index-url https://download.pytorch.org/whl/cpu
pip install -r chronos-research/requirements.txt
bash chronos-research/fetch-weights.sh /tmp/chronos-model
HF_HUB_OFFLINE=1 python chronos-research/run.py --input /tmp/chronos-input.json --output /tmp/chronos-release --model-dir /tmp/chronos-model
node chronos-research/verify.mjs /tmp/chronos-release --audit
CHRONOS_RELEASE_TEST=/tmp/chronos-release node --test chronos-research/verify.test.mjs
```
