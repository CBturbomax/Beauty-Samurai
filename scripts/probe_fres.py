import sys,re,io,zipfile
from collections import defaultdict,Counter
sys.path.insert(0,'scripts')
import update_imports_origin as u
def lines(m,page):
    for z in u.links(page):
        if re.search(r'39\.+zip$',z,re.I):
            f=zipfile.ZipFile(io.BytesIO(u.get(z))); print(m,z,f.namelist())
            return [l.split() for n in f.namelist()[:1] for l in f.read(n).decode('latin1').splitlines()]
P=u.es_pages(['2025'])
T={}
for m in ('202509','202510','202511'):
    L=[c for c in lines(m,P[m]) if len(c)==10]
    k=Counter((c[2],c[3]) for c in L)
    print(m,'줄',len(L),'같은 나라·품목이 두 번 이상',sum(v>1 for v in k.values()),'류 전체 수입',sum(int(c[5]) for c in L)/1e11)
    t=defaultdict(float)
    for c in L:
        if c[3][:4]=='3304': t[c[2]]+=int(c[5])/1e8
    T[m]=t
    for c in L:
        if c[3][:4]=='3304' and c[2] in('KR','FR'): print('   ',c[2:7])
for p in sorted(T['202510'],key=T['202510'].get,reverse=True)[:15]: print(p,*[round(T[m][p],1) for m in T])
