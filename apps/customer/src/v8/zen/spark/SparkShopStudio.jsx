import { useEffect, useMemo, useRef, useState } from 'react';
import { ZArea, ZBtn, ZCard, ZField, ZInput, ZNote, ZPage, ZPill, ZPhoto, ZSection } from '../ZenKit.jsx';
import { VendorGate } from '../roles/rolesShared.jsx';
import { moduleSessionReady, sessionRequests } from '../sessionRequest.mjs';
import { buildSparkShopDraft, SPARK_SHOP_MAX_BULK_ITEMS, SPARK_SHOP_MAX_PHOTOS, toVendorProductStudio } from './sparkShopDraft.mjs';
import { clearOtherSparkShopSessions, createSparkShopDraftId, readSparkShopQueue, sparkShopSessionScope, writeSparkShopQueue } from './sparkShopDraftSession.mjs';
import './spark-shop-draft.css';

const CATEGORIES = ['Crochet & Handmade', 'Food & snacks', 'Fashion', 'Home & decor', 'Other'];
const LANGUAGES = [['te', 'Telugu'], ['hi', 'Hindi']];

function emptyProduct() {
  return {
    tempId: createSparkShopDraftId(), status: 'ready', productName: '', description: '', priceRupees: '', stockQuantity: '',
    category: CATEGORIES[0], collection: '', mediaReceipts: [], languageCopy: { te: { title: '', description: '' }, hi: { title: '', description: '' } }, variantMatrix: [],
  };
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read this image.'));
    reader.readAsDataURL(file);
  });
}

function toSparkInput(item) {
  return {
    ...item,
    languageCopy: {
      en: { title: item.productName, description: item.description },
      te: item.languageCopy?.te || {},
      hi: item.languageCopy?.hi || {},
    },
  };
}

function ProductDraft({ item, index, count, busy, onChange, onRemove, onAddVariant, onChangeVariant, onUpload, onReview }) {
  const input = useRef(null);
  const media = item.mediaReceipts || [];
  return <ZCard className="spark-shop-product-card">
    <div className="spark-shop-product-heading">
      <div><ZPill>{count > 1 ? `Catalog draft ${index + 1} of ${count}` : 'Single product draft'}</ZPill><p className="muted">Review this item in your authenticated Product Studio before publishing.</p></div>
      {count > 1 && <button type="button" className="zk-link" onClick={() => onRemove(item.tempId)}>Remove</button>}
    </div>
    <div className="spark-shop-form-grid">
      <ZField label="Product name · English"><ZInput value={item.productName} maxLength={180} onChange={event => onChange(item.tempId, { productName: event.target.value })} placeholder="Enter the product name" /></ZField>
      <ZField label="Category"><select className="zk-input" value={item.category} onChange={event => onChange(item.tempId, { category: event.target.value })}>{CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></ZField>
      <ZField label="Description · English"><ZArea value={item.description} maxLength={4000} onChange={event => onChange(item.tempId, { description: event.target.value })} placeholder="Describe the product" /></ZField>
      <ZField label="Collection · optional"><ZInput value={item.collection} maxLength={120} onChange={event => onChange(item.tempId, { collection: event.target.value })} placeholder="Collection name" /></ZField>
      <ZField label="Price · rupees"><ZInput value={item.priceRupees} inputMode="decimal" onChange={event => onChange(item.tempId, { priceRupees: event.target.value })} placeholder="499.00" /></ZField>
      {!item.variantMatrix?.length && <ZField label="Available stock"><ZInput value={item.stockQuantity} inputMode="numeric" onChange={event => onChange(item.tempId, { stockQuantity: event.target.value })} placeholder="0" /></ZField>}
    </div>

    <ZSection title="Photos uploaded to HOWDI Vendor media">
      <p className="muted">Use JPG, PNG or WEBP under 5 MB each. Up to 12 confirmed photos per product. AI cutout and generated product images are not connected.</p>
      <div className="spark-shop-photo-grid">
        {media.map((photo, photoIndex) => <div key={`${photo.url}-${photoIndex}`}><ZPhoto ratio="1" src={photo.url} label={`Product photo ${photoIndex + 1}`} /><small>Confirmed upload</small></div>)}
        <button type="button" className="spark-shop-upload" disabled={busy || media.length >= SPARK_SHOP_MAX_PHOTOS} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : 'Add photos'}</button>
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="Upload product photos" onChange={event => onUpload(item.tempId, event)} />
    </ZSection>

    <ZSection title="Product variants" action="Add variant" onAction={() => onAddVariant(item)}>
      <p className="muted">Each variant has its own SKU, price and stock. Active variant stock becomes the product’s available stock.</p>
      {item.variantMatrix?.length > 0 ? <div className="spark-shop-variant-list">
        {item.variantMatrix.map((variant, variantIndex) => <div className="spark-shop-variant" key={`${variant.sku}-${variantIndex}`}>
          <ZField label="Colour"><ZInput value={variant.colour} maxLength={120} onChange={event => onChangeVariant(item.tempId, variantIndex, { colour: event.target.value })} placeholder="Colour" /></ZField>
          <ZField label="Size"><ZInput value={variant.size} maxLength={120} onChange={event => onChangeVariant(item.tempId, variantIndex, { size: event.target.value })} placeholder="Size" /></ZField>
          <ZField label="Variant SKU"><ZInput value={variant.sku} maxLength={100} onChange={event => onChangeVariant(item.tempId, variantIndex, { sku: event.target.value.toUpperCase() })} /></ZField>
          <ZField label="Price · rupees"><ZInput value={variant.price} inputMode="decimal" onChange={event => onChangeVariant(item.tempId, variantIndex, { price: event.target.value })} /></ZField>
          <ZField label="Stock"><ZInput value={variant.stock} inputMode="numeric" onChange={event => onChangeVariant(item.tempId, variantIndex, { stock: event.target.value })} /></ZField>
          <button type="button" className="zk-link" onClick={() => onChange(item.tempId, { variantMatrix: item.variantMatrix.filter((_, row) => row !== variantIndex) })}>Remove variant</button>
        </div>)}
      </div> : <p className="spark-shop-empty-variants">No variants added. Enter stock above for this product.</p>}
    </ZSection>

    <ZSection title="Copy for Telugu and Hindi">
      <p className="muted">These are review drafts. The current Shop product API stores the English fields only.</p>
      {LANGUAGES.map(([code, label]) => <div className="spark-shop-language" key={code}>
        <h3>{label}</h3>
        <ZField label={`${label} product name`}><ZInput value={item.languageCopy?.[code]?.title || ''} maxLength={180} onChange={event => onChange(item.tempId, { languageCopy: { ...item.languageCopy, [code]: { ...item.languageCopy?.[code], title: event.target.value } } })} /></ZField>
        <ZField label={`${label} description`}><ZArea value={item.languageCopy?.[code]?.description || ''} maxLength={4000} onChange={event => onChange(item.tempId, { languageCopy: { ...item.languageCopy, [code]: { ...item.languageCopy?.[code], description: event.target.value } } })} /></ZField>
      </div>)}
    </ZSection>
    <ZBtn disabled={busy || item.status !== 'ready'} onClick={() => onReview(item)}>{item.status === 'published' ? 'Published in Shop' : item.status === 'saved_draft' ? 'Saved as Shop draft' : item.status === 'outcome_unknown' ? 'Publish outcome needs checking' : 'Review in Vendor Product Studio'}</ZBtn>
  </ZCard>;
}

function DraftWorkspace({ ctx, go, scope }) {
  const [items, setItems] = useState(() => {
    const queued = readSparkShopQueue(scope);
    return queued.length ? queued : [emptyProduct()];
  });
  const [uploadingId, setUploadingId] = useState('');
  const [error, setError] = useState('');
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    clearOtherSparkShopSessions(scope);
    return () => { live.current = false; };
  }, [scope]);
  const canContinue = () => live.current && moduleSessionReady(ctx) && sparkShopSessionScope(ctx) === scope;
  const updateQueue = (change) => setItems(current => {
    const next = typeof change === 'function' ? change(current) : change;
    writeSparkShopQueue(scope, next);
    return next;
  });
  const updateItem = (id, patch) => updateQueue(current => current.map(item => item.tempId === id ? { ...item, ...patch } : item));
  const updateVariant = (id, index, patch) => updateQueue(current => current.map(item => item.tempId === id ? { ...item, variantMatrix: item.variantMatrix.map((variant, row) => row === index ? { ...variant, ...patch } : variant) } : item));
  const addVariant = (item) => {
    const suffix = item.variantMatrix.length + 1;
    const base = String(item.productName || 'SPARK').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'SPARK';
    updateItem(item.tempId, { stockQuantity: '', variantMatrix: [...item.variantMatrix, { sku: `${base}-V${suffix}`, colour: '', size: '', price: item.priceRupees || '', stock: '0', mrp: item.priceRupees || '', status: 'active' }] });
  };
  const uploadPhotos = async (id, event) => {
    const files = Array.from(event.target.files || []); event.target.value = '';
    if (!files.length || uploadingId) return;
    const item = items.find(row => row.tempId === id);
    if (!item || !canContinue()) return setError('Your sign-in changed. Reopen this screen before uploading photos.');
    if (item.mediaReceipts.length + files.length > SPARK_SHOP_MAX_PHOTOS) return setError('A product can have up to 12 photos.');
    const invalid = files.find(file => !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024);
    if (invalid) return setError('Choose JPG, PNG or WEBP images under 5 MB each.');
    setError(''); setUploadingId(id);
    try {
      for (const file of files) {
        if (!canContinue()) throw new Error('Your session changed. Reopen Spark before uploading another photo.');
        const dataUrl = await readFile(file);
        const result = await ctx.api('/api/vendor/product-media', { method: 'POST', body: { file: { name: file.name, dataUrl } } });
        let receiptUrl;
        try { const parsed = new URL(String(result?.url || '')); if (['http:','https:'].includes(parsed.protocol) && parsed.pathname.includes('/media/vendor-products/') && !parsed.username && !parsed.password) receiptUrl = parsed.href; } catch { /* invalid server receipt */ }
        if (result?.status !== 'success' || !receiptUrl) throw Object.assign(new Error('The Vendor media service did not confirm a product photo. No catalog product was created.'), { confirmedUpload: false });
        updateQueue(current => current.map(row => row.tempId === id ? { ...row, mediaReceipts: [...row.mediaReceipts, { source: 'vendor-product-media', confirmed: true, url: receiptUrl }] } : row));
      }
    } catch (exception) {
      if (live.current) setError(exception?.message || 'Photo upload could not be confirmed. No automatic retry was sent.');
    } finally { if (live.current) setUploadingId(''); }
  };
  const review = (item) => {
    if (!canContinue()) return setError('Your sign-in changed. Reopen Spark before reviewing this draft.');
    try {
      const draft = buildSparkShopDraft(toSparkInput(item));
      const destination = toVendorProductStudio(draft, scope);
      setError('');
      if (typeof ctx.openZen === 'function') ctx.openZen(destination.area, destination.screen, destination.params);
      else if (typeof ctx.openArea === 'function') ctx.openArea(destination.area);
      else setError('Vendor Product Studio is not available from this session. Your draft has not been submitted.');
    } catch (exception) { setError(exception?.message || 'Complete the draft before opening Vendor Product Studio.'); }
  };
  const addProduct = () => {
    if (items.length >= SPARK_SHOP_MAX_BULK_ITEMS) return;
    updateQueue(current => [...current, emptyProduct()]);
    setError('');
  };
  const removeProduct = (id) => {
    updateQueue(current => current.length <= 1 ? current : current.filter(item => item.tempId !== id));
    setError('');
  };
  const openRoles = (screen, params) => {
    if (typeof ctx.openZen === 'function') ctx.openZen('roles', screen, params);
    else ctx.openArea?.('roles');
  };
  return <>
    <ZNote kind="info">Drafts stay in memory for this signed-in session. Photos upload to the existing Vendor media service. Spark does not cut out or generate product images. Shop publishing happens only in Vendor Product Studio after seller review.</ZNote>
    <div className="spark-shop-queue-head"><div><b>{items.length === 1 ? 'Single product review' : `Bulk catalog review · ${items.length} products`}</b><small>1–{SPARK_SHOP_MAX_BULK_ITEMS} independent drafts · no batch publishing</small></div><ZPill>{items.length} / {SPARK_SHOP_MAX_BULK_ITEMS}</ZPill></div>
    {error && <ZNote kind="err" role="alert">{error}</ZNote>}
    {items.map((item, index) => <ProductDraft key={item.tempId} item={item} index={index} count={items.length} busy={uploadingId === item.tempId} onChange={updateItem} onRemove={removeProduct} onAddVariant={addVariant} onChangeVariant={updateVariant} onUpload={uploadPhotos} onReview={review} />)}
    <ZBtn kind="sec" disabled={items.length >= SPARK_SHOP_MAX_BULK_ITEMS || Boolean(uploadingId)} onClick={addProduct}>Add another product draft</ZBtn>
    <ZSection title="Existing Spark destinations">
      <div className="spark-shop-links"><button type="button" className="zk-link" onClick={() => go('SP07')}>News</button><button type="button" className="zk-link" onClick={() => go('SP08')}>Learn & research</button><button type="button" className="zk-link" onClick={() => go('SP09')}>Weather & Kisan</button><button type="button" className="zk-link" onClick={() => go('SP10')}>Utilities</button><button type="button" className="zk-link" onClick={() => openRoles('BZ04')}>Open Product Studio</button></div>
    </ZSection>
  </>;
}

export function SP11({ ctx, go, back }) {
  const scope = sparkShopSessionScope(ctx);
  const scoped = useMemo(() => sessionRequests(ctx), [ctx]);
  const goVendor = (screen, params) => {
    if (typeof ctx.openZen === 'function') ctx.openZen('roles', screen, params);
    else ctx.openArea?.('roles');
  };
  return <ZPage title="Vendor photo studio" kicker="SPARK · SHOP" sub="Prepare product drafts, then review each one in your authenticated Shop studio." onBack={back} className="spark-shop-page">
    <VendorGate ctx={scoped} go={goVendor}>{() => <DraftWorkspace key={scope} ctx={scoped} go={go} scope={scope} />}</VendorGate>
  </ZPage>;
}

export { CATEGORIES as SPARK_SHOP_CATEGORIES };
