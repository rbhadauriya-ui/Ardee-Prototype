import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { ConfirmDelete } from "@/components/common/confirm-delete";
import { useCanDelete } from "@/components/common/confirm-delete";
import { Pill } from "@/components/common/badges";
import { PlateImage, PlateText } from "@/components/common/plate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getSite } from "@/config/sites";
import { formatPlate } from "@/data/plates";
import type { WeighbridgeView, WeighmentView, DetectionView, WeighmentException } from "@/data/weighbridge";
import { fmtDateTime, fmtKg } from "@/lib/format";
import { useDemo } from "@/store/demo";
import { useThresholds, useVehicles, useVendors } from "@/store/selectors";
import { ClassPill, ExceptionPills, PlateInput, StatusPill, weightRole } from "./wb-common";
import { TagDialog } from "./tag-dialog";

const MINUTE = 60_000;

/**
 * Fix a plate everywhere it was wrong: the ticket, and the camera reads near
 * its weights that were unreadable or misread. Links and classes follow.
 */
export function useCorrectPlate(wb: WeighbridgeView) {
  const correctDetection = useDemo((s) => s.correctDetectionPlate);
  const correctTicket = useDemo((s) => s.correctTicketPlate);
  const th = useThresholds();
  return (plate: string, target: { ticket?: WeighmentView; detection?: DetectionView }) => {
    const { ticket, detection } = target;
    const window = th.anprLinkWindowMin * MINUTE;
    const touched = new Set<string>();
    if (detection) {
      correctDetection(detection.id, plate);
      touched.add(detection.id);
    }
    const tickets = new Set<WeighmentView>();
    if (ticket) tickets.add(ticket);
    if (detection) {
      // The ticket the bad read belongs to: same site, same bad plate, near in time.
      for (const w of wb.weighments) {
        if (w.siteId !== detection.siteId || w.plate !== detection.plateRead) continue;
        const near = (t?: number) => t !== undefined && Math.abs(t - detection.time) <= window;
        if (near(w.first.time) || near(w.second?.time)) tickets.add(w);
      }
    }
    for (const w of tickets) {
      if (w.plate !== plate) correctTicket(w.id, plate);
      for (const d of wb.detections) {
        if (touched.has(d.id) || d.siteId !== w.siteId || d.correctedPlate) continue;
        if (d.status !== "failed" && d.plateRead !== w.plate) continue;
        const near = (t?: number) => t !== undefined && Math.abs(t - d.time) <= window;
        if (near(w.first.time) || near(w.second?.time)) {
          correctDetection(d.id, plate);
          touched.add(d.id);
        }
      }
    }
    toast.success(`Plate set to ${formatPlate(plate)}`, { description: `${tickets.size} ticket(s), ${touched.size} camera read(s) updated` });
  };
}

const EXCEPTION_HELP: Record<WeighmentException, string> = {
  overload: "The net weight is more than the vehicle's load capacity.",
  tare_mismatch: "The empty weight is far from the vehicle's registered weight.",
  open_too_long: "No second weight for too long: the vehicle may have left without weighing out.",
  no_anpr: "No camera read of this plate near the weighing times.",
  unregistered: "This plate isn't in the vehicle list.",
};

export function RecordSheet({
  wb,
  ticketId,
  detectionId,
  onClose,
  onOpenTicket,
}: {
  wb: WeighbridgeView;
  ticketId: string | null;
  detectionId: string | null;
  onClose: () => void;
  onOpenTicket: (id: string) => void;
}) {
  const ticket = ticketId ? wb.weighments.find((w) => w.id === ticketId) : undefined;
  const detection = !ticket && detectionId ? wb.detections.find((d) => d.id === detectionId) : undefined;
  return (
    <Sheet open={Boolean(ticket || detection)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        {ticket && <TicketBody key={ticket.id} w={ticket} wb={wb} />}
        {detection && <DetectionBody key={detection.id} d={detection} wb={wb} onOpenTicket={onOpenTicket} />}
      </SheetContent>
    </Sheet>
  );
}

function TicketBody({ w, wb }: { w: WeighmentView; wb: WeighbridgeView }) {
  const vehicles = useVehicles();
  const vendors = useVendors();
  const th = useThresholds();
  const setSecond = useDemo((s) => s.setSecondWeight);
  const correct = useCorrectPlate(wb);
  const [tagging, setTagging] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canDelete = useCanDelete();
  const deleteWeighment = useDemo((s) => s.deleteWeighment);
  const [editPlate, setEditPlate] = useState(!w.plate);
  const [kg, setKg] = useState("");
  const v = w.vehicleId ? vehicles.find((x) => x.id === w.vehicleId) : undefined;
  const vendor = vendors.find((x) => x.id === w.vendorId);
  const dets = wb.detections.filter((d) => w.linkedDetectionIds.includes(d.id));
  const site = getSite(w.siteId);
  const tare = w.direction === "outward" ? w.first.kg : w.second?.kg;

  return (
    <>
      <SheetHeader className="border-b">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill w={w} />
          {w.live && <Pill tone="info" dot={false}>Live</Pill>}
          {w.manualWeight && <Pill tone="neutral">Weight typed in</Pill>}
        </div>
        <SheetTitle className="text-lg">
          Ticket {w.id}
        </SheetTitle>
        {canDelete && (
          <div>
            <Button variant="outline" size="sm" className="text-status-danger" onClick={() => setDeleting(true)}>
              <Trash2 className="size-3.5" aria-hidden /> Delete
            </Button>
          </div>
        )}
        <ConfirmDelete
          open={deleting}
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            deleteWeighment(w.id);
            setDeleting(false);
            toast.success(`Ticket ${w.id} deleted`, { description: "Reset demo data brings it back." });
          }}
          title={`Delete ticket ${w.id}?`}
          points={[
            "It leaves the weighbridge transaction counts here and on the Overview.",
            w.linkedDetectionIds.length ? `Its ${w.linkedDetectionIds.length} ANPR read${w.linkedDetectionIds.length === 1 ? "" : "s"} stay, no longer linked to a ticket.` : "No ANPR read is linked to it.",
            "Weighment tickets are normally kept as records; deleting is for the demo only.",
          ]}
        />
        <SheetDescription>
          {site.name} · {w.direction === "outward" ? "Outward (loading)" : "Inward (delivery)"} · {w.material}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-5 p-4 text-sm">
        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <PlateText plate={w.plate} className="text-sm" />
            <ClassPill cls={w.plate ? w.cls : "unread"} vendor={vendor} rental={v?.rental} />
          </div>
          {v && (
            <div className="text-muted-foreground text-xs">
              {v.model} · registered tare {fmtKg(v.tareKg)}
              {v.capacityKg > 0 ? ` · capacity ${fmtKg(v.capacityKg)}` : ""}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {w.cls === "unregistered" && w.plate && (
              <Button size="sm" onClick={() => setTagging(true)}>
                Tag to vendor / visitor
              </Button>
            )}
            {!editPlate && (
              <Button size="sm" variant="outline" onClick={() => setEditPlate(true)}>
                Correct plate
              </Button>
            )}
          </div>
          {editPlate && <PlateInput initial={w.plate} onSave={(p) => (correct(p, { ticket: w }), setEditPlate(false))} />}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold tracking-wide uppercase">Weights</h3>
          <div className="divide-y rounded-md border">
            <Row label={`First weight · ${weightRole(w, "first")}`} time={w.first.time} kg={w.first.kg} />
            {w.second ? <Row label={`Second weight · ${weightRole(w, "second")}`} time={w.second.time} kg={w.second.kg} /> : <div className="text-muted-foreground px-3 py-2">Second weight not taken yet.</div>}
            {w.netKg !== undefined && (
              <div className="bg-muted/40 flex items-center justify-between px-3 py-2 font-bold">
                <span>Net ({w.direction === "outward" ? "material out" : "material in"})</span>
                <span className="tabular-nums">{fmtKg(w.netKg)}</span>
              </div>
            )}
          </div>
          {!w.second && (
            <form
              className="mt-2 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const n = Math.round(Number(kg) / 10) * 10;
                if (!Number.isFinite(n) || n <= 0) return toast.error("Enter the weight in kg");
                setSecond(w.id, { time: Date.now(), kg: n }, true);
                toast.success(`Second weight recorded for ${w.id}`, { description: `${fmtKg(n)}, typed in by hand` });
                setKg("");
              }}
            >
              <Input value={kg} onChange={(e) => setKg(e.target.value.replace(/[^\d]/g, ""))} placeholder="Second weight, kg" className="h-8 w-44" inputMode="numeric" aria-label="Second weight in kg" />
              <Button size="sm" variant="outline" type="submit">
                Record by hand
              </Button>
            </form>
          )}
          {tare !== undefined && v && (
            <p className="text-muted-foreground mt-2 text-xs">
              Tare {fmtKg(tare)} vs registered {fmtKg(v.tareKg)} ({Math.round(((tare - v.tareKg) / v.tareKg) * 1000) / 10}%; flagged above {th.tareTolerancePct}%).
            </p>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold tracking-wide uppercase">Exceptions</h3>
          <ExceptionPills exceptions={w.exceptions} />
          {w.exceptions.length > 0 && (
            <ul className="text-muted-foreground mt-2 list-disc space-y-0.5 pl-5 text-xs">
              {w.exceptions.map((e) => (
                <li key={e}>{EXCEPTION_HELP[e]}</li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold tracking-wide uppercase">ANPR reads (±{th.anprLinkWindowMin} min)</h3>
          {dets.length === 0 ? (
            <p className="text-muted-foreground text-xs">No camera read linked to this ticket.</p>
          ) : (
            <ul className="space-y-2">
              {dets.map((d) => (
                <li key={d.id} className="flex items-center gap-3">
                  <PlateImage plate={d.plate || d.plateRead} width={130} blur={!d.plateRead && !d.correctedPlate} />
                  <div className="text-xs">
                    <div className="font-medium">{fmtDateTime(d.time)}</div>
                    <div className="text-muted-foreground">
                      {d.cameraId} · {Math.round(d.confidence * 100)}% · {d.status === "corrected" ? `corrected (read "${d.plateRead || "nothing"}")` : d.status}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <TagDialog plate={tagging ? w.plate : null} siteId={w.siteId} tareKg={tare} onClose={() => setTagging(false)} />
    </>
  );
}

function Row({ label, time, kg }: { label: string; time: number; kg: number }) {
  return (
    <div className="flex items-center justify-between px-3 py-2">
      <div>
        <div>{label}</div>
        <div className="text-muted-foreground text-xs">{fmtDateTime(time)}</div>
      </div>
      <span className="font-semibold tabular-nums">{fmtKg(kg)}</span>
    </div>
  );
}

function DetectionBody({ d, wb, onOpenTicket }: { d: DetectionView; wb: WeighbridgeView; onOpenTicket: (id: string) => void }) {
  const correct = useCorrectPlate(wb);
  const vehicles = useVehicles();
  const vendors = useVendors();
  const [tagging, setTagging] = useState(false);
  const v = d.vehicleId ? vehicles.find((x) => x.id === d.vehicleId) : undefined;
  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="text-lg">ANPR read</SheetTitle>
        <SheetDescription>
          {fmtDateTime(d.time)} · {d.cameraId} · {getSite(d.siteId).name}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-5 p-4 text-sm">
        <div className="flex justify-center rounded-md bg-neutral-800 p-4">
          <PlateImage plate={d.plate || "TS00XX0000"} width={300} blur={!d.plate} />
        </div>
        <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5">
          <dt className="text-muted-foreground">Camera read</dt>
          <dd className="font-mono">{d.plateRead ? formatPlate(d.plateRead) : "nothing readable"}</dd>
          <dt className="text-muted-foreground">Confidence</dt>
          <dd>{Math.round(d.confidence * 100)}%</dd>
          <dt className="text-muted-foreground">Plate in use</dt>
          <dd>{d.plate ? <PlateText plate={d.plate} /> : "–"}</dd>
          <dt className="text-muted-foreground">Class</dt>
          <dd>
            <ClassPill cls={d.cls} vendor={vendors.find((x) => x.id === v?.vendorId)} rental={v?.rental} />
          </dd>
          <dt className="text-muted-foreground">Ticket</dt>
          <dd>
            {d.linkedWeighmentId ? (
              <Button variant="link" className="h-auto p-0" onClick={() => onOpenTicket(d.linkedWeighmentId!)}>
                {d.linkedWeighmentId}
              </Button>
            ) : (
              <span className="text-muted-foreground">No weighment linked</span>
            )}
          </dd>
        </dl>
        {d.suggestion && (
          <div className="bg-status-warning-soft flex flex-wrap items-center gap-2 rounded-md p-3">
            <span>
              Read <b className="font-mono">{formatPlate(d.plate)}</b>. Did you mean <PlateText plate={d.suggestion} />?
            </span>
            <Button size="sm" onClick={() => correct(d.suggestion!, { detection: d })}>
              Confirm {formatPlate(d.suggestion)}
            </Button>
          </div>
        )}
        <div className="space-y-1.5">
          <div className="text-xs font-bold tracking-wide uppercase">{d.plate ? "Correct the plate" : "Type the plate from the photo"}</div>
          <PlateInput initial={d.correctedPlate ?? ""} onSave={(p) => correct(p, { detection: d })} />
        </div>
        {d.cls === "unregistered" && (
          <Button size="sm" onClick={() => setTagging(true)}>
            Tag to vendor / visitor
          </Button>
        )}
      </div>
      <TagDialog plate={tagging ? d.plate : null} siteId={d.siteId} onClose={() => setTagging(false)} />
    </>
  );
}
