"""Real CPU-only zero-shot TimesFM 2.5 inference. No forecast on invalid input."""
from __future__ import annotations
import argparse
import datetime as dt
import hashlib
import importlib.metadata as md
import json
import os
from pathlib import Path
import sys
import time

import numpy as np

LOCK=json.loads(Path(__file__).with_name("model-lock.json").read_text())
HORIZONS=(1,3,5,20)

def digest(data:bytes)->str:
    return hashlib.sha256(data).hexdigest()

def hash_file(path:Path)->str:
    with path.open("rb") as fd:
        return hashlib.file_digest(fd,"sha256").hexdigest()

def encoded(value)->bytes:
    return (json.dumps(value,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()

def put(path:Path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    body=encoded(value)
    path.write_bytes(body)
    return digest(body)

def forecast_rows(quantiles,dates):
    a=np.asarray(quantiles,dtype="<f4")
    if a.shape!=(20,10) or not np.isfinite(a).all():
        raise ValueError("MODEL_OUTPUT_INVALID")
    # The official package output channel 0 is the point forecast; 1..9
    # are q10..q90 in the pinned configuration. Use q50, not point output.
    result=[]
    for h in HORIZONS:
        lo,mid,hi=map(float,a[h-1,[1,5,9]])
        if not 0<lo<=mid<=hi:
            raise ValueError("MODEL_OUTPUT_INVALID")
        result.append(dict(horizon=h,date=dates[h-1],p10=lo,median=mid,p90=hi))
    return result

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--input",required=True,type=Path)
    parser.add_argument("--output",required=True,type=Path)
    parser.add_argument("--model-dir",type=Path)
    parser.add_argument("--batch",type=int,default=8)
    args=parser.parse_args()
    assert 1<=args.batch<=16
    data=json.loads(args.input.read_text())
    source=data["source"]
    dates=source["targetDates"]
    assert len(dates)==20 and all(d>source["asOf"] for d in dates) and dates==sorted(set(dates))
    deadline=dt.datetime.fromisoformat(dates[0]+"T08:30:00+08:00")
    assert dt.datetime.now(dt.timezone.utc)<deadline,"FORECAST_DEADLINE_EXPIRED"
    assert md.version("timesfm")==LOCK["packageVersion"]
    import torch
    import timesfm
    assert torch.__version__==LOCK["torchVersion"],torch.__version__
    torch.set_num_threads(max(1,min(4,os.cpu_count() or 1)))
    torch.set_num_interop_threads(1)
    torch.manual_seed(0)
    model_dir=args.model_dir
    if model_dir is None:
        from huggingface_hub import snapshot_download
        model_dir=Path(snapshot_download(repo_id=LOCK["id"],revision=LOCK["revision"],
            allow_patterns=["config.json","model.safetensors"]))
    weights=model_dir/"model.safetensors"
    assert weights.stat().st_size==LOCK["weightsBytes"] and hash_file(weights)==LOCK["weightsSHA256"],"WEIGHTS_HASH_MISMATCH"
    assert hash_file(model_dir/"config.json")==LOCK["configSHA256"],"CONFIG_HASH_MISMATCH"
    model=timesfm.TimesFM_2p5_200M_torch.from_pretrained(str(model_dir),local_files_only=True,torch_compile=False)
    model.compile(timesfm.ForecastConfig(max_context=LOCK["maxContext"],max_horizon=20,normalize_inputs=True,
        use_continuous_quantile_head=True,force_flip_invariance=True,infer_is_positive=True,
        fix_quantile_crossing=True,per_core_batch_size=args.batch))
    output=args.output
    assert not output.exists() or not any(output.iterdir()),"OUTPUT_MUST_BE_EMPTY"
    model_lock={k:LOCK[k] for k in ("id","revision","weightsSHA256","packageVersion")}
    catalog={}
    ledger=[]
    unavailable=dict(data["unavailable"])
    candidates=data["candidates"]
    for offset in range(0,len(candidates),args.batch):
        assert dt.datetime.now(dt.timezone.utc)<deadline,"FORECAST_DEADLINE_EXPIRED"
        group=candidates[offset:offset+args.batch]
        values=[]
        for x in group:
            assert 60<=x["lookback"]<=LOCK["maxContext"] and x["inputEnd"]==source["asOf"] and len(x["input"])==x["lookback"]
            assert x["input"][0][0]==x["inputStart"] and x["input"][-1]==[x["inputEnd"],x["close"]]
            a=np.asarray([b[1] for b in x["input"]],dtype="<f4")
            assert np.isfinite(a).all() and np.all(a>0)
            values.append(a)
        started=time.monotonic()
        with torch.inference_mode():
            _,q=model.forecast(horizon=20,inputs=list(values))
        elapsed=time.monotonic()-started
        assert len(q)==len(group) and dt.datetime.now(dt.timezone.utc)<deadline
        for x,a,pred in zip(group,values,q):
            c=x["symbol"]
            ident={k:x[k] for k in ("symbol","market","asOf","snapshotHash","historyManifestHash","archiveSha256")}
            try:
                rows=forecast_rows(pred,dates)
            except ValueError:
                unavailable[c]={**ident,"reason":"MODEL_OUTPUT_INVALID"}
                continue
            execution={"schema":"timesfm-execution-v1","backend":"PYTORCH_TIMESFM_2_5","simulation":False,"completed":True,
                "inputSHA256":digest(a.tobytes()),"outputSHA256":digest(np.asarray(pred,dtype="<f4").tobytes()),
                "modelWeightsSHA256":LOCK["weightsSHA256"],"generatedAt":dt.datetime.now(dt.timezone.utc).isoformat(),
                "inputCutoff":x["asOf"]+"T13:30:00+08:00","batchRuntimeSeconds":round(elapsed,3)}
            body={"schema":"shitou-timesfm-research-v1","state":"READY",**ident,
                **{k:x[k] for k in ("close","lookback","inputStart","inputEnd","historySignature","kronos")},
                "targetDates":dates,"horizons":rows,"model":model_lock,"execution":execution,
                "researchOnly":True,"performanceValidated":False,"tradeAllowed":False}
            rel="TAIEX.json" if c=="TAIEX" else f"stocks/{c}.json"
            path=f"data/timesfm/{rel}"
            hash_=put(output/rel,body)
            receipt={"schema":"shitou-timesfm-receipt-v1","state":"READY",**ident,"path":path,"sha256":hash_}
            put(output/"receipts"/f"{c}.json",receipt)
            catalog[c]={"path":path,"sha256":hash_,"market":x["market"],"asOf":x["asOf"]}
            ledger.append(body)
        print(f"Inference {min(offset+args.batch,len(candidates))}/{len(candidates)}; READY={len(catalog)} batch={elapsed:.2f}s",flush=True)
    assert dt.datetime.now(dt.timezone.utc)<deadline,"FORECAST_DEADLINE_EXPIRED"
    if not catalog:
        raise RuntimeError("No actual forecasts; preserving existing publication")
    for c,record in unavailable.items():
        put(output/"receipts"/f"{c}.json",{"schema":"shitou-timesfm-receipt-v1","state":"UNAVAILABLE",**record})
    put(output/"source.json",source)
    put(output/"manifest.json",{"schema":"shitou-timesfm-manifest-v1","asOf":source["asOf"],"snapshotHash":source["snapshotHash"],
          "historyManifestHash":source["historyManifestHash"],"sourceCount":len(candidates)+len(data["unavailable"]),
          "pilot":False,"readyCount":len(catalog),"unavailableCount":len(unavailable),"pairedCount":sum(x["kronos"] is not None for x in ledger),
          "researchOnly":True,"performanceValidated":False,"tradeAllowed":False,"instruments":catalog})
    # Parent job commits this immutable dated ledger before actual outcomes arrive;
    # never backdate generatedAt, never overwrite an existing dated ledger.
    put(output/"ledger"/f'{source["asOf"]}.json',{"schema":"shitou-timesfm-ledger-v1","source":source,
          "model":model_lock,"generatedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"researchOnly":True,
          "performanceValidated":False,"tradeAllowed":False,"forecasts":ledger})
    print(f"Verified actual model publication: {len(catalog)} ready, {len(unavailable)} unavailable.",flush=True)

if __name__=="__main__":
    main()
