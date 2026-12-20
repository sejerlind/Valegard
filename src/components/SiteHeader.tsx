import Link from "next/link";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { getUser, isAdmin } from "@/lib/supabase/server";

const NAV = [
  { href: "/", label: "Valegard" },
  { href: "/delver", label: "Your Delver" },
  { href: "/world", label: "The World" },
  { href: "/job-board", label: "Job Board" },
  { href: "/religions", label: "Religions" },
  { href: "/chat", label: "The Archive" },
];

/* Only ever rendered for an admin, and marked out in gold from the rest. */
const ADMIN_NAV = [
  { href: "/admin", label: "Workshop" },
  { href: "/admin/crafting", label: "Crafting" },
];

export async function SiteHeader() {
  /*
   * Every page is behind a sign-in now, so the header is where a reader
   * sees which account they are on and how to leave it. Signed out, it
   * stays a plain nav: the only page they can reach is /login.
   */
  const [user, admin] = await Promise.all([getUser(), isAdmin()]);

  return (
    <header
      className="border-b border-[rgba(196,171,126,0.15)]"
      suppressHydrationWarning
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5">
        <Link href="/" className="display-caps text-sm text-[#e2cb9c]">
          Valegard
        </Link>

        <div className="flex flex-wrap items-center gap-6">
          <nav className="flex gap-6" suppressHydrationWarning>
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="display-caps text-[0.62rem] text-[#9a8a6a] transition-colors hover:text-[#e2cb9c]"
              >
                {item.label}
              </Link>
            ))}
            {admin &&
              ADMIN_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="display-caps text-[0.62rem] text-[#c9a861] transition-colors hover:text-[#e9d4a6]"
                >
                  {item.label}
                </Link>
              ))}
          </nav>

          {user && (
            <div className="flex items-center gap-3 border-l border-[rgba(196,171,126,0.2)] pl-6">
              <span
                className="font-serif text-sm text-[#7d6a4d]"
                title={user.email ?? undefined}
              >
                {user.email}
              </span>
              <SignOutButton />
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
