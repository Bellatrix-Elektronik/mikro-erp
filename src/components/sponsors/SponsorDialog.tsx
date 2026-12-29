"use client";

import { saveSponsor } from "@/app/actions/sponsorActions";
import { FormDialog } from "@/components/equipment/FormDialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { SPONSOR_STATUS_LABELS, SPONSOR_STATUS_ORDER } from "@/lib/sponsors";
import type { Sponsor } from "@/lib/supabase/database.types";

export function SponsorDialog({ sponsor, names, onClose }: { sponsor: Sponsor | null; names: Record<string, string>; onClose: () => void }) {
  const people = Object.entries(names).sort((a, b) => a[1].localeCompare(b[1], "tr"));
  return (
    <FormDialog title={sponsor ? "Sponsoru düzenle" : "Sponsor ekle"} action={saveSponsor} submitLabel="Sponsoru kaydet" size="lg" onClose={onClose}>
      <input type="hidden" name="id" value={sponsor?.id ?? ""} />
      <p className="text-xs text-muted-foreground">Para tutarını buraya yazmayın; tutarlar yalnızca bütçe modülünde tutulur.</p>
      <FormField label="Ad" htmlFor="sponsor-name">
        <Input id="sponsor-name" name="name" required minLength={2} maxLength={150} defaultValue={sponsor?.name} />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Durum" htmlFor="sponsor-status">
          <NativeSelect id="sponsor-status" name="status" className="w-full" defaultValue={sponsor?.status ?? "idea"}>
            {SPONSOR_STATUS_ORDER.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {SPONSOR_STATUS_LABELS[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Görüşen kişi" htmlFor="sponsor-owner">
          <NativeSelect id="sponsor-owner" name="owner_id" className="w-full" defaultValue={sponsor?.owner_id ?? ""}>
            <NativeSelectOption value="">Yok</NativeSelectOption>
            {people.map(([id, name]) => (
              <NativeSelectOption key={id} value={id}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
      </div>
      <FormField label="İletişim (isteğe bağlı)" htmlFor="sponsor-contact">
        <Input id="sponsor-contact" name="contact" maxLength={300} aria-describedby="sponsor-contact-hint" defaultValue={sponsor?.contact} />
        <p id="sponsor-contact-hint" className="text-xs text-muted-foreground">
          Yalnızca iş için gerekli bilgiyi yazın.
        </p>
      </FormField>
      <FormField label="Karşılıklı verilen sözler (isteğe bağlı)" htmlFor="sponsor-promise">
        <Textarea id="sponsor-promise" name="promise" rows={3} maxLength={1000} defaultValue={sponsor?.promise} />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <FormField label="Sıradaki adım (isteğe bağlı)" htmlFor="sponsor-step">
          <Input id="sponsor-step" name="next_step" maxLength={300} defaultValue={sponsor?.next_step} />
        </FormField>
        <FormField label="Adımın tarihi" htmlFor="sponsor-next-on">
          <Input id="sponsor-next-on" name="next_on" type="date" defaultValue={sponsor?.next_on ?? ""} />
        </FormField>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="thanked" className="size-4 accent-primary" defaultChecked={sponsor?.thanked} />
          Teşekkür edildi
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="logo_placed" className="size-4 accent-primary" defaultChecked={sponsor?.logo_placed} />
          Logo kondu
        </label>
      </div>
      <FormField label="Not (isteğe bağlı)" htmlFor="sponsor-note">
        <Textarea id="sponsor-note" name="note" rows={4} maxLength={4000} defaultValue={sponsor?.note} />
      </FormField>
    </FormDialog>
  );
}
