import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Optional Supabase wiring (spec §7.2/§11, Phase 1).
 *
 * The app runs fully without these keys (local-browser persistence, clearly
 * labelled in the UI). When VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY are
 * set AND the migration in supabase/migrations/ has been applied to that
 * project, later phases sync `ga1a_projects.data` (the .ga1a JSON) behind
 * Supabase Auth + the row-level policies in that migration.
 *
 * The service-role key must NEVER appear here or in any VITE_ variable.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  client ??= createClient(url as string, anonKey as string, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  return client;
}

export const SUPABASE_SETUP_HINT =
  'Create a Supabase project (e.g. “ga1a”) → apply supabase/migrations/20270101000000_ga1a_core.sql ' +
  '→ copy Project URL + anon/publishable key into .env (see .env.example) → redeploy.';
