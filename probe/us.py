import sys,json,traceback; sys.path.insert(0,'scripts'); import update_imports as U
raw={}
try: U.us_fetch(raw,False)
except Exception: traceback.print_exc()
U.US_RAW.write_text(json.dumps(raw,separators=(',',':'),sort_keys=True)+'\n')
