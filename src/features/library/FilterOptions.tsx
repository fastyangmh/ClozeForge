import type { Labels } from "../../app/preferences";
type FilterLabel = {
  [K in keyof Labels]: Labels[K] extends string ? K : never;
}[keyof Labels];

export function FilterOptions<T extends Record<string, boolean>>({
  keys,
  value,
  onChange,
  t,
}: {
  keys: readonly (keyof T & FilterLabel)[];
  value: T;
  onChange: (next: T) => void;
  t: Labels;
}) {
  return keys.map((key) => (
    <label key={key} className="flex min-h-9 cursor-pointer items-center gap-3">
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
  ));
}
