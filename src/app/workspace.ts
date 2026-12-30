import { references } from "../infrastructure/references";
import { browserStorage } from "../infrastructure/browser-storage";
import { newSchedule, type BackupSchedule } from "../domain/document/backup";
import type { Removal } from "../infrastructure/trash";
import { analyzeRevision } from "../infrastructure/analysis";
import {
  matchesRevision,
  type ProposedRevision,
} from "../domain/document/document";
import { createEditors } from "../features/library/editor";
import { practiceRecency } from "../domain/learning/history";
import { practiceSeed } from "../infrastructure/random";
import { mergeSettings, type DrawChange } from "../domain/cloze/preferences";
import { createDocument } from "../domain/document/document";
import type { DrawSettings } from "../domain/cloze/practice";
import { pastedName } from "../domain/document/library";
import {
  createPracticeWorkspace,
  type PracticeStorage,
} from "../features/practice/persistence";
import { createStore } from "zustand";
import type { Document } from "../domain/document/document";
import type {
  DocumentCopy,
  ImportMatch,
  DocumentSummary,
  TrashedDocument,
  LibraryStorage,
} from "../domain/document/library";
import type { BackupPreview } from "../infrastructure/backup";
import {
  Database,
  LocalLibrary,
  type Invalidation,
} from "../infrastructure/database";
import {
  drawValues,
  preferenceValues,
  usePreferences,
  type Labels,
} from "./preferences";

type Storage = LibraryStorage &
  PracticeStorage &
  Pick<
    LocalLibrary,
    | "watchSchedule"
    | "changeBackupSchedule"
    | "previewErase"
    | "watchRevision"
    | "watchDatabase"
    | "connectTab"
    | "watchWriter"
    | "watchTrash"
    | "listTrash"
    | "previewRemoval"
    | "restoreDocument"
    | "watchIgnored"
    | "readDraw"
    | "inspectImport"
    | "readEditor"
    | "revise"
    | "writeDraft"
    | "exportBackup"
    | "previewBackup"
    | "clearRestoredDraft"
    | "readRestoredDraft"
  > & {
    loadPreferences: LocalLibrary["loadPreferences"];
    savePreferences: LocalLibrary["savePreferences"];
  };

export type ImportProposal = {
  file: DocumentCopy;
  kind: Exclude<ImportMatch["kind"], "exact">;
  sameContent: string[];
};
type State = {
  schedule: BackupSchedule;
  invalidated: Invalidation | null;
  proposal: ImportProposal | null;
  note: string;
  drawRevision: number;
  current: Document | null;
  entries: DocumentSummary[];
  trash: TrashedDocument[];
  busy: boolean;
  loading: boolean;
  restoring: boolean;
  failed: boolean;
  preferences: "idle" | "saving" | "saved" | "failed";
};

export function createWorkspace(
  storage: Storage = new LocalLibrary(new Database()),
) {
  const practice = createPracticeWorkspace(storage);
  const state = createStore<State>(() => ({
    schedule: newSchedule(),
    invalidated: null,
    proposal: null,
    note: "",
    drawRevision: 0,
    current: null,
    entries: [],
    trash: [],
    busy: false,
    loading: false,
    restoring: false,
    failed: false,
    preferences: "idle",
  }));

  let previous = preferenceValues(usePreferences.getState());
  let defaults = drawValues(previous);
  let active = defaults;
  let applying = false;
  function applyDraw(draw: DrawSettings) {
    applying = true;
    active = draw;
    try {
      usePreferences.setState(draw);
      state.setState((s) => ({ drawRevision: s.drawRevision + 1 }));
    } finally {
      applying = false;
    }
  }
  const pending = new Map<string, DrawChange>();
  let draftBase = defaults;
  let writes = Promise.resolve();
  function savePreferences() {
    const { current, restoring, note } = state.getState();
    if (restoring || applying) return writes;
    const live = preferenceValues(usePreferences.getState());
    const draw = drawValues(live);
    if (!current && !note.trim()) draftBase = defaults = draw;
    // Grading remains the preferred default for future notes. Existing
    // documents retain the matching settings used in their last draw.
    if (draw.grading !== active.grading)
      defaults = { ...defaults, grading: draw.grading };
    if (
      current &&
      (Object.keys(draw) as (keyof DrawSettings)[]).some(
        (key) => active[key] !== draw[key],
      )
    ) {
      const before = pending.get(current.id)?.before ?? active;
      pending.set(current.id, { before, next: draw });
    }
    active = draw;
    const next = { ...live, ...defaults };
    state.setState({ preferences: "saving" });
    const write = writes.then(async () => {
      // Capture pending edits only when the previous transaction has settled.
      const changes = new Map(pending);
      try {
        await storage.savePreferences(next, previous, changes);
        for (const [id, change] of changes) {
          const latest = pending.get(id);
          if (latest === change) pending.delete(id);
          else if (latest) latest.before = change.next;
        }
        previous = next;
        if (writes === write) state.setState({ preferences: "saved" });
      } catch {
        if (writes === write) state.setState({ preferences: "failed" });
      }
    });
    writes = write;
    return write;
  }

  let restoredDraft: string | undefined;
  async function clearRestoredDraft() {
    if (!restoredDraft) return;
    const previous = restoredDraft;
    await storage.clearRestoredDraft(previous);
    if (restoredDraft === previous) restoredDraft = undefined;
  }
  async function load() {
    if (!state.getState().restoring) state.setState({ loading: true });
    try {
      const [entries, trash, savedDefaults, draft, draftSettings] =
        await Promise.all([
          storage.list(),
          storage.listTrash(),
          storage.loadPreferences(),
          storage.readRestoredDraft(),
          storage.loadPreferences("draft"),
          practice.load(),
        ]);
      if (savedDefaults) usePreferences.setState(savedDefaults);
      previous = preferenceValues(usePreferences.getState());
      defaults = drawValues(previous);
      active = defaults;
      draftBase = defaults;
      restoredDraft = draft;
      if (draft && draftSettings) applyDraw(drawValues(draftSettings));
      if (draft && !state.getState().note) state.setState({ note: draft });
      state.setState({ entries, trash, failed: false });
    } catch {
      state.setState({ failed: true });
    } finally {
      state.setState({ loading: false });
    }
  }

  type Action = () => Promise<Document | void | true | undefined>;
  let retryAction: Action | undefined;
  type Unwritten =
    { file: DocumentCopy } | { rename: { id: string; name: string } };
  let unwritten: Unwritten | undefined;
  async function run<T extends Document | void | true>(
    action: () => Promise<T>,
    loadDraw = false,
    change?: Unwritten,
  ) {
    if (state.getState().busy) return;
    retryAction = undefined;
    unwritten = undefined;
    state.setState({ busy: true, failed: false });
    let resume = action;
    try {
      await writes;
      const current = await action();
      // Once a write commits, retry only the remaining refresh and cleanup.
      change = undefined;
      resume = async () => current;
      if (current && current !== true) state.setState({ proposal: null });
      const entries = await storage.list();
      if (current && current !== true) {
        await clearRestoredDraft();
        if (loadDraw)
          applyDraw(
            pending.get(current.id)?.next ??
              entries.find((e) => e.id === current.id)?.draw ??
              defaults,
          );
        state.setState({
          proposal: null,
          entries,
          current,
          note: current.version.source,
        });
      } else state.setState({ entries });
      return current;
    } catch {
      unwritten = change;
      retryAction = () => run(resume, loadDraw, change);
      state.setState({ failed: true });
    } finally {
      state.setState({ busy: false });
    }
  }

  async function documentSettings(id: string) {
    await writes;
    return pending.get(id)?.next ?? (await storage.readDraw(id)) ?? defaults;
  }
  async function pasteSettings(id: string, signal?: AbortSignal) {
    const before = await documentSettings(id);
    signal?.throwIfAborted();
    const next = mergeSettings(before, draftBase, active);
    applyDraw(next);
    return { before, next };
  }

  // A new draw uses current exclusions even when the other settings
  // come from a previous session. Replay and resume keep the saved plan.
  async function prepareDraw(
    id: string,
    settings: DrawSettings & { weakOnly?: boolean },
  ) {
    const [latest, ignoredKeys] = await Promise.all([
      storage.readDocument(id),
      storage.readIgnored(id),
    ]);
    const draw = drawValues(settings);
    return {
      document: latest,
      settings: { ...draw, ignoredKeys, weakOnly: settings.weakOnly ?? false },
      ...(draw.mode === "weakness" && {
        records: practice.history
          .getState()
          .records.filter((r) => r.documentId === id)
          .map(
            ({
              id,
              documentId,
              versionId,
              durationMs,
              completedAt,
              results,
            }) => ({
              id,
              documentId,
              versionId,
              durationMs,
              completedAt,
              results,
              retries: [],
            }),
          ),
      }),
      ...(draw.mode === "random" && {
        recency: practiceRecency(practice.history.getState().records, id),
      }),
    };
  }

  async function previewDraw(signal: AbortSignal) {
    function newNote() {
      return {
        document: createDocument("preview", note),
        settings: drawValues(usePreferences.getState()),
      };
    }
    const { current, note, entries } = state.getState();
    if (current) return prepareDraw(current.id, usePreferences.getState());
    if (
      !entries.some(
        (entry) =>
          entry.sourceLength === note.length && entry.name === pastedName(note),
      )
    )
      return newNote();
    const match = await storage.match({ name: pastedName(note), source: note });
    signal.throwIfAborted();
    if (match.kind !== "exact") return newNote();
    await pasteSettings(match.id, signal);
    return prepareDraw(match.id, usePreferences.getState());
  }
  function inspectImport(file: DocumentCopy, signal: AbortSignal) {
    return run(
      async () => {
        const { match, sameContent } = await storage.inspectImport(file);
        if (signal.aborted) return;
        if (match.kind === "exact") return storage.open(match.id);
        const entries = await storage.list();
        if (signal.aborted) return;
        if (match.kind === "new" && !entries.length)
          return storage.create(file, defaults);
        state.setState({
          entries,
          proposal: { file, kind: match.kind, sameContent },
        });
      },
      true,
      { file },
    );
  }
  async function previewRevision(
    id: string,
    source: string,
    signal: AbortSignal,
    disabled: readonly number[] = [],
  ): Promise<ProposedRevision> {
    const [doc, settings] = await Promise.all([
      storage.readDocument(id),
      documentSettings(id),
    ]);
    signal.throwIfAborted();
    const entry = state.getState().entries.find((entry) => entry.id === id);
    if (!entry || doc.version.id !== entry.versionId)
      throw new Error("Document changed");
    const session = practice.current.getState();
    const known = new Set(entry.ignoredKeys);
    for (const row of practice.history.getState().records)
      if (row.documentId === id)
        for (const result of row.results) known.add(result.key);
    if (session?.plan.version.documentId === id)
      for (const item of session.plan.items) known.add(item.key);
    const preview = await analyzeRevision(
      {
        document: doc,
        settings: {
          ...settings,
          rules: settings.rules.map((rule, index) =>
            disabled.includes(index) ? { ...rule, enabled: false } : rule,
          ),
        },
        source,
        archivedKeys: entry.archivedKeys ?? [],
        knownKeys: [...known],
      },
      signal,
    );
    return { ...preview, versionId: doc.version.id, documentId: id, source };
  }
  function confirmImport(target?: DocumentSummary, preview?: ProposedRevision) {
    const proposal = state.getState().proposal;
    if (!proposal) return;
    const { file } = proposal;
    return run(async () => {
      if (!target) return storage.create(file, defaults);
      await editors.ready(target.id);
      const { version } = await storage.readDocument(target.id);
      if (
        version.id !== target.versionId ||
        !matchesRevision(preview, version, file.source)
      )
        throw new Error("Document changed since preview");
      return storage.revise(version, undefined, file.source, {
        rename: { name: file.name, previousName: target.name },
        archivedKeys: preview?.archivedKeys,
      });
    }, true);
  }
  function cancelImport() {
    if (!state.getState().proposal) return;
    retryAction = undefined;
    state.setState({ proposal: null, failed: false });
  }
  function save(t: Labels) {
    return run(async () => {
      const { current, note } = state.getState();
      if (current) return storage.open(current.id);
      const copy = { name: pastedName(note), source: note };
      const match = await storage.match(copy);
      if (match.kind === "exact") {
        const doc = await storage.open(match.id);
        const change = await pasteSettings(doc.id);
        pending.set(doc.id, change);
        await savePreferences();
        return doc;
      }
      if (match.kind === "both" && !window.confirm(t.bothMatches)) return;
      if (match.kind === "name" && !window.confirm(t.sameName)) return;
      if (match.kind === "source" && !window.confirm(t.sameSource)) return;
      return storage.create(copy, active);
    });
  }
  function edit(note: string) {
    if (retryAction) state.setState({ failed: false });
    retryAction = undefined;
    unwritten = undefined;
    if (restoredDraft) {
      writes = writes.then(clearRestoredDraft).catch(() => {
        state.setState({ failed: true });
      });
    }
    if (!note.trim() && state.getState().note.trim()) {
      draftBase = defaults;
      applyDraw(defaults);
    }
    state.setState({ note, current: null });
  }
  const editors = createEditors(storage, (doc) => {
    if (state.getState().current?.id === doc.id)
      state.setState({ current: doc, note: doc.version.source });
    void storage.list().then(
      (entries) => state.setState({ entries }),
      () => state.setState({ failed: true }),
    );
  });
  async function refreshEntries() {
    const [entries, trash] = await Promise.all([
      storage.list(),
      storage.listTrash(),
    ]);
    const active = new Set(entries.map((entry) => entry.id));
    const current = state.getState().current;
    if (current && !active.has(current.id)) {
      state.setState({ current: null, note: "" });
      draftBase = defaults;
      applyDraw(defaults);
    }
    state.setState({ entries, trash });
    await practice.refreshDocuments(active);
  }
  function changeAvailability(change: () => Promise<boolean>) {
    let committed = false;
    return run(async () => {
      if (!committed) {
        practice.flushDraft();
        await practice.saved();
        if (
          practice.failure.getState() ||
          state.getState().preferences === "failed"
        )
          throw new Error("Unsaved changes");
        if (!(await change())) return;
        committed = true;
      }
      await refreshEntries();
    });
  }
  function confirmRemoval(operation: Removal, t: Labels) {
    const displayed = new Set(state.getState().trash.map((entry) => entry.id));
    return async () => {
      if (operation.kind === "trash") await editors.ready(operation.id);
      const preview = await storage.previewRemoval(operation);
      // Another tab may have changed the selection before we got the preview.
      // Refresh the list and require a new action instead of confirming unseen data.
      if (
        operation.kind === "empty" &&
        (displayed.size !== preview.ids.length ||
          preview.ids.some((id) => !displayed.has(id)))
      )
        return true;
      const { counts } = preview;
      const lines = Object.entries({
        ...t.backupCounts,
        drafts: t.editorDrafts,
      }).map(
        ([key, label]) => label + " " + counts[key as keyof typeof counts],
      );
      const title = {
        trash: t.moveToTrash,
        purge: t.deleteForever,
        empty: t.emptyTrash,
      }[operation.kind];
      const message = [
        title,
        ...lines,
        operation.kind === "trash" ? t.trashHelp : t.purgeWarning,
        preview.label,
      ]
        .filter(Boolean)
        .join("\n");
      if (!window.confirm(message)) return false;
      await preview.confirm();
      return true;
    };
  }
  function remove(operation: Removal, t: Labels) {
    return changeAvailability(confirmRemoval(operation, t));
  }
  // Free space independently of failed writes. Only records already in the
  // trash can be deleted here. Keep the original retry and recovery intact.
  async function emptyTrash(t: Labels) {
    if (state.getState().busy) return;
    state.setState({ busy: true });
    try {
      if (await confirmRemoval({ kind: "empty" }, t)())
        state.setState({ trash: await storage.listTrash() });
    } finally {
      state.setState({ busy: false });
    }
  }
  function unsavedPaste() {
    const { current, note } = state.getState();
    return current ? "" : note;
  }
  async function readyForBackup() {
    await editors.ready();
    practice.flushDraft();
    await Promise.all([writes, practice.saved()]);
    const current = state.getState();
    if (
      current.busy ||
      current.loading ||
      current.failed ||
      current.preferences === "failed" ||
      practice.failure.getState()
    )
      throw new Error("Local changes are not saved");
    return unsavedPaste();
  }
  async function replaceBackup(preview: BackupPreview) {
    if (state.getState().restoring) throw new Error("Already replacing");
    state.setState({ restoring: true });
    try {
      await readyForBackup();
      const draft = await preview.replace();
      practice.resetAfterReplace();
      retryAction = undefined;
      state.setState({
        proposal: null,
        note: draft,
        current: null,
        entries: [],
        trash: [],
        preferences: "idle",
      });
      await load();
    } finally {
      state.setState({ restoring: false });
    }
  }
  return {
    state,
    browser: browserStorage,
    references,
    async readyForUpdate() {
      const paste = await readyForBackup();
      const { proposal, invalidated, restoring } = state.getState();
      return (
        !paste &&
        !proposal &&
        !invalidated &&
        !restoring &&
        !practice.inProgress()
      );
    },
    editors,
    refreshEntries,
    watchSchedule: () =>
      storage.watchSchedule(
        (schedule) => state.setState({ schedule }),
        () => state.setState({ failed: true }),
      ),
    changeBackupSchedule: storage.changeBackupSchedule.bind(storage),
    watchRevision: storage.watchRevision.bind(storage),
    watchDatabase: () =>
      storage.watchDatabase((reason) => {
        if (reason === "replaced" && state.getState().restoring) return;
        practice.suspend();
        state.setState({ invalidated: reason });
      }),
    connectTab: () =>
      storage.connectTab(async (id) => {
        if (practice.current.getState()?.id !== id) return false;
        practice.flushDraft();
        await practice.saved();
        return true;
      }),
    watchWriter: (id: string) => {
      const failed = () => state.setState({ failed: true });
      return storage.watchWriter(
        id,
        (expired) => {
          void practice
            .synchronize(
              id,
              expired ? { kind: "recover", owner: expired } : { kind: "open" },
            )
            .catch(failed);
        },
        failed,
      );
    },
    watchTrash: () => {
      const error = () => state.setState({ failed: true });
      return storage.watchTrash((ids) => {
        const { trash, busy, restoring, loading } = state.getState();
        if (busy || restoring || loading) return;
        const hidden = new Set(ids);
        if (
          hidden.size !== trash.length ||
          trash.some((entry) => !hidden.has(entry.id))
        )
          void refreshEntries().catch(error);
      }, error);
    },
    retryLatest: () =>
      run(async () => {
        const report = practice.history.getState().latest;
        if (!report) return;
        const previous = practice.current.getState();
        const fresh = practice.prepareRetry();
        if (!fresh) return;
        const saved = await storage.openRetry(fresh);
        if (
          practice.history.getState().latest?.id !== report.id ||
          previous !== practice.current.getState()
        )
          return;
        if (
          practice.startRetry(saved) ||
          practice.locked.getState()?.id === report.id
        )
          return true as const;
      }),
    remove,
    emptyTrash,
    restoreDocument: (id: string) =>
      changeAvailability(async () => {
        await storage.restoreDocument(id);
        return true;
      }),
    rescue: () => {
      const { proposal } = state.getState();
      return JSON.stringify({
        format: "ClozeForge unsaved changes",
        version: 1,
        draft: unsavedPaste(),
        ...unwritten,
        ...(proposal && { file: proposal.file }),
        settings: preferenceValues(usePreferences.getState()),
        documentSettings: Array.from(pending, ([id, { next }]) => ({
          id,
          draw: next,
        })),
      });
    },
    erase: async (t: Labels) => {
      if (state.getState().restoring) throw new Error("Local changes pending");
      state.setState({ restoring: true });
      try {
        if (state.getState().busy || state.getState().loading)
          throw new Error("Library busy");
        // Quota exhaustion can prevent a successful flush. The dedicated
        // erase confirmation explicitly covers unsaved work too.
        practice.flushDraft();
        await Promise.all([writes, practice.saved()]);
        const preview = await storage.previewErase();
        const { counts } = preview;
        const message = [
          t.localData.confirm,
          location.origin,
          t.localData.caution,
          t.backupCounts.documents + " " + counts.documents,
          t.backupDetails.trashed + " " + counts.trashed,
          t.backupCounts.sessions + " " + counts.sessions,
          t.backupCounts.unfinished + " " + counts.unfinished,
        ].join("\n");
        if (!window.confirm(message)) return;
        await preview.erase();
        practice.resetAfterReplace();
        state.setState({
          note: "",
          current: null,
          entries: [],
          trash: [],
          proposal: null,
          invalidated: "deleted",
        });
        location.reload();
      } finally {
        state.setState({ restoring: false });
      }
    },
    exportBackup: async () =>
      storage.exportBackup(await readyForBackup(), active),
    previewBackup: async (text: string | ArrayBuffer, signal?: AbortSignal) => {
      const paste = await readyForBackup();
      const preview = await storage.previewBackup(text, signal);
      return {
        ...preview,
        current: { ...preview.current, pasted: paste ? 1 : 0 },
        replace: async () => {
          if (paste !== unsavedPaste())
            throw new Error("Paste changed since preview");
          return preview.replace();
        },
      };
    },
    replaceBackup,
    practice,
    load,
    retry: () => (retryAction ? retryAction() : load()),
    savePreferences,
    inspectImport,
    confirmImport,
    cancelImport,
    save,
    edit,
    previewDraw,
    previewRevision,
    prepareDraw,
    documentSettings,
    practiceSeed,
    applyingDraw: () => applying,
    applyDefaults: () => {
      state.setState((s) => ({ drawRevision: s.drawRevision + 1 }));
      usePreferences.setState(defaults);
    },
    open: (id: string) => run(() => storage.open(id), true),
    rename: (id: string, name: string) =>
      run(
        async () => {
          await storage.rename(id, name);
          return true as const;
        },
        false,
        { rename: { id, name } },
      ),
    watchIgnored: storage.watchIgnored.bind(storage),
    setIgnored: (id: string, key: string, ignored: boolean) =>
      run(() => storage.setIgnored(id, key, ignored)),
    favorite: (entry: DocumentSummary) =>
      run(() => storage.favorite(entry.id, !entry.favorite)),
  };
}
export type Workspace = ReturnType<typeof createWorkspace>;
