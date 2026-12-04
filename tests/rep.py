import os,sys
P=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html')
_s=[open(P,encoding='utf-8').read()]
def rep(old,new,count=1):
    c=_s[0].count(old)
    if c!=count: sys.exit('count=%d (want %d) for: %r'%(c,count,old[:160]))
    _s[0]=_s[0].replace(old,new)
def save(): open(P,'w',encoding='utf-8').write(_s[0]); print('saved')
