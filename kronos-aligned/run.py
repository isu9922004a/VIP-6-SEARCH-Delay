"""Independent same-window Kronos evidence; never modifies original or TimesFM forecasts."""
import argparse, hashlib,json,sys,datetime,os
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'kronos'))
from future import infer_future,prepare_future
from run import load_runtime,signature

LOCK={'model':'NeoQuasar/Kronos-small','revision':'901c26c1332695a2a8f243eb2f37243a37bea320',
      'tokenizerRevision':'0e0117387f39004a9016484a186a908917e22426','codeCommit':'67b630e67f6a18c9e9be918d9b4337c960db1e9a'}
MODEL_SHA='b082dfcbd8e8c142a725c8bbb99781802f38fec81210e13479effb32b3c3e020'
TOKENIZER_SHA='59d85f6af76a2c3b8240ea06cb21db4213b4eeca053f246b23e29cf832fc6bee'
KEYS=['symbol','market','asOf','snapshotHash','historyManifestHash','archiveSha256','timesfmSha256']
MODEL_KEYS=['historySignature','lookback','inputStart','inputEnd','targetDates']
def save(p,o):
    p.parent.mkdir(parents=True,exist_ok=True)
    b=(json.dumps(o,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n').encode()
    tmp=p.with_suffix('.tmp')
    tmp.write_bytes(b);tmp.replace(p)
    return hashlib.sha256(b).hexdigest()
def before_target(target):
    return datetime.datetime.now(datetime.timezone.utc)<datetime.datetime.fromisoformat(target+'T00:00:00+08:00')
def gate(c,calendar):
    bars,future=prepare_future(c['source'],calendar)
    if signature(bars)!=c['historySignature'] or len(bars)!=c['lookback'] or bars[0]['date']!=c['inputStart'] or bars[-1]['date']!=c['inputEnd'] or future!=c['targetDates']:
        raise ValueError('Kronos input differs from frozen TimesFM verified window')
    if not before_target(future[0]):raise ValueError('First target already arrived')
    return bars
def run(c,calendar,predictor,lock,receipt,out):
    import numpy as np
    bars=gate(c,calendar)
    r=infer_future(predictor,lock,receipt,c['source'],calendar,c['symbol'],sample_count=150,batch_size=30,seed=87220)
    if not before_target(c['targetDates'][0]) or r['historySignature']!=c['historySignature'] or r['targetDates']!=c['targetDates'] or r['parameters']['lookback']!=c['lookback'] or len(r['samples'])!=150:
        raise ValueError('Actual inference identity mismatch')
    e=r['execution']
    if e['modelWeightsSHA256']!=MODEL_SHA or e['tokenizerWeightsSHA256']!=TOKENIZER_SHA or e['completed'] is not True or e['simulation'] is not False:
        raise ValueError('Actual model fingerprint mismatch')
    paths=np.asarray([[b['close'] for b in row] for row in r['samples']],dtype=np.float64)
    if paths.shape!=(150,20) or not np.all(np.isfinite(paths)&(paths>0)):
        raise ValueError('Invalid original model sample')
    quantiles=np.quantile(paths,[.1,.5,.9],axis=0,method='linear')
    horizons=[dict(horizon=h,date=c['targetDates'][h-1],p10=float(quantiles[0,h-1]),median=float(quantiles[1,h-1]),p90=float(quantiles[2,h-1])) for h in [1,3,5,20]]
    ident={k:c[k] for k in KEYS}
    payload={'schema':'shitou-timesfm-kronos-aligned-v1','state':'READY',**ident,**{k:c[k] for k in MODEL_KEYS},**LOCK,'sameWindow':True,
        'execution':{'backend':'PYTORCH_KRONOS','simulation':False,'completed':True,'generatedAt':r['generatedAt'],
        'validSampleCount':len(paths),'validCandlePaths':r['outputQuality']['validOhlcPathCount'],
        'invalidOhlcCount':r['outputQuality']['invalidOhlcCount'],'distributionPolicy':'ALL_ORIGINAL_POSITIVE_CLOSE_SAMPLES',
        **{k:e[k] for k in ['inputCutoff','inputTensorSHA256','rawSamplesSHA256','modelWeightsSHA256','tokenizerWeightsSHA256','sampleCount','runtimeSeconds']}},
        'horizons':horizons,'researchOnly':True,'performanceValidated':False,'tradeAllowed':False}
    rel='TAIEX.json' if c['symbol']=='TAIEX' else 'stocks/'+c['symbol']+'.json'
    digest=save(out/rel,payload)
    save(out/'receipts'/(c['symbol']+'.json'),{'schema':'shitou-timesfm-kronos-receipt-v1','state':'READY',**ident,'path':'data/timesfm-kronos/'+rel,'sha256':digest})
    return payload

def main():
    p=argparse.ArgumentParser();p.add_argument('--input',required=True,type=Path);p.add_argument('--output',required=True,type=Path)
    p.add_argument('--threads',type=int,default=2);p.add_argument('--shards',type=int,default=1);p.add_argument('--shard',type=int,default=0)
    p.add_argument('--limit',type=int,default=0)
    args=p.parse_args()
    assert 0<=args.shard<args.shards<=64
    x=json.loads(args.input.read_text())
    candidates=x['candidates'][args.shard::args.shards]
    if args.limit:candidates=candidates[:args.limit]
    assert before_target(x['source']['targetDates'][0])
    predictor,lock,receipt=load_runtime('cpu',args.threads)
    assert lock['model']['id']==LOCK['model'] and lock['model']['revision']==LOCK['revision'] and lock['tokenizer']['revision']==LOCK['tokenizerRevision'] and lock['codeCommit']==LOCK['codeCommit']
    assert receipt['modelWeightsSHA256']==MODEL_SHA and receipt['tokenizerWeightsSHA256']==TOKENIZER_SHA
    results=[]
    for c in candidates:
        f=args.output/'receipts'/(c['symbol']+'.json')
        if f.exists():
            results.append({'symbol':c['symbol'],'state':'READY'});continue
        try:
            result=run(c,x['calendar'],predictor,lock,receipt,args.output)
            results.append({'symbol':c['symbol'],'state':'READY'})
            print('ALIGNED_READY',c['symbol'],result['horizons'][0],flush=True)
        except Exception as e:
            results.append({'symbol':c['symbol'],'state':'UNAVAILABLE','reason':str(e)})
            print('ALIGNED_UNAVAILABLE',c['symbol'],str(e),flush=True)
        save(args.output/('status-'+str(args.shard)+'.json'),{'asOf':x['source']['asOf'],'results':results})
if __name__=='__main__':main()
