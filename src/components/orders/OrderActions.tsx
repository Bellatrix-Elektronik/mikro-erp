"use client";

import { useState, useTransition, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { Ban, Check, Ellipsis, PackageCheck, Pencil, ShoppingCart, Undo2, UserPlus, X, type LucideIcon } from "lucide-react";
import {
  approveOrder,
  assignOrder,
  cancelOrder,
  markDelivered,
  markPurchased,
  rejectOrder,
  requestRevision,
  type ActionResult,
} from "@/app/actions/orderActions";
import { Button } from "@/components/ui/button";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FinanceMember } from "@/lib/data";
import { centsToInput, parseTRYToCents } from "@/lib/money";
import { orderPermissions, type Viewer } from "@/lib/orderPermissions";
import { ROLE_LABELS } from "@/lib/roles";
import type { Order } from "@/lib/supabase/database.types";

const Modal = dynamic(() => import("@/components/ui/Modal").then((m) => m.Modal));

type DialogKind = "revision" | "reject" | "purchase" | "assign" | "cancel";

interface Action {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  run?: () => void;
  destructive?: boolean;
  /** Sayfa düzeninde birincil düğme olmaya uygun */
  main?: boolean;
}

export function OrderActions({
  order,
  viewer,
  financeMembers,
  layout,
}: {
  order: Order;
  viewer: Viewer;
  financeMembers: FinanceMember[];
  layout: "row" | "page";
}) {
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const can = orderPermissions(order, viewer);

  const open = (kind: DialogKind) => {
    setError(null);
    setDialog(kind);
  };
  const run = (task: () => Promise<ActionResult>) => {
    setError(null);
    startTransition(async () => {
      const result = await task();
      if (result.ok) setDialog(null);
      else setError(result.error ?? "İşlem tamamlanamadı.");
    });
  };

  // En ilgili iş önde: satırda yalnızca ilki düğme olarak görünür.
  const actions: Action[] = [];
  const add = (when: boolean, action: Action) => {
    if (when && !actions.some((a) => a.key === action.key)) actions.push(action);
  };
  const edit: Action = { key: "edit", label: "Düzenle", icon: Pencil, href: `/orders/${order.id}/edit` };
  const assign: Action = {
    key: "assign",
    label: order.assigned_to ? "Yeniden ata" : "İş ata",
    icon: UserPlus,
    run: () => open("assign"),
  };
  const documentsPending = can.markInvoiceReceived || can.uploadInvoice || can.uploadReceipt;

  add(can.edit && order.status === "revision", { ...edit, main: true });
  add(can.approve, { key: "approve", label: "Finansa ilet", icon: Check, run: () => run(() => approveOrder(order.id)), main: true });
  add(can.assign && order.status === "approved" && !order.assigned_to, { ...assign, main: true });
  add(can.purchase, { key: "purchase", label: "Satın alındı", icon: ShoppingCart, run: () => open("purchase"), main: true });
  // Belge adımı bekliyorsa birincil düğme ayrıntı sayfasındaki belge işlemidir.
  add(can.deliver, {
    key: "deliver",
    label: "Teslim alındı",
    icon: PackageCheck,
    run: () => run(() => markDelivered(order.id)),
    main: !documentsPending,
  });
  add(can.edit, edit);
  add(can.requestRevision, { key: "revision", label: "Düzeltmeye gönder", icon: Undo2, run: () => open("revision") });
  add(can.assign, assign);
  add(can.reject, { key: "reject", label: "Reddet", icon: X, run: () => open("reject"), destructive: true });
  add(can.cancel, { key: "cancel", label: "İptal et", icon: Ban, run: () => open("cancel"), destructive: true });

  if (actions.length === 0) return null;
  const close = () => setDialog(null);

  const button = (a: Action, variant: "default" | "outline" | "destructive", size: "default" | "sm") => {
    const content = (
      <>
        <a.icon strokeWidth={1.75} /> {a.label}
      </>
    );
    return a.href ? (
      <Button key={a.key} asChild variant={variant} size={size}>
        <Link href={a.href}>{content}</Link>
      </Button>
    ) : (
      <Button key={a.key} type="button" variant={variant} size={size} disabled={pending} onClick={a.run}>
        {content}
      </Button>
    );
  };

  const [first, ...rest] = actions;

  return (
    <div className={`flex flex-col gap-1 print:hidden ${layout === "row" ? "items-end" : "items-start"}`}>
      <div className={`flex items-center gap-1.5 ${layout === "row" ? "justify-end" : "flex-wrap"}`}>
        {layout === "page" ? (
          actions.map((a, i) => button(a, a.destructive ? "destructive" : i === 0 && a.main ? "default" : "outline", "default"))
        ) : (
          <>
            {button(first!, "outline", "sm")}
            {rest.length > 0 && (
              <DropdownMenu.Root modal={false}>
                <DropdownMenu.Trigger asChild>
                  <Button type="button" variant="ghost" size="icon-sm" disabled={pending} aria-label={`${order.item_name}: diğer işlemler`}>
                    <Ellipsis strokeWidth={1.75} />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content align="end" sideOffset={4} className="z-50 min-w-44 rounded-lg border bg-popover p-1 text-popover-foreground">
                    {rest.map((a) => (
                      <MenuItem key={a.key} action={a} />
                    ))}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            )}
          </>
        )}
      </div>
      {error && !dialog && (
        <p role="alert" className="max-w-xs text-xs whitespace-normal text-bad">
          {error}
        </p>
      )}

      {(dialog === "revision" || dialog === "reject") && (
        <Modal title={dialog === "reject" ? "Siparişi reddet" : "Düzeltmeye gönder"} onClose={close}>
          <NoteForm
            order={order}
            label={dialog === "reject" ? "Ret gerekçesi (en az 5 karakter)" : "Neyin düzeltilmesi gerekiyor? (en az 5 karakter)"}
            submitLabel={dialog === "reject" ? "Reddet" : "Düzeltmeye gönder"}
            pending={pending}
            error={error}
            onClose={close}
            onSubmit={(note) => run(() => (dialog === "reject" ? rejectOrder(order.id, note) : requestRevision(order.id, note)))}
          />
        </Modal>
      )}
      {dialog === "purchase" && (
        <Modal title="Satın alındı olarak işaretle" onClose={close}>
          <PurchaseForm order={order} pending={pending} error={error} onClose={close} onSubmit={(total) => run(() => markPurchased(order.id, total))} />
        </Modal>
      )}
      {dialog === "assign" && (
        <Modal title="İş ata" onClose={close}>
          <AssignForm
            order={order}
            members={financeMembers}
            pending={pending}
            error={error}
            onClose={close}
            onSubmit={(userId) => run(() => assignOrder(order.id, userId))}
          />
        </Modal>
      )}
      {dialog === "cancel" && (
        <Modal title="Talebi iptal et" onClose={close}>
          <p className="break-words">
            <span className="font-medium">{order.item_name}</span> talebi iptal edilecek. Geçmişi saklanır, ancak talep yeniden açılamaz.
          </p>
          <FormError message={error ?? undefined} />
          <Footer onClose={close}>
            <Button type="button" variant="destructive" disabled={pending} onClick={() => run(() => cancelOrder(order.id))}>
              Talebi iptal et
            </Button>
          </Footer>
        </Modal>
      )}
    </div>
  );
}

function MenuItem({ action }: { action: Action }) {
  const className = `flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-muted ${
    action.destructive ? "text-bad" : ""
  }`;
  const content = (
    <>
      <action.icon className="size-4" strokeWidth={1.75} /> {action.label}
    </>
  );
  return action.href ? (
    <DropdownMenu.Item asChild className={className}>
      <Link href={action.href}>{content}</Link>
    </DropdownMenu.Item>
  ) : (
    <DropdownMenu.Item className={className} onSelect={action.run}>
      {content}
    </DropdownMenu.Item>
  );
}

function Footer({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={onClose}>
        Vazgeç
      </Button>
      {children}
    </div>
  );
}

interface FormProps<T> {
  order: Order;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (value: T) => void;
}

function NoteForm({ order, label, submitLabel, pending, error, onClose, onSubmit }: FormProps<string> & { label: string; submitLabel: string }) {
  const [note, setNote] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(note);
      }}
    >
      <p className="font-medium break-words">{order.item_name}</p>
      <FormField label={label} htmlFor={`note-${order.id}`}>
        <Textarea id={`note-${order.id}`} required minLength={5} maxLength={1000} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </FormField>
      <FormError message={error ?? undefined} />
      <Footer onClose={onClose}>
        <Button type="submit" disabled={pending || note.trim().length < 5}>
          {submitLabel}
        </Button>
      </Footer>
    </form>
  );
}

function PurchaseForm({ order, pending, error, onClose, onSubmit }: FormProps<string>) {
  const [total, setTotal] = useState(order.total_price_cents === null ? "" : centsToInput(order.total_price_cents));
  const cents = parseTRYToCents(total);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(total);
      }}
    >
      <p className="font-medium break-words">{order.item_name}</p>
      <FormField label="Gerçek toplam tutar (TL)" htmlFor={`total-${order.id}`}>
        <Input id={`total-${order.id}`} inputMode="decimal" required value={total} onChange={(e) => setTotal(e.target.value)} />
      </FormField>
      <p className="text-xs text-muted-foreground">Kargo ve vergi dahil ödenen tutarı yazın. İşaretledikten sonra değiştirilemez.</p>
      {order.unpriced_count > 0 && (
        <p className="text-xs text-warn">{order.unpriced_count} kalemin fiyatı girilmemiş; gösterilen tutar eksik olabilir.</p>
      )}
      <FormError message={error ?? undefined} />
      <Footer onClose={onClose}>
        <Button type="submit" disabled={pending || cents === null || cents <= 0}>
          Satın alındı
        </Button>
      </Footer>
    </form>
  );
}

function AssignForm({ order, members, pending, error, onClose, onSubmit }: FormProps<string | null> & { members: FinanceMember[] }) {
  const [userId, setUserId] = useState(order.assigned_to ?? "");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(userId || null);
      }}
    >
      <p className="font-medium break-words">{order.item_name}</p>
      <FormField label="Sorumlu finans üyesi" htmlFor={`assign-${order.id}`}>
        <NativeSelect id={`assign-${order.id}`} className="w-full" value={userId} onChange={(e) => setUserId(e.target.value)}>
          <NativeSelectOption value="">Atama yok</NativeSelectOption>
          {members.map((m) => (
            <NativeSelectOption key={m.id} value={m.id}>
              {m.full_name} ({ROLE_LABELS[m.role]})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormField>
      <FormError message={error ?? undefined} />
      <Footer onClose={onClose}>
        <Button type="submit" disabled={pending || userId === (order.assigned_to ?? "")}>
          Atamayı kaydet
        </Button>
      </Footer>
    </form>
  );
}
