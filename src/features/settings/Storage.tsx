import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { Database, Trash2 } from "lucide-react";
import type { Labels } from "../../app/preferences";
import type { Workspace } from "../../app/workspace";
import { Button } from "../../app/ui/Button";
import { downloadJson } from "../../infrastructure/files";

type Props = { workspace: Workspace; t: Labels };
function size(bytes: number) {
  const unit =
    bytes >= 1e9 ? 1e9 : bytes >= 1e6 ? 1e6 : bytes >= 1000 ? 1000 : 1;
  const suffix =
    unit === 1e9 ? "GB" : unit === 1e6 ? "MB" : unit === 1000 ? "kB" : "B";
  return Number((bytes / unit).toFixed(1)) + " " + suffix;
}

export function Storage({ workspace, t }: Props) {
  const labels = t.localData;
  const [usage, setUsage] = useState<StorageEstimate>();
  const [persisted, setPersisted] = useState<boolean>();
  const [requesting, setRequesting] = useState(false);
  const [denied, setDenied] = useState(false);
  const [failed, setFailed] = useState(false);
  const trash = useStore(workspace.state, (s) => s.trash);
  const busy = useStore(workspace.state, (s) => s.busy);
  const manager = navigator.storage;
  useEffect(() => {
    let active = true;
    async function estimate() {
      try {
        const result = await manager?.estimate?.();
        if (active) setUsage(result);
      } catch {
        if (active) setUsage(undefined);
      }
    }
    void estimate();
    window.addEventListener("focus", estimate);
    return () => {
      active = false;
      window.removeEventListener("focus", estimate);
    };
  }, [manager, trash]);
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const result = await manager?.persisted?.();
        if (active) setPersisted((previous) => previous ?? result);
      } catch {
        /* Browsers can block this query independently of persist(). */
      }
    }
    void read();
    return () => {
      active = false;
    };
  }, [manager]);
  async function request() {
    setRequesting(true);
    try {
      const granted = await manager.persist();
      setPersisted(granted);
      setDenied(!granted);
    } catch {
      setDenied(true);
    } finally {
      setRequesting(false);
    }
  }
  const used = usage?.usage;
  const quota = usage?.quota;
  const low = used !== undefined && quota !== undefined && used >= quota * 0.9;
  return (
    <section
      aria-labelledby="storage-title"
      className="mt-6 max-w-xl space-y-4 rounded-2xl border border-line bg-panel p-5 text-sm leading-relaxed sm:p-7"
    >
      <h3
        id="storage-title"
        className="flex items-center gap-2 text-lg font-semibold"
      >
        <Database aria-hidden size={20} />
        {labels.title}
      </h3>
      <p className="text-muted">
        {labels.origin}{" "}
        <strong className="text-foreground wrap-anywhere">
          {location.origin}
        </strong>
        {labels.separate}
      </p>
      <div className="space-y-2">
        <div className="flex flex-wrap justify-between gap-2">
          <span>{labels.usage}</span>
          <span className="font-semibold tabular-nums">
            {used !== undefined
              ? size(used) + (quota !== undefined ? " / " + size(quota) : "")
              : labels.unavailable}
          </span>
        </div>
        {used !== undefined && quota !== undefined && quota > 0 && (
          <div className="h-2 rounded-full bg-accent" aria-hidden>
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: Math.min(100, (used / quota) * 100) + "%" }}
            />
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          <span>{labels.persistence}</span>
          <span aria-live="polite" className="font-semibold">
            {persisted === undefined
              ? labels.unavailable
              : persisted
                ? labels.protected
                : labels.temporary}
          </span>
        </div>
      </div>
      {low && (
        <p className="rounded-lg bg-accent p-3 font-medium">{labels.low}</p>
      )}
      <p className="text-muted">{labels.description}</p>
      {denied && <p role="alert">{labels.denied}</p>}
      <div className="flex flex-wrap gap-2">
        {!!manager?.persist && !persisted && (
          <Button
            className="min-h-11 h-auto whitespace-normal"
            variant="outline"
            disabled={requesting}
            onClick={request}
          >
            {labels.request}
          </Button>
        )}
        {!!trash.length && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => workspace.remove({ kind: "empty" }, t)}
          >
            {t.emptyTrash} ({trash.length})
          </Button>
        )}
      </div>
      <div className="space-y-3 border-t border-line pt-5">
        <p className="text-muted">{labels.caution}</p>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setFailed(false);
            void workspace.erase(t).catch(() => setFailed(true));
          }}
        >
          <Trash2 aria-hidden />
          {labels.erase}
        </Button>
        {failed && <p role="alert">{labels.error}</p>}
      </div>
    </section>
  );
}

export function Rescue({ workspace, t }: Props) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <span>{t.localData.notSaved}</span>{" "}
      <Button
        variant="outline"
        className="h-auto min-h-11 whitespace-normal"
        onClick={() => {
          if (!window.confirm(t.localData.rescueWarning)) return;
          try {
            downloadJson(workspace.rescue(), "clozeforge-unsaved.json");
            setFailed(false);
          } catch {
            setFailed(true);
          }
        }}
      >
        {t.localData.rescue}
      </Button>
      {failed && <p>{t.exportFailed}</p>}
    </>
  );
}
