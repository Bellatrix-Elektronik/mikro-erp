// Sürecin tek şeridi: dar ekranda dikey, geniş ekranda yatay. Teslim ayrı gösterilir (belge sürecini beklemez).

import { Check, Circle, CircleDot, Minus, RotateCcw, X, type LucideIcon } from "lucide-react";
import { cn } from "cn";
import { formatDateTime, formatDateTimeSeconds, type ProgressStep, type StepState } from "@/lib/orderEvents";

const STATES: Record<StepState, { icon: LucideIcon; label: string; icon_class: string; line: string }> = {
  done: { icon: Check, label: "Tamamlandı", icon_class: "bg-ok-soft text-ok", line: "border-ok" },
  current: { icon: CircleDot, label: "Sırada", icon_class: "bg-accent text-primary", line: "border-primary" },
  todo: { icon: Circle, label: "Bekliyor", icon_class: "text-muted-foreground", line: "border-border" },
  skipped: { icon: Minus, label: "Atlandı", icon_class: "text-muted-foreground", line: "border-border" },
  warn: { icon: RotateCcw, label: "Düzeltme bekliyor", icon_class: "bg-warn-soft text-warn", line: "border-warn" },
  bad: { icon: X, label: "Reddedildi", icon_class: "bg-bad-soft text-bad", line: "border-bad" },
  stopped: { icon: X, label: "İptal edildi", icon_class: "bg-neutral-soft text-neutral-tone", line: "border-border" },
};

function Step({ step }: { step: ProgressStep }) {
  const state = STATES[step.state];
  const Icon = state.icon;
  const muted = step.state === "todo" || step.state === "skipped";
  return (
    <li
      aria-current={step.state === "current" ? "step" : undefined}
      className={cn("flex min-w-0 gap-2 border-l-2 py-1.5 pl-3 lg:flex-1 lg:flex-col lg:border-t-2 lg:border-l-0 lg:pt-2 lg:pr-2 lg:pl-0", state.line)}
    >
      <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full", state.icon_class)}>
        <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
      </span>
      <div className="min-w-0 break-words">
        <p className={cn("font-medium", muted && "font-normal text-muted-foreground")}>
          {step.label}
          <span className="sr-only">: {state.label}</span>
        </p>
        {step.state === "current" && <p className="text-xs text-primary">Sırada</p>}
        {step.note && <p className="text-xs text-muted-foreground">{step.note}</p>}
        {step.person && <p className="text-xs">{step.person}</p>}
        {step.at && (
          <time className="block text-xs text-muted-foreground tabular-nums" dateTime={step.at} title={formatDateTimeSeconds(step.at)}>
            {formatDateTime(step.at)}
          </time>
        )}
      </div>
    </li>
  );
}

export function OrderProgress({ steps }: { steps: ProgressStep[] }) {
  const main = steps.filter((s) => s.key !== "delivery");
  const delivery = steps.find((s) => s.key === "delivery");
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:gap-4">
      <ol aria-label="Sipariş süreci" className="flex min-w-0 flex-col lg:flex-[7] lg:flex-row">
        {main.map((s) => (
          <Step key={s.key} step={s} />
        ))}
      </ol>
      {delivery && (
        <div className="border-t border-dashed pt-3 lg:flex lg:flex-1 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
          <ol aria-label="Bağımsız adım" className="flex flex-col lg:flex-1">
            <Step step={delivery} />
          </ol>
        </div>
      )}
    </div>
  );
}
