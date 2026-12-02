import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

// Immediately preconnect DNS + TLS to Supabase before React mounts
if (supabaseUrl && typeof document !== 'undefined') {
  try {
    const origin = new URL(supabaseUrl).origin;
    if (!document.querySelector(`link[rel="preconnect"][href="${origin}"]`)) {
      const dns = document.createElement('link');
      dns.rel = 'dns-prefetch';
      dns.href = origin;
      document.head.appendChild(dns);

      const preconnect = document.createElement('link');
      preconnect.rel = 'preconnect';
      preconnect.href = origin;
      preconnect.crossOrigin = 'anonymous';
      document.head.appendChild(preconnect);
    }
  } catch {
    /* ignore invalid URL preconnect */
  }
}

export const supabase = (supabaseUrl && supabaseAnonKey) 
  ? createClient(supabaseUrl, supabaseAnonKey) 
  : null;

const KEEP_ALIVE_STORAGE_KEY = 'sb_last_ping';
const KEEP_ALIVE_SESSION_KEY = 'sb_ping_checked_session';
const KEEP_ALIVE_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
let _keepAliveInFlight = false;

/**
 * Non-blocking, silent keep-alive ping throttled to once per 24 hours per browser.
 */
export async function pingSupabaseKeepAlive(): Promise<void> {
  if (!supabase || typeof window === 'undefined' || _keepAliveInFlight) return;
  try {
    if (window.sessionStorage.getItem(KEEP_ALIVE_SESSION_KEY) === '1') {
      return;
    }
    const lastPingRaw = window.localStorage.getItem(KEEP_ALIVE_STORAGE_KEY);
    const lastPing = lastPingRaw ? Number(lastPingRaw) : 0;
    const now = Date.now();
    if (lastPing && !Number.isNaN(lastPing) && now - lastPing < KEEP_ALIVE_INTERVAL_MS) {
      return;
    }

    _keepAliveInFlight = true;
    window.sessionStorage.setItem(KEEP_ALIVE_SESSION_KEY, '1');
    const { error } = await supabase.from('portfolio_data').select('id').limit(1);
    if (!error) {
      window.localStorage.setItem(KEEP_ALIVE_STORAGE_KEY, String(now));
    }
  } catch {
    // Silent fail: never block rendering or expose console errors
  } finally {
    _keepAliveInFlight = false;
  }
}
