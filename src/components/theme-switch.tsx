"use client";

import {
  ComputerDesktopIcon,
  MoonIcon,
  SunIcon,
} from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useId, useSyncExternalStore } from "react";

const options = [
  ["system", ComputerDesktopIcon],
  ["light", SunIcon],
  ["dark", MoonIcon],
] as const;
const subscribe = () => () => {};

/** Follows the device until someone picks light or dark. */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const id = useId();
  const t = useTranslations("Theme");
  const { theme, setTheme } = useTheme();
  // The saved choice is only known in the browser.
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const current = ready ? (theme ?? "system") : "system";
  return (
    <fieldset className="flex max-w-full flex-wrap items-center text-[0.8125rem] text-[var(--muted)]">
      <legend className="sr-only">{t("label")}</legend>
      <span aria-hidden className={compact ? "hidden" : "mr-1.5"}>
        {t("label")}:
      </span>
      {options.map(([value, Icon]) => (
        <label
          key={value}
          className="group/theme flex h-8 cursor-pointer items-center [@media(pointer:coarse)]:h-11"
        >
          <input
            type="radio"
            name={id}
            value={value}
            checked={current === value}
            onChange={() => setTheme(value)}
            className="peer sr-only"
          />
          <span className="flex h-7 items-center gap-1 rounded-full px-2 font-medium group-hover/theme:text-[var(--ink)] peer-checked:bg-[var(--tint)] peer-checked:text-[var(--link)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-[var(--link)]">
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className={compact ? "sr-only" : undefined}>{t(value)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
