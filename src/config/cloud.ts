/**
 * Embedded cloud backend configuration.
 *
 * The Supabase URL and anon key are baked into the app at build time so users never
 * have to paste them in. The anon key is a public client key by design: it is safe to
 * ship inside a web bundle because row-level security policies decide what each
 * signed-in user may read or write. Never put the service-role key here.
 *
 * Resolution order:
 * 1. `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` at build time (CI overrides).
 * 2. The embedded values below.
 *
 * Leave both embedded values empty to ship a build that stays local-only.
 */

const EMBEDDED_SUPABASE_URL = 'https://vjshfyjpmglkprqvzccl.supabase.co';
const EMBEDDED_SUPABASE_ANON_KEY = 'sb_publishable_YLMSL75L-NJitH08aXyisw_VBT3M5dE';

export interface CloudBackendConfig {
  url: string;
  anonKey: string;
}

function readEnv(name: string): string {
  const value = (import.meta.env as Record<string, unknown>)[name];
  return typeof value === 'string' ? value.trim() : '';
}

export function resolveCloudConfig(): CloudBackendConfig | null {
  const url = readEnv('VITE_SUPABASE_URL') || EMBEDDED_SUPABASE_URL.trim();
  const anonKey = readEnv('VITE_SUPABASE_ANON_KEY') || EMBEDDED_SUPABASE_ANON_KEY.trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isCloudBackendEmbedded(): boolean {
  return resolveCloudConfig() !== null;
}
