"use server";

// Belge süreci Server Action'ları. Yetki ve sıra denetimi veritabanındadır (RPC + Storage politikaları).

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/orderActions";
import { documentStorage, isDocumentPath, isUuid, validateDocument } from "@/lib/orderDocuments";
import { createClient } from "@/lib/supabase/server";
import type { DocumentKind } from "@/lib/supabase/database.types";

const NOT_FOUND = "Belge bulunamadı veya bu işlem için yetkiniz yok.";

function toMessage(error: { message: string }): string {
  return /row-level security|permission denied/i.test(error.message) ? "Bu işlem için yetkiniz yok." : error.message;
}

export async function markInvoiceReceived(orderId: string): Promise<ActionResult> {
  if (!isUuid(orderId)) return { ok: false, error: NOT_FOUND };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_invoice_received", { p_order_id: orderId });
  if (error) return { ok: false, error: toMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Tarayıcının depoya yüklediği dosyayı siparişe kaydeder ve sıradaki adıma geçirir. */
export async function registerDocument(
  orderId: string,
  kind: DocumentKind,
  path: string,
  fileName: string,
  mime: string,
  size: number,
): Promise<ActionResult> {
  if ((kind !== "invoice" && kind !== "receipt") || !isDocumentPath(orderId, mime, path)) {
    return { ok: false, error: "Geçersiz belge. Dosyayı yeniden seçin." };
  }
  const invalid = validateDocument(mime, size);
  if (invalid) return { ok: false, error: invalid };

  const supabase = await createClient();
  // Kayıt, depoda gerçekten bulunan dosyanın boyut ve türüyle yapılır.
  const stored = await documentStorage(supabase).info(path);
  if (stored.error) return { ok: false, error: "Yüklenen dosya bulunamadı. Yeniden yükleyin." };
  const realSize = stored.data.size ?? size;
  const realMime = stored.data.contentType ?? mime;
  const invalidStored = validateDocument(realMime, realSize);
  if (invalidStored) return { ok: false, error: invalidStored };

  const { error } = await supabase.rpc("add_order_document", {
    p_order_id: orderId,
    p_kind: kind,
    p_storage_path: path,
    p_file_name: fileName.trim().slice(0, 255) || "belge",
    p_mime_type: realMime,
    p_size_bytes: realSize,
  });
  if (error) return { ok: false, error: toMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** 60 saniye geçerli açma bağlantısı; Storage politikası yetkisiz kullanıcıyı reddeder. */
export async function getDocumentUrl(documentId: string): Promise<ActionResult & { url?: string }> {
  if (!isUuid(documentId)) return { ok: false, error: NOT_FOUND };
  const supabase = await createClient();
  const { data: doc } = await supabase.from("order_documents").select("storage_path").eq("id", documentId).maybeSingle();
  if (!doc) return { ok: false, error: NOT_FOUND };
  const { data, error } = await documentStorage(supabase).signedUrl(doc.storage_path, 60);
  if (error) return { ok: false, error: NOT_FOUND };
  return { ok: true, url: data.signedUrl };
}
