import { notFound } from "next/navigation";
import { requireApprovedProfile } from "@/lib/auth";
import { canManageMembers } from "@/lib/roles";

export default async function MembersPage() {
  const profile = await requireApprovedProfile();
  // Üye onayı yalnızca Kaptan / Koordinatör yetkisidir; asıl kontrol public.approve_user içindedir.
  if (!canManageMembers(profile.role)) notFound();

  return (
    <section className="space-y-1">
      <h1 className="text-lg font-semibold">Üye Onayları</h1>
      <p className="text-sm text-zinc-500">Kaptan / Koordinatör üye onay masası — henüz uygulanmadı.</p>
    </section>
  );
}
