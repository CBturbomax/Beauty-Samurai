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
t('XI',lambda:[(x['TIME_PERIOD'],x['partner'],x['OBS_VALUE']) for x in U.comext('M.IE.GB+XI+XU.3304.1.VALUE_IN_EUROS','202011','202103')])
t('EU27',lambda:[(x['TIME_PERIOD'],x['partner'],x['OBS_VALUE']) for x in U.comext('M.EU27_2020..3304.1.VALUE_IN_EUROS','202610') if len(x['partner'])>2 or x['partner'] in('KR','DE','GB')])
t('uk latest',U.uk_latest)
t('commodity',lambda:U.odata(U.q("Commodity?$filter=Hs4Code eq '3304'")))
t('country',lambda:[(x['CountryId'],x.get('CountryCodeAlpha'),x['CountryName']) for x in U.odata('Country')][:400])
t('uk oct',lambda:collections.Counter((x['FlowTypeId'],x['CommodityId'],x['SuppressionIndex']) for x in U.odata(U.q("OTS?$filter=MonthId eq 202610 and (FlowTypeId eq 1 or FlowTypeId eq 3) and Commodity/Hs4Code eq '3304'"))))
