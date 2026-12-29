"use client";

import { useActionState, useState } from "react";
import { verifyCode, type AccountFormState } from "@/app/actions/accountActions";
import { FormFeedback } from "@/components/auth/FormFeedback";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export function VerifyForm({ devices, next }: { devices: { id: string; name: string }[]; next: string | null }) {
  const [state, action, pending] = useActionState(verifyCode, {} as AccountFormState);
  const [device, setDevice] = useState(devices[0]?.id ?? "");
  return (
    <form action={action} className="space-y-3">
      {next && <input type="hidden" name="next" value={next} />}
      {devices.length > 1 ? (
        <FormField label="Cihaz" htmlFor="verify-device">
          <NativeSelect id="verify-device" name="factor_id" className="w-full" value={device} onChange={(e) => setDevice(e.target.value)}>
            {devices.map((d) => (
              <NativeSelectOption key={d.id} value={d.id}>
                {d.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
      ) : (
        <input type="hidden" name="factor_id" value={device} />
      )}
      <FormField label="6 haneli kod" htmlFor="verify-code">
        <Input id="verify-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus />
      </FormField>
      <FormFeedback state={state} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Doğrulanıyor…" : "Doğrula"}
      </Button>
    </form>
  );
}
