"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { signIn, signUp, type AuthFormState } from "@/app/actions/authActions";
import { FormFeedback } from "@/components/auth/FormFeedback";
import { Turnstile } from "@/components/auth/Turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { FormField } from "@/components/ui/form-field";
import { TEAMS, TEAM_LABELS } from "@/lib/roles";
import { PASSWORD_HINT, PASSWORD_MIN_LENGTH } from "@/lib/password";

export function AuthForms({ initialError }: { initialError?: string }) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [loginState, loginAction, loginPending] = useActionState(signIn, { error: initialError } as AuthFormState);
  const [registerState, registerAction, registerPending] = useActionState(signUp, {});

  return (
    <div className="space-y-5">
      <div className="flex border-b border-border text-sm">
        {(["login", "register"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-3 pb-2 font-medium ${
              tab === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {key === "login" ? "Giriş" : "Üyelik başvurusu"}
          </button>
        ))}
      </div>

      {tab === "login" ? (
        <form action={loginAction} className="space-y-3">
          <FormField label="E-posta" htmlFor="login-email">
            <Input id="login-email" name="email" type="email" autoComplete="email" required />
          </FormField>
          <FormField label="Parola" htmlFor="login-password">
            <Input id="login-password" name="password" type="password" autoComplete="current-password" required />
          </FormField>
          <Turnstile resetOn={loginState} />
          <FormFeedback state={loginState} />
          <Button type="submit" disabled={loginPending} className="w-full">
            {loginPending ? "Giriş yapılıyor…" : "Giriş yap"}
          </Button>
          <p className="text-center text-sm">
            <Link href="/login/reset" className="rounded-sm text-muted-foreground underline-offset-4 hover:underline">
              Şifremi unuttum
            </Link>
          </p>
        </form>
      ) : (
        <form action={registerAction} className="space-y-3">
          <FormField label="Ad soyad" htmlFor="reg-name">
            <Input id="reg-name" name="full_name" autoComplete="name" required minLength={2} maxLength={120} />
          </FormField>
          <FormField label="E-posta" htmlFor="reg-email">
            <Input id="reg-email" name="email" type="email" autoComplete="email" required />
          </FormField>
          <FormField label={`Parola (${PASSWORD_HINT})`} htmlFor="reg-password">
            <Input id="reg-password" name="password" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} />
          </FormField>
          <FormField label="Başvurulan birim" htmlFor="reg-unit">
            <NativeSelect id="reg-unit" name="unit" required defaultValue="" className="w-full">
              <NativeSelectOption value="" disabled>
                Seçiniz
              </NativeSelectOption>
              {TEAMS.map((t) => (
                <NativeSelectOption key={t} value={t}>
                  {TEAM_LABELS[t]} ekibi
                </NativeSelectOption>
              ))}
              <NativeSelectOption value="finance">Finans</NativeSelectOption>
            </NativeSelect>
          </FormField>
          <FormField label="Başvuru notu (isteğe bağlı)" htmlFor="reg-note">
            <Textarea id="reg-note" name="application_note" rows={3} maxLength={1000} />
          </FormField>
          <Turnstile resetOn={registerState} />
          <FormFeedback state={registerState} />
          <Button type="submit" disabled={registerPending} className="w-full">
            {registerPending ? "Gönderiliyor…" : "Başvuruyu gönder"}
          </Button>
        </form>
      )}
    </div>
  );
}
