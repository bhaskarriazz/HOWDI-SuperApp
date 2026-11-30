export const SPARK_PRODUCT_PHOTO_LIMIT = 5 * 1024 * 1024;
export const SPARK_PRODUCT_PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);

export function validateSparkProductPhoto(file) {
  if (!file || !SPARK_PRODUCT_PHOTO_TYPES.includes(String(file.type || '').toLowerCase())) {
    return 'Choose a JPG, PNG or WEBP photo.';
  }
  if (!Number.isFinite(Number(file.size)) || Number(file.size) <= 0) return 'This photo is empty. Choose another image.';
  if (Number(file.size) > SPARK_PRODUCT_PHOTO_LIMIT) return 'Choose a photo smaller than 5 MB.';
  return '';
}

function decodePhoto(file) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: image.naturalWidth, height: image.naturalHeight, image, close() {} });
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The photo could not be opened. Choose another image.')); };
    image.src = url;
  });
}

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The edited photo could not be prepared. Try another crop.')), type, quality);
  });
}

export async function editSparkProductPhoto(file, { rotation = 0, crop = 'original', zoom = 1, offsetX = 0, offsetY = 0 } = {}) {
  const invalid = validateSparkProductPhoto(file);
  if (invalid) throw new Error(invalid);
  const turn = ((Number(rotation) || 0) % 360 + 360) % 360;
  if (![0, 90, 180, 270].includes(turn)) throw new Error('Choose a 90 degree rotation.');
  const source = await decodePhoto(file);
  try {
    const sourceWidth = Number(source.width), sourceHeight = Number(source.height);
    if (!sourceWidth || !sourceHeight) throw new Error('The photo dimensions could not be read.');
    const rotatedWidth = turn % 180 ? sourceHeight : sourceWidth;
    const rotatedHeight = turn % 180 ? sourceWidth : sourceHeight;
    const ratios = { original: rotatedWidth / rotatedHeight, square: 1, landscape: 4 / 3, wide: 16 / 9 };
    const targetRatio = ratios[crop];
    if (!targetRatio) throw new Error('Choose one of the available crop shapes.');
    const cropWidth = targetRatio > rotatedWidth / rotatedHeight ? rotatedWidth : rotatedHeight * targetRatio;
    const cropHeight = cropWidth / targetRatio;
    const zoomFactor = Math.max(1, Math.min(2, Number(zoom) || 1));
    const xOffset = Math.max(-1, Math.min(1, Number(offsetX) || 0));
    const yOffset = Math.max(-1, Math.min(1, Number(offsetY) || 0));
    const outputScale = Math.min(1, 2400 / Math.max(cropWidth, cropHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(cropWidth * outputScale));
    canvas.height = Math.max(1, Math.round(cropHeight * outputScale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo editing is unavailable in this browser.');
    if (file.type === 'image/jpeg') {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.translate(canvas.width / 2, canvas.height / 2);
    context.scale(outputScale, outputScale);
    context.translate(xOffset * Math.max(0, rotatedWidth * zoomFactor - cropWidth) / 2, yOffset * Math.max(0, rotatedHeight * zoomFactor - cropHeight) / 2);
    context.rotate(turn * Math.PI / 180);
    context.scale(zoomFactor, zoomFactor);
    context.drawImage(source.image || source, -sourceWidth / 2, -sourceHeight / 2, sourceWidth, sourceHeight);

    const type = SPARK_PRODUCT_PHOTO_TYPES.includes(file.type) ? file.type : 'image/jpeg';
    let blob = await canvasBlob(canvas, type, 0.92);
    if (blob.type !== type) blob = await canvasBlob(canvas, 'image/jpeg', 0.88);
    if (blob.size > SPARK_PRODUCT_PHOTO_LIMIT && blob.type !== 'image/png') {
      for (const quality of [0.82, 0.72, 0.62]) {
        blob = await canvasBlob(canvas, blob.type, quality);
        if (blob.size <= SPARK_PRODUCT_PHOTO_LIMIT) break;
      }
    }
    if (blob.size > SPARK_PRODUCT_PHOTO_LIMIT) throw new Error('The edited photo is over 5 MB. Choose a smaller crop or a smaller image.');
    const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
    const name = String(file.name || 'product-photo').replace(/\.[^.]+$/, '') || 'product-photo';
    return new File([blob], `${name}-edited.${extension}`, { type: blob.type, lastModified: Date.now() });
  } finally {
    source.close?.();
  }
}

export function uploadVendorProductMedia({ apiBase = '', headers = {}, fileName, dataUrl, signal, onProgress }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let sent = false, settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', abort);
      callback(value);
    };
    const fail = (message, extra = {}) => finish(reject, Object.assign(new Error(message), { requestAttempted: sent, sent, ...extra }));
    const abort = () => {
      try { xhr.abort(); } catch { /* request may already be complete */ }
      fail('The upload was stopped before HOWDI confirmed this photo.', { aborted: true, status: xhr.status || 0 });
    };
    try {
      xhr.open('POST', `${String(apiBase).replace(/\/$/, '')}/api/vendor/product-media`);
      xhr.setRequestHeader('Content-Type', 'application/json');
      Object.entries(headers || {}).forEach(([key, value]) => { if (value != null && value !== '') xhr.setRequestHeader(key, String(value)); });
      xhr.timeout = 180000;
      xhr.upload.onprogress = event => {
        if (event.lengthComputable && event.total > 0) onProgress?.({ loaded: event.loaded, total: event.total, percent: Math.min(99, Math.floor(event.loaded / event.total * 100)) });
        else onProgress?.({ loaded: event.loaded, total: 0, percent: null });
      };
      xhr.onload = () => {
        let body = {};
        try { body = JSON.parse(xhr.responseText || '{}'); } catch { /* a non-JSON response is not a media receipt */ }
        if (xhr.status >= 200 && xhr.status < 300) return finish(resolve, body);
        fail(body?.message || body?.error || `Photo upload failed (${xhr.status}).`, { status: xhr.status, code: body?.code, body });
      };
      xhr.onerror = () => fail('The upload connection was interrupted. The server did not confirm this photo.', { network: true, status: xhr.status || 0 });
      xhr.ontimeout = () => fail('The upload took too long. The server did not confirm this photo.', { timedOut: true, status: xhr.status || 0 });
      xhr.onabort = () => fail('The upload was stopped before HOWDI confirmed this photo.', { aborted: true, status: xhr.status || 0 });
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) { abort(); return; }
      xhr.send(JSON.stringify({ file: { name: fileName, dataUrl } }));
      sent = true;
    } catch (error) {
      fail(error?.message || 'The photo upload could not start.', { status: 0 });
    }
  });
}
