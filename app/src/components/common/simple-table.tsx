import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  className?: string;
  /** Right-align numbers. */
  numeric?: boolean;
}

/**
 * A plain table: shows `pageSize` rows and a "Show more" button. Rows are
 * clickable when `onRowClick` is given. Sorting and filtering happen before.
 */
export function SimpleTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  empty = "Nothing here for these filters.",
  pageSize = 50,
  selectedKey,
  dense,
}: {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  pageSize?: number;
  selectedKey?: string;
  dense?: boolean;
}) {
  const [shown, setShown] = useState(pageSize);
  const visible = rows.slice(0, shown);
  return (
    <div className="bg-card overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-muted/50">
            {columns.map((c) => (
              <TableHead key={c.key} className={cn("text-xs", c.numeric && "text-right", c.className)}>
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length} className="text-muted-foreground py-10 text-center text-sm">
                {empty}
              </TableCell>
            </TableRow>
          ) : (
            visible.map((r, i) => {
              const k = rowKey(r, i);
              return (
                <TableRow
                  key={k}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cn(onRowClick && "cursor-pointer", selectedKey === k && "bg-accent")}
                >
                  {columns.map((c) => (
                    <TableCell key={c.key} className={cn(dense ? "py-1.5" : "py-2", c.numeric && "text-right tabular-nums", c.className)}>
                      {c.cell(r)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
      {rows.length > shown && (
        <div className="text-muted-foreground flex items-center justify-between border-t px-4 py-2 text-xs">
          <span>
            Showing {shown.toLocaleString("en-IN")} of {rows.length.toLocaleString("en-IN")}
          </span>
          <Button variant="outline" size="sm" onClick={() => setShown((n) => n + pageSize)}>
            Show {Math.min(pageSize, rows.length - shown)} more
          </Button>
        </div>
      )}
    </div>
  );
}
