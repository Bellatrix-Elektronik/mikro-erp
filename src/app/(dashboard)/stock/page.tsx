import { StockTable } from "@/components/stock/StockTable";
import { requireApprovedProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok" };

export default async function StockPage() {
  const supabase = await createClient();
  const [profile, { data, error }] = await Promise.all([requireApprovedProfile(), supabase.from("stock_items").select("*").order("name")]);
  if (error) throw new Error(`Stok yüklenemedi: ${error.message}`);
  return <StockTable items={data} role={profile.role} team={profile.team} />;
}
