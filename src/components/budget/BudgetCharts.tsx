"use client";

// Bütçe sayfası grafikleri (Recharts). Tutarlar kuruş cinsinden gelir; yalnızca
// gösterimde TL'ye çevrilir. Departman renkleri sabittir: renk departmanı izler,
// filtre/rol değişse de yeniden boyanmaz.

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { formatTRY } from "@/lib/money";
import { TEAM_COLORS, TEAM_LABELS } from "@/lib/roles";
import type { TeamType } from "@/lib/supabase/database.types";

export interface ChartMonth {
  key: string;
  label: string;
  committed: number;
  byTeam: Record<TeamType, number>;
}

const AXIS_INK = "#9aa3c9"; // muted-foreground
const GRID_INK = "#1f2852"; // kabuk çizgisi
const LINE_INK = "#e6e9f5"; // yıldız beyazı
const LIMIT_INK = "#f5b547"; // kehribar sinyal

const COMPACT = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 });
const axisTRY = (cents: number) => `${COMPACT.format(cents / 100)} ₺`;

const axisProps = {
  tick: { fill: AXIS_INK, fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: number; color?: string }[] }) {
  return (
    <div className="rounded-md border border-border bg-card px-3 py-2 text-xs shadow-sm">
      <div className="mb-1 font-medium text-foreground">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            {r.color && <span className="inline-block h-2 w-2 rounded-sm" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="tabular-nums text-foreground">{formatTRY(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** Aylık taahhüt, departmanlara göre yığılmış sütun. */
export function MonthlyByTeamChart({ months, teams }: { months: ChartMonth[]; teams: TeamType[] }) {
  const data = months.map((m) => ({ label: m.label, ...m.byTeam }));
  const multi = teams.length > 1;

  const renderTooltip = ({ active, label }: TooltipContentProps<ValueType, NameType>) => {
    if (!active || label === undefined) return null;
    const m = months.find((x) => x.label === label);
    if (!m) return null;
    const rows: { label: string; value: number; color?: string }[] = teams.map((t) => ({
      label: TEAM_LABELS[t],
      value: m.byTeam[t],
      color: TEAM_COLORS[t],
    }));
    if (multi) rows.push({ label: "Toplam", value: m.committed });
    return <TooltipBox title={m.label} rows={rows} />;
  };

  return (
    <figure>
      {multi && (
        <figcaption className="mb-2 flex gap-4 text-xs text-muted-foreground">
          {teams.map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: TEAM_COLORS[t] }} />
              {TEAM_LABELS[t]}
            </span>
          ))}
        </figcaption>
      )}
      <div className="h-56" role="img" aria-label="Aylık harcamanın departmanlara göre dağılımı">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke={GRID_INK} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} width={64} tickFormatter={axisTRY} />
            <Tooltip content={renderTooltip} cursor={{ fill: "rgb(255 255 255 / 0.04)" }} isAnimationActive={false} />
            {teams.map((t, i) => (
              <Bar
                key={t}
                dataKey={t}
                stackId="team"
                fill={TEAM_COLORS[t]}
                maxBarSize={24}
                stroke="#11183a"
                strokeWidth={multi ? 2 : 0}
                radius={i === teams.length - 1 ? [4, 4, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <MonthTable months={months} teams={teams} />
    </figure>
  );
}

/** Ay sonu itibarıyla birikimli taahhüt ve sezon limiti çizgisi. */
export function CumulativeChart({ months, limitCents }: { months: ChartMonth[]; limitCents: number }) {
  let running = 0;
  const data = months.map((m) => {
    running += m.committed;
    return { label: m.label, cumulative: running };
  });
  const top = Math.max(limitCents, running);

  const renderTooltip = ({ active, label, payload }: TooltipContentProps<ValueType, NameType>) => {
    if (!active || label === undefined || !payload?.length) return null;
    const value = Number(payload[0]?.value ?? 0);
    return (
      <TooltipBox
        title={String(label)}
        rows={[
          { label: "Birikimli harcama", value, color: LINE_INK },
          { label: "Kalan limit", value: limitCents - value },
        ]}
      />
    );
  };

  return (
    <div className="h-56" role="img" aria-label={`Birikimli harcama ${formatTRY(running)}, sezon limiti ${formatTRY(limitCents)}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID_INK} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...axisProps} width={64} domain={[0, top]} tickFormatter={axisTRY} />
          <ReferenceLine
            y={limitCents}
            stroke={LIMIT_INK}
            strokeWidth={1.5}
            strokeDasharray="6 4"
            label={{ value: "Sezon limiti", position: "insideTopRight", fill: AXIS_INK, fontSize: 11 }}
          />
          <Tooltip content={renderTooltip} cursor={{ stroke: "#3a4580", strokeWidth: 1 }} isAnimationActive={false} />
          <Line
            dataKey="cumulative"
            stroke={LINE_INK}
            strokeWidth={2}
            dot={{ r: 4, fill: LINE_INK, stroke: "#11183a", strokeWidth: 2 }}
            activeDot={{ r: 5, fill: LINE_INK, stroke: "#11183a", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Grafiğin ekran okuyucular için tablo karşılığı. */
function MonthTable({ months, teams }: { months: ChartMonth[]; teams: TeamType[] }) {
  return (
    <table className="sr-only">
      <caption>Aylık harcama tablosu</caption>
      <thead>
        <tr>
          <th>Ay</th>
          {teams.map((t) => (
            <th key={t}>{TEAM_LABELS[t]}</th>
          ))}
          <th>Toplam</th>
        </tr>
      </thead>
      <tbody>
        {months.map((m) => (
          <tr key={m.key}>
            <td>{m.label}</td>
            {teams.map((t) => (
              <td key={t}>{formatTRY(m.byTeam[t])}</td>
            ))}
            <td>{formatTRY(m.committed)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
