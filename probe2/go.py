import sys,json,gzip,time; sys.path.insert(0,'scripts'); import update_imports as U
t=time.time(); k=sys.argv[1]
r=(U.eu_fetch() if k=='eu' else U.uk_fetch()); print(round(time.time()-t),'초')
if k=='uk':
    a=U.fx(sorted(r)); r=(r,a)
gzip.open(f'/tmp/{k}.json.gz','wt').write(json.dumps(r))
