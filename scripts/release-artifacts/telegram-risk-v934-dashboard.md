# Telegram V9.34 /risk narrow integration

This audited add-on handles only explicit manual /risk, 風險 or 情緒波動.
It does not mutate subscription or schedule state, send a message itself, expose a new HTTP endpoint, or access environment values.
Treat it as a narrow dashboard patch, not a replacement Worker build.

## Provenance
- Shared display/source validation comes from the published companion candidate commit 8540729be05b56e4f4a91bccbd8b052292b563fe.
- Market fingerprint verification is the canonical verifyArchive implementation from strategy-low-base-lifecycle-v929.js at the main parent 445716d0b13e11b7b9d2371c5ae66f7e414a817e.
- Artifact SHA-256: d974cc9f1c384dbeab251eec7eb9963f1da12d2dc970cc239b2c21ba15eb3a63.
- All new reads use production GitHub Pages under the project path and require the verified current Taiwan session. As a prerequisite, verify the companion website has deployed the dated institutional artifact. The bot makes no unofficial fallback claims if it is missing.

## Integration
1. Record the currently active version, health, and scheduled triggers. Do not read, copy, or replace the entire Worker.
2. In the existing editor, Search the old literal below. Based solely on public source at main, exactly one occurrence is expected inside the authenticated Durable Object update case after preference resolution. Preserve authentication and allowed recipient checks. If the exact literal is unavailable or occurs multiple times, stop; this recipe cannot safely establish the live hook.
3. Append the verified artifact as one module-scope declaration at EOF, then replace just the one matching literal. Do not touch the scheduled hook, tokens, Durable Object binding, triggers, or existing manual paths. Preview syntax and health before deploying.
4. Confirm official Pages has the dated institutional artifact and obtain a manually initiated /risk result from the approved user. There is no synthetic webhook or real send in this recipe.

Old literal:
```
const text=preference??await response(cmd,cachedFetcher(this.env,{bypassCache:cmd.bypassCache===true}),new Date(),cachedFetcher(this.env,{bypassCache:true,preferExternal:true}))
```

Replacement literal:
```
const text=preference??(await __shitouManualRisk934(x.text,cachedFetcher(this.env,{bypassCache:true,preferExternal:true}),new Date()))??await response(cmd,cachedFetcher(this.env,{bypassCache:cmd.bypassCache===true}),new Date(),cachedFetcher(this.env,{bypassCache:true,preferExternal:true}))
```

## Mocked acceptance
Verified one unique match on public source; mocked allowed update path preserved preference /market and /status calls without additional reads. /risk loaded only three dated project reads and produced the known official 12/3 summary (HV20 64.4%, 82.3% archived-universe breadth, 8,943.97 億 archive turnover, +588.34 億 combined official institutional amount). Stale/missing inputs failed closed. No messages were sent.
