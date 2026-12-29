import Link from "next/link";
import { InboxQueues } from "@/components/inbox/InboxQueues";
import { InboxReminders, type LoanReminder, type SponsorReminder } from "@/components/inbox/InboxReminders";
import { Button } from "@/components/ui/button";
import { EmptyState, Notice, PageHeader, Panel } from "@/components/ui/page";
import { requireApprovedProfile } from "@/lib/auth";
import { getFinanceMembers, getOrders, getPeopleNames } from "@/lib/data";
import { dueLoans } from "@/lib/equipment";
import { buildInbox, inboxActionCount } from "@/lib/inbox";
import { todayIso } from "@/lib/money";
import { toViewer } from "@/lib/orderPermissions";
import { canCreateOrder, canManageMembers, canManageSponsors } from "@/lib/roles";
import { dueSteps } from "@/lib/sponsors";
import { createClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/lib/supabase/database.types";

async function countApplicants(profile: UserProfile): Promise<number> {
  if (!canManageMembers(profile.role)) return 0;
  const supabase = await createClient();
  const { count } = await supabase.from("users").select("id", { count: "exact", head: true }).eq("is_approved", false).is("deactivated_at", null);
  return count ?? 0;
}

async function getDueLoans(profile: UserProfile, today: string): Promise<LoanReminder[]> {
  const supabase = await createClient();
  const [loans, items] = await Promise.all([
    supabase.from("equipment_loans").select("*").eq("borrower_id", profile.id).is("returned_at", null).lte("due_on", today),
    supabase.from("equipment").select("id, name"),
  ]);
  const error = loans.error ?? items.error;
  if (error) throw new Error(`Ödünç ekipman yüklenemedi: ${error.message}`);
  const names = new Map(items.data!.map((e) => [e.id, e.name]));
  return dueLoans(loans.data!, profile.id, today).map((l) => ({ id: l.id, name: names.get(l.equipment_id) ?? "—", due_on: l.due_on }));
}

async function getDueSponsorSteps(profile: UserProfile, today: string): Promise<SponsorReminder[]> {
  if (!canManageSponsors(profile.role)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.from("sponsors").select("*").eq("owner_id", profile.id).lte("next_on", today);
  if (error) throw new Error(`Sponsor adımları yüklenemedi: ${error.message}`);
  return dueSteps(data, profile.id, today);
}

export default async function InboxPage() {
  const profilePromise = requireApprovedProfile();
  const today = todayIso();
  const [profile, orders, names, financeMembers, applicants, loans, sponsorSteps] = await Promise.all([
    profilePromise,
    getOrders(),
    getPeopleNames(),
    profilePromise.then((p) => (p.role === "finance_captain" ? getFinanceMembers() : [])),
    profilePromise.then(countApplicants),
    profilePromise.then((p) => getDueLoans(p, today)),
    profilePromise.then((p) => getDueSponsorSteps(p, today)),
  ]);

  const viewer = toViewer(profile);
  const now = Date.now();
  const queues = buildInbox(orders, viewer, now);
  const count = inboxActionCount(orders, viewer, now);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Beni bekleyenler"
        description={count > 0 ? `${count} sipariş sizden işlem bekliyor.` : undefined}
      />

      {applicants > 0 && (
        <div className="mb-4">
          <Notice tone="info">
            {applicants} üyelik başvurusu onayınızı bekliyor.{" "}
            <Link href="/members" className="font-medium underline">
              Üyeler sayfasına git
            </Link>
          </Notice>
        </div>
      )}

      {count === 0 && applicants === 0 && loans.length === 0 && sponsorSteps.length === 0 && (
        <div className="mb-4">
          <Panel flush>
            <EmptyState
              title="Sizden işlem bekleyen bir şey yok"
              action={
                canCreateOrder(viewer.role, viewer.team) ? (
                  <Button asChild variant="outline">
                    <Link href="/orders/new">Yeni talep</Link>
                  </Button>
                ) : undefined
              }
            />
          </Panel>
        </div>
      )}

      <InboxReminders loans={loans} sponsors={sponsorSteps} today={today} />

      <InboxQueues queues={queues} names={names} viewer={viewer} financeMembers={financeMembers} now={now} />
    </div>
  );
}
