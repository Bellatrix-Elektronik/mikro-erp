// Aylık gelen ve giden: tablo içinde CSS çubukları. Değerler yazılı olduğundan üzerine gelmek gerekmez.

import { monthLabel, type MonthBucket } from "@/lib/budget";
import { formatTRY } from "@/lib/money";

export function MonthlyBars({ months }: { months: MonthBucket[] }) {
  const max = Math.max(1, ...months.flatMap((m) => [m.inCents, m.outCents]));

  const cell = (cents: number, color: string) => (
    <td className="w-2/5 py-1.5 pl-3 align-top">
      <div className="text-xs tabular-nums whitespace-nowrap">{formatTRY(cents)}</div>
      <div aria-hidden className="mt-1 h-1.5">
        <div
          className={`h-full rounded-sm [print-color-adjust:exact] ${color}`}
          style={{ width: cents > 0 ? `max(2px, ${(cents / max) * 100}%)` : 0 }}
        />
      </div>
    </td>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <caption className="sr-only">Aylara göre gelen ve giden para</caption>
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="font-medium">
              Ay
            </th>
            <th scope="col" className="pl-3 font-medium">
              Gelen
            </th>
            <th scope="col" className="pl-3 font-medium">
              Giden
            </th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.key}>
              <th scope="row" className="py-1.5 text-left align-top text-xs font-normal">
                {monthLabel(m.key)}
              </th>
              {cell(m.inCents, "bg-primary")}
              {cell(m.outCents, "bg-muted-foreground")}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
