import { FALLBACK_MARKERS } from "@/data/world";
import {
  DEFAULT_MAP_SETTINGS,
  MARKER_SELECT,
  toMarker,
  type MapMarker,
  type MapSettings,
} from "@/lib/map-markers";
import { createClient } from "@/lib/supabase/server";

/*
 * Server-only half of the map. Nothing here filters by who is reading:
 * the select policy on map_markers returns the visible markers to a signed
 * in member and every marker to the DM, so a place the party has not found
 * is withheld by Postgres rather than by this file.
 */

/**
 * The markers the map draws.
 *
 * Falls back to the seed list in world.ts when the table is not there yet,
 * so a deploy that lands before 2026-12-21_map_markers.sql has been run
 * shows the map as it was rather than a bare image. An empty table is
 * treated the same way, which also means the DM cannot accidentally ship a
 * nameless map by deleting every row.
 */
export async function getMapMarkers(): Promise<MapMarker[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("map_markers")
    .select(MARKER_SELECT)
    .order("sort_order", { ascending: true });

  if (error || !data || data.length === 0) return FALLBACK_MARKERS;

  const markers = data
    .map((row) => toMarker(row as Record<string, unknown>))
    .filter((marker): marker is MapMarker => marker !== null);

  return markers.length > 0 ? markers : FALLBACK_MARKERS;
}

/**
 * Every marker, hidden ones included, for the admin map.
 *
 * No fallback here: the DM needs to see the table as it is. An empty list
 * on a site whose migration has not been run is the honest answer, and the
 * page says so.
 */
export async function getAllMapMarkers(): Promise<MapMarker[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("map_markers")
    .select(MARKER_SELECT)
    .order("sort_order", { ascending: true });

  if (error || !data) return [];

  return data
    .map((row) => toMarker(row as Record<string, unknown>))
    .filter((marker): marker is MapMarker => marker !== null);
}

/**
 * Whether the map draws its own names.
 *
 * Falls back to off when the table is not there yet, which is also the
 * safe answer: drawing names over art that already has them prints every
 * place twice.
 */
export async function getMapSettings(): Promise<MapSettings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("map_settings")
    .select("draw_names")
    .maybeSingle();

  if (error || !data) return DEFAULT_MAP_SETTINGS;
  return { draw_names: data.draw_names === true };
}
