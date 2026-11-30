import Link from "next/link";
import { UserPlus } from "lucide-react";
import { requireApprovedProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadRequesterNames } from "@/lib/requesterNames";
import { buildInbox } from "@/lib/inbox";
import { canManageMembers } from "@/lib/roles";
import { InboxQueues, type InboxQueueData } from "@/components/inbox/InboxQueues";

export default async function InboxPage() {
  const profile = await requireApprovedProfile();
  const supabase = await createClient();
  const isCaptain = canManageMembers(profile.role);

  // RLS: Kaptan / Finans tüm siparişleri, mühendis yalnızca kendi takımını görür.
  const [ordersRes, names, applicantsRes] = await Promise.all([
    supabase.from("orders").select("*"),
    loadRequesterNames(supabase),
    isCaptain
      ? supabase.from("users").select("id", { count: "exact", head: true }).eq("is_approved", false)
      : Promise.resolve({ count: 0, error: null }),
  ]);

  if (ordersRes.error) {
    return (
      <p role="alert" className="rounded-md border border-red-400/35 bg-red-400/10 px-3 py-2 text-sm text-red-300">
        Bekleyen işler yüklenemedi: {ordersRes.error.message}
      </p>
    );
  }

  const now = Date.now();
  const queues: InboxQueueData[] = buildInbox(ordersRes.data, profile.role, profile.id, now).map((q) => ({
    id: q.id,
    actionable: q.actionable,
    orders: q.orders.map((o) => ({ ...o, since: q.since(o) })),
  }));

  const applicants = applicantsRes.count ?? 0;
  const actionCount = queues.filter((q) => q.actionable).reduce((n, q) => n + q.orders.length, 0) + applicants;
  const firstName = (profile.full_name || "").split(" ")[0];

  return (
    <section className="max-w-4xl space-y-5">
      <div>
        <h1>Beni Bekleyenler</h1>
        <p className="text-sm text-muted-foreground">
          {actionCount === 0
            ? `${firstName ? `${firstName}, s` : "S"}izden işlem bekleyen bir şey yok.`
            : `${actionCount} iş sizden işlem bekliyor. En uzun bekleyen en üstte.`}
        </p>
      </div>

      {applicants > 0 && (
        <Link
          href="/members"
          className="flex items-center justify-between gap-4 rounded-lg border border-signal/40 bg-signal/10 px-4 py-3 text-sm transition-colors hover:bg-signal/15"
        >
          <span className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-signal" strokeWidth={1.75} />
            {applicants} üyelik başvurusu onayınızı bekliyor.
          </span>
          <span className="text-foreground underline underline-offset-2">Üye Onayları</span>
        </Link>
      )}

      <InboxQueues queues={queues} names={names} currentUserId={profile.id} role={profile.role} now={now} />
    </section>
  );
}
