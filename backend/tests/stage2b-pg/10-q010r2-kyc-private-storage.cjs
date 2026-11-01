// Q-010-R2 N2 — identity documents (KYC ID photos, live selfies, vendor KYC) are never publicly reachable.
// Part A (any configuration): canary files planted in every private KYC folder must not be reachable through any public
//   route, traversal or encoding trick, signed out or signed in as an ordinary customer.
// Part B (Works V8 preview sandbox only — the routes answer 404 otherwise): a real worker KYC upload is written only into
//   the private folder (owner-only permissions, nothing in the public media folder, no temporary leftovers); only an admin
//   can read it back; replacement removes the superseded file.
const fs=require('node:fs');const path=require('node:path');const crypto=require('node:crypto');
const {pool,api,mkAccount,BASE}=require('./lib.cjs');
let pass=0,fail=0,skipped=0;
const t=(name,cond,extra)=>{if(cond){pass++;console.log('ok  ',name);}else{fail++;console.log('FAIL',name,extra===undefined?'':JSON.stringify(extra).slice(0,300));}};
const BACKEND=path.join(__dirname,'../..');
const DATA=path.join(BACKEND,'data');
const PRIVATE_DIRS={'v8-private':path.join(DATA,'v8-private'),'vendor_kyc_private':path.join(DATA,'vendor_kyc_private'),'worker_applications':path.join(BACKEND,'private_uploads','worker_applications')};
const PUBLIC_MEDIA=path.join(DATA,'v8');
// smallest valid PNG (1x1)
const PNG=Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082','hex');
const pngUrl=(salt)=>'data:image/png;base64,'+Buffer.concat([PNG,Buffer.from(salt||'')]).toString('base64');
async function raw(method,p,{token,admin}={}){
  const h={};if(token)h.authorization='Bearer '+token;if(admin)h['x-howdi-admin-token']=admin;
  const r=await fetch(BASE+p,{method,headers:h,redirect:'manual'});const buf=Buffer.from(await r.arrayBuffer());return {status:r.status,buf};
}
const listing=(d)=>{try{return fs.readdirSync(d).sort();}catch{return [];}};

(async()=>{
  const customer=await mkAccount('Q010KycCustomer');
  // ---------- Part A: public reachability of planted canaries ----------
  const marker=crypto.randomBytes(12).toString('hex');
  const canaries={};
  for(const [label,dir] of Object.entries(PRIVATE_DIRS)){
    fs.mkdirSync(dir,{recursive:true});
    const name=(label==='v8-private'?crypto.randomBytes(16).toString('hex'):`canary_${crypto.randomBytes(6).toString('hex')}`)+'.png';
    fs.writeFileSync(path.join(dir,name),Buffer.concat([PNG,Buffer.from('KYC-CANARY-'+marker)]),{mode:0o600});
    canaries[label]=name;
  }
  for(const [label,name] of Object.entries(canaries)){
    const probes=[
      `/api/v8/media/${name}`,`/api/v8/media/../${label}/${name}`,`/api/v8/media/..%2f${label}%2f${name}`,`/api/v8/media/..%2F..%2Fdata%2F${label}%2F${name}`,
      `/data/${label}/${name}`,`/${label}/${name}`,`/backend/data/${label}/${name}`,`/private_uploads/worker_applications/${name}`,
      `/media/vendor-products/x/${name}`,`/media/vendor-products/..%2f..%2f${label}/${name}`,`/media/vendor-products/..%2F..%2F${label}%2F${name}`,
      `/media/vendor-products/${encodeURIComponent('../../'+label)}/${name}`,`/media/vibes/x/${name}`,`/media/vibes/..%2f..%2f${label}/${name}`,
      `/media/vibes/${encodeURIComponent('../'+label)}/${name}`,`/media/${label}/${name}`,`/uploads/${name}`,`/static/${name}`,
    ];
    let leaks=[];
    for(const p of probes){
      for(const who of [{},{token:customer.token}]){
        const r=await raw('GET',p,who);
        if(r.status===200||r.buf.includes(Buffer.from('KYC-CANARY-'+marker)))leaks.push(`${p} ${who.token?'customer':'anon'} ${r.status}`);
      }
    }
    t(`A: ${label} canary is not reachable through ${probes.length} public/traversal URLs (anonymous or customer)`,leaks.length===0,leaks);
  }

  // ---------- Part B: Works V8 KYC upload (preview sandbox only) ----------
  const applicant=await mkAccount('Q010KycApplicant');
  const handle='q010kyc_'+crypto.randomBytes(3).toString('hex');
  const probe=await api('GET','/api/v8/works/application',{token:applicant.token});
  if(probe.status===404){
    skipped++;console.log('SKIP Part B: Works V8 preview is disabled on this database (404 WORKS_PREVIEW_DISABLED) — run with HOWDI_WORKS_PREVIEW=1 HOWDI_PREVIEW_SANDBOX=1 on a *_preview database');
  }else{
    await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`,[applicant.id,handle]);
    const pubBefore=listing(PUBLIC_MEDIA),privBefore=listing(PRIVATE_DIRS['v8-private']);
    t('B: anonymous upload is refused (401)',(await api('POST','/api/v8/works/application/document',{body:{kind:'id',imageData:pngUrl('anon')}})).status===401);
    const up=await api('POST','/api/v8/works/application/document',{token:applicant.token,body:{kind:'id',imageData:pngUrl('first')}});
    t('B: applicant uploads an ID photo (200, existing onboarding unchanged)',up.status===200&&up.json&&up.json.application&&up.json.application.has_id_photo===true,up);
    t('B: the response carries no stored file name or path',!/[0-9a-f]{32}\.(png|jpg|webp)|v8-private|kyc_document_file/.test(up.text),up.text);
    const row=(await pool.query(`SELECT a.kyc_document_file FROM works_worker_applications a WHERE a.user_id=$1 ORDER BY id DESC LIMIT 1`,[applicant.id])).rows[0];
    const file=row&&row.kyc_document_file;
    const privAfter=listing(PRIVATE_DIRS['v8-private']);
    t('B: nothing was written to the public media folder',JSON.stringify(listing(PUBLIC_MEDIA))===JSON.stringify(pubBefore),{before:pubBefore.length,after:listing(PUBLIC_MEDIA).length});
    t('B: exactly the stored file was added to the private folder, no temporary leftovers',privAfter.filter(x=>!privBefore.includes(x)).join()===file&&!privAfter.some(x=>x.endsWith('.tmp')),privAfter.filter(x=>!privBefore.includes(x)));
    const mode=fs.statSync(path.join(PRIVATE_DIRS['v8-private'],file)).mode&0o777;
    t('B: the identity document is owner-only (0600)',mode===0o600,mode.toString(8));
    const app=(await api('GET','/api/v8/works/application',{token:applicant.token})).json.application;
    const wap=app&&app.public_key;
    t('B: the application has an opaque public key',/^WAP-[0-9A-F]{12}$/.test(String(wap||'')),app);
    const docPath=`/api/admin/v8/works/applications/${wap}/document/id`;
    const anon=await raw('GET',docPath);
    t('B: anonymous cannot read the document (401/403)',[401,403].includes(anon.status),anon.status);
    t('B: an ordinary customer cannot read the document (401/403)',[401,403].includes((await raw('GET',docPath,{token:customer.token})).status));
    t('B: the applicant cannot read it through the admin route (401/403)',[401,403].includes((await raw('GET',docPath,{token:applicant.token})).status));
    t('B: refused reads leave no document-view audit entry',(await pool.query(`SELECT COUNT(*)::int n FROM howdi_admin_security_audit WHERE action='V8_WORKER_APP_DOCUMENT_VIEW' AND metadata->>'application'=$1`,[wap])).rows[0].n===0);
    t('B: a customer bearer token sent as an admin token is refused',[401,403].includes((await raw('GET',docPath,{admin:customer.token})).status));
    t(`B: the stored file is not public at /api/v8/media/${'<file>'}`,(await raw('GET',`/api/v8/media/${file}`)).status!==200);
    // positive control: an authenticated admin still reads it (only when shared admin sign-in is configured for the test)
    const al=process.env.ADMIN_USERNAME&&process.env.ADMIN_PASSWORD?await api('POST','/api/admin/login',{body:{username:process.env.ADMIN_USERNAME,password:process.env.ADMIN_PASSWORD}}):null;
    const adminTok=al&&al.json&&(al.json.token||al.json.data&&al.json.data.token);
    if(adminTok){
      const r=await raw('GET',docPath,{admin:adminTok});
      t('B: an authenticated admin can still read the document (onboarding review intact)',r.status===200&&r.buf.subarray(0,8).equals(PNG.subarray(0,8)),r.status);
      const aud=(await pool.query(`SELECT username,action,metadata FROM howdi_admin_security_audit WHERE action='V8_WORKER_APP_DOCUMENT_VIEW' AND metadata->>'application'=$1`,[wap])).rows;
      t('B: the admin document read is audited (who, which application, which document)',aud.length===1&&String(aud[0].username).startsWith(`admin:${process.env.ADMIN_USERNAME}#`)&&aud[0].metadata.document==='id',aud);
      t('B: the audit entry holds no file name, path or document bytes',!/[0-9a-f]{32}\.(png|jpg|webp)|v8-private|base64/.test(JSON.stringify(aud)),aud);
    }else{skipped++;console.log('SKIP B admin positive control: shared admin sign-in not configured',al&&al.status);}
    // replacement cleanup
    const up2=await api('POST','/api/v8/works/application/document',{token:applicant.token,body:{kind:'id',imageData:pngUrl('second')}});
    const file2=(await pool.query(`SELECT kyc_document_file FROM works_worker_applications WHERE user_id=$1 ORDER BY id DESC LIMIT 1`,[applicant.id])).rows[0].kyc_document_file;
    await new Promise(r=>setTimeout(r,300));
    t('B: replacing the ID photo removes the superseded file',up2.status===200&&file2!==file&&!fs.existsSync(path.join(PRIVATE_DIRS['v8-private'],file))&&fs.existsSync(path.join(PRIVATE_DIRS['v8-private'],file2)));
    const bad=await api('POST','/api/v8/works/application/document',{token:applicant.token,body:{kind:'id',imageData:'data:image/png;base64,'+Buffer.from('not a png').toString('base64')}});
    t('B: a mismatched file is refused (400) and leaves nothing behind',bad.status===400&&JSON.stringify(listing(PRIVATE_DIRS['v8-private']).filter(x=>x.endsWith('.tmp')))==='[]',bad.status);
  }
  for(const [label,name] of Object.entries(canaries)){try{fs.unlinkSync(path.join(PRIVATE_DIRS[label],name));}catch{}}
  console.log(`q010r2-kyc-private-storage: ${pass} passed, ${fail} failed${skipped?`, ${skipped} skipped`:''}`);
  await pool.end();
  process.exit(fail?1:0);
})().catch(async e=>{console.log('CRASH',e&&e.stack||e);try{await pool.end();}catch{};process.exit(1);});
