import csv,re,os,glob,collections,json
R='/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int'
OUT='/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/inventory'
L=list(csv.DictReader(open(R+'/docs/consolidation/04-visual-acceptance-ledger.csv')))
A=list(csv.DictReader(open(R+'/docs/atlas/ATLAS-586-STATUS.csv')))
D=list(csv.DictReader(open(R+'/docs/consolidation/02-master-dependency-register.csv')))
ST='Status (refreshed 2026-10-21 @851eb35)'
# corpora
tests={}
for p in glob.glob(R+'/backend/tests/**/*.*',recursive=True)+glob.glob(R+'/apps/*/tests/**/*.*',recursive=True):
    if 'node_modules' in p or not p.endswith(('.cjs','.mjs','.js')): continue
    rel=os.path.relpath(p,R)
    m=re.match(r'backend/tests/([^/]+)/',rel)
    suite=m.group(1) if m else (os.path.basename(p) if rel.startswith('backend') else rel.replace('apps/customer/tests/','customer:').replace('apps/admin/tests/','admin:'))
    tests.setdefault(suite,'');tests[suite]+=open(p,errors='ignore').read()
back=''
for p in [R+'/backend/server.js']+glob.glob(R+'/backend/**/*.cjs',recursive=True):
    if 'node_modules' in p or '/tests/' in p: continue
    back+=open(p,errors='ignore').read()
def routes(ds):
    out=[]
    for m in re.finditer(r'(/api/[A-Za-z0-9_\-/:.]+)',ds or ''):
        r=m.group(1).rstrip('/.'); out.append(r)
    return list(dict.fromkeys(out))
def rbase(r): return re.split(r'/:',r)[0]
def route_exists(r):
    b=rbase(r)
    if b in back: return True
    segs=[x for x in r.split('/') if x and not x.startswith(':')]
    pre='/'+'/'.join(segs[:3]) if segs[1]=='v8' else '/'+'/'.join(segs[:2])
    if pre not in back: return False
    last=segs[-1]
    if re.search(r'/'+re.escape(last)+r'(?![A-Za-z0-9_-])',back): return True
    return re.search(r"(['\"/]"+re.escape(last)+r"['\"]|[{,\s]"+re.escape(last)+r"\s*:)",back) is not None
def test_hits(ids,rts):
    h=set()
    for s,t in tests.items():
        for i in ids:
            if len(i)>=3 and re.search(r'(?<![A-Za-z0-9])'+re.escape(i)+r'(?![A-Za-z0-9])',t): h.add(s)
        for r in rts:
            b=rbase(r)
            if len(b)>=14 and b in t: h.add(s)
    return sorted(h)
dep_by=collections.defaultdict(set)
def depmatch(sid,mod):
    out=[]
    for d in D:
        sc=d['screens']
        for tok in re.split(r'[,;/ ]+',sc):
            tok=tok.strip()
            if not tok: continue
            if '–' in tok:
                a,b=tok.split('–',1); pa=re.match(r'([A-Z]+)(\d+)',a); pb=re.match(r'([A-Z]+)?(\d+)',b)
                sm=re.match(r'([A-Z]+)(\d+)$',sid)
                if pa and pb and sm and sm.group(1)==pa.group(1) and int(pa.group(2))<=int(sm.group(2))<=int(pb.group(2)): out.append(d['id'])
            elif tok.endswith('*'):
                if re.match(re.escape(tok[:-1])+r'\d',sid): out.append(d['id'])
            elif tok==sid: out.append(d['id'])
    return sorted(set(out))
lid={r['screen_id']:r for r in L}
rows={}
collisions=[];dups=[]
for r in L:
    sid=r['screen_id']
    rows[sid]=dict(canonical_id=sid,source_ids=['ledger:'+sid],module=r['module'],title=r['title'],ledger=r,atlas=[])
# atlas merge
for a in A:
    aid=a['Atlas ID'];n=aid.replace('-','')
    proofs=[p for p in re.findall(r'[A-Z]{1,4}\d{1,3}[A-Z]?\d?',a['Approved proof(s)']) if p in lid]
    if n in rows:
        rows[n]['atlas'].append(a);rows[n]['source_ids'].append('atlas:'+aid)
        if proofs and n not in proofs: collisions.append((aid,f'Atlas id normalises to ledger {n} ("{lid[n]["title"]}") but cites approved proof {"+".join(proofs)}'))
        continue
    if len(proofs)==1:
        t=proofs[0]; rows[t]['atlas'].append(a); rows[t]['source_ids'].append('atlas:'+aid)
        continue
    # title match
    nt=re.sub(r'[^a-z0-9]','',a['Title'].lower())
    tm=[s for s,r in lid.items() if re.sub(r'[^a-z0-9]','',r['title'].lower())==nt]
    if len(tm)==1 and not proofs:
        rows[tm[0]]['atlas'].append(a); rows[tm[0]]['source_ids'].append('atlas:'+aid); continue
    rows[aid]=dict(canonical_id=aid,source_ids=['atlas:'+aid]+['proof:'+p for p in proofs],module=a['Atlas module'],title=a['Title'],ledger=None,atlas=[a])
for k,v in rows.items():
    if len(v['atlas'])>1: dups.append((k,[x['Atlas ID'] for x in v['atlas']]))
for a in A:
    if 'COLLISION' in a[ST]: collisions.append((a['Atlas ID'],f'Atlas: {a[ST]} (proof {a["Approved proof(s)"]})'))
# role
def role(mod,sid,title):
    t=(mod+' '+sid+' '+title).lower()
    if re.match(r'^(ADM|ARV|AD\d|AJ\d|ADMIN|SEC|FIN|CFG|LAD|SPD)',sid) or 'admin console' in t: return 'staff/admin'
    if re.match(r'^(VEN|BZ|STR|POS|GRO|CRM|WBD|WEB)',sid) or 'vendor' in t or 'seller' in t: return 'vendor/seller'
    if re.match(r'^(WRK|TA\d)',sid) or 'worker' in t: return 'worker'
    if re.match(r'^(TCH|EDU|STU|INS|CA\d|SC\d)',sid) or mod in('School','Learn') or 'teacher' in t: return 'teacher/learner'
    if re.match(r'^(RID|R\d)',sid) or 'driver' in t or 'rider' in t: return 'driver/rider'
    if mod.startswith('Org') or re.match(r'^(ORG|OAD|HRM|EMP|HOT|MED|ENR)',sid): return 'org roles'
    return 'customer'
BLOCK_APPROVAL=re.compile(r'^(H\d|P\d|B\d|PAY|MED|WEB|WBD|FIN)')
def classify(v):
    l=v['ledger'];a=v['atlas'][0] if v['atlas'] else None;sid=v['canonical_id'];mod=v['module'];notes=[]
    # design
    if l:
        pb=l['proof_basis']
        design='founder-approved frame' if pb.startswith('Approved Zen') else 'approved by global authorisation'
        if pb.startswith('Approved frame or proposal') and a and a['Approved proof(s)']!='none': design='founder-approved frame'
    else:
        s=a[ST]
        if 'MISSING SOURCE' in s: design='no source'
        elif 'COLLISION' in s: design='proposal pending founder'
        elif 'APPROVED BUT' in s: design='founder-approved frame'
        else: design='approved by global authorisation'
    files=[];rts=[];
    if l:
        for f in re.split(r'[;,]\s*',l['file']):
            f=f.strip()
            if not f: continue
            ok=os.path.exists(R+'/apps/customer/src/'+f) or os.path.exists(R+'/'+f)
            files.append(f+('' if ok else ' [MISSING]'))
            if not ok: notes.append('ledger file missing in worktree: '+f)
        rts=routes(l['data_source'])
    miss=[r for r in rts if not route_exists(r)]
    if miss: notes.append('route not found in backend source: '+'; '.join(miss))
    ids=[sid]+[x['Atlas ID'] for x in v['atlas']]
    th=test_hits(ids,rts)
    blocker=depmatch(sid,mod)
    acc=l['acceptance_status'] if l else ''
    if not l:
        s=a[ST]
        status='NOT BUILT'
        if 'MISSING SOURCE' in s: notes.append('Atlas: blocked by missing source evidence')
        if 'COLLISION' in s: notes.append('Atlas ID collision')
        if 'DECISION' in s: notes.append('Atlas: founder decision (adopt closest proof or NEW) — '+a['Blocking issue'])
        if s.startswith('IMPLEMENTED'): status='IMPLEMENTED-UNVERIFIED'; notes.append('Atlas says implemented but no ledger row/file mapped')
    elif acc.startswith('Not applicable'):
        status='NOT BUILT'; notes.append('honest unavailable-state frame only')
    elif acc.startswith('Preview only'):
        status='PREVIEW-ONLY'
    elif 'partial' in acc:
        status='PARTIAL'
    else:
        status='SCREEN-SPECIFIC TEST REFERENCE PRESENT' if (th and rts and not miss) else 'IMPLEMENTED-UNVERIFIED'
        if not rts: notes.append('no backend route listed')
    if status in('NOT BUILT','PREVIEW-ONLY','PARTIAL'):
        if re.match(r'^(SP0|SPK)',sid): status='BLOCKED-PROVIDER'; notes.append('Spark live AI provider-blocked (mock gateway only)')
        elif BLOCK_APPROVAL.match(sid) or mod in('Org-Pharmacy','Org-Website') or 'DEP-072' in blocker or 'DEP-070' in blocker or 'DEP-069' in blocker or ('DEP-020' in blocker and mod!='Learn'): status='BLOCKED-APPROVAL'
        elif mod=='Work' or sid.startswith(('W','TA','WRK')) and 'DEP-055' in blocker: status='HELD'; notes.append('Batch 27 Work lifecycle held')
    if l and l['unavailable_interactions'] and 'payments' in l['unavailable_interactions'] and status.startswith('IMPL'): notes.append('money actions inactive (HPay blocked)')
    vis='none'  # no pixel comparison exists per Atlas reconciliation (0 pixel-verified)
    return design,status,files,rts,th,blocker,vis,notes
out=[]
for k,v in rows.items():
    d,s,f,r,t,b,vi,n=classify(v)
    out.append(dict(canonical_id=k,source_ids=' | '.join(v['source_ids']),module=v['module'],role=role(v['module'],k,v['title']),title=v['title'],design_approval=d,implementation_status=s,source_files='; '.join(f),backend_routes='; '.join(r),tests='; '.join(t) or 'none',visual_comparison=vi,dependency='; '.join(b),notes=' / '.join(n)))
# Auth rows
auth=[('01','Logo animation','INT-001|ledger:INT001'),('02','Onboarding 1','INT-002|ledger:INT002'),('03','Onboarding 2','INT-003|ledger:INT003'),('04','Onboarding 3','INT-004|ledger:INT004'),('05','Sign in / welcome back','INT-005|GID-001|GID-002'),('06','Create account / Google / OTP','GID-003|GID-005'),('07','Enter OTP (4 digits)','GID-003|GID-004'),('08','Set password','GID-007'),('09','Choose handle','GID-009'),('10','Location & role','GID-012|GID-016'),('11','Interests (light/dark)','INT-007|GID-011'),('12','Home','INT-008')]
for n,t,src in auth:
    note='Implemented locally in 8477124 (+OTP-4 71ba884/a8909c5); founder visual review and independent security review pending; not complete.'
    if n in('02','03','04'): note+=' Art cropped from founder board — original artwork needed.'
    if n=='06': note+=' Google/WhatsApp labelled not connected.'
    if n=='07': note+=' Used on code-login path only: server OTP codes exist only for existing accounts.'
    tst='customer:auth-v2/onboarding-journey.browser.mjs'+('; otp4-pg; otp4-unit.test.cjs; sr04-pg' if n in('06','07') else '')
    out.append(dict(canonical_id='AUTH-'+n,source_ids='founder board 23 Oct step '+n+' | related Atlas: '+src.replace('|',', '),module='Auth',role='customer',title=t,design_approval='founder-approved frame',implementation_status='PARTIAL' if n in('02','03','04','06') else 'IMPLEMENTED-UNVERIFIED',source_files='apps/customer/src/components/HowdiAuthV2.jsx; HowdiOnboardingV2.jsx; HowdiAuthPortal.jsx',backend_routes='/api/auth/login; /api/auth/otp/*' if n in('05','06','07','08') else '',tests=tst,visual_comparison='none',dependency='DEP-001; DEP-010' if n in('05','06','07','08') else '',notes=note))
# Admin app
adm=[('boost','Boost approvals','BoostApprovals.jsx','adm-services-pg; admin-ui-pg'),('campaigns','Campaigns','Campaigns.jsx','adm-services-pg; admin-ui-pg'),('subscriptions','Subscriptions','Subscriptions.jsx','adm-services-pg; admin-ui-pg'),('disputes','Disputes (AJ01-AJ07 journey; money HOLD)','Disputes.jsx','admin-ui-pg'),('roles','Role verification','RoleVerification.jsx','adm-routes-pg; admin-ui-pg'),('safety','SmartView safety','SmartViewSafety.jsx','adm-services-pg; admin-ui-pg'),('overview','Dashboard','Dashboard.jsx','admin-ui-pg'),('staff','Staff roles','StaffRoles.jsx','adm-staff-pg; adm-authz-pg'),('support','Support access','SupportAccess.jsx','adm-support-access-pg'),('more','More admin (not-in-release stubs)','MoreAdmin.jsx','none'),('signin','Admin sign-in / activate','../SignIn.jsx','adm-staff-pg; adm-recovery-pg')]
for k,t,f,ts in adm:
    p=R+'/apps/admin/src/screens/'+f
    ex=os.path.exists(os.path.normpath(p))
    hits=[s for s in ts.split('; ') if s in tests] if ts!='none' else []
    st='NOT BUILT' if not ex else ('PREVIEW-ONLY' if k=='more' else ('PARTIAL' if k=='disputes' else ('SCREEN-SPECIFIC TEST REFERENCE PRESENT' if hits else 'IMPLEMENTED-UNVERIFIED')))
    out.append(dict(canonical_id='ADMAPP-'+k,source_ids='apps/admin route #'+k,module='Admin app',role='staff/admin',title=t,design_approval='approved by global authorisation',implementation_status=st,source_files='apps/admin/src/screens/'+f,backend_routes='/api/admin/* (see backend admin modules)',tests='; '.join(hits) or 'none',visual_comparison='none',dependency='DEP-068; DEP-033',notes=('money operations disabled (HOLD)' if k=='disputes' else '')+(' Atlas AD01-AD06/AJ01-AJ07 approved proofs; AJ04 (ARV-011) not implemented per Atlas' if k in('disputes','overview') else '')))
for i in range(1,7): out.append(dict(canonical_id=f'AD0{i}',source_ids=f'proof:AD0{i} (Atlas reconciliation)',module='Admin app',role='staff/admin',title=f'Admin approved proof AD0{i}',design_approval='founder-approved frame',implementation_status='NOT BUILT',source_files='',backend_routes='',tests='none',visual_comparison='none',dependency='DEP-068',notes='Atlas reconciliation lists as approved & missing; per-screen PDF list (ADMIN-VISUAL-002) missing; admin app has partial equivalents (styles reference AD03/AD04)'))
for i in range(1,8): out.append(dict(canonical_id=f'AJ0{i}',source_ids=f'proof:AJ0{i}'+(' | atlas:ARV-011' if i==4 else ''),module='Admin app',role='staff/admin',title=f'Admin dispute journey AJ0{i}',design_approval='founder-approved frame',implementation_status='PARTIAL' if i in(1,7) else 'NOT BUILT',source_files='apps/admin/src/screens/Disputes.jsx' if i in(1,7) else '',backend_routes='',tests='none',visual_comparison='none',dependency='DEP-068; DEP-072 (money HOLD)',notes='Disputes.jsx references AJ01/AJ07 only'))
# role journeys
J=[('customer','Sign-up → Home → Connect/Shop/Move/Work/Learn','AUTH-*, G*, C*, SH*, M*, W*, L*','IMPLEMENTED-UNVERIFIED','v8-customer-pg; customer-ui-pg; customer:auth-v2'),('vendor/seller','Vendor register → catalogue → orders','VEN*, BZ*, STR*, POS*','PARTIAL','vendor-register-phone-binding.test.cjs; shop-s2-pg'),('worker','Worker onboarding → booking → reschedule W11','WRK*, W*, TA01','PARTIAL','worker-pg; worker-payload-privacy-pg.test.cjs'),('teacher/learner','Teacher course / learner passport / School portals','TCH*, L*, EDU*, CA*, SC*','PARTIAL','learn-passport-pg; school-pg; learn-e2e'),('driver/rider','Driver onboarding → rides → earnings','RID*, R*, M*','PARTIAL','rides-driver-pg; move-admin-rides-pg'),('org roles','Org setup → members → branches → ops','ORG*, OAD*, HRM*, EMP*, HOT*','PARTIAL','org-pg'),('staff/admin','Staff activate → RBAC → queues → audit','ADMAPP-*, AD*, AJ*, ADM*','PARTIAL','adm-*-pg; admin-ui-pg; admin-moderation-pg')]
for r_,t,ids,st,ts in J:
    out.append(dict(canonical_id='JOURNEY-'+r_.split('/')[0].upper(),source_ids='derived from source+docs',module='Journey',role=r_,title=t,design_approval='approved by global authorisation',implementation_status=st,source_files='',backend_routes='',tests=ts,visual_comparison='none',dependency='',notes='screens: '+ids+'; no single end-to-end acceptance test for the whole journey'))
cols=list(out[0].keys())
with open(OUT+'/inventory.csv','w',newline='') as fh:
    w=csv.DictWriter(fh,cols);w.writeheader();w.writerows(out)
json.dump(dict(collisions=collisions,dups=dups),open(OUT+'/_dedup.json','w'),indent=1)
print(len(out),len(collisions),len(dups))
print(collections.Counter(o['implementation_status'] for o in out))
