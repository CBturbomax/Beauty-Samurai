import sys,json; sys.path.insert(0,'scripts'); import update_imports as U
from concurrent.futures import ThreadPoolExecutor
y=sys.argv[1]; ms=[f'{y}{k:02d}' for k in range(1,13) if f'{y}{k:02d}'<='202611']
if y=='2026': print('나옴?',[(m,U.us_out(m)) for m in ('202610','202611','202612')],flush=True)
def one(m):
    try: d=U.us_try(m)
    except Exception as e: print(m,'실패',repr(e),flush=True); return None
    print(m, d and round(sum(sum(v.values()) for v in d.values())/1e6,1), d and round(sum(d.get('KR',{}).values())/1e6,1), flush=True); return d
with ThreadPoolExecutor(2) as ex: r=dict(zip(ms,ex.map(one,ms)))
json.dump({m:d for m,d in r.items() if d},open(f'/tmp/us-{y}.json','w'))
# 2023 다시
