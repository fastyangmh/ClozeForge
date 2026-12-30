import { downloadJson } from "../../infrastructure/files";
import { useEffect } from "react";
import { useStore } from "zustand";
import { Button } from "../../app/ui/Button";
import type { Labels } from "../../app/preferences";
import type { Workspace } from "../../app/workspace";
import { confirmDiscard } from "./Practice";
import type { ActivePractice } from "./session";

export function usePracticeTime(
  session: ActivePractice | null,
  onScreen: boolean,
) {
  useEffect(() => {
    if (!session) return;
    const hide = () => session.setVisible(false);
    function visibility() {
      if (!session) return;
      const visible = onScreen && !document.hidden;
      session.setVisible(visible);
      const focused = document.activeElement;
      if (visible && focused instanceof HTMLElement && focused.dataset.item) {
        session.focus(session.active.getState(), session.focusedOccurrence());
      }
    }
    visibility();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", visibility);
    };
  }, [onScreen, session]);
}

export function ResumePractice({
  session,
  t,
  name,
}: {
  session: ActivePractice;
  t: Labels;
  name: string | undefined;
}) {
  const status = useStore(session.lifecycle, (s) => s.status);
  const count = useStore(session.completed);
  if (status === "discarded" || status === "completed") return null;
  return (
    <section className="mt-5 space-y-3 rounded-2xl border border-line bg-panel p-5">
      <h3 className="font-semibold wrap-anywhere">
        {t.unfinished} · {name}
      </h3>
      <p className="text-sm text-muted">
        {session.retry && (
          <span>
            {t.retryRound} {session.retry.number} ·{" "}
          </span>
        )}
        {t.progress} {count} / {session.items.length}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            session.resume();
            location.assign("#/practice");
          }}
        >
          {t.resume}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            session.resume();
            if (session.finish()) location.assign("#/report");
          }}
        >
          {session.retry ? t.finishRound : t.finish}
        </Button>
        <Button variant="ghost" onClick={() => confirmDiscard(session, t)}>
          {t.discard}
        </Button>
      </div>
    </section>
  );
}

export function ProgressFailure({
  suspended,
  practice,
  t,
}: {
  suspended?: boolean;
  practice: Workspace["practice"];
  t: Labels;
}) {
  const failed = useStore(practice.failure);
  if (!failed) return null;
  function download() {
    const change = practice.recovery();
    if (!change || !window.confirm(t.recoveryWarning)) return;
    const data = JSON.stringify({
      format: "ClozeForge progress",
      version: 1,
      change,
    });
    downloadJson(data, "clozeforge-recovery.json");
  }
  return (
    <div
      role="alert"
      className="sticky top-2 z-20 my-4 space-y-2 rounded-2xl border border-line bg-panel p-4 shadow-lg"
    >
      <p>{t.progressFailed}</p>
      <div className="flex flex-wrap gap-2">
        {!suspended && (
          <Button onClick={practice.retry}>{t.retryStorage}</Button>
        )}
        <Button variant="outline" onClick={download}>
          {t.exportProgress}
        </Button>
      </div>
    </div>
  );
}

export function TakeOver({
  workspace,
  t,
}: {
  workspace: Workspace;
  t: Labels;
}) {
  const locked = useStore(workspace.practice.locked);
  const entry = useStore(workspace.state, (s) =>
    s.entries.find((d) => d.id === locked?.documentId),
  );
  if (!locked) return null;
  async function takeOver() {
    if (!window.confirm(t.confirmTakeOver)) return;
    try {
      const restored = await workspace.practice.takeOver();
      if (restored) {
        restored.resume();
        location.assign("#/practice");
      }
    } catch {
      workspace.state.setState({ failed: true });
    }
  }
  return (
    <section className="mt-5 space-y-3 rounded-2xl border border-line bg-panel p-5 wrap-anywhere">
      <h3 className="font-semibold">
        {t.unfinished} · {entry?.name}
      </h3>
      <p role="status">{t.otherWriter}</p>
      <p>
        {t.progress} {locked.completed} / {locked.total}
      </p>
      <Button onClick={takeOver}>{t.takeOver}</Button>
    </section>
  );
}
