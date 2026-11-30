import { useMemo } from "react";
import { Link } from "react-router";
import { SimpleTable } from "@/components/common/simple-table";
import type { PartMove } from "@/data/inventory";
import { fmtDateTime, fmtNum } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { useInventory } from "@/store/inventory";
import { inRange } from "@/store/selectors";

/** Spares issued to this vehicle in the date range (from Workshop Stores). */
export function PartsIssued({ vehicleId }: { vehicleId: string }) {
  const { range, rangeText } = useFilters();
  const inv = useInventory();
  const rows = useMemo(
    () => inv.partMoves.filter((m) => m.kind === "issue" && m.vehicleId === vehicleId && inRange(m.time, range)).sort((a, b) => b.time - a.time),
    [inv.partMoves, vehicleId, range],
  );
  const cost = (m: PartMove) => m.qty * (inv.allParts.get(m.partId)?.unitCost ?? 0);
  const total = rows.reduce((s, m) => s + cost(m), 0);
  return (
    <section className="bg-card rounded-lg border p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-bold">Parts issued · {rangeText}</h2>
        <span className="text-muted-foreground text-xs">
          {rows.length} issue{rows.length === 1 ? "" : "s"} · ₹{fmtNum(total)}
        </span>
        <Link to="/workshop" className="ml-auto text-xs underline underline-offset-2">
          Workshop Stores
        </Link>
      </div>
      <SimpleTable<PartMove>
        dense
        pageSize={10}
        rows={rows}
        rowKey={(m) => m.id}
        empty="No parts issued to this vehicle in this date range."
        columns={[
          { key: "t", header: "When", cell: (m) => <span className="whitespace-nowrap">{fmtDateTime(m.time)}</span> },
          {
            key: "p",
            header: "Part",
            cell: (m) => {
              const p = inv.allParts.get(m.partId);
              const gone = !inv.parts.some((x) => x.id === m.partId);
              return (
                <span>
                  {p?.name ?? m.partId}
                  {gone && <span className="text-muted-foreground"> (deleted part)</span>}
                  <span className="text-muted-foreground block font-mono text-xs">{p?.partNo}</span>
                </span>
              );
            },
          },
          { key: "q", header: "Qty", numeric: true, cell: (m) => `${fmtNum(m.qty)} ${inv.allParts.get(m.partId)?.unit ?? ""}` },
          { key: "c", header: "Cost", numeric: true, cell: (m) => `₹${fmtNum(cost(m))}` },
          { key: "j", header: "Job card", cell: (m) => <span className="font-mono text-xs">{m.jobCard ?? "–"}</span> },
          { key: "n", header: "Note", cell: (m) => <span className="text-xs">{m.note ?? "–"}</span> },
        ]}
      />
    </section>
  );
}
