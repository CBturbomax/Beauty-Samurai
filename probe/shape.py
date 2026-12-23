import sys,json,traceback,collections; sys.path.insert(0,'scripts'); import update_imports as U
_g=U.get
U.get=lambda u,timeout=0,tries=0,head=False:(print('GET',u[:200],flush=True),_g(u,60,1,head))[1]
def t(n,f):
    if n!=' '.join(sys.argv[1:]): return
    print('==',n)
    try: print(f())
    except Exception: traceback.print_exc()
t('fx',lambda:U.fx(['201701','202610']))
t('stamp',U.eu_stamp)
def fr():
    r=U.comext('M.FR..3304.1.VALUE_IN_EUROS','202609'); print(r[0])
    return sorted(((x['TIME_PERIOD'],x['partner'],x['OBS_VALUE']) for x in r if len(x['partner'])!=2 or x['partner'][0] in 'QX' or x['partner'] in('GB','KR','EU','DE')))
t('FR',fr)
t('fx',lambda:U.fx(['201701','202610']))
t('XI',lambda:sorted({(x['partner'],x['TIME_PERIOD'],x['OBS_VALUE']) for x in U.comext('M.IE..3304.1.VALUE_IN_EUROS','202012','202101') if x['partner'][0] in 'XQGE'}))
def big():
    r=U.comext(f"M.DE..3304+{'+'.join(U.HS6)}.1.VALUE_IN_EUROS",'202301','202512'); return len(r),r[0],r[-1]
t('big',big)
def big1():
    r=U.comext(f"M.DE..3304+{'+'.join(U.HS6)}.1.VALUE_IN_EUROS",'202501','202512'); return len(r),r[0],r[-1]
t('big1',big1)
t('uklatest',U.uk_latest)
t('commodity',lambda:U.odata(U.q("Commodity?$filter=Hs4Code eq '3304'")))
def oct():
    r=U.odata(U.q("OTS?$filter=MonthId eq 202610 and (FlowTypeId eq 1 or FlowTypeId eq 3) and Commodity/Hs4Code eq '3304'"))
    return len(r),r[0],collections.Counter((x['FlowTypeId'],x['CommodityId'],x['SuppressionIndex']) for x in r),sum(x['Value'] for x in r),sum(x['Value'] for x in r if x['CountryId']==728)
t('ukoct',oct)
