"use client";

import { useActionState, useState } from "react";
import { LogIn, UserPlus } from "lucide-react";
import { signIn, signUp, type AuthFormState } from "@/app/actions/authActions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { FormField } from "@/components/ui/form-field";

function FormFeedback({ state }: { state: AuthFormState }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-md border border-red-400/35 bg-red-400/10 px-3 py-2 text-xs text-red-300">
        {state.error}
      </p>
    );
  }
  if (state.message) {
    return (
      <p role="status" className="rounded-md border border-emerald-400/35 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-300">
        {state.message}
      </p>
    );
  }
  return null;
}

export function AuthForms({ initialError }: { initialError?: string }) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [loginState, loginAction, loginPending] = useActionState(signIn, { error: initialError });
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
              tab === key ? "border-signal text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {key === "login" ? "Giriş" : "Üyelik Başvurusu"}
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
          <FormFeedback state={loginState} />
          <Button type="submit" disabled={loginPending} className="w-full">
            <LogIn strokeWidth={1.75} />
            {loginPending ? "Giriş yapılıyor..." : "Giriş Yap"}
          </Button>
        </form>
      ) : (
        <form action={registerAction} className="space-y-3">
          <FormField label="Ad Soyad" htmlFor="reg-name">
            <Input id="reg-name" name="full_name" autoComplete="name" required minLength={2} maxLength={120} />
          </FormField>
          <FormField label="E-posta" htmlFor="reg-email">
            <Input id="reg-email" name="email" type="email" autoComplete="email" required />
          </FormField>
          <FormField label="Parola (en az 8 karakter)" htmlFor="reg-password">
            <Input id="reg-password" name="password" type="password" autoComplete="new-password" required minLength={8} />
          </FormField>
          <FormField label="Başvurulan Birim" htmlFor="reg-unit">
            <NativeSelect id="reg-unit" name="unit" required defaultValue="" className="w-full">
              <NativeSelectOption value="" disabled>
                Seçiniz
              </NativeSelectOption>
              <NativeSelectOption value="electronics">Elektronik (Mühendis)</NativeSelectOption>
              <NativeSelectOption value="mechanics">Mekanik (Mühendis)</NativeSelectOption>
              <NativeSelectOption value="finance">Finans</NativeSelectOption>
            </NativeSelect>
          </FormField>
          <FormField label="Başvuru Notu" htmlFor="reg-note">
            <Textarea id="reg-note" name="application_note" rows={3} maxLength={1000} />
          </FormField>
          <FormFeedback state={registerState} />
          <Button type="submit" disabled={registerPending} className="w-full">
            <UserPlus strokeWidth={1.75} />
            {registerPending ? "Gönderiliyor..." : "Başvuruyu Gönder"}
          </Button>
        </form>
      )}
    </div>
  );
}
