import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase client for the browser, carrying the signed-in session.
 * Used by the admin screens; the public job board uses the plain
 * read-only client in src/lib/supabase.ts instead.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
