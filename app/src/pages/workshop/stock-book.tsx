import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useInventory, useInventoryEdits, useOpsEdits, useOpsInventory, type StockBook } from "@/store/inventory";

/*
 * One set of stock screens (stock, movements, catalogue, receive / issue /
 * adjust) serves two books:
 * - maintenance: Workshop Stores, vehicle spares issued to vehicles
 * - operations: Inventory, plant and site supplies issued to departments
 * The screens read the book, its edits store and its wording from here.
 */

export type StockKind = "maintenance" | "operations";

export interface StockBookLabels {
  /** "part" / "item". */
  itemNoun: string;
  /** "parts" / "items". */
  itemPlural: string;
  /** "Part" / "Item". */
  Item: string;
  /** "Parts" / "Items". */
  Items: string;
  catalogueTitle: string;
  /** Who an issue goes to. */
  issueTarget: "vehicle" | "department";
  /** Page name, for CSV headers. */
  bookTitle: string;
  /** CSV file name prefix: "parts-stock" / "ops-stock". */
  csvPrefix: string;
  /** "spares fitted" / "supplies issued". */
  issuedWord: string;
  namePlaceholder: string;
  numberPlaceholder: string;
  categoryPlaceholder: string;
  vendorPlaceholder: string;
}

export interface StockBookContext {
  kind: StockKind;
  book: StockBook;
  /** The book's edits store (same actions for both books). */
  useEdits: typeof useInventoryEdits;
  idPrefixes: { item: string; category: string; liveMove: string };
  labels: StockBookLabels;
}

const LABELS: Record<StockKind, StockBookLabels> = {
  maintenance: {
    itemNoun: "part",
    itemPlural: "parts",
    Item: "Part",
    Items: "Parts",
    catalogueTitle: "Parts catalogue",
    issueTarget: "vehicle",
    bookTitle: "Workshop Stores",
    csvPrefix: "parts",
    issuedWord: "spares fitted",
    namePlaceholder: "Oil filter",
    numberPlaceholder: "FLT-OIL-2",
    categoryPlaceholder: "Suspension",
    vendorPlaceholder: "Sri Sai Auto Spares",
  },
  operations: {
    itemNoun: "item",
    itemPlural: "items",
    Item: "Item",
    Items: "Items",
    catalogueTitle: "Item catalogue",
    issueTarget: "department",
    bookTitle: "Inventory",
    csvPrefix: "ops",
    issuedWord: "supplies issued",
    namePlaceholder: "Safety helmet",
    numberPlaceholder: "PPE-HLM-2",
    categoryPlaceholder: "Electrical supplies",
    vendorPlaceholder: "Shree Industrial Supplies",
  },
};

const PREFIXES: Record<StockKind, StockBookContext["idPrefixes"]> = {
  maintenance: { item: "p-x", category: "cat-x", liveMove: "PL" },
  operations: { item: "o-x", category: "ocat-x", liveMove: "OL" },
};

const Ctx = createContext<StockBookContext | null>(null);

export function StockBookProvider({ kind, children }: { kind: StockKind; children: ReactNode }) {
  // Both hooks always run (rules of hooks); each is memoised and cheap.
  const maintenance = useInventory();
  const operations = useOpsInventory();
  const book: StockBook = kind === "maintenance" ? maintenance : operations;
  const value = useMemo<StockBookContext>(
    () => ({ kind, book, useEdits: kind === "maintenance" ? useInventoryEdits : useOpsEdits, idPrefixes: PREFIXES[kind], labels: LABELS[kind] }),
    [kind, book],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStockBook(): StockBookContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useStockBook() needs a <StockBookProvider> above it");
  return ctx;
}
