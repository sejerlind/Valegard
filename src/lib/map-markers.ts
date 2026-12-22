/**
 * The shape of a label on the city map.
 *
 * Imported by client components (the map, the admin placer) as well as the
 * server read in map-markers-server.ts, so it holds types and pure helpers
 * only: next/headers cannot be pulled into a client bundle.
 */

export type MarkerKind = "district" | "landmark" | "gate";

/** Whether the map draws this marker's name, or waits to be asked. */
export type MarkerLabel = "always" | "hover";

/** How loud the name is when it is shown, on the map and on the card. */
export type MarkerSize = "small" | "medium" | "large";

export type MapMarker = {
  id: string;
  name: string;
  /** The parenthetical under the name — "Grand Temple", "Tavern". May be "". */
  note: string;
  kind: MarkerKind;
  /** Percentages of the image, so a marker holds its place at every size. */
  x: number;
  y: number;
  label: MarkerLabel;
  size: MarkerSize;
  is_visible: boolean;
  sort_order: number;
};

/*
 * Every column rather than a list of them, deliberately. Naming `size`
 * here would make this code fail against a database that has had
 * 2026-12-21_map_markers.sql run but not yet _map_marker_size.sql:
 * PostgREST rejects the whole query over one unknown column, and the map
 * would quietly fall back to the seed list. toMarker fills in anything
 * missing, so the two migrations can be run in their own time.
 */
export const MARKER_SELECT = "*";

export const MARKER_KINDS: MarkerKind[] = ["district", "landmark", "gate"];

export const MARKER_SIZES: MarkerSize[] = ["small", "medium", "large"];

/**
 * A row as PostgREST sends it, made safe to render.
 *
 * x and y are `numeric` in Postgres, which arrives as a JSON number but is
 * quoted by some client versions; Number() settles it either way, and a
 * marker that somehow lost its coordinates is dropped by the caller rather
 * than drawn at the top-left corner.
 */
export function toMarker(row: Record<string, unknown>): MapMarker | null {
  const x = Number(row.x);
  const y = Number(row.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    note: String(row.note ?? ""),
    kind: (row.kind as MarkerKind) ?? "landmark",
    x,
    y,
    label: row.label === "hover" ? "hover" : "always",
    /* An older row, from before the size column existed, reads as medium
       rather than as nothing at all. */
    size: MARKER_SIZES.includes(row.size as MarkerSize)
      ? (row.size as MarkerSize)
      : "medium",
    is_visible: row.is_visible !== false,
    sort_order: Number(row.sort_order ?? 0),
  };
}

/** Markers of one kind, in the order the DM put them in. */
export function byKind(markers: MapMarker[], kind: MarkerKind): MapMarker[] {
  return markers
    .filter((marker) => marker.kind === kind)
    .sort(
      (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
    );
}

/** Site-wide settings for the map. One row in public.map_settings. */
export type MapSettings = {
  /** True once the art has no names on it and the map draws its own. */
  draw_names: boolean;
};

export const DEFAULT_MAP_SETTINGS: MapSettings = { draw_names: false };
