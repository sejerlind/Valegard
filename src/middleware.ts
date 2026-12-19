import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Keeps the auth session fresh, and keeps the site closed to strangers.
 *
 * Every page needs an account. The pages are a convenience gate; the real
 * boundary is in Postgres, where the jobs table is readable only by a
 * signed-in account and writable only by an admin. Someone who got past
 * this would still see nothing.
 *
 * Accounts are made by the DM in the Supabase dashboard. Public signups
 * must stay off, or anyone could let themselves in.
 */

/*
 * Reachable without a session, each for its own reason:
 *   /login            you cannot sign in from behind a sign-in gate
 *   /oauth/*          the OAuth flow carries its own sign-in step
 *   /.well-known/*    discovery has to be readable for OAuth to start
 *   /api/mcp          authenticates per request with a bearer token
 */
const OPEN = ["/login", "/oauth", "/.well-known", "/api/mcp"];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  /*
   * getClaims verifies the token against the project's public keys
   * instead of asking the auth server on every single request. It still
   * goes through getSession first, so an expiring token is refreshed and
   * the cookie written back exactly as before.
   */
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims?.sub ? claims.claims : null;

  const { pathname } = request.nextUrl;

  if (OPEN.some((prefix) => pathname.startsWith(prefix))) {
    // Already signed in? No reason to look at the sign-in page.
    if (pathname === "/login" && user) {
      const url = request.nextUrl.clone();
      url.pathname = request.nextUrl.searchParams.get("next") ?? "/delver";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return response;
  }

  if (!user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  /*
   * Everything except Next's own assets and static files. Those carry no
   * campaign content, and gating them would break the sign-in page's own
   * styling.
   */
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
