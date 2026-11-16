#!/usr/bin/env python3
"""Reconcile historical feature references without equating file existence with acceptance."""
import csv, hashlib, json, pathlib, re, subprocess, collections, functools, posixpath
ROOT=pathlib.Path(__file__).resolve().parents[2]
BASE='b49550a6fe965563a451495fc8c1faaca713dfb1'
OUT=ROOT/'docs/handover/cw2-wave2'
def text(ref): return subprocess.check_output(['git','show',f'{BASE}:{ref}'],cwd=ROOT,text=True)
files=subprocess.check_output(['git','ls-tree','-r','--name-only',BASE],cwd=ROOT,text=True).splitlines()
known=set(files)
registry=list(csv.DictReader(text('docs/handover/HOWDI-MASTER-SCREEN-REGISTRY.csv').splitlines()))
inventory={x['canonical_id']:x for x in csv.DictReader(text('docs/inventory/HOWDI-INVENTORY.csv').splitlines())}
assert len(registry)==758 and len({(x['record_type'],x['id']) for x in registry})==758
source={p:text(p) for p in files if p.startswith('apps/') and '/src/' in p and p.endswith(('.jsx','.js','.mjs'))}
backend={p:text(p) for p in files if p.startswith('backend/') and '/tests/' not in p and p.endswith(('.cjs','.js'))}
def resolve(ref):
 ref=ref.strip().replace('\\','/')
 if not ref:return []
 if '/apps/' in ref:ref='apps/'+ref.split('/apps/',1)[1]
 ref=posixpath.normpath(re.sub(r' \([^)]*\)$','',ref))
 return [p for p in files if p==ref or p.endswith('/'+ref)]
anchors_by_id=collections.defaultdict(list)
identifiers={r['id'] for r in registry}
for p,s in source.items():
 for m in re.finditer(r'(?:function\s+|(?:const|let)\s+)([A-Za-z][A-Za-z0-9_]*)\b|\bid=["\']([A-Za-z][A-Za-z0-9_-]*)["\']',s):
  ident=m.group(1) or m.group(2)
  if ident in identifiers:anchors_by_id[ident].append(f'{p}:{s[:m.start()].count(chr(10))+1}')
@functools.lru_cache(None)
def route_evidence(route):
 for p,s in backend.items():
  i=s.find(route)
  if i>=0:return f'{route} @ {p}:{s[:i].count(chr(10))+1}'
 return ''
rows=[]
for r in registry:
 old=inventory.get(r['id'],{}) if r['record_type']=='REGISTER' else {}
 refs=[x.strip() for x in old.get('source_files','').split(';') if x.strip()]
 if r['record_type']=='UNREGISTERED_CODE':
  refs=re.findall(r'(?:/[^\s;]+)?/apps/[^\s;]+',r['source_evidence'])
 resolved=sorted({p for ref in refs for p in resolve(ref)})
 # Only explicit screen declarations / JSX identifiers count as current feature anchors.
 anchors=anchors_by_id[r['id']]
 routes=[x.strip() for x in old.get('backend_routes','').split(';') if x.strip()]
 route_hits=[hit for route in routes if (hit:=route_evidence(route))]
 missing=[ref for ref in refs if not resolve(ref)]
 if anchors:state='SCREEN_ANCHOR_PRESENT'
 elif resolved:state='MAPPED_FILE_PRESENT_FEATURE_UNVERIFIED'
 elif refs:state='HISTORICAL_SOURCE_REFERENCE_MISSING'
 else:state='NO_CURRENT_SOURCE_LINK'
 action='Reuse linked source; verify the feature, do not rebuild from the stale status.' if resolved or anchors else 'Locate approved equivalent/owner before implementation; no-source-link is not proof code is absent.'
 if r['record_type']=='UNREGISTERED_CODE': action='Disposition required: shared/legacy file presence does not prove this historical feature exists.'
 rows.append({'record_type':r['record_type'],'id':r['id'],'module':r['module'],'role':r['role'],'feature':r['title'],'historical_status':r['implementation_status'],'historical_runtime_evidence':r['runtime_verified'],'design_approval_historical':r['design_approval'],'canonical_sha':BASE,'source_reconciliation':state,'current_files':'; '.join(resolved),'screen_anchors':'; '.join(anchors),'missing_historical_paths':'; '.join(missing),'historical_api_contracts':'; '.join(routes),'literal_route_references_only':'; '.join(route_hits),'listed_tests_historical':r['tests_listed'],'current_authenticated_runtime':'NOT_RUN','current_hosted_verification':'NOT_RUN','historical_blocker':r['blocker'],'next_action':action})
OUT.mkdir(parents=True,exist_ok=True)
with (OUT/'source-to-runtime.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=rows[0],lineterminator="\n");w.writeheader();w.writerows(rows)
summary={'canonical_sha':BASE,'registry_sha256':hashlib.sha256(subprocess.check_output(['git','show',f'{BASE}:docs/handover/HOWDI-MASTER-SCREEN-REGISTRY.csv'],cwd=ROOT)).hexdigest(),'rows':len(rows),'record_types':dict(collections.Counter(x['record_type'] for x in rows)),'source_reconciliation':dict(collections.Counter(x['source_reconciliation'] for x in rows)),'current_runtime_verified':0,'current_hosted_verified':0,'limitations':['Mapped files and explicit screen anchors are source evidence, not complete feature behavior.','Literal API references do not prove route dispatch, authorization, schema readiness or reachability.','Historical approvals/status/runtime evidence are retained as historical, never promoted to current acceptance.','No-current-source-link does not mean genuinely missing; approval/equivalent-source reconciliation is required before rebuilding.','Registry does not include all later delivered features; current Wave2 receipts are separately recorded in README.']}
(OUT/'registry-summary.json').write_text(json.dumps(summary,indent=2)+'\n')
print(json.dumps(summary,indent=2))
