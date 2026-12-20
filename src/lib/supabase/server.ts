import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";

/** Supabase client for server components, reading the session from cookies. */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a server component, where cookies are read-only.
            // The middleware refreshes the session instead, so this is safe
            // to swallow.
          }
        },
      },
    },
  );
}

export type Viewer = { id: string; email: string | null };

/**
 * The signed-in reader, or null.
 *
 * getClaims verifies the token's signature against the project's public
 * keys rather than asking the auth server who this is, so an ordinary
 * page load makes no network call for identity at all. The project signs
 * with ES256, so the check is genuine cryptography, not a decode: a
 * forged or tampered token fails it.
 *
 * The trade-off is freshness. A token stays valid until it expires, so
 * deleting an account elsewhere is not noticed here until then. Writing
 * is unaffected either way, because Postgres checks the token itself on
 * every query.
 *
 * Wrapped in cache() so the layout and the page share one answer.
 */
export const getUser = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;

  const claims = data.claims as { sub: string; email?: string };
  return { id: claims.sub, email: claims.email ?? null };
});

/**
 * The signed-in reader's Supabase access token, or null.
 *
 * Wanted only where a request has to be made *as* that person against the
 * REST API rather than through a client — the chat's board tools are the
 * one caller. Read from the session cookie rather than verified like
 * getUser's claims, because the point here is the token itself, and
 * Postgres verifies it on arrival anyway.
 */
export const getAccessToken = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session?.access_token ?? null;
});

/**
 * True when the signed-in user has a row in public.admins. The check runs
 * in the database through the is_admin() helper, so the answer cannot be
 * faked from the browser.
 */
export const isAdmin = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_admin");
  if (error) return false;
  return data === true;
});
