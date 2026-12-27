import type { Metadata } from "next";
import { Anton, Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";
import NavBar from "./nav-bar";
import ScanBtn from "./scan-btn";
import Logo from "./logo";
import m from "./masthead.module.css";

// R2: the programme's three faces, self-hosted by next/font (no external stylesheet). globals.css reads the variables.
const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton", display: "swap" });
const barlowCondensed = Barlow_Condensed({ weight: ["600", "700"], subsets: ["latin"], variable: "--font-barlow-condensed", display: "swap" });
const barlow = Barlow({ weight: ["400", "500", "600", "700"], subsets: ["latin"], variable: "--font-barlow", display: "swap" });

// P17: what a pasted link shows. Brand words only: never a card, cost or value. No og:image: every image path is
// behind the login and the middleware's open list is kept closed on purpose (R7; site-lock.test "the open list did not
// grow"), so a preview fetcher could not read one. Adding a brand-only image is Karim's call (docs/backlog/P17).
const DESCRIPTION = "A private soccer card collection. Log in to open it.";
export const metadata: Metadata = {
  metadataBase: new URL("https://soccer-card-radar.vercel.app"),
  title: { default: "Futball Kollection", template: "%s · Futball Kollection" },
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "Futball Kollection", title: "Futball Kollection", description: DESCRIPTION },
  twitter: { card: "summary", title: "Futball Kollection", description: DESCRIPTION },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anton.variable} ${barlowCondensed.variable} ${barlow.variable}`}>
      <body>
        <header className={m.band} data-masthead>
          <div className="shell">
            <div className={m.top}>
              <a href="/collection" className={m.mark} aria-label="Futball Kollection: go to the squad" data-logo-link><Logo /></a>
              <NavBar />
              <div className={m.right}><ScanBtn /></div>
            </div>
          </div>
        </header>
        <main className="shell page">{children}</main>
      </body>
    </html>
  );
}
