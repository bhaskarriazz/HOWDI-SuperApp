import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Companion } from '../../founder-flow/FounderDesktopShell.jsx';
import './SparkLivingGreetingPrototype.css';

/**
 * HOWDI Spark Living Greetings Concept Prototype
 * 
 * Requirements:
 * - Brief typewriter reveal with blinking cursor that fades out once finished.
 * - Time-of-day awareness (morning, afternoon, evening, night).
 * - Seasonal & weather ambient cues with graceful offline fallback.
 * - Sits alongside approved HOWDI Companion.
 * - Respects prefers-reduced-motion (instant display).
 * - No infinite loops, no autoplay audio, zero external API costs.
 * - Isolated concept for Founder review (not merged to production Home).
 */

const TIME_GREETINGS = {
  morning: [
    'Good morning',
    'Morning! Great to see you',
    'Good morning! New opportunities await'
  ],
  afternoon: [
    'Good afternoon',
    'Hope your day is going well',
    'Afternoon! Check out what’s new'
  ],
  evening: [
    'Good evening',
    'Catch up with your circle tonight',
    'Evening! Unwind and explore'
  ],
  night: [
    'Good night',
    'Restful evening ahead',
    'Late hours? We’re right here'
  ]
};

function getTimePeriod(hour) {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

function getSeason(month) {
  if (month >= 2 && month <= 4) return { name: 'Spring', icon: '🌸' };
  if (month >= 5 && month <= 7) return { name: 'Summer', icon: '☀️' };
  if (month >= 8 && month <= 10) return { name: 'Autumn', icon: '🍂' };
  return { name: 'Winter', icon: '❄️' };
}

export default function SparkLivingGreetingPrototype({
  userName = 'Sam',
  simulatedHour = null,
  simulatedTheme = 'light',
  prefersReducedMotion = false,
  onOpenLocation = () => {},
  onOpenCustomise = () => {}
}) {
  const currentHour = simulatedHour !== null ? simulatedHour : new Date().getHours();
  const period = getTimePeriod(currentHour);
  const now = new Date();
  const season = useMemo(() => getSeason(now.getMonth()), []);
  
  const targetGreeting = useMemo(() => {
    const list = TIME_GREETINGS[period];
    const base = list[0];
    return userName ? `${base}, ${userName}` : base;
  }, [period, userName]);

  const [displayedText, setDisplayedText] = useState(prefersReducedMotion ? targetGreeting : '');
  const [isTypingComplete, setIsTypingComplete] = useState(prefersReducedMotion);
  const indexRef = useRef(0);

  // Typewriter effect
  useEffect(() => {
    if (prefersReducedMotion) {
      setDisplayedText(targetGreeting);
      setIsTypingComplete(true);
      return;
    }

    setDisplayedText('');
    setIsTypingComplete(false);
    indexRef.current = 0;

    const timer = setInterval(() => {
      indexRef.current += 1;
      setDisplayedText(targetGreeting.slice(0, indexRef.current));
      if (indexRef.current >= targetGreeting.length) {
        clearInterval(timer);
        setIsTypingComplete(true);
      }
    }, 40);

    return () => clearInterval(timer);
  }, [targetGreeting, prefersReducedMotion]);

  const dateString = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });

  return (
    <div className={`spark-living-greeting-card ${simulatedTheme}`}>
      {/* Top Meta Bar */}
      <div className="slg-topbar">
        <div className="slg-date-tag">
          <svg className="slg-cal-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
            <line x1="16" y1="2" x2="16" y2="6"/>
            <line x1="8" y1="2" x2="8" y2="6"/>
            <line x1="3" y1="10" x2="21" y2="10"/>
          </svg>
          <span>{dateString}</span>
          <span className="slg-season-badge" title={`${season.name} season`}>{season.icon} {season.name}</span>
        </div>

        <div className="slg-actions">
          <button type="button" className="slg-action-btn" onClick={onOpenLocation} title="Add location">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
            <span>Add location</span>
          </button>
          <button type="button" className="slg-action-btn" onClick={onOpenCustomise} title="Customise Home">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <line x1="4" y1="21" x2="4" y2="14"/>
              <line x1="4" y1="10" x2="4" y2="3"/>
              <line x1="12" y1="21" x2="12" y2="12"/>
              <line x1="12" y1="8" x2="12" y2="3"/>
              <line x1="20" y1="21" x2="20" y2="16"/>
              <line x1="20" y1="12" x2="20" y2="3"/>
              <line x1="1" y1="14" x2="7" y2="14"/>
              <line x1="9" y1="8" x2="15" y2="8"/>
              <line x1="17" y1="16" x2="23" y2="16"/>
            </svg>
            <span>Customise Home</span>
          </button>
        </div>
      </div>

      {/* Main Living Greeting Row */}
      <div className="slg-hero-row">
        <div className="slg-text-col">
          <h1 className="slg-title" aria-live="polite">
            <span className="slg-typed-text">{displayedText}</span>
            {!isTypingComplete && <span className="slg-cursor" aria-hidden="true">|</span>}
          </h1>
          <p className="slg-ambient-sub">
            {period === 'morning' && 'Here’s what’s happening in your community today.'}
            {period === 'afternoon' && 'Stay updated with your spaces, learning and bookings.'}
            {period === 'evening' && 'Relax and catch up on stories and conversations.'}
            {period === 'night' && 'HOWDI stays active whenever inspiration strikes.'}
          </p>
        </div>

        {/* Approved HOWDI Companion */}
        <div className="slg-companion-anchor">
          <Companion small={true} aura={period === 'morning' ? 'amber' : period === 'afternoon' ? 'blue' : 'violet'} />
        </div>
      </div>
    </div>
  );
}
