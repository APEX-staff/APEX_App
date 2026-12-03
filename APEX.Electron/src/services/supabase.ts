import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type SupabaseEndpoint = 'primary' | 'secondary';

export interface SupabaseConfig {
  url: string;
  key: string;
}

export const SUPABASE_CONFIGS: Record<SupabaseEndpoint, SupabaseConfig> = {
  primary: {
    url: 'https://cvecpplwoduujrvoduku.supabase.co',
    key: 'sb_publishable_lxGJVSk8ESGalxlV9svi8g_lwPPYayD'
  },
  secondary: {
    url: 'https://enmhmvlngohnyjyqcuvn.supabase.co',
    key: 'sb_publishable_sDmARtkkan3eswfKiUIlfA_ZMSs-QS3'
  }
};

const STORAGE_KEY = 'apex_supabase_endpoint';

function getInitialEndpoint(): SupabaseEndpoint {
  if (typeof window !== 'undefined' && window.localStorage) {
    const saved = window.localStorage.getItem(STORAGE_KEY) as SupabaseEndpoint;
    if (saved === 'primary' || saved === 'secondary') {
      return saved;
    }
  }
  return 'primary';
}

let currentEndpoint: SupabaseEndpoint = getInitialEndpoint();

const clientCache: Partial<Record<SupabaseEndpoint, SupabaseClient>> = {};

function initClient(endpoint: SupabaseEndpoint): SupabaseClient {
  const config = SUPABASE_CONFIGS[endpoint];
  return createClient(config.url, config.key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true
    },
    realtime: {
      params: {
        eventsPerSecond: 10
      }
    }
  });
}

export function getClientForEndpoint(endpoint: SupabaseEndpoint): SupabaseClient {
  if (!clientCache[endpoint]) {
    clientCache[endpoint] = initClient(endpoint);
  }
  return clientCache[endpoint]!;
}

// Pre-initialize both
export const primarySupabase = getClientForEndpoint('primary');
export const secondarySupabase = getClientForEndpoint('secondary');

let activeClient = getClientForEndpoint(currentEndpoint);

const listeners = new Set<(endpoint: SupabaseEndpoint) => void>();

export function getCurrentEndpoint(): SupabaseEndpoint {
  return currentEndpoint;
}

export function switchEndpoint(endpoint: SupabaseEndpoint): SupabaseClient {
  if (currentEndpoint !== endpoint) {
    currentEndpoint = endpoint;
    activeClient = getClientForEndpoint(endpoint);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, endpoint);
    }
    listeners.forEach((listener) => {
      try {
        listener(endpoint);
      } catch (err) {
        console.error('Error in supabase endpoint change listener:', err);
      }
    });
  }
  return activeClient;
}

export function onEndpointChange(listener: (endpoint: SupabaseEndpoint) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSupabase(): SupabaseClient {
  return activeClient;
}

/**
 * Proxy wrapper so `supabase.from(...)`, `supabase.channel(...)`, etc.
 * will always transparently route to the currently active endpoint client.
 */
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = activeClient as any;
    const value = client[prop];
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  }
});
