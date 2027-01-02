"use client";
import { Action } from "@/components/workspace-ui";
import { FieldLabel } from "@/components/field-label";
import { TextArea, TextField } from "@radix-ui/themes";
import { useState } from "react";
import { useToast } from "@/components/toast/toast";

export default function CopyLink({
  sk,
  link,
  deadline,
  title,
  email,
  signature,
  agreed,
}: {
  sk: boolean;
  link: string;
  deadline: string | null;
  title: string;
  email: string | null;
  signature: string | null;
  agreed: number | null;
}) {
  const [text, setText] = useState(
    agreed === null
      ? sk
        ? "Vaše fotografie sú pripravené na stiahnutie."
        : "Your photographs are ready to download."
      : sk
        ? "Vaše fotografie sú pripravené. Označte srdcom tie, ktoré chcete, a pošlite mi výber. Počet: " +
          agreed +
          "."
        : "Your photographs are ready. Mark the ones you want with a heart and send me your selection. How many: " +
          agreed +
          ".",
  );
  const [includeDate, setIncludeDate] = useState(true);
  const { show } = useToast();
  const message = () =>
    [text.trim(), includeDate && deadline, link, signature && "\n" + signature]
      .filter(Boolean)
      .join("\n");
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      show({ type: "success", message: sk ? "Skopírované" : "Copied" });
    } catch {
      show({
        type: "error",
        message: sk
          ? "Skopírujte odkaz ručne."
          : "Select the link and copy it manually.",
      });
    }
  }
  return (
    <div>
      <label className="grid gap-2 font-medium">
        {sk ? "Súkromný odkaz" : "Private link"}
        <TextField.Root
          size="3"
          readOnly
          value={link}
          onFocus={(event) => event.target.select()}
        />
      </label>
      <div className="mt-3 flex justify-end">
        <Action kind="main" onClick={() => copy(link)}>
          {sk ? "Kopírovať odkaz" : "Copy link"}
        </Action>
      </div>
      <details className="mt-3">
        <summary className="disclose btn btn-quiet">
          <FieldLabel required={false}>
            {sk ? "Pridať správu" : "Add a message"}
          </FieldLabel>
        </summary>
        <TextArea
          rows={3}
          className="my-2"
          value={text}
          aria-label={sk ? "Správa" : "Message"}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        {deadline && (
          <label className="mb-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeDate}
              onChange={(event) => {
                setIncludeDate(event.target.checked);
              }}
            />
            {sk ? "Pridať dátum skončenia platnosti" : "Include expiry date"}
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Action
            type="button"
            onClick={() => {
              location.href =
                "mailto:" +
                encodeURIComponent(email ?? "") +
                "?subject=" +
                encodeURIComponent(title) +
                "&body=" +
                encodeURIComponent(message());
            }}
          >
            {sk ? "Otvoriť v e-maile" : "Open in email"}
          </Action>
          <Action onClick={() => copy(message())}>
            {sk ? "Kopírovať správu s odkazom" : "Copy message with link"}
          </Action>
        </div>
      </details>
    </div>
  );
}
