import { useState } from 'react';
import './founder-auth-screen.css';

const identity = 'One identity. Many opportunities.';

export default function FounderAuthScreen({
  signup, theme, onToggleTheme, onWelcome, onSwitchScreen, googleHref, onPasskey,
  name, onNameChange, identifier, onIdentifierChange, password, onPasswordChange,
  busy, notice, onDismissNotice,
  onEmailCode, onPasswordLogin, challenge, digits, boxes, onDigitChange, onVerify,
  onResend, resendLeft, onChangeEmail,
}) {
  const [usePassword, setUsePassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const passwordMode = !signup && usePassword;
  const heading = signup ? 'Create your HOWDI account' : 'Welcome back to HOWDI';
  const greeting = signup ? 'Join the HOWDI flock!' : 'Welcome back!';

  return (
    <section className="hfa-card" aria-labelledby="hfa-heading" data-howdi-auth={signup ? 'signup' : 'login'}>
      <header className="hfa-header">
        <button className="hfa-brand" type="button" onClick={onWelcome} disabled={busy} aria-label="HOWDI Welcome">
          <span className="hfa-approved-mark" aria-hidden="true" />
          <strong>HOWDI</strong>
        </button>
        <button className="hfa-theme" type="button" onClick={onToggleTheme} aria-label="Toggle light and dark mode">
          {theme === 'light' ? 'Dark' : 'Light'}
        </button>
      </header>
      <div className="hfa-body">
        <div className="hfa-intro">
          <div className="hfa-flock" role="img" aria-label={`HOWDI Snowman with three birds. ${greeting}`}>
            <span className="hfa-greeting" aria-hidden="true">{greeting}</span>
          </div>
          <h1 id="hfa-heading">{heading}</h1>
          <p>{identity}</p>
        </div>

        <div className="hfa-content">
          {notice && <div className="hfa-notice" role="alert">
            <span>{notice}</span>
            <button type="button" aria-label="Dismiss message" onClick={onDismissNotice}>×</button>
          </div>}
          {challenge ? (
            <form className="hfa-form" onSubmit={onVerify} aria-busy={busy}>
              <h2>Check your email</h2>
              <p>Enter the four-digit code sent to <strong>{challenge.address}</strong>.</p>
              <div className="hfa-code" role="group" aria-label="Four-digit email code">
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(element) => { boxes.current[index] = element; }}
                    aria-label={`Digit ${index + 1}`}
                    inputMode="numeric"
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    maxLength={4}
                    value={digit}
                    readOnly={busy}
                    onChange={(event) => onDigitChange(index, event.target.value)}
                    onPaste={(event) => {
                      event.preventDefault();
                      if (!busy) onDigitChange(index, event.clipboardData.getData('text'));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Backspace' && !digit && index > 0) boxes.current[index - 1]?.focus();
                    }}
                  />
                ))}
              </div>
              <button className="hfa-primary" type="submit" disabled={busy || digits.some((digit) => !digit)}>
                {busy ? 'Checking code…' : 'Verify and continue'}
              </button>
              <div className="hfa-options">
                <button className="hfa-link" type="button" onClick={onResend} disabled={busy || resendLeft > 0}>
                  {resendLeft > 0 ? `Resend in ${resendLeft}s` : 'Resend code'}
                </button>
                <button className="hfa-link" type="button" onClick={onChangeEmail} disabled={busy}>Change email</button>
              </div>
            </form>
          ) : (
            <>
              <a className="hfa-google" href={busy ? undefined : googleHref} aria-disabled={busy || undefined}>
                <svg aria-hidden="true" viewBox="0 0 48 48" width="19" height="19">
                  <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.7-.4-4H24v7.6h11a9.7 9.7 0 0 1-4.1 6.2v5h6.6c3.9-3.5 6.1-8.7 6.1-14.8Z"/>
                  <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.7l-6.6-5c-1.8 1.2-4.2 1.9-6.9 1.9-5.3 0-9.8-3.5-11.4-8.4H5.8v5.2C9.1 39.5 16 44 24 44Z"/>
                  <path fill="#FBBC05" d="M12.6 27.8a12 12 0 0 1 0-7.6V15H5.8a20 20 0 0 0 0 18l6.8-5.2Z"/>
                  <path fill="#EA4335" d="M24 11.8c3 0 5.7 1 7.8 3l5.8-5.7A19.4 19.4 0 0 0 24 4C16 4 9.1 8.5 5.8 15l6.8 5.2c1.6-4.9 6.1-8.4 11.4-8.4Z"/>
                </svg>
                Continue with Google
              </a>
              <div className="hfa-divider"><span>or continue by email</span></div>
              <form className="hfa-form" onSubmit={passwordMode ? onPasswordLogin : onEmailCode} aria-busy={busy}>
                {signup && <label>
                  Full name
                  <input required autoComplete="name" value={name} onChange={(event) => onNameChange(event.target.value)} />
                </label>}
                <label>
                  {passwordMode ? 'Email or @username' : 'Email address'}
                  <input
                    type={passwordMode ? 'text' : 'email'}
                    inputMode={passwordMode ? 'text' : 'email'}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    value={identifier}
                    onChange={(event) => onIdentifierChange(event.target.value)}
                  />
                </label>
                {passwordMode && <div className="hfa-password-field">
                  <label htmlFor="hfa-password">Password</label>
                  <div className="hfa-password">
                    <input id="hfa-password" type={showPassword ? 'text' : 'password'} required autoComplete="current-password" value={password}
                      onChange={(event) => onPasswordChange(event.target.value)} />
                    <button className="hfa-link" type="button" aria-pressed={showPassword}
                      aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>}
                <button className="hfa-primary" type="submit" disabled={busy}>
                  {busy ? (passwordMode ? 'Signing in…' : 'Sending code…') : (passwordMode ? 'Sign in' : 'Send email code')}
                </button>
              </form>
              {!signup && <div className="hfa-options">
                <button className="hfa-link" type="button" disabled={busy} onClick={() => {
                  onDismissNotice();
                  onPasswordChange('');
                  setShowPassword(false);
                  setUsePassword(!usePassword);
                }}>{usePassword ? 'Use an email code' : 'Use my password'}</button>
                <button className="hfa-link" type="button" onClick={onPasskey} disabled={busy}>Use a passkey</button>
              </div>}
              <p className="hfa-helper">{signup ? 'Verify your email first, then choose your public @username.' : 'Email codes also work without a password.'} Phone verification is unavailable.</p>
            </>
          )}
          <footer className="hfa-footer">
            <div className="hfa-options">
              <p>{signup ? 'Already a member?' : 'New to HOWDI?'}{' '}
                <button className="hfa-link" type="button" onClick={onSwitchScreen} disabled={busy}>{signup ? 'Log in' : 'Create account'}</button>
              </p>
              <button className="hfa-link hfa-back" type="button" onClick={onWelcome} disabled={busy}>
                <span aria-hidden="true">←</span> Back to Welcome
              </button>
            </div>
            {signup && <p className="hfa-legal">By continuing you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>}
          </footer>
        </div>
      </div>
    </section>
  );
}
