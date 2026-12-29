"use client";

import { useActionState } from "react";
import { changePassword, setRecoveredPassword, type AccountFormState } from "@/app/actions/accountActions";
import { FormFeedback } from "@/components/auth/FormFeedback";
import { Turnstile } from "@/components/auth/Turnstile";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PASSWORD_HINT, PASSWORD_MIN_LENGTH } from "@/lib/password";

/** recovery: sıfırlama bağlantısıyla gelindi, mevcut parola sorulmaz. */
export function PasswordForm({ recovery = false }: { recovery?: boolean }) {
  const [state, action, pending] = useActionState(recovery ? setRecoveredPassword : changePassword, {} as AccountFormState);
  return (
    <form action={action} className="max-w-sm space-y-3">
      {!recovery && (
        <FormField label="Mevcut parola" htmlFor="current-password">
          <Input id="current-password" name="current_password" type="password" autoComplete="current-password" required />
        </FormField>
      )}
      <FormField label={`Yeni parola (${PASSWORD_HINT})`} htmlFor="new-password">
        <Input id="new-password" name="password" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} />
      </FormField>
      <FormField label="Yeni parola (tekrar)" htmlFor="new-password-repeat">
        <Input id="new-password-repeat" name="password_repeat" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} />
      </FormField>
      {!recovery && <Turnstile resetOn={state} />}
      <FormFeedback state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Kaydediliyor…" : "Parolayı kaydet"}
      </Button>
    </form>
  );
}
