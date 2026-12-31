"use client";

import { FieldLabel } from "@/components/field-label";
import { Button, TextField } from "@radix-ui/themes";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveFeedbackPolicy } from "@/shop/reward-policy";
import { useToastAfter } from "@/components/toast/toast";

export default function PolicyForm({
  revision,
  rates,
  minimum,
}: {
  revision: number;
  rates: number[];
  minimum: number;
}) {
  const t = useTranslations("Rewards");
  const [mode, setMode] = useState(
    !rates.length ? "off" : rates.length === 1 ? "fixed" : "random",
  );
  const [pending, start] = useTransition();
  const [result, setResult] = useState("");
  const [version, setVersion] = useState(revision);
  useToastAfter(pending, () => {
    if (!result || result === "saved") return null;
    return { type: "error", message: t(result) };
  });
  return (
    <form
      className="mt-6 grid gap-5"
      onChange={() => setResult("")}
      onSubmit={(event) => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        start(async () => {
          try {
            const result = await saveFeedbackPolicy(version, fields);
            if (result === "saved") setVersion(version + 1);
            setResult(result);
          } catch {
            setResult("retry");
          }
        });
      }}
    >
      <fieldset
        className="grid gap-4 xs:grid-cols-2 [&>label:first-child]:xs:col-span-2"
        disabled={pending}
      >
        <label className="grid min-w-0 content-start gap-2 font-medium">
          <FieldLabel required>{t("mode")}</FieldLabel>
          <select
            className="h-10 min-w-0 rounded-3 border border-gray-7 bg-panel-solid px-2 font-normal"
            name="mode"
            value={mode}
            onChange={(event) => setMode(event.target.value)}
          >
            {(["off", "fixed", "random"] as const).map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        {mode !== "off" && (
          <>
            <label
              key={mode}
              className="grid min-w-0 content-start gap-2 font-medium"
            >
              <FieldLabel required>
                {t(mode === "fixed" ? "rate" : "rates")}
              </FieldLabel>
              <TextField.Root
                size="3"
                name="rates"
                defaultValue={mode === "fixed" ? rates[0] : rates.join(", ")}
                required
                {...(mode === "fixed"
                  ? ({ type: "number", min: 1, max: 99 } as const)
                  : { maxLength: 400 })}
              />
              {mode === "random" && (
                <span className="text-sm font-normal text-gray-11">
                  {t("draw")}
                </span>
              )}
            </label>
            <label className="grid min-w-0 content-start gap-2 font-medium">
              <FieldLabel required>{t("minimum")}</FieldLabel>
              <TextField.Root
                name="minimum"
                size="3"
                type="number"
                step="0.01"
                min="0"
                max="21474836.47"
                defaultValue={minimum / 100}
                required
              />
              <span className="text-sm font-normal text-gray-11">
                {t("basis")}
              </span>
            </label>
          </>
        )}
      </fieldset>
      <p className="text-sm text-gray-11">{t("terms")}</p>
      <Button
        type="submit"
        className="justify-self-start"
        size="3"
        loading={pending}
        disabled={result === "saved"}
      >
        {t(result === "saved" ? "saved" : "save")}
      </Button>
    </form>
  );
}
