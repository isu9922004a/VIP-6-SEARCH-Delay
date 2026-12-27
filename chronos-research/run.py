"""Actual pinned official Amazon Chronos-3 Mini, independent univariate forecast."""
import argparse,datetime as dt,hashlib,importlib.metadata as md,json,os,time
from pathlib import Path
import numpy as np
LOCK=json.loads(Path(__file__).with_name('model-lock.json').read_text())
KEYS=('symbol','market','asOf','snapshotHash','historyManifestHash','archiveSha256','timesfmSha256')
HORIZONS=(1,3,5,20)
def digest(b):return hashlib.sha256(b).hexdigest()
def file_digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    b=(json.dumps(v,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n').encode()
    p.write_bytes(b);return digest(b)
def cutoff(date):return dt.datetime.fromisoformat(date+'T00:00:00+08:00')
def now():return dt.datetime.now(dt.timezone.utc)
def extract(raw,levels,dates):
    a=np.asarray(raw,dtype='<f4')
    if a.shape!=(1,len(levels),20) or len(levels)!=103 or not np.isfinite(a).all():raise ValueError('MODEL_OUTPUT_INVALID')
    columns=[levels.index(q) for q in LOCK['quantileLevels']]
    q=a[0,columns,:]
    if not np.all((q[0]>0)&(q[0]<=q[1])&(q[1]<=q[2])):raise ValueError('MODEL_OUTPUT_INVALID')
    return [dict(horizon=h,date=dates[h-1],p10=float(q[0,h-1]),median=float(q[1,h-1]),p90=float(q[2,h-1])) for h in HORIZONS]

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--input',required=True,type=Path);ap.add_argument('--output',required=True,type=Path);ap.add_argument('--model-dir',required=True,type=Path);ap.add_argument('--batch',type=int,default=16);args=ap.parse_args()
    assert 1<=args.batch<=32
    x=json.loads(args.input.read_text());source=x['source'];dates=source['targetDates']
    assert len(dates)==20 and dates==sorted(set(dates)) and now()<cutoff(dates[0])
    assert md.version('chronos-forecasting')==LOCK['packageVersion'] and md.version('transformers')==LOCK['transformersVersion']
    import torch
    from chronos import Chronos3Pipeline
    assert torch.__version__==LOCK['torchVersion'],torch.__version__
    torch.set_num_threads(min(4,os.cpu_count() or 1));torch.set_num_interop_threads(1)
    torch.manual_seed(0)
    weights=args.model_dir/'model.safetensors';config=args.model_dir/'config.json'
    assert weights.stat().st_size==LOCK['weightsBytes'] and file_digest(weights)==LOCK['weightsSHA256'] and file_digest(config)==LOCK['configSHA256'],'Official model bytes failed fingerprint'
    model=Chronos3Pipeline.from_pretrained(str(args.model_dir),device_map='cpu',dtype=torch.float32,local_files_only=True)
    levels=list(model.quantiles)
    assert len(levels)==103 and all(q in levels for q in LOCK['quantileLevels']) and model.model_prediction_length>=20
    output=args.output;assert not output.exists() or not any(output.iterdir())
    common_model={k:LOCK[k] for k in ('id','revision','weightsSHA256','packageVersion')}
    result=[];catalog={};unavailable=dict(x['unavailable'])
    for i in range(0,len(x['candidates']),args.batch):
        group=x['candidates'][i:i+args.batch];inputs=[]
        for c in group:
            assert 60<=c['lookback']<=160 and len(c['input'])==c['lookback'] and c['inputStart']==c['input'][0][0] and c['inputEnd']==source['asOf'] and c['input'][-1]==[c['inputEnd'],c['close']]
            a=np.asarray([b[1] for b in c['input']],dtype='<f4')
            assert np.isfinite(a).all() and np.all(a>0) and digest(a.tobytes())==c['inputSHA256']
            inputs.append(a)
        assert now()<cutoff(dates[0])
        started=time.monotonic()
        with torch.inference_mode():
            predictions=model.predict(inputs,prediction_length=20,batch_size=args.batch,context_length=160,cross_learning=False,symmetric_averaging=False,trend_differencing=False,context_upsampling=False,clip_nonnegative=False,snap_integers=False,nan_context_fallback=None)
        elapsed=time.monotonic()-started
        assert len(predictions)==len(group) and now()<cutoff(dates[0])
        for c,a,p in zip(group,inputs,predictions):
            ident={k:c[k] for k in KEYS};symbol=c['symbol']
            raw=p.detach().cpu().float().numpy().astype('<f4',copy=False)
            try:rows=extract(raw,levels,dates)
            except ValueError as e:
                unavailable[symbol]={**ident,'reason':str(e)};continue
            data={'schema':'shitou-chronos-research-v1','state':'READY',**ident,
                **{k:c[k] for k in ('close','historySignature','lookback','inputStart','inputEnd','targetDates')},
                'sameWindow':True,'model':common_model,
                'execution':{'backend':'PYTORCH_CHRONOS_3','simulation':False,'completed':True,'generatedAt':now().isoformat(),
                    'inputCutoff':c['asOf']+'T13:30:00+08:00','inputSHA256':digest(a.tobytes()),'outputSHA256':digest(raw.tobytes()),
                    'modelWeightsSHA256':LOCK['weightsSHA256'],'quantileMethod':'DIRECT_MODEL_HEAD','crossLearning':False,'covariates':False,'textConditioning':False,'runtimeSeconds':round(elapsed,3)},
                'horizons':rows,'researchOnly':True,'performanceValidated':False,'tradeAllowed':False}
            rel='TAIEX.json' if symbol=='TAIEX' else 'stocks/'+symbol+'.json'
            sha=write(output/rel,data)
            write(output/'receipts'/f'{symbol}.json',{'schema':'shitou-chronos-receipt-v1','state':'READY',**ident,'path':'data/chronos/'+rel,'sha256':sha})
            result.append(data);catalog[symbol]={'path':'data/chronos/'+rel,'sha256':sha,'market':c['market'],'asOf':c['asOf']}
        print(f'CHRONOS {min(i+args.batch,len(x["candidates"]))}/{len(x["candidates"])} READY={len(result)} batch={elapsed:.2f}s',flush=True)
    if not result:raise RuntimeError('No real output, refusing publication')
    for c,rec in unavailable.items():write(output/'receipts'/f'{c}.json',{'schema':'shitou-chronos-receipt-v1','state':'UNAVAILABLE',**rec})
    triple=sum(c['hasKronos'] and c['symbol'] in catalog for c in x['candidates'])
    coverage={**x['coverage'],'chronosReady':len(result),'chronosUnavailable':len(unavailable),'verifiedTripleCount':triple,'attempted':len(x['candidates'])}
    write(output/'source.json',source)
    write(output/'manifest.json',{'schema':'shitou-chronos-manifest-v1','asOf':source['asOf'],'snapshotHash':source['snapshotHash'],'historyManifestHash':source['historyManifestHash'],'coverage':coverage,'researchOnly':True,'performanceValidated':False,'tradeAllowed':False,'instruments':catalog})
    write(output/'ledger'/f'{source["asOf"]}.json',{'schema':'shitou-chronos-ledger-v1','source':source,'model':common_model,'generatedAt':now().isoformat(),'coverage':coverage,'researchOnly':True,'performanceValidated':False,'tradeAllowed':False,'forecasts':result})
    print('REAL_RELEASE',json.dumps(coverage))
if __name__=='__main__':main()
