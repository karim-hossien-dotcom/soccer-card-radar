"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import m from "./masthead.module.css";

const tabs = [
  { label: "Snipe", href: "/snipe" },
  { label: "Dips", href: "/dips" },
  { label: "Vault", href: "/collection" },
  { label: "Grading", href: "/grading" },
  { label: "Scout", href: "/scout" },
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
