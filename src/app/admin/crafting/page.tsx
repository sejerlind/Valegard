import type { Metadata } from "next";
import Link from "next/link";
import { CraftingAdmin } from "@/components/admin/CraftingAdmin";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { getCraftingData } from "@/lib/crafting-server";
import { getUser, isAdmin } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Crafting",
  robots: { index: false, follow: false },
};

/** Always the database as it is now, never a cached copy. */
export const dynamic = "force-dynamic";

export default async function CraftingPage() {
  const [user, admin] = await Promise.all([getUser(), isAdmin()]);

  if (!admin) {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="font-display text-2xl tracking-[0.1em] text-[#e9d4a6]">
          Not an admin
        </h1>
        <p className="mt-4 font-serif text-[#b4a382]">
          You are signed in as {user?.email}, but that account is not in the
          admins table, so it cannot see the campaign&rsquo;s workings.
        </p>
        <div className="mt-8 flex justify-center gap-4">
          <SignOutButton />
          <Link href="/job-board" className="admin-button-quiet">
            Back to the board
          </Link>
        </div>
      </div>
    );
  }

  const data = await getCraftingData();

  return (
    <div className="mx-auto max-w-[90rem] px-6 py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(196,171,126,0.2)] pb-6">
        <div>
          <p className="display-caps text-[0.6rem] text-[#9a8a6a]">
            Delvers&rsquo; Workshop
          </p>
          <h1 className="mt-2 font-display text-3xl tracking-[0.1em] text-[#e9d4a6]">
            Crafting
          </h1>
          <p className="mt-2 font-serif text-sm text-[#9a8a6a]">
            The resource database and every recipe. What a craft costs, what
            it requires and the DC it rolls against are computed from the
            ingredients — change a price and everything using it reprices.
          </p>
        </div>
        <div className="flex gap-3">
          <Link href="/admin" className="admin-button-quiet">
            The board
          </Link>
          <SignOutButton />
        </div>
      </header>

      <CraftingAdmin data={data} />
    </div>
  );
}
