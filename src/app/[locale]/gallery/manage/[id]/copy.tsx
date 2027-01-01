"use client";
import { FieldLabel } from "@/components/field-label";
import { Button, TextArea, TextField } from "@radix-ui/themes";
import { useState } from "react";
import { useToast } from "@/components/toast/toast";

export default function CopyLink({
  sk,
  link,
  deadline,
  proof,
  percent,
}: {
  sk: boolean;
  link: string;
  deadline: string | null;
  proof: boolean;
  percent?: number;
}) {
  const [text, setText] = useState(
    proof
      ? sk
        ? "Vyberte si v galérii zábery na spracovanie."
        : "Choose the shots you would like me to edit."
      : (sk
          ? "Vaše zábery sú pripravené na stiahnutie."
          : "Your photographs are ready to download.") +
          (percent
            ? sk
              ? " Na tlač z tejto galérie máte odo mňa zľavu " + percent + " %."
              : " Enjoy " + percent + "% off prints from this gallery."
            : ""),
  );
  const [includeDate, setIncludeDate] = useState(true);
  const { show } = useToast();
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
      <Button size="3" className="mt-3" onClick={() => copy(link)}>
        {sk ? "Kopírovať odkaz" : "Copy link"}
      </Button>
      <details className="mt-3">
        <summary className="cursor-pointer text-blue-11">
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
        <Button
          variant="soft"
          onClick={() =>
            copy(
              [text.trim(), includeDate && deadline, link]
                .filter(Boolean)
                .join("\n"),
            )
          }
        >
          {sk ? "Kopírovať správu s odkazom" : "Copy message with link"}
        </Button>
      </details>
    </div>
  );
}
