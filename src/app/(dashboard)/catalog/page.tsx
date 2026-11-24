import { requireApprovedProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CatalogTable } from "@/components/catalog/CatalogTable";

export default async function CatalogPage() {
  const profile = await requireApprovedProfile();
  const supabase = await createClient();

  // RLS: Kaptan / Finans tüm kütüphaneyi, mühendis yalnızca kendi departmanını görür.
  const { data, error } = await supabase
    .from("parts")
    .select("*")
    .order("department")
    .order("category")
    .order("code");

  if (error) {
    return (
      <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        Parça kataloğu yüklenemedi: {error.message}
      </p>
    );
  }

  return <CatalogTable parts={data} role={profile.role} />;
}
