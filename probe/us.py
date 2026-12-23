import sys,io,zipfile,urllib.request,time; sys.path.insert(0,'scripts'); import update_imports as U
m=sys.argv[1]; t=time.time()
try:
    r=urllib.request.urlopen(urllib.request.Request(U.us_url(m),headers={'User-Agent':U.UA}),timeout=30); print(m,r.status,r.headers.get('Content-Length'),r.headers.get('Content-Type'),flush=True)
    b=b''
    while time.time()-t<120:
        x=r.read(1<<20)
        if not x: break
        b+=x
    print(len(b),round(time.time()-t),'초',flush=True)
    z=zipfile.ZipFile(io.BytesIO(b))
    for i in z.infolist(): print('  ',i.filename,i.file_size)
    for n in z.namelist():
        if 'DETL' in n.upper():
            with z.open(n) as f: L=[f.readline() for _ in range(2)]; print('  ',n,L[0][:60],L[1][:60])
except Exception as e: print(m,'ERR',repr(e),round(time.time()-t))
