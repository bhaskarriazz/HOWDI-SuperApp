// Seller setup uses existing authenticated Vendor APIs. No dispatch, KYC document
// collection, payout or self-verification is introduced by these forms.
import {useState} from 'react';
import {ZCard,ZField,ZInput,ZArea,ZBtn,ZNote,ZPill,ZRadio,ZToggle,ZCheck,useDirtyGuard} from '../ZenKit.jsx';
import {S,useLoad,useVendorProducts,VendorGate,Loading,ErrorBox} from '../roles/rolesShared.jsx';
export function BZ13({ctx,go,back}) {
 return <S id="BZ13" title="Seller profile" onBack={back}><VendorGate ctx={ctx} go={go}>{()=> <Profile ctx={ctx}/>}</VendorGate></S>;
}
function Profile({ctx}) {
 const r=useLoad(ctx,'/api/vendor/business-profile',d=>d.vendor),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(null);
 useDirtyGuard(draft !== null);
 if(r.loading)return <Loading/>;if(r.err)return <ErrorBox msg={r.err} onRetry={r.reload}/>;
 const v=r.data || {},f=draft || Object.fromEntries(['businessName','ownerName','category','description','address','city','state','pincode','serviceArea','gstin'].map(k=>[k,v[k] || '']));
 const save=async()=>{
  if(busy)return;if(!f.businessName.trim() || !f.ownerName.trim() || !f.city.trim())return setMessage({bad:true,text:'Business name, owner name and city are required.'});
  if(f.gstin && !/^[A-Z0-9]{15}$/.test(f.gstin.toUpperCase().replace(/\s/g,'')))return setMessage({bad:true,text:'GSTIN must contain 15 letters and numbers.'});
  if(f.pincode && !/^\d{6}$/.test(f.pincode))return setMessage({bad:true,text:'Enter a six-digit pincode.'});
  setBusy(true);setMessage(null);
  try{const d=await ctx.api('/api/vendor/business-profile',{method:'PUT',body:f});if(!d.vendor)throw Error('The saved profile was not confirmed.');setDraft(null);r.reload();setMessage({text:'Seller profile saved.'});}catch(e){setMessage({bad:true,text:e.message || 'Could not save your profile. Try again.'});}finally{setBusy(false);}
 };
 const fields=[['businessName','Business name'],['ownerName','Owner name'],['category','Category'],['description','Description'],['address','Pickup address'],['city','City'],['state','State'],['pincode','Pincode'],['serviceArea','Service area'],['gstin','GSTIN (optional)']];
 return <><ZNote kind="info">Seller setup — uses your existing HOWDI seller account. Verification is decided by HOWDI; saving this form does not approve your shop.</ZNote>
 <ZPill>{`Verification: ${v.kycStatus || 'not submitted'}`}</ZPill>
 <ZCard><div style={{display:'grid',gap:14}}>{fields.map(([key,label])=>{const Input=key==='description'?ZArea:ZInput;return <ZField key={key} label={label}><Input aria-label={label} value={f[key]} disabled={busy} maxLength={key==='description'?500:220} onChange={e=>setDraft({...f,[key]:e.target.value})}/></ZField>})}</div></ZCard>
 {message&&<ZNote kind={message.bad?'err':'info'}>{message.text}</ZNote>}<ZBtn disabled={busy} onClick={save}>{busy?'Saving…':'Save seller profile'}</ZBtn>
 <p className="muted">KYC document submission requires the approved private document and verification workflow. No document or bank detail is collected here.</p></>;
}
export function BZ14({ctx,go,back}) {
 return <S id="BZ14" title="Delivery settings" onBack={back}><VendorGate ctx={ctx} go={go}>{()=> <Delivery ctx={ctx}/>}</VendorGate></S>;
}
function Delivery({ctx}) {
 const products=useVendorProducts(ctx);
 const r=useLoad(ctx,'/api/vendor/delivery-preferences',d=>d.preferences),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(null);
 useDirtyGuard(draft !== null);
 if(r.loading)return <Loading/>;if(r.err)return <ErrorBox msg={r.err} onRetry={r.reload}/>;
 const p=r.data || {},f=draft || {defaultDeliveryMethod:p.default_delivery_method || 'ask_each_order',applyScope:p.apply_scope || 'all_products',selectedProductIds:p.selected_product_ids || [],allowOrderOverride:p.allow_order_override!==false,pickupReady:p.pickup_ready===true};
 const save=async()=>{if(busy)return;if(f.applyScope==='selected_products' && !f.selectedProductIds.length)return setMessage({bad:true,text:'Choose at least one product, or apply this preference to all products.'});setBusy(true);setMessage(null);try{const d=await ctx.api('/api/vendor/delivery-preferences',{method:'PUT',body:f});if(!d.preferences)throw Error('Delivery settings were not confirmed.');setDraft(null);r.reload();setMessage({text:'Delivery settings saved. No shipment was created.'});}catch(e){setMessage({bad:true,text:e.message || 'Could not save delivery settings.'});}finally{setBusy(false);}};
 return <><ZNote kind="info">Setup only — saving a preference does not book a courier or dispatch an order. Existing shipment evidence rules still apply.</ZNote>
 <ZCard><ZRadio value={f.defaultDeliveryMethod} onChange={v=>!busy&&setDraft({...f,defaultDeliveryMethod:v})} items={[["ask_each_order","Choose for each order"],["own_delivery","Own delivery"],["howdi_delivery","HOWDI delivery preference (provider activation pending)"]]} />
 <ZRadio value={f.applyScope} onChange={v=>!busy&&setDraft({...f,applyScope:v})} items={[["all_products","Apply to all products"],["selected_products","Only selected products"]]}/>
 {f.applyScope==='selected_products' && (products.loading?<Loading/>:products.err?<ErrorBox msg={products.err} onRetry={products.reload}/>:<div style={{display:'grid',gap:10}}>{(products.data || []).map(product=><ZCheck key={product.id} checked={f.selectedProductIds.map(String).includes(String(product.id))} onChange={selected=>!busy&&setDraft({...f,selectedProductIds:selected?[...f.selectedProductIds.filter(id=>String(id)!==String(product.id)),product.id]:f.selectedProductIds.filter(id=>String(id)!==String(product.id))})}>{product.name}</ZCheck>)}{!products.data?.length&&<p>No products are available. Add a product or choose all products.</p>}</div>)}
 <ZToggle label="Allow per-order delivery choice" on={f.allowOrderOverride} onChange={v=>!busy&&setDraft({...f,allowOrderOverride:v})}/>
 <ZToggle label="Pickup address ready" on={f.pickupReady} onChange={v=>!busy&&setDraft({...f,pickupReady:v})}/></ZCard>
 {message&&<ZNote kind={message.bad?'err':'info'}>{message.text}</ZNote>}<ZBtn disabled={busy} onClick={save}>{busy?'Saving…':'Save delivery settings'}</ZBtn></>;
}
