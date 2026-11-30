// Bütçe sayfasının üst paneli: kalan bütçe ve sezon limiti cetveli.
// Görsel dil kenar menüyle aynıdır (kabuk zemini, kehribar onaylanan dolgu, yörünge renginde taralı bekleyen tutar).

import { AlertTriangle } from "lucide-react";
import { formatTRY } from "@/lib/money";

const COMPACT = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 });
const pct = (n: number) => `%${n.toLocaleString("tr-TR")}`;

interface Props {
  limit: number;
  committed: number;
  pending: number;
  pendingCount: number;
  orderCount: number;
  usedPct: number;
  pendingPct: number;
  /** Mühendis görünümü: yalnızca kendi takımının katkısı */
  teamLabel: string | null;
  warning: string | null;
}

export function BudgetHero({ limit, committed, pending, pendingCount, orderCount, usedPct, pendingPct, teamLabel, warning }: Props) {
  const remaining = limit - committed;
  const freePct = Math.max(0, Math.round((100 - usedPct) * 10) / 10);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  // Çok küçük tutarlar da cetvelde görünür kalsın.
  const usedWidth = committed > 0 ? Math.max(Math.min(usedPct, 100), 0.4) : 0;
  const pendingWidth = pending > 0 ? Math.max(Math.min(pendingPct, 100 - usedWidth), 0.4) : 0;

  const headline = teamLabel ? formatTRY(committed) : formatTRY(remaining);
  const headlineLabel = teamLabel ? `${teamLabel} takımının harcaması` : "Harcanabilir bütçe";
  const headlineNote = teamLabel
    ? `Sezon limitinin ${pct(usedPct)}'i bu takımın onaylı siparişlerine ayrıldı.`
    : `${formatTRY(limit)} sezon limitinin ${pct(freePct)}'i hâlâ boşta.`;

  return (
    <section
      aria-label="Sezon bütçesi"
      className="shell-surface rounded-xl border border-shell-line px-7 pt-6 pb-5 text-star print:bg-none print:bg-white print:text-zinc-900"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div>
          <h2 className="text-base font-medium text-star/65 print:text-zinc-500">{headlineLabel}</h2>
          <p className="font-display text-[3.25rem] leading-none font-medium tabular-nums">{headline}</p>
          <p className="mt-2 text-sm text-star/60 print:text-zinc-500">{headlineNote}</p>
        </div>

        <dl className="grid grid-cols-3 gap-x-8">
          <Stat label="Onaylanan" value={formatTRY(committed)} swatch="bg-signal" />
          <Stat label="Onay bekleyen" value={formatTRY(pending)} note={`${pendingCount} talep`} swatch="hatch-orbit" />
          {teamLabel ? (
            <Stat label="Sipariş" value={String(orderCount)} note="Tüm durumlar" />
          ) : (
            <Stat label="Sezon limiti" value={formatTRY(limit)} />
          )}
        </dl>
      </div>

      {/* Cetvel */}
      <div className="mt-6">
        <div
          role="img"
          aria-label={`Onaylanan ${pct(usedPct)}, onay bekleyen ${pct(pendingPct)}, boş ${pct(freePct)}`}
          className="flex h-4 w-full overflow-hidden rounded-[3px] border border-shell-line bg-shell-deep"
        >
          {usedWidth > 0 && <div className="h-full bg-signal" style={{ width: `${usedWidth}%` }} />}
          {pendingWidth > 0 && <div className="hatch-orbit h-full" style={{ width: `${pendingWidth}%` }} />}
        </div>
        <div className="relative mt-1 h-6 text-xs text-star/50 tabular-nums print:text-zinc-500">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute top-0 flex flex-col items-center whitespace-nowrap"
              style={{ left: `${t * 100}%`, transform: t === 0 ? "none" : t === 1 ? "translateX(-100%)" : "translateX(-50%)" }}
            >
              <span aria-hidden className="h-1.5 w-px bg-star/35" />
              {COMPACT.format((limit * t) / 100)} ₺
            </span>
          ))}
        </div>
      </div>

      {warning && (
        <p className="mt-3 flex items-start gap-2 rounded-md border border-signal/40 bg-signal/10 px-3 py-2 text-sm text-star">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-signal" strokeWidth={1.75} />
          {warning}
        </p>
      )}
    </section>
  );
}

function Stat({ label, value, note, swatch }: { label: string; value: string; note?: string; swatch?: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-sm text-star/60 print:text-zinc-500">
        {swatch && <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-[2px] ${swatch}`} />}
        {label}
      </dt>
      <dd className="font-display text-2xl font-medium tabular-nums">{value}</dd>
      {note && <dd className="text-xs text-star/50 print:text-zinc-500">{note}</dd>}
    </div>
  );
}
