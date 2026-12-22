import { LogoLoading } from "./logo";

/** R5 loading skeletons: paper blocks in the shape of what is loading (styles in globals.css). The blocks are
 * decoration (aria-hidden); the logo line above them is the status a screen reader hears. */
const B = ({ w, h, ink = false }: { w: number | string; h: number; ink?: boolean }) => <span className={`skel ${ink ? "skel-ink" : ""}`} style={{ width: w, height: h, flex: "none", maxWidth: "100%" }} />;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function Shell({ what, title, kicker, children }: { what: string; title: string; kicker?: string; children: React.ReactNode }) {
  return (
    <div aria-busy="true" data-skeleton={what} style={{ display: "grid", gap: 22 }}>
      <header className="page-head" style={{ marginBottom: 0 }}>
        {kicker && <p style={{ fontFamily: "var(--label)", fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--red-dark)" }}>{kicker}</p>}
        <h1>{title}</h1>
      </header>
      <LogoLoading what={what} />
      <div aria-hidden="true" style={{ display: "grid", gap: 22 }}>{children}</div>
    </div>
  );
}

/** Squad: the totals box, then sheet rows (tick box, shirt number, photo, name and card line, chips, value). */
export function SquadSkeleton() {
  return (
    <Shell what="the squad" title="The squad" kicker="The Vault">
      <div className="skel-box" style={{ display: "flex", flexWrap: "wrap", gap: 24, padding: "16px 18px" }}><B w={260} h={64} /><B w={120} h={40} /><B w={120} h={40} /><B w={90} h={40} /></div>
      <div className="skel-box">
        {range(6).map((i) => (
          <div className="skel-row" key={i}>
            <B w={22} h={22} /><B w={48} h={64} ink />
            <span style={{ display: "grid", gap: 8, flex: "1 1 160px", minWidth: 0 }}><B w={`${46 + (i % 3) * 12}%`} h={26} /><B w={`${70 + (i % 2) * 18}%`} h={14} /></span>
            <B w={84} h={30} /><B w={96} h={30} />
          </div>
        ))}
      </div>
    </Shell>
  );
}

/** Targets and the Grading room: panels in a grid, the shape of their cards and tiles. */
export function PanelsSkeleton({ what, title, tall = false }: { what: string; title: string; tall?: boolean }) {
  return (
    <Shell what={what} title={title}>
      <B w="min(420px, 80%)" h={16} />
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${tall ? 178 : 340}px), 1fr))` }}>
        {range(tall ? 6 : 3).map((i) => (
          <div className="skel-box" key={i} style={{ display: "grid", gap: 10, padding: 16 }}>
            {tall && <B w="100%" h={190} ink />}
            <B w="82%" h={18} /><B w="55%" h={14} />{!tall && <><B w="100%" h={62} /><B w="100%" h={44} /><B w="70%" h={14} /></>}
          </div>
        ))}
      </div>
    </Shell>
  );
}

/** Scout: the league list, the globe, the player panel. */
export function ScoutSkeleton() {
  return (
    <Shell what="the scout list" title="Scout">
      <div style={{ display: "grid", gap: 20, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", alignItems: "start" }}>
        <div className="skel-box" style={{ display: "grid", gap: 12, padding: 14 }}>{range(7).map((i) => <B key={i} w={`${60 + (i % 3) * 13}%`} h={i % 4 === 0 ? 20 : 34} />)}</div>
        <div className="skel-box" style={{ padding: 14 }}><B w="100%" h={300} ink /></div>
        <div className="skel-box" style={{ display: "grid", gap: 12, padding: 14 }}><B w="70%" h={28} /><B w="50%" h={14} /><B w="100%" h={56} /><B w="100%" h={90} /></div>
      </div>
    </Shell>
  );
}
