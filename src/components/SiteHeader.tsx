import Link from "next/link";

const NAV = [
  { href: "/", label: "Valegard" },
  { href: "/world", label: "The World" },
  { href: "/job-board", label: "Job Board" },
  { href: "/religions", label: "Religions" },
];

export function SiteHeader() {
  return (
    <header
      className="border-b border-[rgba(196,171,126,0.15)]"
      suppressHydrationWarning
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5">
        <Link href="/" className="display-caps text-sm text-[#e2cb9c]">
          Valegard
        </Link>

        <nav className="flex gap-6" suppressHydrationWarning>
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="display-caps text-[0.62rem] text-[#9a8a6a] transition-colors hover:text-[#e2cb9c]"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
