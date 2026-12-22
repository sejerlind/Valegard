"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MAP_ART } from "@/data/world";
import {
  MARKER_KINDS,
  MARKER_SIZES,
  type MapMarker,
  type MarkerKind,
  type MarkerLabel,
  type MarkerSize,
} from "@/lib/map-markers";
import { createClient } from "@/lib/supabase/client";

/**
 * Placing the labels on the city map.
 *
 * The DM clicks where a place goes rather than typing coordinates: the
 * thirty markers this started with were measured off the art by hand,
 * which is exactly the job a browser can do. A marker is dragged to move
 * it and the drop is written straight to the table — the admin policy on
 * map_markers already says only an admin may write, and there is no rule
 * about a marker beyond the column checks the database makes itself.
 */

type Draft = {
  name: string;
  note: string;
  kind: MarkerKind;
  label: MarkerLabel;
  size: MarkerSize;
  x: number;
  y: number;
};

/** A drag in progress, before it is committed. */
type Drag = {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
  x: number;
  y: number;
};

const MOVE_THRESHOLD = 3;

export function MapAdmin({
  markers,
  drawNames,
}: {
  markers: MapMarker[];
  drawNames: boolean;
}) {
  const router = useRouter();
  const imageRef = useRef<HTMLDivElement>(null);

  const [selected, setSelected] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /*
   * Where a marker has been dropped but the server has not caught up yet.
   *
   * Without this the pin snaps back the instant the drag ends: the markers
   * are props from a server component, so until the write lands and
   * router.refresh() returns, the only coordinates React has are the old
   * ones. Holding the dropped position here covers that half second.
   */
  const [dropped, setDropped] = useState<
    Record<string, { x: number; y: number }>
  >({});

  /*
   * Let go of a held position once the refreshed props agree with it — or
   * disagree for a reason of their own, which is the DM moving the same
   * marker from another tab. Returning the same object when nothing has
   * settled keeps this from looping on every parent render.
   */
  useEffect(() => {
    setDropped((held) => {
      let settled = false;
      const next: Record<string, { x: number; y: number }> = {};

      for (const [id, at] of Object.entries(held)) {
        const marker = markers.find((candidate) => candidate.id === id);
        if (marker && (marker.x !== at.x || marker.y !== at.y)) next[id] = at;
        else settled = true;
      }

      return settled ? next : held;
    });
  }, [markers]);

  /*
   * The switch the DM just threw, until the server says the same. The
   * write plus router.refresh() takes about half a second, and showing
   * the old wording for that long reads as a click that did not land —
   * the same half second that made a dragged marker snap back.
   */
  const [pendingDraw, setPendingDraw] = useState<boolean | null>(null);
  const showDrawNames = pendingDraw ?? drawNames;

  useEffect(() => {
    setPendingDraw((pending) => (pending === drawNames ? null : pending));
  }, [drawNames]);

  /** A marker's coordinates: mid-drag, just dropped, or as stored. */
  const positionOf = useCallback(
    (marker: MapMarker) => {
      if (drag?.id === marker.id && drag.moved) {
        return { x: drag.x, y: drag.y };
      }
      return dropped[marker.id] ?? { x: marker.x, y: marker.y };
    },
    [drag, dropped],
  );

  const ordered = useMemo(
    () =>
      [...markers].sort(
        (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
      ),
    [markers],
  );

  const current = ordered.find((marker) => marker.id === selected) ?? null;

  function done(message: string) {
    setBusy(false);
    setError(null);
    setNotice(message);
    router.refresh();
  }

  function fail(message: string) {
    setBusy(false);
    setNotice(null);
    setError(message);
  }

  /** Where a pointer landed, as a percentage of the image. */
  const percentAt = useCallback((clientX: number, clientY: number) => {
    const box = imageRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return null;

    const clamp = (value: number) => Math.min(100, Math.max(0, value));
    return {
      x: Math.round(clamp(((clientX - box.left) / box.width) * 100) * 10) / 10,
      y: Math.round(clamp(((clientY - box.top) / box.height) * 100) * 10) / 10,
    };
  }, []);

  // ----------------------------------------------------------------- //
  // Placing                                                            //
  // ----------------------------------------------------------------- //

  function onMapClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!placing) return;
    const at = percentAt(event.clientX, event.clientY);
    if (!at) return;

    setPlacing(false);
    setNotice(null);
    setError(null);
    setSelected(null);
    setDraft({
      name: "",
      note: "",
      kind: "landmark",
      label: "hover",
      size: "medium",
      x: at.x,
      y: at.y,
    });
  }

  async function createMarker(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;

    const name = draft.name.trim();
    if (!name) {
      fail("A marker needs a name.");
      return;
    }

    setBusy(true);
    /* A new marker sorts after every existing one, ten apart, which leaves
       room to slot one in between later without renumbering the rest. */
    const highest = Math.max(0, ...markers.map((marker) => marker.sort_order));
    const { error: insertError } = await createClient()
      .from("map_markers")
      .insert({
        name,
        note: draft.note.trim(),
        kind: draft.kind,
        label: draft.label,
        size: draft.size,
        x: draft.x,
        y: draft.y,
        sort_order: highest + 10,
      });

    if (insertError) {
      /* The unique index on name is the one a DM will actually hit. */
      fail(
        insertError.code === "23505"
          ? `There is already a marker called ${name}.`
          : insertError.message,
      );
      return;
    }

    setDraft(null);
    done(`${name} is on the map.`);
  }

  // ----------------------------------------------------------------- //
  // Moving                                                             //
  // ----------------------------------------------------------------- //

  function onPinPointerDown(
    event: React.PointerEvent<HTMLButtonElement>,
    marker: MapMarker,
  ) {
    if (placing || busy) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      id: marker.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      x: marker.x,
      y: marker.y,
    });
  }

  function onPinPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (!drag || event.pointerId !== drag.pointerId) return;

    const far =
      Math.abs(event.clientX - drag.startX) > MOVE_THRESHOLD ||
      Math.abs(event.clientY - drag.startY) > MOVE_THRESHOLD;
    if (!far && !drag.moved) return;

    const at = percentAt(event.clientX, event.clientY);
    if (!at) return;
    setDrag({ ...drag, moved: true, x: at.x, y: at.y });
  }

  async function onPinPointerUp(
    event: React.PointerEvent<HTMLButtonElement>,
    marker: MapMarker,
  ) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const finished = drag;
    setDrag(null);

    /* A press that never travelled is a click: select, do not write. */
    if (!finished.moved) {
      setSelected(marker.id === selected ? null : marker.id);
      setDraft(null);
      return;
    }

    /* Hold it where it was dropped so it does not snap back to the stored
       coordinates while the write is in flight. */
    setDropped((held) => ({
      ...held,
      [marker.id]: { x: finished.x, y: finished.y },
    }));

    setBusy(true);
    const { error: updateError } = await createClient()
      .from("map_markers")
      .update({
        x: finished.x,
        y: finished.y,
        updated_at: new Date().toISOString(),
      })
      .eq("id", marker.id);

    if (updateError) {
      /* The move did not happen, so stop pretending it did. */
      setDropped((held) => {
        const next = { ...held };
        delete next[marker.id];
        return next;
      });
      fail(updateError.message);
      return;
    }
    done(`${marker.name} moved to ${finished.x}%, ${finished.y}%.`);
  }

  // ----------------------------------------------------------------- //
  // Editing                                                            //
  // ----------------------------------------------------------------- //

  async function patch(
    marker: MapMarker,
    fields: Partial<MapMarker>,
    message: string,
  ) {
    setBusy(true);
    const { error: updateError } = await createClient()
      .from("map_markers")
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq("id", marker.id);

    if (updateError) {
      fail(updateError.message);
      return;
    }
    done(message);
  }

  /** The one site-wide switch: does the map draw names of its own? */
  async function toggleDrawNames() {
    const next = !showDrawNames;
    setPendingDraw(next);
    setBusy(true);

    const { error: updateError } = await createClient()
      .from("map_settings")
      .update({ draw_names: next, updated_at: new Date().toISOString() })
      .eq("id", true);

    if (updateError) {
      /* It did not happen, so stop showing it as though it had. */
      setPendingDraw(null);
      fail(updateError.message);
      return;
    }
    done(
      next
        ? "The map is drawing its own names now."
        : "The map no longer draws its own names.",
    );
  }

  async function remove(marker: MapMarker) {
    setBusy(true);
    const { error: deleteError } = await createClient()
      .from("map_markers")
      .delete()
      .eq("id", marker.id);

    if (deleteError) {
      fail(deleteError.message);
      return;
    }
    setSelected(null);
    done(`${marker.name} is off the map.`);
  }

  // ----------------------------------------------------------------- //

  return (
    <div>
      {notice && <p className="admin-notice">{notice}</p>}
      {error && (
        <p role="alert" className="admin-error mb-5">
          {error}
        </p>
      )}

      {/*
        The switch that decides whether Label means anything at all. It
        sits above the map rather than in a settings page: a DM who has
        just set three places to "named on the map" and seen nothing
        happen is looking here.
      */}
      <div className="admin-panel mb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="admin-heading">Names on the map</h3>
            <p className="admin-hint mt-1 max-w-2xl">
              {showDrawNames
                ? "The map is drawing its own names. Every marker set to \u201cnamed on the map\u201d shows all the time; the rest appear when pointed at."
                : "The map draws no names. Every name on /world is painted into the art, and Label is saved but changes nothing for players."}
            </p>
          </div>
          <button
            type="button"
            className={showDrawNames ? "admin-button-quiet" : "admin-button"}
            disabled={busy}
            onClick={() => void toggleDrawNames()}
          >
            {showDrawNames ? "Stop drawing names" : "Draw names on the map"}
          </button>
        </div>
        {!showDrawNames && (
          <p className="admin-hint mt-3">
            Turn this on once {MAP_ART.src} has been replaced by an export
            with no names on it — over the current art every place reads
            twice, once painted and once drawn.
          </p>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={placing ? "admin-button" : "admin-button-quiet"}
          onClick={() => {
            setPlacing((v) => !v);
            setDraft(null);
            setSelected(null);
          }}
          disabled={busy}
        >
          {placing ? "Click the map… (cancel)" : "Place a marker"}
        </button>
        <p className="font-serif text-sm text-[#8d7a59]">
          {placing
            ? "Click where the place belongs."
            : "Click a marker to edit it, or drag it to move it."}
        </p>
      </div>

      <div
        ref={imageRef}
        className="city-map map-admin"
        data-placing={placing}
        onClick={onMapClick}
      >
        <Image
          src={MAP_ART.src}
          alt="The city map, with every marker the DM has placed."
          width={MAP_ART.width}
          height={MAP_ART.height}
          className="h-auto w-full select-none"
          sizes="100vw"
          priority
        />

        {ordered.map((marker) => {
          const dragging = drag?.id === marker.id && drag.moved;
          const { x, y } = positionOf(marker);

          return (
            <button
              key={marker.id}
              type="button"
              className="map-admin-pin"
              data-kind={marker.kind}
              data-selected={marker.id === selected}
              data-size={marker.size}
              data-label={marker.label}
              data-hidden={!marker.is_visible}
              data-dragging={dragging}
              style={{ left: `${x}%`, top: `${y}%` }}
              onPointerDown={(event) => onPinPointerDown(event, marker)}
              onPointerMove={onPinPointerMove}
              onPointerUp={(event) => void onPinPointerUp(event, marker)}
            >
              <span className="map-admin-dot" aria-hidden="true" />
              <span className="map-admin-name">
                {marker.name}
                {!marker.is_visible && " (hidden)"}
              </span>
            </button>
          );
        })}

        {draft && (
          <span
            className="map-admin-pin"
            data-kind={draft.kind}
            data-selected="true"
            data-size={draft.size}
            data-label={draft.label}
            style={{ left: `${draft.x}%`, top: `${draft.y}%` }}
          >
            <span className="map-admin-dot" aria-hidden="true" />
            <span className="map-admin-name">{draft.name || "New marker"}</span>
          </span>
        )}
      </div>

      {draft && (
        <form className="admin-panel mt-6" onSubmit={createMarker}>
          <h3 className="admin-heading">
            A new place at {draft.x}%, {draft.y}%
          </h3>
          <div className="admin-row mt-4">
            <div className="grow">
              <label className="admin-label" htmlFor="draft-name">
                Name
              </label>
              <input
                id="draft-name"
                className="admin-input"
                value={draft.name}
                autoFocus
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </div>
            <div className="grow">
              <label className="admin-label" htmlFor="draft-note">
                Note
              </label>
              <input
                id="draft-note"
                className="admin-input"
                placeholder="Tavern, Grand Temple, Smelters…"
                value={draft.note}
                onChange={(event) =>
                  setDraft({ ...draft, note: event.target.value })
                }
              />
            </div>
          </div>

          <div className="admin-row mt-4">
            <div>
              <label className="admin-label" htmlFor="draft-kind">
                Kind
              </label>
              <select
                id="draft-kind"
                className="admin-input admin-input-md"
                value={draft.kind}
                onChange={(event) =>
                  setDraft({ ...draft, kind: event.target.value as MarkerKind })
                }
              >
                {MARKER_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="admin-label" htmlFor="draft-label">
                Label
              </label>
              <select
                id="draft-label"
                className="admin-input admin-input-md"
                value={draft.label}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    label: event.target.value as MarkerLabel,
                  })
                }
              >
                <option value="always">Named on the map</option>
                <option value="hover">Named when pointed at</option>
              </select>
              <p className="admin-hint">
                Keep most places on &ldquo;pointed at&rdquo;: every name at
                once is unreadable on a phone.
              </p>
            </div>
            <div>
              <label className="admin-label" htmlFor="draft-size">
                Size
              </label>
              <select
                id="draft-size"
                className="admin-input admin-input-md"
                value={draft.size}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    size: event.target.value as MarkerSize,
                  })
                }
              >
                {MARKER_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <p className="admin-hint">
                How loud the name is, on the map and on the hover card.
              </p>
            </div>
          </div>

          <div className="mt-5 flex gap-3">
            <button type="submit" className="admin-button" disabled={busy}>
              Add it
            </button>
            <button
              type="button"
              className="admin-button-quiet"
              onClick={() => setDraft(null)}
              disabled={busy}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {current && !draft && (
        <div className="admin-panel mt-6">
          <h3 className="admin-heading">{current.name}</h3>
          <p className="admin-hint mt-1">
            {current.kind} · {positionOf(current).x}%, {positionOf(current).y}%
            · drag the marker to move it
          </p>

          <div className="admin-row mt-4">
            <div className="grow">
              <label className="admin-label" htmlFor="edit-note">
                Note
              </label>
              <input
                /*
                 * Keyed on the marker, or React reuses this input when the
                 * selection changes: defaultValue only applies on mount,
                 * so the box would keep showing the previous marker's note
                 * — and blurring it would then save that note onto this
                 * marker. Uncontrolled is still right, so that typing is
                 * not a write per keystroke; it just has to be a new input
                 * for each place.
                 */
                key={current.id}
                id="edit-note"
                className="admin-input"
                defaultValue={current.note}
                onBlur={(event) => {
                  const note = event.target.value.trim();
                  if (note !== current.note) {
                    void patch(current, { note }, `${current.name} updated.`);
                  }
                }}
              />
            </div>
            <div>
              <label className="admin-label" htmlFor="edit-label">
                Label
              </label>
              <select
                id="edit-label"
                className="admin-input admin-input-md"
                value={current.label}
                onChange={(event) =>
                  void patch(
                    current,
                    { label: event.target.value as MarkerLabel },
                    `${current.name} updated.`,
                  )
                }
              >
                <option value="always">Named on the map</option>
                <option value="hover">Named when pointed at</option>
              </select>
            </div>
            <div>
              <label className="admin-label" htmlFor="edit-size">
                Size
              </label>
              <select
                id="edit-size"
                className="admin-input admin-input-md"
                value={current.size}
                onChange={(event) =>
                  void patch(
                    current,
                    { size: event.target.value as MarkerSize },
                    `${current.name} is ${event.target.value} now.`,
                  )
                }
              >
                {MARKER_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="admin-label" htmlFor="edit-kind">
                Kind
              </label>
              <select
                id="edit-kind"
                className="admin-input admin-input-md"
                value={current.kind}
                onChange={(event) =>
                  void patch(
                    current,
                    { kind: event.target.value as MarkerKind },
                    `${current.name} is a ${event.target.value} now.`,
                  )
                }
              >
                {MARKER_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              className="admin-button-quiet"
              disabled={busy}
              onClick={() =>
                void patch(
                  current,
                  { is_visible: !current.is_visible },
                  current.is_visible
                    ? `${current.name} is hidden from the players.`
                    : `${current.name} is on the players' map.`,
                )
              }
            >
              {current.is_visible ? "Hide from players" : "Show to players"}
            </button>
            <button
              type="button"
              className="admin-button-danger"
              disabled={busy}
              onClick={() => void remove(current)}
            >
              Delete
            </button>
            <button
              type="button"
              className="admin-button-quiet"
              onClick={() => setSelected(null)}
            >
              Done
            </button>
          </div>
        </div>
      )}

      <p className="mt-6 font-serif text-sm text-[#8d7a59]">
        {ordered.length} markers ·{" "}
        {ordered.filter((marker) => !marker.is_visible).length} hidden from the
        players
      </p>
    </div>
  );
}
