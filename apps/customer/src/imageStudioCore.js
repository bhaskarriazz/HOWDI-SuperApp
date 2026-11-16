/** WP-CREATIVE-01: local-only, non-destructive bitmap engine. No network, storage or credentials.
 * Adapters retain source and pass onConfirm's blob to their existing upload flow.
 * Verified stamps deliberately unsupported: a caller boolean is NOT verification authority.
 */
export const IMAGE_LIMITS = Object.freeze({ bytes: 15 * 1024 * 1024, pixels: 24_000_000, edge: 1280, decodeEdge: 1350, decodeTimeout: 15000, exportBytes: 1024 * 1024 });
export const IMAGE_ASPECTS = Object.freeze(['free', '1:1', '4:5', '16:9', '9:16']);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const number = (n, fallback, lo, hi) => Number.isFinite(Number(n)) ? clamp(Number(n), lo, hi) : fallback;
const fail = (message) => { throw new Error(message); };
const ascii = (a, s, n) => String.fromCharCode(...a.subarray(s, s + n));
const abort = (signal) => { if (signal?.aborted) throw new DOMException('Image operation cancelled', 'AbortError'); };
export function publicImageHandle(value) {
  return typeof value === 'string' && /^@[a-z][a-z0-9_.]{2,29}$/i.test(value) ? value : '';
}
export function fitImage(width, height, edge = IMAGE_LIMITS.edge) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) fail('Invalid image dimensions.');
  const scale = Math.min(1, number(edge, 1280, 1, 1350) / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
export function imageSettings(options = {}) {
  return {
    aspect: IMAGE_ASPECTS.includes(options.aspect) ? options.aspect : 'free',
    rotation: ((Math.round(number(options.rotation, 0, -36000, 36000) / 90) * 90) % 360 + 360) % 360,
    zoom: number(options.zoom, 1, 1, 8), panX: number(options.panX, 50, 0, 100), panY: number(options.panY, 50, 0, 100),
    freeWidth: number(options.freeWidth, 100, 5, 100), freeHeight: number(options.freeHeight, 100, 5, 100),
    brightness: number(options.brightness, 100, 0, 200), contrast: number(options.contrast, 100, 0, 200),
    filter: ['none', 'grayscale', 'sepia'].includes(options.filter) ? options.filter : 'none',
    maxDimension: Math.round(number(options.maxDimension, 1280, 1, 1350)),
    format: options.format === 'image/jpeg' ? 'image/jpeg' : 'image/webp', quality: number(options.quality, 0.85, 0.1, 1),
    handle: publicImageHandle(options.handle), watermark: options.watermark === true,
  };
}
export function cropGeometry(width, height, options = {}) {
  const s = imageSettings(options), sideways = s.rotation % 180 !== 0;
  const rw = sideways ? height : width, rh = sideways ? width : height;
  fitImage(rw, rh); // dimension validation
  let w = rw, h = rh;
  if (s.aspect === 'free') { w *= s.freeWidth / 100; h *= s.freeHeight / 100; }
  else { const [a, b] = s.aspect.split(':').map(Number), ratio = a / b; if (w / h > ratio) w = h * ratio; else h = w / ratio; }
  w /= s.zoom; h /= s.zoom;
  return { x: (rw - w) * s.panX / 100, y: (rh - h) * s.panY / 100, width: w, height: h, rotatedWidth: rw, rotatedHeight: rh };
}
// Pure pixel math, shared by preview/export (no inconsistent browser Canvas filter implementations).
export function filterPixels(data, options = {}) {
  const s = imageSettings(options), b = s.brightness / 100, c = s.contrast / 100;
  for (let i = 0; i < data.length; i += 4) {
    let r = clamp((data[i] * b - 128) * c + 128, 0, 255);
    let g = clamp((data[i + 1] * b - 128) * c + 128, 0, 255);
    let blue = clamp((data[i + 2] * b - 128) * c + 128, 0, 255);
    if (s.filter === 'grayscale') r = g = blue = 0.2126 * r + 0.7152 * g + 0.0722 * blue;
    else if (s.filter === 'sepia') { const oldR = r, oldG = g, oldB = blue; r = oldR * .393 + oldG * .769 + oldB * .189; g = oldR * .349 + oldG * .686 + oldB * .168; blue = oldR * .272 + oldG * .534 + oldB * .131; }
    data[i] = r; data[i + 1] = g; data[i + 2] = blue;
  }
  return data;
}
export async function imageSourceBlob(source) {
  if (typeof source === 'string') {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/]*={0,2})$/i.exec(source);
    if (!match || match[2].length % 4 || match[2].length > 4 * 1024 * 1024) fail('Use a valid JPEG, PNG or WebP data URL up to 4 MB encoded, or choose a file up to 15 MB. Remote URLs and SVG are not supported.');
    const binary = atob(match[2]), bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    source = new Blob([bytes], { type: match[1].toLowerCase() });
  }
  if (!(source instanceof Blob) || !source.size || source.size > IMAGE_LIMITS.bytes) fail('Choose a non-empty JPEG, PNG or WebP image up to 15 MB.');
  return source;
}
function jpegOrientation(a, start, end, rawTiff = false) {
  if (!rawTiff && ascii(a, start, 6) !== 'Exif\0\0') return 1;
  try {
    const v = new DataView(a.buffer, a.byteOffset, a.byteLength), t = start + (rawTiff ? 0 : 6), le = ascii(a, t, 2) === 'II';
    if (!le && ascii(a, t, 2) !== 'MM') return 1;
    const u16 = p => { if (p < t || p + 2 > end) fail('Invalid EXIF.'); return v.getUint16(p, le); };
    const u32 = p => { if (p < t || p + 4 > end) fail('Invalid EXIF.'); return v.getUint32(p, le); };
    if (u16(t + 2) !== 42) return 1;
    const dir = t + u32(t + 4), count = u16(dir);
    for (let i = 0; i < Math.min(count, 512); i++) { const p = dir + 2 + i * 12; if (u16(p) === 0x112 && u16(p + 2) === 3 && u32(p + 4) === 1) { const value = u16(p + 8); return value >= 1 && value <= 8 ? value : 1; } }
  } catch { /* Decode still validates the image. Never follow EXIF offsets outside this segment. */ }
  return 1;
}
export async function inspectImage(blob) {
  const a = new Uint8Array(await blob.slice(0, 512 * 1024).arrayBuffer()), v = new DataView(a.buffer);
  let width, height, type, orientation = 1;
  if (a.length >= 33 && [137,80,78,71,13,10,26,10].every((b,i)=>a[i]===b) && ascii(a, 12, 4) === 'IHDR') {
    type = 'image/png'; width = v.getUint32(16); height = v.getUint32(20);
    for (let p = 8, count = 0; p + 12 <= blob.size;) {
      if (++count > 4096) fail('Too many image chunks. Choose a simpler still image.');
      const head = new Uint8Array(await blob.slice(p, p + 8).arrayBuffer()), n = new DataView(head.buffer).getUint32(0), tag = ascii(head, 4, 4);
      if (p + n + 12 > blob.size) fail('Invalid PNG chunks.');
      if (tag === 'acTL') fail('Animated images are not supported. Choose a still image.');
      if (tag === 'eXIf') { if (n > 65536) fail('Image orientation metadata is too large.'); const exif = new Uint8Array(await blob.slice(p + 8, p + 8 + n).arrayBuffer()); orientation = jpegOrientation(exif, 0, n, true); }
      p += n + 12; if (tag === 'IEND') break;
    }
  } else if (a.length >= 4 && a[0] === 255 && a[1] === 216) {
    type = 'image/jpeg'; let sawScan = false;
    for (let p = 2; p + 4 <= a.length;) {
      if (a[p++] !== 255) break; while (a[p] === 255) p++;
      const tag = a[p++]; if (tag === 0xda) { sawScan = true; break; } if (tag === 0xd9) break;
      if (tag === 1 || (tag >= 0xd0 && tag <= 0xd7)) continue;
      const n = v.getUint16(p); if (n < 2 || p + n > a.length) break;
      if (tag === 0xe1) orientation = jpegOrientation(a, p + 2, p + n);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(tag) && n >= 7) { height = v.getUint16(p + 3); width = v.getUint16(p + 5); }
      p += n;
    }
    if (!sawScan) fail('JPEG metadata is malformed or exceeds the safe 512 KB header limit.');
  } else if (a.length >= 30 && ascii(a, 0, 4) === 'RIFF' && ascii(a, 8, 4) === 'WEBP') {
    type = 'image/webp'; const tag = ascii(a, 12, 4);
    if (tag === 'VP8X') { if (a[20] & 2) fail('Animated images are not supported. Choose a still image.'); width = 1 + (a[24] | a[25] << 8 | a[26] << 16); height = 1 + (a[27] | a[28] << 8 | a[29] << 16); }
    else if (tag === 'VP8 ' && a[23] === 0x9d && a[24] === 1 && a[25] === 0x2a) { width = v.getUint16(26, true) & 0x3fff; height = v.getUint16(28, true) & 0x3fff; }
    else if (tag === 'VP8L' && a[20] === 0x2f) { width = 1 + (a[21] | (a[22] & 63) << 8); height = 1 + (a[22] >> 6 | a[23] << 2 | (a[24] & 15) << 10); }
    for (let p = 12, count = 0; p + 8 <= blob.size;) {
      if (++count > 4096) fail('Too many image chunks.');
      const head = new Uint8Array(await blob.slice(p, p + 8).arrayBuffer()), n = new DataView(head.buffer).getUint32(4, true), chunk = ascii(head, 0, 4), end = p + 8 + n + (n % 2);
      if (end > blob.size) fail('Invalid WebP chunks.');
      if (chunk === 'ANIM' || chunk === 'ANMF') fail('Animated images are not supported. Choose a still image.');
      if (chunk === 'EXIF') { if (n > 65536) fail('Image orientation metadata is too large.'); const exif = new Uint8Array(await blob.slice(p + 8, p + 8 + n).arrayBuffer()); orientation = jpegOrientation(exif, 0, n, ascii(exif, 0, 6) !== 'Exif\0\0'); }
      p = end;
    }
  }
  if (!type || !width || !height || width > 32768 || height > 32768 || width * height > IMAGE_LIMITS.pixels) fail('Unsupported, malformed or oversized image. Use a still JPEG, PNG or WebP up to 24 megapixels.');
  if (blob.type && blob.type !== type) fail('The file contents do not match its image type.');
  if (orientation >= 5) [width, height] = [height, width];
  return { width, height, type, orientation };
}
export async function loadStudioImage(source, { signal } = {}) {
  abort(signal); const original = await imageSourceBlob(source); const info = await inspectImage(original); abort(signal);
  const size = fitImage(info.width, info.height, IMAGE_LIMITS.decodeEdge);
  let image, url, closed = false, timer;
  const cleanup = () => { image?.close?.(); if (url) { image?.removeAttribute?.('src'); URL.revokeObjectURL(url); url = null; } };
  const decoding = (async () => {
    if (typeof createImageBitmap === 'function') {
      image = await createImageBitmap(original, { imageOrientation: 'from-image', resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'high' });
      if (image.width !== size.width || image.height !== size.height) fail('This browser cannot safely resize this image. Choose a smaller image.');
    }
    else {
      // Avoid unbounded HTMLImage decoding on browsers without resize-aware bitmap decoding.
      if (info.width * info.height > 2_000_000) fail('This browser cannot safely resize this large image. Choose a smaller image.');
      url = URL.createObjectURL(original); image = new Image(); image.decoding = 'async'; image.src = url; await image.decode();
    }
    if (closed || signal?.aborted) { cleanup(); throw new DOMException('Image operation cancelled', 'AbortError'); }
    if (!image.width || !image.height) fail('The image could not be decoded.');
  })();
  let removeAbort = () => {};
  try {
    await Promise.race([decoding, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Image decoding timed out. Try a smaller image.')), IMAGE_LIMITS.decodeTimeout);
      const onAbort = () => reject(new DOMException('Image operation cancelled', 'AbortError'));
      signal?.addEventListener('abort', onAbort, { once: true }); removeAbort = () => signal?.removeEventListener('abort', onAbort);
    })]);
    abort(signal);
    return { original, info, image, width: size.width, height: size.height, close() { closed = true; cleanup(); } };
  } catch (e) { closed = true; cleanup(); throw e; }
  finally { clearTimeout(timer); removeAbort(); }
}
export function renderStudioImage(canvas, loaded, options = {}, previewEdge) {
  const s = imageSettings(options), crop = cropGeometry(loaded.width, loaded.height, s);
  const size = fitImage(crop.width, crop.height, previewEdge || s.maxDimension);
  canvas.width = size.width; canvas.height = size.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); if (!ctx) fail('Canvas editing is unavailable in this browser.');
  ctx.save();
  if (s.format === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.scale(size.width / crop.width, size.height / crop.height); ctx.translate(-crop.x, -crop.y);
  ctx.translate(crop.rotatedWidth / 2, crop.rotatedHeight / 2); ctx.rotate(s.rotation * Math.PI / 180);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(loaded.image, -loaded.width / 2, -loaded.height / 2, loaded.width, loaded.height); ctx.restore();
  if (s.brightness !== 100 || s.contrast !== 100 || s.filter !== 'none') { const pixels = ctx.getImageData(0, 0, size.width, size.height); filterPixels(pixels.data, s); ctx.putImageData(pixels, 0, 0); }
  // Only plain, validated public branding. isVerified from any caller is intentionally ignored.
  if (s.watermark && s.handle) {
    const pad = Math.max(4, Math.round(Math.min(size.width, size.height) * .025));
    const fontSize = Math.max(8, Math.round(Math.min(size.width, size.height) * .045));
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`; ctx.textBaseline = 'middle';
    const boxWidth = Math.min(size.width, ctx.measureText(s.handle).width + pad * 2), boxHeight = Math.min(size.height, fontSize + pad * 2);
    ctx.fillStyle = '#0D1A3A'; ctx.fillRect(size.width - boxWidth, size.height - boxHeight, boxWidth, boxHeight);
    ctx.fillStyle = '#ffffff'; ctx.fillText(s.handle, size.width - boxWidth + pad, size.height - boxHeight / 2, Math.max(1, boxWidth - pad * 2));
  }
  return size;
}
export function hasPixelEdits(options = {}) {
  const s = imageSettings(options);
  return s.rotation !== 0 || s.aspect !== 'free' || s.zoom !== 1 || s.freeWidth !== 100 || s.freeHeight !== 100 || s.filter !== 'none' || s.brightness !== 100 || s.contrast !== 100 || (s.watermark && !!s.handle);
}
// Lossless encoded-pixel preservation for explicit original-format export. Strip EXIF/comments,
// XMP, PNG text/time metadata without recompressing image data or mutating the retained original.
export async function stripImageMetadata(blob, info) {
  const a = new Uint8Array(await blob.arrayBuffer()), v = new DataView(a.buffer), parts = [];
  if (info.type === 'image/jpeg') {
    if (info.orientation !== 1) fail('This camera orientation requires a rendered export. Choose WebP or JPEG.');
    parts.push(a.subarray(0, 2)); let p = 2, ended = false;
    while (p + 2 <= a.length) {
      const start = p; if (a[p++] !== 255) fail('Invalid JPEG metadata.'); while (a[p] === 255) p++;
      const tag = a[p++]; if (tag === 0xd9) { parts.push(a.subarray(start, p)); ended = true; break; }
      if (tag === 0xda) {
        if (p + 2 > a.length) fail('Invalid JPEG scan.'); const n = v.getUint16(p); if (n < 2 || p + n > a.length) fail('Invalid JPEG scan.'); p += n;
        // Keep the exact entropy-coded scan, skipping byte stuffing and restart markers.
        while (p < a.length) {
          if (a[p] !== 255) { p++; continue; }
          let q = p + 1; while (a[q] === 255) q++;
          if (a[q] === 0 || (a[q] >= 0xd0 && a[q] <= 0xd7)) { p = q + 1; continue; }
          break;
        }
        parts.push(a.subarray(start, p)); continue;
      }
      if (tag === 1 || (tag >= 0xd0 && tag <= 0xd7)) { parts.push(a.subarray(start, p)); continue; }
      if (p + 2 > a.length) fail('Invalid JPEG metadata.'); const n = v.getUint16(p); if (n < 2 || p + n > a.length) fail('Invalid JPEG metadata.');
      // APP0/JFIF and APP14/Adobe carry codec/color information; other APPn and comments omitted.
      if ((tag === 0xe2 && ascii(a, p + 2, 12) === 'ICC_PROFILE\0') || !((tag >= 0xe1 && tag <= 0xed) || tag === 0xef || tag === 0xfe)) parts.push(a.subarray(start, p + n));
      p += n;
    }
    if (!ended) fail('This JPEG needs a rendered export. Choose WebP or JPEG.');
  } else if (info.type === 'image/png') {
    parts.push(a.subarray(0, 8));
    for (let p = 8; p + 12 <= a.length;) {
      const n = v.getUint32(p), tag = ascii(a, p + 4, 4); if (p + n + 12 > a.length) fail('Invalid PNG metadata.');
      if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(tag)) parts.push(a.subarray(p, p + n + 12)); p += n + 12; if (tag === 'IEND') break;
    }
  } else {
    const chunks = []; let total = 4;
    for (let p = 12; p + 8 <= a.length;) {
      const n = v.getUint32(p + 4, true), end = p + 8 + n + (n % 2), tag = ascii(a, p, 4); if (end > a.length) fail('Invalid WebP metadata.');
      if (!['EXIF', 'XMP '].includes(tag)) { const chunk = a.slice(p, end); if (tag === 'VP8X') chunk[8] &= ~12; chunks.push(chunk); total += chunk.length; } p = end;
    }
    const head = a.slice(0, 12); new DataView(head.buffer).setUint32(4, total, true); parts.push(head, ...chunks);
  }
  return new Blob(parts, { type: info.type });
}
export function blobDataUrl(blob, signal) {
  return new Promise((resolve, reject) => {
    abort(signal); const reader = new FileReader();
    const stop = () => reader.abort(); signal?.addEventListener('abort', stop, { once: true });
    const done = () => signal?.removeEventListener('abort', stop);
    reader.onload = () => { done(); resolve(reader.result); }; reader.onerror = () => { done(); reject(new Error('Could not read the exported image.')); };
    reader.onabort = () => { done(); reject(new DOMException('Image operation cancelled', 'AbortError')); }; reader.readAsDataURL(blob);
  });
}
export async function exportStudioImage(loaded, options = {}, { signal, preserveOriginal = false } = {}) {
  abort(signal); const s = imageSettings(options); let blob, size;
  if (preserveOriginal) {
    if (loaded.original.size > IMAGE_LIMITS.exportBytes) fail('Original-format export is limited to 1 MB. Choose a rendered export.');
    if (hasPixelEdits(s) || Math.max(loaded.info.width, loaded.info.height) > s.maxDimension) fail('Original-format export requires no edits, no watermark and dimensions within the export limit.');
    blob = await stripImageMetadata(loaded.original, loaded.info); size = { width: loaded.info.width, height: loaded.info.height };
  } else {
    const canvas = document.createElement('canvas');
    try {
      size = renderStudioImage(canvas, loaded, s);
      blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Image export failed. Try again or choose another format.')), s.format, s.quality));
      if (blob.type !== s.format) fail('This browser cannot export the selected format. Choose JPEG.');
    } finally { canvas.width = canvas.height = 0; }
  }
  if (blob.size > IMAGE_LIMITS.exportBytes) fail('The export exceeds 1 MB. Reduce dimensions or quality and try again.');
  abort(signal); const dataUrl = await blobDataUrl(blob, signal); abort(signal);
  return { blob, dataUrl, width: size.width, height: size.height, sizeBytes: blob.size };
}
