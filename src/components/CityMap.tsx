"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { slugify } from "@/lib/slug";
import { DISTRICTS, GATES, LANDMARKS, type MapPoint } from "@/data/world";

type PinKind = "district" | "landmark" | "gate";

type Pin = {
  id: string;
  name: string;
  note: string;
  kind: PinKind;
  map: MapPoint;
};

/* One source of truth: the pins are built from the same lists the page
 * renders below the map, so a rename can never drift between the two. */
const PINS: Pin[] = [
  ...DISTRICTS.map((d) => ({
    id: slugify(d.name),
    name: d.name,
    note: d.tags.join(" · "),
    kind: "district" as const,
    map: d.map,
  })),
  ...LANDMARKS.map((l) => ({
    id: slugify(l.name),
    name: l.name,
    note: l.note ?? "",
    kind: "landmark" as const,
    map: l.map,
  })),
  ...GATES.map((g) => ({
    id: slugify(g.name),
    name: g.name,
    note: g.note,
    kind: "gate" as const,
    map: g.map,
  })),
];

export function CityMap() {
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [pendingJump, setPendingJump] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  /*
   * An in-page overlay rather than the Fullscreen API: that API is blocked
   * in embedded contexts and inside iframes, where it reports as available
   * and then silently does nothing. This works everywhere.
   */
  useEffect(() => {
    if (!expanded) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };

    document.addEventListener("keydown", onKey);
    document.documentElement.classList.add("map-expanded-open");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("map-expanded-open");
    };
  }, [expanded]);

  const activeId = hovered ?? pinned;
  const active = PINS.find((pin) => pin.id === activeId) ?? null;

  /*
   * Deferred to an effect rather than run inside the click: closing the
   * overlay is a state update, so scrolling immediately would happen while
   * the overlay is still mounted and `overflow: hidden` still blocks it.
   */
  useEffect(() => {
    if (expanded || !pendingJump) return;

    const target = document.getElementById(`entry-${pendingJump}`);
    setPendingJump(null);
    if (!target) return;

    target.scrollIntoView({ block: "center" });
    target.classList.add("entry-flash");
    const timer = window.setTimeout(
      () => target.classList.remove("entry-flash"),
      1600,
    );
    return () => window.clearTimeout(timer);
  }, [expanded, pendingJump]);

  const select = useCallback((pin: Pin) => {
    setPinned(pin.id);
    setExpanded(false);
    setPendingJump(pin.id);
  }, []);

  return (
    <div className="map-stage" data-expanded={expanded} ref={stageRef}>
      <div className="city-map">
        <Image
          src="/valegard-map-v2.webp"
          alt="Map of Valegard: a walled circular city ringed by the Barrier, divided into six districts, with airship docks on the eastern edge."
          width={1536}
          height={1024}
          className="h-auto w-full select-none"
          sizes="(max-width: 1600px) 100vw, 1600px"
          priority
        />

        {PINS.map((pin) => (
          <button
            key={pin.id}
            type="button"
            className="map-pin"
            data-kind={pin.kind}
            data-active={pin.id === activeId}
            style={{ left: `${pin.map.x}%`, top: `${pin.map.y}%` }}
            onMouseEnter={() => setHovered(pin.id)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(pin.id)}
            onBlur={() => setHovered(null)}
            onClick={() => select(pin)}
          >
            <span className="sr-only">
              {pin.name}
              {pin.note ? ` — ${pin.note}` : ""}
            </span>
          </button>
        ))}

        {active && (
          <div
            className="map-card"
            role="status"
            /* Flip the card inward near the edges so it stays on the image. */
            data-flip-x={active.map.x > 62 ? "left" : "right"}
            data-flip-y={active.map.y < 18 ? "below" : "above"}
            style={{ left: `${active.map.x}%`, top: `${active.map.y}%` }}
          >
            <p className="map-card-name">{active.name}</p>
            {active.note && <p className="map-card-note">{active.note}</p>}
            <p className="map-card-kind">{active.kind}</p>
          </div>
        )}

        <button
          type="button"
          className="map-fullscreen"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Close ✕" : "Expand map"}
        </button>
      </div>
    </div>
  );
}
