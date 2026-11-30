import React from 'react';
import { LogOut } from 'lucide-react';
import { rolePhrase } from '../../lib/registration';
import { CARD_CLASS, PAGE_CLASS, PRIMARY_BUTTON_CLASS } from '../../components/styles';

/**
 * A signed-in person without an `admins` row whose account already has another profile
 * (teacher, student, resident, guest). No registration here: one account, one profile.
 */
export default function OtherProfileCard({ email, role, onSignOut }) {
  return (
    <div className={PAGE_CLASS}>
      <main className={CARD_CLASS}>
        <div className="w-16 h-16 bg-[#E64164]/10 rounded-[20px] mx-auto flex items-center justify-center mb-5">
          <LogOut className="w-8 h-8 text-[#E64164]" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-extrabold text-[#414141] mb-2">No administrator access</h1>
        <p className="text-sm text-[#414141]/70 mb-1">You are signed in as</p>
        <p className="text-sm font-bold text-[#414141] mb-4 break-all">{email || 'unknown account'}</p>
        <p className="text-sm text-[#414141]/70 mb-2">
          This account is registered as {rolePhrase(role)} in the SimuFlow app.
        </p>
        <p className="text-sm text-[#414141]/70 mb-6">
          The dashboard is for centre administrators. Keep using the app with this account, or
          sign out and sign in with your administrator account.
        </p>
        <button type="button" onClick={onSignOut} className={PRIMARY_BUTTON_CLASS}>
          Sign out
        </button>
      </main>
    </div>
  );
}
