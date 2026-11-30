import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { registrationApi } from '../lib/registrationApi';
import { decideGateCard, noticeNeeded } from '../lib/registration';
import { CARD_CLASS, PAGE_CLASS, SECONDARY_BUTTON_CLASS } from '../components/styles';
import AdminShell from './AdminShell';
import Splash from './ui/Splash';
import { AdminProvider } from './context/AdminContext';
import { resetAnalyticsCache } from './context/AnalyticsContext';
import { DEMO_USER, exitDemoMode } from './dev/demo';
import OtherProfileCard from './register/OtherProfileCard';
import FinishRegistration from './register/FinishRegistration';

// The admins table lets a user read only their own row, so "no row" means "not an administrator".
const toAdmin = (row) => ({
  id: row.id,
  name: row.name || '',
  surname: row.surname || '',
  university: typeof row.university === 'string' && row.university.trim() ? row.university : null,
});

/**
 * The admin area is administrator-only: any other signed-in account would silently see
 * empty or foreign data through RLS, and the calendar does no check of its own.
 * Mounted with key = user id, so a different user always starts from 'checking'.
 *
 * Without an `admins` row the person sees one of two cards (contract 17.3):
 *   'other'    - the account has a teacher / student / resident / guest profile: say so, sign out;
 *   'register' - no profile at all: finish registration as an administrator.
 * `registerDemo` ({ api, user }) is the dev-server-only stand-in for the backend
 * (src/admin/dev/registerDemo.js); it is ignored in production builds.
 */
export default function AdminGate({ session = null, demoAdmin = null, registerDemo = null }) {
  const demo = import.meta.env.DEV && demoAdmin ? demoAdmin : null;
  const regDemo = import.meta.env.DEV && registerDemo ? registerDemo : null;
  const api = regDemo ? regDemo.api : registrationApi;
  const user = demo ? DEMO_USER : regDemo ? regDemo.user : session?.user ?? null;
  const userId = user?.id ?? null;
  const isDemo = Boolean(demo || regDemo);

  const [access, setAccess] = useState(() =>
    demo ? { status: 'admin', admin: demo } : { status: 'checking', admin: null }
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (demo) return undefined;
    if (!userId) {
      setAccess({ status: 'error', admin: null });
      return undefined;
    }

    let active = true;
    (async () => {
      try {
        const data = await api.readAdmin(userId);
        if (!active) return;
        if (data) {
          setAccess({ status: 'admin', admin: toAdmin(data) });
          return;
        }

        // No administrator row: has the account another kind of profile?
        const card = decideGateCard(await api.findOtherProfile(userId));
        if (!active) return;
        if (card.kind === 'error') {
          console.error('Could not read the profile tables for the administrator gate.');
          setAccess({ status: 'error', admin: null });
          return;
        }
        if (card.kind === 'other') {
          setAccess({ status: 'other', admin: null, role: card.role });
          return;
        }

        // Nothing at all: registration. A failed notice check shows the notice again.
        const ack = await api.hasAcknowledgedNotice(userId);
        if (!active) return;
        setAccess({ status: 'register', admin: null, noticeNeeded: noticeNeeded(ack) });
      } catch (err) {
        console.error(err);
        if (active) setAccess({ status: 'error', admin: null });
      }
    })();

    return () => {
      active = false;
    };
  }, [demo, api, userId, attempt]);

  // Sign-out or a different user: analytics of the previous administrator must not survive.
  useEffect(() => () => resetAnalyticsCache(), [userId]);

  const signOut = useCallback(async () => {
    if (import.meta.env.DEV && isDemo) {
      exitDemoMode();
      return;
    }
    resetAnalyticsCache();
    const { error } = await supabase.auth.signOut();
    // The server could not be reached: still end the session in this browser.
    if (error) await supabase.auth.signOut({ scope: 'local' });
  }, [isDemo]);

  const retry = useCallback(() => {
    setAccess({ status: 'checking', admin: null });
    setAttempt((n) => n + 1);
  }, []);

  const contextValue = useMemo(
    () => ({ user, admin: access.admin, signOut, isDemo }),
    [user, access.admin, signOut, isDemo]
  );

  if (access.status === 'checking') return <Splash />;

  if (access.status === 'other') {
    return <OtherProfileCard email={user?.email} role={access.role} onSignOut={signOut} />;
  }

  if (access.status === 'register') {
    return (
      <FinishRegistration
        user={user}
        api={api}
        noticeNeeded={access.noticeNeeded}
        onRegistered={retry}
        onSignOut={signOut}
      />
    );
  }

  if (access.status === 'error') {
    return (
      <div className={PAGE_CLASS}>
        <div className={CARD_CLASS} role="alert">
          <div className="w-16 h-16 bg-[#E64164]/10 rounded-[20px] mx-auto flex items-center justify-center mb-5">
            <ShieldAlert className="w-8 h-8 text-[#E64164]" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-extrabold text-[#414141] mb-2">Could not check access</h2>
          <p className="text-sm text-[#414141]/70 mb-6">
            We could not confirm that this account is an administrator. Check your
            connection and try again.
          </p>
          <div className="flex items-center justify-center gap-2">
            <button type="button" onClick={retry} className={SECONDARY_BUTTON_CLASS}>
              Retry
            </button>
            <button type="button" onClick={signOut} className={SECONDARY_BUTTON_CLASS}>
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminProvider value={contextValue}>
      <AdminShell />
    </AdminProvider>
  );
}
