import io,re,zipfile,sys
sys.path.insert(0,'scripts')
import update_imports_origin as u
z=zipfile.ZipFile(io.BytesIO(u.get(u.fr_recent()[1])))
for n in z.namelist():
    if n.endswith('LISEZ-MOI.txt'): print(z.read(n).decode('utf-8-sig','replace'))
