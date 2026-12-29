import { notFound } from "next/navigation";
import { BudgetHeader } from "@/components/budget/BudgetHeader";
import { getBudgetSettings, getCashEntries, getDebts } from "@/components/budget/data";
import { excelDay } from "@/components/budget/excel";
import { MonthlyBars } from "@/components/budget/MonthlyBars";
import { OverviewActions } from "@/components/budget/OverviewActions";
import { EmptyState, Notice, Panel, Stat, StatRow } from "@/components/ui/page";
import { requireApprovedProfile } from "@/lib/auth";
import {
  CASH_SOURCE_LABELS,
  buildLedger,
  debtRemaining,
  groupIncome,
  groupManualSpend,
  groupOrderSpend,
  isPurchased,
  monthlyBuckets,
  percent,
  purchaseDay,
  summarize,
  type Group,
} from "@/lib/budget";
import { getOrders, getPeopleNames } from "@/lib/data";
import { fileSlug, type ExcelSheetSpec } from "@/lib/excelExport";
import { formatTRY, todayIso } from "@/lib/money";
import { DOC_STAGE_LABELS, ORDER_STATUS_LABELS, TEAM_LABELS, canSeeBudget } from "@/lib/roles";

export default async function BudgetPage() {
  const [profile, settings, entries, debts, orders, names] = await Promise.all([
    requireApprovedProfile(),
    getBudgetSettings(),
    getCashEntries(),
    getDebts(),
    getOrders(),
    getPeopleNames(),
  ]);
  if (!canSeeBudget(profile.role) || !settings) notFound();

  const limit = settings.total_limit_cents;
  const s = summarize(entries, orders, debts, limit);
  const today = todayIso();
  const months = monthlyBuckets(buildLedger(entries, orders, names), today);
  const income = groupIncome(entries);
  const manualSpend = groupManualSpend(entries);
  const orderSpend = groupOrderSpend(orders, names, TEAM_LABELS);
  const used = percent(s.committed, limit);
  const purchased = orders.filter(isPurchased);

  const incompleteOut = s.unpricedPurchased > 0 ? `Eksik: ${s.unpricedPurchased} siparişin tutarı yok` : undefined;
  const incompleteCommitted = s.unpricedCommitted > 0 ? `Eksik: ${s.unpricedCommitted} siparişte fiyatsız kalem var` : undefined;

  const sheets: ExcelSheetSpec[] = [
    {
      name: "Özet",
      columns: [
        { header: "Kalem", kind: "text", width: 30 },
        { header: "Tutar", kind: "money", width: 18 },
        { header: "Açıklama", kind: "text", width: 48 },
      ],
      rows: [
        ["Sezon", null, settings.season_name],
        ["Kasa bakiyesi", s.balance, incompleteOut ?? null],
        ["Toplam gelen", s.totalIn, null],
        ["Toplam giden", s.totalOut, incompleteOut ?? null],
        ["Elle girilen giden", s.manualOut, null],
        ["Sipariş harcamaları", s.orderOut, incompleteOut ?? null],
        ["Sezon tavanı", limit, null],
        ["Taahhüt edilen", s.committed, incompleteCommitted ?? null],
        ["Tavandan kalan", s.remaining, incompleteCommitted ?? null],
        ["Açık borç", s.openPayable, null],
        ["Açık alacak", s.openReceivable, null],
      ],
    },
    {
      name: "Kasa",
      columns: [
        { header: "Tarih", kind: "date", width: 12 },
        { header: "Getiren / harcayan", kind: "text", width: 24 },
        { header: "Kaynak", kind: "text", width: 14 },
        { header: "Açıklama", kind: "text", width: 40 },
        { header: "Gelen", kind: "money", width: 16 },
        { header: "Giden", kind: "money", width: 16 },
      ],
      rows: entries.map((e) => [
        excelDay(e.occurred_on),
        e.party,
        CASH_SOURCE_LABELS[e.source],
        e.description,
        e.direction === "in" ? e.amount_cents : null,
        e.direction === "out" ? e.amount_cents : null,
      ]),
      totalRow: true,
    },
    {
      name: "Sipariş harcamaları",
      columns: [
        { header: "Satın alma", kind: "date", width: 12 },
        { header: "Sipariş", kind: "text", width: 36 },
        { header: "Ekip", kind: "text", width: 12 },
        { header: "Talep eden", kind: "text", width: 22 },
        { header: "Durum", kind: "text", width: 14 },
        { header: "Belge", kind: "text", width: 18 },
        { header: "Tutar", kind: "money", width: 16 },
      ],
      rows: purchased.map((o) => [
        excelDay(purchaseDay(o)),
        o.item_name,
        TEAM_LABELS[o.team],
        names[o.requested_by] ?? "—",
        ORDER_STATUS_LABELS[o.status],
        DOC_STAGE_LABELS[o.doc_stage],
        o.total_price_cents,
      ]),
      totalRow: true,
    },
    {
      name: "Borç ve alacak",
      columns: [
        { header: "Tür", kind: "text", width: 16 },
        { header: "Kişi veya kurum", kind: "text", width: 28 },
        { header: "Açıklama", kind: "text", width: 36 },
        { header: "Son tarih", kind: "date", width: 12 },
        { header: "Tutar", kind: "money", width: 16 },
        { header: "Ödenen", kind: "money", width: 16 },
        { header: "Kalan", kind: "money", width: 16 },
      ],
      rows: debts.map((d) => [
        d.direction === "payable" ? "Borç" : "Alacak",
        d.party,
        d.description,
        d.due_on && excelDay(d.due_on),
        d.amount_cents,
        d.paid_cents,
        debtRemaining(d),
      ]),
    },
  ];

  return (
    <>
      <BudgetHeader
        active="/budget"
        description={settings.season_name}
        actions={
          <OverviewActions
            seasonName={settings.season_name}
            limitCents={limit}
            fileName={`butce-${fileSlug(settings.season_name)}-${today}`}
            sheets={sheets}
          />
        }
      />

      <StatRow>
        <Stat label="Kasa bakiyesi" value={formatTRY(s.balance)} tone={s.balance < 0 ? "bad" : undefined} hint={incompleteOut} />
        <Stat label="Toplam gelen" value={formatTRY(s.totalIn)} />
        <Stat label="Toplam giden" value={formatTRY(s.totalOut)} hint={incompleteOut ?? `Siparişler ${formatTRY(s.orderOut)}`} />
        <Stat label="Taahhüt edilen" value={formatTRY(s.committed)} hint={incompleteCommitted ?? `Tavanın %${used.toLocaleString("tr-TR")} kadarı`} />
        <Stat label="Tavandan kalan" value={formatTRY(s.remaining)} tone={s.remaining < 0 ? "bad" : undefined} />
        <Stat label="Açık borç" value={formatTRY(s.openPayable)} />
        <Stat label="Açık alacak" value={formatTRY(s.openReceivable)} />
      </StatRow>

      <div className="space-y-5">
        <Panel title="Sezon tavanı">
          <div
            role="img"
            aria-label={`${formatTRY(limit)} tavanın ${formatTRY(s.committed)} kadarı taahhüt edildi`}
            className="h-3 overflow-hidden rounded-sm bg-secondary [print-color-adjust:exact]"
          >
            <div
              className={`h-full [print-color-adjust:exact] ${s.remaining < 0 ? "bg-bad" : "bg-primary"}`}
              style={{ width: s.committed > 0 ? `max(2px, ${Math.min(used, 100)}%)` : 0 }}
            />
          </div>
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-xs text-muted-foreground tabular-nums">
            <span>
              Taahhüt edilen {formatTRY(s.committed)} (%{used.toLocaleString("tr-TR")})
            </span>
            <span>Tavan {formatTRY(limit)}</span>
          </div>
          {s.remaining < 0 && (
            <div className="mt-3">
              <Notice tone="bad">Taahhüt edilen tutar sezon tavanını {formatTRY(-s.remaining)} aşıyor.</Notice>
            </div>
          )}
        </Panel>

        <Panel title="Aylık gelen ve giden">
          {months.length === 0 ? <EmptyState title="Henüz para hareketi yok" /> : <MonthlyBars months={months} />}
        </Panel>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Panel title="Parayı kim getirdi" flush>
            <Groups groups={income} empty="Henüz gelen para yok" />
          </Panel>
          <Panel title="Kim harcadı" flush>
            {manualSpend.length === 0 && orderSpend.length === 0 ? (
              <EmptyState title="Henüz harcama yok" />
            ) : (
              <>
                {manualSpend.length > 0 && (
                  <>
                    <h3 className="bg-muted px-4 py-1.5 text-xs font-medium">Kasadan elle girilen</h3>
                    <Groups groups={manualSpend} empty="" />
                  </>
                )}
                {orderSpend.length > 0 && (
                  <>
                    <h3 className="bg-muted px-4 py-1.5 text-xs font-medium">Siparişler (ekip ve talep eden)</h3>
                    <Groups groups={orderSpend} empty="" />
                  </>
                )}
              </>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

function Groups({ groups, empty }: { groups: Group[]; empty: string }) {
  if (groups.length === 0) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y">
      {groups.map((g) => (
        <li key={g.key} className="flex items-baseline justify-between gap-3 px-4 py-2">
          <div className="min-w-0">
            <div className="truncate">{g.label}</div>
            <div className="text-xs text-muted-foreground">
              {g.detail && `${g.detail} · `}
              {g.count} kayıt
              {g.unpriced > 0 && `, ${g.unpriced} kayıtta fiyat yok`}
            </div>
          </div>
          <div className="tabular-nums whitespace-nowrap">{g.unpriced === g.count ? "Fiyat yok" : formatTRY(g.cents)}</div>
        </li>
      ))}
    </ul>
  );
}
