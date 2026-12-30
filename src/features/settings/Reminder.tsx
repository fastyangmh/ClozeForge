import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { Download } from "lucide-react";
import { backupDue } from "../../domain/document/backup";
import type { Labels } from "../../app/preferences";
import type { Workspace } from "../../app/workspace";

export function Reminder({
  workspace,
  t,
}: {
  workspace: Workspace;
  t: Labels;
}) {
  const schedule = useStore(workspace.state, (s) => s.schedule);
  const hasDocuments = useStore(
    workspace.state,
    (s) => s.entries.length + s.trash.length > 0,
  );
  const [now, setNow] = useState(Date.now);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => workspace.browser.watchUpdate(setWaiting), [workspace]);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  if (!waiting && !(hasDocuments && backupDue(schedule, now))) return null;
  return (
    <a
      href="#/settings"
      className="mt-5 flex items-center gap-3 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-primary underline underline-offset-4"
    >
      <Download size={18} aria-hidden />
      {waiting ? t.localData.beforeUpdate : t.localData.due}
    </a>
  );
}
