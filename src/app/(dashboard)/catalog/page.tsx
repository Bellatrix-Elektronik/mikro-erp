import { requireApprovedProfile } from "@/lib/auth";

export default async function Page() {
  await requireApprovedProfile();
  return (
    <section className="space-y-1">
      <h1 className="text-lg font-semibold">Parça Kataloğu</h1>
      <p className="text-sm text-zinc-500">Departman bazlı standart parça kütüphanesi — henüz uygulanmadı.</p>
    </section>
  );
}
