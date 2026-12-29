"use client";

import { useActionState } from "react";
import { requestPasswordReset, type AuthFormState } from "@/app/actions/authActions";
import { FormFeedback } from "@/components/auth/FormFeedback";
import { Turnstile } from "@/components/auth/Turnstile";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

export function ResetForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {} as AuthFormState);
  return (
    <form action={action} className="space-y-3">
      <FormField label="E-posta" htmlFor="reset-email">
        <Input id="reset-email" name="email" type="email" autoComplete="email" required />
      </FormField>
      <Turnstile resetOn={state} />
      <FormFeedback state={state} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Gönderiliyor…" : "Sıfırlama bağlantısı gönder"}
      </Button>
    </form>
  );
}
