import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { requireApprovedProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BudgetToolbar } from "@/components/budget/BudgetToolbar";
import { percent, summarizeBudget } from "@/lib/budget";
import { formatDate, formatTRY } from "@/lib/money";
import { ORDER_STATUS_LABELS, ROLE_LABELS, TEAM_LABELS } from "@/lib/roles";
import type { OrderStatus, TeamType } from "@/lib/supabase/database.types";

const STATUS_ORDER: OrderStatus[] = ["pending", "approved", "ordered", "delivered", "rejected"];
const TEAMS: TeamType[] = ["electronics", "mechanics"];
const WARN_THRESHOLD = 90;

const pct = (n: number) => `%${n.toLocaleString("tr-TR")}`;

export default async function BudgetPage() {
  const profile = await requireApprovedProfile();
  const supabase = await createClient();

  // RLS: Kaptan / Finans tüm siparişleri görür; mühendis yalnızca kendi takımını (salt okunur takım özeti).
  const [settingsRes, ordersRes, usersRes] = await Promise.all([
    supabase.from("budget_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("orders").select("*"),
    supabase.from("users").select("id, full_name, email"),
  ]);

  const loadError = settingsRes.error ?? ordersRes.error;
  if (loadError || !settingsRes.data || !ordersRes.data) {
    return (
      <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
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

  const names: Record<string, string> = {};
  for (const u of usersRes.data ?? []) names[u.id] = u.full_name || u.email;

  const remaining = limit - s.committed;
  const usedPct = percent(s.committed, limit);
  const pendingPct = percent(s.pending, limit);
  const projectedOver = s.committed + s.pending > limit;
  const maxMonth = Math.max(1, ...s.months.map((m) => m.committed));
  const generatedAt = formatDate(new Date().toISOString());

  return (
    <section className="space-y-6 print:space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold">Bütçe ve Raporlama</h1>
          <p className="text-sm text-zinc-500">
            {settings.season_name}
            {teamScoped && profile.team ? ` · ${TEAM_LABELS[profile.team]} takım özeti` : ""}
          </p>
          <p className="hidden text-xs text-zinc-500 print:block">
            Rapor tarihi: {generatedAt} · Hazırlayan: {profile.full_name || profile.email} ({ROLE_LABELS[profile.role]})
          </p>
        </div>
        <BudgetToolbar canEdit={canEdit} seasonName={settings.season_name} limitCents={limit} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
        <Kpi label="Sezon limiti" value={formatTRY(limit)} />
        <Kpi
          label={teamScoped ? "Takımınızın harcaması" : "Taahhüt edilen"}
          value={formatTRY(s.committed)}
          hint={`Limitin ${pct(usedPct)}'i · onaylı, satın alınan, teslim edilen`}
        />
        {teamScoped ? (
          <Kpi label="Takımınızın bekleyen talepleri" value={formatTRY(s.pending)} hint={`${s.byStatus.pending.count} talep`} />
        ) : (
          <Kpi label="Kalan" value={formatTRY(remaining)} hint={`Limitin ${pct(percent(remaining, limit))}'i`} />
        )}
        {teamScoped ? (
          <Kpi label="Sipariş sayısı" value={String(orders.length)} hint="Tüm durumlar" />
        ) : (
          <Kpi label="Onay bekleyen" value={formatTRY(s.pending)} hint={`${s.byStatus.pending.count} talep`} />
        )}
      </div>

      <Panel title={teamScoped ? "Takımınızın sezon limitine katkısı" : "Limit kullanımı"}>
        <div
          className="flex h-3 w-full gap-0.5 overflow-hidden rounded bg-zinc-100"
          role="img"
          aria-label={`Taahhüt edilen ${pct(usedPct)}, onay bekleyen ${pct(pendingPct)}`}
        >
          {usedPct > 0 && (
            <div
              className="h-full rounded-sm bg-zinc-800"
              style={{ width: `${Math.min(usedPct, 100)}%` }}
              title={`Taahhüt edilen: ${formatTRY(s.committed)}`}
            />
          )}
          {pendingPct > 0 && usedPct < 100 && (
            <div
              className="h-full rounded-sm bg-zinc-400"
              style={{ width: `${Math.min(pendingPct, 100 - usedPct)}%` }}
              title={`Onay bekleyen: ${formatTRY(s.pending)}`}
            />
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600">
          <Legend swatch="bg-zinc-800" label={`Taahhüt edilen · ${pct(usedPct)}`} />
          <Legend swatch="bg-zinc-400" label={`Onay bekleyen · ${pct(pendingPct)}`} />
          <Legend swatch="border border-zinc-200 bg-zinc-100" label="Boş limit" />
        </div>

        {!teamScoped && (usedPct >= WARN_THRESHOLD || projectedOver) && (
          <p className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>
              <span className="font-medium">Uyarı: </span>
              {projectedOver
                ? "Bekleyen taleplerin tamamı onaylanırsa sezon limiti aşılır; limiti aşan onaylar sistem tarafından reddedilir."
                : `Sezon limitinin ${pct(usedPct)}'i kullanıldı.`}
            </span>
          </p>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <Panel title="Departman bazında harcama">
          <ul className="space-y-3">
            {teams.map((t) => {
              const team = s.byTeam[t];
              const share = percent(team.committed, limit);
              return (
                <li key={t}>
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="font-medium">{TEAM_LABELS[t]}</span>
                    <span className="tabular-nums text-zinc-700">{formatTRY(team.committed)}</span>
                  </div>
                  <div className="h-2 w-full rounded bg-zinc-100">
                    <div
                      className="h-full rounded bg-zinc-700"
                      style={{ width: `${Math.min(share, 100)}%` }}
                      title={`${TEAM_LABELS[t]}: ${formatTRY(team.committed)} (limitin ${pct(share)}'i)`}
                    />
                  </div>
                  <div className="mt-1 text-xs text-zinc-500">
                    Limitin {pct(share)}'i · {team.count} sipariş · bekleyen {formatTRY(team.pending)}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Aylık harcama (onay tarihine göre)">
          {s.months.length === 0 ? (
            <p className="text-sm text-zinc-500">Henüz onaylanmış harcama yok.</p>
          ) : (
            <ul className="space-y-2">
              {s.months.map((m) => (
                <li key={m.key} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="text-zinc-600">{m.label}</span>
                  <div className="h-2 rounded bg-zinc-100">
                    <div
                      className="h-full rounded bg-zinc-700"
                      style={{ width: `${(m.committed / maxMonth) * 100}%` }}
                      title={`${m.label}: ${formatTRY(m.committed)}`}
                    />
                  </div>
                  <span className="tabular-nums text-zinc-700">{formatTRY(m.committed)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Durum özeti">
        <table className="w-full text-sm">
          <thead className="text-left text-xs font-medium text-zinc-500">
            <tr>
              <th className="py-1.5">Durum</th>
              <th className="py-1.5 text-right">Adet</th>
              <th className="py-1.5 text-right">Tutar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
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

      <Panel title="Harcama dökümü">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 text-left text-xs font-medium text-zinc-500">
              <tr>
                <th className="px-2 py-1.5">Onay Tarihi</th>
                <th className="px-2 py-1.5">Ürün</th>
                <th className="px-2 py-1.5">Departman</th>
                <th className="px-2 py-1.5">Talep Eden</th>
                <th className="px-2 py-1.5">Durum</th>
                <th className="px-2 py-1.5 text-right">Adet</th>
                <th className="px-2 py-1.5 text-right">Tutar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {s.committedOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-2 py-6 text-center text-zinc-500">
                    Henüz onaylanmış harcama yok.
                  </td>
                </tr>
              )}
              {s.committedOrders.map((o) => (
                <tr key={o.id} className="break-inside-avoid">
                  <td className="whitespace-nowrap px-2 py-1.5 text-zinc-600">{formatDate(o.finance_approved_at ?? o.created_at)}</td>
                  <td className="px-2 py-1.5">{o.item_name}</td>
                  <td className="px-2 py-1.5 text-zinc-600">{TEAM_LABELS[o.team]}</td>
                  <td className="px-2 py-1.5 text-zinc-600">{names[o.requested_by] ?? "—"}</td>
                  <td className="px-2 py-1.5 text-zinc-600">{ORDER_STATUS_LABELS[o.status]}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{o.quantity}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatTRY(o.total_price_cents)}</td>
                </tr>
              ))}
            </tbody>
            {s.committedOrders.length > 0 && (
              <tfoot className="border-t border-zinc-300 font-medium">
                <tr>
                  <td colSpan={6} className="px-2 py-1.5 text-right">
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

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="break-inside-avoid rounded-lg border border-zinc-200 bg-white p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block h-2.5 w-2.5 rounded-sm ${swatch}`} />
      {label}
    </span>
  );
}
