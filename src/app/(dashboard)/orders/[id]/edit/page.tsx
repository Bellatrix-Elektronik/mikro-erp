import { redirect } from "next/navigation";
import { OrderForm } from "@/components/orders/OrderForm";
import { Notice, PageHeader } from "@/components/ui/page";
import { requireApprovedProfile } from "@/lib/auth";
import { centsToInput } from "@/lib/money";
import { orderPermissions, toViewer } from "@/lib/orderPermissions";
import { autoTitle, isUuid } from "@/lib/orderValidation";
import { STOCK_ENTRY_COLUMNS } from "@/lib/stock";
import { createClient } from "@/lib/supabase/server";

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) redirect("/orders");

  const supabase = await createClient();
  const [profile, orderRes, itemsRes, stockRes] = await Promise.all([
    requireApprovedProfile(),
    supabase.from("orders").select("*").eq("id", id).maybeSingle(),
    supabase.from("order_items").select("*").eq("order_id", id).order("position"),
    supabase.from("stock_items").select(STOCK_ENTRY_COLUMNS).gt("quantity", 0),
  ]);
  if (orderRes.error || itemsRes.error) throw new Error("Talep yüklenemedi.");

  const order = orderRes.data;
  if (!order || !orderPermissions(order, toViewer(profile)).edit) redirect(`/orders/${id}`);

  const items = itemsRes.data.map((i) => ({
    heading: i.heading ?? "",
    product_code: i.product_code ?? "",
    name: i.name,
    item_url: i.item_url ?? "",
    quantity: String(i.quantity),
    unit_price: i.unit_price_cents === null ? "" : centsToInput(i.unit_price_cents),
    part_id: i.part_id,
  }));

  return (
    <>
      <PageHeader title="Talebi düzenle" description={order.item_name} />
      {order.status === "revision" && order.revision_note && (
        <div className="mb-4">
          <Notice tone="warn">
            <p className="font-medium">Kaptanın düzeltme notu</p>
            <p className="whitespace-pre-line">{order.revision_note}</p>
          </Notice>
        </div>
      )}
      <OrderForm
        orderId={order.id}
        initialHeader={{
          // Otomatik başlık boş bırakılır ki kalemler değişince yenilensin.
          title: order.item_name === autoTitle(items.map((i) => i.name.trim())) ? "" : order.item_name,
          justification: order.justification ?? "",
          needed_by: order.needed_by ?? "",
          priority: order.priority,
        }}
        initialItems={items}
        submitLabel={order.status === "revision" ? "Kaydet ve yeniden gönder" : "Değişiklikleri kaydet"}
        cancelHref={`/orders/${order.id}`}
        stock={stockRes.data ?? []}
        team={order.team}
      />
    </>
  );
}
