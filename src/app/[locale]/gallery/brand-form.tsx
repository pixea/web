"use client";
import { useActionState, useState } from "react";
import {
  Button,
  Card,
  Flex,
  TextField,
  Text,
  IconButton,
} from "@radix-ui/themes";
import {
  CheckIcon,
  ChevronDownIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline";
import { colors, type Brand } from "@/studios/address";
import { Wordmark } from "@/studios/branding";
import { studioCopy } from "@/studios/copy";
import type { Locales } from "@/i18n/locales";
import { saveBrand } from "./actions";

async function logoPng(file: File) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 8000000
  )
    throw new Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const factor = Math.min(1, 420 / bitmap.width, 120 / bitmap.height);
  canvas.width = Math.max(1, Math.round(bitmap.width * factor));
  canvas.height = Math.max(1, Math.round(bitmap.height * factor));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = canvas.toDataURL("image/png");
  if (data.length > 65536) throw new Error();
  return data;
}

export default function BrandForm({
  brand,
  locale,
  domain,
}: {
  brand: Brand | null;
  locale: Locales;
  domain: string;
}) {
  const t = studioCopy[locale];
  const [draft, setDraft] = useState(
    brand ?? { slug: "", name: "", logo: null, accent: colors[0] },
  );
  const [message, action, pending] = useActionState(saveBrand, "");
  const [logoError, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  return (
    <Card size="3">
      <details className="group">
        <summary className="flex items-center justify-between cursor-pointer gap-3">
          {brand ? (
            <Wordmark studio={brand} />
          ) : (
            <Text weight="medium">{t.customize}</Text>
          )}
          <span className="flex items-center gap-2 text-sm text-gray-11">
            {brand && t.identity}
            <ChevronDownIcon className="size-4 group-open:rotate-180" />
          </span>
        </summary>
        <form action={action} className="mt-6 grid gap-5 md:grid-cols-2">
          <Flex direction="column" gap="4">
            <label className="grid gap-2 text-sm">
              {t.name}
              <TextField.Root
                required
                size="3"
                maxLength={64}
                name="name"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label className="grid gap-2 text-sm">
              {t.slug}
              <TextField.Root
                size="3"
                required
                name="slug"
                readOnly={!!brand}
                minLength={3}
                maxLength={40}
                autoCapitalize="none"
                spellCheck={false}
                value={draft.slug}
                onChange={(e) =>
                  setDraft({ ...draft, slug: e.target.value.toLowerCase() })
                }
              >
                <TextField.Slot side="right">.{domain}</TextField.Slot>
              </TextField.Root>
              <Text size="1" color="gray">
                {t.fixed}
              </Text>
            </label>
            <input type="hidden" name="accent" value={draft.accent} />
            <input type="hidden" name="logo" value={draft.logo ?? ""} />
            <div
              role="group"
              aria-label={t.accent}
              className="flex flex-wrap gap-3"
            >
              {colors.map((accent) => (
                <IconButton
                  key={accent}
                  type="button"
                  aria-label={t.accent + " " + accent}
                  aria-pressed={draft.accent === accent}
                  radius="full"
                  style={{ background: accent, color: "white" }}
                  onClick={() => setDraft({ ...draft, accent })}
                >
                  {accent === draft.accent && <CheckIcon className="size-5" />}
                </IconButton>
              ))}
            </div>
          </Flex>
          <Flex direction="column" gap="4">
            <div
              className="flex items-center justify-center min-h-32 p-5 rounded-3 bg-white text-gray-950 border border-gray-6"
              style={{ borderBottom: "4px solid " + draft.accent }}
            >
              {draft.name.trim() ? (
                <Wordmark studio={draft} />
              ) : (
                <PhotoIcon className="size-8 text-gray-9" />
              )}
            </div>
            <Flex align="center" gap="3" wrap="wrap">
              <Button variant="soft" asChild>
                <label className="relative cursor-pointer">
                  {t.logo}
                  <input
                    className="absolute inset-0 w-full opacity-0 cursor-pointer"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={loading}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      e.target.value = "";
                      setLoading(true);
                      setError(false);
                      try {
                        const logo = await logoPng(file);
                        setDraft((prev) => ({ ...prev, logo }));
                      } catch {
                        setError(true);
                      } finally {
                        setLoading(false);
                      }
                    }}
                  />
                </label>
              </Button>
              {draft.logo && (
                <Button
                  type="button"
                  color="gray"
                  variant="ghost"
                  onClick={() => setDraft({ ...draft, logo: null })}
                >
                  {t.clearLogo}
                </Button>
              )}
            </Flex>
          </Flex>
          <Flex wrap="wrap" align="center" gap="4" className="md:col-span-2">
            <Button size="3" disabled={loading} loading={pending}>
              {t.save}
            </Button>
            {logoError ? (
              <Text role="alert" color="red">
                {t.brandError}
              </Text>
            ) : (
              message && (
                <Text
                  role="status"
                  color={message === "saved" ? "green" : "red"}
                >
                  {t[message as "saved" | "invalid" | "taken" | "brandError"]}
                </Text>
              )
            )}
          </Flex>
        </form>
      </details>
    </Card>
  );
}
