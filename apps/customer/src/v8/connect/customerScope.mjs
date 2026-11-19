// Consumes the host's credential-free, captured-origin contract. This is not an auth source.
import { isValidSessionId } from './connect-auth-lifecycle.mjs';
import { publicImageHandle } from '../../imageStudioCore.js';
export function captureCustomerScope(value) {
  const phase = value?.phase, boundary = value?.boundary;
  const authority = typeof value?.isCurrent === 'function' ? value.isCurrent : null;
  const handle = publicImageHandle(value?.handle);
  return Object.freeze({ phase, boundary, handle, isCurrent() {
    try { return phase === 'signed_in' && isValidSessionId(boundary) && authority?.() === true; } catch { return false; }
  } });
}
export const customerScopeKey = scope => `${scope?.boundary || 'unavailable'}:${publicImageHandle(scope?.handle)}`;
function changed(sent = false) { return Object.assign(new Error('Your session changed. Reopen this screen before continuing.'), { code:'SESSION_CHANGED', status:401, requestAttempted:sent }); }
export function customerRequests(scope, send) {
  let closed = false; const controllers = new Set();
  const current = () => !closed && scope.isCurrent();
  return { get closed() { return closed; }, dispose() { closed = true; for (const c of controllers) c.abort(); controllers.clear(); },
    async request(path, options = {}) {
      if (!current()) throw changed();
      if (options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      let attempted=false;
      const controller = new AbortController(), cancel = () => controller.abort();
      controllers.add(controller); options.signal?.addEventListener('abort', cancel, {once:true});
      try {
        // Check immediately before send, which may read LIVE headers. No await before dispatch.
        if (!current()) throw changed();
        attempted=true;
        const result = await send(path, {...options, signal:controller.signal});
        if (!current()) throw changed(true);
        if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        return result;
      } catch (e) { if (!current()) throw changed(attempted); throw e; }
      finally { controllers.delete(controller); options.signal?.removeEventListener('abort', cancel); }
    }
  };
}
export function imageResultForHost(result) {
  const type = result?.blob?.type;
  if (!(result?.blob instanceof Blob) || !['image/jpeg','image/png','image/webp'].includes(type) || result.blob.size > 5*1024*1024 || result.blob.size === 0 || result.sizeBytes !== result.blob.size || typeof result.dataUrl !== 'string' || !result.dataUrl.startsWith(`data:${type};base64,`) || result.dataUrl.length > 7500000 || !Number.isInteger(result.width) || !Number.isInteger(result.height) || result.width < 1 || result.height < 1 || Math.max(result.width,result.height)>2560) throw new Error('The edited image is not ready. Export it again.');
  return {data:result.dataUrl,type,name:`howdi-image.${type==='image/jpeg'?'jpg':type==='image/png'?'png':'webp'}`};
}
