import { EquipmentList } from "@/components/equipment/EquipmentList";
import { requireApprovedProfile } from "@/lib/auth";
import { getMemberNames } from "@/lib/data";
import { toRows } from "@/lib/equipment";
import { todayIso } from "@/lib/money";
import { canManageEquipment } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

async function getEquipment() {
  const supabase = await createClient();
  const [items, loans] = await Promise.all([
    supabase.from("equipment").select("*").order("name"),
    supabase.from("equipment_loans").select("*").is("returned_at", null),
  ]);
  const error = items.error ?? loans.error;
  if (error) throw new Error(`Ekipman yüklenemedi: ${error.message}`);
  return toRows(items.data!, loans.data!);
}

export default async function EquipmentPage() {
  const [profile, rows, names] = await Promise.all([requireApprovedProfile(), getEquipment(), getMemberNames()]);

  return (
    <div className="max-w-4xl">
      <EquipmentList rows={rows} names={names} userId={profile.id} canManage={canManageEquipment(profile.role)} today={todayIso()} />
    </div>
  );
}
