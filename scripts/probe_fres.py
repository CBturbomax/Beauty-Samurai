import json,subprocess,sys,copy
P='data/imports-origin.json';full=json.load(open(P))
print('--- 새 달 없음');subprocess.run([sys.executable,'-u','scripts/update_imports_origin.py'],check=True)
assert json.load(open(P))==full
o=copy.deepcopy(full);o['meta']['months'].pop();o['meta']['latest']={'FR':'202609','ES':'202609'}
for v in o['importers'].values():
    for e in v['cats'].values():
        for k in e:e[k].pop()
json.dump(o,open(P,'w'))
print('--- 새 달이 나온 척');subprocess.run([sys.executable,'-u','scripts/update_imports_origin.py'],check=True)
n=json.load(open(P));print('전부 받은 것과 같은가:',n==full,n['meta'])
subprocess.run([sys.executable,'scripts/validate-update.py'],check=True)
