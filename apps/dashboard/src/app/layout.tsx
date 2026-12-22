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

export const metadata: Metadata = { title: { default: "Futball Kollection", template: "%s · Futball Kollection" } };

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
