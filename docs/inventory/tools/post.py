import csv,collections,json
P='/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/inventory/'
o=list(csv.DictReader(open(P+'inventory.csv')))
BAD={'shop-s2-pg':'crashes on duplicate username in shared DB','shop-s3-closure-pg':'crashes on duplicate username in shared DB','learn-passport-pg':'runner missing env','admin-moderation-pg':'intermittent race','customer:howdi-auth.browser.mjs':'waits for removed [data-howdi-home]'}
import os,re
OD='/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int/backend/tests/org-pg/'
of=os.listdir(OD) if os.path.isdir(OD) else []
KW={'Org-Hospitality':'hospitality','Org-POS':'pos','Org-Sales':'crm','Org-HR':'hr','Org-Employee':'hr','Org-Grocery':'grocery','Org-Store':'store|inventory|ops','Org-Pharmacy':'pharmacy','Org-Website':'web','Org-Admin':'admin|member|branch','Events':'event','Community':'community'}
for r in o:
    k=KW.get(r['module'])
    if k:
        hits=[f for f in of if re.search(k,f)]
        if hits:
            ex=[t for t in r['tests'].split('; ') if t and t!='none']
            r['tests']='; '.join(ex+['org-pg/'+h for h in hits])
            if r['implementation_status']=='IMPLEMENTED-UNVERIFIED' and r['backend_routes'] and 'route not found' not in r['notes']:
                r['implementation_status']='SCREEN-SPECIFIC TEST REFERENCE PRESENT'; r['notes']+=' / test reference only from a module-level org-pg suite (file-name match), not screen-specific'
for r in o:
    ts=[t for t in r['tests'].split('; ') if t and t!='none']
    bad=[t for t in ts if t in BAD]
    if bad: r['notes']=(r['notes']+' / ' if r['notes'] else '')+'known-failing suite: '+', '.join(f'{b} ({BAD[b]})' for b in bad)
    if r['implementation_status']=='SCREEN-SPECIFIC TEST REFERENCE PRESENT' and ts and all(t in BAD for t in ts):
        r['implementation_status']='IMPLEMENTED-UNVERIFIED'
    if r['canonical_id'] in('INT001','INT002','INT003','INT004'):
        r['notes']+=' / DUPLICATE of AUTH-0'+r['canonical_id'][-1]+' (founder 23 Oct board); ledger preview row superseded by 8477124'
    if r['canonical_id'] in ('C04','JV02','JV03','JV05','SH03','SH04'):
        r['notes']+=' / CB-01 delivered locally (f87b083..163043f); independent acceptance pending'
    if r['module']=='Connect': r['notes']+=' / open defect: Connect heading overlap at 1440px'
with open(P+'inventory.csv','w',newline='') as fh:
    w=csv.DictWriter(fh,list(o[0].keys()));w.writeheader();w.writerows(o)
S=['NOT BUILT','PARTIAL','PREVIEW-ONLY','IMPLEMENTED-UNVERIFIED','SCREEN-SPECIFIC TEST REFERENCE PRESENT','BLOCKED-APPROVAL','BLOCKED-PROVIDER','HELD']
mods=sorted(set(r['module'] for r in o))
c=collections.Counter((r['module'],r['implementation_status']) for r in o)
lines=['| Module | '+' | '.join(S)+' | Total |','|'+'---|'*(len(S)+2)]
for m in mods: lines.append(f'| {m} | '+' | '.join(str(c[(m,s)] or '') for s in S)+f' | {sum(c[(m,s)] for s in S)} |')
tot=collections.Counter(r['implementation_status'] for r in o)
lines.append('| **All** | '+' | '.join(f'**{tot[s]}**' for s in S)+f' | **{len(o)}** |')
rc=collections.Counter((r['role'],r['implementation_status']) for r in o)
roles=sorted(set(r['role'] for r in o))
rl=['| Role | '+' | '.join(S)+' | Total |','|'+'---|'*(len(S)+2)]
for m in roles: rl.append(f'| {m} | '+' | '.join(str(rc[(m,s)] or '') for s in S)+f' | {sum(rc[(m,s)] for s in S)} |')
dc=collections.Counter((r['design_approval'],r['implementation_status']) for r in o)
dd=json.load(open(P+'_dedup.json'))
gap=[r for r in o if r['design_approval'] in('founder-approved frame','approved by global authorisation') and r['implementation_status'] in('NOT BUILT','PARTIAL','IMPLEMENTED-UNVERIFIED','PREVIEW-ONLY')]
open(P+'_tables.json','w').write(json.dumps(dict(mod='\n'.join(lines),role='\n'.join(rl),dc={f'{a} / {b}':v for (a,b),v in dc.items()},tot=tot,dd=dd)))
fa=[r for r in gap if r['design_approval']=='founder-approved frame']
gl=[r for r in gap if r['design_approval']!='founder-approved frame']
def L(rs): 
    g=collections.defaultdict(list)
    for r in rs: g[(r['implementation_status'],r['module'])].append(r['canonical_id'])
    return '\n'.join(f'- **{s} · {m}** ({len(v)}): '+', '.join(v) for (s,m),v in sorted(g.items()))
open(P+'_gaps.md','w').write('### Founder-approved frames\n'+L(fa)+'\n\n### Approved by global authorisation (no individual frame)\n'+L(gl)+'\n')
print(tot, len(gap),len(fa))
print(dc)
