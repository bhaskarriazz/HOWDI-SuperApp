import React, { useEffect, useId, useRef, useState } from 'react';
import { ZSheet, ZBtn, ZField, ZInput, ZNote } from '../v8/zen/ZenKit.jsx';
import '../v8/zen/zen-kit.css';
import { IMAGE_ASPECTS, imageSettings, cropGeometry, fitImage, loadStudioImage, renderStudioImage, exportStudioImage, publicImageHandle, hasPixelEdits } from '../imageStudioCore.js';
import './HowdiImageStudio.css';

/** Local adapter contract: source=File|Blob|base64 image data URL; onConfirm={blob,dataUrl,width,height,sizeBytes}.
 * Host adapters: Story 9:16, article 16:9, Vendor 1:1, Works 4:5 (no integration edits here).
 * watermark.handle MUST come from the host's authenticated public profile, never a database ID.
 * watermark.isVerified is deliberately ignored; no authoritative verification channel exists here.
 * Account-backed adapters MUST key by session boundary and pass a captured-origin isCurrent()
 * backed by their live host; it is checked BEFORE load/export/callback, including async completion.
 * Pure local/guest editing is supported without identity; no credentials/storage/network are used.
 */
export default function HowdiImageStudio({ source, aspectRatio = 'free', maxDimension = 1280, format = 'image/webp', quality = .85, watermark, onConfirm, onCancel, isCurrent, inline = false }) {
  const initial = () => imageSettings({ aspect: aspectRatio, maxDimension, format, quality, watermark: watermark?.enabled !== false, handle: watermark?.handle });
  const [localSource, setLocalSource] = useState(null), [loaded, setLoaded] = useState(null);
  const [settings, setSettings] = useState(initial), [originalFormat, setOriginalFormat] = useState(false);
  const [loading, setLoading] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const canvas = useRef(null), active = useRef(true), generation = useRef(0), job = useRef(null), input = useRef(null);
  const origin = useRef({ isCurrent, handle: publicImageHandle(watermark?.handle) });
  const chosen = source ?? localSource, busy = useRef(false);
  const props = useRef({ onCancel, onConfirm, handle: publicImageHandle(watermark?.handle), chosen }); props.current = { onCancel, onConfirm, handle: publicImageHandle(watermark?.handle), chosen };
  const edgeLimit = imageSettings({ maxDimension }).maxDimension;
  const id = useId();
  const current = () => { try { return active.current && chosen === props.current.chosen && origin.current.handle === props.current.handle && (!origin.current.isCurrent || origin.current.isCurrent() === true); } catch { return false; } };
  useEffect(() => { active.current = true; return () => { active.current = false; generation.current++; job.current?.abort(); }; }, []);
  useEffect(() => {
    const epoch = ++generation.current, controller = new AbortController(); let resource;
    job.current?.abort(); job.current = controller; busy.current = false; setLoaded(null); setError(''); setSaving(false); setSettings(initial()); setOriginalFormat(false);
    if (!chosen) { setLoading(false); return () => controller.abort(); }
    if (!current()) { setError('This editing session has ended. Close and reopen the image editor.'); setLoading(false); return () => controller.abort(); }
    setLoading(true);
    loadStudioImage(chosen, { signal: controller.signal }).then(value => {
      resource = value;
      if (controller.signal.aborted || generation.current !== epoch || !current()) { value.close(); return; }
      setLoaded({ ...value, originSource: chosen }); setLoading(false);
    }).catch(e => {
      if (!controller.signal.aborted && generation.current === epoch && active.current) { setError(e.message || 'The image could not be opened.'); setLoading(false); }
    });
    return () => { controller.abort(); resource?.close(); };
  }, [chosen]); // Source replacement starts a fresh transaction; adapters remount for a different host/session.
  useEffect(() => {
    if (!loaded || loaded.originSource !== chosen || !canvas.current) return;
    const target = canvas.current;
    if (!current()) { canvas.current.width = canvas.current.height = 0; return; }
    try { renderStudioImage(canvas.current, loaded, settings, 512); }
    catch (e) { setError(e.message || 'Preview unavailable.'); }
    return () => { target.width = target.height = 0; };
  }, [loaded, settings, chosen]);
  // Tear down retained local pixels promptly on logout/account change; adapters also unmount/key by origin.
  useEffect(() => {
    const timer = setInterval(() => {
      // An obsolete source poll must never cancel the next image's decode/export job.
      if (chosen !== props.current.chosen) return;
      if (!current()) { generation.current++; job.current?.abort(); loaded?.close(); setLoaded(null); setLoading(false); setSaving(false); setError('This editing session has ended. Close and reopen the image editor.'); if (canvas.current) canvas.current.width = canvas.current.height = 0; }
    }, 100);
    return () => clearInterval(timer);
  }, [loaded, chosen]);
  const change = (key, value) => { if (!current()) { setError('This editing session has ended.'); return; } setSettings(s => ({ ...s, [key]: value })); setOriginalFormat(false); setError(''); };
  const cancel = () => { active.current = false; generation.current++; job.current?.abort(); busy.current = false; loaded?.close(); if (canvas.current) canvas.current.width = canvas.current.height = 0; props.current.onCancel?.(); };
  const reset = () => { if (!current()) return; setSettings(imageSettings({ maxDimension, format, quality, handle: watermark?.handle })); setOriginalFormat(false); setError(''); };
  const confirm = async () => {
    if (busy.current) return;
    if (!loaded || loaded.originSource !== chosen || !current()) { setError('This editing session has ended or is not ready.'); return; }
    const epoch = generation.current, controller = new AbortController(), deliver = props.current.onConfirm; job.current?.abort(); job.current = controller; busy.current = true; setSaving(true); setError('');
    try {
      const result = await exportStudioImage(loaded, settings, { signal: controller.signal, preserveOriginal: originalFormat });
      if (controller.signal.aborted || epoch !== generation.current || !current()) return;
      await deliver?.(result);
    } catch (e) { if (!controller.signal.aborted && active.current && epoch === generation.current) setError(e.message || 'The image could not be exported. Try again.'); }
    finally { if (job.current === controller) busy.current = false; if (active.current && epoch === generation.current) setSaving(false); }
  };
  const crop = loaded ? cropGeometry(loaded.width, loaded.height, settings) : null;
  const size = crop ? fitImage(crop.width, crop.height, settings.maxDimension) : null;
  const canOriginal = loaded && !hasPixelEdits(settings) && Math.max(loaded.info.width, loaded.info.height) <= settings.maxDimension && loaded.original.size <= 1024 * 1024 && loaded.info.orientation === 1;
  const handle = publicImageHandle(watermark?.handle);
  const slider = (name, label, min, max, step = 1, suffix = '') => <ZField label={`${label}: ${settings[name]}${suffix}`}>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={settings[name]} onChange={e => change(name, Number(e.target.value))} />
  </ZField>;
  const editor = (
    <div className="howdi-image-studio" aria-busy={loading || saving}>
      <p className="his-help">Your original stays unchanged. Nothing is uploaded by this editor.</p>
      {source == null && <ZField label="Choose image" hint="Still JPEG, PNG or WebP · up to 15 MB / 24 MP. Large images are safely resized before editing.">
        <ZInput aria-label="Choose image" ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={saving || source != null} onChange={e => { const file = e.target.files?.[0]; if (file) setLocalSource(file); }} />
      </ZField>}
      {loading && <ZNote>Opening image…</ZNote>}
      {error && <ZNote kind="err">{error}</ZNote>}
      {loaded && loaded.originSource === chosen && <>
        <figure className="his-preview"><canvas ref={canvas} role="img" aria-label="Edited image preview" /><figcaption>
          Original {loaded.info.width} × {loaded.info.height} · Export {originalFormat ? `${loaded.info.width} × ${loaded.info.height}` : `${size.width} × ${size.height}`} px
        </figcaption></figure>
        <fieldset disabled={saving} className="his-controls"><legend>Crop and orientation</legend>
          <ZField label="Aspect ratio"><select className="zk-input" aria-label="Aspect ratio" value={settings.aspect} onChange={e => change('aspect', e.target.value)}>{IMAGE_ASPECTS.map(r => <option key={r} value={r}>{r === 'free' ? 'Free' : r}</option>)}</select></ZField>
          <div className="his-row"><ZBtn kind="sec" full={false} onClick={() => change('rotation', (settings.rotation + 270) % 360)}>Rotate left</ZBtn><ZBtn kind="sec" full={false} onClick={() => change('rotation', (settings.rotation + 90) % 360)}>Rotate right</ZBtn><output aria-label="Rotation">{settings.rotation}°</output></div>
          {slider('zoom', 'Crop zoom', 1, 8, .1, '×')}
          {settings.aspect === 'free' && <div className="his-grid">{slider('freeWidth', 'Crop width', 5, 100, 1, '%')}{slider('freeHeight', 'Crop height', 5, 100, 1, '%')}</div>}
          <div className="his-grid">{slider('panX', 'Horizontal crop position', 0, 100, 1, '%')}{slider('panY', 'Vertical crop position', 0, 100, 1, '%')}</div>
        </fieldset>
        <fieldset disabled={saving} className="his-controls"><legend>Image adjustments</legend>
          <ZField label="Filter"><select className="zk-input" aria-label="Filter" value={settings.filter} onChange={e => change('filter', e.target.value)}><option value="none">Original colours</option><option value="grayscale">Black and white</option><option value="sepia">Sepia</option></select></ZField>
          <div className="his-grid">{slider('brightness', 'Brightness', 0, 200, 1, '%')}{slider('contrast', 'Contrast', 0, 200, 1, '%')}</div>
        </fieldset>
        <fieldset disabled={saving} className="his-controls"><legend>Export</legend>
          <div className="his-grid"><ZField label="Longest edge (pixels)" hint={`${edgeLimit}px maximum · no upscaling`}><ZInput aria-label="Longest edge" type="number" min="1" max={edgeLimit} value={settings.maxDimension} onChange={e => change('maxDimension', Math.min(edgeLimit, imageSettings({ maxDimension: e.target.value }).maxDimension))} /></ZField>
            <ZField label="Format"><select className="zk-input" aria-label="Export format" value={originalFormat ? 'original' : settings.format} onChange={e => { if (e.target.value === 'original') setOriginalFormat(true); else change('format', e.target.value); }}><option value="image/webp">WebP</option><option value="image/jpeg">JPEG</option><option value="original" disabled={!canOriginal}>Original format (lossless)</option></select></ZField></div>
          {!originalFormat && slider('quality', 'Export quality', .1, 1, .05)}
          <label className="his-check" htmlFor={`${id}-stamp`}><input id={`${id}-stamp`} type="checkbox" checked={settings.watermark && !!handle} disabled={!handle} onChange={e => change('watermark', e.target.checked)} /><span>{handle ? `Include ${handle} watermark` : 'Watermark unavailable without a public @handle'}</span></label>
          <p className="his-help">No verified badge is added. Original-format export keeps encoded pixels when unedited and under 1 MB; EXIF, XMP and text metadata are removed. Rendered exports also remove original metadata. Exports over 1 MB ask you to reduce size or quality.</p>
        </fieldset>
      </>}
      <div className="his-actions"><ZBtn kind="sec" full={false} onClick={cancel}>Cancel</ZBtn><ZBtn kind="ghost" full={false} disabled={!loaded || saving} onClick={reset}>Reset</ZBtn><ZBtn full={false} disabled={!loaded || saving || loading || typeof onConfirm !== 'function'} onClick={confirm}>{saving ? 'Exporting…' : 'Use image'}</ZBtn></div>
      <span role="status" className="his-sr">{saving ? 'Exporting image' : loaded && size ? `Preview ready. ${size.width} by ${size.height} pixels.` : ''}</span>
    </div>
  );
  return inline
    ? <section className="zk his-inline" aria-label="Edit image"><h3>Edit image</h3>{editor}</section>
    : <ZSheet title="Edit image" sub="Crop, adjust and export on this device" onClose={cancel}>{editor}</ZSheet>;
}
