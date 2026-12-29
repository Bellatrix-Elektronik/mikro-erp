// "Beni bekleyenler"in sipariş dışı bölümleri: iadesi gelen ödünçler ve sponsor adımları. Sipariş sayacına girmez.

import Link from "next/link";
import { Panel, ToneBadge } from "@/components/ui/page";
import { formatDay } from "@/lib/budget";
import { daysLate } from "@/lib/equipment";
import type { Sponsor } from "@/lib/supabase/database.types";

export interface LoanReminder {
  id: string;
  name: string;
  due_on: string;
}

export type SponsorReminder = Pick<Sponsor, "id" | "name" | "next_step" | "next_on">;

function ReminderPanel({ title, href, items }: { title: string; href: string; items: { id: string; name: string; detail: string; late: number }[] }) {
  if (items.length === 0) return null;
  return (
    <Panel
      title={
        <>
          {title} <span className="ml-1 font-normal text-muted-foreground tabular-nums">{items.length}</span>
        </>
      }
      flush
    >
      <ul className="divide-y">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
            <div className="min-w-0">
              <Link href={href} className="font-medium break-words hover:text-primary hover:underline">
                {i.name}
              </Link>
              <div className="text-xs break-words text-muted-foreground">{i.detail}</div>
            </div>
            <ToneBadge tone="warn">{i.late > 0 ? `${i.late} gün gecikti` : "Bugün"}</ToneBadge>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function InboxReminders({ loans, sponsors, today }: { loans: LoanReminder[]; sponsors: SponsorReminder[]; today: string }) {
  if (loans.length === 0 && sponsors.length === 0) return null;
  return (
    <div className="mb-4 space-y-4">
      <ReminderPanel
        title="Ödünç aldıklarınız"
        href="/equipment"
        items={loans.map((l) => ({ id: l.id, name: l.name, detail: `İade tarihi ${formatDay(l.due_on)}`, late: daysLate(l.due_on, today) }))}
      />
      <ReminderPanel
        title="Sponsor adımları"
        href="/sponsors"
        items={sponsors.map((s) => ({
          id: s.id,
          name: s.name,
          detail: [s.next_step, formatDay(s.next_on)].filter(Boolean).join(", "),
          late: daysLate(s.next_on!, today),
        }))}
      />
    </div>
  );
}
