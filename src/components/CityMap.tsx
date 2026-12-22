"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAP_ART } from "@/data/world";
import type { MapMarker } from "@/lib/map-markers";
import { slugify } from "@/lib/slug";

/**
 * The city map and its labels.
 *
 * The markers come from public.map_markers by way of the world page, so a
 * place the DM adds at /admin/map appears here without a deploy. The same
 * list renders the entries below the map, which is what lets a pin scroll
 * to its own entry: both sides key off the slug of the name.
 */
export function CityMap({
  markers,
  drawNames,
}: {
  markers: MapMarker[];
  /** From public.map_settings: has the art stopped carrying the names? */
  drawNames: boolean;
}) {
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

  const activeSlug = hovered ?? pinned;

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

  const select = useCallback((slug: string) => {
    setPinned(slug);
    setExpanded(false);
    setPendingJump(slug);
  }, []);

  return (
    <div className="map-stage" data-expanded={expanded} ref={stageRef}>
      <div className="city-map">
        <Image
          src={MAP_ART.src}
          alt="Map of Valegard: a walled circular city ringed by the Barrier, divided into six districts, with airship docks on the eastern edge."
          width={MAP_ART.width}
          height={MAP_ART.height}
          className="h-auto w-full select-none"
          sizes="(max-width: 1600px) 100vw, 1600px"
          priority
        />

        {markers.map((marker) => {
          const slug = slugify(marker.name);
          const isActive = slug === activeSlug;

          /*
           * A "hover" marker earns its name only when the map is big enough
           * to hold it or the reader has asked: thirty names at once reads
           * on a desktop and turns to mush on a phone.
           *
           * Pointing at one always names it, even while the art still has
           * the names painted on: that hover label is the only feedback
           * there is now that the card is gone, so it cannot wait for the
           * nameless export.
           */
          const named =
            (drawNames && (marker.label === "always" || expanded)) ||
            isActive;

          return (
            <button
              key={marker.id}
              type="button"
              className="map-pin"
              data-kind={marker.kind}
              data-active={isActive}
              data-named={named}
              data-size={marker.size}
              style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
              onMouseEnter={() => setHovered(slug)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(slug)}
              onBlur={() => setHovered(null)}
              onClick={() => select(slug)}
            >
              {named ? (
                <>
                  {/* Same chip the admin map draws, dot and all — one
                      look for a marker wherever it is seen. */}
                  <span className="map-pin-dot" aria-hidden="true" />
                  <span className="map-pin-label" aria-hidden="true">
                    {marker.name}
                    {marker.note && (
                      <span className="map-pin-note">({marker.note})</span>
                    )}
                  </span>
                </>
              ) : null}
              <span className="sr-only">
                {marker.name}
                {marker.note ? ` — ${marker.note}` : ""}
              </span>
            </button>
          );
        })}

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
