// Sayfa iskeleti: her sayfa PageHeader ile başlar, içerik Panel'lerde durur. Sunucu bileşenlerinde de kullanılabilir.

import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "cn";
import type { Tone } from "@/lib/roles";

const TONE_TEXT: Record<Tone, string> = { neutral: "text-neutral-tone", info: "text-info", ok: "text-ok", warn: "text-warn", bad: "text-bad" };
const TONE_SOFT: Record<Tone, string> = {
  neutral: "bg-neutral-soft text-neutral-tone",
  info: "bg-info-soft text-info",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
};

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1>{title}</h1>
        {description && <div className="mt-0.5 text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
    </div>
  );
}

/** flush: gövde boşluksuz (tablo ve satır listeleri için). */
export function Panel({
  title,
  description,
  actions,
  flush = false,
  className,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-card break-inside-avoid", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2.5">
          <div className="min-w-0">
            {title && <h2>{title}</h2>}
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
        </header>
      )}
      <div className={flush ? undefined : "p-4"}>{children}</div>
    </section>
  );
}

/** Yan yana sayılar: tek panel içinde bölmelerle; ayrı kartlar kullanılmaz. */
export function StatRow({ children }: { children: ReactNode }) {
  return (
    <dl className="mb-5 grid grid-cols-2 overflow-hidden rounded-xl border bg-card sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] [&>div]:border-b [&>div]:border-r [&>div]:-mb-px [&>div]:-mr-px">
      {children}
    </dl>
  );
}

export function Stat({ label, value, hint, tone }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 text-lg font-semibold tabular-nums", tone && TONE_TEXT[tone])}>{value}</dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

export function ToneBadge({ tone, className, children }: { tone: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", TONE_SOFT[tone], className)}>
      {children}
    </span>
  );
}

export function Notice({ tone, actions, children }: { tone: Tone; actions?: ReactNode; children: ReactNode }) {
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cn("flex flex-wrap items-center justify-between gap-3 rounded-lg px-3 py-2", TONE_SOFT[tone])}>
      <div>{children}</div>
      {actions}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="font-medium">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-md text-muted-foreground">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** Adres değiştiren sekmeler (alt sayfalar). */
export function LinkTabs({ items, active }: { items: { href: string; label: string; count?: number }[]; active: string }) {
  return (
    <nav className="mb-5 flex flex-wrap gap-x-1 border-b print:hidden">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === active ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent px-3 py-2 whitespace-nowrap text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:font-medium aria-[current=page]:text-foreground"
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-secondary", className)} />;
}

/** loading.tsx dosyaları için: sayfa başlığı + tablo iskeleti. */
export function PageSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Yükleniyor">
      <Skeleton className="mb-2 h-6 w-48" />
      <Skeleton className="mb-6 h-4 w-72" />
      <div className="space-y-px overflow-hidden rounded-xl border bg-card p-4">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="my-3 h-5 w-full" />
        ))}
      </div>
    </div>
  );
}
