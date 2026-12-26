"use client";

import {
  ComputerDesktopIcon,
  MoonIcon,
  SunIcon,
} from "@heroicons/react/24/outline";
import { SegmentedControl } from "@radix-ui/themes";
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
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span id={id} className="font-semibold text-gray-12">
        {t("label")}
      </span>
      <SegmentedControl.Root
        aria-labelledby={id}
        size="2"
        className="h-11"
        value={ready ? (theme ?? "system") : "system"}
        onValueChange={setTheme}
      >
        {options.map(([value, Icon]) => (
          <SegmentedControl.Item key={value} value={value}>
            <span className="flex items-center gap-1.5">
              <Icon aria-hidden className="size-4 shrink-0 max-[359px]:hidden" />
              {t(value)}
            </span>
          </SegmentedControl.Item>
        ))}
      </SegmentedControl.Root>
    </div>
  );
}
