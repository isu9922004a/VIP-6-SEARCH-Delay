# Restore the original read-only K-line attack field and official browser entry

- Prior verified source: 92fa6a2a40facfb96377b6d83a5ad5ed6b0c887b, blob aadf65cc24345fc57d6d231c52f08a0fe0ad5af0.
- Candidate parent: 0f094e348bf74e2340ddbb8c20da223c3ba352d5, blob 6a51719a49ba498385e59d5a6ec746f3beaaace9.
- Exact comparison establishes that the only difference in four-models-research-v1.js is removal of the read-only klineAttack result field in b80870a. Restore the original bytes, not a rewritten formula. It is separate from the Heikin-Ashi magic K-line image, and must not replace that renderer or change ranking eligibility.
- Original protected SHA-256 727b27a874f04c6a477bb372d43f8a93edd88e0177fdb31efe0e2e8b6dafb4d8 verified on exact prior source, matching both v921 and v95 historical fixtures. The V9.30 integration manifest is updated only for this verified restoration; 7a732069912a75dd2c7e903f3fd8c9f7530bd5e9f9e120f9960038f31018c3db was the removed-field revision. All other hashes stay unchanged.
- Official-browser run 46198137113/job 141143944158 could not fill the stock input because the app opens on the market tab. Replay now explicitly uses the existing mobile stock tab, recognizes current and historical Worker hosts, and checks the inline image-first layout. Original official history, date, price basis, FULL recovery, opening plan, screenshot and no-extra-request assertions remain intact.
- Require actual CI and do not claim full deployment until all mandatory gates pass.
