import type { ReactNode } from "react";
import { cn } from "cn";
import { Label } from "@/components/ui/label";

/** Etiket + form kontrolü dikey yerleşimi. `htmlFor`, kontrolün `id`'si ile eşleşmelidir. */
export function FormField({
  label,
  htmlFor,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

/** Server Action hatası için ortak uyarı kutusu. */
export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md border border-red-400/35 bg-red-400/10 px-3 py-2 text-sm text-red-300">
      {message}
    </p>
  );
}
