import json,sys,re
key=json.load(open(sys.argv[1])); txt=open(sys.argv[2]).read()
a=b=t=0
for k,m in key['pairs'].items():
    r=re.search(re.escape(k)+r':\s*(X|Y|tie)',txt)
    if not r: print('missing',k); continue
    v=r.group(1)
    if v=='tie': t+=1
    elif m[v]=='A': a+=1
    else: b+=1
print(f'candidate(A)={a} best(B)={b} tie={t}')
