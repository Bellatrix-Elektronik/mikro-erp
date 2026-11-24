"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { flexRender, type Column, type RowData, type Table as TanstackTable } from "@tanstack/react-table";
import { cn } from "cn";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Başlık ve hücreye birlikte uygulanan sınıflar (örn. sağa hizalı sayısal sütun). */
    className?: string;
  }
}

/** Tıklanınca artan / azalan / kapalı arasında dönen sütun başlığı. */
export function SortableHeader<TData, TValue>({ column, children }: { column: Column<TData, TValue>; children: ReactNode }) {
  const sorted = column.getIsSorted();
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      className={cn(
        "-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-muted hover:text-foreground",
        sorted ? "text-foreground" : "text-muted-foreground",
      )}
      aria-label={`${typeof children === "string" ? children : "Sütun"} sütununa göre sırala`}
    >
      {children}
      <Icon className={cn("h-3.5 w-3.5", !sorted && "opacity-50")} strokeWidth={1.75} />
    </button>
  );
}

/** TanStack tablo örneğini shadcn Table bileşenleriyle çizer. */
export function DataTable<TData>({ table, emptyMessage }: { table: TanstackTable<TData>; emptyMessage: ReactNode }) {
  const rows = table.getRowModel().rows;

  return (
    <div className="rounded-lg border bg-white">
      <Table>
        <TableHeader className="bg-muted/50">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id} className="hover:bg-transparent">
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn("h-9 px-3 text-xs font-medium text-muted-foreground", header.column.columnDef.meta?.className)}
                >
                  {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={table.getVisibleLeafColumns().length}
                className="px-3 py-10 text-center whitespace-normal text-muted-foreground"
              >
                {emptyMessage}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow key={row.id} className="align-top">
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className={cn("px-3 py-2", cell.column.columnDef.meta?.className)}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
