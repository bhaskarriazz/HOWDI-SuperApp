import { useEffect, useRef } from 'react';
import { useMove, isValidScheduleWindow } from './moveCore.jsx';

// Synthetic internal workflow only. Dispatch, provider approval and payments remain server-owned.
export function usePreviewRequest(go, say) {
  const { act, ctx } = useMove();
  const busy = useRef(false);
  const mounted = useRef(true), current = useRef(ctx); current.current = ctx;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  return async details => {
    const origin = ctx;
    const valid = () => {
      try { return mounted.current && current.current.sessionBoundary === origin.sessionBoundary && current.current.authEpoch === origin.authEpoch && origin.isCurrentBoundary?.(origin.sessionBoundary) === true && origin.isLiveInstance?.() === true; }
      catch { return false; }
    };
    if (!valid()) return;
    if (busy.current) return;
    if (details.scheduled && !isValidScheduleWindow(details.scheduled)) {
      say('Choose a time from 30 minutes to 7 days ahead.'); return;
    }
    busy.current = true;
    try {
      const category = details.serviceType === 'crop' ? 'crops' : details.serviceType;
      const quoted = await act('/api/v8/move/quotes', {
        ...details.payload, category, pickup: details.from, destination: details.to,
        mode: details.scheduled ? 'scheduled' : 'instant', scheduled_at: details.scheduled ? new Date(details.scheduled).toISOString() : undefined,
        synthetic_preview: true,
      });
      if (!quoted.ok) throw new Error(quoted.error);
      if (!valid()) return;
      const saved = await act('/api/v8/move/requests', {
        quote_code: quoted.json.quote.code, request_key: crypto.randomUUID(), synthetic_preview: true,
      });
      if (!saved.ok) throw new Error(saved.error);
      if (!valid()) return;
      go('TRACK01', { code: saved.json.request.code });
    } catch (e) { if (valid()) say(e.message || 'Preview request failed. Please retry.'); }
    finally { busy.current = false; }
  };
}
