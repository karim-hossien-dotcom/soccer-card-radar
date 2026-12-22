"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import m from "./masthead.module.css";

// R2: programme labels. Routes are unchanged (Squad is the Vault at /collection, Targets is /snipe).
// The Form tab (/dips) was retired from the nav (Karim, Dec 22 2026); the route itself still works.
export const tabs = [
  { label: "Squad", href: "/collection" },
  { label: "Targets", href: "/snipe" },
  { label: "Scout", href: "/scout" },
  { label: "Grading room", href: "/grading" },
];

export default function NavBar() {
  const pathname = usePathname();
  if (pathname === "/login") return null;
  return (
    <nav className={m.nav} aria-label="Sections">
      {tabs.map((t) => {
        const active = pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={m.tab} aria-current={active ? "page" : undefined}>
            {t.label}
          </Link>
        );
      })}
      <form action="/api/logout" method="post" className={m.logoutForm}>
        <button type="submit" className={m.tab}>Log out</button>
      </form>
    </nav>
  );
}
