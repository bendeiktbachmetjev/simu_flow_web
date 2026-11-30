import React, { useEffect, useRef, useState } from 'react';
import { Loader2, CheckCircle, AlertCircle } from 'lucide-react';
import { createEphemeralClient } from '../lib/supabase';
import { readTokenHash, classifyVerifyError } from '../lib/emailConfirm';

// Landing page for the link in the app's sign-up mail:
//   /confirm-email?token_hash=<hash>&type=email
// Nothing is sent on load (mail scanners open links on their own); the address
// is confirmed only when a person presses the button.

const TEXTS = {
  ready: {
    ltTitle: 'Patvirtinkite el. pašto adresą',
    enTitle: 'Confirm your e-mail address',
    lt: 'Paspauskite mygtuką, kad užbaigtumėte registraciją SimuFlow programėlėje.',
    en: 'Press the button to finish signing up for the SimuFlow app.',
  },
  success: {
    ltTitle: 'El. paštas patvirtintas',
    enTitle: 'E-mail confirmed',
    lt: 'Grįžkite į SimuFlow programėlę ir prisijunkite savo el. paštu ir slaptažodžiu.',
    en: 'Go back to the SimuFlow app and sign in with your e-mail and password.',
  },
  used: {
    ltTitle: 'Nuoroda nebegalioja',
    enTitle: 'This link is no longer valid',
    lt: 'Gali būti, kad el. paštas jau patvirtintas – pabandykite prisijungti SimuFlow programėlėje. Jei prisijungti nepavyksta, programėlėje užsiregistruokite dar kartą tuo pačiu el. paštu – atsiųsime naują nuorodą.',
    en: 'Your e-mail may already be confirmed – try signing in to the SimuFlow app. If that does not work, sign up again in the app with the same e-mail and we will send a new link.',
  },
  error: {
    ltTitle: 'Nepavyko patvirtinti',
    enTitle: 'Could not confirm',
    lt: 'Patikrinkite interneto ryšį ir bandykite dar kartą.',
    en: 'Check your internet connection and try again.',
  },
  missing: {
    ltTitle: 'Čia patvirtinamas el. paštas',
    enTitle: 'This page confirms your e-mail',
    lt: 'Atidarykite nuorodą iš SimuFlow laiško. Jei laiško neturite, užsiregistruokite SimuFlow programėlėje.',
    en: 'Open the link from the SimuFlow e-mail. If you have no such e-mail, sign up in the SimuFlow app.',
  },
};
TEXTS.verifying = TEXTS.ready;

// After a confirmation: the secondary way out for somebody who registers as an administrator
// on the website (the app is still the main way).
const ADMIN_PATH = '/admin';

const PAGE_PATH = '/confirm-email';
const PAGE_TITLE = 'SimuFlow – el. pašto patvirtinimas';

function clearQueryString() {
  try {
    window.history.replaceState(null, '', PAGE_PATH);
  } catch {
    // ignore: the address bar keeps the old link, nothing else depends on it
  }
}

export default function ConfirmEmail() {
  const [tokenHash] = useState(() =>
    typeof window === 'undefined' ? null : readTokenHash(window.location.search)
  );
  const [state, setState] = useState(() => {
    // Dev server only: `?confirmDemo=<state>` shows a state without a real link.
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      const demo = new URLSearchParams(window.location.search).get('confirmDemo');
      if (demo && TEXTS[demo]) return demo;
    }
    return tokenHash ? 'ready' : 'missing';
  });
  const clientRef = useRef(null);
  const busyRef = useRef(false);

  useEffect(() => {
    const previous = document.title;
    document.title = PAGE_TITLE;
    return () => {
      document.title = previous;
    };
  }, []);

  const confirm = async () => {
    if (!tokenHash || busyRef.current) return;
    busyRef.current = true;
    setState('verifying');
    try {
      if (!clientRef.current) clientRef.current = createEphemeralClient();
      const client = clientRef.current;
      let error = null;
      try {
        const result = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
        error = result?.error ?? null;
      } catch (thrown) {
        error = thrown || {};
      }

      if (!error) {
        setState('success');
        try {
          // The session that verify created is not wanted on the website.
          await client.auth.signOut({ scope: 'local' });
        } catch {
          // best effort
        }
        clearQueryString();
        return;
      }

      const kind = classifyVerifyError(error);
      setState(kind);
      if (kind === 'used') clearQueryString();
    } finally {
      busyRef.current = false;
    }
  };

  const t = TEXTS[state];
  const verifying = state === 'verifying';
  const showButton = state === 'ready' || state === 'verifying' || state === 'error';

  let icon;
  if (state === 'success') {
    icon = <CheckCircle aria-hidden="true" className="w-14 h-14 text-[#34A853] stroke-[1.5]" />;
  } else if (state === 'used' || state === 'error') {
    icon = <AlertCircle aria-hidden="true" className="w-14 h-14 text-[#E64164] stroke-[1.5]" />;
  } else {
    icon = null;
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#FFFFFF] via-[#DCDCDC]/20 to-[#FFFFFF] flex flex-col justify-center items-center p-4">
      <main className="max-w-md w-full">
        <div className="bg-[#FFFFFF] rounded-[24px] shadow-[0_8px_20px_rgba(65,65,65,0.08)] border border-[#DCDCDC]/60 px-6 py-8 sm:p-8">
          <div className="w-16 h-16 bg-[#FFFFFF] rounded-[16px] mx-auto flex items-center justify-center mb-6 shadow-[0_8px_20px_rgba(65,65,65,0.08)] border border-[#DCDCDC]/60 overflow-hidden">
            <img src="/email/icon.png?v=1" alt="SimuFlow" width="64" height="64" className="w-full h-full object-cover" />
          </div>

          <div aria-live="polite" className="text-center">
            {icon && <div className="flex justify-center mb-4">{icon}</div>}
            <h1 lang="lt" className="text-2xl font-extrabold text-[#414141] leading-tight">
              {t.ltTitle}
            </h1>
            <p lang="en" className="mt-1 text-base font-semibold text-[#414141]/75">
              {t.enTitle}
            </p>
            <p lang="lt" className="mt-5 text-[15px] leading-relaxed font-medium text-[#414141]">
              {t.lt}
            </p>
            <p lang="en" className="mt-2 text-[15px] leading-relaxed text-[#414141]/75">
              {t.en}
            </p>

            {state === 'success' && (
              <p className="mt-6 text-sm text-[#414141]/75">
                <span lang="lt">Šį langą galite uždaryti.</span>
                {' · '}
                <span lang="en">You can close this window.</span>
              </p>
            )}

            {state === 'success' && (
              <div className="mt-6 pt-5 border-t border-[#DCDCDC]/70 text-sm leading-relaxed">
                <a
                  href={ADMIN_PATH}
                  className="inline-block font-semibold text-[#78003F] hover:text-[#E64164] underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
                >
                  <span lang="lt" className="block">Registruojatės kaip administratorius? Tęskite svetainėje</span>
                  <span lang="en" className="block mt-0.5 font-medium text-[#414141]/75">
                    Registering as an administrator? Continue on the website
                  </span>
                </a>
              </div>
            )}
          </div>

          {showButton && (
            <button
              type="button"
              onClick={confirm}
              disabled={verifying}
              aria-busy={verifying}
              className="w-full mt-7 min-h-[48px] bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold text-base py-3.5 px-5 rounded-full transition-all shadow-[0_8px_20px_rgba(65,65,65,0.08)] flex items-center justify-center gap-3 disabled:opacity-70 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#E64164]/40 focus-visible:ring-offset-2"
            >
              {verifying ? (
                <>
                  <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" />
                  <span>
                    <span lang="lt">Tvirtinama…</span> · <span lang="en">Confirming…</span>
                  </span>
                </>
              ) : state === 'error' ? (
                <span>
                  <span lang="lt">Bandyti dar kartą</span> · <span lang="en">Try again</span>
                </span>
              ) : (
                <span>
                  <span lang="lt">Patvirtinti</span> · <span lang="en">Confirm</span>
                </span>
              )}
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
