import { ChevronDown, Languages, Monitor, Moon, Sun } from "lucide-react";
import { usePreferences, type Labels } from "./preferences";
import { clsx } from "clsx";

export function Appearance({ t, detailed }: { t: Labels; detailed: boolean }) {
  const { language, setLanguage, theme, setTheme } = usePreferences();
  const languages = { system: t.system, en: "English", "zh-TW": "繁體中文" };
  const ThemeIcon = { system: Monitor, light: Sun, dark: Moon }[theme];
  const control = clsx(
    "relative flex min-h-10 items-center gap-2 rounded-lg text-sm font-medium hover:bg-accent",
    detailed
      ? "justify-between border border-line bg-panel px-4 py-3"
      : "justify-center px-2 sm:px-3",
  );
  const value = detailed ? "ml-auto text-muted" : "hidden sm:block";
  const input = "absolute inset-0 h-full w-full opacity-0";
  return (
    <div
      className={detailed ? "mt-6 grid gap-3 max-w-md" : "ml-auto flex gap-1"}
    >
      <label className={control} title={t.language}>
        <Languages size={18} aria-hidden />
        {detailed && t.language}
        <span className={value}>{languages[language]}</span>
        <ChevronDown size={14} className="hidden sm:block" aria-hidden />
        <select
          className={input}
          aria-label={t.language}
          value={language}
          onChange={(event) =>
            setLanguage(event.target.value as typeof language)
          }
        >
          {Object.entries(languages).map(([code, name]) => (
            <option
              key={code}
              value={code}
              lang={code === "system" ? undefined : code}
            >
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className={control} title={t.theme}>
        <ThemeIcon size={18} aria-hidden />
        {detailed && (
          <>
            {t.theme}
            <span className={value}>{t[theme]}</span>
          </>
        )}
        <ChevronDown size={14} className="hidden sm:block" aria-hidden />
        <select
          className={input}
          aria-label={t.theme}
          value={theme}
          onChange={(event) => setTheme(event.target.value as typeof theme)}
        >
          <option value="system">{t.system}</option>
          <option value="light">{t.light}</option>
          <option value="dark">{t.dark}</option>
        </select>
      </label>
    </div>
  );
}
