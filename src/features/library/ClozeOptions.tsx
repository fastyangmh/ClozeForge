import { hasExtraction, mixedChoices } from "../../domain/cloze/selection";
import { usePreferences, type Labels } from "../../app/preferences";

export function ClozeOptions({ t }: { t: Labels }) {
  const {
    mode,
    setMode,
    clozeType,
    rules,
    setClozeType,
    mixedTypes,
    setMixedTypes,
    parseMarks,
    setParseMarks,
  } = usePreferences();
  return (
    <div className="border-t border-line px-5 py-3 text-sm">
      <label className="flex flex-wrap items-center gap-3 font-medium">
        {t.practiceMode}
        <select
          className="rounded-md border border-line bg-background p-2"
          id="practice-mode"
          value={mode}
          onChange={(event) =>
            setMode(
              event.currentTarget.value === "custom" ? "custom" : "random",
            )
          }
        >
          <option value="random">{t.randomMode}</option>
          <option value="custom">{t.customMode}</option>
        </select>
      </label>
      <p className="mt-2 mb-4 text-muted">
        {mode === "custom" ? t.customHelp : t.randomHelp}
      </p>
      <fieldset>
        <legend className="mb-1 font-medium">{t.clozeType}</legend>
        <div className="flex flex-wrap gap-x-5">
          {(["word", "sentence", "custom", "mixed"] as const).map((type) => (
            <label
              key={type}
              className="flex min-h-9 cursor-pointer items-center gap-2"
            >
              <input
                className="size-4 accent-primary"
                type="radio"
                name="cloze-type"
                checked={clozeType === type}
                onChange={() => setClozeType(type)}
              />
              {t[type]}
            </label>
          ))}
        </div>
      </fieldset>
      {(clozeType === "custom" || clozeType === "mixed") && (
        <div className="mt-2 rounded-lg bg-background px-4 py-2">
          {clozeType === "mixed" && (
            <label className="flex flex-wrap items-center gap-3 py-1 font-medium">
              {t.automatic}
              <select
                className="rounded-md border border-line bg-panel p-2"
                value={mixedTypes}
                onChange={(event) => {
                  const value = mixedChoices.find(
                    (type) => type === event.currentTarget.value,
                  );
                  if (value) setMixedTypes(value);
                }}
              >
                {mixedChoices.map((type) => (
                  <option key={type} value={type}>
                    {t[type]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex min-h-9 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={parseMarks}
              onChange={(e) => setParseMarks(e.target.checked)}
            />
            {t.recognizeMarks}
          </label>
          <p className="mb-1 text-muted">
            {parseMarks
              ? clozeType === "custom"
                ? t.allMarks
                : t.reserveMarks
              : clozeType === "custom" && !hasExtraction(rules)
                ? t.disabledMarks
                : t.literalMarks}
          </p>
        </div>
      )}
    </div>
  );
}
