import React, { useState } from 'react';
import {
  Store,
  User,
  Lock,
  Mail,
  Phone,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { UserRole } from '../types';
import { normalizePhone, resolveAuthIdentifier } from '../utils/storage';

interface AuthGateProps {
  onEmailAuth: (params: {
    role: UserRole;
    mode: 'signin' | 'signup';
    email: string;
    password: string;
    displayName: string;
    shopName?: string;
    phone?: string;
  }) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onEmailAuth,
  onResetPassword,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [signupMethod, setSignupMethod] = useState<'phone' | 'email'>('phone');
  const [shopName, setShopName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number>(0);

  const identifierLooksLikePhone =
    identifier.trim().length > 0 && !identifier.includes('@');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setInfo(null);

    const now = Date.now();
    if (lockedUntil > now) {
      const secs = Math.ceil((lockedUntil - now) / 1000);
      setError(`Too many failed attempts. Try again in ${secs}s.`);
      return;
    }

    if (mode === 'reset') {
      const resolved = resolveAuthIdentifier(identifier || email);
      if (!resolved) {
        setError('Please enter your registered email address.');
        return;
      }
      if (resolved.isPhone) {
        setError(
          'Password reset emails are only sent for accounts registered with an email address. For phone-only accounts, sign in and click Password in the top bar to change it.'
        );
        return;
      }
      setLoading(true);
      try {
        await onResetPassword(resolved.authEmail);
        setInfo(
          `Password reset email sent to ${resolved.displayLabel}. Check your inbox or spam folder for your Billzy reset link, then sign in with your new password.`
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Could not send reset email.'
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!selectedRole) return;

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup') {
      if (selectedRole === 'shopkeeper' && !shopName.trim()) {
        setError('Please enter your shop name.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      let authEmail = '';
      let cleanPhone = '';

      if (signupMethod === 'phone') {
        cleanPhone = normalizePhone(phone);
        const resolved = resolveAuthIdentifier(cleanPhone);
        if (!resolved || !resolved.isPhone) {
          setError('Please enter a valid 10–15 digit mobile number.');
          return;
        }
        authEmail = resolved.authEmail;
      } else {
        const resolved = resolveAuthIdentifier(email);
        if (!resolved || resolved.isPhone) {
          setError('Please enter a valid email address.');
          return;
        }
        authEmail = resolved.authEmail;
        if (selectedRole === 'customer') {
          cleanPhone = normalizePhone(phone);
          if (cleanPhone.length < 10 || cleanPhone.length > 15) {
            setError('Please enter a valid mobile number (10–15 digits) to sync bills.');
            return;
          }
        } else if (phone.trim()) {
          cleanPhone = normalizePhone(phone);
        }
      }

      setLoading(true);
      try {
        await onEmailAuth({
          role: selectedRole,
          mode: 'signup',
          email: authEmail,
          password,
          displayName:
            selectedRole === 'shopkeeper'
              ? shopName.trim()
              : displayName.trim() || 'Customer',
          shopName: selectedRole === 'shopkeeper' ? shopName.trim() : undefined,
          phone: cleanPhone || undefined,
        });
        setFailedAttempts(0);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not create account.');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Sign In with Phone Number OR Email
    const resolved = resolveAuthIdentifier(identifier);
    if (!resolved) {
      setError('Please enter a valid 10–15 digit mobile number or email address.');
      return;
    }

    setLoading(true);
    try {
      await onEmailAuth({
        role: selectedRole,
        mode: 'signin',
        email: resolved.authEmail,
        password,
        displayName: '',
      });
      setFailedAttempts(0);
    } catch (err) {
      const nextFails = failedAttempts + 1;
      setFailedAttempts(nextFails);
      if (nextFails >= 5) {
        setLockedUntil(Date.now() + 30_000);
        setFailedAttempts(0);
        setError('Too many failed attempts. Please try again in 30 seconds.');
      } else {
        setError(err instanceof Error ? err.message : 'Sign-in failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-backdrop">
      <div
        className="surface auth-card"
        style={{
          maxWidth: selectedRole ? 440 : 560,
        }}
      >
        {/* Brand Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src="/logo.png" alt="Billzy" className="brand-mark" />
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: 19,
                fontWeight: 700,
                letterSpacing: '-0.025em',
              }}
            >
              Billzy
            </h1>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {selectedRole
                ? selectedRole === 'shopkeeper'
                  ? 'Shopkeeper Account · Phone or Email'
                  : 'Customer Account · Phone or Email'
                : 'Choose how you want to continue'}
            </div>
          </div>
        </div>

        {/* Step 1: Choose Role */}
        {!selectedRole ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 12,
            }}
          >
            <button
              id="gate-shopkeeper-btn"
              type="button"
              className="product-card"
              style={{ padding: 20, gap: 12 }}
              onClick={() => {
                setSelectedRole('shopkeeper');
                setMode('signin');
                setError(null);
                setInfo(null);
                setPassword('');
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-default)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <Store size={19} />
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Shopkeeper</div>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    marginTop: 4,
                    lineHeight: 1.45,
                  }}
                >
                  Manage billing, inventory, orders, QR payments, memberships, and accounts.
                </div>
              </div>
            </button>

            <button
              id="gate-customer-btn"
              type="button"
              className="product-card"
              style={{ padding: 20, gap: 12 }}
              onClick={() => {
                setSelectedRole('customer');
                setMode('signin');
                setError(null);
                setInfo(null);
                setPassword('');
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-default)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <User size={19} />
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Customer</div>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    marginTop: 4,
                    lineHeight: 1.45,
                  }}
                >
                  Browse live stock, place pickup orders, earn rewards, and track dues.
                </div>
              </div>
            </button>
          </div>
        ) : (
          /* Step 2: Sign In / Sign Up / Reset Password */
          <form
            onSubmit={(e) => void handleSubmit(e)}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ paddingLeft: 4 }}
                onClick={() => {
                  setSelectedRole(null);
                  setError(null);
                  setInfo(null);
                }}
              >
                <ArrowLeft size={14} />
                Back
              </button>

              {mode !== 'reset' && (
                <div className="nav-tabs" style={{ padding: 3 }}>
                  <button
                    id="auth-mode-signin"
                    type="button"
                    className={`nav-tab ${mode === 'signin' ? 'active' : ''}`}
                    style={{ padding: '4px 12px', fontSize: 12 }}
                    onClick={() => {
                      setMode('signin');
                      setError(null);
                      setInfo(null);
                    }}
                  >
                    Sign In
                  </button>
                  <button
                    id="auth-mode-signup"
                    type="button"
                    className={`nav-tab ${mode === 'signup' ? 'active' : ''}`}
                    style={{ padding: '4px 12px', fontSize: 12 }}
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                      setInfo(null);
                    }}
                  >
                    Sign Up
                  </button>
                </div>
              )}
            </div>

            {mode === 'signup' && (
              <div>
                <div
                  className="nav-tabs"
                  style={{ width: '100%', padding: 3 }}
                  role="tablist"
                  aria-label="Sign up method"
                >
                  <button
                    type="button"
                    className={`nav-tab ${signupMethod === 'phone' ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', padding: '5px 10px', fontSize: 12 }}
                    onClick={() => {
                      setSignupMethod('phone');
                      setError(null);
                    }}
                  >
                    <Phone size={13} />
                    Phone Number
                  </button>
                  <button
                    type="button"
                    className={`nav-tab ${signupMethod === 'email' ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', padding: '5px 10px', fontSize: 12 }}
                    onClick={() => {
                      setSignupMethod('email');
                      setError(null);
                    }}
                  >
                    <Mail size={13} />
                    Email
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && selectedRole === 'shopkeeper' && (
              <div>
                <label className="field-label">Shop Name *</label>
                <input
                  id="auth-shop-name"
                  type="text"
                  className="input"
                  placeholder="Enter your shop name"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            )}

            {mode === 'signup' && selectedRole === 'customer' && (
              <div>
                <label className="field-label">Your Name</label>
                <input
                  id="auth-customer-name"
                  type="text"
                  className="input"
                  placeholder="Enter your full name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  autoFocus
                />
              </div>
            )}

            {mode === 'signup' && signupMethod === 'phone' && (
              <div>
                <label className="field-label">Mobile Number *</label>
                <div className="input-with-icon">
                  <Phone size={14} className="input-icon" />
                  <input
                    id="auth-phone"
                    type="tel"
                    inputMode="numeric"
                    className="input"
                    placeholder="10-digit mobile number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  No email needed. You can sign in and change your password anytime with this number.
                </div>
              </div>
            )}

            {mode === 'signup' && signupMethod === 'email' && (
              <>
                <div>
                  <label className="field-label">Email Address *</label>
                  <div className="input-with-icon">
                    <Mail size={14} className="input-icon" />
                    <input
                      id="auth-email"
                      type="email"
                      className="input"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
                {selectedRole === 'customer' && (
                  <div>
                    <label className="field-label">Mobile Number *</label>
                    <div className="input-with-icon">
                      <Phone size={14} className="input-icon" />
                      <input
                        id="auth-customer-phone"
                        type="tel"
                        inputMode="numeric"
                        className="input"
                        placeholder="10-digit mobile number"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required
                      />
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                      Used to sync bills from shops that record your phone number.
                    </div>
                  </div>
                )}
              </>
            )}

            {(mode === 'signin' || mode === 'reset') && (
              <div>
                <label className="field-label">
                  {mode === 'reset' ? 'Registered Email Address *' : 'Phone Number or Email *'}
                </label>
                <div className="input-with-icon">
                  {mode !== 'reset' && identifierLooksLikePhone ? (
                    <Phone size={14} className="input-icon" />
                  ) : (
                    <Mail size={14} className="input-icon" />
                  )}
                  <input
                    id="auth-identifier"
                    type={mode === 'reset' ? 'email' : 'text'}
                    className="input"
                    placeholder={
                      mode === 'reset'
                        ? 'you@example.com'
                        : '10-digit phone or you@example.com'
                    }
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                {mode === 'reset' && (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    We&apos;ll email a Billzy password reset link. Phone-only accounts can change their password after signing in.
                  </div>
                )}
              </div>
            )}

            {mode !== 'reset' && (
              <div>
                <label className="field-label">Password *</label>
                <div className="input-with-icon">
                  <Lock size={14} className="input-icon" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    className="input"
                    style={{ paddingRight: 36 }}
                    placeholder="Minimum 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="btn-ghost btn-icon"
                    style={{ position: 'absolute', right: 4 }}
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="field-label">Confirm Password *</label>
                <div className="input-with-icon">
                  <Lock size={14} className="input-icon" />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    className="input"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-danger-bg)',
                  border: '1px solid var(--status-danger-border)',
                  color: 'var(--status-danger-text)',
                  fontSize: 12.5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div
                role="status"
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-ok-bg)',
                  border: '1px solid var(--status-ok-border)',
                  color: 'var(--status-ok-text)',
                  fontSize: 12.5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                <span>{info}</span>
              </div>
            )}

            <button
              id="auth-submit-btn"
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '10px 14px' }}
              disabled={loading}
            >
              {loading
                ? 'Please wait...'
                : mode === 'reset'
                ? 'Send Billzy Reset Email'
                : mode === 'signup'
                ? selectedRole === 'shopkeeper'
                  ? 'Create Shopkeeper Account'
                  : 'Create Customer Account'
                : selectedRole === 'shopkeeper'
                ? 'Sign In to Shopkeeper Portal'
                : 'Sign In to Customer Portal'}
            </button>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                fontSize: 12,
                color: 'var(--text-muted)',
              }}
            >
              {mode === 'signin' ? (
                <>
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    style={{ padding: 0, fontSize: 12 }}
                    onClick={() => {
                      setMode('reset');
                      setError(null);
                      setInfo(null);
                    }}
                  >
                    Forgot password?
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    style={{ padding: 0, fontSize: 12 }}
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                      setInfo(null);
                    }}
                  >
                    New user? Create account
                  </button>
                </>
              ) : mode === 'reset' ? (
                <button
                  id="back-to-signin-btn"
                  type="button"
                  className="btn-ghost btn-sm"
                  style={{ padding: 0, fontSize: 12 }}
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                    setInfo(null);
                  }}
                >
                  Back to Sign In
                </button>
              ) : (
                <span>Change your password anytime after signing in.</span>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
