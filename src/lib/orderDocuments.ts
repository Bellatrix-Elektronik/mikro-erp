// Fatura ve dekont dosyaları: tür/boyut kuralları ve depolama erişimi. Tarayıcı ve sunucu birlikte kullanır.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DocumentKind } from "./supabase/database.types";

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
export const DOCUMENT_ACCEPT = Object.keys(EXTENSIONS).join(",");

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = { invoice: "Fatura", receipt: "Dekont" };

/** Tarayıcı dosya türünü bildirmezse uzantıdan bulunur. */
export function resolveMime(file: { type: string; name: string }): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  const byExt = ext === "jpeg" ? "jpg" : ext;
  return Object.keys(EXTENSIONS).find((mime) => EXTENSIONS[mime] === byExt) ?? "";
}

/** Sorun yoksa null, varsa kullanıcıya gösterilecek metin. */
export function validateDocument(mime: string, size: number): string | null {
  if (!Object.hasOwn(EXTENSIONS, mime)) return "Yalnızca PDF, PNG, JPEG veya WebP dosyası yükleyebilirsiniz.";
  if (!Number.isInteger(size) || size <= 0) return "Dosya boş. Başka bir dosya seçin.";
  if (size > MAX_DOCUMENT_BYTES) return "Dosya 10 MB sınırını aşıyor. Daha küçük bir dosya seçin.";
  return null;
}

export function newDocumentPath(orderId: string, mime: string): string {
  return `${orderId}/${crypto.randomUUID()}.${EXTENSIONS[mime]}`;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const isUuid = (value: string) => new RegExp(`^${UUID}$`, "i").test(value);

export function isDocumentPath(orderId: string, mime: string, path: string): boolean {
  if (!isUuid(orderId) || !Object.hasOwn(EXTENSIONS, mime)) return false;
  return new RegExp(`^${orderId}/${UUID}\\.${EXTENSIONS[mime]}$`, "i").test(path);
}

// --- Depolama. Google Drive eklenecekse yalnızca bu bölüm değişir. ---

const BUCKET = "order-documents";

export function documentStorage(client: Pick<SupabaseClient, "storage">) {
  const bucket = () => client.storage.from(BUCKET);
  return {
    upload: (path: string, file: Blob, mime: string) => bucket().upload(path, file, { contentType: mime, upsert: false }),
    /** Yalnızca kaydı oluşmamış dosya silinebilir (Storage politikası). */
    remove: (path: string) => bucket().remove([path]),
    info: (path: string) => bucket().info(path),
    signedUrl: (path: string, seconds: number) => bucket().createSignedUrl(path, seconds),
  };
}
