// Later retries may fill missing TWSE/TPEx days after immutable forecasts were
// published. Accept only an additive expansion of the exact archived input.
// Source hashes, dated prices and every previously verified window must survive.
export async function historyInputMatches(source, currentText, readOriginal, sha) {
  try {
    const wanted=source?.longHistorySha256;
    if (!/^[a-f0-9]{64}$/.test(wanted) || !currentText) return false;
    if (await sha(currentText)===wanted) return true;
    const originalText=await readOriginal();
    if (!originalText || await sha(originalText)!==wanted) return false;
    const original=JSON.parse(originalText), current=JSON.parse(currentText);
    for (const history of [original,current]) {
      const {contentSha256,...body}=history;
      if (body.schema!=='LONG_HISTORY_V1' || body.date!==source.asOf ||
          body.snapshotHash!==source.snapshotHash || body.historyManifestHash!==source.historyManifestHash ||
          await sha(JSON.stringify(body))!==contentSha256) return false;
    }
    return historyOnlyExpanded(original,current);
  } catch { return false; }
}

export function historyOnlyExpanded(original,current) {
  const json=x=>JSON.stringify(x);
  if (!original?.dates?.length || json(original.dates)!==json(current.dates) ||
      !original.calendarReceipts?.length || json(original.calendarReceipts)!==json(current.calendarReceipts)) return false;
  const retained=(before,after,key)=>{
    if (!Array.isArray(before)||!Array.isArray(after)||before.length>after.length) return false;
    const map=new Map(after.map(row=>[key(row),json(row)]));
    return map.size===after.length && before.every(row=>map.get(key(row))===json(row));
  };
  if (!retained(original.dailyHashes,current.dailyHashes,r=>r.market+r.date)) return false;
  for (const market of ['TWSE','TPEX']) {
    if (!retained(original.sources?.[market],current.sources?.[market],r=>r.start+r.end)) return false;
  }
  if (!original.records || !current.records || !Object.keys(original.records).length) return false;
  for (const [code,old] of Object.entries(original.records)) {
    if (old.state!=='ALIGNED') continue;
    const row=current.records[code];
    if (row?.state!=='ALIGNED' || row.market!==old.market || row.sha256!==old.sha256 ||
        row.close!==old.close || !(row.verifiedSessions>=old.verifiedSessions)) return false;
  }
  return true;
}
