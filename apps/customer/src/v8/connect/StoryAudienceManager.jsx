import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './story-audience-manager.css';

const copyMembers = (members = []) => members.map((m) => String(m.public_username || '').replace(/^@/, '').toLowerCase()).filter(Boolean);

export default function StoryAudienceManager({ api, sessionScope, onClose, onSelect, onArchive, registerBack, selectedCode = '' }) {
  const [state, setState] = useState('loading');
  const [audiences, setAudiences] = useState([]);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState([]);
  const [contactState, setContactState] = useState('idle');
  const [saving, setSaving] = useState(false);
  const titleRef = useRef(null);

  const loadAudiences = async () => {
    if (!sessionScope?.isCurrent?.()) return;
    setState('loading'); setError('');
    try {
      const data = await api('/api/connect/story-audiences');
      if (!sessionScope.isCurrent()) return;
      setAudiences(Array.isArray(data.audiences) ? data.audiences : []);
      setState('ready');
    } catch (e) {
      if (!sessionScope?.isCurrent?.()) return;
      setState('error');
      setError(e?.code === 'STORY_AUDIENCE_SCHEMA_REQUIRED'
        ? 'Saved private audiences are not installed yet. Your current Story audience remains unchanged.'
        : e?.message || 'Could not load your saved audiences. Try again.');
    }
  };

  useEffect(() => { titleRef.current?.focus(); loadAudiences(); }, []);

  useEffect(() => {
    if (!editor || !sessionScope?.isCurrent?.()) return undefined;
    const needle = query.trim();
    if (needle.length < 2) { setContacts([]); setContactState('idle'); return undefined; }
    let active = true;
    const timer = setTimeout(async () => {
      setContactState('loading');
      try {
        const params = new URLSearchParams({ q: needle });
        if (editor.code) params.set('audience_code', editor.code);
        const data = await api(`/api/connect/story-audiences/contacts?${params.toString()}`);
        if (!active || !sessionScope.isCurrent()) return;
        setContacts(Array.isArray(data.contacts) ? data.contacts : []); setContactState('ready');
      } catch (e) {
        if (!active || !sessionScope.isCurrent()) return;
        setContacts([]); setContactState('error'); setError(e?.message || 'Could not search HOWDI accounts.');
      }
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [query, editor?.code, api, sessionScope]);

  const selected = useMemo(() => new Set(editor?.members || []), [editor?.members]);
  const beginCreate = () => {
    const next = { code: '', name: '', emoji: '', members: [] };
    setEditor(next); setBaseline(JSON.stringify(next)); setDirty(false); setError(''); setQuery('');
  };
  const beginEdit = (item) => {
    const next = { code: item.code, name: item.name, emoji: item.emoji || '', members: copyMembers(item.members) };
    setEditor(next); setBaseline(JSON.stringify(next)); setDirty(false); setError(''); setQuery('');
  };
  const patchEditor = (patch) => {
    if (!editor) return;
    const next = { ...editor, ...patch };
    setEditor(next);
    setDirty(JSON.stringify(next) !== baseline);
  };
  const closeEditor = useCallback(() => {
    if (dirty) setConfirmDiscard(true);
    else { setEditor(null); setQuery(''); setError(''); }
  }, [dirty]);
  const toggle = (handle) => {
    const h = String(handle || '').replace(/^@/, '').toLowerCase();
    if (!h) return;
    const next = selected.has(h) ? editor.members.filter((x) => x !== h) : [...editor.members, h];
    patchEditor({ members: next });
  };
  const save = async () => {
    if (!sessionScope?.isCurrent?.() || !editor || saving) return;
    const name = editor.name.trim();
    if (!name) { setError('Name this audience before saving.'); return; }
    if (editor.members.length > 200) { setError('Choose no more than 200 accounts in one audience.'); return; }
    setSaving(true); setError('');
    try {
      const body = JSON.stringify({ name, emoji: editor.emoji, members: editor.members });
      const data = await api(editor.code ? `/api/connect/story-audiences/${encodeURIComponent(editor.code)}` : '/api/connect/story-audiences', {
        method: editor.code ? 'PUT' : 'POST', body,
      });
      if (!sessionScope.isCurrent()) return;
      await loadAudiences();
      if (!sessionScope.isCurrent()) return;
      const saved = data.audience;
      setEditor(null); setQuery(''); setDirty(false); setBaseline(null);
      setAudiences((items) => [saved, ...items.filter((x) => x.code !== saved.code)]);
      setState('ready');
      if (selectedCode && saved.code === selectedCode) onSelect?.(saved);
    } catch (e) {
      if (sessionScope?.isCurrent?.()) setError(e?.message || 'Could not save this audience. Your Story was not published.');
    } finally { if (sessionScope?.isCurrent?.()) setSaving(false); }
  };
  const archive = async (item) => {
    if (!sessionScope?.isCurrent?.() || saving) return;
    setSaving(true); setError('');
    try {
      await api(`/api/connect/story-audiences/${encodeURIComponent(item.code)}`, { method: 'DELETE' });
      if (!sessionScope.isCurrent()) return;
      setAudiences((rows) => rows.filter((row) => row.code !== item.code));
      onArchive?.(item);
    } catch (e) { if (sessionScope?.isCurrent?.()) setError(e?.message || 'Could not remove this audience.'); }
    finally { if (sessionScope?.isCurrent?.()) setSaving(false); }
  };
  const discard = () => { setConfirmDiscard(false); setEditor(null); setBaseline(null); setDirty(false); setQuery(''); setError(''); };
  const handleBack = useCallback(() => {
    if (confirmDiscard) setConfirmDiscard(false);
    else if (editor) closeEditor();
    else onClose?.();
  }, [confirmDiscard, editor, closeEditor, onClose]);
  useEffect(() => {
    registerBack?.(handleBack);
    return () => registerBack?.(null);
  }, [handleBack, registerBack]);

  return <section className="sam" role="dialog" aria-modal="true" aria-labelledby="sam-title" aria-busy={saving || state === 'loading'}>
    <header className="sam-head">
      <div><p className="sam-kicker">Stories · Privacy</p><h2 ref={titleRef} id="sam-title" tabIndex="-1">Private audiences</h2></div>
      <button type="button" className="sam-close" onClick={editor ? closeEditor : onClose} disabled={saving} aria-label="Close audience manager">×</button>
    </header>
    <p className="sam-explainer">Only selected HOWDI accounts can view a Story shared with an audience. They never see the other members.</p>
    {error && <p className="sam-error" role="alert">{error}{state === 'error' && <button type="button" onClick={loadAudiences}>Retry</button>}</p>}
    {state === 'loading' && <p role="status">Loading saved audiences…</p>}
    {state === 'error' && <div className="sam-footer"><button type="button" onClick={onClose}>Back to Story</button></div>}
    {state === 'ready' && !editor && <>
      <div className="sam-actions"><button type="button" onClick={beginCreate}>Create audience</button></div>
      {!audiences.length && <p className="sam-empty">No saved audiences yet. Create one for close friends or another group.</p>}
      <ul className="sam-list" aria-label="Saved private audiences">
        {audiences.map((item) => <li key={item.code} className="sam-list-item">
          <div className="sam-list-title"><span aria-hidden="true">{item.emoji || '👥'}</span><div><strong>{item.name}</strong><small>{item.memberCount} included</small></div></div>
          <div className="sam-row-actions"><button type="button" aria-pressed={selectedCode === item.code} disabled={!item.memberCount || saving} onClick={() => onSelect?.(item)}>{selectedCode === item.code ? 'Selected' : 'Use'}</button><button type="button" disabled={saving} onClick={() => beginEdit(item)}>Edit</button><button type="button" disabled={saving} onClick={() => archive(item)}>Remove</button></div>
        </li>)}
      </ul>
      <footer className="sam-footer"><button type="button" onClick={onClose}>Back to Story</button></footer>
    </>}
    {state === 'ready' && editor && <div className="sam-editor">
      <label className="sam-field"><span>Audience name</span><input value={editor.name} maxLength={48} onChange={(e) => patchEditor({ name: e.target.value })} placeholder="Close friends" autoComplete="off" /></label>
      <label className="sam-field sam-emoji"><span>Emoji (optional)</span><input value={editor.emoji} maxLength={16} onChange={(e) => patchEditor({ emoji: e.target.value })} placeholder="💚" aria-label="Audience emoji" /></label>
      <p className="sam-count" aria-live="polite"><strong>{editor.members.length} included</strong><button type="button" onClick={() => patchEditor({ members: [] })} disabled={!editor.members.length || saving}>Unselect all</button></p>
      {!!editor.members.length && <div className="sam-selected-wrap" aria-label="Included accounts">
        <p>Included in this audience</p>
        <ul className="sam-selected">{editor.members.map((handle) => <li key={handle}><span>@{handle}</span><button type="button" aria-label={`Remove @${handle}`} disabled={saving} onClick={() => toggle(handle)}>×</button></li>)}</ul>
      </div>}
      <label className="sam-search"><span>Search people you follow on HOWDI</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or @username" autoComplete="off" /></label>
      <p className="sam-note">Phone contacts are not uploaded or searched.</p>
      {contactState === 'loading' && <p role="status">Searching HOWDI…</p>}
      {contactState === 'error' && <p role="alert">Search is unavailable. Try again.</p>}
      {contactState === 'ready' && !contacts.length && <p className="sam-empty">No matching accounts you follow.</p>}
      <ul className="sam-contacts" aria-label="HOWDI accounts">
        {contacts.map((contact) => <li key={contact.public_username}>
          <label><input type="checkbox" checked={selected.has(contact.public_username.toLowerCase())} onChange={() => toggle(contact.public_username)} />
            {contact.avatar_url ? <img src={contact.avatar_url} alt="" /> : <span className="sam-avatar" aria-hidden="true">{(contact.display_name || contact.public_username).slice(0, 1).toUpperCase()}</span>}
            <span><strong>{contact.display_name}</strong><small>@{contact.public_username}</small></span>
          </label>
        </li>)}
      </ul>
      <footer className="sam-footer"><button type="button" onClick={closeEditor} disabled={saving}>Cancel</button><button type="button" onClick={save} disabled={saving || !editor.name.trim() || !editor.members.length}>{saving ? 'Saving…' : 'Save audience'}</button></footer>
    </div>}
    {confirmDiscard && <div className="sam-confirm-backdrop"><section className="sam-confirm" role="alertdialog" aria-modal="true" aria-labelledby="sam-discard-title" aria-describedby="sam-discard-desc">
      <h3 id="sam-discard-title">Discard unsaved changes?</h3><p id="sam-discard-desc">Your audience edits have not been saved.</p>
      <div><button type="button" onClick={() => setConfirmDiscard(false)}>Keep editing</button><button type="button" onClick={discard}>Discard changes</button></div>
    </section></div>}
  </section>;
}
