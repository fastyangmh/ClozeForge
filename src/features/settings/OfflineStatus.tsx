import { useEffect, useState } from "react";
import { CloudOff, CloudCheck, CloudDownload } from "lucide-react";
import type { Route } from "../../app/navigation";
import type { Offline, InstallOffer } from "../../infrastructure/offline";
import type { Labels } from "../../app/preferences";
import type { Workspace } from "../../app/workspace";
import { Button } from "../../app/ui/Button";

export function OfflineStatus({
  t,
  route,
  workspace,
  inProgress,
  onApplying,
}: {
  t: Labels;
  route: Route;
  workspace: Workspace;
  inProgress: boolean;
  onApplying: (busy: boolean) => void;
}) {
  const { watchOffline, watchInstall, applyUpdate } = workspace.browser;
  const [{ status, waiting }, setOffline] = useState<Offline>({
    status: "preparing",
    waiting: null,
  });
  useEffect(() => watchOffline(setOffline), [watchOffline]);
  const [offer, setOffer] = useState<InstallOffer | null>(null);
  useEffect(() => watchInstall(setOffer), [watchInstall]);
  const [error, setError] = useState<
    "failed" | "tabs" | "save" | "installFailed" | null
  >(null);
  const Icon =
    status === "ready"
      ? CloudCheck
      : status === "preparing"
        ? CloudDownload
        : CloudOff;

  const copy = t.offline;
  async function update() {
    if (!waiting || !window.confirm(copy.confirm)) return;
    onApplying(true);
    setError(null);
    try {
      if (!(await workspace.readyForUpdate())) return setError("save");
      setError(await applyUpdate(waiting));
    } catch {
      setError("save");
    } finally {
      onApplying(false);
    }
  }

  return (
    <>
      {(route === "library" || route === "settings") && (
        <div
          aria-live="polite"
          className="mt-2 flex items-start gap-2 text-sm text-muted"
        >
          <Icon size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>{copy[status]}</span>
        </div>
      )}
      {waiting && route !== "settings" && (
        <a
          href="#/settings"
          className="mt-4 inline-block font-semibold text-primary underline underline-offset-4"
        >
          {t.localData.beforeUpdate}
        </a>
      )}
      {route === "settings" && (
        <div className="mt-3 space-y-3 text-sm">
          {status === "ready" && (
            <p className="text-muted">{copy.instructions}</p>
          )}
          {offer && (
            <Button
              variant="outline"
              onClick={() => {
                setOffer(null);
                void offer.prompt().catch(() => setError("installFailed"));
              }}
            >
              {copy.install}
            </Button>
          )}
          {waiting && (
            <div className="space-y-2 rounded-xl bg-accent p-4">
              <p>{copy.update}</p>
              {inProgress && <p>{copy.pause}</p>}
              <Button disabled={inProgress} onClick={update}>
                {copy.apply}
              </Button>
            </div>
          )}
          {error && <p role="alert">{copy[error]}</p>}
        </div>
      )}
    </>
  );
}
