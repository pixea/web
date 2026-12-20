"use client";
import { useState, useRef } from "react";
import {
  AlertDialog,
  Button,
  Card,
  Flex,
  Text,
  TextField,
  TextArea,
} from "@radix-ui/themes";
import {
  ClipboardIcon,
  CheckIcon,
  ArrowTopRightOnSquareIcon,
} from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";
import { studioCopy } from "@/studios/copy";

export default function Share({
  link,
  message,
  locale,
  action,
}: {
  link: string;
  message: string;
  locale: Locales;
  action: (data: FormData) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const note = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState<"message" | "link" | null>(null);
  const [manual, setManual] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  async function copy(kind: "message" | "link") {
    const body = kind === "message" ? note.current?.value.trim() : "";
    const content = body ? body + "\n\n" + link : link;
    clearTimeout(timer.current);
    setCopied(null);
    setManual("");
    try {
      await navigator.clipboard.writeText(content);
      setCopied(kind);
      timer.current = setTimeout(() => setCopied(null), 2400);
    } catch {
      if (body) setManual(content);
      else input.current?.select();
    }
  }
  const t = studioCopy[locale];
  return (
    <Card size="3">
      <Flex direction="column" gap="3">
        <Text weight="medium" as="label" htmlFor="client-note">
          {t.message}
        </Text>
        <TextArea
          ref={note}
          id="client-note"
          rows={5}
          defaultValue={message}
          resize="vertical"
        />
        <Text size="2" weight="medium" as="label" htmlFor="client-link">
          {t.link}
        </Text>
        <Flex wrap="wrap" gap="3">
          <TextField.Root
            className="flex-1 min-w-48"
            id="client-link"
            ref={input}
            readOnly
            aria-label={t.link}
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <Button variant="soft" onClick={() => copy("link")}>
            {copied === "link" ? (
              <CheckIcon className="size-4" />
            ) : (
              <ClipboardIcon className="size-4" />
            )}
            {copied === "link" ? t.copied : t.copy}
          </Button>
        </Flex>
        <Flex gap="3" wrap="wrap" align="center">
          <Button onClick={() => copy("message")}>
            {copied === "message" ? (
              <CheckIcon className="size-4" />
            ) : (
              <ClipboardIcon className="size-4" />
            )}
            {copied === "message" ? t.copied : t.copyMessage}
          </Button>
          <Button variant="soft" asChild>
            <a href={link} rel="noreferrer" target="_blank">
              <ArrowTopRightOnSquareIcon className="size-4" />
              {t.open}
            </a>
          </Button>
        </Flex>
        {manual && (
          <TextArea
            aria-label={t.copyMessage}
            readOnly
            autoFocus
            onFocus={(e) => e.target.select()}
            rows={6}
            value={manual}
          />
        )}
        <Flex justify="between" align="center" gap="3" wrap="wrap">
          <Text color="gray" size="2">
            {t.access}
          </Text>
          <AlertDialog.Root>
            <AlertDialog.Trigger>
              <Button variant="ghost" size="2" color="red">
                {t.stop}
              </Button>
            </AlertDialog.Trigger>
            <AlertDialog.Content maxWidth="430px">
              <AlertDialog.Title>{t.stop}</AlertDialog.Title>
              <AlertDialog.Description>{t.warn}</AlertDialog.Description>
              <form action={action} className="flex justify-end gap-3 mt-5">
                <AlertDialog.Cancel>
                  <Button type="button" color="gray" variant="soft">
                    {t.cancel}
                  </Button>
                </AlertDialog.Cancel>
                <Button name="action" value="stop" color="red">
                  {t.stop}
                </Button>
              </form>
            </AlertDialog.Content>
          </AlertDialog.Root>
        </Flex>
      </Flex>
    </Card>
  );
}
