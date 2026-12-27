"""Predict next-session opening gap, independently from existing close forecasts."""
import argparse,datetime as dt,hashlib,importlib.metadata as md,json,os
from pathlib import Path
import numpy as np
LOCK=json.loads((Path(__file__).parent.parent/'chronos-research/model-lock.json').read_text())
def now():return dt.datetime.now(dt.timezone.utc)
def cut(date):return dt.datetime.fromisoformat(date+'T08:30:00+08:00')
def sha(b):return hashlib.sha256(b).hexdigest()
def file_sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def check(p):
 a=p.detach().cpu().float().numpy().astype('<f4')
 if a.shape!=(1,103,1) or not np.isfinite(a).all():raise ValueError('MODEL_OUTPUT_INVALID')
 v=a[0,[levels.index(q) for q in (.1,.5,.9)],0]
 if not v[0]<=v[1]<=v[2] or v[0]<=-100:raise ValueError('MODEL_OUTPUT_INVALID')
 return list(map(float,v)),sha(a.tobytes())
def predict(inputs):
 with torch.inference_mode():
  return model.predict(inputs,prediction_length=1,batch_size=24,context_length=160,cross_learning=False,symmetric_averaging=False,trend_differencing=False,context_upsampling=False,clip_nonnegative=False,snap_integers=False,nan_context_fallback=None)
def main():
 global torch,model,levels
 import torch
 from chronos import Chronos3Pipeline
 ap=argparse.ArgumentParser();ap.add_argument('--input',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--model-dir',type=Path,required=True);a=ap.parse_args()
 assert torch.__version__==LOCK['torchVersion'] and md.version('chronos-forecasting')==LOCK['packageVersion'] and md.version('transformers')==LOCK['transformersVersion']
 assert file_sha(a.model_dir/'model.safetensors')==LOCK['weightsSHA256'] and file_sha(a.model_dir/'config.json')==LOCK['configSHA256']
 torch.set_num_threads(min(4,os.cpu_count() or 1));torch.set_num_interop_threads(1);torch.manual_seed(0)
 model=Chronos3Pipeline.from_pretrained(str(a.model_dir),device_map='cpu',dtype=torch.float32,local_files_only=True)
 levels=list(model.quantiles);assert len(levels)==103
 x=json.loads(a.input.read_text());s=x['source'];target=s['targetDates'][0]
 assert now()<cut(target)
 items=sorted(x['candidates'],key=lambda c:c['symbol'])
 data={};invalid={**x['unavailable']}
 # Preset holdout: 12 last observable dates, up to 48 stocks selected
 # deterministically by symbol hash, >=60 gaps before each target. This is
 # retrospective, correlated cross-sectional evidence, not a trading backtest.
 chosen=sorted([c for c in items if len(c['gaps'])>=72],key=lambda c:sha(c['symbol'].encode()))[:48]
 hold=[(c,i) for c in chosen for i in range(len(c['gaps'])-12,len(c['gaps']))]
 tests=[]
 for j in range(0,len(hold),24):
  group=hold[j:j+24]
  ins=[np.asarray(c['gaps'][:i],dtype='<f4') for c,i in group]
  for (c,i),b,p in zip(group,ins,predict(ins)):
   try:q,_=check(p)
   except ValueError:continue
   actual=c['gaps'][i];tests.append({'code':c['symbol'],'date':c['dates'][i],'actual':actual,'ai':q[1],'historicalMedian':float(np.median(b[-60:])),'low':q[0],'high':q[2]})
  print('HOLDOUT',min(j+24,len(hold)),len(hold),flush=True)
 def avg(xs):return sum(xs)/len(xs) if xs else None
 stats={'examples':len(tests),'stocks':len(set(t['code'] for t in tests)),'dates':len(set(t['date'] for t in tests)),
  'maeGapPct':avg([abs(t['actual']-t['ai']) for t in tests]),'flatMaeGapPct':avg([abs(t['actual']) for t in tests]),
  'medianMaeGapPct':avg([abs(t['actual']-t['historicalMedian']) for t in tests]),
  'intervalHitRate':avg([int(t['low']<=t['actual']<=t['high']) for t in tests]),'independentProspective':False}
 for j in range(0,len(items),24):
  group=items[j:j+24];ins=[np.asarray(c['gaps'],dtype='<f4') for c in group]
  for c,b,p in zip(group,ins,predict(ins)):
   try:q,out=check(p)
   except ValueError:invalid[c['symbol']]={'reason':'MODEL_OUTPUT_INVALID'};continue
   prices=[c['close']*(1+g/100) for g in q]
   if not all(np.isfinite(prices)) or prices[0]<=0:invalid[c['symbol']]={'reason':'MODEL_OUTPUT_INVALID'};continue
   data[c['symbol']]={k:c[k] for k in ('symbol','market','name','close','archiveSha256','historySignature','verifiedSessions')}
   data[c['symbol']].update({'p10':prices[0],'median':prices[1],'p90':prices[2],'gapPct':q[1],
    'historicalMedianGapPct':float(np.median(b[-60:])), 'inputHash':sha(b.tobytes()),'outputHash':out})
  print('OPENING',min(j+24,len(items)),len(items),flush=True)
 assert now()<cut(target)
 out={'schema':'OPENING_FORECAST_V1','asOf':s['asOf'],'target':target,'snapshotHash':s['snapshotHash'],'historyManifestHash':s['historyManifestHash'],
  'calendarSha256':s['calendarSha256'],'longHistorySha256':s['longHistorySha256'],'generatedAt':now().isoformat(),
  'model':{'id':LOCK['id'],'revision':LOCK['revision'],'weightsSHA256':LOCK['weightsSHA256'],'target':'OPEN_GAP_PCT','simulation':False},
  'validation':stats,'researchOnly':True,'tradeAllowed':False,'records':data,'unavailable':{k:v['reason'] for k,v in invalid.items()}}
 assert len(data)+len(invalid)==len(items)+len(x['unavailable']) and len(data)>0
 a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')
 a.output.with_name('holdout-'+s['asOf']+'.json').write_text(json.dumps({'schema':'OPEN_GAP_HOLDOUT_V1','asOf':s['asOf'],'stats':stats,'results':tests},separators=(',',':'),allow_nan=False)+'\n')
 print('READY',len(data),'UNAVAILABLE',len(invalid),'VALIDATION',stats,flush=True)
if __name__=='__main__':main()
