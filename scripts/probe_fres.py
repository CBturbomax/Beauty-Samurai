import urllib.request, re, io, zipfile, html, traceback
from collections import defaultdict
UA='Mozilla/5.0 (compatible; beauty-samurai-bot/1.0)'
def get(u):
    r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':UA}),timeout=90); return r.read()
def show(name,b,pat,n=8):
    z=zipfile.ZipFile(io.BytesIO(b))
    for i in z.infolist():
        print('  ',name,i.filename,i.file_size)
        if i.filename.lower().endswith(('.pdf','.xls','.xlsx','.doc')): continue
        k=0
        with z.open(i) as f:
            for j,l in enumerate(f):
                l=l.decode('latin1').rstrip()
                if j<3: print('     ',repr(l[:200]))
                if re.search(pat,l):
                    k+=1
                    if k<=n: print('     *',repr(l[:200]))
def step(f):
    try: f()
    except Exception as e: print('실패',f.__name__,repr(e)); traceback.print_exc()
def fr():
    base='https://www.douane.gouv.fr/la-douane/opendata?f%5B0%5D=categorie_opendata_facet%3A'
    L=set()
    for c,n in ((459,1),(460,10)):
        for p in range(n):
            t=get(f'{base}{c}&page={p}').decode('utf8','replace')
            L|=set(re.findall(r'href="([^"]+\.zip)"',t))
    L=sorted(html.unescape(x) for x in L if 'import' in x.lower())
    print(len(L),*L,sep='\n  ')
    u=[x for x in L if 'stat-national' in x][-1]
    if u.startswith('/'): u='https://www.douane.gouv.fr'+u
    show('FR13',get(u),r'3304.{0,12}KR')
def es():
    b='https://sede.agenciatributaria.gob.es'
    for y in (2026,2025,2018):
        p='/Sede/estadisticas/estadisticas-comercio-exterior/'+{2018:'serie-resumenes-mensuales/2018-resumenes-mensuales.html'}.get(y,f'{y}-resumenes.html')
        t=get(b+p).decode('utf8','replace')
        H=sorted(set(re.findall(r'href="([^"]+)"',t)))
        H=[h for h in H if 'resum' in h.lower()]
        print(y,*H,sep='\n  ')
    u=b+'/static_files/Sede/Tema/Aduanas/Comercio_exterior/resumenes_mens/2026/enero/be26en39.zip'
    show('ES',get(u),r'3304',6)
step(fr); step(es)
