import type { Eligibility } from "../../domain/document/eligibility";
import type { Labels } from "../../app/preferences";

const groups = {
  blocks: ["paragraph", "list", "quote", "cell", "heading", "code"],
  inline: ["plain", "emphasis", "inlineCode", "link", "deleted"],
} as const;

export function MarkdownSelection({
  value,
  onChange,
  t,
}: {
  value: Eligibility;
  onChange: (next: Eligibility) => void;
  t: Labels;
}) {
  return (
    <details className="border-t border-line px-5 text-sm">
      <summary className="cursor-pointer py-3 font-medium text-primary">
        {t.selection}
      </summary>
      <div className="grid gap-5 pb-5 sm:grid-cols-2">
        {(["blocks", "inline"] as const).map((group) => (
          <fieldset key={group}>
            <legend className="mb-1 font-semibold">{t[group]}</legend>
            {groups[group].map((key) => (
              <label
                key={key}
                className="flex min-h-9 cursor-pointer items-center gap-3"
              >
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={value[key]}
                  onChange={(event) =>
                    onChange({ ...value, [key]: event.target.checked })
                  }
                />
                {t[key]}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </details>
  );
}
