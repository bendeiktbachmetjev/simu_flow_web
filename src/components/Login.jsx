import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getPublicAppUrl, supabase } from '../lib/supabase';
import { ArrowLeft, Lock, Loader2, Mail, UserPlus } from 'lucide-react';
import appIcon from '../assets/app-icon.png';
import { normalizeEmail, signUpOutcome, validateSignUp } from '../lib/registration';
import { registrationApi } from '../lib/registrationApi';
import {
  ERROR_BOX_CLASS,
  ICON_INPUT_CLASS,
  INFO_BOX_CLASS,
  INPUT_ICON_CLASS,
  LABEL_CLASS,
  QUIET_LINK_CLASS,
  SUBMIT_BUTTON_CLASS,
} from './styles';

const TITLES = {
  login: ['Admin Login', 'Sign in to access the SimuFlow dashboard'],
  forgot: ['Reset Password', 'Enter your email to receive a password reset link'],
  signup: ['Create an Account', 'For centre administrators. Everybody else registers in the SimuFlow app.'],
};

// `api` is replaced only by the dev-only stand-in (src/admin/dev/registerDemo.js).
export default function Login({ initialView = 'login', api = registrationApi }) {
  const navigate = useNavigate();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [error, setError] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [view, setView] = useState(initialView); // 'login', 'forgot' or 'signup'
  const [resetSent, setResetSent] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  const [repeatPassword, setRepeatPassword] = useState('');
  const [signUpLoading, setSignUpLoading] = useState(false);
  const [signUpSentTo, setSignUpSentTo] = useState(null);

  const showView = (next) => {
    setView(next);
    setError(null);
    setResetSent(false);
    setSignUpSentTo(null);
  };

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    setError(null);
    
    try {
      const base = getPublicAppUrl() || window.location.origin
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          // Must match Supabase Auth → Redirect URLs (e.g. https://simuflow.net/admin)
          redirectTo: `${base}/admin`,
          // Always show Google's account chooser; otherwise Google silently
          // reuses the last authorized account and the user can't switch.
          queryParams: { prompt: 'select_account' },
        }
      });
      if (error) throw error;
    } catch (err) {
      setError(err.message);
      setGoogleLoading(false);
    }
  };

  const handleAppleLogin = async () => {
    setAppleLoading(true);
    setError(null);

    try {
      const base = getPublicAppUrl() || window.location.origin
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'apple',
        options: {
          // Must match Supabase Auth → Redirect URLs (e.g. https://simuflow.net/admin)
          redirectTo: `${base}/admin`,
        }
      });
      if (error) throw error;
    } catch (err) {
      setError(err.message);
      setAppleLoading(false);
    }
  };

  const handleEmailLogin = async (e) => {
    e.preventDefault();
    setEmailLoading(true);
    setError(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) throw error;
    } catch (err) {
      setError(err.message);
      setEmailLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setError(null);

    try {
      const base = getPublicAppUrl() || window.location.origin;
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        {
          redirectTo: `${base}/reset-password`,
        }
      );

      if (error) throw error;
      setResetSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setResetLoading(false);
    }
  };

  const handleSignUp = async (e) => {
    e.preventDefault();
    if (signUpLoading) return;
    setError(null);

    const problem = validateSignUp({ email, password, repeat: repeatPassword });
    if (problem) {
      setError(problem);
      return;
    }

    setSignUpLoading(true);
    const address = normalizeEmail(email);
    const outcome = signUpOutcome(await api.signUp(address, password));
    if (outcome.kind === 'error') {
      setError(outcome.message);
      setSignUpLoading(false);
      return;
    }
    if (outcome.kind === 'session') {
      // Confirmation is switched off: the route sees the new session and opens the gate.
      return;
    }
    setPassword('');
    setRepeatPassword('');
    setSignUpSentTo(address);
    setSignUpLoading(false);
  };

  const [title, subtitle] = TITLES[view] ?? TITLES.login;

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#FFFFFF] via-[#DCDCDC]/20 to-[#FFFFFF] flex flex-col justify-center items-center p-4">
      <div className="max-w-md w-full">
        <button
          onClick={() => {
            if (view === 'forgot' || view === 'signup') {
              showView('login');
            } else {
              navigate('/');
            }
          }}
          className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-[#414141]/70 hover:text-[#414141] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="bg-[#FFFFFF] rounded-[24px] shadow-[0_8px_20px_rgba(65,65,65,0.08)] border border-[#DCDCDC]/60 p-8">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-[#DCDCDC]/40 rounded-[16px] mx-auto flex items-center justify-center mb-5 shadow-[0_8px_20px_rgba(65,65,65,0.08)] overflow-hidden">
              <img src={appIcon} alt="SimuFlow" className="w-full h-full object-cover" />
            </div>
            <h2 className="text-3xl font-extrabold text-[#414141]">
              {title}
            </h2>
            <p className="text-[#414141]/70 mt-2 font-medium">
              {subtitle}
            </p>
          </div>

          {error && (
            <div role="alert" className={`${ERROR_BOX_CLASS} mb-6`}>
              {error}
            </div>
          )}

          {view === 'signup' && signUpSentTo ? (
            <div className="space-y-6">
              <div role="status" className={`${INFO_BOX_CLASS} space-y-2 leading-relaxed`}>
                <p>
                  If <span className="text-[#78003F] break-all">{signUpSentTo}</span> is a new address,
                  a confirmation link has been sent to it.
                </p>
                <p className="font-medium">
                  Open the link to confirm the address, then come back here and sign in.
                </p>
                <p className="font-medium">
                  Registered before? Sign in, or reset your password if you have forgotten it.
                </p>
              </div>
              <button type="button" onClick={() => showView('login')} className={SUBMIT_BUTTON_CLASS}>
                Back to Sign in
              </button>
            </div>
          ) : view === 'signup' ? (
            <form onSubmit={handleSignUp} noValidate className="space-y-4">
              <div>
                <label htmlFor="signup-email" className={LABEL_CLASS}>
                  Email
                </label>
                <div className="relative">
                  <Mail className={INPUT_ICON_CLASS} aria-hidden="true" />
                  <input
                    id="signup-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    inputMode="email"
                    placeholder="admin@simuflow.net"
                    disabled={signUpLoading}
                    className={ICON_INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-password" className={LABEL_CLASS}>
                  Password
                </label>
                <div className="relative">
                  <Lock className={INPUT_ICON_CLASS} aria-hidden="true" />
                  <input
                    id="signup-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    disabled={signUpLoading}
                    className={ICON_INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-repeat" className={LABEL_CLASS}>
                  Repeat the password
                </label>
                <div className="relative">
                  <Lock className={INPUT_ICON_CLASS} aria-hidden="true" />
                  <input
                    id="signup-repeat"
                    type="password"
                    value={repeatPassword}
                    onChange={(e) => setRepeatPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    placeholder="Repeat the password"
                    disabled={signUpLoading}
                    className={ICON_INPUT_CLASS}
                  />
                </div>
              </div>

              <button type="submit" disabled={signUpLoading} className={SUBMIT_BUTTON_CLASS}>
                {signUpLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                    Creating account...
                  </>
                ) : (
                  'Create Account'
                )}
              </button>

              <p className="text-center pt-1">
                <button type="button" onClick={() => showView('login')} className={QUIET_LINK_CLASS}>
                  Already have an account? Sign in
                </button>
              </p>
            </form>
          ) : view === 'forgot' && resetSent ? (
            <div className="space-y-6">
              <div className="bg-[#DCDCDC]/30 text-[#414141] text-sm font-semibold p-4 rounded-[16px] border border-[#DCDCDC]/60 text-center">
                We've sent a password reset link to <span className="text-[#78003F]">{email}</span>. Please check your inbox and click the link to reset your password.
              </div>
              <button
                onClick={() => {
                  setView('login');
                  setResetSent(false);
                  setError(null);
                }}
                className="w-full bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold py-3.5 rounded-full transition-all shadow-[0_8px_20px_rgba(65,65,65,0.08)] flex items-center justify-center gap-3 active:scale-[0.98]"
              >
                Back to Login
              </button>
            </div>
          ) : view === 'forgot' ? (
            <form onSubmit={handleResetPassword} className="space-y-6">
              <div>
                <label className="block text-sm font-bold text-[#414141] mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#414141]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    placeholder="admin@simuflow.net"
                    className="w-full pl-10 pr-4 py-3 rounded-[16px] border border-transparent bg-[#DCDCDC]/40 text-[#414141] font-medium placeholder:text-[#414141]/40 focus:outline-none focus:ring-2 focus:ring-[#78003F] focus:bg-[#DCDCDC]/30 transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={resetLoading}
                className="w-full bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold py-3.5 rounded-full transition-all shadow-[0_8px_20px_rgba(65,65,65,0.08)] flex items-center justify-center gap-3 disabled:opacity-70 active:scale-[0.98]"
              >
                {resetLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Sending link...
                  </>
                ) : (
                  'Send Reset Link'
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setView('login');
                  setError(null);
                }}
                className="w-full bg-[#FFFFFF] border border-[#DCDCDC] hover:bg-[#DCDCDC]/20 text-[#414141] font-bold py-3.5 rounded-[16px] transition-all shadow-sm flex items-center justify-center gap-3"
              >
                Back to Login
              </button>
            </form>
          ) : (
            <>
              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-[#414141] mb-1.5">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#414141]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoComplete="email"
                      placeholder="admin@simuflow.net"
                      className="w-full pl-10 pr-4 py-3 rounded-[16px] border border-transparent bg-[#DCDCDC]/40 text-[#414141] font-medium placeholder:text-[#414141]/40 focus:outline-none focus:ring-2 focus:ring-[#78003F] focus:bg-[#DCDCDC]/30 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-[#414141] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#414141]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-4 py-3 rounded-[16px] border border-transparent bg-[#DCDCDC]/40 text-[#414141] font-medium placeholder:text-[#414141]/40 focus:outline-none focus:ring-2 focus:ring-[#78003F] focus:bg-[#DCDCDC]/30 transition-all"
                    />
                  </div>
                  <div className="flex justify-end mt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setView('forgot');
                        setError(null);
                      }}
                      className="text-xs font-semibold text-[#78003F] hover:text-[#E64164] transition-colors focus:outline-none"
                    >
                      Forgot Password?
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={emailLoading || googleLoading || appleLoading}
                  className="w-full bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold py-3.5 rounded-full transition-all shadow-[0_8px_20px_rgba(65,65,65,0.08)] flex items-center justify-center gap-3 disabled:opacity-70 active:scale-[0.98]"
                >
                  {emailLoading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    'Sign in with Email'
                  )}
                </button>

                <p className="text-center">
                  <button type="button" onClick={() => showView('signup')} className={QUIET_LINK_CLASS}>
                    No account yet? Create one
                  </button>
                </p>
              </form>

              <div className="my-4 flex items-center gap-3">
                <div className="flex-1 h-px bg-[#DCDCDC]/80" />
                <span className="text-xs font-semibold text-[#414141]/50 uppercase">or</span>
                <div className="flex-1 h-px bg-[#DCDCDC]/80" />
              </div>

              <button
                onClick={handleGoogleLogin}
                disabled={googleLoading || emailLoading || appleLoading}
                className="w-full bg-[#FFFFFF] border border-[#DCDCDC] hover:bg-[#DCDCDC]/20 text-[#414141] font-bold py-3.5 rounded-[16px] transition-all shadow-sm flex items-center justify-center gap-3 disabled:opacity-70"
              >
                {googleLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[#78003F]" />
                ) : (
                  <>
                    <svg className="w-5 h-5" viewBox="0 0 24 24">
                      <path
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        fill="#4285F4"
                      />
                      <path
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        fill="#34A853"
                      />
                      <path
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        fill="#FBBC05"
                      />
                      <path
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        fill="#EA4335"
                      />
                    </svg>
                    Continue with Google
                  </>
                )}
              </button>

              <button
                onClick={handleAppleLogin}
                disabled={appleLoading || googleLoading || emailLoading}
                className="mt-3 w-full bg-black border border-black hover:bg-black/85 text-white font-bold py-3.5 rounded-[16px] transition-all shadow-sm flex items-center justify-center gap-3 disabled:opacity-70"
              >
                {appleLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-white" />
                ) : (
                  <>
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="#FFFFFF" aria-hidden="true">
                      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                    </svg>
                    Continue with Apple
                  </>
                )}
              </button>

              <button
                onClick={() => navigate('/guest/register')}
                id="guest-access-btn"
                className="mt-4 w-full bg-[#DCDCDC]/40 hover:bg-[#DCDCDC]/55 text-[#414141] font-bold py-3.5 rounded-[16px] transition-all shadow-sm flex items-center justify-center gap-3"
              >
                <UserPlus className="w-5 h-5" />
                Enter as Guest
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
