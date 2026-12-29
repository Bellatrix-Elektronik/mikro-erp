import { notFound } from "next/navigation";
import { SponsorList } from "@/components/sponsors/SponsorList";
import { requireApprovedProfile } from "@/lib/auth";
import { getMemberNames } from "@/lib/data";
import { todayIso } from "@/lib/money";
import { canManageSponsors } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

async function getSponsors() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("sponsors").select("*").order("name");
  if (error) throw new Error(`Sponsorlar yüklenemedi: ${error.message}`);
  return data;
}

export default async function SponsorsPage() {
  // Yetkisiz rolde RLS zaten boş döner.
  const [profile, sponsors, names] = await Promise.all([requireApprovedProfile(), getSponsors(), getMemberNames()]);
  if (!canManageSponsors(profile.role)) notFound();

  return (
    <div className="max-w-4xl">
      <SponsorList sponsors={sponsors} names={names} today={todayIso()} />
    </div>
  );
}
