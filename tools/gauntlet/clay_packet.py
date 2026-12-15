# Blind multi-candidate clay packet: labels shuffled independently per view.
# usage: python3 tools/gauntlet/clay_packet.py <renders-root> <packet-out> <key.json> <concept-image> CAND [CAND ...]
#   <renders-root>/<CAND>/<view>.png from blender/boss_v2/clay_render.py
import sys,os,random,shutil,json
root,P,keyf,concept,*cands=sys.argv[1:]
views=['01_front','02_three_quarter','03_side_back','04_helm_close','05_chest_pauldron','06_material_close','07_feather_close','08_game_distance','09_death_magpie']
os.makedirs(f'{P}/target_look',exist_ok=True); shutil.copy(concept,f'{P}/target_look/concept_01'+os.path.splitext(concept)[1])
key={}
for v in views:
    cs=[c for c in cands if os.path.exists(f'{root}/{c}/{v}.png')]; random.shuffle(cs)
    key[v]=dict(zip('PQRSTU',cs)); os.makedirs(f'{P}/views/{v}',exist_ok=True)
    for l,c in key[v].items(): shutil.copy(f'{root}/{c}/{v}.png',f'{P}/views/{v}/{l}.png')
json.dump({'views':key},open(keyf,'w'),indent=1)
