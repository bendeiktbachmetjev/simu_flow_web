import React from 'react';

// The SimuFlow app in the two stores; used by the landing page and the admin registration.
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.simuflow.app&pli=1';
export const APP_STORE_URL = 'https://apps.apple.com/lt/app/simuflow/id6760581109';

export function GooglePlayIcon(props) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path d="M3.6 2.5c-.4.3-.6.8-.6 1.4v16.2c0 .6.2 1.1.6 1.4l10.3-9.5L3.6 2.5z" fill="#414141" opacity="0.85" />
      <path d="M14.5 11.9l2.7-2.5-3.1-1.8-9.1-5.1 9.5 9.4z" fill="#78003F" opacity="0.95" />
      <path d="M14.1 16.4l3.1-1.8-2.7-2.5-9.5 9.4 9.1-5.1z" fill="#E64164" opacity="0.95" />
      <path d="M18 9.9l2.2 1.2c.9.5.9 1.3 0 1.8L18 14.1l-3.1-2.1L18 9.9z" fill="#414141" opacity="0.65" />
    </svg>
  );
}

export function AppleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path
        d="M16.9 12.7c0-1.9 1.5-2.8 1.6-2.9-0.9-1.3-2.2-1.5-2.7-1.5-1.1-0.1-2.2 0.6-2.7 0.6s-1.4-0.6-2.4-0.6c-1.2 0-2.3 0.7-2.9 1.7-1.2 2.1-0.3 5.2 0.9 6.9 0.6 0.9 1.3 1.8 2.2 1.8 0.9 0 1.2-0.6 2.3-0.6 1 0 1.3 0.6 2.3 0.6 1 0 1.6-0.9 2.2-1.8 0.7-1 1-1.9 1-2 0 0-1.8-0.7-1.8-3.2z"
        fill="#414141"
        opacity="0.85"
      />
      <path
        d="M14.5 6.7c0.5-0.6 0.8-1.5 0.7-2.4-0.8 0-1.7 0.5-2.2 1.1-0.5 0.6-0.9 1.5-0.7 2.4 0.9 0.1 1.7-0.4 2.2-1.1z"
        fill="#414141"
        opacity="0.85"
      />
    </svg>
  );
}
