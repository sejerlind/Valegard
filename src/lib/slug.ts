/**
 * Shared by the server-rendered world page and the client map, so it cannot
 * live in either — every export of a "use client" module becomes a client
 * reference on the server and is not callable there.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
