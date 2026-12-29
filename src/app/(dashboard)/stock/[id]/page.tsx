import Link from "next/link";
import { notFound } from "next/navigation";
import { StockDetailActions } from "@/components/stock/StockDetailActions";
import { StockLabel } from "@/components/stock/StockLabel";
import { EmptyState, PageHeader, Panel, Stat, StatRow, ToneBadge } from "@/components/ui/page";
import { requireApprovedProfile } from "@/lib/auth";
import { getMemberNames } from "@/lib/data";
import { isUuid } from "@/lib/orderValidation";
import { TEAM_LABELS, canCreateOrder } from "@/lib/roles";
import { isLowStock } from "@/lib/stock";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok kaydı" };

const MOVE_LIMIT = 100;
const DATE_TIME = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

export default async function StockItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const [profile, itemRes, movesRes, names] = await Promise.all([
    requireApprovedProfile(),
    supabase.from("stock_items").select("*").eq("id", id).maybeSingle(),
    supabase.from("stock_moves").select("*").eq("item_id", id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(MOVE_LIMIT),
    getMemberNames(),
  ]);
  const failed = itemRes.error ?? movesRes.error;
  if (failed) throw new Error(`Stok kaydı yüklenemedi: ${failed.message}`);
  const item = itemRes.data;
  if (!item) notFound();
  const moves = movesRes.data ?? [];
  const editable = canCreateOrder(profile.role, profile.team) && item.team === profile.team;

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={<span className="break-words">{item.name}</span>}
          description={
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/stock" className="underline underline-offset-4">
                Stok
              </Link>
              <span>{TEAM_LABELS[item.team]}</span>
              {item.code && <span className="font-mono text-xs break-all">{item.code}</span>}
              {isLowStock(item) && <ToneBadge tone="warn">Azaldı</ToneBadge>}
            </div>
          }
        />
      </div>

      <div className={`grid gap-4 print:block ${editable ? "max-sm:pb-24" : ""}`}>
        <div className="print:hidden">
          <StatRow>
            <Stat label="Miktar" value={`${item.quantity} adet`} tone={isLowStock(item) ? "warn" : undefined} />
            <Stat label="Yer" value={<span className="break-words">{item.location || "Girilmemiş"}</span>} />
            <Stat label="Alt sınır" value={item.min_quantity ?? "Yok"} />
          </StatRow>
          {editable && <StockDetailActions item={item} />}
        </div>

        <div className="grid items-start gap-4 print:block lg:grid-cols-[minmax(0,1fr)_24rem]">
          <Panel title="Hareketler" description={moves.length === MOVE_LIMIT ? `Son ${MOVE_LIMIT} hareket` : undefined} flush className="min-w-0 print:hidden">
            {moves.length === 0 ? (
              <EmptyState title="Henüz hareket yok" />
            ) : (
              <ul className="divide-y">
                {moves.map((m) => (
                  <li key={m.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0 break-words">
                      <p>{(m.actor_id && names[m.actor_id]) || "Bilinmiyor"}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">{DATE_TIME.format(new Date(m.created_at))}</p>
                      {m.note && <p className="text-muted-foreground">{m.note}</p>}
                      {m.order_id && (
                        <Link href={`/orders/${m.order_id}`} className="text-xs underline underline-offset-4">
                          Siparişi aç
                        </Link>
                      )}
                    </div>
                    <span className={`font-semibold tabular-nums ${m.delta > 0 ? "text-ok" : "text-bad"}`}>
                      {m.delta > 0 ? `+${m.delta}` : m.delta}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <div className="min-w-0">
            <StockLabel id={item.id} name={item.name} code={item.code} location={item.location} />
          </div>
        </div>
      </div>
    </>
  );
}
