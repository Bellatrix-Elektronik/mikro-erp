"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type ModalSize = "md" | "lg" | "xl";
const WIDTH: Record<ModalSize, string> = { md: "sm:max-w-md", lg: "sm:max-w-2xl", xl: "sm:max-w-5xl" };

interface ModalProps {
  title: string;
  /** md: kısa form, lg: geniş form, xl: tablo içeren form */
  size?: ModalSize;
  onClose: () => void;
  children: ReactNode;
}

/**
 * shadcn Dialog üzerine ince sarmalayıcı. Çağıran taraf modalı koşullu render eder;
 * Escape, arka plana tıklama ve kapat düğmesi onClose'u tetikler. Odak tuzağı Radix'ten gelir.
 */
export function Modal({ title, size = "md", onClose, children }: ModalProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={`max-h-[calc(100dvh-2rem)] overflow-y-auto ${WIDTH[size]}`} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
