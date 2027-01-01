import { useEffect, useState } from 'react';
import {
  AlertTriangle, Cloud, CloudOff, Eye, EyeOff, KeyRound, Loader2, Lock, LogOut, Mail, RefreshCw, Shield, UserRound, X,
} from 'lucide-react';

/** Google OAuth is only offered when the provider is enabled on the Supabase
 *  project (VITE_GOOGLE_OAUTH=true at build time). It is disabled by default
 *  because the live project's Google provider has no client configured —
 *  showing the button would just produce a provider error. */
const GOOGLE_OAUTH_ENABLED = (import.meta.env.VITE_GOOGLE_OAUTH as string | undefined) === 'true';
import { useGa1a, type CloudStatus } from '../lib/store';
import { isSupabaseConfigured, SUPABASE_SETUP_HINT } from '../lib/supabase';

type Mode = 'signin' | 'signup' | 'reset';

function initials(email: string): string {
  const name = email.split('@')[0].replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'G1';
}

function cloudLabel(status: CloudStatus, lastSyncedAt: string | null): string {
  if (status === 'synced') return `Cloud synced${lastSyncedAt ? ` · ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}`;
  if (status === 'syncing') return 'Syncing to cloud…';
  if (status === 'error') return 'Cloud sync failed — will retry';
  if (status === 'signed-out') return 'Signed out — local saves only';
  return 'Cloud not configured';
}

/** Avatar + email chip with a small account menu (sync now / sign out). */
export function UserChip({ compact = false }: { compact?: boolean }) {
  const user = useGa1a((s) => s.user);
  const cloudStatus = useGa1a((s) => s.cloudStatus);
  const lastSyncedAt = useGa1a((s) => s.lastSyncedAt);
  const setAuthOpen = useGa1a((s) => s.setAuthOpen);
  const [open, setOpen] = useState(false);
  const st = useGa1a.getState;

  if (!user) {
    return (
      <button className="btn ghost small" onClick={() => setAuthOpen(true)} title={isSupabaseConfigured ? 'Sign in to sync projects to the cloud' : 'Cloud accounts are not configured in this build yet'}>
        <UserRound size={15} /> {compact ? 'Sign in' : 'Sign in'}
      </button>
    );
  }

  return (
    <div className="user-chip-wrap">
      <button className="user-chip" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} title={`${user.email} — ${cloudLabel(cloudStatus, lastSyncedAt)}`}>
        <span className="user-avatar">{initials(user.email)}</span>
        {!compact && <span className="user-email">{user.email}</span>}
        <span className={`cloud-dot dot-${cloudStatus}`} aria-hidden="true" />
      </button>
      {open && (
        <>
          <div className="menu-backdrop" onClick={() => setOpen(false)} />
          <div className="user-menu" role="menu">
            <div className="user-menu-head">
              <span className="user-avatar">{initials(user.email)}</span>
              <span>
                <strong>{user.email}</strong>
                <small>{cloudLabel(cloudStatus, lastSyncedAt)}</small>
              </span>
            </div>
            <button onClick={() => { setOpen(false); void st().syncNow(); }}><RefreshCw size={15} /> Sync now</button>
            <button onClick={() => { setOpen(false); window.location.hash = '#/admin'; }}><Shield size={15} /> Admin console</button>
            <button onClick={() => { setOpen(false); void st().signOut(); }}><LogOut size={15} /> Sign out</button>
            <p className="fineprint">Projects also stay saved in this browser as an offline copy.</p>
          </div>
        </>
      )}
    </div>
  );
}

/** Sign-in / sign-up / password-reset modal. Opens from the landing page,
 *  dashboard and studio topbars. Honest when cloud is not configured. */
export default function AuthPanel() {
  const authOpen = useGa1a((s) => s.authOpen);
  const setAuthOpen = useGa1a((s) => s.setAuthOpen);
  const user = useGa1a((s) => s.user);
  const st = useGa1a.getState;

  const [mode, setMode] = useState<Mode>('signin');
  useEffect(() => {
    const openSignup = () => setMode('signup');
    window.addEventListener('ga1a-auth-signup', openSignup);
    return () => window.removeEventListener('ga1a-auth-signup', openSignup);
  }, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const passwordRecovery = useGa1a((s) => s.passwordRecovery);
  const [newPassword, setNewPassword] = useState('');

  const submitNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 6) { setError('Use a password of at least 6 characters.'); return; }
    setBusy(true);
    try {
      const res = await st().setNewPassword(newPassword);
      if (res.error) { setError(res.error); return; }
      setNewPassword('');
      setNotice(res.notice ?? 'Password updated.');
      st().logMsg('Password changed — you stay signed in with your new password.', 'success');
    } finally {
      setBusy(false);
    }
  };

  if (!authOpen) return null;

  const close = () => { setAuthOpen(false); setError(null); setNotice(null); };

  const finishToWorkspace = () => {
    close();
    if (!window.location.hash.startsWith('#/studio/')) window.location.hash = '#/app';
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim()) { setError('Enter your email address.'); return; }
    if (mode !== 'reset' && password.length < 6) { setError('Use a password of at least 6 characters.'); return; }
    setBusy(true);
    try {
      const res = mode === 'signin'
        ? await st().signInUser(email, password)
        : mode === 'signup'
          ? await st().signUpUser(email, password)
          : await st().resetPasswordUser(email);
      if (res.error) { setError(res.error); return; }
      if (res.notice) { setNotice(res.notice); if (mode === 'reset') setMode('signin'); return; }
      // Signed in (session arrives via onAuthStateChange in the store).
      st().logMsg(mode === 'signup' ? 'Account created — welcome to GA1A!' : `Welcome back, ${email.trim()}!`, 'success');
      finishToWorkspace();
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    setError(null);
    const res = await st().signInGoogleUser();
    setBusy(false);
    if (res.error) setError(res.error);
  };

  return (
    <div className="auth-overlay" role="dialog" aria-modal="true" aria-label="GA1A account">
      <div className="auth-backdrop" onClick={close} />
      <div className="auth-card">
        <button className="icon-btn auth-close" onClick={close} aria-label="Close sign-in"><X size={17} /></button>
        <div className="brand-mark auth-brand">G<span>1</span>A</div>
        <p className="auth-tagline">Your projects, synced to the cloud.</p>

        {passwordRecovery && user ? (
          <form className="auth-form" onSubmit={(e) => { void submitNewPassword(e); }}>
            <p className="auth-note"><KeyRound size={16} /> You opened a password-reset link for <strong>{user.email}</strong>. Set a new password to finish — you are already signed in on this device.</p>
            <label className="field"><span><Lock size={13} /> New password</span>
              <span className="pw-wrap">
                <input type={showPw ? 'text' : 'password'} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 6 characters" autoComplete="new-password" autoFocus />
                <button type="button" className="icon-btn pw-eye" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}>{showPw ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              </span>
            </label>
            {error && <p className="auth-error" role="alert"><AlertTriangle size={15} /> {error}</p>}
            {notice && <p className="auth-notice" role="status"><Cloud size={15} /> {notice}</p>}
            <button className="btn primary big" type="submit" disabled={busy}>
              {busy ? <><Loader2 size={16} className="spin" /> Please wait…</> : 'Set new password'}
            </button>
            <button className="btn ghost big" type="button" onClick={() => { st().clearPasswordRecovery(); setError(null); setNotice(null); }}>Not now</button>
          </form>
        ) : user ? (
          <div className="auth-done">
            <p><strong>Signed in as {user.email}</strong></p>
            <p className="fineprint">Cloud sync is on — changes save to this browser and sync to your account automatically.</p>
            <div className="row-gap">
              <button className="btn primary" onClick={finishToWorkspace}>Open workspace</button>
              <button className="btn ghost" onClick={() => { void st().signOut(); close(); }}><LogOut size={15} /> Sign out</button>
            </div>
          </div>
        ) : !isSupabaseConfigured ? (
          <div className="auth-unconfigured">
            <p className="auth-note warn"><CloudOff size={16} /> Cloud accounts aren’t switched on in this build yet.</p>
            <p className="fineprint">
              GA1A is still fully usable — everything saves to this browser and you can export
              <code> .ga1a </code> files any time. To enable accounts + cloud storage: {SUPABASE_SETUP_HINT}
            </p>
            <button className="btn primary big" onClick={finishToWorkspace}>Continue in the workspace</button>
          </div>
        ) : (
          <>
            <div className="auth-tabs" role="tablist" aria-label="Account mode">
              <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'on' : ''} onClick={() => { setMode('signin'); setError(null); setNotice(null); }}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'on' : ''} onClick={() => { setMode('signup'); setError(null); setNotice(null); }}>Create account</button>
            </div>

            <form onSubmit={submit} className="auth-form">
              <label className="field"><span><Mail size={13} /> Email</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" autoFocus />
              </label>
              {mode !== 'reset' && (
                <label className="field"><span><Lock size={13} /> Password</span>
                  <span className="pw-wrap">
                    <input type={showPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
                    <button type="button" className="icon-btn pw-eye" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}>{showPw ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                  </span>
                </label>
              )}
              {error && <p className="auth-error" role="alert"><AlertTriangle size={15} /> {error}</p>}
              {notice && <p className="auth-notice" role="status"><Cloud size={15} /> {notice}</p>}
              <button className="btn primary big" type="submit" disabled={busy}>
                {busy ? <><Loader2 size={16} className="spin" /> Please wait…</> : mode === 'signin' ? 'Sign in & sync' : mode === 'signup' ? 'Create account & sync' : 'Send reset email'}
              </button>
            </form>

            {mode !== 'reset' && (
              <>
                {GOOGLE_OAUTH_ENABLED && (
                  <>
                    <div className="auth-divider"><span>or</span></div>
                    <button className="btn ghost big" type="button" onClick={google} disabled={busy}>Continue with Google</button>
                  </>
                )}
                <p className="auth-alt">
                  {mode === 'signin' ? (
                    <button type="button" className="link-btn" onClick={() => { setMode('reset'); setError(null); setNotice(null); }}>Forgot your password?</button>
                  ) : (
                    <span className="fineprint">By creating an account you agree to keep your password secret — GA1A never emails you marketing by default.</span>
                  )}
                </p>
              </>
            )}
            {mode === 'reset' && (
              <p className="auth-alt"><button type="button" className="link-btn" onClick={() => setMode('signin')}>Back to sign in</button></p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
