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
export function ThemeSwitch() {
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
    <fieldset className="flex shrink-0">
      <legend className="sr-only">{t("label")}</legend>
      {options.map(([value, Icon]) => (
        <label
          key={value}
          title={t(value)}
          className="group/theme flex size-8 cursor-pointer items-center justify-center [@media(pointer:coarse)]:size-11"
        >
          <input
            type="radio"
            name={id}
            value={value}
            aria-label={t(value)}
            checked={current === value}
            onChange={() => setTheme(value)}
            className="peer sr-only"
          />
          <span className="flex size-7 items-center justify-center rounded-full text-[var(--muted)] group-hover/theme:text-[var(--ink)] peer-checked:bg-[var(--tint)] peer-checked:text-[var(--link)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-[var(--link)]">
            <Icon aria-hidden className="size-4" />
          </span>
        </label>
      ))}
    </fieldset>
  );
}
