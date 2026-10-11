import type { Metadata } from "next";
import { Cinzel, EB_Garamond } from "next/font/google";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

const display = Cinzel({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const serif = EB_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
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
          <main className="flex-1" suppressHydrationWarning>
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
