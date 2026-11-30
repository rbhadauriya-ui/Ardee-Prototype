import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import { getSite } from "@/config/sites";
import { buildInventory, storeName, type Bunk, type FuelMove, type InventoryData, type Part, type PartCategory, type PartMove } from "@/data/inventory";
import { useDemo } from "./demo";

/*
 * Stock edits made during the demo, kept in their own stores so the shared
 * demo store stays as it is, and cleared whenever the demo data is reset.
 *
 * Two "books" share one shape (catalogue + categories + movements):
 * - maintenance: Workshop Stores (vehicle spares), plus the fuel stores' settings
 * - operations: Inventory (plant and site supplies)
 * Pages read through useInventory() (maintenance + fuel) and useOpsInventory().
 */

export type BunkPatch = Partial<Pick<Bunk, "capacityL" | "reorderPct" | "storage" | "barrelL">>;

export interface InventoryOverlay {
  addedCategories: PartCategory[];
  categoryNames: Record<string, string>;
  deletedCategories: string[];
  addedParts: Part[];
  partEdits: Record<string, Partial<Part>>;
  deletedParts: string[];
  liveMoves: PartMove[];
  bunkEdits: Record<string, BunkPatch>;
  /** Fuel deliveries logged during the demo (Receive fuel on Bunk stock). */
  liveFuelMoves: FuelMove[];
}

const EMPTY: InventoryOverlay = {
  addedCategories: [],
  categoryNames: {},
  deletedCategories: [],
  addedParts: [],
  partEdits: {},
  deletedParts: [],
  liveMoves: [],
  bunkEdits: {},
  liveFuelMoves: [],
};

export interface InventoryEditsState extends InventoryOverlay {
  addCategory: (c: PartCategory) => void;
  renameCategory: (id: string, name: string) => void;
  /** Delete a category; its items move to `moveTo` first (if any). */
  deleteCategory: (id: string, moveTo?: string) => void;
  addPart: (p: Part) => void;
  editPart: (id: string, patch: Partial<Part>) => void;
  /** Hidden from the catalogue; kept for labelling its old movements. */
  deletePart: (id: string) => void;
  addMove: (m: PartMove) => void;
  editBunk: (id: string, patch: BunkPatch) => void;
  /** Log a fuel delivery (tanker or barrels) into a store. */
  addFuelMove: (m: FuelMove) => void;
  reset: () => void;
}

type Dataset = ReturnType<typeof useDemo.getState>["dataset"];

/** Generated inventory for a dataset, built once per dataset. */
const cache = new WeakMap<object, InventoryData>();
export function inventoryFor(ds: Dataset): InventoryData {
  let inv = cache.get(ds);
  if (!inv) {
    inv = buildInventory(ds.master.vehicles, ds.trips, ds.fuel, new Date(ds.generatedAt), ds.master.people);
    cache.set(ds, inv);
  }
  return inv;
}

function makeEditsStore(persistName: string, baseItems: (inv: InventoryData) => readonly Part[]) {
  const store = create<InventoryEditsState>()(
    persist(
      (set, get) => ({
        ...EMPTY,
        addCategory: (c) => set((s) => ({ addedCategories: [...s.addedCategories, c] })),
        renameCategory: (id, name) => set((s) => ({ categoryNames: { ...s.categoryNames, [id]: name } })),
        deleteCategory: (id, moveTo) => {
          if (moveTo) {
            const parts = mergeParts(baseItems(inventoryFor(useDemo.getState().dataset)), get().addedParts, get().partEdits, get().deletedParts);
            const partEdits = { ...get().partEdits };
            for (const p of parts) if (p.categoryId === id && !get().addedParts.some((a) => a.id === p.id)) partEdits[p.id] = { ...partEdits[p.id], categoryId: moveTo };
            const addedParts = get().addedParts.map((p) => (p.categoryId === id ? { ...p, categoryId: moveTo } : p));
            set({ partEdits, addedParts });
          }
          set((s) =>
            s.addedCategories.some((c) => c.id === id)
              ? { addedCategories: s.addedCategories.filter((c) => c.id !== id) }
              : { deletedCategories: s.deletedCategories.includes(id) ? s.deletedCategories : [...s.deletedCategories, id] },
          );
        },
        addPart: (p) => set((s) => ({ addedParts: [...s.addedParts, p] })),
        editPart: (id, patch) =>
          set((s) =>
            s.addedParts.some((p) => p.id === id)
              ? { addedParts: s.addedParts.map((p) => (p.id === id ? { ...p, ...patch } : p)) }
              : { partEdits: { ...s.partEdits, [id]: { ...s.partEdits[id], ...patch } } },
          ),
        deletePart: (id) => set((s) => ({ deletedParts: s.deletedParts.includes(id) ? s.deletedParts : [...s.deletedParts, id] })),
        addMove: (m) => set((s) => ({ liveMoves: [...s.liveMoves, { ...m, live: true }] })),
        editBunk: (id, patch) => set((s) => ({ bunkEdits: { ...s.bunkEdits, [id]: { ...s.bunkEdits[id], ...patch } } })),
        addFuelMove: (m) => set((s) => ({ liveFuelMoves: [...s.liveFuelMoves, m] })),
        reset: () => set(EMPTY),
      }),
      {
        name: persistName,
        version: 1,
        storage: createJSONStorage(() => localStorage),
        partialize: (s): InventoryOverlay => ({
          addedCategories: s.addedCategories,
          categoryNames: s.categoryNames,
          deletedCategories: s.deletedCategories,
          addedParts: s.addedParts,
          partEdits: s.partEdits,
          deletedParts: s.deletedParts,
          liveMoves: s.liveMoves,
          bunkEdits: s.bunkEdits,
          liveFuelMoves: s.liveFuelMoves,
        }),
        merge: (persisted, current) => ({ ...current, ...(persisted as Partial<InventoryOverlay>), liveFuelMoves: (persisted as Partial<InventoryOverlay>)?.liveFuelMoves ?? [] }),
      },
    ),
  );
  // Reset demo data makes a new dataset: undo these edits too.
  useDemo.subscribe((s, prev) => {
    if (s.dataset !== prev.dataset) store.getState().reset();
  });
  return store;
}

/** Workshop Stores (maintenance spares) and the fuel stores' settings. */
export const useInventoryEdits = makeEditsStore("ardee-prototype-inventory", (inv) => inv.parts);
/** Inventory (operations: plant and site supplies). */
export const useOpsEdits = makeEditsStore("ardee-prototype-ops-inventory", (inv) => inv.opsItems);

// ------------------------------------------------------------- merging --

export function mergeParts(base: readonly Part[], added: readonly Part[], edits: Readonly<Record<string, Partial<Part>>>, deleted: readonly string[]): Part[] {
  const gone = new Set(deleted);
  return [...base, ...added].filter((p) => !gone.has(p.id)).map((p) => (edits[p.id] ? { ...p, ...edits[p.id] } : p));
}

export function mergeCategories(base: readonly PartCategory[], added: readonly PartCategory[], names: Readonly<Record<string, string>>, deleted: readonly string[]): PartCategory[] {
  const gone = new Set(deleted);
  return [...base, ...added].filter((c) => !gone.has(c.id)).map((c) => (names[c.id] ? { ...c, name: names[c.id] } : c));
}

/** One stock book: catalogue, categories and movements with the demo's edits applied. */
export interface StockBook {
  categories: PartCategory[];
  parts: Part[];
  /** Every item ever known (deleted ones included), for labelling old movements. */
  allParts: Map<string, Part>;
  openingParts: Record<string, number>;
  partMoves: PartMove[];
}

export interface InventoryView extends InventoryData, StockBook {}

function memoLast<A extends readonly unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let lastArgs: A | undefined;
  let last: R;
  return (...args: A) => {
    if (lastArgs && lastArgs.length === args.length && lastArgs.every((x, i) => x === args[i])) return last;
    lastArgs = args;
    last = fn(...args);
    return last;
  };
}

function bookOf(categories: readonly PartCategory[], items: readonly Part[], opening: Record<string, number>, moves: readonly PartMove[], o: InventoryOverlay): StockBook {
  const allParts = new Map([...items, ...o.addedParts].map((p) => [p.id, o.partEdits[p.id] ? { ...p, ...o.partEdits[p.id] } : p]));
  return {
    categories: mergeCategories(categories, o.addedCategories, o.categoryNames, o.deletedCategories),
    parts: mergeParts(items, o.addedParts, o.partEdits, o.deletedParts),
    allParts,
    openingParts: opening,
    partMoves: [...moves, ...o.liveMoves].sort((a, b) => a.time - b.time),
  };
}

function overlayOf(s: InventoryEditsState): InventoryOverlay {
  return {
    addedCategories: s.addedCategories,
    categoryNames: s.categoryNames,
    deletedCategories: s.deletedCategories,
    addedParts: s.addedParts,
    partEdits: s.partEdits,
    deletedParts: s.deletedParts,
    liveMoves: s.liveMoves,
    bunkEdits: s.bunkEdits,
    liveFuelMoves: s.liveFuelMoves,
  };
}

const mergeMaintenance = memoLast(
  (
    inv: InventoryData,
    addedCategories: PartCategory[],
    categoryNames: Record<string, string>,
    deletedCategories: string[],
    addedParts: Part[],
    partEdits: Record<string, Partial<Part>>,
    deletedParts: string[],
    liveMoves: PartMove[],
    bunkEdits: Record<string, BunkPatch>,
    liveFuelMoves: FuelMove[],
  ): InventoryView => {
    const o = { addedCategories, categoryNames, deletedCategories, addedParts, partEdits, deletedParts, liveMoves, bunkEdits, liveFuelMoves };
    return {
      ...inv,
      fuelMoves: liveFuelMoves.length ? [...inv.fuelMoves, ...liveFuelMoves].sort((a, b) => a.time - b.time) : inv.fuelMoves,
      bunks: inv.bunks.map((b) => {
        const e = bunkEdits[b.id];
        if (!e) return b;
        const merged = { ...b, ...e };
        return { ...merged, name: storeName(getSite(b.siteId).name, merged.storage) };
      }),
      ...bookOf(inv.categories, inv.parts, inv.openingParts, inv.partMoves, o),
    };
  },
);

const mergeOps = memoLast(
  (
    inv: InventoryData,
    addedCategories: PartCategory[],
    categoryNames: Record<string, string>,
    deletedCategories: string[],
    addedParts: Part[],
    partEdits: Record<string, Partial<Part>>,
    deletedParts: string[],
    liveMoves: PartMove[],
  ): StockBook => bookOf(inv.opsCategories, inv.opsItems, inv.openingOps, inv.opsMoves, { addedCategories, categoryNames, deletedCategories, addedParts, partEdits, deletedParts, liveMoves, bunkEdits: {}, liveFuelMoves: [] }),
);

/** Fuel stores and Workshop Stores (maintenance spares), with the demo's edits applied. */
export function useInventory(): InventoryView {
  const ds = useDemo((s) => s.dataset);
  const o = useInventoryEdits(useShallow(overlayOf));
  return mergeMaintenance(inventoryFor(ds), o.addedCategories, o.categoryNames, o.deletedCategories, o.addedParts, o.partEdits, o.deletedParts, o.liveMoves, o.bunkEdits, o.liveFuelMoves);
}

/** Inventory (operations: plant and site supplies), with the demo's edits applied. */
export function useOpsInventory(): StockBook {
  const ds = useDemo((s) => s.dataset);
  const o = useOpsEdits(useShallow(overlayOf));
  return mergeOps(inventoryFor(ds), o.addedCategories, o.categoryNames, o.deletedCategories, o.addedParts, o.partEdits, o.deletedParts, o.liveMoves);
}

/** Next free id like "p-x-0001" / "cat-x-0001" / "o-x-0001", never reusing one ever used. */
export function nextInventoryId(prefix: string, used: Iterable<string>): string {
  let max = 0;
  for (const id of used) if (id.startsWith(`${prefix}-`)) max = Math.max(max, Number(id.slice(prefix.length + 1)) || 0);
  return `${prefix}-${String(max + 1).padStart(4, "0")}`;
}
