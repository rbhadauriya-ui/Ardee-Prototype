import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ConfirmDelete } from "@/components/common/confirm-delete";
import { SearchInput } from "@/components/common/filters";
import { SimpleTable } from "@/components/common/simple-table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SITES } from "@/config/sites";
import { partStock, stockKey, type Part, type PartCategory, type PartUnit } from "@/data/inventory";
import type { VehicleCategory } from "@/data/types";
import { nextInventoryId } from "@/store/inventory";
import { useCanEditInventory } from "./access";
import { useStockBook } from "./stock-book";
import { UNITS, VEHICLE_CATEGORIES, fmtQty, fmtRs } from "./stock-data";
import { Field, Pick } from "./stock-dialogs";

/*
 * A stock book's catalogue: items and their categories. Reads and writes the
 * book in useStockBook() (spares for Workshop Stores, supplies for Inventory),
 * so Configuration can embed <CatalogueEditor /> inside a <StockBookProvider>.
 * Editing is Management only; other roles see it read-only. Items are linked
 * to their history by id, so renames keep it, and a deleted item's movements
 * stay, labelled "(deleted part)" / "(deleted item)".
 */

/** The editor in a Sheet, opened by "Manage catalogue" on the stock screen. */
export function CatalogueSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const canEdit = useCanEditInventory();
  const { labels: L } = useStockBook();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-4xl">
        <SheetHeader className="border-b">
          <SheetTitle className="text-lg">{L.catalogueTitle}</SheetTitle>
          <SheetDescription>
            {canEdit ? "Sample data: changes are kept in this browser until Reset demo data." : "Read-only. Management can edit the catalogue."}
          </SheetDescription>
        </SheetHeader>
        <div className="p-4">{open && <CatalogueEditor />}</div>
      </SheetContent>
    </Sheet>
  );
}

export function CatalogueEditor() {
  const { book, labels: L } = useStockBook();
  const { parts, categories } = book;
  return (
    <Tabs defaultValue="parts">
      <TabsList>
        <TabsTrigger value="parts">
          {L.Items} ({parts.length})
        </TabsTrigger>
        <TabsTrigger value="categories">Categories ({categories.length})</TabsTrigger>
      </TabsList>
      <TabsContent value="parts" className="mt-3">
        <PartsSection />
      </TabsContent>
      <TabsContent value="categories" className="mt-3">
        <CategoriesSection />
      </TabsContent>
    </Tabs>
  );
}

// ------------------------------------------------------------------ parts --

/** Stock of every item at every hub, including moves added a moment ago. */
function useStockNow() {
  const { book: inv } = useStockBook();
  return useMemo(() => partStock(inv.openingParts, inv.partMoves, Number.POSITIVE_INFINITY), [inv.openingParts, inv.partMoves]);
}

function PartsSection() {
  const { kind, book: inv, useEdits, labels: L } = useStockBook();
  const ops = kind === "operations";
  const canEdit = useCanEditInventory();
  const deletePart = useEdits((s) => s.deletePart);
  const stock = useStockNow();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Part | "new" | null>(null);
  const [deleting, setDeleting] = useState<Part | null>(null);

  const catName = (id: string) => inv.categories.find((c) => c.id === id)?.name ?? "–";
  const total = (p: Part) => SITES.reduce((s, x) => s + (stock.get(stockKey(p.id, x.id)) ?? 0), 0);
  const needle = q.trim().toLowerCase();
  const rows = inv.parts
    .filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.partNo.toLowerCase().includes(needle) || catName(p.categoryId).toLowerCase().includes(needle))
    .sort((a, b) => catName(a.categoryId).localeCompare(catName(b.categoryId)) || a.name.localeCompare(b.name));

  const askDelete = (p: Part) => {
    const held = SITES.filter((s) => (stock.get(stockKey(p.id, s.id)) ?? 0) !== 0);
    if (held.length) {
      toast.error(`${p.name} still has stock. Move or issue the stock first.`, {
        description: held.map((s) => `${s.name}: ${fmtQty(stock.get(stockKey(p.id, s.id)) ?? 0, p.unit)}`).join(" · "),
      });
      return;
    }
    setDeleting(p);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder={`Search name, ${L.itemNoun} no, category`} />
        {canEdit && (
          <Button size="sm" className="ml-auto" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden /> Add {L.itemNoun}
          </Button>
        )}
      </div>
      <SimpleTable
        dense
        pageSize={100}
        rows={rows}
        rowKey={(p) => p.id}
        empty={`No ${L.itemPlural} match.`}
        columns={[
          {
            key: "name",
            header: L.Item,
            cell: (p) => (
              <div>
                <div className="font-medium">{p.name}</div>
                <div className="text-muted-foreground font-mono text-xs">{p.partNo}</div>
              </div>
            ),
          },
          { key: "cat", header: "Category", cell: (p) => catName(p.categoryId) },
          { key: "unit", header: "Unit", cell: (p) => p.unit },
          { key: "cost", header: "Unit cost", numeric: true, cell: (p) => fmtRs(p.unitCost) },
          ...(ops
            ? []
            : [{ key: "fits", header: "Fits", className: "max-w-[200px] whitespace-normal text-xs", cell: (p: Part) => (p.fits.length === VEHICLE_CATEGORIES.length ? "All types" : p.fits.join(", ") || "–") }]),
          { key: "min", header: "Min", numeric: true, cell: (p) => p.minStock },
          { key: "re", header: "Reorder", numeric: true, cell: (p) => p.reorderQty },
          { key: "stock", header: "Stock (all hubs)", numeric: true, cell: (p) => fmtQty(total(p), p.unit) },
          ...(canEdit
            ? [
                {
                  key: "act",
                  header: "",
                  className: "w-[84px]",
                  cell: (p: Part) => (
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" className="size-7" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                        <Pencil className="size-3.5" aria-hidden />
                      </Button>
                      <Button variant="ghost" size="icon" className="text-status-danger size-7" aria-label={`Delete ${p.name}`} onClick={() => askDelete(p)}>
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
      <p className="text-muted-foreground text-xs">
        Minimum stock applies at each hub. {L.itemNoun === "part" ? "A part" : "An item"} can be deleted once it has no stock at any hub; its past movements stay, marked &quot;(deleted {L.itemNoun})&quot;.
      </p>
      <PartFormDialog part={editing} onClose={() => setEditing(null)} />
      <ConfirmDelete
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.name ?? L.itemNoun}?`}
        points={[
          `${deleting?.partNo ?? ""} leaves the catalogue and the stock table.`,
          `Its past receipts and issues stay in the movements, labelled "(deleted ${L.itemNoun})".`,
          `Its ${L.itemNoun} number stays reserved, so old records are never confused with a new ${L.itemNoun}.`,
        ]}
        onConfirm={() => {
          if (!deleting) return;
          deletePart(deleting.id);
          toast.success(`${deleting.name} deleted`);
          setDeleting(null);
        }}
      />
    </div>
  );
}

function PartFormDialog({ part, onClose }: { part: Part | "new" | null; onClose: () => void }) {
  const { labels: L } = useStockBook();
  const existing = part && part !== "new" ? part : undefined;
  return (
    <Dialog open={Boolean(part)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? `Edit ${existing.name}` : `Add ${L.itemNoun}`}</DialogTitle>
          <DialogDescription>
            {existing ? `Its stock and history follow the ${L.itemNoun}, whatever it is renamed to.` : `The new ${L.itemNoun} starts with no stock. Receive stock to add some.`}
          </DialogDescription>
        </DialogHeader>
        {part && <PartForm key={existing?.id ?? "new"} part={existing} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function PartForm({ part, onDone }: { part?: Part; onDone: () => void }) {
  const { kind, book: inv, useEdits, idPrefixes, labels: L } = useStockBook();
  const ops = kind === "operations";
  const addPart = useEdits((s) => s.addPart);
  const editPart = useEdits((s) => s.editPart);
  const [name, setName] = useState(part?.name ?? "");
  const [partNo, setPartNo] = useState(part?.partNo ?? "");
  const [categoryId, setCategoryId] = useState(part?.categoryId ?? inv.categories[0]?.id ?? "");
  const [unit, setUnit] = useState<PartUnit>(part?.unit ?? "pcs");
  const [unitCost, setUnitCost] = useState(part ? String(part.unitCost) : "");
  const [fits, setFits] = useState<VehicleCategory[]>(part?.fits ?? []);
  const [minStock, setMinStock] = useState(part ? String(part.minStock) : "0");
  const [reorderQty, setReorderQty] = useState(part ? String(part.reorderQty) : "");
  const [tried, setTried] = useState(false);

  const no = partNo.trim().toUpperCase();
  const cost = Number(unitCost);
  const min = Number(minStock);
  const reorder = Number(reorderQty);
  const clash = [...inv.allParts.values()].find((p) => p.id !== part?.id && p.partNo.trim().toUpperCase() === no);
  const clashDeleted = clash && !inv.parts.some((p) => p.id === clash.id);
  const nameClash = inv.parts.some((p) => p.id !== part?.id && p.categoryId === categoryId && p.name.trim().toLowerCase() === name.trim().toLowerCase());

  const error = !name.trim()
    ? `Enter the ${L.itemNoun} name.`
    : !no
      ? `Enter the ${L.itemNoun} number.`
      : clash
        ? clashDeleted
          ? `${no} belongs to a deleted ${L.itemNoun} (kept for its history). Use another number.`
          : `${no} is already used by ${clash.name}.`
        : !categoryId
          ? "Add a category first."
          : nameClash
            ? `There is already a "${name.trim()}" in ${inv.categories.find((c) => c.id === categoryId)?.name ?? "this category"}.`
            : !(cost > 0)
              ? "Unit cost must be above ₹0."
              : !ops && fits.length === 0
                ? "Tick at least one vehicle type it fits."
                : !(min >= 0) || minStock.trim() === ""
                  ? "Minimum stock must be 0 or more."
                  : !(reorder > 0)
                    ? "Reorder quantity must be above 0."
                    : undefined;

  const toggle = (c: VehicleCategory) => setFits((f) => (f.includes(c) ? f.filter((x) => x !== c) : VEHICLE_CATEGORIES.filter((x) => x === c || f.includes(x))));

  const submit = () => {
    setTried(true);
    if (error) return;
    const fields = { name: name.trim(), partNo: no, categoryId, unit, unitCost: Math.round(cost * 100) / 100, fits, minStock: min, reorderQty: reorder };
    if (part) {
      editPart(part.id, fields);
      toast.success(`${fields.name} updated`);
    } else {
      // Ids from movements too: a deleted demo part leaves allParts but may still have history.
      const id = nextInventoryId(idPrefixes.item, [...inv.allParts.keys(), ...inv.partMoves.map((m) => m.partId)]);
      addPart({ id, ...fields });
      toast.success(`${fields.name} added`, { description: "No stock yet. Use Receive stock to add some." });
    }
    onDone();
  };

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" htmlFor="pf-name" className="col-span-2">
          <Input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={L.namePlaceholder} />
        </Field>
        <Field label={`${L.Item} no`} htmlFor="pf-no">
          <Input id="pf-no" value={partNo} onChange={(e) => setPartNo(e.target.value.toUpperCase())} placeholder={L.numberPlaceholder} className="font-mono uppercase" />
        </Field>
        <Field label="Category">
          <Pick value={categoryId} onChange={setCategoryId} options={inv.categories.map((c) => ({ value: c.id, label: c.name }))} />
        </Field>
        <Field label="Unit">
          <Pick value={unit} onChange={(v) => setUnit(v as PartUnit)} options={UNITS.map((u) => ({ value: u, label: u }))} />
        </Field>
        <Field label="Unit cost (₹)" htmlFor="pf-cost">
          <Input id="pf-cost" type="number" min={0} step="any" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className="tabular-nums" />
        </Field>
        <Field label="Min stock (per hub)" htmlFor="pf-min">
          <Input id="pf-min" type="number" min={0} step="any" value={minStock} onChange={(e) => setMinStock(e.target.value)} className="tabular-nums" />
        </Field>
        <Field label="Reorder qty" htmlFor="pf-re">
          <Input id="pf-re" type="number" min={0} step="any" value={reorderQty} onChange={(e) => setReorderQty(e.target.value)} className="tabular-nums" />
        </Field>
        {!ops && (
        <fieldset className="col-span-2 grid gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Fits</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {VEHICLE_CATEGORIES.map((c) => (
              <label key={c} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" className="accent-primary size-4" checked={fits.includes(c)} onChange={() => toggle(c)} />
                {c}
              </label>
            ))}
          </div>
        </fieldset>
        )}
      </div>
      {tried && error && <p className="text-status-danger text-xs">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">{part ? "Save changes" : `Add ${L.itemNoun}`}</Button>
      </DialogFooter>
    </form>
  );
}

// ------------------------------------------------------------- categories --

function CategoriesSection() {
  const { book: inv, useEdits, labels: L } = useStockBook();
  const canEdit = useCanEditInventory();
  const deleteCategory = useEdits((s) => s.deleteCategory);
  const [naming, setNaming] = useState<PartCategory | "new" | null>(null);
  const [deleting, setDeleting] = useState<PartCategory | null>(null);
  const count = (id: string) => inv.parts.filter((p) => p.categoryId === id).length;
  const rows = [...inv.categories].sort((a, b) => a.name.localeCompare(b.name));
  const deletingCount = deleting ? count(deleting.id) : 0;

  return (
    <div className="space-y-3">
      {canEdit && (
        <div className="flex">
          <Button size="sm" className="ml-auto" onClick={() => setNaming("new")}>
            <Plus className="size-4" aria-hidden /> Add category
          </Button>
        </div>
      )}
      <SimpleTable
        dense
        pageSize={100}
        rows={rows}
        rowKey={(c) => c.id}
        empty="No categories yet."
        columns={[
          { key: "name", header: "Category", cell: (c) => <span className="font-medium">{c.name}</span> },
          { key: "n", header: L.Items, numeric: true, cell: (c) => count(c.id) },
          ...(canEdit
            ? [
                {
                  key: "act",
                  header: "",
                  className: "w-[84px]",
                  cell: (c: PartCategory) => (
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" className="size-7" aria-label={`Rename ${c.name}`} onClick={() => setNaming(c)}>
                        <Pencil className="size-3.5" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-status-danger size-7"
                        aria-label={`Delete ${c.name}`}
                        disabled={count(c.id) > 0 && inv.categories.length < 2}
                        onClick={() => setDeleting(c)}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
      <p className="text-muted-foreground text-xs">
        Renaming a category keeps its {L.itemPlural}. A category with {L.itemPlural} can be deleted once you pick where its {L.itemPlural} go.
      </p>
      <CategoryNameDialog category={naming} onClose={() => setNaming(null)} />
      {deleting && deletingCount === 0 && (
        <ConfirmDelete
          open
          onClose={() => setDeleting(null)}
          title={`Delete ${deleting.name}?`}
          points={[`The category has no ${L.itemPlural}, so nothing else changes.`]}
          onConfirm={() => {
            deleteCategory(deleting.id);
            toast.success(`${deleting.name} deleted`);
            setDeleting(null);
          }}
        />
      )}
      {deleting && deletingCount > 0 && <MoveAndDeleteDialog category={deleting} partCount={deletingCount} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function CategoryNameDialog({ category, onClose }: { category: PartCategory | "new" | null; onClose: () => void }) {
  const { labels: L } = useStockBook();
  const existing = category && category !== "new" ? category : undefined;
  return (
    <Dialog open={Boolean(category)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{existing ? `Rename ${existing.name}` : "Add category"}</DialogTitle>
          <DialogDescription>{existing ? `Its ${L.itemPlural} follow automatically.` : `Group ${L.itemPlural} for the stock table and reports.`}</DialogDescription>
        </DialogHeader>
        {category && <CategoryNameForm key={existing?.id ?? "new"} category={existing} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function CategoryNameForm({ category, onDone }: { category?: PartCategory; onDone: () => void }) {
  const { book: inv, useEdits, idPrefixes, labels: L } = useStockBook();
  const addCategory = useEdits((s) => s.addCategory);
  const renameCategory = useEdits((s) => s.renameCategory);
  const [name, setName] = useState(category?.name ?? "");
  const [tried, setTried] = useState(false);
  const clean = name.trim().replace(/\s+/g, " ");
  const error = !clean
    ? "Enter a name."
    : inv.categories.some((c) => c.id !== category?.id && c.name.trim().toLowerCase() === clean.toLowerCase())
      ? `There is already a category called "${clean}".`
      : undefined;

  const submit = () => {
    setTried(true);
    if (error) return;
    if (category) {
      if (clean !== category.name) renameCategory(category.id, clean);
      toast.success(`Category renamed to ${clean}`);
    } else {
      const id = nextInventoryId(idPrefixes.category, [...inv.categories.map((c) => c.id), ...[...inv.allParts.values()].map((p) => p.categoryId)]);
      addCategory({ id, name: clean });
      toast.success(`${clean} added`);
    }
    onDone();
  };

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Field label="Name" htmlFor="cf-name">
        <Input id="cf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={L.categoryPlaceholder} autoFocus />
      </Field>
      {tried && error && <p className="text-status-danger text-xs">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">{category ? "Rename" : "Add category"}</Button>
      </DialogFooter>
    </form>
  );
}

function MoveAndDeleteDialog({ category, partCount, onClose }: { category: PartCategory; partCount: number; onClose: () => void }) {
  const { book: inv, useEdits, labels: L } = useStockBook();
  const deleteCategory = useEdits((s) => s.deleteCategory);
  const noun = partCount === 1 ? L.itemNoun : L.itemPlural;
  const others = inv.categories.filter((c) => c.id !== category.id).sort((a, b) => a.name.localeCompare(b.name));
  const [moveTo, setMoveTo] = useState(others[0]?.id ?? "");
  const target = others.find((c) => c.id === moveTo);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {category.name}?</DialogTitle>
          <DialogDescription>
            It has {partCount} {noun}. Pick the category they move to; their stock and history stay with them.
          </DialogDescription>
        </DialogHeader>
        <Field label={`Move the ${L.itemPlural} to`}>
          <Pick value={moveTo} onChange={setMoveTo} options={others.map((c) => ({ value: c.id, label: c.name }))} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!target}
            onClick={() => {
              if (!target) return;
              deleteCategory(category.id, target.id);
              toast.success(`${category.name} deleted`, { description: `${partCount} ${noun} moved to ${target.name}.` });
              onClose();
            }}
          >
            <Trash2 className="size-4" aria-hidden /> Move {L.itemPlural} and delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
