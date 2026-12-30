import type { WebDestination } from "../../domain/document/destinations";
import { useEffect, useState, useRef } from "react";
import type { Workspace } from "../../app/workspace";
import { ExternalLink, ImageOff } from "lucide-react";
import type { Labels } from "../../app/preferences";

type Props = {
  references: Workspace["references"];
  url: WebDestination;
  t: Labels["reference"];
};

export function ExternalReference({ url, t, references }: Props) {
  return (
    <button
      type="button"
      className="mx-1 inline-block max-w-full min-h-9 text-left rounded px-1 text-sm font-medium text-primary underline underline-offset-4"
      onClick={() => {
        if (window.confirm(t.visit + "\n\n" + url.href)) references.visit(url);
      }}
    >
      <ExternalLink aria-hidden className="mr-1 inline" size={15} />
      {t.open} {url.host}
    </button>
  );
}

export function ReferenceImage({
  url,
  alt,
  t,
  references,
}: Props & { alt: string }) {
  const [state, setState] = useState<"loading" | "offline" | "failed" | null>(
    null,
  );
  const [source, setSource] = useState<string | null>(null);
  const current = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      current.current?.abort();
    },
    [],
  );
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source);
    },
    [source],
  );

  async function load() {
    if (!window.confirm(t.contact + "\n\n" + url.href)) return;
    if (!navigator.onLine) return setState("offline");
    setState("loading");
    const request = new AbortController();
    current.current = request;
    try {
      const blob = await references.requestImage(url, request.signal);
      if (!request.signal.aborted) setSource(URL.createObjectURL(blob));
    } catch {
      if (!request.signal.aborted) setState("failed");
    }
  }
  if (source)
    return (
      <img
        className="my-2 max-w-full rounded-lg"
        alt={alt}
        src={source}
        onError={() => {
          setSource(null);
          setState("failed");
        }}
      />
    );
  return (
    <span className="my-1 inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-line bg-background px-2 py-1 text-sm">
      <span>
        <ImageOff aria-hidden className="mr-2 inline" size={16} />
        {alt}
      </span>
      <button
        type="button"
        aria-label={t.load + " · " + url.host + " — " + alt}
        className="min-h-9 max-w-full px-1 text-left focus-visible:-outline-offset-2 font-semibold text-primary underline underline-offset-4"
        disabled={state === "loading"}
        onClick={load}
      >
        {t.load} · {url.host}
      </button>
      <span
        className="w-full leading-6 text-muted empty:hidden"
        aria-live="polite"
      >
        {state && t[state]}
      </span>
    </span>
  );
}
