"use client";
import { FieldLabel } from "@/components/field-label";
import { Button, TextArea, TextField } from "@radix-ui/themes";
import { useState } from "react";

export default function CopyLink({
  sk,
  link,
  deadline,
}: {
  sk: boolean;
  link: string;
  deadline: string | null;
}) {
  const [text, setText] = useState(
    sk
      ? "Vaše fotografie sú pripravené na stiahnutie."
      : "Your photographs are ready to download.",
  );
  const [notice, setNotice] = useState("");
  const [includeDate, setIncludeDate] = useState(true);
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(sk ? "Skopírované" : "Copied");
    } catch {
      setNotice(
        sk
          ? "Skopírujte odkaz ručne."
          : "Select the link and copy it manually.",
      );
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
            setNotice("");
            setText(event.target.value);
          }}
        />
        {deadline && (
          <label className="mb-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeDate}
              onChange={(event) => {
                setNotice("");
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
      <p role="status" className="text-sm">
        {notice}
      </p>
    </div>
  );
}
