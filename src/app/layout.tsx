import type { Metadata } from "next";
import localFont from "next/font/local";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

/*
 * Self-hosted rather than next/font/google: that loader fetches font CSS
 * from Google during the build, and the fetch failing is what broke the
 * first Vercel deploy. Local files make the build reproducible offline.
 * Both are variable fonts, so one file covers every weight we use.
 */
const display = localFont({
  src: "../fonts/cinzel-latin-var.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-display",
  display: "swap",
});

const serif = localFont({
  src: [
    {
      path: "../fonts/eb-garamond-latin-var.woff2",
      weight: "400 600",
      style: "normal",
    },
    {
      path: "../fonts/eb-garamond-latin-italic-var.woff2",
      weight: "400 600",
      style: "italic",
    },
  ],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Valegard",
    template: "%s — Valegard",
  },
  description:
    "The last great city of humanity, and the job board of the Delvers who leave it.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${serif.variable}`}>
      <body className="antialiased">
        <div className="relative z-10 flex min-h-screen flex-col">
          <SiteHeader />
          {/* A landmark-navigation browser extension stamps
              data-landmark-index onto header/nav/main/footer before React
              hydrates. The suppression below applies only to the element it
              sits on, so it covers exactly those wrappers, nothing inside. */}
          {/* `relative` so a page can fill exactly the space between the
              header and the footer by positioning against this box. The
              chat does; see .chat-page. It changes nothing else, because
              every absolutely positioned thing in the app already sits in
              a positioned parent of its own (.tag, .city-map, .map-stage,
              .skill-node), and `fixed` ignores a relative ancestor. */}
          <main className="relative flex-1" suppressHydrationWarning>
            {children}
          </main>
          <footer
            className="border-t border-[rgba(196,171,126,0.15)] py-8 text-center"
            suppressHydrationWarning
          >
            <p className="display-caps text-[0.55rem] text-[#7d6a4d]">
              Valegard · Beyond the Barrier
            </p>
          </footer>
        </div>
      </body>
    </html>
  );
}
