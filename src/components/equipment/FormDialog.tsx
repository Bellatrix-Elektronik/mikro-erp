"use client";

// Server Action'lı form penceresi (ekipman ve sponsor pencereleri kullanır).

import { startTransition, useActionState, useEffect, type FormEvent, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-field";

type State = { error?: string; ok?: boolean };

export function FormDialog({
  title,
  action,
  submitLabel,
  size,
  onClose,
  children,
}: {
  title: string;
  action: (prev: State, form: FormData) => Promise<State>;
  submitLabel: string;
  size?: "md" | "lg";
  onClose: () => void;
  children: ReactNode;
}) {
  const [state, dispatch, pending] = useActionState(action, {});

  useEffect(() => {
    if (state.ok) onClose();
  }, [state, onClose]);

  // <form action> hata durumunda da alanları sıfırlar; bu yüzden onSubmit kullanılır.
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => dispatch(data));
  }

  return (
    <Modal title={title} size={size} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {children}
        <FormError message={state.error} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Kaydediliyor…" : submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
