import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, LogOut } from 'lucide-react';
import appIcon from '../../assets/app-icon.png';
import RegistrantNotice from '../../components/RegistrantNotice';
import { APP_STORE_URL, AppleIcon, GooglePlayIcon, PLAY_STORE_URL } from '../../components/storeLinks';
import {
  CHECKBOX_CLASS,
  ERROR_BOX_CLASS,
  FORM_CARD_CLASS,
  INFO_BOX_CLASS,
  INPUT_CLASS,
  LABEL_CLASS,
  QUIET_LINK_CLASS,
  SUBMIT_BUTTON_CLASS,
} from '../../components/styles';
import {
  TEXT,
  adminInsertOutcome,
  adminRow,
  cleanCode,
  codeOutcome,
  errorText,
  noticeAckError,
  validateAdminForm,
} from '../../lib/registration';

const STORE_LINK_CLASS =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold text-[#414141] bg-[#DCDCDC]/40 hover:bg-[#DCDCDC]/55 transition-colors';

/**
 * "Finish registration" for a signed-in account with no profile at all (contract 17.3):
 * the registrant notice (unless already stored) → the institution's administrator access code →
 * name, surname and consents → one `admins` row → the gate runs again and opens the dashboard.
 * Every backend call goes through `api` (src/lib/registrationApi.js or the dev stand-in).
 * The access code lives only in this component's state: it is never logged or stored.
 */
export default function FinishRegistration({ user, api, noticeNeeded, onRegistered, onSignOut }) {
  const [noticeDone, setNoticeDone] = useState(!noticeNeeded);
  const [noticeLang, setNoticeLang] = useState('en');
  const [noticeChecked, setNoticeChecked] = useState(false);
  const [noticeSaving, setNoticeSaving] = useState(false);
  const [noticeError, setNoticeError] = useState(null);

  const [code, setCode] = useState('');
  const [codeChecking, setCodeChecking] = useState(false);
  const [codeMessage, setCodeMessage] = useState(null);
  const [university, setUniversity] = useState(null);

  const [name, setName] = useState('');
  const [surname, setSurname] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  const busy = noticeSaving || codeChecking || submitting;
  const codeInputRef = useRef(null);
  const nameInputRef = useRef(null);

  // Move the focus to where the person continues.
  useEffect(() => {
    if (!noticeDone) return;
    if (university) nameInputRef.current?.focus();
    else codeInputRef.current?.focus();
  }, [noticeDone, university]);

  const continueFromNotice = async () => {
    if (busy) return;
    if (!noticeChecked) {
      setNoticeError(TEXT.noticeRequired);
      return;
    }
    setNoticeError(null);
    setNoticeSaving(true);
    const error = await api.acknowledgeNotice();
    const problem = noticeAckError(error);
    setNoticeSaving(false);
    if (problem) {
      console.error('Could not store the registrant notice acknowledgement:', errorText(error));
      setNoticeError(problem);
      return;
    }
    setNoticeDone(true);
  };

  const checkCode = async (e) => {
    e.preventDefault();
    if (busy) return;
    const value = cleanCode(code);
    if (!value) {
      setCodeMessage(TEXT.codeEmpty);
      return;
    }
    setCodeMessage(null);
    setCodeChecking(true);
    const result = await api.checkAdminCode(value);
    const outcome = codeOutcome(result);
    setCodeChecking(false);
    if (outcome.status === 'accepted') {
      setUniversity(outcome.university);
      setCode('');
      setFormError(null);
      return;
    }
    if (outcome.status === 'error') {
      console.error('check_role_code failed:', errorText(result?.error));
    }
    setCodeMessage(outcome.message);
  };

  const enterDifferentCode = () => {
    if (busy) return;
    setUniversity(null);
    setCode('');
    setCodeMessage(null);
    setFormError(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !university) return;
    const problem = validateAdminForm({ name, surname, termsAccepted });
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError(null);
    setSubmitting(true);
    const error = await api.createAdmin(
      adminRow({ userId: user.id, name, surname, university, marketingOptIn })
    );
    const outcome = adminInsertOutcome(error);
    if (outcome.kind === 'ok' || outcome.kind === 'exists') {
      // The gate checks again and opens the dashboard; this screen goes away.
      onRegistered();
      return;
    }
    setSubmitting(false);
    if (outcome.kind === 'code_again') {
      setUniversity(null);
      setCode('');
      setCodeMessage(outcome.message);
      return;
    }
    console.error('Could not insert the admins row:', errorText(error));
    setFormError(outcome.message);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#FFFFFF] via-[#DCDCDC]/20 to-[#FFFFFF] flex flex-col items-center px-4 py-8 sm:py-12">
      <main className="max-w-md w-full">
        <div className={`${FORM_CARD_CLASS} px-5 py-7 sm:p-8`}>
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-[#DCDCDC]/40 rounded-[16px] mx-auto flex items-center justify-center mb-4 shadow-[0_8px_20px_rgba(65,65,65,0.08)] overflow-hidden">
              <img src={appIcon} alt="SimuFlow" className="w-full h-full object-cover" />
            </div>
            <h1 className="text-2xl font-extrabold text-[#414141]">
              Finish registration
            </h1>
            <p className="text-[#414141]/70 mt-2 text-sm font-medium">
              Register as an administrator of your centre's SimuFlow dashboard.
            </p>
            <p className="mt-3 text-xs text-[#414141]/70">
              Signed in as <span className="font-bold text-[#414141] break-all">{user?.email || 'unknown account'}</span>
            </p>
          </div>

          {!noticeDone ? (
            <div className="space-y-4">
              <RegistrantNotice
                lang={noticeLang}
                onLangChange={setNoticeLang}
                checked={noticeChecked}
                onCheckedChange={(checked) => {
                  setNoticeChecked(checked);
                  if (checked) setNoticeError(null);
                }}
                name="adminNoticeAccepted"
                required={false}
                disabled={busy}
              />
              {noticeError && (
                <div role="alert" className={ERROR_BOX_CLASS}>
                  {noticeError}
                </div>
              )}
              <button type="button" onClick={continueFromNotice} disabled={busy} className={SUBMIT_BUTTON_CLASS}>
                {noticeSaving ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                    Saving...
                  </>
                ) : (
                  'Continue'
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {university ? (
                <div>
                  <span className={LABEL_CLASS}>Institution access code</span>
                  <div role="status" className={`${INFO_BOX_CLASS} flex items-start gap-3`}>
                    <CheckCircle2 className="w-5 h-5 text-[#34A853] shrink-0" aria-hidden="true" />
                    <span>
                      Code accepted. Institution: <span className="text-[#78003F]">{university}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={enterDifferentCode}
                    disabled={busy}
                    className={`${QUIET_LINK_CLASS} mt-2 text-xs disabled:opacity-60`}
                  >
                    Enter a different code
                  </button>
                </div>
              ) : (
                <form onSubmit={checkCode} noValidate>
                  <label htmlFor="admin-access-code" className={LABEL_CLASS}>
                    Institution access code
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                      <KeyRound
                        className="w-4 h-4 text-[#414141]/50 absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        ref={codeInputRef}
                        id="admin-access-code"
                        type="text"
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value);
                          if (codeMessage) setCodeMessage(null);
                        }}
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="Access code"
                        aria-describedby="admin-access-code-message"
                        aria-invalid={codeMessage ? true : undefined}
                        disabled={busy}
                        className={`${INPUT_CLASS} pl-10`}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="shrink-0 min-w-[92px] px-5 rounded-full bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold flex items-center justify-center transition-all disabled:opacity-70 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#78003F]/40 focus-visible:ring-offset-2"
                    >
                      {codeChecking ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                          <span className="sr-only">Checking</span>
                        </>
                      ) : (
                        'Check'
                      )}
                    </button>
                  </div>
                  <p
                    id="admin-access-code-message"
                    aria-live="polite"
                    className={`mt-2 min-h-[2.5rem] text-sm font-semibold ${codeMessage ? 'text-[#E64164]' : 'text-[#414141]/60 font-medium'}`}
                  >
                    {codeMessage || 'Ask your centre for this code.'}
                  </p>
                </form>
              )}

              {university && (
                <form onSubmit={submit} noValidate className="space-y-4 border-t border-[#DCDCDC]/70 pt-6">
                  <div>
                    <label htmlFor="admin-first-name" className={LABEL_CLASS}>
                      First name
                    </label>
                    <input
                      ref={nameInputRef}
                      id="admin-first-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      autoComplete="given-name"
                      placeholder="John"
                      disabled={busy}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-last-name" className={LABEL_CLASS}>
                      Last name
                    </label>
                    <input
                      id="admin-last-name"
                      type="text"
                      value={surname}
                      onChange={(e) => setSurname(e.target.value)}
                      required
                      autoComplete="family-name"
                      placeholder="Doe"
                      disabled={busy}
                      className={INPUT_CLASS}
                    />
                    <p className="mt-1.5 text-xs text-[#414141]/60">
                      Latin letters only, without accents (e.g. s instead of š).
                    </p>
                  </div>

                  <div className="space-y-3 pt-1">
                    <label className="flex items-start gap-3 select-none">
                      <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                        required
                        disabled={busy}
                        className={CHECKBOX_CLASS}
                      />
                      <span className="text-sm font-semibold text-[#414141]/90 leading-relaxed">
                        I agree to the{' '}
                        <a href="/terms" target="_blank" rel="noreferrer" className="text-[#78003F] hover:underline">
                          Terms of Use
                        </a>{' '}
                        and{' '}
                        <a href="/privacy" target="_blank" rel="noreferrer" className="text-[#78003F] hover:underline">
                          Privacy Policy
                        </a>
                        .
                      </span>
                    </label>
                    <label className="flex items-start gap-3 select-none">
                      <input
                        type="checkbox"
                        checked={marketingOptIn}
                        onChange={(e) => setMarketingOptIn(e.target.checked)}
                        disabled={busy}
                        className={CHECKBOX_CLASS}
                      />
                      <span className="text-sm font-semibold text-[#414141]/80 leading-relaxed">
                        I want to receive e-mails and updates.
                      </span>
                    </label>
                  </div>

                  {formError && (
                    <div role="alert" className={ERROR_BOX_CLASS}>
                      {formError}
                    </div>
                  )}

                  <button type="submit" disabled={busy} className={SUBMIT_BUTTON_CLASS}>
                    {submitting ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                        Finishing...
                      </>
                    ) : (
                      'Finish registration'
                    )}
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={onSignOut}
              disabled={submitting}
              className={`${QUIET_LINK_CLASS} inline-flex items-center gap-1.5 text-xs disabled:opacity-60`}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Not your account? Sign out
            </button>
          </div>
        </div>

        <aside className="mt-6 text-center px-2" aria-label="Other roles">
          <p className="text-sm text-[#414141]/70 text-balance">
            Students, residents, teachers and guests register in the SimuFlow app.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <a href={PLAY_STORE_URL} target="_blank" rel="noreferrer" className={STORE_LINK_CLASS}>
              <GooglePlayIcon className="w-5 h-5" />
              Google Play
            </a>
            <a href={APP_STORE_URL} target="_blank" rel="noreferrer" className={STORE_LINK_CLASS}>
              <AppleIcon className="w-5 h-5" />
              App Store
            </a>
          </div>
        </aside>
      </main>
    </div>
  );
}
