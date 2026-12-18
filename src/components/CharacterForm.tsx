"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { parseDndBeyondId, sheetUrl, type Character } from "@/lib/characters";

/**
 * A player's own character. Written straight to the table rather than
 * through a function: the row belongs to them, and row level security
 * says so.
 */
export function CharacterForm({
  userId,
  character,
}: {
  userId: string;
  character: Character | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(character === null);
  const [name, setName] = useState(character?.name ?? "");
  const [klass, setKlass] = useState(character?.class ?? "");
  const [level, setLevel] = useState(
    character?.level ? String(character.level) : "",
  );
  const [ancestry, setAncestry] = useState(character?.ancestry ?? "");
  const [sheet, setSheet] = useState(
    character?.dndbeyond_id ? String(character.dndbeyond_id) : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError("A name, at least.");
      return;
    }

    const levelValue = level.trim() === "" ? null : Number(level);
    if (
      levelValue !== null &&
      (!Number.isInteger(levelValue) || levelValue < 1 || levelValue > 20)
    ) {
      setError("Level should be a whole number from 1 to 20.");
      return;
    }

    setBusy(true);
    setError(null);

    const { error: saveError } = await createClient()
      .from("characters")
      .upsert({
        user_id: userId,
        name: name.trim(),
        class: klass.trim() || null,
        level: levelValue,
        ancestry: ancestry.trim() || null,
        dndbeyond_id: parseDndBeyondId(sheet),
      });

    if (saveError) {
      setError(saveError.message);
      setBusy(false);
      return;
    }

    setBusy(false);
    setOpen(false);
    router.refresh();
  }

  if (!open && character) {
    const url = sheetUrl(character);
    return (
      <div className="admin-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-display text-xl tracking-[0.06em] text-[#e9d4a6]">
            {character.name}
          </p>
          <p className="mt-1 font-serif text-[#b4a382]">
            {[character.ancestry, character.class, character.level && `Level ${character.level}`]
              .filter(Boolean)
              .join(" · ") || "No details yet"}
          </p>
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer noopener"
              className="admin-hint underline hover:text-[#c9a861]"
            >
              Open the sheet on D&amp;D Beyond
            </a>
          )}
        </div>
        <button
          type="button"
          className="admin-button-quiet"
          onClick={() => setOpen(true)}
        >
          Edit
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="admin-panel admin-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="admin-label">Name</span>
          <input
            className="admin-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Ancestry</span>
          <input
            className="admin-input"
            value={ancestry}
            onChange={(e) => setAncestry(e.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Class</span>
          <input
            className="admin-input"
            value={klass}
            onChange={(e) => setKlass(e.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Level</span>
          <input
            className="admin-input"
            inputMode="numeric"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          />
        </div>
      </div>

      <div>
        <span className="admin-label">D&amp;D Beyond sheet</span>
        <input
          className="admin-input"
          placeholder="https://www.dndbeyond.com/characters/12345678"
          value={sheet}
          onChange={(e) => setSheet(e.target.value)}
        />
        <p className="admin-hint">
          Optional. Paste the link and it becomes a shortcut to your sheet.
          Nothing is read from D&amp;D Beyond — they have no supported API —
          so fill the fields above in yourself.
        </p>
      </div>

      {error && (
        <p role="alert" className="admin-error">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="submit" className="admin-button" disabled={busy}>
          {busy ? "Saving…" : character ? "Save" : "Create character"}
        </button>
        {character && (
          <button
            type="button"
            className="admin-button-quiet"
            onClick={() => setOpen(false)}
            disabled={busy}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
