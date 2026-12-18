import { redirect } from "next/navigation";

/** Kept so older links still work; everyone signs in at /login now. */
export default async function AdminLoginRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = params.next;
  const target = Array.isArray(next) ? next[0] : next;
  redirect(`/login${target ? `?next=${encodeURIComponent(target)}` : ""}`);
}
