import { useEffect, useMemo, useRef, useState } from 'react';
import { ZArea, ZBtn, ZCard, ZField, ZInput, ZNote, ZPage, ZPill, ZSection, ZSheet } from '../ZenKit.jsx';
import { VendorGate } from '../roles/rolesShared.jsx';
import { moduleSessionReady, sessionRequests } from '../sessionRequest.mjs';
import { buildSparkShopDraft, SPARK_SHOP_MAX_BULK_ITEMS, SPARK_SHOP_MAX_PHOTOS, toVendorProductStudio } from './sparkShopDraft.mjs';
import { clearOtherSparkShopSessions, createSparkShopDraftId, readSparkShopQueue, sparkShopSessionScope, writeSparkShopQueue } from './sparkShopDraftSession.mjs';
import { editSparkProductPhoto, uploadVendorProductMedia, validateSparkProductPhoto } from './sparkShopPhotoEditing.mjs';
import './spark-shop-draft.css';

const CATEGORIES = ['Crochet & Handmade', 'Food & snacks', 'Fashion', 'Home & decor', 'Other'];
const LANGUAGES = [['te', 'Telugu'], ['hi', 'Hindi']];
const DEFAULT_EDIT = Object.freeze({ rotation: 0, crop: 'original', zoom: 1, offsetX: 0, offsetY: 0 });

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
  return { ...item, languageCopy: { en: { title: item.productName, description: item.description }, te: item.languageCopy?.te || {}, hi: item.languageCopy?.hi || {} } };
}

function PhotoEditor({ photo, onApply, onClose, createObjectUrl }) {
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_EDIT, ...(photo.settings || {}) }));
  const [savedSettings] = useState(() => ({ ...DEFAULT_EDIT, ...(photo.settings || {}) }));
  const [history, setHistory] = useState([]);
  const [previewUrl, setPreviewUrl] = useState(photo.previewUrl || photo.originalUrl);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(settings) !== JSON.stringify(savedSettings);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => { document.body.style.overflow = previousOverflow; document.body.style.overscrollBehavior = previousOverscroll; };
  }, []);

  useEffect(() => {
    let current = true;
    let nextUrl = '';
    if (!dirty) {
      setPreviewUrl(photo.previewUrl || photo.originalUrl);
      return undefined;
    }
    setWorking(true); setError('');
    editSparkProductPhoto(photo.originalFile, settings).then(file => {
      nextUrl = createObjectUrl(file);
      if (current) setPreviewUrl(nextUrl);
    }).catch(exception => { if (current) setError(exception?.message || 'This photo could not be edited.'); })
      .finally(() => { if (current) setWorking(false); });
    return () => { current = false; };
  }, [photo.originalFile, photo.previewUrl, photo.originalUrl, settings, dirty, createObjectUrl]);

  const update = patch => { setHistory(rows => [...rows, settings].slice(-30)); setSettings(value => ({ ...value, ...patch })); };
  const undo = () => {
    if (!history.length || working) return;
    setSettings(history[history.length - 1]); setHistory(rows => rows.slice(0, -1));
  };
  const reset = () => { if (!working) { setHistory(rows => [...rows, settings].slice(-30)); setSettings({ ...DEFAULT_EDIT }); } };
  const requestClose = () => {
    if (discardPrompt) { setDiscardPrompt(false); return; }
    if (dirty || working) { setDiscardPrompt(true); return; }
    onClose();
  };
  const discard = () => { setDiscardPrompt(false); onClose(); };
  const apply = async () => {
    if (working) return;
    setWorking(true); setError('');
    try {
      if (!dirty) { onApply({ file: photo.file, previewUrl: photo.previewUrl, settings }); return; }
      const file = await editSparkProductPhoto(photo.originalFile, settings);
      onApply({ file, previewUrl: createObjectUrl(file), settings });
    } catch (exception) { setError(exception?.message || 'The edited photo could not be prepared.'); }
    finally { setWorking(false); }
  };
  const shownUrl = compareOriginal ? photo.originalUrl : previewUrl;
  return <ZSheet title="Edit photo" sub="Adjust the crop and orientation before uploading to your Vendor media." onClose={requestClose}>
    <div className="spark-photo-editor" aria-busy={working}>
      <div className="spark-photo-editor-canvas" aria-label="Photo preview">
        <img src={shownUrl} alt={compareOriginal ? 'Original photo' : 'Edited photo preview'} />
        <span className="spark-photo-compare-badge">{compareOriginal ? 'Original' : dirty ? 'Edited preview' : 'Original photo'}</span>
      </div>
      <div className="spark-photo-editor-tools">
        <section className="spark-editor-tool-group" aria-label="Crop shape">
          <b>Crop</b>
          <div className="spark-editor-choice-row" role="group" aria-label="Photo crop shape">
            {[["original", "Original"], ["square", "Square"], ["landscape", "4:3"], ["wide", "16:9"]].map(([value, label]) => <button key={value} type="button" className={settings.crop === value ? 'selected' : ''} aria-pressed={settings.crop === value} onClick={() => update({ crop: value })}>{label}</button>)}
          </div>
          <label className="spark-editor-slider">Zoom <output>{Number(settings.zoom).toFixed(1)}×</output><input aria-label="Photo zoom" type="range" min="1" max="2" step="0.1" value={settings.zoom} onChange={event => update({ zoom: Number(event.target.value) })} /></label>
          <div className="spark-editor-position" role="group" aria-label="Photo position">
            <button type="button" aria-label="Move photo up" onClick={() => update({ offsetY: Math.max(-1, settings.offsetY - .2) })}>↑</button>
            <button type="button" aria-label="Move photo left" onClick={() => update({ offsetX: Math.max(-1, settings.offsetX - .2) })}>←</button>
            <button type="button" aria-label="Center photo" onClick={() => update({ offsetX: 0, offsetY: 0 })}>Center</button>
            <button type="button" aria-label="Move photo right" onClick={() => update({ offsetX: Math.min(1, settings.offsetX + .2) })}>→</button>
            <button type="button" aria-label="Move photo down" onClick={() => update({ offsetY: Math.min(1, settings.offsetY + .2) })}>↓</button>
          </div>
        </section>
        <section className="spark-editor-tool-group" aria-label="Photo actions">
          <b>Adjust</b>
          <div className="spark-editor-action-row">
            <button type="button" disabled={working} onClick={() => update({ rotation: (settings.rotation + 270) % 360 })}>Rotate left</button>
            <button type="button" disabled={working} onClick={() => update({ rotation: (settings.rotation + 90) % 360 })}>Rotate right</button>
            <button type="button" disabled={!history.length || working} onClick={undo}>Undo</button>
            <button type="button" disabled={working} onClick={reset}>Reset</button>
          </div>
          <button type="button" className="spark-editor-compare" aria-pressed={compareOriginal} onClick={() => setCompareOriginal(value => !value)}>{compareOriginal ? 'Show edited preview' : 'Compare original'}</button>
        </section>
      </div>
      {error && <p className="spark-editor-error" role="alert">{error}</p>}
      {discardPrompt && <section className="spark-editor-discard" role="alertdialog" aria-labelledby="spark-discard-title" aria-describedby="spark-discard-description">
        <h3 id="spark-discard-title">Discard photo edits?</h3><p id="spark-discard-description">Your original photo remains available. These unsaved crop and rotation changes will be cleared.</p>
        <div><button type="button" onClick={() => setDiscardPrompt(false)}>Keep editing</button><button type="button" onClick={discard}>Discard edits</button></div>
      </section>}
      <footer className="spark-photo-editor-footer">
        <button type="button" className="spark-editor-cancel" onClick={requestClose}>Cancel</button>
        <button type="button" className="spark-editor-apply" disabled={working || Boolean(error)} onClick={apply}>{working ? 'Preparing photo…' : 'Apply'}</button>
      </footer>
    </div>
  </ZSheet>;
}

function DraftWorkspace({ ctx, go, scope }) {
  const [items, setItems] = useState(() => {
    const queued = readSparkShopQueue(scope);
    return queued.length ? queued : [emptyProduct()];
  });
  const [activeId, setActiveId] = useState(() => readSparkShopQueue(scope)[0]?.tempId || '');
  const [stagedByProduct, setStagedByProduct] = useState({});
  const [editorOpen, setEditorOpen] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [uploadState, setUploadState] = useState({ status: 'idle', progress: null, loaded: 0, total: 0, message: '' });
  const [error, setError] = useState('');
  const live = useRef(true);
  const uploadController = useRef(null);
  const uploadBusy = useRef(false);
  const objectUrls = useRef(new Set());
  const createObjectUrl = useMemo(() => file => {
    const url = URL.createObjectURL(file); objectUrls.current.add(url); return url;
  }, []);
  useEffect(() => {
    live.current = true;
    clearOtherSparkShopSessions(scope);
    return () => {
      live.current = false;
      uploadController.current?.abort();
      objectUrls.current.forEach(url => URL.revokeObjectURL(url));
      objectUrls.current.clear();
    };
  }, [scope]);
  const active = items.find(row => row.tempId === activeId) || items[0];
  const staged = active ? stagedByProduct[active.tempId] || null : null;
  const media = active?.mediaReceipts || [];
  const featured = media[Math.min(activePhotoIndex, Math.max(0, media.length - 1))] || null;
  const uploading = uploadState.status === 'uploading';
  const canContinue = () => live.current && moduleSessionReady(ctx) && sparkShopSessionScope(ctx) === scope;
  const updateQueue = change => setItems(current => {
    const next = typeof change === 'function' ? change(current) : change;
    writeSparkShopQueue(scope, next);
    return next;
  });
  const updateItem = (id, patch) => updateQueue(current => current.map(item => item.tempId === id ? { ...item, ...patch } : item));
  const updateVariant = (id, index, patch) => updateQueue(current => current.map(item => item.tempId === id ? { ...item, variantMatrix: item.variantMatrix.map((variant, row) => row === index ? { ...variant, ...patch } : variant) } : item));
  const setStaged = (id, value) => setStagedByProduct(current => ({ ...current, [id]: typeof value === 'function' ? value(current[id] || null) : value }));
  const clearStaged = id => setStagedByProduct(current => { const next = { ...current }; delete next[id]; return next; });

  const choosePhoto = event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || !active) return;
    const validation = validateSparkProductPhoto(file);
    if (validation) { setError(validation); return; }
    if (media.length >= SPARK_SHOP_MAX_PHOTOS) { setError('This product already has 12 confirmed photos. Remove one from the draft before adding another.'); return; }
    if (!canContinue()) { setError('Your sign-in changed. Reopen this screen before choosing a photo.'); return; }
    const originalUrl = createObjectUrl(file);
    setStaged(active.tempId, { originalFile: file, file, originalUrl, previewUrl: originalUrl, settings: { ...DEFAULT_EDIT } });
    setUploadState({ status: 'idle', progress: null, loaded: 0, total: 0, message: '' });
    setError('');
  };

  const uploadPhoto = async () => {
    if (!staged || uploading || uploadBusy.current || !active) return;
    if (!canContinue()) { setError('Your sign-in changed. Reopen this screen before uploading.'); return; }
    const id = active.tempId;
    if (items.find(row => row.tempId === id)?.mediaReceipts?.length >= SPARK_SHOP_MAX_PHOTOS) return setError('This product already has 12 confirmed photos.');
    uploadBusy.current = true;
    const controller = new AbortController(); uploadController.current = controller;
    setUploadState({ status: 'uploading', progress: null, loaded: 0, total: 0, message: '' }); setError('');
    try {
      const dataUrl = await readFile(staged.file);
      if (!canContinue() || controller.signal.aborted) throw new Error('Your session changed. The photo upload was stopped.');
      const result = await uploadVendorProductMedia({
        apiBase: ctx.apiBase || '', headers: ctx.headers?.() || {}, fileName: staged.file.name, dataUrl,
        signal: controller.signal,
        onProgress: progress => { if (live.current && canContinue()) setUploadState({ status: 'uploading', progress: progress.percent, loaded: progress.loaded, total: progress.total, message: '' }); },
      });
      let receiptUrl;
      try {
        const parsed = new URL(String(result?.url || ''));
        if (result?.status === 'success' && ['http:', 'https:'].includes(parsed.protocol) && parsed.pathname.includes('/media/vendor-products/') && !parsed.username && !parsed.password) receiptUrl = parsed.href;
      } catch { /* a malformed response is not a media receipt */ }
      if (!receiptUrl) throw Object.assign(new Error('HOWDI did not return a confirmed Vendor media receipt. The photo may already be stored; no Shop product was created, and no retry was sent.'), { outcomeUnknown: true });
      if (!canContinue() || controller.signal.aborted) return;
      updateQueue(current => current.map(row => row.tempId === id ? { ...row, mediaReceipts: [...row.mediaReceipts, { source: 'vendor-product-media', confirmed: true, url: receiptUrl }] } : row));
      clearStaged(id); setActivePhotoIndex(media.length); setUploadState({ status: 'confirmed', progress: 100, loaded: 0, total: 0, message: 'Photo receipt confirmed by HOWDI Vendor media.' });
    } catch (exception) {
      if (!live.current || controller.signal.aborted && !canContinue()) return;
      const message = exception?.message || 'The upload was not confirmed. Review the status before taking another action.';
      setUploadState({ status: 'failed', progress: null, loaded: 0, total: 0, message });
      setError(message);
    } finally {
      if (uploadController.current === controller) uploadController.current = null;
      uploadBusy.current = false;
    }
  };

  const removeStagedPhoto = () => {
    if (!active || !staged || uploading) return;
    setStaged(active.tempId, null); setUploadState({ status: 'idle', progress: null, loaded: 0, total: 0, message: '' }); setError('');
  };
  const movePhoto = (index, delta) => updateItem(active.tempId, { mediaReceipts: (() => {
    const next = [...media], target = index + delta;
    if (target < 0 || target >= next.length) return next;
    [next[index], next[target]] = [next[target], next[index]];
    setActivePhotoIndex(target); return next;
  })() });
  const removeConfirmedPhoto = index => {
    const next = media.filter((_, row) => row !== index);
    updateItem(active.tempId, { mediaReceipts: next });
    setActivePhotoIndex(Math.max(0, Math.min(index, next.length - 1)));
    setError('');
  };
  const addVariant = item => {
    const suffix = item.variantMatrix.length + 1;
    const base = String(item.productName || 'SPARK').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'SPARK';
    updateItem(item.tempId, { stockQuantity: '', variantMatrix: [...item.variantMatrix, { sku: `${base}-V${suffix}`, colour: '', size: '', price: item.priceRupees || '', stock: '0', mrp: item.priceRupees || '', status: 'active' }] });
  };
  const review = item => {
    if (!canContinue()) return setError('Your sign-in changed. Reopen Spark before reviewing this draft.');
    try {
      const destination = toVendorProductStudio(buildSparkShopDraft(toSparkInput(item)), scope);
      setError('');
      if (typeof ctx.openZen === 'function') ctx.openZen(destination.area, destination.screen, destination.params);
      else if (typeof ctx.openArea === 'function') ctx.openArea(destination.area);
      else setError('Vendor Product Studio is not available from this session. Your draft has not been submitted.');
    } catch (exception) { setError(exception?.message || 'Complete the draft before opening Vendor Product Studio.'); }
  };
  const addProduct = () => {
    if (items.length >= SPARK_SHOP_MAX_BULK_ITEMS || uploading) return;
    const next = emptyProduct(); updateQueue(current => [...current, next]); setActiveId(next.tempId); setActivePhotoIndex(0); setEditorOpen(false); setError(''); setUploadState({ status: 'idle', progress: null, loaded: 0, total: 0, message: '' });
  };
  const chooseProduct = id => { if (uploading) return; setActiveId(id); setActivePhotoIndex(0); setEditorOpen(false); setError(''); setUploadState({ status: 'idle', progress: null, loaded: 0, total: 0, message: '' }); };
  const removeProduct = id => {
    if (items.length <= 1 || uploading) return;
    const next = items.filter(item => item.tempId !== id);
    updateQueue(next); clearStaged(id);
    if (activeId === id) { setActiveId(next[0].tempId); setActivePhotoIndex(0); }
    setError('');
  };
  const openRoles = (screen, params) => {
    if (typeof ctx.openZen === 'function') ctx.openZen('roles', screen, params);
    else ctx.openArea?.('roles');
  };

  return <>
    <ZNote kind="info">Choose and edit each photo before confirming its upload. Confirmed media stays in this signed-in session. Reviewing a draft creates no Shop product; Save as Shop draft or Publish to Shop are separate actions in Vendor Product Studio.</ZNote>
    <nav className="spark-shop-queue" aria-label="Product review queue">
      <div className="spark-shop-queue-title"><div><b>{items.length === 1 ? 'Single product' : 'Catalog review queue'}</b><small>Review each item separately · no batch publishing</small></div><ZPill>{items.length} / {SPARK_SHOP_MAX_BULK_ITEMS}</ZPill></div>
      <div className="spark-shop-queue-items">{items.map((item, index) => <div className={`spark-shop-queue-item ${item.tempId === active?.tempId ? 'active' : ''}`} key={item.tempId}>
        <button type="button" disabled={uploading} aria-current={item.tempId === active?.tempId ? 'step' : undefined} onClick={() => chooseProduct(item.tempId)}><span>{index + 1}</span><b>{item.productName.trim() || `Product ${index + 1}`}</b><small>{item.status === 'published' ? 'Published' : item.status === 'saved_draft' ? 'Shop draft saved' : item.status === 'outcome_unknown' ? 'Check result in Shop' : `${item.mediaReceipts?.length || 0} confirmed photos`}</small></button>
        {items.length > 1 && <button type="button" className="spark-shop-remove-item" disabled={uploading} aria-label={`Remove product ${index + 1} from queue`} onClick={() => removeProduct(item.tempId)}>×</button>}
      </div>)}</div>
      <button type="button" className="spark-shop-add-product" disabled={items.length >= SPARK_SHOP_MAX_BULK_ITEMS || uploading} onClick={addProduct}>＋ Add product</button>
    </nav>
    {error && <ZNote kind="err" role="alert">{error}</ZNote>}
    {active && <div className="spark-shop-workspace">
      <section className="spark-shop-photo-panel" aria-labelledby="spark-photo-heading">
        <header className="spark-panel-heading"><div><span className="spark-step-label">01 · PRODUCT PHOTOS</span><h2 id="spark-photo-heading">Product photos</h2><p>JPG, PNG or WEBP · up to 5 MB each · {media.length} of 12 confirmed</p></div><ZPill kind={media.length ? 'ok' : undefined}>{media.length ? `${media.length} confirmed` : 'Not uploaded'}</ZPill></header>
        <div className={`spark-photo-canvas ${staged ? 'has-staged' : ''}`}>
          {staged ? <>
            <img src={staged.previewUrl} alt={staged.file === staged.originalFile ? 'Selected product photo preview' : 'Edited product photo preview'} />
            <span className="spark-photo-state">Preview · not uploaded</span>
            <div className="spark-photo-stage-actions">
              <button type="button" onClick={() => setEditorOpen(true)}>Edit photo</button>
              <button type="button" disabled={uploading} onClick={removeStagedPhoto}>Remove selection</button>
            </div>
          </> : featured ? <>
            <img src={featured.url} alt={`Confirmed product photo ${activePhotoIndex + 1}`} />
            <span className="spark-photo-state">Confirmed by HOWDI Vendor media</span>
          </> : <div className="spark-photo-empty"><span aria-hidden="true">＋</span><b>Start with a clear product photo</b><p>Choose a photo from your device or use your camera. You can crop and rotate before upload.</p></div>}
        </div>
        <div className="spark-photo-choose-actions">
          <button type="button" className="spark-choose-gallery" disabled={uploading || Boolean(staged) || media.length >= SPARK_SHOP_MAX_PHOTOS} onClick={() => document.getElementById(`spark-gallery-${active.tempId}`)?.click()}>{media.length ? 'Add product photos' : 'Choose from gallery'}</button>
          <button type="button" className="spark-choose-camera" disabled={uploading || Boolean(staged) || media.length >= SPARK_SHOP_MAX_PHOTOS} onClick={() => document.getElementById(`spark-camera-${active.tempId}`)?.click()}>Use camera</button>
          <input id={`spark-gallery-${active.tempId}`} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Choose product photo from gallery" onChange={choosePhoto} />
          <input id={`spark-camera-${active.tempId}`} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden aria-label="Take product photo with camera" onChange={choosePhoto} />
        </div>
        {staged && <div className="spark-photo-upload-box">
          <div><b>{staged.file.name}</b><small>{staged.file === staged.originalFile ? 'Original photo preserved until HOWDI confirms the upload.' : 'Edited copy ready. Your original remains available to compare.'}</small></div>
          {uploading && <><div className={`spark-upload-meter ${uploadState.progress == null ? 'indeterminate' : ''}`} role="progressbar" aria-label="Uploading product photo" aria-valuemin="0" aria-valuemax={uploadState.total > 0 ? uploadState.total : undefined} aria-valuenow={uploadState.total > 0 ? uploadState.loaded : undefined} aria-valuetext={uploadState.progress != null ? `${uploadState.progress}% uploaded` : uploadState.loaded > 0 ? `${(uploadState.loaded / 1024).toFixed(1)} kilobytes sent; total size not reported` : 'Upload started; waiting for transfer progress'}><i style={uploadState.progress == null ? undefined : { width: `${uploadState.progress}%` }} /></div><span className="spark-upload-live" role="status">{uploadState.progress != null ? `${uploadState.progress}% uploaded` : uploadState.loaded > 0 ? `${(uploadState.loaded / 1024).toFixed(1)} KB sent; total size not reported` : 'Upload started; waiting for transfer progress…'}</span></>}
          {uploadState.status === 'failed' && <ZNote kind="warn">{uploadState.message} Use the button below only when you are ready to make another upload request.</ZNote>}
          <ZBtn disabled={uploading} onClick={uploadPhoto}>{uploading ? 'Uploading photo…' : uploadState.status === 'failed' ? 'Try upload again' : 'Confirm upload'}</ZBtn>
        </div>}
        {uploadState.status === 'confirmed' && <p className="spark-upload-confirmed" role="status">✓ {uploadState.message}</p>}
        {media.length > 0 && <div className="spark-confirmed-gallery" aria-label="Confirmed product photos">
          {media.map((photo, index) => <div className={index === activePhotoIndex ? 'selected' : ''} key={`${photo.url}-${index}`}>
            <button type="button" className="spark-photo-thumb" aria-label={`View confirmed photo ${index + 1}`} aria-pressed={index === activePhotoIndex} onClick={() => setActivePhotoIndex(index)}><img src={photo.url} alt="" /><span>{index + 1}</span></button>
            <div className="spark-photo-thumb-actions"><button type="button" disabled={uploading || index === 0} aria-label={`Move photo ${index + 1} earlier`} onClick={() => movePhoto(index, -1)}>↑</button><button type="button" disabled={uploading || index === media.length - 1} aria-label={`Move photo ${index + 1} later`} onClick={() => movePhoto(index, 1)}>↓</button><button type="button" disabled={uploading} aria-label={`Remove photo ${index + 1} from this draft`} onClick={() => removeConfirmedPhoto(index)}>Remove</button></div>
          </div>)}
        </div>}
        <p className="spark-photo-server-note">Removing a confirmed photo removes it from this product draft. The existing media service does not provide a delete operation.</p>
      </section>

      <section className="spark-shop-details-panel" aria-labelledby="spark-details-heading">
        <header className="spark-panel-heading"><div><span className="spark-step-label">02 · LISTING DETAILS</span><h2 id="spark-details-heading">Product details</h2><p>Details unlock after one photo receipt is confirmed.</p></div><ZPill kind={media.length ? 'ok' : undefined}>{media.length ? 'Ready to edit' : 'Photo required'}</ZPill></header>
        {!media.length ? <div className="spark-details-locked"><span aria-hidden="true">◷</span><b>Confirm a photo upload first</b><p>The listing form opens after the existing Vendor media service confirms a photo. Choosing or editing an image alone does not upload it.</p></div> : <div className="spark-details-form">
          <ZField label="Product name · English"><ZInput value={active.productName} maxLength={180} onChange={event => updateItem(active.tempId, { productName: event.target.value })} placeholder="Enter the product name" /></ZField>
          <ZField label="Category"><select className="zk-input" value={active.category} onChange={event => updateItem(active.tempId, { category: event.target.value })}>{CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></ZField>
          <ZField label="Description · English"><ZArea value={active.description} maxLength={4000} onChange={event => updateItem(active.tempId, { description: event.target.value })} placeholder="Describe what makes this product special" /></ZField>
          <ZField label="Collection · optional"><ZInput value={active.collection} maxLength={120} onChange={event => updateItem(active.tempId, { collection: event.target.value })} placeholder="Collection name" /></ZField>
          <div className="spark-details-pair"><ZField label="Price · rupees"><ZInput value={active.priceRupees} inputMode="decimal" onChange={event => updateItem(active.tempId, { priceRupees: event.target.value })} placeholder="499.00" /></ZField>{!active.variantMatrix?.length && <ZField label="Available stock"><ZInput value={active.stockQuantity} inputMode="numeric" onChange={event => updateItem(active.tempId, { stockQuantity: event.target.value })} placeholder="0" /></ZField>}</div>
          <ZSection title="Variants & stock" action="Add variant" onAction={() => addVariant(active)}>
            <p className="spark-form-helper">Each variant has its own SKU, price and stock. Active variant stock becomes the product’s available quantity.</p>
            {active.variantMatrix?.length ? <div className="spark-shop-variant-list">{active.variantMatrix.map((variant, variantIndex) => <div className="spark-shop-variant" key={`${variant.sku}-${variantIndex}`}>
              <ZField label="Colour"><ZInput value={variant.colour} maxLength={120} onChange={event => updateVariant(active.tempId, variantIndex, { colour: event.target.value })} placeholder="Colour" /></ZField>
              <ZField label="Size"><ZInput value={variant.size} maxLength={120} onChange={event => updateVariant(active.tempId, variantIndex, { size: event.target.value })} placeholder="Size" /></ZField>
              <ZField label="Variant SKU"><ZInput value={variant.sku} maxLength={100} onChange={event => updateVariant(active.tempId, variantIndex, { sku: event.target.value.toUpperCase() })} /></ZField>
              <ZField label="Price · rupees"><ZInput value={variant.price} inputMode="decimal" onChange={event => updateVariant(active.tempId, variantIndex, { price: event.target.value })} /></ZField>
              <ZField label="Stock"><ZInput value={variant.stock} inputMode="numeric" onChange={event => updateVariant(active.tempId, variantIndex, { stock: event.target.value })} /></ZField>
              <button type="button" className="zk-link" onClick={() => updateItem(active.tempId, { variantMatrix: active.variantMatrix.filter((_, row) => row !== variantIndex) })}>Remove variant</button>
            </div>)}</div> : <p className="spark-shop-empty-variants">No variants yet. Add a variant or enter available stock above.</p>}
          </ZSection>
          <ZSection title="Languages — preview only">
            <p className="spark-form-helper">English is sent to the existing Shop API. Telugu and Hindi stay here for review; the current product API does not store translations.</p>
            {LANGUAGES.map(([code, label]) => <div className="spark-shop-language" key={code}>
              <h3>{label}</h3>
              <ZField label={`${label} product name`}><ZInput value={active.languageCopy?.[code]?.title || ''} maxLength={180} onChange={event => updateItem(active.tempId, { languageCopy: { ...active.languageCopy, [code]: { ...active.languageCopy?.[code], title: event.target.value } } })} /></ZField>
              <ZField label={`${label} description`}><ZArea value={active.languageCopy?.[code]?.description || ''} maxLength={4000} onChange={event => updateItem(active.tempId, { languageCopy: { ...active.languageCopy, [code]: { ...active.languageCopy?.[code], description: event.target.value } } })} /></ZField>
            </div>)}
          </ZSection>
          <div className="spark-shop-review-actions"><ZBtn disabled={uploading || active.status !== 'ready'} onClick={() => review(active)}>{active.status === 'published' ? 'Published to Shop' : active.status === 'saved_draft' ? 'Shop draft saved' : active.status === 'outcome_unknown' ? 'Check Shop result first' : 'Review in Shop'}</ZBtn><small>Review opens the authenticated Vendor Product Studio. It does not create or publish a product.</small></div>
        </div>}
      </section>
    </div>}
    <ZSection title="Other Spark destinations"><div className="spark-shop-links"><button type="button" className="zk-link" onClick={() => go('SP07')}>News</button><button type="button" className="zk-link" onClick={() => go('SP08')}>Learn & research</button><button type="button" className="zk-link" onClick={() => go('SP09')}>Weather & Kisan</button><button type="button" className="zk-link" onClick={() => go('SP10')}>Utilities</button><button type="button" className="zk-link" onClick={() => openRoles('BZ04')}>Open Product Studio</button></div></ZSection>
    {editorOpen && staged && <PhotoEditor key={active.tempId} photo={staged} createObjectUrl={createObjectUrl} onClose={() => setEditorOpen(false)} onApply={({ file, previewUrl, settings }) => { setStaged(active.tempId, current => current ? { ...current, file, previewUrl, settings } : current); setEditorOpen(false); }} />}
  </>;
}

export function SP11({ ctx, go, back }) {
  const scope = sparkShopSessionScope(ctx);
  const scoped = useMemo(() => sessionRequests(ctx), [ctx]);
  const goVendor = (screen, params) => {
    if (typeof ctx.openZen === 'function') ctx.openZen('roles', screen, params);
    else ctx.openArea?.('roles');
  };
  return <ZPage title="Product Photo Studio" kicker="SPARK · SHOP" sub="Prepare product photos, then review each item in your authenticated Shop studio." onBack={back} className="spark-shop-page">
    <VendorGate ctx={scoped} go={goVendor}>{() => <DraftWorkspace key={scope} ctx={scoped} go={go} scope={scope} />}</VendorGate>
  </ZPage>;
}

export { CATEGORIES as SPARK_SHOP_CATEGORIES };
