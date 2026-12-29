import { CatalogTable } from "@/components/catalog/CatalogTable";
import { requireApprovedProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Parça kataloğu" };

export default async function CatalogPage() {
  const supabase = await createClient();
  const [profile, { data, error }] = await Promise.all([requireApprovedProfile(), supabase.from("parts").select("*").order("code")]);
  if (error) throw new Error(error.message);
  return <CatalogTable parts={data} role={profile.role} team={profile.team} />;
}
