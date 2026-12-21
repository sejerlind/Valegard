import type { Metadata } from "next";
import Link from "next/link";
import { MapAdmin } from "@/components/admin/MapAdmin";
import { SignOutButton } from "@/components/admin/SignOutButton";
import {
  getAllMapMarkers,
  getMapSettings,
} from "@/lib/map-markers-server";
import { getUser, isAdmin } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "The Map",
  robots: { index: false, follow: false },
};

/** Always the database as it is now, never a cached copy. */
export const dynamic = "force-dynamic";

export default async function MapAdminPage() {
  const [user, admin] = await Promise.all([getUser(), isAdmin()]);

  if (!admin) {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="font-display text-2xl tracking-[0.1em] text-[#e9d4a6]">
          Not an admin
        </h1>
        <p className="mt-4 font-serif text-[#b4a382]">
          You are signed in as {user?.email}, but that account is not in the
          admins table, so it cannot change the map.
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

  const [markers, settings] = await Promise.all([
    getAllMapMarkers(),
    getMapSettings(),
  ]);

  return (
    <div className="mx-auto max-w-[90rem] px-6 py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(196,171,126,0.2)] pb-6">
        <div>
          <p className="display-caps text-[0.6rem] text-[#9a8a6a]">
            Delvers&rsquo; Workshop
          </p>
          <h1 className="mt-2 font-display text-3xl tracking-[0.1em] text-[#e9d4a6]">
            The Map
          </h1>
          <p className="mt-2 max-w-2xl font-serif text-sm text-[#9a8a6a]">
            Every place named on the city map. Click where a new one belongs,
            drag a marker to move it, and hide the ones the party has not
            found yet — a hidden marker is withheld by the database, so it is
            not sitting in the page waiting to be read.
          </p>
        </div>
        <div className="flex gap-3">
          <Link href="/world" className="admin-button-quiet">
            View the map
          </Link>
          <Link href="/admin" className="admin-button-quiet">
            The board
          </Link>
          <SignOutButton />
        </div>
      </header>

      {markers.length === 0 ? (
        <p className="admin-error">
          No markers yet. Run supabase/migrations/2026-12-21_map_markers.sql in
          the SQL editor — it creates the table and seeds the thirty places
          already printed on the map. Until then /world falls back to
          the list in src/data/world.ts.
        </p>
      ) : (
        <MapAdmin markers={markers} drawNames={settings.draw_names} />
      )}
    </div>
  );
}
