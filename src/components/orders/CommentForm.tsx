"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addOrderComment } from "@/app/actions/orderActions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/ui/form-field";

export function CommentForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="grid gap-2 print:hidden"
      onSubmit={(e) => {
        e.preventDefault();
        setError(undefined);
        startTransition(async () => {
          try {
            const result = await addOrderComment(orderId, body);
            if (!result.ok) return setError(result.error ?? "Yorum eklenemedi. Tekrar deneyin.");
            setBody("");
            router.refresh();
          } catch {
            setError("Yorum gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.");
          }
        });
      }}
    >
      <label htmlFor="order-comment" className="font-medium">
        Yorum
      </label>
      <Textarea
        id="order-comment"
        rows={2}
        maxLength={1000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Soru, tedarikçi notu veya kargo bilgisi"
      />
      <FormError message={error} />
      <div className="flex justify-end">
        <Button type="submit" variant="outline" disabled={pending || !body.trim()}>
          {pending ? "Gönderiliyor…" : "Yorum ekle"}
        </Button>
      </div>
    </form>
  );
}
