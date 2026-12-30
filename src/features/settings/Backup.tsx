import { useStore } from "zustand";
import { RuleFailure } from "../../infrastructure/analysis";
import { AnalysisProgress } from "../practice/Analysis";
import { useRef, useState, useLayoutEffect } from "react";
import { Download, HardDrive, Upload } from "lucide-react";
import { Button } from "../../app/ui/Button";
import type { Labels } from "../../app/preferences";
import type { Workspace } from "../../app/workspace";
import type { BackupPreview } from "../../infrastructure/backup";
import { downloadJson, readJsonFile } from "../../infrastructure/files";

type Message =
  | "invalidBackup"
  | "restoreFailed"
  | "exportFailed"
  | "restored"
  | "scheduleFailed";

export function Backup({ workspace, t }: { workspace: Workspace; t: Labels }) {
  const labels = t.localData;
  const schedule = useStore(workspace.state, (s) => s.schedule);
  const [pendingExportAt, setPendingExportAt] = useState<number>();
  const file = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<BackupPreview>();
  const [message, setMessage] = useState<Message>();
  const [invalidRule, setInvalidRule] = useState<number>();
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  useLayoutEffect(() => () => active.current?.abort(), []);
  async function run(action: () => Promise<void>, failure: Message) {
    setMessage(undefined);
    setInvalidRule(undefined);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      if (error instanceof RuleFailure) setInvalidRule(error.index + 1);
      setMessage(failure);
    } finally {
      setBusy(false);
    }
  }
  function download() {
    if (!window.confirm(t.confirmExport)) return;
    void run(async () => {
      setPendingExportAt(undefined);
      const exportStartedAt = Date.now();
      const data = await workspace.exportBackup();
      downloadJson(
        data,
        "clozeforge-" + new Date().toISOString().slice(0, 10) + ".json",
      );
      // A download link cannot tell whether the user finished saving the file.
      setPendingExportAt(exportStartedAt);
    }, "exportFailed");
  }
  function choose(selected: File) {
    setPreview(undefined);
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setChecking(true);
    void run(async () => {
      try {
        const data = await readJsonFile(selected, signal);
        const result = await workspace.previewBackup(data, signal);
        if (!signal.aborted) setPreview(result);
      } catch (error) {
        if (!signal.aborted) throw error;
      } finally {
        active.current = null;
        setChecking(false);
      }
    }, "invalidBackup");
  }
  function replace() {
    if (!preview || !window.confirm(t.confirmReplace)) return;
    void run(async () => {
      setPreview(undefined);
      setPendingExportAt(undefined);
      await workspace.replaceBackup(preview);
      setMessage("restored");
    }, "restoreFailed");
  }
  const downloadButton = (
    <Button
      className="h-auto min-h-11 whitespace-normal"
      onClick={download}
      disabled={busy}
    >
      <Download aria-hidden />
      {preview ? t.downloadCurrent : t.downloadBackup}
    </Button>
  );
  return (
    <section
      className="mt-10 max-w-xl space-y-4 rounded-2xl border border-line bg-panel p-5 sm:p-7"
      aria-labelledby="backup-title"
      aria-busy={busy}
    >
      <h3
        id="backup-title"
        className="flex items-center gap-2 text-lg font-semibold"
      >
        <HardDrive size={20} aria-hidden />
        {t.backup}
      </h3>
      <p className="text-sm leading-relaxed text-muted">{t.plaintext}</p>
      <div className="space-y-2 text-sm">
        <p className="text-muted">{labels.upgrade}</p>
        <p aria-live="polite">
          {labels.last} ·{" "}
          <strong>
            {schedule.lastExport === null ? (
              labels.never
            ) : (
              <time dateTime={new Date(schedule.lastExport).toISOString()}>
                {new Date(schedule.lastExport).toLocaleString(
                  document.documentElement.lang,
                )}
              </time>
            )}
          </strong>
        </p>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 font-medium">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={schedule.enabled}
            disabled={busy}
            onChange={(event) => {
              const enabled = event.target.checked;
              void run(
                () => workspace.changeBackupSchedule({ enabled }),
                "scheduleFailed",
              );
            }}
          />
          {labels.schedule}
        </label>
      </div>
      <input
        ref={file}
        hidden
        aria-label={t.backupFile}
        type="file"
        accept=".json,application/json"
        disabled={busy}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          event.target.value = "";
          if (selected) choose(selected);
        }}
      />
      <div className="flex flex-wrap gap-2">
        {!preview && downloadButton}
        <Button
          variant="outline"
          onClick={() => file.current?.click()}
          disabled={busy}
        >
          <Upload aria-hidden />
          {t.chooseBackup}
        </Button>
      </div>
      {pendingExportAt !== undefined && (
        <div
          className="space-y-3 rounded-xl bg-accent p-4 text-sm"
          aria-live="polite"
        >
          <p>{labels.verify}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await workspace.changeBackupSchedule({
                    lastExport: pendingExportAt,
                  });
                  setPendingExportAt(undefined);
                }, "scheduleFailed")
              }
            >
              {labels.saved}
            </Button>
            <Button
              disabled={busy}
              variant="ghost"
              onClick={() => setPendingExportAt(undefined)}
            >
              {labels.dismiss}
            </Button>
          </div>
        </div>
      )}
      {checking && (
        <AnalysisProgress t={t} cancel={() => active.current?.abort()} />
      )}
      {message && (
        <p
          role={message === "restored" ? "status" : "alert"}
          className="rounded-lg bg-accent p-3 text-sm"
        >
          {message === "scheduleFailed" ? labels.failed : t[message]}
          {invalidRule !== undefined && " " + t.badRule(invalidRule)}
        </p>
      )}
      {preview && (
        <section
          className="space-y-3 border-t border-line pt-5"
          aria-labelledby="preview-title"
        >
          <h4 className="font-semibold" id="preview-title">
            {t.restorePreview}
          </h4>
          <p className="text-sm text-muted">
            <time dateTime={preview.exportedAt}>
              {new Date(preview.exportedAt).toLocaleString(
                document.documentElement.lang,
              )}
            </time>
          </p>
          <p className="text-sm text-muted">
            {t.backupFormat} v{preview.formatVersion}
          </p>
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="text-muted">
              <tr>
                <th scope="col">{t.dataType}</th>
                <th className="text-right" scope="col">
                  {t.current}
                </th>
                <th className="text-right" scope="col">
                  {t.incoming}
                </th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  "documents",
                  "trashed",
                  "versions",
                  "archived",
                  "ignored",
                  "editorDrafts",
                  "pasted",
                  "sessions",
                  "unfinished",
                ] as const
              ).map((key) => (
                <tr className="border-t border-line" key={key}>
                  <th scope="row" className="py-2 font-normal">
                    {{ ...t.backupCounts, ...t.backupDetails }[key]}
                  </th>
                  <td className="text-right">{preview.current[key]}</td>
                  <td className="text-right font-semibold">
                    {preview.incoming[key]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-sm leading-relaxed">{t.replacement}</p>
          {downloadButton}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setPreview(undefined);
                setMessage(undefined);
              }}
            >
              {t.cancel}
            </Button>
            <Button disabled={busy} onClick={replace}>
              {t.replaceLibrary}
            </Button>
          </div>
        </section>
      )}
    </section>
  );
}
