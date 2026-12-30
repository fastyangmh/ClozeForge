import { useState } from "react";
import { usePreferences, type Labels } from "../../app/preferences";
import { defaultAmount } from "../../domain/cloze/amount";

export function AmountOptions({
  t,
  onValidity,
}: {
  t: Labels;
  onValidity: (valid: boolean) => void;
}) {
  const { amount, setAmount } = usePreferences();
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const percent = amount.kind === "percent";
  return (
    <div className="border-t border-line px-5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex flex-wrap items-center gap-3 font-medium">
          {t.amount}
          <select
            className="rounded-md border border-line bg-background p-2"
            value={amount.kind}
            onChange={(e) => {
              const kind = e.currentTarget.value;
              setDraft(null);
              setInvalid(false);
              onValidity(true);
              setAmount(
                kind === "all"
                  ? { kind }
                  : kind === "count"
                    ? { kind, value: 10 }
                    : defaultAmount,
              );
            }}
          >
            <option value="percent">{t.percent}</option>
            <option value="count">{t.fixed}</option>
            <option value="all">{t.everyItem}</option>
          </select>
        </label>
        {amount.kind !== "all" && (
          <label className="flex items-center gap-2">
            <input
              className="w-24 rounded-md border border-line bg-background p-2 tabular-nums"
              aria-label={percent ? t.percent : t.amountCount}
              aria-invalid={invalid}
              type="number"
              min="1"
              max={percent ? 100 : Number.MAX_SAFE_INTEGER}
              step="1"
              inputMode="numeric"
              value={draft ?? amount.value}
              onChange={(event) => {
                const field = event.currentTarget;
                const valid =
                  Number.isSafeInteger(field.valueAsNumber) &&
                  field.validity.valid;
                setDraft(field.value);
                setInvalid(!valid);
                onValidity(valid);
              }}
              onBlur={(event) => {
                if (invalid) return;
                const value = event.currentTarget.valueAsNumber;
                if (amount.value !== value)
                  setAmount({ kind: amount.kind, value });
                setDraft(null);
              }}
            />
            {percent ? "%" : t.itemsUnit}
          </label>
        )}
      </div>
      {invalid && (
        <p role="alert" className="mt-2">
          {percent ? t.invalidPercent : t.invalidCount}
        </p>
      )}
      {amount.kind === "all" && <p className="mt-2 text-muted">{t.allHelp}</p>}
    </div>
  );
}
