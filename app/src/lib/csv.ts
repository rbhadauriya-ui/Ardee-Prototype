import { format } from "date-fns";
import { SAMPLE_DATA_TEXT } from "@/components/layout/sample-banner";

/** CSV exports (requirements 5.10). The first line always says the data is sample data. */

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | undefined | null;
}

function cell(v: string | number | undefined | null): string {
  if (v === undefined || v === null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv<T>(columns: readonly CsvColumn<T>[], rows: readonly T[], meta: readonly string[] = []): string {
  const lines = [
    cell(SAMPLE_DATA_TEXT),
    ...meta.map(cell),
    cell(`Exported ${format(new Date(), "d MMM yyyy, HH:mm")}`),
    "",
    columns.map((c) => cell(c.header)).join(","),
    ...rows.map((r) => columns.map((c) => cell(c.value(r))).join(",")),
  ];
  return lines.join("\r\n");
}

/** Saves the CSV through the browser; a BOM so Excel reads the ₹ and – correctly. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvName(base: string): string {
  return `ardee-${base}-${format(new Date(), "yyyyMMdd-HHmm")}-SAMPLE.csv`;
}
