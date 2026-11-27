import { createClient } from '@supabase/supabase-js'

// When Railway/build omits VITE_* vars, placeholders would crash createClient() at import time (white screen).
// These defaults match the SimuFlow Supabase project; override with VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
const DEFAULT_SUPABASE_URL = 'https://lwszdwguarzowduzthbz.supabase.co'
const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_1S3ZG6pQnaDRUyxPK7jM1Q_VRsA6jnw'

const rawUrl = import.meta.env.VITE_SUPABASE_URL
const rawKey = import.meta.env.VITE_SUPABASE_ANON_KEY

const supabaseUrl =
  typeof rawUrl === 'string' && rawUrl.trim() && rawUrl.trim() !== 'YOUR_SUPABASE_URL'
    ? rawUrl.trim()
    : DEFAULT_SUPABASE_URL

const supabaseAnonKey =
  typeof rawKey === 'string' && rawKey.trim() && rawKey.trim() !== 'YOUR_SUPABASE_ANON_KEY'
    ? rawKey.trim()
    : DEFAULT_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
})

/**
 * A client that never stores a session and never reads one from the URL.
 * For one-off calls made for somebody who is not signing in to the website
 * (confirming an e-mail address from the app's sign-up mail). Using the main
 * client there would replace the session of an admin signed in in the same browser.
 */
export function createEphemeralClient() {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'sb-simuflow-email-confirm',
    },
  })
}

/** Base URL for OAuth redirects (custom domain vs Railway preview). */
export function getPublicAppUrl() {
  const configured = import.meta.env.VITE_PUBLIC_APP_URL
  if (typeof configured === 'string' && configured.trim()) {
    return configured.replace(/\/+$/, '')
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return ''
}
