import { notFound } from "next/navigation";
import { requireApprovedProfile } from "@/lib/auth";
import { canManageMembers } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { MembersBoard } from "@/components/members/MembersBoard";

export default async function MembersPage() {
  const profile = await requireApprovedProfile();
  // Üye onayı yalnızca Kaptan / Koordinatör yetkisidir; asıl kontrol public.approve_user içindedir.
  if (!canManageMembers(profile.role)) notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.from("users").select("*").order("created_at", { ascending: false });

  if (error) {
    return (
      <p role="alert" className="rounded-md border border-red-400/35 bg-red-400/10 px-3 py-2 text-sm text-red-300">
        Üye listesi yüklenemedi: {error.message}
      </p>
    );
  }

  const pending = data.filter((u) => !u.is_approved);
  const approved = data.filter((u) => u.is_approved);

  return <MembersBoard pending={pending} approved={approved} />;
}
