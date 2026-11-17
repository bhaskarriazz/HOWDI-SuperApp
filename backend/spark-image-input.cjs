'use strict';
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const invalid = () => Object.assign(new Error('Choose a valid PNG or JPEG image, up to 2 MB and 16 megapixels.'), { status: 400, code: 'IMAGE_INVALID' });
function normalizeSparkImage(image) {
  if (!image || !['image/png', 'image/jpeg'].includes(image.mime_type) || typeof image.data !== 'string' || image.data.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(image.data)) throw invalid();
  const bytes = Buffer.from(image.data, 'base64');
  if (bytes.length < 24 || bytes.length > MAX_IMAGE_BYTES || bytes.toString('base64') !== image.data) throw invalid();
  let width = 0, height = 0;
  if (image.mime_type === 'image/png') {
    if (!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) || bytes.subarray(12,16).toString('ascii') !== 'IHDR' || bytes.readUInt32BE(8) !== 13 || bytes.length < 33) throw invalid();
    width = bytes.readUInt32BE(16); height = bytes.readUInt32BE(20);
  } else {
    if (bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw invalid();
    const sof = new Set([192,193,194,195,197,198,199,201,202,203,205,206,207]);
    for (let at = 2; at + 4 <= bytes.length;) {
      if (bytes[at++] !== 255) throw invalid();
      while (bytes[at] === 255) at++;
      const marker = bytes[at++];
      if ([216,217,218].includes(marker)) break;
      if (at + 2 > bytes.length) throw invalid();
      const length = bytes.readUInt16BE(at);
      if (length < 2 || at + length > bytes.length) throw invalid();
      if (sof.has(marker)) { if (length < 8) throw invalid(); height = bytes.readUInt16BE(at + 3); width = bytes.readUInt16BE(at + 5); break; }
      at += length;
    }
  }
  if (!width || !height || width > 8192 || height > 8192 || width * height > 16000000) throw invalid();
  return { mime_type: image.mime_type, data: image.data };
}
module.exports = { normalizeSparkImage, MAX_IMAGE_BYTES };
