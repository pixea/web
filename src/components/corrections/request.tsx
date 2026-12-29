"use client";

import { FieldLabel } from "@/components/field-label";
import { useState } from "react";
import { Button, TextArea } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { requestCorrection } from "@/shop/corrections/actions";
import type { Snapshot } from "@/shop/model";
import type { Locales } from "@/i18n/locales";
import { Thumbnail } from "./review";

export default function Request({
  orderId,
  original,
  version,
}: {
  orderId: string;
  original: Snapshot;
  version: number;
}) {
  const t = useTranslations("Correction");
  const locale = useLocale() as Locales;
  const [targets, setTargets] = useState([""]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const choices = original.lines.flatMap(({ item, name }, i) => [
    {
      id: String(i),
      label: i + 1 + ". " + name[locale],
      line: item.id,
      file: undefined,
    },
    ...item.files.items.map((file, j) => ({
      id: i + "." + j,
      label: i + 1 + "." + (j + 1) + " " + file.name,
      line: item.id,
      file,
    })),
  ]);
  async function submit(data: FormData) {
    setBusy(true);
    const flags = targets.map((id, i) => {
      const target = choices.find((choice) => choice.id === id);
      return {
        line: target?.line,
        photo: target?.file?.id,
        note: String(data.get("note-" + i)),
      };
    });
    try {
      const sent = await requestCorrection(orderId, version, flags);
      if (sent) window.location.reload();
      setFailed(!sent);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary className="cursor-pointer font-medium text-blue-11 py-2">
        {t("request")}
      </summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(new FormData(event.currentTarget));
        }}
      >
        <fieldset disabled={busy} className="mt-4 grid gap-3">
          {targets.map((id, index) => {
            const file = choices.find((choice) => choice.id === id)?.file;
            return (
              <div
                key={index}
                className="grid min-w-0 gap-2 border-b border-gray-5 pb-3"
              >
                <div className="flex items-center gap-3">
                  {file && <Thumbnail orderId={orderId} file={file} />}
                  <select
                    aria-label={t("flag") + " " + (index + 1)}
                    className="input"
                    value={id}
                    onChange={(e) =>
                      setTargets(
                        targets.map((target, i) =>
                          i === index ? e.target.value : target,
                        ),
                      )
                    }
                  >
                    <option value="">{t("order")}</option>
                    {choices.map((choice) => (
                      <option key={choice.id} value={choice.id}>
                        {choice.label}
                      </option>
                    ))}
                  </select>
                </div>
                <span className="text-sm font-medium">
                  <FieldLabel required>
                    {t("why")} {index + 1}
                  </FieldLabel>
                </span>
                <TextArea
                  name={"note-" + index}
                  required
                  maxLength={1000}
                  aria-label={t("why") + " " + (index + 1)}
                  placeholder={t("why")}
                />
              </div>
            );
          })}
          <div className="flex flex-wrap gap-3">
            <Button
              size="3"
              type="button"
              variant="soft"
              onClick={() => setTargets([...targets, ""])}
            >
              {t("another")}
            </Button>
            {targets.length > 1 && (
              <Button
                size="3"
                type="button"
                variant="soft"
                color="gray"
                onClick={() => setTargets(targets.slice(0, -1))}
              >
                {t("undo")}
              </Button>
            )}
            <Button
              size="3"
              className="sm:ml-auto"
              loading={busy}
              type="submit"
            >
              {t("send")}
            </Button>
          </div>
          {failed && <p role="alert">{t("error")}</p>}
        </fieldset>
      </form>
    </details>
  );
}
