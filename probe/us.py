import sys,io,zipfile,urllib.request; sys.path.insert(0,'scripts'); import update_imports as U
for m in ('201701','201702','201703','202112','202609','202610'):
    try:
        with urllib.request.urlopen(urllib.request.Request(U.us_url(m),headers={'User-Agent':U.UA}),timeout=300) as r: b=r.read()
        z=zipfile.ZipFile(io.BytesIO(b)); print('==',m,len(b)); 
        for i in z.infolist(): print('  ',i.filename,i.file_size)
        for n in z.namelist():
            if 'DETL' in n.upper():
                with z.open(n) as f: L=[f.readline() for _ in range(2)]; print('  ',n,L[0][:60],L[1][:60])
    except Exception as e: print(m,'ERR',repr(e))
