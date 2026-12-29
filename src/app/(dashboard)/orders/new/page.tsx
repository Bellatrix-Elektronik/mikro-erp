import Link from "next/link";
import { redirect } from "next/navigation";
import { OrderForm } from "@/components/orders/OrderForm";
import { Notice, PageHeader } from "@/components/ui/page";
import { requireApprovedProfile } from "@/lib/auth";
import { centsToInput } from "@/lib/money";
import { isUuid, type ItemDraft } from "@/lib/orderValidation";
import { canCreateOrder } from "@/lib/roles";
import { STOCK_ENTRY_COLUMNS, requestQuantity } from "@/lib/stock";
import { createClient } from "@/lib/supabase/server";

async function loadPart(id: unknown) {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("parts")
    .select("id, code, name, item_url, unit_price_cents, category, department")
    .eq("id", id)
    .maybeSingle();
  return data;
}

/** Talep formundaki stok uyarıları için. Okunamazsa form uyarısız açılır. */
async function loadStock() {
  const supabase = await createClient();
  const { data } = await supabase.from("stock_items").select(STOCK_ENTRY_COLUMNS).gt("quantity", 0);
  return data ?? [];
}

/** Stok sayfasındaki "Talep aç": kalem bilgisi ve varsa bağlı katalog parçası. */
async function loadStockItem(id: unknown) {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("stock_items").select("name, code, part_id, quantity, min_quantity").eq("id", id).maybeSingle();
  return data && { ...data, part: await loadPart(data.part_id) };
}

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { part: partId, qty, stock: stockId } = await searchParams;
  const [profile, part, stock, stockItem] = await Promise.all([
    requireApprovedProfile(),
    loadPart(partId),
    loadStock(),
    loadStockItem(stockId),
  ]);

  if (!canCreateOrder(profile.role, profile.team)) {
    if (profile.role !== "executive") redirect("/orders");
    return (
      <>
        <PageHeader title="Yeni talep" />
        <Notice tone="warn">
          Talep açmak için önce ekibinizi seçin. <Link href="/members" className="font-medium underline">Üyeler sayfasına git</Link>
        </Notice>
      </>
    );
  }

  // Başka ekibin parçası kataloğa bağlanamaz (save_order reddeder).
  const own = part?.department === profile.team;
  const quantity = typeof qty === "string" && /^\d{1,6}$/.test(qty) && Number(qty) >= 1 && Number(qty) <= 100000 ? qty : "1";
  const items: ItemDraft[] | undefined = part
    ? [
        {
          heading: part.category,
          product_code: part.code,
          name: part.name,
          item_url: part.item_url ?? "",
          quantity,
          unit_price: centsToInput(part.unit_price_cents),
          part_id: own ? part.id : null,
        },
      ]
    : undefined;

  const linked = stockItem?.part?.department === profile.team ? stockItem.part : null;
  const stockItems: ItemDraft[] | undefined = stockItem
    ? [
        {
          heading: linked?.category ?? "",
          product_code: stockItem.code ?? linked?.code ?? "",
          name: stockItem.name,
          item_url: linked?.item_url ?? "",
          quantity: String(requestQuantity(stockItem.quantity, stockItem.min_quantity)),
          unit_price: linked ? centsToInput(linked.unit_price_cents) : "",
          part_id: linked?.id ?? null,
        },
      ]
    : undefined;

  return (
    <>
      <PageHeader title="Yeni talep" description="Talebiniz önce ekip kaptanının onayına gider." />
      {partId !== undefined && !part && (
        <div className="mb-4">
          <Notice tone="warn">Katalog parçası bulunamadı. Kalemi elle girin.</Notice>
        </div>
      )}
      {part && !own && (
        <div className="mb-4">
          <Notice tone="warn">Bu parça ekibinizin kataloğunda değil; katalog bağlantısı olmadan eklendi.</Notice>
        </div>
      )}
      {stockId !== undefined && !stockItem && (
        <div className="mb-4">
          <Notice tone="warn">Stok kaydı bulunamadı. Kalemi elle girin.</Notice>
        </div>
      )}
      <OrderForm initialItems={items ?? stockItems} submitLabel="Talebi gönder" cancelHref="/orders" stock={stock} team={profile.team} />
    </>
  );
}
