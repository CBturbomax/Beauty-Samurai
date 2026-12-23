import sys,re
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'scripts')
import update_imports_origin as u
P=u.es_pages([str(y) for y in range(2017,2027)])
print(len(P),min(P),max(P))
def f(a):
    m,p=a
    try: return m,[x.rsplit('/',1)[-1] for x in u.links(p) if re.search(r'\.(zip|rar|7z|txt)$',x,re.I)],p
    except Exception as e: return m,repr(e),p
with ThreadPoolExecutor(6) as ex:
    for m,z,p in ex.map(f,sorted(P.items())):
        if not (len(z)==3 and sum(bool(re.search('39.zip$',x,re.I)) for x in z)==1): print(m,z,p)
# 2
# 3
