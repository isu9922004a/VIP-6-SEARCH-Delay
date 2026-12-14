#!/usr/bin/env python3
"""Generate optional after-close fundamental hints from exchange/MOPS public reports."""
import argparse
import csv
import datetime as dt
from html.parser import HTMLParser
from io import StringIO
import json
from pathlib import Path
import re
import urllib.request
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

OPEN = {
    'TWSE': ('https://openapi.twse.com.tw/v1/opendata/t187ap05_L',
             'https://openapi.twse.com.tw/v1/opendata/t187ap06_L_ci', 'sii'),
    'TPEX': ('https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O',
             'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap06_O_ci', 'otc')
}
MOPS = 'https://mopsov.twse.com.tw'
SCHEMA = 'FUNDAMENTAL_CHECK_V953'
CODE = re.compile(r'^\d{4,6}$')

def official(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Shitou-Agent-postclose/9.53'})
    with urllib.request.urlopen(req, timeout=9) as res:
        if req.host != urlparse(res.url).hostname:
            raise ValueError('redirect to different host')
        return res.read(9_000_000).decode('utf-8-sig')

def num(val):
    s = str(val).strip().replace(',', '')
    return float(s) if re.fullmatch(r'-?\d+(?:\.\d+)?', s) else None

def as_date(rep):
    s = str(rep).strip().replace('/', '')
    if not re.fullmatch(r'\d{7}', s):
        return None
    try:
        return dt.date(int(s[:3])+1911,int(s[3:5]),int(s[5:]))
    except ValueError:
        return None

def month_id(rep):
    m = re.fullmatch(r'(\d{3})/?(\d{1,2})',str(rep).strip())
    if not m or not 1 <= int(m[2]) <= 12:
        return None
    return (int(m[1])+1911,int(m[2]))

def shift(year, month, diff):
    y, m = divmod(year*12+month-1+diff,12)
    return y, m+1

def code_by(rows, name, normalized=lambda r: r):
    seen, out = set(), {}
    for r in rows:
        code = r.get(name)
        if not isinstance(code,str) or not CODE.fullmatch(code):
            continue
        if code in seen:
            out.pop(code,None)
            continue
        seen.add(code)
        value = normalized(r)
        if value is not None:
            out[code] = value
    return out

def revenue_rows(rows, asof, ym):
    def clean(r):
        d=as_date(r.get('出表日期'))
        if not d or d>asof or month_id(r.get('資料年月'))!=ym:
            return
        v=(num(r.get('累計營業收入-當月累計營收')),num(r.get('累計營業收入-去年累計營收')))
        if all(x is not None and x>=0 for x in v):
            return v
    return code_by(rows,'公司代號',clean)

def delta(a,b):
    return tuple(x-y for x,y in zip(a,b))

def revenue_3m(current, baseline, previous_dec=None):
    if baseline is None:
        return None
    a,b=delta(current,baseline)
    if previous_dec is not None:
        a+=previous_dec[0]
        b+=previous_dec[1]
    return round(100*(a/b-1),2) if a>=0 and b>0 else None

class Table(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows=[]; self.row=None; self.cell=None
    def handle_starttag(self, tag, attrs):
        if tag=='tr': self.row=[]
        elif tag in ('td','th') and self.row is not None: self.cell=[]
    def handle_data(self,data):
        if self.cell is not None: self.cell.append(data)
    def handle_endtag(self,tag):
        if tag in ('td','th') and self.cell is not None and self.row is not None:
            self.row.append(''.join(self.cell).strip()); self.cell=None
        if tag=='tr' and self.row is not None:
            self.rows.append(self.row); self.row=None; self.cell=None

def quarter_mops(data, market, season):
    expected=('上市' if market=='TWSE' else '上櫃')+'公司'+{1:'第一季',2:'第二季',3:'第三季',4:'年度'}[season]+'資料'
    if expected not in data:
        return {}
    p=Table(); p.feed(data)
    rows=[]; columns=None
    for r in p.rows:
        if len(r)>2 and r[1]=='公司名稱':
            columns=(r.index('營業收入'),r.index('營業利益（損失）')) if '營業收入' in r and '營業利益（損失）' in r else None
        elif columns and len(r)>max(columns) and CODE.fullmatch(r[0]):
            rev,oper=(num(r[i]) for i in columns)
            if rev is not None and rev>0 and oper is not None:
                rows.append({'code':r[0], 'value':(rev,oper)})
    return code_by(rows,'code',lambda r:r['value'])

def quarter_fields(curr, q, prev_ytd=None, prior_year=None, prior_year_prev=None):
    basis='SINGLE' if q==1 else 'YTD'
    if q>1 and prev_ytd and curr[0]>prev_ytd[0]:
        curr=delta(curr,prev_ytd)
        basis='SINGLE'
        prior_year=delta(prior_year,prior_year_prev) if prior_year and prior_year_prev and prior_year[0]>prior_year_prev[0] else None
    margin=100*curr[1]/curr[0]
    yoy=margin-100*prior_year[1]/prior_year[0] if prior_year else None
    return basis,round(margin,2),round(yoy,2) if yoy is not None else None

def load_market(market, asof, load):
    rev_url,q_url,key=OPEN[market]
    rv=json.loads(load(rev_url, 'revTW' if market=='TWSE' else 'revOT'))
    income=json.loads(load(q_url, 'quarterTW' if market=='TWSE' else 'quarterOT'))
    months=[m for r in rv if (m:=month_id(r.get('資料年月'))) and m<(asof.year,asof.month)]
    if len(rv)<300 or not months or len(income)<250:
        raise ValueError(f'{market}: source coverage too low')
    ym=max(months)
    if (asof.year*12+asof.month)-(ym[0]*12+ym[1])>2:
        raise ValueError(f'{market}: monthly source too old')
    latest=revenue_rows(rv,asof,ym)
    if len(latest)<300: raise ValueError(f'{market}: date-valid revenue coverage too low')
    def historical_month(y,m):
        if m==0: return {c:(0,0) for c in latest}
        url=f'{MOPS}/nas/t21/{key}/t21sc03_{y-1911}_{m}.csv'
        try: return revenue_rows(csv.DictReader(StringIO(load(url,f'{key}-{m}.csv'))),asof,(y,m))
        except (OSError,ValueError): return {}
    baseline=historical_month(ym[0],ym[1]-3) if ym[1]>=3 else historical_month(ym[0]-1,ym[1]+9)
    dec=historical_month(ym[0]-1,12) if ym[1]<3 else None
    def qclean(r):
        stamp=as_date(r.get('出表日期',r.get('Date')))
        rev,op=num(r.get('營業收入')),num(r.get('營業利益（損失）'))
        y,q=num(r.get('年度',r.get('Year'))),num(r.get('季別',r.get('Season')))
        if stamp and stamp<=asof and rev and rev>0 and op is not None and y is not None and y.is_integer() and q in (1,2,3,4):
            yr=int(y)+1911; q=int(q)
            if (yr,q*3)<(asof.year,asof.month):
                return yr,q,(rev,op)
    qnow=code_by(income,'公司代號' if market=='TWSE' else 'SecuritiesCompanyCode',qclean)
    qcache={}
    def previous(y,q):
        if (y,q) not in qcache:
            url=f'{MOPS}/mops/web/ajax_t163sb04?encodeURIComponent=1&step=1&firstin=true&off=1&TYPEK={key}&year={y-1911}&season={q:02d}'
            try: qcache[y,q]=quarter_mops(load(url,f'quarter-{key}-{y-1911}-{q:02d}.html'),market,q)
            except (OSError,ValueError): qcache[y,q]={}
        return qcache[y,q]
    out={}
    for code in sorted(latest.keys()|qnow.keys()):
        rg=revenue_3m(latest[code],baseline.get(code),dec.get(code) if dec else None) if code in latest and (ym[1]>=3 or dec and code in dec) else None
        info=qnow.get(code)
        qlbl=basis=margin=yoy=None
        if info:
            y,q,pair=info
            qlbl=f'{y}-Q{q}'
            current_previous=previous(y,q-1).get(code) if q>1 else None
            prior=previous(y-1,q).get(code)
            prior_previous=previous(y-1,q-1).get(code) if current_previous else None
            basis,margin,yoy=quarter_fields(pair,q,current_previous,prior,prior_previous)
        if rg is not None or margin is not None:
            out[code]={'market':market,'revenueMonth':f'{ym[0]}-{ym[1]:02d}' if rg is not None else None,
                       'revenue3mYoYPct':rg,'quarter':qlbl,'quarterBasis':basis,
                       'operatingMarginPct':margin,'operatingMarginYoyPp':yoy}
    if sum(r['revenue3mYoYPct'] is not None for r in out.values())<len(latest)*.65:
        raise ValueError(f'{market}: consecutive three-month revenue coverage below 65%')
    return out

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--raw-dir',type=Path,help='Replay downloaded original documents without using the network')
    p.add_argument('--as-of',type=dt.date.fromisoformat,help='Taipei collection date (offline replay only)')
    p.add_argument('--output',type=Path,default=Path('data/fundamental-check/latest.json'))
    args=p.parse_args()
    if args.as_of and not args.raw_dir: p.error('--as-of requires offline replay')
    asof=args.as_of or dt.datetime.now(ZoneInfo('Asia/Taipei')).date()
    load=lambda url,key: (args.raw_dir/key).read_text(encoding='utf-8-sig') if args.raw_dir else official(url)
    a,b=(load_market(m,asof,load) for m in OPEN)
    rows={c:r for c,r in (a|b).items() if c not in (a.keys()&b.keys())}
    prev=json.loads(args.output.read_text()) if args.output.exists() else {}
    if prev.get('schema')==SCHEMA and prev.get('rows')==rows:
        print('Fundamental file unchanged'); return
    if prev.get('asOf','')>asof.isoformat():
        raise ValueError('refusing to replace a newer snapshot')
    out={'schema':SCHEMA,'asOf':asof.isoformat(),'rows':rows}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    tmp=args.output.with_suffix('.tmp')
    tmp.write_text(json.dumps(out,separators=(',',':'),ensure_ascii=False)+'\n')
    tmp.replace(args.output)
    print(f'{len(rows)} official records, Taipei collection {asof}')

if __name__=='__main__': main()
