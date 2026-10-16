// MOVE-NAV-001 — owner's six-pillar amendment, separate from the approved 318 register.
import { useMemo, useRef } from 'react';
import { useApi, SignInCard } from '../connect/common';
import Rides from '../works/Rides';
import { createSessionBoundary } from './movePlaces.mjs';

export default function V8Move({ apiBase, getAuthHeaders, user, path, onNavigate, onRequireLogin, onOpenAddresses }) {
  const api = useApi(apiBase, getAuthHeaders);
  // Nonsecret boundary of the authenticated session for Move's saved places (Codex correction 3): a digest of the stored
  // session plus a generation counter — never usernames, never the token. getAuthHeaders is re-created on every App render,
  // so it is read through a ref (same pattern as useApi) and the boundary function stays stable for the lifetime of the screen.
  const hdr = useRef(getAuthHeaders); hdr.current = getAuthHeaders;
  const sessionBoundary = useMemo(() => createSessionBoundary(() => (hdr.current ? hdr.current() : {})), []);
  if (!user) return <div className="v8-page"><div className="v8-page-inner"><h1>HOWDI Move</h1><SignInCard title="Sign in to request a Ride" message="Use your HOWDI account for Rides and your driver desk. Preview/Test access remains gated." onSignIn={onRequireLogin} /></div></div>;
  return <div className="v8-page"><Rides api={api} sessionBoundary={sessionBoundary} path={`rides${path ? '/' + path : ''}`} nav={next => onNavigate(String(next).replace(/^rides\/?/, ''))} onOpenAddresses={onOpenAddresses} /></div>;
}
