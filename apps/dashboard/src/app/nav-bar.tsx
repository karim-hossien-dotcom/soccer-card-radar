"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { tabs, tabActive } from "@/lib/nav";
import m from "./masthead.module.css";

export default function NavBar() {
  const pathname = usePathname();
  if (pathname === "/login") return null;
  return (
    <nav className={m.nav} aria-label="Sections">
      {tabs.map((t) => {
        const active = tabActive(t.href, pathname);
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
