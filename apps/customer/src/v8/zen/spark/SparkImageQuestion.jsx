import { useEffect, useRef, useState } from 'react';
import { ZBtn, ZNote, ZPreviewBanner } from '../ZenKit.jsx';
import { moduleSessionKey, moduleSessionReady } from '../sessionRequest.mjs';
import { Scr } from './common.jsx';
import { BASE } from './sparkChat.mjs';

export default function SparkImageCapability({ sample: Sample, ...props }) {
  return <Capability key={moduleSessionKey(props.ctx)} Sample={Sample} {...props} />;
}
function Capability({ Sample, ...props }) {
  const [enabled, setEnabled] = useState(false), ctx = props.ctx;
  useEffect(() => {
    let live = true;
    if (!ctx?.user || !moduleSessionReady(ctx)) return undefined;
    ctx.api(BASE + '/status').then(d => { if (live && moduleSessionReady(ctx)) setEnabled(d?.available === true && d.real_ai === true && d.features?.images === true); }, () => {});
    return () => { live = false; };
  }, [ctx]);
  return enabled ? <ImageQuestion {...props} /> : <Sample {...props} />;
}
function ImageQuestion({ ctx, go, back }) {
  const [photo, setPhoto] = useState(null), [question, setQuestion] = useState('What can you tell me about this photo?');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const alive = useRef(true), selection = useRef(0), controller = useRef(null), lock = useRef(false), code = useRef(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; selection.current++; controller.current?.abort(); }; }, []);
  const choose = async e => {
    const file = e.target.files?.[0], token = ++selection.current; setPhoto(null); setError('');
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024) { setError('Choose a PNG or JPEG photo up to 2 MB.'); return; }
    try {
      const url = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      const dimensions = await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve([image.naturalWidth, image.naturalHeight]); image.onerror = reject; image.src = url; });
      if (!dimensions[0] || !dimensions[1] || dimensions[0] > 8192 || dimensions[1] > 8192 || dimensions[0] * dimensions[1] > 16000000) throw Error('Choose an image up to 16 megapixels.');
      if (alive.current && selection.current === token && moduleSessionReady(ctx)) setPhoto({ url, mime_type: file.type, data: url.split(',')[1] });
    } catch { if (alive.current && selection.current === token) setError('This photo could not be read. Choose a valid PNG or JPEG.'); }
  };
  const send = async () => {
    if (lock.current || !photo || !question.trim() || !moduleSessionReady(ctx)) return;
    lock.current = true; setBusy(true); setError('');
    const ac = new AbortController(); controller.current = ac;
    try {
      const created = await ctx.api(BASE + '/conversations', { method: 'POST', signal: ac.signal, body: { title: 'Photo question' } });
      if (!alive.current || !moduleSessionReady(ctx)) return;
      code.current = created.conversation.code;
      const result = await ctx.api(`${BASE}/conversations/${code.current}/messages`, { method: 'POST', signal: ac.signal, body: {
        text: question.trim(), stream: false, share_image: true, image: { mime_type: photo.mime_type, data: photo.data },
      } });
      if (!alive.current || !moduleSessionReady(ctx)) return;
      if (!result?.message || result.message.mock !== false || result.message.status !== 'complete') throw Error('The photo answer is not confirmed. Open Past chats to check its status.');
      setPhoto(null); go('SP02', { code: code.current });
    } catch (e) { if (alive.current && moduleSessionReady(ctx)) setError(e.name === 'AbortError' ? 'Stopped. Any partial answer is kept in Past chats; the original photo is not stored by HOWDI.' : e.message || 'The answer is unconfirmed. Check Past chats before sending the photo again.'); }
    finally { lock.current = false; if (alive.current) setBusy(false); controller.current = null; }
  };
  return <Scr id="SP04" title="Ask about a photo" onBack={back}>
    <ZPreviewBanner>Your selected photo, including embedded metadata, is sent to Gemini only when you tap Send photo to Gemini. HOWDI keeps the question and answer, not the original photo.</ZPreviewBanner>
    <label>Choose photo<input type="file" accept="image/png,image/jpeg" disabled={busy} aria-label="Choose photo" onChange={choose} /></label>
    {photo && <div className="zsp-snap"><img src={photo.url} alt="Selected photo preview" style={{ display: 'block', width: '100%', maxHeight: 300, objectFit: 'contain' }} /></div>}
    <label>Your question<textarea className="zk-input" aria-label="Your question" value={question} maxLength={2000} disabled={busy} rows={3} style={{ width: '100%', resize: 'vertical' }} onChange={e => setQuestion(e.target.value)} /></label>
    {error && <ZNote kind="err">{error}</ZNote>}
    {busy ? <ZBtn kind="sec" onClick={() => controller.current?.abort()}>Stop photo question</ZBtn> : <ZBtn disabled={!photo || !question.trim()} onClick={send}>Send photo to Gemini</ZBtn>}
    <ZNote>AI-generated descriptions can be wrong. No booking, payment, verified diagnosis or other HOWDI action is performed.</ZNote>
  </Scr>;
}
