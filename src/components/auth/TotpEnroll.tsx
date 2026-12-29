"use client";

import { useState, useTransition } from "react";
import { confirmEnrollment, startEnrollment, type Enrollment } from "@/app/actions/accountActions";
import { Button } from "@/components/ui/button";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

/** Yeni doğrulama cihazı: ad ver, QR'ı okut, kodu gir. */
export function TotpEnroll({ defaultName, fromSetup = false }: { defaultName: string; fromSetup?: boolean }) {
  const [name, setName] = useState(defaultName);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  if (!enrollment) {
    return (
      <form
        className="max-w-sm space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(undefined);
          startTransition(async () => {
            const result = await startEnrollment(name);
            if (result.error) setError(result.error);
            else setEnrollment(result);
          });
        }}
      >
        <FormField label="Cihaz adı" htmlFor="totp-name">
          <Input id="totp-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
        </FormField>
        <FormError message={error} />
        <Button type="submit" disabled={pending}>
          {pending ? "Hazırlanıyor…" : "Kurulumu başlat"}
        </Button>
      </form>
    );
  }

  return (
    <form
      className="max-w-sm space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(undefined);
        startTransition(async () => {
          const result = await confirmEnrollment(enrollment.factorId!, code, fromSetup);
          if (result?.error) setError(result.error);
          else if (result?.message) {
            setEnrollment(null);
            setCode("");
          }
        });
      }}
    >
      <p>Telefonunuzdaki doğrulama uygulamasıyla (Google Authenticator, Microsoft Authenticator vb.) kodu okutun.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrollment.qr} alt="Doğrulama uygulaması için QR kodu" width={180} height={180} className="rounded-md bg-white p-2" />
      <p className="text-xs text-muted-foreground">
        Okutamıyorsanız bu kodu elle girin: <code className="break-all text-foreground select-all">{enrollment.secret}</code>
      </p>
      <FormField label="Uygulamadaki 6 haneli kod" htmlFor="totp-code">
        <Input id="totp-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} required />
      </FormField>
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Doğrulanıyor…" : "Doğrula ve ekle"}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setEnrollment(null)}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}
