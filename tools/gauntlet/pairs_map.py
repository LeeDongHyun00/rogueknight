# usage: python3 tools/gauntlet/pairs_map.py <key.json> <verdicts.txt>
# verdicts.txt lines "NN_view: X|Y|tie". Prints which side (C=candidate, B=best) won each decided pair.
import json,sys
k=json.load(open(sys.argv[1]))['pairs']
v=dict(l.split(': ',1) for l in open(sys.argv[2]).read().split('\n') if ': ' in l)
print(' '.join(p[3:]+(':C' if m[v[p].split()[0]]=='A' else ':B') for p,m in sorted(k.items()) if p in v and not v[p].startswith('tie')))
