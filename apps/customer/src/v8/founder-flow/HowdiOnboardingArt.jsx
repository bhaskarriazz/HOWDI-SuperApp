import { useId } from 'react';
import { PILLARS } from './founderAuthApi.mjs';

export const ASSISTANT_STYLES = Object.freeze([
  { key: 'blue', name: 'Sky Blue', tone: 'Calm & classic HOWDI sky', crest: '#38bdf8', body: '#eef6ff', accent: '#1d4ed8', scarf: '#0ea5e9', badgeBg: '#e0f2fe', badgeInk: '#0369a1' },
  { key: 'mint', name: 'Meadow Mint', tone: 'Fresh, peaceful & grounded', crest: '#34d399', body: '#ecfdf5', accent: '#047857', scarf: '#10b981', badgeBg: '#d1fae5', badgeInk: '#065f46' },
  { key: 'violet', name: 'Twilight Spark', tone: 'Thoughtful & creative glow', crest: '#a78bfa', body: '#f5f3ff', accent: '#6d28d9', scarf: '#8b5cf6', badgeBg: '#ede9fe', badgeInk: '#5b21b6' },
  { key: 'amber', name: 'Morning Sun', tone: 'Warm, bright & welcoming', crest: '#fbbf24', body: '#fffbeb', accent: '#b45309', scarf: '#f59e0b', badgeBg: '#fef3c7', badgeInk: '#92400e' },
]);

export const PASS_FINISHES = Object.freeze([
  { key: 'horizon', label: 'Horizon Sky' },
  { key: 'flock', label: 'Flock Crest' },
  { key: 'clean', label: 'Clean Classic' },
]);

const PILLAR_PHRASE = Object.freeze({
  Connect: 'connect with communities',
  Shop: 'explore shopping opportunities',
  Spark: 'discover smarter assistance',
  Move: 'plan rides and mobility',
  Work: 'discover meaningful work',
  Learn: 'learn and grow new skills',
});

export function styleMeta(styleKey = 'blue') {
  return ASSISTANT_STYLES.find((s) => s.key === styleKey) || ASSISTANT_STYLES[0];
}

function joinNatural(items) {
  if (!items.length) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/**
 * Generates warm, natural English summary copy tailored to any combination of selected pillars.
 */
export function buildPersonalizedSummary(selected = [], variant = 'pass') {
  const ordered = PILLARS.filter((p) => selected.includes(p));
  if (!ordered.length) {
    return variant === 'pillars'
      ? 'All six pillars stay available — your HOWDI space is simply tuned to your interests.'
      : 'Your space is ready — explore communities, stores, guidance, mobility, work, and learning anytime.';
  }
  const has = (p) => ordered.includes(p);
  if (ordered.length === 2) {
    if (has('Connect') && has('Shop')) return 'You’re all set to connect with communities and explore shopping opportunities across HOWDI.';
    if (has('Learn') && has('Work')) return 'Your HOWDI journey is ready to help you learn, grow, and discover meaningful work.';
    if (has('Spark') && has('Move')) return 'Ask HOWDI is now tuned to help you explore smarter assistance and mobility.';
  }
  if (ordered.length === 1) {
    const single = {
      Connect: 'All six pillars stay available — your space is tuned first for meeting people, sharing stories, and communities.',
      Shop: 'All six pillars stay available — your space is tuned first for discovering local makers, products, and stores.',
      Spark: 'All six pillars stay available — Ask HOWDI is tuned to help you navigate and find what matters most.',
      Move: 'All six pillars stay available — your space is tuned first for rides, routes, and parcel journeys.',
      Work: 'All six pillars stay available — your space is tuned first for showcasing skills and finding work.',
      Learn: 'All six pillars stay available — your space is tuned first for courses, teachers, and new skills.',
    }[ordered[0]];
    if (single) return single;
  }
  if (ordered.length === PILLARS.length) {
    return 'All six pillars are prioritized — your HOWDI space is tuned for connection, shopping, guidance, mobility, work, and learning.';
  }
  const phrases = ordered.map((p) => PILLAR_PHRASE[p]);
  return variant === 'pillars'
    ? `All six pillars stay available — your space is tuned to help you ${joinNatural(phrases)}.`
    : `You’re all set to ${joinNatural(phrases)} across HOWDI.`;
}

export function buildAssistantGreeting(name = 'Ask HOWDI', selected = []) {
  const cleanName = String(name || '').trim() || 'Ask HOWDI';
  const ordered = PILLARS.filter((p) => selected.includes(p));
  if (!ordered.length) return `Hi! I’m ${cleanName}, ready to help you find your way around HOWDI.`;
  return `Hi! I’m ${cleanName} — tuned for ${joinNatural(ordered)} whenever you need a hand.`;
}

export function formatJoinedTimestamp(rawDate) {
  if (!rawDate) return '';
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return '';
  const datePart = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(date);
  const timePart = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(date);
  return `${datePart} · ${timePart}`;
}

/**
 * Peaceful HOWDI Snowman + Birds + Helper Bot visual family shared across onboarding & Home.
 */
export function HowdiAssistantCharacter({ styleKey = 'blue', size = 'lg', state = 'idle', className = 'howdi-bot', onClick }) {
  const uid = useId().replace(/:/g, '');
  const meta = styleMeta(styleKey);
  const isCompact = size === 'sm' || size === 'small';
  const stateLabel = ({
    idle: 'ready to help',
    greeting: 'greeting you',
    thinking: 'considering your preferences',
    success: 'happy to help',
    error: 'ready to help you recover',
  })[state] || 'ready to help';

  return (
    <div
      className={`${className} ${isCompact ? 'is-compact' : 'is-hero'} style-${meta.key}`}
      data-state={state}
      role="img"
      aria-label={`Ask HOWDI helper in ${meta.name} style, ${stateLabel}`}
      onClick={onClick}
    >
      <svg viewBox="0 0 220 210" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={`${uid}-halo`} cx="50%" cy="46%" r="50%">
            <stop offset="0%" stopColor={meta.crest} stopOpacity=".36" />
            <stop offset="100%" stopColor={meta.crest} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-shell`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor={meta.body} />
          </linearGradient>
          <linearGradient id={`${uid}-visor`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#122b54" />
            <stop offset="100%" stopColor="#0b1a36" />
          </linearGradient>
        </defs>
        <circle cx="110" cy="108" r="88" fill={`url(#${uid}-halo)`} />
        <ellipse cx="110" cy="186" rx="54" ry="10" fill="#1e498a" opacity=".11" />
        {/* Tiny soaring bird companion beside helper bot */}
        <g className="howdi-bot-bird" transform="translate(154 34) rotate(-8)">
          <path d="M2 15 Q-14 3 -20 -4 Q-6 -2 6 4Z" fill={meta.scarf} />
          <ellipse cx="11" cy="13" rx="14" ry="9" fill={meta.crest} />
          <path d="M4 9 Q10 -9 22 -12 Q22 1 16 11Z" fill={meta.accent} opacity=".88" />
          <circle cx="23" cy="6" r="7" fill={meta.crest} />
          <path d="M29 5 L36 8 L29 10Z" fill="#ffad52" />
          <circle cx="25" cy="4" r="1.4" fill="#0f284c" />
        </g>
        {/* Spark antenna */}
        <path d="M110 38 V23" stroke={meta.accent} strokeWidth="4" strokeLinecap="round" />
        <path d="M110 11 l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#f7be56" />
        {/* Side helper wings */}
        <path className="howdi-bot-wing-left" d="M56 122 C35 123 30 144 43 154 C51 157 58 145 60 132Z" fill={meta.crest} opacity=".92" />
        <path className="howdi-bot-wing-right" d="M164 122 C185 123 190 144 177 154 C169 157 162 145 160 132Z" fill={meta.crest} opacity=".92" />
        {/* Lower rounded body + HOWDI scarf accent */}
        <ellipse cx="110" cy="146" rx="50" ry="38" fill={`url(#${uid}-shell)`} stroke={meta.crest} strokeWidth="3.5" />
        <path d="M68 121 q42 18 84 0 l-4 13 q-38 16-76 0Z" fill={meta.accent} />
        <path d="M133 128 l11 32 -16 5 -5 -31Z" fill={meta.scarf} />
        {/* Head */}
        <rect x="60" y="38" width="100" height="82" rx="41" fill={`url(#${uid}-shell)`} stroke={meta.crest} strokeWidth="3.5" />
        {/* Friendly visor face with bright eyes */}
        <rect x="73" y="57" width="74" height="40" rx="20" fill={`url(#${uid}-visor)`} />
        <circle className="howdi-bot-eye" cx="94" cy="76" r="6.5" fill={meta.crest} />
        <circle cx="96" cy="74" r="2.1" fill="#ffffff" />
        <circle className="howdi-bot-eye" cx="126" cy="76" r="6.5" fill={meta.crest} />
        <circle cx="128" cy="74" r="2.1" fill="#ffffff" />
        <path d="M103 85 q7 6 14 0" fill="none" stroke="#a5e4ff" strokeWidth="2.6" strokeLinecap="round" />
        {/* Soft rosy cheeks & belly crest */}
        <circle cx="80" cy="87" r="4.5" fill="#f9a8d4" opacity=".45" />
        <circle cx="140" cy="87" r="4.5" fill="#f9a8d4" opacity=".45" />
        <circle cx="110" cy="153" r="10" fill={meta.badgeBg} stroke={meta.crest} strokeWidth="2" />
        <path d="M106 151 q4 5 8 0" fill="none" stroke={meta.accent} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/**
 * Combined natural storybook scene for Screen 1 ("What brings you to HOWDI?").
 * Combines selected pillar visuals harmoniously around one waving HOWDI Snowman + birds scene.
 */
export function HowdiStoryPillarScene({ selected = [], activePillar = 'Connect' }) {
  const uid = useId().replace(/:/g, '');
  const has = (p) => selected.includes(p);
  const count = selected.length;
  const bubbleText = count === 0
    ? 'Pick your worlds!'
    : count === 1
      ? `${selected[0]} ready!`
      : `${count} tuned for you`;

  return (
    <div className="hos-scene" role="img" aria-label={`HOWDI Snowman and birds personalized for ${count ? selected.join(', ') : 'getting started'}`}>
      <svg viewBox="0 0 560 320" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f5fbff" />
            <stop offset=".55" stopColor="#dceeff" />
            <stop offset="100%" stopColor="#ebf8ff" />
          </linearGradient>
          <linearGradient id={`${uid}-hill`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#d8f2d9" />
            <stop offset=".5" stopColor="#bfead4" />
            <stop offset="100%" stopColor="#d5f3e7" />
          </linearGradient>
          <linearGradient id={`${uid}-snow`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#d2e8ff" />
          </linearGradient>
        </defs>

        <rect width="560" height="320" rx="24" fill={`url(#${uid}-sky)`} />
        <circle cx="468" cy="70" r="40" fill="#fff0b3" opacity=".88" />
        {/* Soft clouds */}
        <g fill="#ffffff" opacity=".85">
          <ellipse cx="95" cy="64" rx="44" ry="14" />
          <ellipse cx="116" cy="54" rx="24" ry="17" />
          <ellipse cx="360" cy="84" rx="34" ry="11" />
        </g>

        {/* Rolling green meadow + sprouts */}
        <path d="M0 264 Q130 226 270 256 T560 236 V320 H0Z" fill={`url(#${uid}-hill)`} />
        <g stroke="#50a36f" strokeWidth="4" fill="none" strokeLinecap="round">
          <path d="M58 292 q-2-18 1-30" /><path d="M59 272 q-14-14-24-4 q9 9 24 4Z" fill="#70c98e" stroke="none" />
          <path d="M500 286 q-2-18 1-30" /><path d="M501 266 q16-14 25-3 q-9 9-25 3Z" fill="#70c98e" stroke="none" />
        </g>

        {/* Pillar 4: Move — gentle winding path & gliding speed bird at bottom/left */}
        {has('Move') && (
          <g className="hos-layer">
            <path d="M24 295 Q115 268 188 282" stroke="#8ec8ee" strokeWidth="4" strokeDasharray="6 7" fill="none" />
            <g transform="translate(86 196)">
              <path d="M-24 6 H-48 M-20 14 H-42" stroke="#53a4e3" strokeWidth="3.5" strokeLinecap="round" opacity=".75" />
              <path d="M-12 8 L-30 -4 L-10 -6Z" fill="#3b82f6" />
              <ellipse cx="4" cy="6" rx="20" ry="12" fill="#81d4fa" stroke="#2563eb" strokeOpacity=".22" strokeWidth="2" />
              <circle cx="22" cy="-2" r="11" fill="#a8e3ff" />
              <path d="M12 -8 Q22 -14 31 -7" stroke="#2563eb" strokeWidth="4" fill="none" strokeLinecap="round" />
              <path d="M31 -3 L43 1 L31 4Z" fill="#ffac53" />
              <circle cx="25" cy="-4" r="2" fill="#102b53" />
            </g>
          </g>
        )}

        {/* Pillar 3: Spark — starry helper orb / glowing lightbulb spark above snowman left */}
        {has('Spark') && (
          <g className="hos-layer">
            <circle cx="152" cy="112" r="32" fill="#b4c6ff" opacity=".24" />
            <g fill="#f5bd55">
              <path d="M132 76 l4 9 9 3 -9 3 -4 9 -4-9 -9-3 9-3Z" />
              <circle cx="180" cy="86" r="3.5" />
              <path d="M385 112 l3 7 7 3 -7 3 -3 7 -3-7 -7-3 7-3Z" />
            </g>
            {/* Friendly floating helper-bird in Spark tint */}
            <g transform="translate(152 122)">
              <ellipse cx="0" cy="4" rx="18" ry="12" fill="#b6b7ff" stroke="#625fd8" strokeOpacity=".3" strokeWidth="2" />
              <circle cx="15" cy="-4" r="11" fill="#d8d1ff" />
              <path d="M24 -5 L34 -1 L24 2Z" fill="#ffac53" />
              <circle cx="18" cy="-6" r="2" fill="#102b53" />
              <path d="M-6 2 Q0 -16 14 -12 Q12 2 -6 2Z" fill="#7c6be6" />
            </g>
          </g>
        )}

        {/* Central Friendly HOWDI Snowman Guide (continuity from Welcome & Auth) */}
        <g transform="translate(275 186)">
          <ellipse cx="0" cy="88" rx="64" ry="9" fill="#2c5ba1" opacity=".12" />
          {/* Left arm */}
          <path d="M-46 22 Q-70 6 -78 14" stroke="#6aa9dc" strokeWidth="7" strokeLinecap="round" fill="none" />
          {/* Right waving arm */}
          <path d="M46 22 Q68 -2 78 -24" stroke="#6aa9dc" strokeWidth="7" strokeLinecap="round" fill="none" />
          <path d="M77 -24 L74 -37 M77 -24 L89 -31" stroke="#6aa9dc" strokeWidth="5" strokeLinecap="round" fill="none" />
          {/* Snowman lower & upper */}
          <ellipse cx="0" cy="44" rx="54" ry="42" fill={`url(#${uid}-snow)`} stroke="#9dc7f7" strokeWidth="3" />
          <circle cx="0" cy="-14" r="42" fill={`url(#${uid}-snow)`} stroke="#9dc7f7" strokeWidth="3" />
          {/* Blue Scarf */}
          <path d="M-38 14 Q0 28 38 14 L32 25 Q0 37 -32 25Z" fill="#1f5af6" />
          <path d="M20 20 L27 56 L11 60 L9 24Z" fill="#3b82f6" />
          {/* Face */}
          <circle cx="-15" cy="-21" r="4.3" fill="#12315c" />
          <circle cx="15" cy="-21" r="4.3" fill="#12315c" />
          <circle cx="-14" cy="-22.5" r="1.4" fill="#fff" />
          <circle cx="16" cy="-22.5" r="1.4" fill="#fff" />
          <path d="M-1 -15 L23 -10 L-1 -5Z" fill="#fca35b" />
          <path d="M-13 2 Q0 12 14 2" fill="none" stroke="#1e4981" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="-22" cy="-7" r="5" fill="#f5a9c8" opacity=".52" />
          <circle cx="22" cy="-7" r="5" fill="#f5a9c8" opacity=".52" />
          <circle cx="0" cy="46" r="4" fill="#2e67b8" />
          <circle cx="0" cy="64" r="3.5" fill="#2e67b8" />
        </g>

        {/* Speech bubble reacting to selection */}
        <g transform="translate(345 48)">
          <rect x="0" y="0" width="144" height="36" rx="18" fill="#ffffff" stroke="#a8cdf9" strokeWidth="2" />
          <path d="M16 34 L4 44 L28 36Z" fill="#ffffff" stroke="#a8cdf9" strokeWidth="2" strokeLinejoin="round" />
          <rect x="10" y="30" width="26" height="8" fill="#ffffff" />
          <text x="72" y="23" textAnchor="middle" fill="#0047d9" fontSize="13.5" fontWeight="800" fontFamily="system-ui, sans-serif">
            {bubbleText}
          </text>
        </g>

        {/* Pillar 1: Connect — friendly sky & mint birds chatting on branch/sky right-top */}
        {(has('Connect') || count === 0) && (
          <g className="hos-layer" transform="translate(88 76)">
            <ellipse cx="0" cy="8" rx="18" ry="12" fill="#84c8f2" stroke="#2863af" strokeOpacity=".22" strokeWidth="2" />
            <circle cx="15" cy="0" r="10.5" fill="#b3e3ff" />
            <path d="M24 -1 L34 2 L24 5Z" fill="#ffac53" />
            <circle cx="17.5" cy="-2" r="2" fill="#102b53" />
            <ellipse cx="48" cy="14" rx="16" ry="10.5" fill="#89daca" stroke="#248f96" strokeOpacity=".24" strokeWidth="2" />
            <circle cx="35" cy="7" r="9.5" fill="#b8f0e3" />
            <path d="M27 6 L19 9 L27 11Z" fill="#ffac53" />
            <circle cx="33" cy="5" r="1.8" fill="#102b53" />
          </g>
        )}

        {/* Pillar 2: Shop — stylized tote & craft bluebird on right meadow */}
        {has('Shop') && (
          <g className="hos-layer" transform="translate(425 142)">
            <rect x="18" y="28" width="32" height="30" rx="5" fill="#3b82f6" stroke="#1e40af" strokeWidth="2" />
            <path d="M27 28 Q34 15 41 28" fill="none" stroke="#dbeafe" strokeWidth="3" />
            <circle cx="0" cy="8" r="11" fill="#a8ddfa" />
            <ellipse cx="-14" cy="16" rx="17" ry="11" fill="#8ccdf5" />
            <path d="M9 7 L19 10 L9 13Z" fill="#ffac53" />
            <circle cx="3" cy="6" r="2" fill="#102b53" />
            <rect x="38" y="-2" width="32" height="17" rx="5" fill="#ffd97d" stroke="#d99b26" strokeWidth="1.5" />
            <text x="54" y="10" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#7c4d08" fontFamily="system-ui, sans-serif">SHOP</text>
          </g>
        )}

        {/* Pillar 5: Work — wise glasses bird & neat briefcase right lower */}
        {has('Work') && (
          <g className="hos-layer" transform="translate(390 232)">
            <rect x="30" y="6" width="36" height="26" rx="5" fill="#4175bc" />
            <path d="M40 6 V0 H56 V6" fill="none" stroke="#1e498a" strokeWidth="3" />
            <ellipse cx="0" cy="8" rx="18" ry="12" fill="#9cd1ea" />
            <circle cx="14" cy="0" r="10.5" fill="#c1e7f7" />
            <circle cx="12" cy="-2" r="4.5" fill="none" stroke="#1e3a8a" strokeWidth="1.6" />
            <circle cx="21" cy="-2" r="4.5" fill="none" stroke="#1e3a8a" strokeWidth="1.6" />
            <path d="M25 -1 L34 2 L25 5Z" fill="#ffac53" />
          </g>
        )}

        {/* Pillar 6: Learn — cute mortarboard owl & open book bottom center-left */}
        {has('Learn') && (
          <g className="hos-layer" transform="translate(178 242)">
            <ellipse cx="0" cy="8" rx="17" ry="15" fill="#7fb5ec" />
            <ellipse cx="-6" cy="4" rx="6" ry="7" fill="#eef7ff" />
            <ellipse cx="6" cy="4" rx="6" ry="7" fill="#eef7ff" />
            <circle cx="-5" cy="4" r="2.2" fill="#1e3a8a" />
            <circle cx="5" cy="4" r="2.2" fill="#1e3a8a" />
            <path d="M0 9 L-3 13 L3 13Z" fill="#f4a45c" />
            <path d="M-15 -7 L0 -14 L15 -7 L0 -1Z" fill="#174893" />
            <path d="M-16 20 Q-8 16 0 21 Q8 16 16 20 V31 Q8 27 0 31 Q-8 27 -16 31Z" fill="#ffffff" stroke="#3978c4" strokeWidth="2" />
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * Celebration & success variation for Screen 3 ("Congratulations! Your HOWDI Pass is Ready").
 * Distinct from Welcome & Screen 1 — festive stars, dawn glow, smiling Snowman & celebrating birds.
 */
export function HowdiPassCelebrationScene({ styleKey = 'blue', selected = [] }) {
  const uid = useId().replace(/:/g, '');
  const meta = styleMeta(styleKey);
  const count = selected.length;

  return (
    <div className="hos-celebrate" role="img" aria-label={`Celebration illustration welcoming you to HOWDI (${meta.name} theme)`}>
      <svg viewBox="0 0 460 190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#eff7ff" />
            <stop offset="100%" stopColor={meta.badgeBg} />
          </linearGradient>
        </defs>
        <rect width="460" height="190" rx="22" fill={`url(#${uid}-bg)`} />
        <path d="M0 156 Q120 132 235 152 T460 140 V190 H0Z" fill="#c8edd5" opacity=".7" />
        {/* Celebration sparkles & confetti stars */}
        <g fill="#f5bd42">
          <path d="M58 46 l4 9 9 3 -9 3 -4 9 -4-9 -9-3 9-3Z" />
          <path d="M398 42 l4 9 9 3 -9 3 -4 9 -4-9 -9-3 9-3Z" />
          <circle cx="110" cy="34" r="4" fill={meta.crest} />
          <circle cx="348" cy="30" r="4" fill="#f472b6" />
          <circle cx="88" cy="112" r="3" fill="#34d399" />
          <circle cx="372" cy="114" r="3.5" fill={meta.accent} />
        </g>
        {/* Two cheering birds holding a congratulatory ribbon */}
        <g transform="translate(116 68)">
          <ellipse cx="0" cy="4" rx="19" ry="12" fill="#7bc6f6" />
          <circle cx="15" cy="-4" r="10" fill="#a8e0ff" />
          <path d="M-8 0 Q-2 -20 12 -15 Q10 -2 -8 0Z" fill="#2563eb" />
          <path d="M24 -5 L34 -1 L24 2Z" fill="#ffac53" />
          <circle cx="18" cy="-6" r="2" fill="#102b53" />
        </g>
        <g transform="translate(344 68) scale(-1 1)">
          <ellipse cx="0" cy="4" rx="19" ry="12" fill="#89daca" />
          <circle cx="15" cy="-4" r="10" fill="#b8f0e3" />
          <path d="M-8 0 Q-2 -20 12 -15 Q10 -2 -8 0Z" fill="#0d9488" />
          <path d="M24 -5 L34 -1 L24 2Z" fill="#ffac53" />
          <circle cx="18" cy="-6" r="2" fill="#102b53" />
        </g>
        {/* Cheering HOWDI Snowman helper with tiny HOWDI ribbon badge */}
        <g transform="translate(230 118)">
          <path d="M-32 10 Q-50 -10 -56 -24" stroke="#6aa9dc" strokeWidth="6" strokeLinecap="round" fill="none" />
          <path d="M32 10 Q50 -10 56 -24" stroke="#6aa9dc" strokeWidth="6" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="30" rx="38" ry="30" fill="#ffffff" stroke={meta.crest} strokeWidth="3" />
          <circle cx="0" cy="-12" r="29" fill="#ffffff" stroke={meta.crest} strokeWidth="3" />
          <path d="M-26 8 Q0 19 26 8 L22 16 Q0 25 -22 16Z" fill={meta.accent} />
          <circle cx="-10" cy="-16" r="3.2" fill="#12315c" />
          <circle cx="10" cy="-16" r="3.2" fill="#12315c" />
          <path d="M-1 -12 L15 -9 L-1 -6Z" fill="#fca35b" />
          <path d="M-9 -1 Q0 6 10 -1" fill="none" stroke="#1e4981" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="0" cy="32" r="8" fill={meta.badgeBg} />
          <text x="0" y="35" textAnchor="middle" fontSize="9.5" fontWeight="900" fill={meta.accent} fontFamily="system-ui, sans-serif">✓</text>
        </g>
        {/* Subtle personalized pill on banner */}
        <rect x="165" y="16" width="130" height="24" rx="12" fill="#ffffff" stroke={meta.crest} strokeWidth="1.5" />
        <text x="230" y="32" textAnchor="middle" fontSize="11" fontWeight="800" fill={meta.accent} fontFamily="system-ui, sans-serif">
          Identity Ready
        </text>
      </svg>
    </div>
  );
}
