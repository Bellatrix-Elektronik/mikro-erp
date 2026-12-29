"use client";

import { useState, useTransition } from "react";
import { removeFactor } from "@/app/actions/accountActions";
import { TotpEnroll } from "@/components/auth/TotpEnroll";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/Modal";

export interface Device {
  id: string;
  name: string;
  added: string;
}

/** required: rol için ikinci adım zorunlu; son cihaz kaldırılamaz. */
export function MfaDevices({ devices, required }: { devices: Device[]; required: boolean }) {
  const [removing, setRemoving] = useState<Device | null>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-4">
      {devices.length === 0 ? (
        <p className="text-muted-foreground">Henüz cihaz eklenmedi. Eklerseniz girişte parolanın yanında telefonunuzdaki kod da istenir.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <div className="truncate font-medium">{d.name}</div>
                <div className="text-xs text-muted-foreground">{d.added} tarihinde eklendi</div>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={required && devices.length === 1}
                aria-label={`${d.name}: cihazı kaldır`}
                onClick={() => {
                  setError(undefined);
                  setRemoving(d);
                }}
              >
                Kaldır
              </Button>
            </li>
          ))}
        </ul>
      )}
      {devices.length === 1 && (
        <p className="text-xs text-muted-foreground">
          Telefonunuzu kaybederseniz giremezsiniz; yedek bir telefon veya tablet eklemeniz önerilir.
          {required && " Rolünüz için ikinci adım zorunlu olduğundan son cihaz kaldırılamaz."}
        </p>
      )}
      <TotpEnroll key={devices.length} defaultName={devices.length === 0 ? "Telefonum" : `Yedek cihaz ${devices.length}`} />

      {removing && (
        <Modal title="Cihazı kaldır" onClose={() => setRemoving(null)}>
          <p>{removing.name} artık girişte kod üretemeyecek.</p>
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await removeFactor(removing.id);
                  if (result.error) setError(result.error);
                  else setRemoving(null);
                })
              }
            >
              {pending ? "Kaldırılıyor…" : "Kaldır"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
