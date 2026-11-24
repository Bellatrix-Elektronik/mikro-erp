"use client";

import { useActionState, useState } from "react";
import { LogIn, UserPlus } from "lucide-react";
import { signIn, signUp, type AuthFormState } from "@/app/actions/authActions";

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500";
const labelClass = "block text-xs font-medium text-zinc-700 mb-1";
const buttonClass =
  "inline-flex w-full items-center justify-center gap-2 rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60";

function FormFeedback({ state }: { state: AuthFormState }) {
  if (state.error) {
    return <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{state.error}</p>;
  }
  if (state.message) {
    return (
      <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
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
      <div className="flex border-b border-zinc-200 text-sm">
        {(["login", "register"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-3 pb-2 font-medium ${
              tab === key ? "border-zinc-900 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-700"
            }`}
          >
            {key === "login" ? "Giriş" : "Üyelik Başvurusu"}
          </button>
        ))}
      </div>

      {tab === "login" ? (
        <form action={loginAction} className="space-y-3">
          <div>
            <label htmlFor="login-email" className={labelClass}>E-posta</label>
            <input id="login-email" name="email" type="email" autoComplete="email" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="login-password" className={labelClass}>Parola</label>
            <input id="login-password" name="password" type="password" autoComplete="current-password" required className={inputClass} />
          </div>
          <FormFeedback state={loginState} />
          <button type="submit" disabled={loginPending} className={buttonClass}>
            <LogIn className="h-4 w-4" strokeWidth={1.75} />
            {loginPending ? "Giriş yapılıyor..." : "Giriş Yap"}
          </button>
        </form>
      ) : (
        <form action={registerAction} className="space-y-3">
          <div>
            <label htmlFor="reg-name" className={labelClass}>Ad Soyad</label>
            <input id="reg-name" name="full_name" autoComplete="name" required minLength={2} maxLength={120} className={inputClass} />
          </div>
          <div>
            <label htmlFor="reg-email" className={labelClass}>E-posta</label>
            <input id="reg-email" name="email" type="email" autoComplete="email" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="reg-password" className={labelClass}>Parola (en az 8 karakter)</label>
            <input id="reg-password" name="password" type="password" autoComplete="new-password" required minLength={8} className={inputClass} />
          </div>
          <div>
            <label htmlFor="reg-unit" className={labelClass}>Başvurulan Birim</label>
            <select id="reg-unit" name="unit" required defaultValue="" className={inputClass}>
              <option value="" disabled>Seçiniz</option>
              <option value="electronics">Elektronik (Mühendis)</option>
              <option value="mechanics">Mekanik (Mühendis)</option>
              <option value="finance">Finans</option>
            </select>
          </div>
          <div>
            <label htmlFor="reg-note" className={labelClass}>Başvuru Notu</label>
            <textarea id="reg-note" name="application_note" rows={3} maxLength={1000} className={inputClass} />
          </div>
          <FormFeedback state={registerState} />
          <button type="submit" disabled={registerPending} className={buttonClass}>
            <UserPlus className="h-4 w-4" strokeWidth={1.75} />
            {registerPending ? "Gönderiliyor..." : "Başvuruyu Gönder"}
          </button>
        </form>
      )}
    </div>
  );
}
