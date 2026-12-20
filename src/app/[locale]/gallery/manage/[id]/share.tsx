"use client";
import { useState, useRef } from "react";
import {
  AlertDialog,
  Button,
  Card,
  Flex,
  Text,
  TextField,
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
  locale,
  action,
}: {
  link: string;
  locale: Locales;
  action: (data: FormData) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const t = studioCopy[locale];
  return (
    <Card size="3">
      <Flex direction="column" gap="3">
        <Text weight="medium">{t.link}</Text>
        <Flex wrap="wrap" gap="3">
          <TextField.Root
            className="flex-1 min-w-48"
            ref={input}
            readOnly
            aria-label={t.link}
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <Button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 2400);
              } catch {
                input.current?.select();
              }
            }}
          >
            {copied ? (
              <CheckIcon className="size-4" />
            ) : (
              <ClipboardIcon className="size-4" />
            )}
            {copied ? t.copied : t.copy}
          </Button>
          <Button variant="soft" asChild>
            <a href={link} rel="noreferrer" target="_blank">
              <ArrowTopRightOnSquareIcon className="size-4" />
              {t.open}
            </a>
          </Button>
        </Flex>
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
