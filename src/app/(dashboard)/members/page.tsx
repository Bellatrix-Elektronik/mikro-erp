import { notFound } from "next/navigation";
import { MembersBoard } from "@/components/members/MembersBoard";
import { requireApprovedProfile } from "@/lib/auth";
import { canManageMembers } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Üyeler" };

export default async function MembersPage() {
  const supabase = await createClient();
  const [profile, { data, error }] = await Promise.all([requireApprovedProfile(), supabase.from("users").select("*").order("full_name")]);
  if (!canManageMembers(profile.role)) notFound();
  if (error) throw new Error(error.message);
  return <MembersBoard users={data} currentUserId={profile.id} />;
}
