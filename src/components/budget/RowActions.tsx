"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RowActions({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <span className="inline-flex gap-1 print:hidden">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Düzenle: ${name}`} onClick={onEdit}>
        <Pencil strokeWidth={1.75} />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Sil: ${name}`} onClick={onDelete}>
        <Trash2 strokeWidth={1.75} />
      </Button>
    </span>
  );
}
