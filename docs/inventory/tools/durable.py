# Adds approved_proof, owner, blocker, next_action, batch; downgrades module-level-only verification. Input inventory.csv -> HOWDI-INVENTORY.csv
import csv, collections, sys
rows = list(csv.DictReader(open('inventory.csv')))
B = {'Auth':1,'GID':1,'INT':1,'Home':2,'Connect':2,'CON':2,'Shop':2,'SHP':2,'Move':2,'RID':2,'Work':2,'WBD':2,'Account':2,'Journey':2,'VEN':2,
     'Admin app':3,'ADM':3,'ARV':3,'SEC':3,'FIN':3,'School':4,'Learn':4,'EDU':4,'INS':4,'TCH':4,'LAD':4}
def batch(m):
    if m in B: return B[m]
    if m.startswith('Org-') or m in ('ORG','RSP'): return 5
    if m in ('Events','Community','Sports','Studio','Family','Life','LIF','Spark','SPK'): return 6
    return 7
out=[]
for r in rows:
    st=r['implementation_status']; notes=r['notes']
    if st=='SCREEN-SPECIFIC TEST REFERENCE PRESENT' and 'module-level' in notes.lower():
        st='IMPLEMENTED-UNVERIFIED'; notes += ' | 23 Oct: downgraded — module-level suite is not per-screen verification'
    b=batch(r['module'])
    if st=='BLOCKED-APPROVAL': owner,blk,nxt='Founder','Approval-blocked feature (money/publishing/pharmacy/minors/deletion/paid provider)','Not activatable until founder decision; keep honest unavailable state'
    elif st=='HELD': owner,blk,nxt='Founder','Held batch (e.g. Batch 27) or pending founder decision','Wait for founder release'
    elif st=='BLOCKED-PROVIDER': owner,blk,nxt='Founder','External provider not connected','Keep mock/not-connected state; provider activation needs founder approval'
    elif st=='SCREEN-SPECIFIC TEST REFERENCE PRESENT': owner,blk,nxt='Claude Main','', 'Execute the referenced tests in the acceptance regression; independent review; founder visual acceptance where pending'
    elif st=='IMPLEMENTED-UNVERIFIED': owner,blk,nxt='Claude Main', r['dependency'] or '', f'Batch {b}: add a screen-specific test and visual comparison'
    elif st=='PARTIAL': owner,blk,nxt='Claude Main', r['dependency'] or '', f'Batch {b}: complete functionality, then test and compare'
    elif st=='PREVIEW-ONLY': owner,blk,nxt='Claude Main', r['dependency'] or 'Backend not built', f'Batch {b}: connect real backend or keep labelled preview'
    else: owner,blk,nxt='Claude Main', r['dependency'] or ('No source proof' if r['design_approval']=='no source' else ''), f'Batch {b}: build from approved proof' if r['design_approval']!='no source' else 'Founder to supply proof (do not invent)'
    proof = r['design_approval'] + ' [' + r['source_ids'] + ']'
    o=dict(r); o.update(implementation_status=st, notes=notes, approved_proof=proof, owner=owner, blocker=blk, next_action=nxt, batch=b)
    out.append(o)
cols=['canonical_id','source_ids','module','role','title','approved_proof','design_approval','implementation_status','source_files','backend_routes','tests','visual_comparison','owner','blocker','next_action','batch','dependency','notes']
w=csv.DictWriter(open('HOWDI-INVENTORY.csv','w',newline=''),fieldnames=cols,extrasaction='ignore'); w.writeheader(); w.writerows(out)
c=collections.Counter(o['implementation_status'] for o in out); print(dict(c)); print(collections.Counter(o['batch'] for o in out if o['implementation_status'] not in ('SCREEN-SPECIFIC TEST REFERENCE PRESENT','BLOCKED-APPROVAL','HELD','BLOCKED-PROVIDER')))
