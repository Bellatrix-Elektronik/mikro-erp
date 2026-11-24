import { requireApprovedProfile } from "@/lib/auth";

export default async function Page() {
  await requireApprovedProfile();
  return (
    <section className="space-y-1">
      <h1 className="text-lg font-semibold">Siparişler</h1>
      <p className="text-sm text-zinc-500">Sipariş tablosu ve durum aksiyonları — henüz uygulanmadı.</p>
    </section>
  );
}
