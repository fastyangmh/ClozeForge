import { OfflineStatus } from "../features/settings/OfflineStatus";
import { Storage, Rescue } from "../features/settings/Storage";
import { Reminder } from "../features/settings/Reminder";
import { downloadMarkdown } from "../infrastructure/files";
import { EditorFailures } from "../features/library/EditorFailures";
import { Backup } from "../features/settings/Backup";
import { DocumentView } from "../features/library/DocumentView";
import { Report } from "../features/practice/Report";
import { createWorkspace, type Workspace } from "./workspace";
import { useStore } from "zustand";
import { clsx } from "clsx";
import {
  BookOpen,
  ChartNoAxesColumn,
  FileText,
  LibraryBig,
  PanelLeft,
  Settings,
  TextCursorInput,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Library } from "../features/library/Library";
import type { PracticeSession } from "../domain/cloze/practice";
import {
  TakeOver,
  ProgressFailure,
  ResumePractice,
  usePracticeTime,
} from "../features/practice/Recovery";
import { Practice, confirmDiscard } from "../features/practice/Practice";
import { Appearance } from "./Appearance";
import { routes, useCompactLayout, useRoute } from "./navigation";
import { useLanguage, usePreferences } from "./preferences";
import { Button } from "./ui/Button";

const icons = {
  library: LibraryBig,
  document: FileText,
  practice: TextCursorInput,
  report: ChartNoAxesColumn,
  settings: Settings,
};

export function App({ initialWorkspace }: { initialWorkspace?: Workspace }) {
  const [workspace] = useState(() => initialWorkspace ?? createWorkspace());
  const invalidated = useStore(workspace.state, (s) => s.invalidated);
  useEffect(
    () => (invalidated ? undefined : workspace.watchDatabase()),
    [workspace, invalidated],
  );
  const restoring = useStore(workspace.state, (s) => s.restoring);
  const [applying, setApplying] = useState(false);
  const loading = useStore(workspace.state, (s) => s.loading);
  useEffect(
    () =>
      loading || invalidated
        ? undefined
        : usePreferences.subscribe(workspace.savePreferences),
    [workspace, loading, invalidated],
  );
  const busy = useStore(workspace.state, (s) => s.busy);
  useEffect(
    () =>
      loading || restoring || busy || invalidated
        ? undefined
        : workspace.watchTrash(),
    [loading, restoring, busy, workspace, invalidated],
  );
  useEffect(
    () => (invalidated || loading ? undefined : workspace.watchSchedule()),
    [workspace, invalidated, loading],
  );
  const failed = useStore(workspace.state, (s) => s.failed);
  const preferences = useStore(workspace.state, (s) => s.preferences);
  const currentId = useStore(workspace.state, (s) => s.current?.id);
  const { route, documentId } = useRoute();
  const compact = useCompactLayout() || route === "practice";
  const heading = useRef<HTMLHeadingElement>(null);
  const lastRoute = useRef(route);
  useLayoutEffect(() => {
    if (lastRoute.current !== route) heading.current?.focus();
    lastRoute.current = route;
  }, [route]);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const open = compact ? drawerOpen : desktopOpen;
  const setOpen = compact ? setDrawerOpen : setDesktopOpen;
  const { practice } = workspace;
  const session = useStore(practice.current);
  const locked = useStore(practice.locked);
  const observed = locked?.id ?? session?.id;
  useEffect(
    () => (invalidated ? undefined : workspace.connectTab()),
    [workspace, invalidated],
  );
  useEffect(
    () =>
      observed && !restoring ? workspace.watchWriter(observed) : undefined,
    [workspace, observed, restoring],
  );
  const records = useStore(practice.history);
  const settling = useStore(practice.settling);
  const incomplete = useStore(
    practice.failure,
    (change) => change?.kind === "complete" && change.report.id === session?.id,
  );
  const name = useStore(
    workspace.state,
    (s) =>
      s.entries.find((d) => d.id === session?.plan.version.documentId)?.name,
  );
  usePracticeTime(session, route === "practice");
  function start(plan: PracticeSession) {
    if (session && !confirmDiscard(session, t)) return;
    practice.start(plan);
    if (route !== "practice") location.assign("#/practice");
  }
  const status = session?.lifecycle.getState().status;
  const retryOpen =
    session?.retry != null &&
    session.id === records.latest?.id &&
    (status === "paused" || status === "inProgress");
  async function retry() {
    if (!retryOpen) {
      if (session && !confirmDiscard(session, t)) return;
      if (!(await workspace.retryLatest())) return;
    }
    location.assign("#/practice");
  }
  const t = useLanguage();
  const theme = usePreferences((state) => state.theme);
  useEffect(() => {
    document.documentElement.style.colorScheme =
      theme === "system" ? "light dark" : theme;
  }, [theme]);
  if (invalidated) {
    const { note, current } = workspace.state.getState();
    return (
      <main className="mx-auto max-w-xl space-y-4 px-5 py-10">
        <h1 className="text-2xl font-semibold">ClozeForge</h1>
        <p role="alert">{t.invalidated[invalidated]}</p>
        <EditorFailures workspace={workspace} t={t} />
        <ProgressFailure practice={practice} t={t} suspended />
        {note && !current && (
          <Button
            variant="outline"
            onClick={() => {
              if (window.confirm(t.markdownWarning))
                downloadMarkdown(note, "note");
            }}
          >
            {t.exportDraft}
          </Button>
        )}
        <div>
          <Button onClick={() => location.reload()}>{t.reload}</Button>
        </div>
      </main>
    );
  }
  return (
    <>
      <header
        inert={restoring || applying}
        className="flex min-h-16 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2 md:gap-4 md:px-6"
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.toggle}
          aria-expanded={open}
          aria-controls="navigation"
          onClick={() => setOpen(!open)}
        >
          <PanelLeft aria-hidden />
        </Button>
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <span className="grid size-8 place-items-center rounded-[10px] bg-primary text-primary-foreground">
            <BookOpen aria-hidden size={19} />
          </span>
          ClozeForge
        </h1>
        {!loading && route !== "settings" && (
          <Appearance t={t} detailed={false} />
        )}
      </header>
      <div inert={restoring || applying} className="md:flex">
        <nav
          className="border-b border-line bg-panel p-3 md:min-h-[calc(100dvh-4rem)] md:w-56 md:shrink-0 md:border-r md:border-b-0 md:pt-7 lg:w-60"
          id="navigation"
          hidden={!open}
          aria-label={t.navigation}
        >
          {routes.map((key) => {
            const Icon = icons[key];
            return (
              <a
                key={key}
                className={clsx(
                  "my-1 flex items-center gap-3 rounded-lg px-4 py-3 text-sm",
                  key === "settings" && "mt-6",
                  key === route
                    ? "bg-accent font-semibold text-primary"
                    : "font-medium text-muted hover:bg-background hover:text-foreground",
                )}
                aria-current={route === key ? "page" : undefined}
                href={
                  key === "document" && currentId
                    ? "#/document/" + currentId
                    : "#/" + key
                }
                onClick={() => {
                  setDrawerOpen(false);
                  if (key === route) heading.current?.focus();
                }}
              >
                <Icon aria-hidden size={19} />
                {t[key]}
              </a>
            );
          })}
        </nav>
        <main className="mx-auto min-w-0 max-w-[58rem] flex-1 px-5 py-10 sm:px-10 md:py-16 lg:px-14 lg:py-20">
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-[2rem] font-semibold tracking-tight sm:text-[2.5rem]"
          >
            {t[route]}
          </h2>
          <OfflineStatus
            t={t}
            route={route}
            workspace={workspace}
            inProgress={status === "inProgress"}
            onApplying={setApplying}
          />
          <EditorFailures workspace={workspace} t={t} />
          <ProgressFailure practice={practice} t={t} />
          {locked && (route === "library" || route === "practice") && (
            <TakeOver workspace={workspace} t={t} />
          )}
          {route === "library" && !loading && (
            <Reminder t={t} workspace={workspace} />
          )}
          {route === "library" && session && (
            <ResumePractice session={session} t={t} name={name} />
          )}
          {(failed || preferences === "failed") && (
            <div
              role="alert"
              className="my-4 rounded-lg border border-line bg-panel p-4"
            >
              {t.storageError} <Rescue workspace={workspace} t={t} />{" "}
              <Button
                variant="outline"
                onClick={() => {
                  if (failed) void workspace.retry();
                  if (preferences === "failed")
                    void workspace.savePreferences();
                }}
              >
                {t.retryStorage}
              </Button>
            </div>
          )}
          {!loading && route === "library" && (
            <Library workspace={workspace} t={t} onStart={start} />
          )}
          {route === "document" && !loading && (
            <DocumentView
              onStart={start}
              key={documentId}
              documentId={documentId}
              t={t}
              workspace={workspace}
              history={records}
            />
          )}
          {route === "practice" &&
            !locked &&
            (session ? (
              <Practice
                references={workspace.references}
                prepareDraw={workspace.prepareDraw}
                session={session}
                t={t}
                onStart={start}
              />
            ) : (
              <p>{t.emptyPractice}</p>
            ))}
          {route === "report" && settling && <p role="status">{t.saving}</p>}
          {route === "report" && !settling && !incomplete && !loading && (
            <Report
              workspace={workspace}
              t={t}
              history={records}
              onStart={start}
              onRetry={retry}
              retryOpen={retryOpen}
            />
          )}
          {!loading && route === "settings" && (
            <>
              <Appearance t={t} detailed />
              <Backup workspace={workspace} t={t} />
              <Storage workspace={workspace} t={t} />
            </>
          )}
        </main>
      </div>
    </>
  );
}
