import { Trash2 } from "lucide-react";
import { useUi } from "@/store/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Delete is offered to Management only, so nobody deletes a record by accident mid-demo. */
export function useCanDelete(): boolean {
  return useUi((s) => s.role) === "management";
}

/** A delete confirmation that lists what goes with the record. */
export function ConfirmDelete({ open, onClose, onConfirm, title, points }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; points: string[] }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Sample data: deleted in this browser only, until Reset demo data.</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            <Trash2 className="size-4" aria-hidden /> Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
