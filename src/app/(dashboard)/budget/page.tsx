import type { ReactNode } from "react";
import { requireApprovedProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadRequesterNames } from "@/lib/requesterNames";
import { BudgetHero } from "@/components/budget/BudgetHero";
import { BudgetToolbar } from "@/components/budget/BudgetToolbar";
import { CumulativeChart, MonthlyByTeamChart } from "@/components/budget/BudgetCharts";
import { percent, summarizeBudget } from "@/lib/budget";
import { formatDate, formatTRY } from "@/lib/money";
import { fileSlug, todayStamp, type ExcelValue } from "@/lib/excelExport";
import { ORDER_STATUS_LABELS, ROLE_LABELS, TEAM_COLORS, TEAM_LABELS } from "@/lib/roles";
import type { OrderStatus, TeamType } from "@/lib/supabase/database.types";

const STATUS_ORDER: OrderStatus[] = ["pending", "approved", "ordered", "delivered", "rejected"];
const TEAMS: TeamType[] = ["electronics", "mechanics"];
const WARN_THRESHOLD = 90;

const pct = (n: number) => `%${n.toLocaleString("tr-TR")}`;

export default async function BudgetPage() {
  const profile = await requireApprovedProfile();
  const supabase = await createClient();

  // RLS: Kaptan / Finans tüm siparişleri görür; mühendis yalnızca kendi takımını (salt okunur takım özeti).
  const [settingsRes, ordersRes, names] = await Promise.all([
    supabase.from("budget_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("orders").select("*"),
    loadRequesterNames(supabase),
  ]);

  const loadError = settingsRes.error ?? ordersRes.error;
  if (loadError || !settingsRes.data || !ordersRes.data) {
    return (
      <p role="alert" className="rounded-md border border-red-400/35 bg-red-400/10 px-3 py-2 text-sm text-red-300">
        Bütçe verileri yüklenemedi{loadError ? `: ${loadError.message}` : "."}
      </p>
    );
  }

  const settings = settingsRes.data;
  const orders = ordersRes.data;
  const limit = settings.total_limit_cents;
  const s = summarizeBudget(orders);
  const teamScoped = profile.role === "engineer";
  const canEdit = profile.role === "finance" || profile.role === "executive";
  const teams = teamScoped && profile.team ? [profile.team] : TEAMS;

  const usedPct = percent(s.committed, limit);
  const pendingPct = percent(s.pending, limit);
  const projectedOver = s.committed + s.pending > limit;
  const generatedAt = formatDate(new Date().toISOString());

  return (
    <section className="space-y-6 print:space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1>Bütçe ve Raporlama</h1>
          <p className="text-sm text-muted-foreground">
            {settings.season_name}
            {teamScoped && profile.team ? `, ${TEAM_LABELS[profile.team]} takım özeti` : ""}
          </p>
          <p className="hidden text-xs text-muted-foreground print:block">
            Rapor tarihi: {generatedAt} · Hazırlayan: {profile.full_name || profile.email} ({ROLE_LABELS[profile.role]})
          </p>
        </div>
        <BudgetToolbar
          canEdit={canEdit}
          seasonName={settings.season_name}
          limitCents={limit}
          exportFileName={`butce-${fileSlug(settings.season_name)}-${todayStamp()}`}
          exportSheets={[
            {
              name: "Özet",
              columns: [
                { header: "Kalem", kind: "text", width: 28 },
                { header: "Tutar", kind: "money", width: 18 },
                { header: "Açıklama", kind: "text", width: 40 },
              ],
              rows: [
                ["Sezon", null, settings.season_name],
                ...(teamScoped
                  ? []
                  : [
                      ["Sezon limiti", limit, null],
                      ["Kalan (harcanabilir)", limit - s.committed, `Limitin ${pct(Math.max(0, 100 - usedPct))}'i`],
                    ] satisfies ExcelValue[][]),
                ["Onaylanan", s.committed, `Limitin ${pct(usedPct)}'i`],
                ["Onay bekleyen", s.pending, `${s.byStatus.pending.count} talep`],
                ...teams.map((t): ExcelValue[] => [
                  `${TEAM_LABELS[t]} (onaylanan)`,
                  s.byTeam[t].committed,
                  `${s.byTeam[t].count} sipariş, bekleyen ${formatTRY(s.byTeam[t].pending)}`,
                ]),
                ["Rapor tarihi", null, generatedAt],
                ["Hazırlayan", null, `${profile.full_name || profile.email} (${ROLE_LABELS[profile.role]})`],
              ],
            },
            {
              name: "Harcama dökümü",
              columns: [
                { header: "Onay Tarihi", kind: "date", width: 12 },
                { header: "Ürün", kind: "text", width: 36 },
                { header: "Departman", kind: "text", width: 12 },
                { header: "Talep Eden", kind: "text", width: 22 },
                { header: "Onaylayan", kind: "text", width: 22 },
                { header: "Durum", kind: "text", width: 14 },
                { header: "Adet", kind: "int", width: 8 },
                { header: "Tutar", kind: "money", width: 16 },
              ],
              rows: s.committedOrders.map((o) => [
                o.finance_approved_at ?? o.created_at,
                o.item_name,
                TEAM_LABELS[o.team],
                names[o.requested_by] ?? "—",
                o.approved_by ? (names[o.approved_by] ?? "—") : null,
                ORDER_STATUS_LABELS[o.status],
                o.quantity,
                o.total_price_cents,
              ]),
              totalRow: true,
            },
          ]}
        />
      </div>

      <BudgetHero
        limit={limit}
        committed={s.committed}
        pending={s.pending}
        pendingCount={s.byStatus.pending.count}
        orderCount={orders.length}
        usedPct={usedPct}
        pendingPct={pendingPct}
        teamLabel={teamScoped && profile.team ? TEAM_LABELS[profile.team] : null}
        warning={
          teamScoped
            ? null
            : projectedOver
              ? "Bekleyen taleplerin tamamı onaylanırsa sezon limiti aşılır. Limiti aşan onaylar sistem tarafından reddedilir."
              : usedPct >= WARN_THRESHOLD
                ? `Sezon limitinin ${pct(usedPct)}'i kullanıldı.`
                : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <Panel title={teamScoped ? "Aylık harcama (onay tarihine göre)" : "Aylık harcama, departmanlara göre (onay tarihine göre)"}>
          {s.months.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz onaylanmış harcama yok.</p>
          ) : (
            <MonthlyByTeamChart months={s.months} teams={teams} />
          )}
        </Panel>

        <Panel title={teamScoped ? "Takımınızın birikimli harcaması" : "Birikimli harcama ve sezon limiti"}>
          {s.months.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz onaylanmış harcama yok.</p>
          ) : (
            <CumulativeChart months={s.months} limitCents={limit} />
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <Panel title="Departman bazında harcama">
          <ul className="space-y-3">
            {teams.map((t) => {
              const team = s.byTeam[t];
              const share = percent(team.committed, limit);
              return (
                <li key={t}>
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: TEAM_COLORS[t] }} />
                      {TEAM_LABELS[t]}
                    </span>
                    <span className="tabular-nums text-foreground/85">{formatTRY(team.committed)}</span>
                  </div>
                  <div className="h-2 w-full rounded bg-muted">
                    <div
                      className="h-full rounded"
                      style={{ width: `${Math.min(share, 100)}%`, background: TEAM_COLORS[t] }}
                      title={`${TEAM_LABELS[t]}: ${formatTRY(team.committed)} (limitin ${pct(share)}'i)`}
                    />
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Limitin {pct(share)}'i · {team.count} sipariş · bekleyen {formatTRY(team.pending)}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Durum özeti">
          <table className="w-full text-sm">
            <thead className="text-left text-xs font-medium text-muted-foreground">
              <tr>
                <th className="py-1.5">Durum</th>
                <th className="py-1.5 text-right">Adet</th>
                <th className="py-1.5 text-right">Tutar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {STATUS_ORDER.map((st) => (
                <tr key={st}>
                  <td className="py-1.5">{ORDER_STATUS_LABELS[st]}</td>
                  <td className="py-1.5 text-right tabular-nums">{s.byStatus[st].count}</td>
                  <td className="py-1.5 text-right tabular-nums">{formatTRY(s.byStatus[st].cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <Panel title="Harcama dökümü">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5">Onay Tarihi</th>
                <th className="px-2 py-1.5">Ürün</th>
                <th className="px-2 py-1.5">Departman</th>
                <th className="px-2 py-1.5">Talep Eden</th>
                <th className="px-2 py-1.5">Onaylayan</th>
                <th className="px-2 py-1.5">Durum</th>
                <th className="px-2 py-1.5 text-right">Adet</th>
                <th className="px-2 py-1.5 text-right">Tutar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {s.committedOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-2 py-6 text-center text-muted-foreground">
                    Henüz onaylanmış harcama yok.
                  </td>
                </tr>
              )}
              {s.committedOrders.map((o) => (
                <tr key={o.id} className="break-inside-avoid">
                  <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{formatDate(o.finance_approved_at ?? o.created_at)}</td>
                  <td className="px-2 py-1.5">{o.item_name}</td>
                  <td className="px-2 py-1.5 text-muted-foreground">{TEAM_LABELS[o.team]}</td>
                  <td className="px-2 py-1.5 text-muted-foreground">{names[o.requested_by] ?? "—"}</td>
                  <td className="px-2 py-1.5 text-muted-foreground">{o.approved_by ? (names[o.approved_by] ?? "—") : "—"}</td>
                  <td className="px-2 py-1.5 text-muted-foreground">{ORDER_STATUS_LABELS[o.status]}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{o.quantity}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatTRY(o.total_price_cents)}</td>
                </tr>
              ))}
            </tbody>
            {s.committedOrders.length > 0 && (
              <tfoot className="border-t border-border font-medium">
                <tr>
                  <td colSpan={7} className="px-2 py-1.5 text-right">
                    Toplam
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatTRY(s.committed)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>
    </section>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="break-inside-avoid rounded-lg border border-border bg-card p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </div>
  );
}
