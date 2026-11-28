import { useMemo, useState, type ReactNode } from "react";
import { startOfDay } from "date-fns";
import { ChevronDown, FastForward, Pause, Play, Send } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { PlateImage, PlateText } from "@/components/common/plate";
import { SimpleTable, type Column } from "@/components/common/simple-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getSite } from "@/config/sites";
import { formatPlate, isValidPlate, normalizePlate } from "@/data/plates";
import { WEIGHBRIDGE_SITES, type WeighbridgeSite, type WeighbridgeView, type WeighmentView } from "@/data/weighbridge";
import { fmtKg, fmtTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useClock } from "@/store/clock";
import { useUnregisteredPool, useVehicles, useVendors } from "@/store/selectors";
import { CameraView } from "./camera-view";
import { useCorrectPlate } from "./record-sheets";
import { TagDialog } from "./tag-dialog";
import { useLiveFeed, type NextChoice } from "./use-live-feed";
import { ClassPill, ExceptionPills, PlateInput, StatusPill, weightRole } from "./wb-common";

/** Plan 5.3: the simulated live feed, with the weight and the plate in one card. */
export function LiveFeedTab({ wb, initialSite, onOpenTicket }: { wb: WeighbridgeView; initialSite: WeighbridgeSite; onOpenTicket: (id: string) => void }) {
  const [siteId, setSiteId] = useState<WeighbridgeSite>(initialSite);
  const vehicles = useVehicles();
  const pools = useUnregisteredPool();
  const feed = useLiveFeed(siteId, { vehicles, wb, pool: pools[siteId] });
  // Re-render with the feed's 100 ms ticks; the clock for the overlay.
  const now = Math.max(useClock((s) => s.now), Date.now());
  const { phase, arrival } = feed;

  const detection = arrival?.detectionId ? wb.detections.find((d) => d.id === arrival.detectionId) : undefined;
  const ticket = arrival?.ticketId ? wb.weighments.find((w) => w.id === arrival.ticketId) : undefined;
  const todayStart = startOfDay(now).getTime();
  const today = useMemo(
    () =>
      wb.weighments
        .filter((w) => w.siteId === siteId && w.first.time >= todayStart)
        .sort((a, b) => Math.max(b.first.time, b.second?.time ?? 0) - Math.max(a.first.time, a.second?.time ?? 0)),
    [wb, siteId, todayStart],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={siteId} onValueChange={(v) => setSiteId(v as WeighbridgeSite)}>
          <SelectTrigger className="h-8 w-[330px] whitespace-nowrap" aria-label="Weighbridge">
            <span className="text-muted-foreground shrink-0 text-xs">Weighbridge</span>
            <span className="min-w-0 truncate">
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            {WEIGHBRIDGE_SITES.map((s) => (
              <SelectItem key={s} value={s}>
                {getSite(s).name} · {getSite(s).location}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" variant="outline" onClick={() => feed.setRunning(!feed.running)}>
          {feed.running ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {feed.running ? "Pause" : "Resume"}
        </Button>
        <Button size="sm" variant={feed.speed === 5 ? "secondary" : "outline"} onClick={() => feed.setSpeed(feed.speed === 1 ? 5 : 1)} aria-pressed={feed.speed === 5}>
          <FastForward className="size-4" aria-hidden /> Speed {feed.speed}×
        </Button>
        <NextVehicle siteId={siteId} onSend={feed.next} />
        <span className="text-muted-foreground ml-auto flex items-center gap-2 text-xs">
          <span className={cn("size-2 rounded-full", feed.running ? "animate-pulse bg-red-500" : "bg-neutral-400")} aria-hidden />
          {feed.running ? `Feed running · a vehicle about every ${feed.speed === 1 ? 45 : 9} s` : "Feed paused · use Next vehicle"}
          {feed.queued > 0 && ` · ${feed.queued} queued`}
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <CameraView siteId={siteId} phase={phase} arrival={arrival} cls={detection?.cls} now={now} speed={feed.speed} />
        <div className="space-y-3">
          <WeightPanel kg={feed.weightKg} phase={phase} siteId={siteId} />
          <PlateCard wb={wb} arrivalKey={arrival?.key} plateOnTruck={arrival?.plate} read={arrival?.read} confidence={arrival?.confidence} pass={arrival?.pass} detection={detection} ticket={ticket} phase={phase} onOpenTicket={onOpenTicket} />
        </div>
      </div>

      <section>
        <h3 className="mb-2 text-sm font-bold">
          Today at {getSite(siteId).name} ({today.length})
        </h3>
        <SimpleTable<WeighmentView>
          dense
          pageSize={25}
          rows={today}
          rowKey={(w) => w.id}
          onRowClick={(w) => onOpenTicket(w.id)}
          selectedKey={arrival?.ticketId}
          columns={TODAY_COLUMNS}
        />
      </section>
    </div>
  );
}

const TODAY_COLUMNS: Column<WeighmentView>[] = [
  { key: "id", header: "Ticket", cell: (w) => <span className="font-mono text-xs">{w.id}</span> },
  { key: "plate", header: "Plate", cell: (w) => <PlateText plate={w.plate} /> },
  { key: "cls", header: "Class", cell: (w) => <ClassPill cls={w.plate ? w.cls : "unread"} /> },
  { key: "in", header: "In", cell: (w) => fmtTime(w.first.time) },
  { key: "tare", header: "Tare", numeric: true, cell: (w) => (w.tareKg !== undefined ? fmtKg(w.tareKg) : w.direction === "outward" ? fmtKg(w.first.kg) : "–") },
  { key: "gross", header: "Gross", numeric: true, cell: (w) => (w.grossKg !== undefined ? fmtKg(w.grossKg) : w.direction === "inward" ? fmtKg(w.first.kg) : "–") },
  { key: "net", header: "Net", numeric: true, cell: (w) => (w.netKg !== undefined ? <b>{fmtKg(w.netKg)}</b> : "–") },
  { key: "out", header: "Out", cell: (w) => (w.second ? fmtTime(w.second.time) : "–") },
  { key: "status", header: "Status", cell: (w) => <span className="flex items-center gap-1">{<StatusPill w={w} />}{w.live && <Pill tone="info" dot={false}>Live</Pill>}</span> },
  { key: "ex", header: "Exceptions", cell: (w) => <ExceptionPills exceptions={w.exceptions} /> },
];

/** Big digits, like the MET India indicator at the gate. */
function WeightPanel({ kg, phase, siteId }: { kg: number; phase: string; siteId: WeighbridgeSite }) {
  const stable = phase === "stable";
  const settling = phase === "weighing";
  return (
    <div className="rounded-lg bg-neutral-900 p-4 text-white shadow-inner" aria-live="polite">
      <div className="flex items-center justify-between text-[11px] font-bold tracking-widest text-white/60 uppercase">
        <span>Weight · {getSite(siteId).name}</span>
        <span>Simulated</span>
      </div>
      <div className={cn("mt-1 text-right font-mono text-5xl font-bold tabular-nums", stable ? "text-emerald-400" : settling ? "text-amber-300" : "text-white/40")}>
        {kg.toLocaleString("en-IN")}
        <span className="ml-2 text-xl text-white/60">kg</span>
      </div>
      <div className="mt-1 flex items-center justify-end gap-1.5 text-xs font-bold tracking-wider">
        <span className={cn("size-2 rounded-full", stable ? "bg-emerald-400" : settling ? "animate-pulse bg-amber-300" : "bg-white/30")} aria-hidden />
        {stable ? "STABLE" : settling ? "SETTLING…" : kg > 0 ? "VEHICLE LEAVING" : "EMPTY"}
      </div>
      <div className="mt-2 text-[11px] text-white/45">Indicator: MET India (simulated weight)</div>
    </div>
  );
}

function PlateCard({
  wb,
  arrivalKey,
  plateOnTruck,
  read,
  confidence,
  pass,
  detection,
  ticket,
  phase,
  onOpenTicket,
}: {
  wb: WeighbridgeView;
  arrivalKey?: number;
  plateOnTruck?: string;
  read?: string;
  confidence?: number;
  pass?: 1 | 2;
  detection?: WeighbridgeView["detections"][number];
  ticket?: WeighmentView;
  phase: string;
  onOpenTicket: (id: string) => void;
}) {
  const vendors = useVendors();
  const vehicles = useVehicles();
  const correct = useCorrectPlate(wb);
  const [tagging, setTagging] = useState<string | null>(null);
  if (!arrivalKey || plateOnTruck === undefined) {
    return <div className="text-muted-foreground bg-card rounded-lg border p-4 text-sm">The plate and its class show here when a vehicle is read.</div>;
  }
  const plate = detection?.plate ?? "";
  const v = detection?.vehicleId ? vehicles.find((x) => x.id === detection.vehicleId) : undefined;
  const vendor = vendors.find((x) => x.id === v?.vendorId);
  const readDone = Boolean(detection);
  const tare = ticket ? (ticket.direction === "outward" ? ticket.first.kg : ticket.second?.kg) : undefined;

  return (
    <div className="bg-card space-y-3 rounded-lg border p-4 text-sm" key={arrivalKey}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold tracking-wide uppercase">Plate just read</span>
        {pass && <Pill tone="neutral" dot={false}>{pass === 1 ? "First weighing" : "Second weighing"}</Pill>}
      </div>
      {/* The camera crop appears once the plate has been read. */}
      <div className="flex h-[84px] items-center justify-center rounded-md bg-neutral-800 p-3">
        {readDone ? <PlateImage plate={plateOnTruck} width={250} blur={read === ""} /> : <span className="font-mono text-xs text-white/50">waiting for the read…</span>}
      </div>
      {!readDone ? (
        <div className="text-muted-foreground">{phase === "arriving" ? "Vehicle arriving…" : "Reading the plate…"}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {plate ? <PlateText plate={plate} className="text-sm" /> : <span className="font-medium">Plate not read</span>}
            <span className="text-muted-foreground text-xs">{Math.round((confidence ?? 0) * 100)}% confidence</span>
          </div>
          <ClassPill cls={detection!.cls} vendor={vendor} rental={v?.rental} />
          {detection!.suggestion && (
            <div className="bg-status-warning-soft space-y-2 rounded-md p-2.5">
              <div>
                Probably <PlateText plate={detection!.suggestion} /> (one character read differently).
              </div>
              <Button size="sm" onClick={() => correct(detection!.suggestion!, { detection: detection!, ticket })}>
                Confirm {formatPlate(detection!.suggestion!)}
              </Button>
            </div>
          )}
          {!plate && (
            <div className="space-y-1.5">
              <div className="text-xs">Type the plate from the photo:</div>
              <PlateInput onSave={(p) => correct(p, { detection: detection!, ticket })} />
            </div>
          )}
          {detection!.cls === "unregistered" && !detection!.suggestion && (
            <Button size="sm" variant="outline" onClick={() => setTagging(plate)}>
              Tag to vendor / visitor
            </Button>
          )}
        </>
      )}
      {ticket && (
        <div className="space-y-1 border-t pt-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs">{ticket.id}</span>
            <StatusPill w={ticket} />
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">{weightRole(ticket, "first")} (first)</span>
            <span className="tabular-nums">{fmtKg(ticket.first.kg)}</span>
          </div>
          {ticket.second && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">{weightRole(ticket, "second")} (second)</span>
              <span className="tabular-nums">{fmtKg(ticket.second.kg)}</span>
            </div>
          )}
          {ticket.netKg !== undefined && (
            <div className="flex justify-between font-bold">
              <span>Net</span>
              <span className="tabular-nums">{fmtKg(ticket.netKg)}</span>
            </div>
          )}
          <ExceptionPills exceptions={ticket.exceptions.filter((e) => e !== "unregistered")} />
          <Button size="sm" variant="ghost" className="px-0" onClick={() => onOpenTicket(ticket.id)}>
            Open ticket →
          </Button>
        </div>
      )}
      <TagDialog plate={tagging} siteId={ticket?.siteId ?? detection?.siteId ?? "unit-2"} tareKg={tare} onClose={() => setTagging(null)} />
    </div>
  );
}

/** "Next vehicle": pick one for the demo, or type any plate. */
function NextVehicle({ siteId, onSend }: { siteId: WeighbridgeSite; onSend: (c: NextChoice) => void }) {
  const vehicles = useVehicles();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const own = vehicles.filter((v) => v.ownership === "ardee" && v.homeSiteId === siteId && v.category !== "Bolero" && v.category !== "Crane");
  const vendor = vehicles.filter((v) => v.ownership === "vendor" && v.category !== "Crane");
  const send = (c: NextChoice) => {
    onSend(c);
    setOpen(false);
  };
  const Item = ({ label, sub, choice }: { label: ReactNode; sub?: string; choice: NextChoice }) => (
    <button type="button" className="hover:bg-accent flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm" onClick={() => send(choice)}>
      <span>{label}</span>
      {sub && <span className="text-muted-foreground text-xs">{sub}</span>}
    </button>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm">
          <Send className="size-4" aria-hidden /> Next vehicle <ChevronDown className="size-3.5" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        <div className="max-h-[360px] space-y-2 overflow-y-auto">
          <Item label="Any vehicle" sub="random" choice={{ kind: "auto" }} />
          <Group title={`Ardee-owned at ${getSite(siteId).name}`}>
            {own.map((v) => (
              <Item key={v.id} label={<PlateText plate={v.id} />} sub={v.category} choice={{ kind: "plate", plate: v.id }} />
            ))}
          </Group>
          <Group title="Vendor">
            {vendor.map((v) => (
              <Item key={v.id} label={<PlateText plate={v.id} />} sub={v.rental === "monthly" ? "monthly" : "per trip"} choice={{ kind: "plate", plate: v.id }} />
            ))}
          </Group>
          <Group title="Problems to show">
            <Item label="Unregistered truck" choice={{ kind: "unregistered" }} />
            <Item label="Plate the camera can't read" choice={{ kind: "random", read: "unread" }} />
            <Item label="Plate read one character wrong" choice={{ kind: "random", read: "misread" }} />
          </Group>
        </div>
        <form
          className="mt-2 flex gap-2 border-t pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isValidPlate(typed)) return;
            send({ kind: "plate", plate: normalizePlate(typed) });
            setTyped("");
          }}
        >
          <Input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} placeholder="Type any plate" className="h-8 font-mono uppercase" aria-label="Type any plate" />
          <Button size="sm" type="submit" disabled={!isValidPlate(typed)}>
            Send
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-muted-foreground px-2 pt-1 pb-0.5 text-[11px] font-bold tracking-wide uppercase">{title}</div>
      {children}
    </div>
  );
}
