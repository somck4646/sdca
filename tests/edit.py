# usage: python3 tests/edit.py <json file with [[old,new],...]>  -- each old must occur exactly once in index.html
import json,sys,os
p=os.path.join(os.path.dirname(__file__),'..','index.html')
s=open(p,encoding='utf-8').read()
for old,new in json.load(open(sys.argv[1],encoding='utf-8')):
    c=s.count(old)
    if c!=1: sys.exit('count=%d for: %s'%(c,old[:120]))
    s=s.replace(old,new)
open(p,'w',encoding='utf-8').write(s); print('ok')
