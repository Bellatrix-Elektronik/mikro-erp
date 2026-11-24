"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * shadcn Dialog üzerine ince sarmalayıcı. Çağıran taraf modalı koşullu render eder;
 * Escape, arka plana tıklama ve kapat düğmesi onClose'u tetikler. Odak tuzağı Radix'ten gelir.
 */
export function Modal({ title, onClose, children }: ModalProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
