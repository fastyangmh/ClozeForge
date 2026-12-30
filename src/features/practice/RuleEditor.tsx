import { privateInput } from "../../app/ui/privateInput";
import {
  type ComponentProps,
  type Ref,
  useImperativeHandle,
  useEffectEvent,
  useState,
  useEffect,
  useRef,
} from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { useAnalysis } from "../../app/useAnalysis";
import type { RegexRule } from "../../domain/cloze/rules";

const kinds = ["include", "exclude", "extract"] as const;
const fieldStyle =
  "block w-full min-w-0 rounded-md border border-line bg-panel px-2 py-2 text-foreground";
function RuleInput({
  value,
  commit,
  onEdit,
  ...props
}: {
  value: string;
  commit: (value: string) => void;
  onEdit: () => void;
} & ComponentProps<"input">) {
  const [draft, setDraft] = useState<string | null>(null);
  function flush() {
    if (draft === null) return;
    if (draft !== value) commit(draft);
    setDraft(null);
  }
  const save = useEffectEvent(flush);
  useEffect(() => {
    if (draft === null) return;
    const saveDraft = () => save();
    const timer = setTimeout(saveDraft, 500);
    window.addEventListener("pagehide", saveDraft);
    window.addEventListener("hashchange", saveDraft);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", saveDraft);
      window.removeEventListener("hashchange", saveDraft);
    };
  }, [draft]);
  return (
    <input
      {...props}
      type="text"
      className={fieldStyle + " font-mono"}
      {...privateInput}
      autoCapitalize="off"
      value={draft ?? value}
      onChange={(event) => {
        onEdit();
        setDraft(event.currentTarget.value);
      }}
      onBlur={flush}
    />
  );
}

export type RuleEditorHandle = {
  focusRule: (kind: "include" | "exclude") => void;
};
export function RuleEditor({
  ref,
  rules,
  onChange,
  t,
  analysis,
  onTest,
  onDraft,
  retry,
  disabled = false,
}: {
  ref?: Ref<RuleEditorHandle>;
  rules: readonly RegexRule[];
  onChange: (rules: readonly RegexRule[]) => void;
  t: Labels;
  analysis: ReturnType<typeof useAnalysis>;
  onTest?: () => void;
  onDraft?: () => void;
  retry: () => void;
  disabled?: boolean;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  const { issue, results, stages } = analysis;
  function invalidate() {
    if (issue || results.length || analysis.status !== "idle") {
      onDraft?.();
      analysis.cancel();
    }
  }
  useEffect(() => {
    if (issue && panel.current) panel.current.open = true;
  }, [issue]);
  function change(index: number, values: Partial<RegexRule>) {
    onChange(
      rules.map((rule, i) => (index === i ? { ...rule, ...values } : rule)),
    );
  }
  useImperativeHandle(ref, () => ({
    focusRule(kind) {
      const index = rules.findIndex(
        (rule) => rule.enabled && rule.kind === kind,
      );
      if (index >= 0) edit(index);
    },
  }));
  function edit(index: number) {
    if (!panel.current) return;
    panel.current.open = true;
    panel.current
      .querySelector<HTMLInputElement>('[data-pattern="' + index + '"]')
      ?.focus();
  }
  return (
    <div className="w-full min-w-0 border-t border-line px-5 text-sm">
      <details ref={panel}>
        <summary className="cursor-pointer py-3 font-medium text-primary">
          {t.regexRules}
          {rules.length > 0 && (
            <span className="ml-2 rounded bg-accent px-2">
              {rules.filter((r) => r.enabled).length} / {rules.length}
            </span>
          )}
        </summary>
        <p className="mb-3 text-muted">{t.regexHelp}</p>
        {rules.map((rule, index) => {
          const result = results[index];
          const number = index + 1;
          return (
            <fieldset
              key={index}
              className="mb-3 min-w-0 rounded-lg border border-line bg-background px-3 pb-3"
            >
              <legend className="px-1 font-semibold">
                {t.rule} {number}
              </legend>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex min-h-10 cursor-pointer items-center gap-2">
                  <input
                    className="size-4 accent-primary"
                    type="checkbox"
                    aria-label={t.enableRule + " " + number}
                    checked={rule.enabled}
                    onChange={(e) =>
                      change(index, { enabled: e.target.checked })
                    }
                  />
                  {t.enabled}
                </label>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t.removeRule + " " + number}
                  onClick={() => onChange(rules.filter((_, i) => i !== index))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_4.5rem] gap-2 lg:grid-cols-[9rem_minmax(0,1fr)_5rem]">
                <label className="col-span-2 min-w-0 lg:col-span-1">
                  {t.ruleType}
                  <select
                    className={fieldStyle}
                    aria-label={t.ruleType + " " + number}
                    value={rule.kind}
                    onChange={(event) => {
                      const kind = kinds.find(
                        (k) => k === event.currentTarget.value,
                      );
                      if (kind) change(index, { kind });
                    }}
                  >
                    {kinds.map((k) => (
                      <option key={k} value={k}>
                        {t[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0">
                  {t.pattern}
                  <RuleInput
                    data-pattern={index}
                    aria-label={t.pattern + " " + number}
                    aria-invalid={!!result?.error}
                    value={rule.pattern}
                    commit={(pattern) => change(index, { pattern })}
                    onEdit={invalidate}
                  />
                </label>
                <label>
                  {t.flags}
                  <RuleInput
                    aria-label={t.flags + " " + number}
                    aria-invalid={!!result?.error}
                    value={rule.flags}
                    commit={(flags) => change(index, { flags })}
                    onEdit={invalidate}
                  />
                </label>
              </div>
              {result && (
                <p className="mt-2 font-medium" aria-live="polite">
                  {result.error
                    ? t.invalidPattern
                    : result.count === null
                      ? t.disabled
                      : rule.kind === "extract"
                        ? t.spansMatched(result.count)
                        : t.itemsMatched(result.count)}
                </p>
              )}
            </fieldset>
          );
        })}
        {stages && !analysis.summary && (
          <p className="mb-3 font-medium text-primary" aria-live="polite">
            {t.ruleStages(stages.before, stages.included, stages.retained)}
          </p>
        )}
        <div className="mb-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              onChange([
                ...rules,
                { enabled: true, kind: "include", flags: "u", pattern: "" },
              ])
            }
          >
            <Plus aria-hidden />
            {t.addRule}
          </Button>
          {onTest && !!rules.length && (
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || analysis.status === "analyzing"}
              onClick={onTest}
            >
              {t.testRules}
            </Button>
          )}
        </div>
      </details>
      {issue && (
        <div className="mb-3 rounded-lg bg-accent p-3" role="alert">
          <p className="mb-2 font-medium">
            {issue.kind === "timeout"
              ? t.ruleTimeout(issue.index + 1)
              : issue.kind === "execution"
                ? t.ruleFailed(issue.index + 1)
                : t.badRule(issue.index + 1)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => edit(issue.index)}
            >
              {t.editRule} {issue.index + 1}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => change(issue.index, { enabled: false })}
            >
              {t.disableRule} {issue.index + 1}
            </Button>
            <Button variant="outline" size="sm" onClick={retry}>
              {t.retryAnalysis}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
