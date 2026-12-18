/** One character per player. Shared by the board, the party lists and /delver. */
export type Character = {
  user_id: string;
  name: string;
  class: string | null;
  level: number | null;
  ancestry: string | null;
  dndbeyond_id: number | null;
};

export const CHARACTER_SELECT =
  "user_id, name, class, level, ancestry, dndbeyond_id";

/** "Thorin · Fighter 3" — whatever parts they have filled in. */
export function describeCharacter(character: Character): string {
  const trail = [character.ancestry, character.class].filter(Boolean).join(" ");
  const level = character.level ? `${trail} ${character.level}`.trim() : trail;
  return level ? `${character.name} · ${level}` : character.name;
}

export function sheetUrl(character: Character): string | null {
  return character.dndbeyond_id
    ? `https://www.dndbeyond.com/characters/${character.dndbeyond_id}`
    : null;
}

/*
 * Accepts a pasted sheet URL or a bare id. D&D Beyond has no supported
 * API, so nothing is fetched from them: the id is kept only to link back
 * to the sheet.
 */
export function parseDndBeyondId(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const fromUrl = trimmed.match(/dndbeyond\.com\/characters\/(\d+)/i)?.[1];
  const digits = fromUrl ?? (/^\d+$/.test(trimmed) ? trimmed : null);
  if (!digits) return null;

  const id = Number(digits);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
