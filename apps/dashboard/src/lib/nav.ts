/** The main menu. R2: programme labels; routes are unchanged (Squad is the Vault at /collection, Targets is /snipe).
 * The Form tab (/dips) was retired from the nav (Karim, Dec 22 2026); the route itself still works.
 * R7: Home (the Radar home page, job results) is the first item.
 * O1: Office (every job at its desk) is the last. */
export const tabs = [
  { label: "Home", href: "/" },
  { label: "Squad", href: "/collection" },
  { label: "Targets", href: "/snipe" },
  { label: "Scout", href: "/scout" },
  { label: "Grading room", href: "/grading" },
  { label: "Office", href: "/office" },
];

/** Is this tab the current page? "/" matches only itself: every path starts with it. */
export const tabActive = (href: string, pathname: string): boolean => (href === "/" ? pathname === "/" : pathname.startsWith(href));
