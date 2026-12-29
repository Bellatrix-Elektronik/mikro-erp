"use client";

// Belge süreci: sabit sıralı üç adımlı kontrol listesi, yükleme ve dosya açma.

import { useState, useTransition } from "react";
import { Check, Circle, FileText, LoaderCircle, Upload } from "lucide-react";
import { cn } from "cn";
import { getDocumentUrl, markInvoiceReceived, registerDocument } from "@/app/actions/documentActions";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-field";
import {
  DOCUMENT_ACCEPT,
  documentStorage,
  newDocumentPath,
  resolveMime,
  validateDocument,
} from "@/lib/orderDocuments";
import { formatDateTime, formatDateTimeSeconds, type ProgressStep } from "@/lib/orderEvents";
import type { OrderPermissions } from "@/lib/orderPermissions";
import { createClient } from "@/lib/supabase/client";
import type { DocumentKind } from "@/lib/supabase/database.types";

export interface DocumentView {
  id: string;
  kind: DocumentKind;
  fileName: string;
  uploadedBy: string | null;
  uploadedAt: string;
}

type DocPermissions = Pick<OrderPermissions, "markInvoiceReceived" | "uploadInvoice" | "uploadReceipt" | "openDocuments">;

function When({ at, person }: { at: string; person: string | null }) {
  return (
    <p className="text-xs text-muted-foreground">
      {person && `${person}, `}
      <time dateTime={at} title={formatDateTimeSeconds(at)} className="tabular-nums">
        {formatDateTime(at)}
      </time>
    </p>
  );
}

function FileRow({ doc, canOpen }: { doc: DocumentView; canOpen: boolean }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function open() {
    setError(undefined);
    // Pencere tıklama anında açılır; bekledikten sonra açılırsa tarayıcı engeller.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    startTransition(async () => {
      try {
        const result = await getDocumentUrl(doc.id);
        if (!result.ok || !result.url) {
          tab?.close();
          return setError(result.error ?? "Dosya açılamadı.");
        }
        if (tab) tab.location.replace(result.url);
        else setError("Tarayıcı yeni sekmeyi engelledi. Açılır pencerelere izin verip tekrar deneyin.");
      } catch {
        tab?.close();
        setError("Dosya açılamadı. Bağlantınızı kontrol edip tekrar deneyin.");
      }
    });
  }

  return (
    <li className="flex items-start gap-2">
      <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      <div className="min-w-0 flex-1">
        {canOpen ? (
          <button type="button" onClick={open} disabled={pending} className="text-left break-all text-primary underline-offset-4 hover:underline">
            {doc.fileName}
          </button>
        ) : (
          <p className="break-all">{doc.fileName}</p>
        )}
        <When at={doc.uploadedAt} person={doc.uploadedBy} />
        <FormError message={error} />
      </div>
    </li>
  );
}

function UploadZone({ orderId, kind, label }: { orderId: string; kind: DocumentKind; label: string }) {
  const [phase, setPhase] = useState<string>();
  const [error, setError] = useState<string>();
  const [over, setOver] = useState(false);
  const busy = phase !== undefined;

  async function uploadOne(file: File): Promise<string | null> {
    const mime = resolveMime(file);
    const invalid = validateDocument(mime, file.size);
    if (invalid) return invalid;

    const storage = documentStorage(createClient());
    const path = newDocumentPath(orderId, mime);
    setPhase(`${file.name} yükleniyor…`);
    const uploaded = await storage.upload(path, file, mime);
    if (uploaded.error) return "Dosya yüklenemedi. Yetkinizi ve bağlantınızı kontrol edip tekrar deneyin.";

    setPhase("Belge kaydediliyor…");
    let failure: string | null = null;
    try {
      const result = await registerDocument(orderId, kind, path, file.name, mime, file.size);
      if (!result.ok) failure = result.error ?? "Belge kaydedilemedi.";
    } catch {
      failure = "Belge kaydedilemedi. Sayfayı yenileyip kontrol edin.";
    }
    // Kayıt oluştuysa depo politikası silmeye zaten izin vermez.
    if (failure) await storage.remove(path);
    return failure;
  }

  async function upload(files: File[]) {
    if (busy || files.length === 0) return;
    setError(undefined);
    setPhase("Hazırlanıyor…");
    try {
      for (const file of files) {
        const failure = await uploadOne(file);
        if (failure) {
          setError(`${file.name}: ${failure}`);
          break;
        }
      }
    } catch {
      setError("Dosya yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.");
    } finally {
      setPhase(undefined);
    }
  }

  return (
    <div className="mt-2 grid gap-1">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void upload([...e.dataTransfer.files]);
        }}
        className={cn(
          "flex cursor-pointer flex-wrap items-center gap-2 rounded-lg border border-dashed border-input px-3 py-2.5 hover:bg-muted has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
          over && "border-primary bg-accent",
          busy && "pointer-events-none",
        )}
      >
        {busy ? (
          <LoaderCircle className="size-4 animate-spin text-primary" strokeWidth={1.75} aria-hidden />
        ) : (
          <Upload className="size-4 text-primary" strokeWidth={1.75} aria-hidden />
        )}
        <span className="min-w-0 font-medium break-all" role="status">
          {phase ?? label}
        </span>
        {!busy && <span className="text-xs text-muted-foreground">Sürükleyin veya seçin. PDF, PNG, JPEG, WebP; en fazla 10 MB.</span>}
        <input
          type="file"
          accept={DOCUMENT_ACCEPT}
          multiple
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void upload(files);
          }}
        />
      </label>
      <p className="text-xs text-muted-foreground">Kaydedilen belge silinemez.</p>
      <FormError message={error} />
    </div>
  );
}

function InvoiceReceivedButton({ orderId }: { orderId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-2 grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {confirming ? (
          <>
            <span className="text-xs text-muted-foreground">Bu adım geri alınamaz.</span>
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setError(undefined);
                  try {
                    const result = await markInvoiceReceived(orderId);
                    if (!result.ok) setError(result.error);
                  } catch {
                    setError("İşlem yapılamadı. Tekrar deneyin.");
                  }
                })
              }
            >
              {pending ? "Kaydediliyor…" : "Faturayı aldım"}
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirming(false)}>
              Vazgeç
            </Button>
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
            Fatura alındı
          </Button>
        )}
      </div>
      <FormError message={error} />
    </div>
  );
}

export function OrderDocuments({
  orderId,
  steps,
  documents,
  permissions,
}: {
  orderId: string;
  /** Süreç şeridindeki üç belge adımı */
  steps: ProgressStep[];
  documents: DocumentView[];
  permissions: DocPermissions;
}) {
  const invoices = documents.filter((d) => d.kind === "invoice");
  const receipts = documents.filter((d) => d.kind === "receipt");
  const rows = [
    { key: "invoice_received", title: "Fatura alındı", missing: "Fatura henüz alınmadı.", files: null },
    { key: "invoice_uploaded", title: "Fatura yüklendi", missing: "Fatura dosyası eksik.", files: invoices },
    { key: "receipt_uploaded", title: "Dekont yüklendi", missing: "Dekont eksik.", files: receipts },
  ] as const;

  return (
    <ol className="grid gap-4">
      {rows.map((row, index) => {
        const step = steps.find((s) => s.key === row.key);
        const done = step?.state === "done";
        const Icon = done ? Check : Circle;
        return (
          <li key={row.key} className="flex gap-3">
            <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full", done ? "bg-ok-soft text-ok" : "text-muted-foreground")}>
              <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {index + 1}. {row.title}
              </p>
              {done && step.at ? <When at={step.at} person={step.person} /> : <p className="text-xs text-muted-foreground">{row.missing}</p>}
              {row.files && row.files.length > 0 && (
                <ul className="mt-2 grid gap-2">
                  {row.files.map((doc) => (
                    <FileRow key={doc.id} doc={doc} canOpen={permissions.openDocuments} />
                  ))}
                </ul>
              )}
              {row.key === "invoice_received" && permissions.markInvoiceReceived && <InvoiceReceivedButton orderId={orderId} />}
              {row.key === "invoice_uploaded" && permissions.uploadInvoice && (
                <UploadZone orderId={orderId} kind="invoice" label={invoices.length ? "Ek fatura yükle" : "Fatura yükle"} />
              )}
              {row.key === "receipt_uploaded" && permissions.uploadReceipt && (
                <UploadZone orderId={orderId} kind="receipt" label={receipts.length ? "Ek dekont yükle" : "Dekont yükle"} />
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
