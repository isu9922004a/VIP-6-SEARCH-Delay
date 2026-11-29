# V9.30 authorized share adapter change

- Prior candidate: 5cf41aa7a05010579afc9ac10361e4bb2410be8d
- Fix: fb735351f98b59441a8df74f65544ef8f6afebdb
- Evidence: Actions run 46172648166, job 141064282418, raised a null `lineSharePrev/Next` exception from legacy image preview.
- Reviewed source diff: footer migration, restoration of partial/missing sharing controls, safe missing-node handling, and clearing invalid share state. No scanner, model, formula, or Worker contract was modified.
- Explicitly authorized by the V9.30 requirement to restore LINE share for all reports. Only the expected SHA-256 for mobile-image-share-v1.js is revised in the two historical manifests; all other exact byte checks and assertions are preserved. Previous SHA-256: f5ff245668ed8176f3c96d1eae3654525ad65dc11f5a6cb9cafa6e74c2502f25; reviewed fix SHA-256 reported by both CI jobs 141069400904 and 141069401264: 2ee6802263ee59fa8dd970c73a0626a5737b92b98b05b4dd6bfbeaa8fc298113.
- Functional evidence required: legacy footer/partial controls regression (direct prepare, repeat, single instance controls, cleanup); PNG/JPEG actual decode, four-page report and share handoff in Chromium and WebKit. No release permission until real CI completes successfully.
