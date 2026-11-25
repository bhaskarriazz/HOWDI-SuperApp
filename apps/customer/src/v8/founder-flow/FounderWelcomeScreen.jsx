import { useEffect, useMemo, useRef, useState } from 'react';
import HowdiIcon from '../../components/HowdiIcon.jsx';
import HowdiRibbonMark from '../../components/HowdiRibbonMark.jsx';
import './HowdiFlockStage.css';
import './howdi-welcome.css';
import './founder-welcome-screen.css';
import { WELCOME_LIFECYCLE, WELCOME_PILLAR_DECOR, WELCOME_SCENES } from './HowdiFlockStage.jsx';

const DEFAULT_CHIPS = Object.freeze([
  'Find communities',
  'Share a story',
  'Connect with creators',
]);

const SOUND_DURATION = Object.freeze({ birds: 1350, rain: 4200 });

export default function FounderWelcomeScreen({
  theme = 'light',
  onToggleTheme,
  pillars,
  pillarIcons,
  pillarDesc,
  pillarSuggestions,
  brandIdentity = 'One identity. Many opportunities.',
  onSignIn,
  onCreateAccount,
  onSelectPillar,
  sparkInputRef,
  sparkQuery,
  sparkBusy,
  sparkGuide,
  onSparkFocus,
  onSparkBlur,
  onSparkQueryChange,
  onSubmitSparkGuide,
  onChooseSuggestion,
  onOpenSparkDestination,
  onNotice,
}) {
  // Null = approved Snowman with 3 birds; choosing a pillar reveals its bird scene.
  const [selectedSceneKey, setSelectedSceneKey] = useState(null);
  const [greeting, setGreeting] = useState(() =>
    WELCOME_LIFECYCLE.getGreeting(WELCOME_LIFECYCLE.getVisit())
  );
  const [reacting, setReacting] = useState(false);
  const [chattering, setChattering] = useState(false);
  const [soundStatus, setSoundStatus] = useState('');

  const soundPlayerRef = useRef(null);
  const reactTimerRef = useRef(null);
  const soundTimerRef = useRef(null);

  useEffect(() => {
    setGreeting(WELCOME_LIFECYCLE.getGreeting(WELCOME_LIFECYCLE.getVisit()));
    const player = WELCOME_LIFECYCLE.createSoundPlayer();
    soundPlayerRef.current = player;

    const handleVisibility = () => {
      if (document.hidden) {
        player.stop();
        window.clearTimeout(soundTimerRef.current);
        setChattering(false);
        setSoundStatus('');
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearTimeout(reactTimerRef.current);
      window.clearTimeout(soundTimerRef.current);
      player.dispose();
      soundPlayerRef.current = null;
    };
  }, []);

  const scene = selectedSceneKey ? WELCOME_SCENES[selectedSceneKey] : null;
  const activePillarTitle = scene?.name || null;
  const soundKind = useMemo(() => {
    const ctxSound = selectedSceneKey ? WELCOME_LIFECYCLE.getSound(selectedSceneKey, {}) : null;
    return ctxSound || 'birds';
  }, [selectedSceneKey]);

  const pulseArt = () => {
    setReacting(true);
    window.clearTimeout(reactTimerRef.current);
    reactTimerRef.current = window.setTimeout(() => setReacting(false), 850);
  };

  const resetToSnowman = () => {
    setSelectedSceneKey(null);
    soundPlayerRef.current?.stop();
    window.clearTimeout(soundTimerRef.current);
    setChattering(false);
    setSoundStatus('');
    pulseArt();
  };

  const handleChoosePillar = (pillarName) => {
    const key = pillarName.toLowerCase();
    if (!WELCOME_SCENES[key]) return;
    if (selectedSceneKey === key) {
      resetToSnowman();
      return;
    }
    setSelectedSceneKey(key);
    onSelectPillar?.(pillarName);
    pulseArt();
  };

  const handlePlaySound = async () => {
    const player = soundPlayerRef.current;
    if (!player) return;
    window.clearTimeout(soundTimerRef.current);
    setSoundStatus('');
    try {
      const started = await player.play(soundKind);
      if (started) {
        setChattering(true);
        setSoundStatus(soundKind === 'rain' ? 'Playing rain sounds…' : 'Playing bird chatter…');
        soundTimerRef.current = window.setTimeout(() => {
          setChattering(false);
          setSoundStatus('');
        }, SOUND_DURATION[soundKind] || 1350);
      } else {
        setSoundStatus('Audio playback unavailable.');
      }
    } catch {
      setChattering(false);
      setSoundStatus('Audio playback unavailable.');
    }
  };

  const handleChipClick = (text) => {
    const matched = pillars.find((p) => {
      const lower = text.toLowerCase();
      if (lower.includes('communit') || lower.includes('story') || lower.includes('creator')) return p === 'Connect';
      if (lower.includes('shop') || lower.includes('crochet') || lower.includes('artisan')) return p === 'Shop';
      if (lower.includes('electric') || lower.includes('worker') || lower.includes('job') || lower.includes('skill')) return p === 'Work';
      if (lower.includes('ride') || lower.includes('parcel') || lower.includes('mobilit')) return p === 'Move';
      if (lower.includes('learn') || lower.includes('course') || lower.includes('lesson')) return p === 'Learn';
      if (lower.includes('spark') || lower.includes('howdi') || lower.includes('guide')) return p === 'Spark';
      return false;
    });
    if (matched) {
      setSelectedSceneKey(matched.toLowerCase());
      pulseArt();
    }
    onChooseSuggestion?.(text);
  };

  const handleFormSubmit = (event) => {
    const q = String(sparkQuery || '').trim().toLowerCase();
    const matched = q ? pillars.find((p) => {
      if (p === 'Work' && /(electrician|worker|plumb|job|service|hire|clean|repair)/.test(q)) return true;
      if (p === 'Shop' && /(shop|crochet|buy|product|order|cart|store|artisan)/.test(q)) return true;
      if (p === 'Connect' && /(connect|friend|communit|story|creator|chat|message)/.test(q)) return true;
      if (p === 'Move' && /(move|ride|parcel|delivery|trip|transport)/.test(q)) return true;
      if (p === 'Learn' && /(learn|course|study|lesson|teacher|school|exam)/.test(q)) return true;
      if (p === 'Spark' && /(spark|ask|howdi|what|help|guide)/.test(q)) return true;
      return q.includes(p.toLowerCase());
    }) : null;
    if (matched) {
      setSelectedSceneKey(matched.toLowerCase());
      pulseArt();
    }
    onSubmitSparkGuide?.(event);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape' && selectedSceneKey) {
      event.preventDefault();
      resetToSnowman();
    }
  };

  const displayedChips = activePillarTitle
    ? (pillarSuggestions[activePillarTitle] || DEFAULT_CHIPS)
    : DEFAULT_CHIPS;

  const headingH2 = scene ? scene.headline : 'Meet the HOWDI flock';
  const bodyCopy = activePillarTitle
    ? `${activePillarTitle} — ${(pillarDesc[activePillarTitle] || []).join('. ')}.`
    : 'Choose a pillar to meet its bird and explore HOWDI.';

  return (
    <section
      className="hfv-flow hfv-welcome-flow hfw-card"
      aria-label="Welcome to HOWDI"
      onKeyDown={handleKeyDown}
    >
      <header className="hfw-header">
        <button
          type="button"
          className="hfw-brand"
          onClick={resetToSnowman}
          aria-label="HOWDI Welcome home"
        >
          <HowdiRibbonMark size={36} label="" />
          <strong>HOWDI</strong>
        </button>

        <div className="hfw-header-actions">
          <button
            type="button"
            className="hfw-signin-link"
            onClick={onSignIn}
          >
            Sign in
          </button>
          <button
            type="button"
            className="hfw-theme-btn"
            onClick={onToggleTheme}
            aria-label="Toggle light and dark mode"
          >
            {theme === 'light' ? '☾ Dark' : '☀ Light'}
          </button>
        </div>
      </header>

      <div className="hfw-body">
        {/* 1. Art Stage: Original Snowman + 3 Birds OR active Pillar Bird scene */}
        <div className="hfw-art-slot">
          <div
            className={`hfw-art-area art-area ${scene ? 'selected' : ''} ${reacting ? 'pulse' : ''} ${chattering ? 'connect-chatter' : ''}`.trim()}
            data-flock-scene={selectedSceneKey || 'snowman'}
          >
            <button
              type="button"
              className="tap-art hfw-tap-art"
              onClick={pulseArt}
              aria-label={scene ? `Interact with the ${scene.name} bird` : `Wave to HOWDI Snowman. ${greeting}`}
            >
              <div className="art-holder hfw-art-holder">
                {scene ? (
                  <>
                    <span
                      className="garden-svg"
                      aria-hidden="true"
                      dangerouslySetInnerHTML={{ __html: WELCOME_PILLAR_DECOR[selectedSceneKey] || '' }}
                    />
                    <span
                      key={selectedSceneKey}
                      className="main-svg"
                      dangerouslySetInnerHTML={{ __html: scene.svg }}
                    />
                  </>
                ) : (
                  <span
                    className="approved-welcome-art"
                    role="img"
                    aria-label={`HOWDI Snowman with three birds. ${greeting}`}
                  >
                    <span className="welcome-greeting">{greeting}</span>
                  </span>
                )}
              </div>
            </button>
            {scene && (
              <button
                type="button"
                className="hfw-back-snowman"
                onClick={resetToSnowman}
                aria-label="Return to HOWDI Snowman welcome scene"
              >
                ← Back to Snowman
              </button>
            )}
          </div>
        </div>

        {/* 2. Hero Greeting, CTA, Legal & Member Sign-in */}
        <div className="hfw-hero-slot">
          <div className="hfw-hero-text">
            <h1 className="hfw-title">Welcome to HOWDI</h1>
            <p className="hfw-subtitle">{brandIdentity}</p>
          </div>

          <div className="hfw-hero-cta">
            <button
              type="button"
              className="hfv-btn primary hfw-primary"
              onClick={onCreateAccount}
            >
              Create your HOWDI account
            </button>
            <p className="hfw-member-row hfw-member-tablet">
              Already a member?{' '}
              <button type="button" className="hfw-inline-link" onClick={onSignIn}>
                Log in
              </button>
            </p>
          </div>

          <p className="hfw-legal">
            By creating an account, you agree to HOWDI’s{' '}
            <button
              type="button"
              className="hfw-legal-link"
              onClick={() => onNotice?.('HOWDI Terms of Service apply to active customer accounts.')}
            >
              Terms of Service
            </button>{' '}
            and acknowledge our{' '}
            <button
              type="button"
              className="hfw-legal-link"
              onClick={() => onNotice?.('HOWDI Privacy Policy protects your identity and preferences.')}
            >
              Privacy Policy
            </button>.
          </p>

          <p className="hfw-member-row hfw-member-default">
            Already a member?{' '}
            <button type="button" className="hfw-inline-link" onClick={onSignIn}>
              Log in
            </button>
          </p>
        </div>

        {/* 3. Flock heading & Play birds control */}
        <div className="hfw-flock-head-slot">
          <div className="hfw-flock-top">
            <div className="hfw-flock-heading-group">
              {scene && <span className="hfw-scene-pill">{scene.name} · {scene.eyebrow}</span>}
              <h2 className="hfw-h2">{headingH2}</h2>
            </div>

            <button
              type="button"
              className={`howdi-sound hfw-sound-btn ${chattering ? 'playing' : ''}`.trim()}
              onClick={handlePlaySound}
              aria-label={soundKind === 'rain' ? 'Play rain sounds' : 'Play birds'}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10" />
              </svg>
              <span>{soundKind === 'rain' ? 'Play rain' : 'Play birds'}</span>
            </button>
          </div>

          <p className="hfw-desc" role="status" aria-live="polite" aria-atomic="true">
            {bodyCopy}
            {soundStatus ? ` · ${soundStatus}` : ''}
          </p>
        </div>

        {/* 4. Six Pillar Tiles: 3x2 mobile/desktop, 1x6 tablet */}
        <div className="hfw-pillars-slot">
          <div className="hfv-pillar-grid hfw-pillars" role="group" aria-label="HOWDI six pillars">
            {pillars.map((p) => {
              const isSelected = selectedSceneKey === p.toLowerCase();
              return (
                <button
                  type="button"
                  key={p}
                  aria-pressed={isSelected}
                  onClick={() => handleChoosePillar(p)}
                  className={`hfv-pillar-tile hfw-pillar-btn ${isSelected ? 'selected' : ''}`}
                >
                  <span className="hfw-pillar-icon" aria-hidden="true">
                    <HowdiIcon name={pillarIcons[p]} size={21} />
                  </span>
                  <strong>{p}</strong>
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Chips & Guided Search */}
        <div className="hfw-bottom-band">
          <div className="hfv-word-drops hfw-chips" role="group" aria-label="Quick suggestions">
            {displayedChips.map((s) => (
              <button
                key={s}
                type="button"
                className="hfv-word-chip hfw-chip"
                onClick={() => handleChipClick(s)}
                aria-label={`Ask: ${s}`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="hfw-search-wrap">
            <form
              className="hfv-spark-form hfw-search-form"
              onSubmit={handleFormSubmit}
              aria-label="Ask the HOWDI guide"
              aria-busy={sparkBusy}
            >
              <label className="hfw-sr-only" htmlFor="hfv-spark-question">Ask Spark about HOWDI</label>
              <div className="hfw-search-pill">
                <input
                  ref={sparkInputRef}
                  id="hfv-spark-question"
                  type="text"
                  autoComplete="off"
                  value={sparkQuery}
                  onFocus={onSparkFocus}
                  onBlur={onSparkBlur}
                  onChange={(event) => onSparkQueryChange?.(event.target.value)}
                  placeholder="Try: Find an electrician"
                  aria-label="Try: Find an electrician"
                  aria-invalid={sparkGuide?.kind === 'error'}
                  readOnly={sparkBusy}
                />
                <button
                  type="submit"
                  className="hfw-search-submit"
                  aria-label="Send question to HOWDI guide"
                  aria-disabled={sparkBusy}
                >
                  {sparkBusy ? '…' : '→'}
                </button>
              </div>
            </form>

            {sparkGuide && (
              <div
                className={`hfv-spark-reply hfw-spark-reply ${sparkGuide.kind}`}
                data-guide-state={sparkGuide.kind}
                role={sparkGuide.kind === 'error' ? 'alert' : 'status'}
                aria-live={sparkGuide.kind === 'error' ? 'assertive' : 'polite'}
                aria-atomic="true"
              >
                <span className="hfv-spark-guide-label">HOWDI guide · local navigation · no live AI request</span>
                <p>{sparkGuide.text}</p>
                {(sparkGuide.pillar || sparkGuide.kind === 'unavailable') && (
                  <button
                    type="button"
                    className="hfv-spark-open"
                    onClick={onOpenSparkDestination}
                  >
                    Open {sparkGuide.pillar || 'Spark'} in HOWDI <span aria-hidden="true">→</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
