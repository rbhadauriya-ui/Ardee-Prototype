import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ArrowUpRight, CheckCircle2, CircleDot, Eye, RotateCcw, Trash2 } from "lucide-react";
import { ConfirmDelete } from "@/components/common/confirm-delete";
import { useCanDelete } from "@/components/common/confirm-delete";
import { SeverityBadge, SignalStatusBadge, STATUS_LABEL } from "@/components/common/badges";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { getSite } from "@/config/sites";
import { signalHistory } from "@/data/signals";
import type { SignalStatus } from "@/data/types";
import { fmtDateTime } from "@/lib/format";
import { useDemo } from "@/store/demo";
import { useFilters } from "@/store/filters";
import { useSignalActions, type SignalRow } from "@/store/selectors";
import { CATEGORY_META } from "./signal-meta";

const STATUS_ICON: Record<SignalStatus, typeof CircleDot> = { open: CircleDot, acknowledged: Eye, resolved: CheckCircle2 };

/** Event detail with its status history and the Acknowledge / Resolve / Reopen actions (doc 5.7). */
export function SignalSheet({ signal, onClose }: { signal: SignalRow | undefined; onClose: () => void }) {
  return (
    <Sheet open={Boolean(signal)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">{signal && <Body key={signal.id} signal={signal} />}</SheetContent>
    </Sheet>
  );
}

function Body({ signal }: { signal: SignalRow }) {
  const navigate = useNavigate();
  const { role } = useFilters();
  const actions = useSignalActions(signal.id);
  const setStatus = useDemo((s) => s.setSignalStatus);
  const [note, setNote] = useState("");
  const [deleting, setDeleting] = useState(false);
  const canDelete = useCanDelete();
  const deleteSignal = useDemo((s) => s.deleteSignal);
  const history = signalHistory(signal, actions);
  const Cat = CATEGORY_META[signal.category];

  const act = (status: SignalStatus) => {
    setStatus(signal.id, status, role.label, note);
    setNote("");
    toast.success(`${STATUS_LABEL[status]}: ${signal.title}`, { description: signal.subject.label });
  };

  return (
    <>
      <SheetHeader className="border-b">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={signal.severity} />
          <SignalStatusBadge status={signal.status} />
          <span className="text-muted-foreground flex items-center gap-1 text-xs">
            <Cat.icon className="size-3.5" aria-hidden /> {Cat.label}
          </span>
        </div>
        <SheetTitle className="text-lg">
          {signal.title}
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
            deleteSignal(signal.id);
            setDeleting(false);
            toast.success(`Signal deleted: ${signal.title}`, { description: "Reset demo data brings it back." });
          }}
          title="Delete this signal?"
          points={[
            `${signal.title} · ${signal.subject.label}`,
            "It leaves the Signals inbox, the Overview's action list and its counts, with its status history.",
            "To close a signal and keep a record, use Resolve instead.",
          ]}
        />
        <SheetDescription>{signal.subject.label}</SheetDescription>
      </SheetHeader>

      <div className="space-y-5 p-4 text-sm">
        <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5">
          <dt className="text-muted-foreground">When</dt>
          <dd>{fmtDateTime(signal.time)}</dd>
          <dt className="text-muted-foreground">Site / hub</dt>
          <dd>
            {getSite(signal.siteId).name} · {getSite(signal.siteId).location}
          </dd>
          <dt className="text-muted-foreground">{signal.subject.kind === "person" ? "Person" : signal.subject.kind === "device" ? "Device" : signal.subject.kind === "weighment" ? "Weighment" : signal.subject.kind === "stock" ? "Stock" : "Vehicle"}</dt>
          <dd>{signal.subject.label}</dd>
        </dl>

        <p className="bg-muted/50 rounded-md p-3 leading-relaxed">{signal.detail}</p>

        {signal.link && (
          <Button variant="outline" size="sm" onClick={() => navigate(signal.link!)}>
            <ArrowUpRight className="size-4" aria-hidden />
            Open the record
          </Button>
        )}

        <section>
          <h3 className="mb-2 text-xs font-bold tracking-wide uppercase">Status history</h3>
          <ol className="space-y-3 border-l pl-4">
            {history.map((h, i) => {
              const Icon = STATUS_ICON[h.status];
              return (
                <li key={i} className="relative">
                  <Icon className="bg-background text-muted-foreground absolute top-0.5 -left-[25px] size-4" aria-hidden />
                  <div className="font-medium">{STATUS_LABEL[h.status]}</div>
                  <div className="text-muted-foreground text-xs">
                    {fmtDateTime(h.at)} · {h.by}
                  </div>
                  {h.note && <div className="mt-0.5">{h.note}</div>}
                </li>
              );
            })}
          </ol>
        </section>

        <section className="space-y-2 border-t pt-4">
          <label htmlFor="signal-note" className="text-xs font-bold tracking-wide uppercase">
            Note (optional)
          </label>
          <Textarea id="signal-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was checked, who was called…" rows={3} />
          <div className="flex flex-wrap gap-2">
            {signal.status === "open" && (
              <Button variant="outline" onClick={() => act("acknowledged")}>
                <Eye className="size-4" aria-hidden /> Acknowledge
              </Button>
            )}
            {signal.status !== "resolved" && (
              <Button onClick={() => act("resolved")}>
                <CheckCircle2 className="size-4" aria-hidden /> Resolve
              </Button>
            )}
            {signal.status === "resolved" && (
              <Button variant="outline" onClick={() => act("open")}>
                <RotateCcw className="size-4" aria-hidden /> Reopen
              </Button>
            )}
          </div>
          <p className="text-muted-foreground text-xs">Actions are recorded as "{role.label}".</p>
        </section>
      </div>
    </>
  );
}
