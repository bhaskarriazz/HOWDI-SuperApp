import csv,re
from pathlib import Path
from collections import Counter
root=Path('apps/customer/src/v8/zen')
out=Path('docs/handover/howdi-10x')
atlas={}
with open('docs/atlas/ATLAS-586-STATUS.csv',newline='') as f:
 for r in csv.DictReader(f): atlas[r['Atlas ID']]=(r['Title'],r['Approved proof(s)'])
files=sorted(Path('apps/customer/src').rglob('*.jsx'))
sources={}
entries={}
for f in files:
 text=f.read_text()
 for name in re.findall(r'\b(?:export\s+(?:default\s+)?)?(?:function|const)\s+([A-Z][A-Z0-9]*\d[A-Z0-9]*)\b',text):
  sources.setdefault(name,[]).append(f)
 for m in re.finditer(r'\b(?:go|replace)\s*\(\s*["\']([A-Z][A-Z0-9]+)["\']',text):
  entries.setdefault(m[1],[]).append(f'{f}:{text.count(chr(10),0,m.start())+1}')
def expand(file,symbol):
 text=file.read_text()
 imports={}
 for names,provider in re.findall(r'import\s*\{([^{}]+)\}\s*from\s*["\'](\.[^"\']+)["\']',text,re.S):
  for spec in names.split(','):
   pieces=spec.strip().split(' as ')
   imports[pieces[-1]]=(file.parent/provider,pieces[0])
 found=re.search(r'\bconst\s+'+symbol+r'\s*=\s*\{([^{}]*)\}',text,re.S)
 if not found: raise ValueError((file,symbol))
 for token in found[1].split(','):
  token=token.strip()
  if not token: continue
  if token.startswith('...'):
   yield from expand(*imports[token[3:]])
  elif re.fullmatch(r'[A-Z][A-Z0-9]+',token):
   source=imports.get(token,(file,token))[0]
   yield token, str(source.resolve().relative_to(Path.cwd()))
  else: raise ValueError((file,symbol,token))
rows=[]
for area, label, symbol, rootid in [('home','Home','SCREENS','G01'),('shop','Shop','SCREENS','SH01'),('spark','Spark','SCREENS','SP01'),('move','Move','screens','M01'),('work','Work','SCREENS','W01'),('learn','Learn','screens','L01')]:
 for key,source in dict(expand(root/area/f'Zen{label}.jsx',symbol)).items():
  name,proof=atlas.get(key,(key,'No exact Atlas proof match located'))
  actual=' | '.join(dict.fromkeys(entries.get(key,[])[:5]))
  verified_entry = key == rootid and label != 'Home'
  evidence = 'Returning-guest native entry smoke with synthetic 503 API' if verified_entry else 'Router declaration only'
  classification = 'FRONTEND_ONLY' if verified_entry else 'SOURCE_PRESENT_UNVERIFIED'
  rows.append([label,key,name,source,f'{label} → {rootid}; registered #zen={key}',actual,proof,'Depends on screen; not inferred',classification,evidence])
app=Path('apps/customer/src/App.jsx')
s=app.read_text()
for key in sorted(set(re.findall(r'connectView\s*===\s*"([a-z0-9-]+)"',s))):
 loc=[f'{app}:{s.count(chr(10),0,m.start())+1}' for m in re.finditer(r'connectView\s*===\s*"'+re.escape(key)+'"',s)]
 rows.append(['Connect',f'connect:{key}',key,str(app),f'Connect → {key} state',' | '.join(loc[:5]),'Founder Visual Freeze FV-09 applies to main layout','Depends on view; not inferred','FRONTEND_ONLY' if key == 'dashboard' else 'SOURCE_PRESENT_UNVERIFIED',
  'Returning-guest native entry smoke with synthetic 503 API' if key == 'dashboard' else 'Conditional state from integrated App; reachability unverified'])
rows.extend([
 ['Connect','10X-C01','Post action dialogs','apps/customer/src/v8/connect/PostActions.jsx','Connect → own post → Manage → Edit or Delete','Chromium component fixture','Existing post action sheets','Owner for management','FRONTEND_ONLY','Focus regression verified in fixture; real writes untested'],
 ['Shop','10X-S01','Product variant / validation state','apps/customer/src/v8/zen/shop/ShopBrowse.jsx','Shop → product → Select colour → Add to bag','Chromium component fixture','SH03','Product discovery viewer','FRONTEND_ONLY','Variant and stock rejection fixture'],
 ['Move','10X-M01','Ride destination entry','apps/customer/src/v8/zen/move/RiderScreens.jsx','Move → Ride → Where to? → M02','Chromium component fixture','M01 + M02','Signed-in fixture viewer','FRONTEND_ONLY','Focus and M02 fixture only'],
 ['Work','10X-W01','Unavailable targeted worker','apps/customer/src/v8/zen/work/ZenWorkBook.jsx','Work → targeted worker unavailable → choose alternative','Chromium component fixture','W03','Booking subject to service permissions','FRONTEND_ONLY','Explicit substitute selection fixture only'],
])
with (out/'HOWDI-10X-COMPLETE-SCREEN-REGISTRY.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator='\n');w.writerow(['pillar','screen_id','feature','source','route_or_parent','entry_evidence','design_reference','role','classification','evidence']);w.writerows(rows)
print(dict(Counter(r[0] for r in rows)),len(rows))
