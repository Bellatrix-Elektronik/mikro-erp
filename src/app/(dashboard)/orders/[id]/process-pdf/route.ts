import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getCurrentProfile } from "@/lib/auth";
import { getPeopleNames } from "@/lib/data";
import { fileSlug } from "@/lib/excelExport";
import { isUuid } from "@/lib/orderDocuments";
import { createClient } from "@/lib/supabase/server";

const notFound = () => new Response("Sipariş bulunamadı.", { status: 404 });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return notFound();

  const supabase = await createClient();
  // RLS: kullanıcı yalnızca görebildiği siparişin raporunu alır.
  const [profile, orderRes, itemsRes, documentsRes, eventsRes] = await Promise.all([
    getCurrentProfile(),
    supabase.from("orders").select("*").eq("id", id).maybeSingle(),
    supabase.from("order_items").select("*").eq("order_id", id).order("position"),
    supabase.from("order_documents").select("*").eq("order_id", id).order("uploaded_at"),
    supabase.from("order_events").select("*").eq("order_id", id).order("created_at").order("id"),
  ]);
  if (!profile?.is_approved) return notFound();
  const failed = orderRes.error ?? itemsRes.error ?? documentsRes.error ?? eventsRes.error;
  if (failed) return new Response("Rapor oluşturulamadı. Tekrar deneyin.", { status: 500 });
  const order = orderRes.data;
  if (!order) return notFound();

  const font = (name: string) => readFile(join(process.cwd(), "src/assets/fonts", name));
  const [{ buildProcessPdf }, names, regular, semibold] = await Promise.all([
    import("@/lib/processPdf"),
    getPeopleNames(),
    font("IBMPlexSans-Regular.ttf"),
    font("IBMPlexSans-SemiBold.ttf"),
  ]);
  const bytes = await buildProcessPdf({
    order,
    items: itemsRes.data ?? [],
    documents: documentsRes.data ?? [],
    events: eventsRes.data ?? [],
    names,
    generatedAt: new Date().toISOString(),
    fonts: { regular, semibold },
  });

  const slug = fileSlug(order.item_name).slice(0, 60) || order.id.slice(0, 8);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="surec-${slug}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
