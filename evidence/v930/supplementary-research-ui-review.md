# V9.30 read-only supplementary research review

Previous successful picture CI: 46188809103 (both browsers). Subsequent commit 7254d1daa40ed4a939fbd4441d6e7781bebde882 restored the read-only UI removed by b80870a; latest picture CI 46195331244 stopped before image output on the historical research-integration SHA check (233/234). Both Worker browser jobs 141135114615 and 141135114669 reached the supplementary visibility assertion after the field/image consistency assertions. The exact CSS cause is not established; this change deliberately places the supplemental card in the existing visible stock-action slot after the primary image panel, with a stock-tab-scoped visibility rule. Preserve original source/date gates and candidate calculations. The browser regression retains the original field, price, and source checks, checks visible image-first ordering, and reports ancestor visibility if the assertion fails. No formula or Worker contract changed.

The two explicitly revised UI-only files remain byte-checked at the reviewed new hashes; all other protected hashes are unchanged. The research source previous CI hash is confirmed by both 46195331244 jobs. SHA-256 calculated from exact UTF-8 source (verified against that CI hash).

- research-integration-v1.js: bf02482a17be72abd38758d24aa6086fc2b457bd90e5901b088b0ca2252d836e -> 0185ff7db0819a5d99183531d3b4c0268f9aa9ebbc73509f7fd5b1e23ddcd671
- research-v83/workspace-v831.css: 11bc0510b41ac4b7c3fda96915f70aa0708fd6a4e11c2b25771fc51356e13415 -> d219fd485fadea08f6a4e9cb330d7a2215b47634a9f11a49d0141c939a7857b8

No deployment until new browser and complete regression evidence is available.
